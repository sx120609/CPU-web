import Foundation
import XCTest
@testable import WatchScheduleCore

@MainActor
private final class MemoryScheduleStorage: ScheduleStorage {
    var data: Data?
    var writeFailure = false
    private(set) var writes = 0
    private(set) var removals = 0

    func read() throws -> Data? { data }
    func write(_ data: Data) throws {
        if writeFailure { throw ScheduleFailure.storage }
        self.data = data
        writes += 1
    }
    func remove() throws {
        data = nil
        removals += 1
    }
}

@MainActor
private final class MockScheduleTransport: ScheduleTransport {
    var connection = ScheduleConnection(activated: true, paired: true, installed: true, reachable: true)
    let pendingOperations = SchedulePendingOperations()
    var retainedSnapshotID: (() -> String?)?
    var onConnectionChange: (() -> Void)?
    var onSnapshot: ((Data) throws -> ScheduleEnvelope)?
    var onRefreshRequest: (() -> Void)?
    var onAcknowledgement: ((String, Date) -> Void)?
    var onError: ((ScheduleFailure) -> Void)?
    var onClear: (() -> Void)?
    private(set) var sent: [Data] = []
    private(set) var activations = 0
    private(set) var statuses: [(ScheduleFailure, Data?)] = []
    var snapshotFailure: ScheduleFailure?
    var refreshResult: Result<Void, ScheduleFailure> = .success(())
    private(set) var refreshRequests = 0

    func activate() {
        activations += 1
        onConnectionChange?()
    }
    func updateSnapshot(_ data: Data) throws {
        if let snapshotFailure { throw snapshotFailure }
        sent.append(data)
    }
    func updateStatus(_ failure: ScheduleFailure, snapshot: Data?) throws {
        statuses.append((failure, snapshot))
    }
    func requestRefresh(completion: @escaping (Result<Void, ScheduleFailure>) -> Void) {
        refreshRequests += 1
        completion(refreshResult)
    }
}

@MainActor
private final class MockScheduleProvider: ScheduleDataProvider {
    var onSnapshot: ((Data) -> Void)?
    var onFailure: ((ScheduleFailure) -> Void)?
    func refresh() {}
}

@MainActor
private final class MockBackgroundTask: WatchBackgroundTaskCompleting {
    var expirationHandler: (() -> Void)?
    private(set) var completions = 0
    func completeWithoutSnapshot() { completions += 1 }
}

@MainActor
final class WatchScheduleCoreTests: XCTestCase {
    func testCalendarSemesterDisplayNameAvoidsPhoneNumberDetection() {
        XCTAssertEqual(
            NativeScheduleSemester.calendarDisplayName(for: "2025-2026-2"),
            "2025 至 2026 学年 第二学期"
        )
        XCTAssertEqual(
            NativeScheduleSemester.calendarDisplayName(
                for: "2025-2026-2",
                options: [NativeScheduleSemester(
                    value: "2025-2026-2",
                    label: "2025-2026 学年第二学期",
                    current: true
                )]
            ),
            "2025 至 2026 学年第二学期"
        )
        XCTAssertEqual(
            NativeScheduleSemester.calendarDisplayName(for: "2025-2026-2-1"),
            "2025 至 2026 学年 第二学期（教务批次 1）"
        )
        XCTAssertEqual(
            NativeScheduleSemester.calendarDisplayName(for: "spring"),
            "spring"
        )
    }

    private func nativeSnapshot(days: [String], courses: [NativeScheduleCourse] = []) -> NativeScheduleSnapshot {
        NativeScheduleSnapshot(
            completeSemester: true, source: .jwxt,
            fetchedAt: instant("2026-01-05T00:00:00Z"),
            data: NativeScheduleResult(currentSemester: "test-semester", currentWeek: "1",
                cells: [NativeScheduleCell(day: 1, bigSlot: 1, courses: courses)]),
            calendar: NativeScheduleCalendar(weeks: [NativeCalendarWeek(week: 1, days: days)]),
            auth: NativeScheduleAuth(authenticated: true)
        )
    }

    func testWatchConversionNormalizesSundayFirstAndMissingCalendarDays() throws {
        let monday = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10", "2026-01-11"]
        for days in [monday,
                     ["2026-01-04"] + Array(monday.prefix(6)),
                     ["", "2026-01-05", "2026-01-06", "", "2026-01-08", "", "2026-01-10"],
                     ["", "2026-01-06", "2026-01-07", "", "2026-01-09", "", ""]] {
            let envelope = try nativeSnapshot(days: days).watchEnvelope()
            try envelope.validate()
            XCTAssertEqual(envelope.semester.startDate, "2026-01-05")
            XCTAssertEqual(envelope.semester.endDate, "2026-01-11")
        }
    }

    func testWatchConversionPreservesWeeklyRoomTeacherAndDurationVariants() throws {
        let first = NativeScheduleCourse(nativeId: "same-source", name: "化学", teacher: "教师甲",
            weekList: [1], location: "A", startSlot: 1, endSlot: 2)
        let second = NativeScheduleCourse(nativeId: "same-source", name: "化学", teacher: "教师乙",
            weekList: [2], location: "B", startSlot: 1, endSlot: 3)
        let snapshot = NativeScheduleSnapshot(completeSemester: true, source: .jwxt,
            fetchedAt: instant("2026-01-05T00:00:00Z"),
            data: NativeScheduleResult(currentSemester: "test-semester", currentWeek: "1",
                cells: [NativeScheduleCell(day: 1, bigSlot: 1, courses: [first, second])]),
            calendar: NativeScheduleCalendar(weeks: [
                NativeCalendarWeek(week: 1, days: ["2026-01-05"]),
                NativeCalendarWeek(week: 2, days: ["2026-01-12"])]),
            auth: NativeScheduleAuth(authenticated: true))
        let envelope = try snapshot.watchEnvelope()
        try envelope.validate()
        XCTAssertEqual(envelope.courses.count, 2)
        let weekOne = try XCTUnwrap(envelope.courses.first { $0.weeks == [1] })
        let weekTwo = try XCTUnwrap(envelope.courses.first { $0.weeks == [2] })
        XCTAssertEqual(weekOne.room, "A")
        XCTAssertEqual(weekOne.teacher, "教师甲")
        XCTAssertEqual(weekOne.endPeriod, 2)
        XCTAssertEqual(weekTwo.room, "B")
        XCTAssertEqual(weekTwo.teacher, "教师乙")
        XCTAssertEqual(weekTwo.endPeriod, 3)
    }

    func testFirstTrustedPhoneSnapshotCannotMergePreviousAccountWeeks() throws {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        let previous = fixture()
        try repository.accept(previous.encoded())
        let transport = MockScheduleTransport()
        let provider = MockScheduleProvider()
        let coordinator = ScheduleSyncCoordinator(role: .phone, repository: repository, transport: transport, provider: provider)
        coordinator.start()
        let incoming = ScheduleEnvelope(schemaVersion: 1, messageType: ScheduleWireProtocol.MessageType.snapshot,
            generatedAt: previous.generatedAt, semester: previous.semester, timezone: previous.timezone,
            currentWeek: previous.currentWeek, coveredWeeks: [2], periods: previous.periods, courses: [])
        provider.onSnapshot?(try incoming.encoded())
        XCTAssertEqual(repository.snapshot?.coveredWeeks, [2])
        XCTAssertEqual(repository.snapshot?.courses, [])
        XCTAssertEqual(transport.sent.count, 1)
        coordinator.clearForAccountChange()
        transport.onConnectionChange?()
        coordinator.sendLatest(force: true)
        XCTAssertEqual(transport.sent.count, 1)
    }

    private func fixture(
        generatedAt: Date? = nil,
        includePeriods: Bool = true,
        periods: [SchedulePeriod]? = nil,
        courses: [WatchCourse]? = nil,
        coveredWeeks: [Int] = [1, 2, 3, 4],
        days: [ScheduleDatedDay]? = nil
    ) -> ScheduleEnvelope {
        ScheduleEnvelope(
            schemaVersion: 1,
            messageType: ScheduleWireProtocol.MessageType.snapshot,
            generatedAt: generatedAt ?? instant("2026-01-05T00:00:00Z"),
            semester: ScheduleSemester(
                id: "fixture-semester",
                startDate: "2025-12-29",
                endDate: "2026-01-25",
                weekCount: 4
            ),
            timezone: "Asia/Shanghai",
            currentWeek: 2,
            coveredWeeks: coveredWeeks,
            periods: includePeriods ? (periods ?? [
                SchedulePeriod(number: 1, startTime: "08:00", endTime: "08:45"),
                SchedulePeriod(number: 2, startTime: "08:55", endTime: "09:40"),
                SchedulePeriod(number: 3, startTime: "09:55", endTime: "10:40"),
            ]) : nil,
            courses: courses ?? [
                WatchCourse(
                    id: "course-1", name: "测试课程", teacher: nil, room: nil, campus: nil,
                    weekday: 1, startPeriod: 1, endPeriod: 2,
                    startTime: "08:00", endTime: "09:40", weeks: coveredWeeks
                ),
            ],
            days: days
        )
    }

    private func course(
        id: String,
        weekday: Int = 1,
        startPeriod: Int = 1,
        endPeriod: Int = 2,
        startTime: String = "08:00",
        endTime: String = "09:40",
        weeks: [Int]
    ) -> WatchCourse {
        WatchCourse(
            id: id,
            name: id,
            teacher: nil,
            room: nil,
            campus: nil,
            weekday: weekday,
            startPeriod: startPeriod,
            endPeriod: endPeriod,
            startTime: startTime,
            endTime: endTime,
            weeks: weeks
        )
    }

    private func instant(_ value: String) -> Date {
        ISO8601DateFormatter().date(from: value)!
    }

    func testEnvelopeRoundTripPreservesAuthoritativePeriods() throws {
        let value = fixture()
        XCTAssertEqual(try ScheduleEnvelope.decode(value.encoded()), value)
        XCTAssertEqual(value.displayPeriods.map(\.number), [1, 2, 3])
    }

    func testUnsupportedSchemaVersionIsRejected() throws {
        var json = try JSONSerialization.jsonObject(with: fixture().encoded()) as! [String: Any]
        json[ScheduleWireProtocol.Key.schemaVersion] = ScheduleWireProtocol.schemaVersion + 1
        let data = try JSONSerialization.data(withJSONObject: json)

        XCTAssertThrowsError(try ScheduleEnvelope.decode(data)) { error in
            XCTAssertEqual(error as? ScheduleFailure, .unsupportedVersion)
        }
    }

    func testInvalidPayloadDoesNotOverwriteValidCache() throws {
        let storage = MemoryScheduleStorage()
        let repository = CourseRepository(storage: storage)
        let original = fixture()
        try repository.accept(original.encoded())
        var json = try JSONSerialization.jsonObject(with: original.encoded()) as! [String: Any]
        json["timezone"] = "Not/A-Timezone"
        let invalid = try JSONSerialization.data(withJSONObject: json)

        XCTAssertThrowsError(try repository.accept(invalid))
        XCTAssertEqual(repository.snapshot, original)
        XCTAssertEqual(storage.writes, 1)
        XCTAssertEqual(repository.error, .invalidData)
    }

    func testContinuousOddEvenAndDiscreteWeeksRemainDistinct() {
        let snapshot = fixture(courses: [
            course(id: "continuous", weeks: [1, 2, 3, 4]),
            course(id: "odd", weeks: [1, 3]),
            course(id: "even", weeks: [2, 4]),
            course(id: "discrete", weeks: [1, 4]),
        ])
        let mondays = ["2025-12-29", "2026-01-05", "2026-01-12", "2026-01-19"]
            .compactMap(snapshot.date)

        XCTAssertEqual(Set(snapshot.courses(on: mondays[0]).map(\.id)), ["continuous", "odd", "discrete"])
        XCTAssertEqual(Set(snapshot.courses(on: mondays[1]).map(\.id)), ["continuous", "even"])
        XCTAssertEqual(Set(snapshot.courses(on: mondays[2]).map(\.id)), ["continuous", "odd"])
        XCTAssertEqual(Set(snapshot.courses(on: mondays[3]).map(\.id)), ["continuous", "even", "discrete"])
    }

    func testTodayCurrentAndNextCourseSelection() {
        let current = course(id: "current", weeks: [2])
        let next = course(
            id: "next",
            startPeriod: 3,
            endPeriod: 3,
            startTime: "09:55",
            endTime: "10:40",
            weeks: [2]
        )
        let snapshot = fixture(courses: [current, next])
        let now = instant("2026-01-05T00:10:00Z") // 08:10 in Asia/Shanghai.

        XCTAssertEqual(snapshot.courses(on: now).map(\.id), ["current", "next"])
        XCTAssertEqual(snapshot.currentCourse(at: now)?.id, "current")
        XCTAssertEqual(snapshot.nextCourseOccurrence(at: now)?.course.id, "next")
    }

    func testWidgetTimelineCountsDownTheClassThatIsOn() {
        let current = course(id: "current", weeks: [2])
        let next = course(id: "next", startPeriod: 3, endPeriod: 3, startTime: "09:55", endTime: "10:40", weeks: [2])
        let snapshot = fixture(courses: [current, next])
        let now = instant("2026-01-05T01:37:20Z") // 09:37:20 in Asia/Shanghai.
        let end = instant("2026-01-05T01:40:00Z")
        let nextStart = instant("2026-01-05T01:55:00Z")
        let nextEnd = instant("2026-01-05T02:40:00Z")

        let plan = WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: now)
        let dates = plan.dates
        // Each whole minute left of the class on, its end, then the next class from start to end.
        XCTAssertEqual(Array(dates.prefix(6)), [
            now, instant("2026-01-05T01:38:00Z"), instant("2026-01-05T01:39:00Z"), end,
            nextStart, instant("2026-01-05T01:56:00Z"),
        ])
        XCTAssertTrue(dates.contains(nextEnd))
        // Midnight has an entry of its own: 「明天」 becomes 「今天」 there.
        XCTAssertEqual(dates.last, instant("2026-01-05T16:00:00Z"))
        XCTAssertEqual(dates, dates.sorted())
        // The next timeline is asked for when this class ends.
        XCTAssertEqual(plan.reload, end)

        XCTAssertEqual(WatchScheduleWidgetConfiguration.currentOccurrence(in: snapshot, at: now)?.course.id, "current")
        XCTAssertNil(WatchScheduleWidgetConfiguration.currentOccurrence(in: snapshot, at: end))
        XCTAssertEqual(WatchScheduleWidgetConfiguration.currentOccurrence(in: snapshot, at: nextStart)?.course.id, "next")
        XCTAssertEqual(WatchScheduleWidgetConfiguration.remainingMinutes(until: end, at: now), 3)
        XCTAssertEqual(WatchScheduleWidgetConfiguration.remainingMinutes(until: end, at: instant("2026-01-05T01:39:00Z")), 1)
        XCTAssertEqual(WatchScheduleWidgetConfiguration.remainingMinutes(until: end, at: instant("2026-01-05T01:39:40Z")), 1)
    }

    func testWidgetTimelineIsAskedForAgainAtTheNextBoundary() {
        let now = instant("2026-01-04T23:00:00Z") // Monday 07:00 in Asia/Shanghai.
        // Nothing cached: most often a first sync still on its way.
        XCTAssertEqual(
            WatchScheduleWidgetConfiguration.timelinePlan(for: nil, startingAt: now),
            WatchWidgetTimelinePlan(dates: [now], reload: now.addingTimeInterval(300))
        )

        let long = course(id: "long", startPeriod: 1, endPeriod: 3, startTime: "08:00", endTime: "10:40", weeks: [2])
        let tuesday = course(id: "tuesday", weekday: 2, weeks: [2])
        let snapshot = fixture(courses: [long, tuesday])
        let start = instant("2026-01-05T00:00:00Z")
        let end = instant("2026-01-05T02:40:00Z")
        let midnight = instant("2026-01-05T16:00:00Z")

        // Before the first class: reload when it starts, with an entry where
        // the Smart Stack window opens and the boundaries of tomorrow's class.
        let morning = WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: now)
        XCTAssertEqual(morning.reload, start)
        XCTAssertEqual(Array(morning.dates.prefix(3)), [now, instant("2026-01-04T23:40:00Z"), start])
        XCTAssertTrue(morning.dates.contains(instant("2026-01-06T00:00:00Z")))
        XCTAssertTrue(morning.dates.contains(instant("2026-01-06T01:40:00Z")))
        // Ninety minutes counted down across today and tomorrow, no more.
        XCTAssertEqual(morning.dates.count, 3 + 90 + 4)

        // In a class of 160 minutes: the first ninety, then asked again an hour in.
        let inClass = WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: start)
        XCTAssertEqual(inClass.reload, start.addingTimeInterval(3600))
        XCTAssertEqual(inClass.dates.filter { $0 > start && $0 < end }.count, 90)
        XCTAssertEqual(inClass.dates[1], start.addingTimeInterval(60))
        XCTAssertFalse(inClass.dates.contains(start.addingTimeInterval(91 * 60)))

        // After it, with the next class tomorrow: midnight.
        let afternoon = WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: end)
        XCTAssertEqual(afternoon.reload, midnight)
        XCTAssertEqual(Array(afternoon.dates.prefix(2)), [end, midnight])
    }

    func testWidgetRelevanceCoversTheWaitTheClassAndTheBreak() {
        let first = course(id: "first", weeks: [2])
        let second = course(id: "second", startPeriod: 3, endPeriod: 3, startTime: "09:55", endTime: "10:40", weeks: [2])
        let evening = course(id: "evening", startPeriod: 9, endPeriod: 10, startTime: "18:30", endTime: "20:10", weeks: [2])
        let snapshot = fixture(
            periods: [
                SchedulePeriod(number: 1, startTime: "08:00", endTime: "08:45"),
                SchedulePeriod(number: 2, startTime: "08:55", endTime: "09:40"),
                SchedulePeriod(number: 3, startTime: "09:55", endTime: "10:40"),
                SchedulePeriod(number: 9, startTime: "18:30", endTime: "19:15"),
                SchedulePeriod(number: 10, startTime: "19:25", endTime: "20:10"),
            ],
            courses: [first, second, evening]
        )
        let now = instant("2026-01-04T23:00:00Z") // Monday 07:00 in Asia/Shanghai.
        func window(_ phase: WatchCourseRelevanceWindow.Phase, _ start: String, _ end: String, _ id: String) -> WatchCourseRelevanceWindow {
            WatchCourseRelevanceWindow(phase: phase, start: instant(start), end: instant(end), courseID: "2026-01-05:" + id)
        }

        // Twenty minutes before the first class; the fifteen-minute break is
        // both a break and the wait for the second; the evening class is too
        // far from the morning to make the afternoon a break.
        XCTAssertEqual(WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: now), [
            window(.beforeClass, "2026-01-04T23:40:00Z", "2026-01-05T00:00:00Z", "first"),
            window(.inClass, "2026-01-05T00:00:00Z", "2026-01-05T01:40:00Z", "first"),
            window(.betweenClasses, "2026-01-05T01:40:00Z", "2026-01-05T01:55:00Z", "second"),
            window(.beforeClass, "2026-01-05T01:40:00Z", "2026-01-05T01:55:00Z", "second"),
            window(.inClass, "2026-01-05T01:55:00Z", "2026-01-05T02:40:00Z", "second"),
            window(.beforeClass, "2026-01-05T10:10:00Z", "2026-01-05T10:30:00Z", "evening"),
            window(.inClass, "2026-01-05T10:30:00Z", "2026-01-05T12:10:00Z", "evening"),
        ])
        XCTAssertEqual([WatchCourseRelevanceWindow.Phase.inClass, .betweenClasses, .beforeClass].map(\.score), [100, 80, 70])

        func phase(_ value: String) -> WatchCourseRelevanceWindow.Phase? {
            WatchScheduleWidgetConfiguration.currentRelevanceWindow(in: snapshot, at: instant(value))?.phase
        }
        XCTAssertNil(phase("2026-01-04T23:39:59Z"))
        XCTAssertEqual(phase("2026-01-04T23:40:00Z"), .beforeClass)
        XCTAssertEqual(phase("2026-01-05T01:00:00Z"), .inClass)
        // A break outranks the wait it overlaps.
        XCTAssertEqual(phase("2026-01-05T01:45:00Z"), .betweenClasses)
        XCTAssertEqual(phase("2026-01-05T01:55:00Z"), .inClass)
        XCTAssertNil(phase("2026-01-05T02:45:00Z"))
        XCTAssertNil(phase("2026-01-05T12:10:00Z"))

        // A class that is over brings nothing forward.
        XCTAssertEqual(WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: instant("2026-01-05T03:00:00Z")).first,
                       window(.beforeClass, "2026-01-05T10:10:00Z", "2026-01-05T10:30:00Z", "evening"))
    }

    func testWidgetRelevanceStopsAtTheHorizon() {
        // Monday 08:00 to 09:40 every week; Saturday 08:30 is forty-eight
        // hours before the middle of the next one.
        let snapshot = fixture()
        let now = instant("2026-01-10T00:30:00Z")
        let windows = WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: now)
        XCTAssertEqual(windows.map(\.phase), [.beforeClass, .inClass])
        XCTAssertEqual(windows.last?.end, now.addingTimeInterval(WatchScheduleWidgetConfiguration.relevanceHorizon))
        XCTAssertLessThanOrEqual(windows.count, WatchScheduleWidgetConfiguration.relevanceMaximumWindows)

        // The cut moves with the clock; that alone is nothing to tell WidgetKit.
        var publication = WatchWidgetPublication()
        XCTAssertTrue(publication.record(snapshot, at: now))
        XCTAssertFalse(publication.record(snapshot, at: now.addingTimeInterval(60)))
    }

    func testComplicationsShowNoClassesOffTermOrOnAWeekThePhoneHasNotSent() {
        let snapshot = fixture(coveredWeeks: [1, 2])
        func notice(_ value: String) -> WatchScheduleNotice? {
            WatchScheduleWidgetConfiguration.notice(in: snapshot, at: instant(value))
        }
        XCTAssertNil(notice("2026-01-04T23:00:00Z"))
        // Week 3 is inside the term and was never sent.
        XCTAssertEqual(notice("2026-01-12T00:10:00Z"), .stale)
        // Either side of a term that starts in December.
        XCTAssertEqual(notice("2025-12-27T23:00:00Z"), .vacation(.winter))
        XCTAssertEqual(notice("2026-01-26T00:10:00Z"), .vacation(.winter))

        // A notice leaves nothing to bring forward and nothing to count down.
        let stale = instant("2026-01-12T00:10:00Z")
        XCTAssertTrue(WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: stale).isEmpty)
        XCTAssertNil(WatchScheduleWidgetConfiguration.nextOccurrence(in: snapshot, at: stale))
        XCTAssertEqual(
            WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: stale),
            WatchWidgetTimelinePlan(dates: [stale, instant("2026-01-12T16:00:00Z")], reload: instant("2026-01-12T16:00:00Z"))
        )
        // Not even for the first morning of the term, seen from the day before.
        let eve = instant("2025-12-28T12:00:00Z") // Sunday 20:00 in Asia/Shanghai.
        XCTAssertTrue(WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: eve).isEmpty)
        XCTAssertNil(WatchScheduleWidgetConfiguration.nextOccurrence(in: snapshot, at: eve))
        // The timeline still turns over into the term at midnight.
        let plan = WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: eve)
        XCTAssertEqual(plan.reload, instant("2025-12-28T16:00:00Z"))
        XCTAssertTrue(plan.dates.contains(instant("2025-12-29T00:00:00Z")))
        // The last evening of week 2 looks ahead to a Monday it knows nothing about.
        XCTAssertTrue(WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: instant("2026-01-11T12:00:00Z")).isEmpty)

        // A snapshot fetched a week ago still lists the weeks it covers.
        let old = fixture()
        XCTAssertTrue(old.isStale(at: stale))
        XCTAssertNil(WatchScheduleWidgetConfiguration.notice(in: old, at: stale))
        XCTAssertEqual(WatchScheduleWidgetConfiguration.currentOccurrence(in: old, at: stale)?.course.id, "course-1")
    }

    func testVacationIsNamedByTheTermOrElseTheMonth() {
        func kind(_ ended: Bool, _ startMonth: Int?, _ distance: Int?, _ month: Int) -> WatchVacationKind {
            .resolve(termEnded: ended, termStartMonth: startMonth, distance: distance, month: month)
        }
        // An autumn term that ended, a spring term about to start.
        XCTAssertEqual(kind(true, 9, 10, 1), .winter)
        XCTAssertEqual(kind(false, 3, 20, 2), .winter)
        XCTAssertEqual(kind(true, 2, 5, 7), .summer)
        XCTAssertEqual(kind(false, 9, 20, 8), .summer)
        // Too far from the term, or no telling term: the month decides.
        XCTAssertEqual(kind(true, 9, 150, 7), .summer)
        XCTAssertEqual(kind(true, 9, 150, 5), .other)
        XCTAssertEqual(kind(false, 5, 3, 12), .winter)
        XCTAssertEqual(kind(false, nil, nil, 10), .other)
        XCTAssertEqual([WatchVacationKind.winter, .summer, .other].map(\.title), ["寒假ing", "暑假ing", "放假ing"])
    }

    func testRestStateTellsAFreeDayFromOneWhoseClassesAreOver() {
        let snapshot = fixture()
        // Monday of week 2 has a class from 08:00 to 09:40; Tuesday has none.
        let afterClass = instant("2026-01-05T03:00:00Z")
        XCTAssertNil(snapshot.currentCourse(at: afterClass))
        XCTAssertEqual(WatchScheduleWidgetConfiguration.restState(in: snapshot, at: afterClass), .finished)
        XCTAssertEqual(WatchScheduleWidgetConfiguration.restState(in: snapshot, at: instant("2026-01-06T03:00:00Z")), .freeDay)
        // A day off the phone resolved has no class to have finished.
        XCTAssertEqual(WatchScheduleWidgetConfiguration.restState(in: datedFixture(), at: afterClass), .freeDay)

        XCTAssertEqual([WatchRestState.freeDay, .finished].map(\.title), ["无课", "已完成"])
        XCTAssertEqual([WatchRestState.freeDay, .finished].map(\.detail), ["今天没有课程", "今天课程已结束"])
        XCTAssertEqual([WatchRestState.freeDay, .finished].map(\.heading), ["今天没有课", "今天的课上完了"])
    }

    func testWatchDayFeaturesOneClassAndListsTheRest() {
        let first = course(id: "first", weeks: [2])
        let second = course(id: "second", startPeriod: 3, endPeriod: 3, startTime: "09:55", endTime: "10:40", weeks: [2])
        let tuesday = course(id: "tuesday", weekday: 2, weeks: [2])
        let snapshot = fixture(courses: [first, second, tuesday])
        let calendar = snapshot.calendar
        let monday = instant("2026-01-04T16:00:00Z") // 00:00 on Monday of week 2 in Asia/Shanghai.
        func sections(on day: Date, at now: String) -> WatchDayCourses {
            WatchDayCourses(courses: snapshot.courses(on: day), on: day, now: instant(now), calendar: calendar)
        }

        // Before the first bell, and through the first class.
        XCTAssertEqual(sections(on: monday, at: "2026-01-04T23:30:00Z").featured?.id, "first")
        XCTAssertEqual(sections(on: monday, at: "2026-01-05T00:10:00Z").featured?.id, "first")
        XCTAssertEqual(sections(on: monday, at: "2026-01-05T00:10:00Z").remaining.map(\.id), ["second"])
        // A class is over from the minute it ends; the break belongs to the next one.
        XCTAssertEqual(sections(on: monday, at: "2026-01-05T01:40:00Z").featured?.id, "second")
        XCTAssertTrue(sections(on: monday, at: "2026-01-05T01:40:00Z").remaining.isEmpty)
        // After the last class nothing is featured and nothing is left to list.
        let evening = sections(on: monday, at: "2026-01-05T03:00:00Z")
        XCTAssertNil(evening.featured)
        XCTAssertTrue(evening.remaining.isEmpty)
        // The next morning the day gone by lists every class and features none.
        let past = sections(on: monday, at: "2026-01-06T00:10:00Z")
        XCTAssertNil(past.featured)
        XCTAssertEqual(past.remaining.map(\.id), ["first", "second"])
        // A day ahead opens on its first class, whatever the clock says.
        let ahead = sections(on: instant("2026-01-05T16:00:00Z"), at: "2026-01-05T03:00:00Z")
        XCTAssertEqual(ahead.featured?.id, "tuesday")
        XCTAssertTrue(ahead.remaining.isEmpty)
    }

    func testWatchCourseClockCountsToTheStartThenToTheEnd() {
        let lesson = course(id: "lesson", weeks: [2]) // 08:00 to 09:40.
        let calendar = fixture().calendar
        let monday = instant("2026-01-04T16:00:00Z")
        func clock(_ now: String, on day: Date? = nil) -> WatchCourseClock {
            WatchCourseClock(course: lesson, on: day ?? monday, now: instant(now), calendar: calendar)
        }

        let before = clock("2026-01-04T22:29:30Z") // 06:29:30.
        XCTAssertEqual(before.remainingMinutes, 91)
        XCTAssertEqual(before.countdownLabel, "距上课")
        XCTAssertEqual(before.status, "待上课")
        XCTAssertNil(before.progress)
        XCTAssertFalse(before.isCurrent)

        let during = clock("2026-01-05T00:25:00Z") // 08:25, a quarter of the way through.
        XCTAssertTrue(during.isCurrent)
        XCTAssertEqual(during.remainingMinutes, 75)
        XCTAssertEqual(during.countdownLabel, "距下课")
        XCTAssertEqual(during.status, "正在上课")
        XCTAssertEqual(during.progress ?? 0, 0.25, accuracy: 0.0001)
        // The last minute still reads one minute.
        XCTAssertEqual(clock("2026-01-05T01:39:10Z").remainingMinutes, 1)

        let after = clock("2026-01-05T01:40:00Z")
        XCTAssertTrue(after.hasEnded)
        XCTAssertFalse(after.isCurrent)
        XCTAssertNil(after.remainingMinutes)
        XCTAssertNil(after.countdownLabel)
        XCTAssertEqual(after.status, "已结束")

        // Seen from another day there is nothing to count and no status to give.
        let tomorrow = clock("2026-01-04T00:25:00Z")
        XCTAssertFalse(tomorrow.isToday)
        XCTAssertFalse(tomorrow.hasEnded)
        XCTAssertNil(tomorrow.remainingMinutes)
        XCTAssertNil(tomorrow.status)
        let yesterday = clock("2026-01-06T00:25:00Z")
        XCTAssertFalse(yesterday.hasEnded)
        XCTAssertNil(yesterday.status)
    }

    func testWatchWeekChartCountsEachDayAndTellsUnsyncedFromFree() {
        let snapshot = fixture(courses: [
            course(id: "monday", weeks: [1, 2]),
            course(id: "monday-late", startPeriod: 3, endPeriod: 3, startTime: "09:55", endTime: "10:40", weeks: [2]),
            course(id: "friday", weekday: 5, weeks: [1, 2]),
        ], coveredWeeks: [1, 2])
        // Any day of week 2 gives the same Monday-to-Sunday week.
        let week = snapshot.weekDays(containing: instant("2026-01-07T03:00:00Z"))
        XCTAssertEqual(week.map(\.weekday), ["一", "二", "三", "四", "五", "六", "日"])
        XCTAssertEqual(week.map(\.dayNumber), [5, 6, 7, 8, 9, 10, 11])
        XCTAssertEqual(week.map(\.courseCount), [2, 0, 0, 0, 1, 0, 0])
        XCTAssertEqual(week.first?.date, instant("2026-01-04T16:00:00Z"))
        XCTAssertEqual(snapshot.weekDays(containing: instant("2026-01-10T17:00:00Z")).map(\.dayNumber), [5, 6, 7, 8, 9, 10, 11])
        // Week 3 is in the term and was never sent: unknown, not free.
        XCTAssertEqual(snapshot.weekDays(containing: instant("2026-01-12T03:00:00Z")).map(\.courseCount), Array(repeating: nil, count: 7))
        // The week after the term has no classes to count.
        XCTAssertEqual(snapshot.weekDays(containing: instant("2026-01-27T03:00:00Z")).map(\.courseCount), Array(repeating: 0, count: 7))
        // A day off the phone resolved counts none.
        XCTAssertEqual(datedFixture().weekDays(containing: instant("2026-01-05T03:00:00Z")).first?.courseCount, 0)
    }

    func testWatchVacationCountsDownOnlyToATermWithClasses() {
        let snapshot = fixture()
        XCTAssertNil(snapshot.vacation(on: instant("2026-01-05T03:00:00Z")))
        // Nine days before a term that starts on 29 December.
        let before = snapshot.vacation(on: instant("2025-12-20T03:00:00Z"))
        XCTAssertEqual(before, WatchVacation(kind: .winter, daysUntilTerm: 9))
        XCTAssertEqual(before?.countdown, "距开学还有 9 天")
        XCTAssertEqual(snapshot.vacation(on: instant("2025-12-28T15:59:00Z"))?.daysUntilTerm, 1)
        // Once the term is over nothing says when the next one starts.
        let after = snapshot.vacation(on: instant("2026-01-26T03:00:00Z"))
        XCTAssertEqual(after, WatchVacation(kind: .winter, daysUntilTerm: nil))
        XCTAssertNil(after?.countdown)
        // Dates without a timetable are not a start to count down to.
        XCTAssertEqual(fixture(courses: []).vacation(on: instant("2025-12-20T03:00:00Z")), WatchVacation(kind: .winter, daysUntilTerm: nil))
        XCTAssertEqual([WatchVacationKind.winter, .summer, .other].map(\.name), ["寒假", "暑假", "假期"])

        // A holiday is not a stale cache: only its age makes a snapshot stale.
        let fresh = fixture(generatedAt: instant("2026-01-25T12:00:00Z"))
        XCTAssertFalse(fresh.isStale(at: instant("2026-01-26T03:00:00Z")))
        XCTAssertTrue(fresh.isStale(at: instant("2026-01-27T03:00:00Z")))
    }

    func testWatchPagesCoverTheTermAndTodayOutsideIt() {
        let snapshot = fixture(courses: [course(id: "monday", weeks: [1, 2])], coveredWeeks: [1, 2])
        // Inside the term: a page a date, 29 December to 25 January.
        let inTerm = WatchSchedulePages(snapshot: snapshot, now: instant("2026-01-07T03:00:00Z"))
        XCTAssertEqual(inTerm.days.count, 28)
        XCTAssertEqual(inTerm.days.first?.id, 20251229)
        XCTAssertEqual(inTerm.days.last?.id, 20260125)
        XCTAssertEqual(inTerm.todayID, 20260107)
        XCTAssertEqual(inTerm.groups.map(\.week), [1, 2, 3, 4])
        XCTAssertEqual(inTerm.groups.map(\.pages.count), [7, 7, 7, 7])
        XCTAssertEqual(inTerm.index(of: 20251229), 0)
        XCTAssertEqual(inTerm.page(on: instant("2026-01-07T15:59:00Z"))?.id, 20260107)
        XCTAssertNil(inTerm.page(20260126))
        // A date that has no page falls back to today, never to nothing.
        XCTAssertEqual(inTerm.selection(20260105)?.id, 20260105)
        XCTAssertEqual(inTerm.selection(0)?.id, 20260107)
        XCTAssertEqual(inTerm.adjacent(to: 20260107, offset: 1)?.id, 20260108)
        XCTAssertEqual(inTerm.adjacent(to: 20251231, offset: 1)?.id, 20260101)
        XCTAssertNil(inTerm.adjacent(to: 20251229, offset: -1))
        XCTAssertNil(inTerm.adjacent(to: 20260125, offset: 1))
        // The week's chart is the envelope's own, whichever of its days asks.
        XCTAssertEqual(inTerm.week(containing: instant("2026-01-07T03:00:00Z")),
                       snapshot.weekDays(containing: instant("2026-01-05T03:00:00Z")))

        // Outside the term today has a page of its own, before or after the rest.
        let before = WatchSchedulePages(snapshot: snapshot, now: instant("2025-12-20T03:00:00Z"))
        XCTAssertEqual(before.days.count, 29)
        XCTAssertEqual(before.days.first?.id, 20251220)
        XCTAssertEqual(before.groups.map(\.week), [0, 1, 2, 3, 4])
        XCTAssertEqual(before.selection(0)?.id, 20251220)
        XCTAssertEqual(before.adjacent(to: 20251220, offset: 1)?.id, 20251229)
        let after = WatchSchedulePages(snapshot: snapshot, now: instant("2026-01-27T03:00:00Z"))
        XCTAssertEqual(after.days.last?.id, 20260127)
        XCTAssertEqual(after.groups.last?.week, 0)

        // What the date list says of a day.
        XCTAssertEqual(snapshot.daySummary(on: instant("2026-01-05T03:00:00Z")), "1 节课")
        XCTAssertEqual(snapshot.daySummary(on: instant("2026-01-06T03:00:00Z")), "无课")
        XCTAssertEqual(snapshot.daySummary(on: instant("2026-01-12T03:00:00Z")), "未同步")
        XCTAssertEqual(snapshot.daySummary(on: instant("2025-12-20T03:00:00Z")), "寒假")
        XCTAssertEqual(course(id: "single", startPeriod: 12, endPeriod: 12, startTime: "20:20", endTime: "21:05", weeks: [1]).periodLabel, "第 12 节")
        XCTAssertEqual(course(id: "double", weeks: [1]).periodLabel, "第 1–2 节")
    }

    func testWatchPagesAreKeptUntilTheTimetableOrTheDayChanges() {
        let snapshot = fixture()
        let cache = WatchSchedulePageCache()
        let morning = cache.pages(for: snapshot, now: instant("2026-01-07T01:00:00Z"))
        // A minute later, and the same timetable decoded again, are the same pages.
        XCTAssertTrue(cache.pages(for: snapshot, now: instant("2026-01-07T01:01:00Z")) === morning)
        XCTAssertTrue(cache.pages(for: fixture(), now: instant("2026-01-07T15:59:00Z")) === morning)
        // Midnight in the timetable's zone, or another timetable, builds them anew.
        let nextDay = cache.pages(for: snapshot, now: instant("2026-01-07T16:00:00Z"))
        XCTAssertFalse(nextDay === morning)
        XCTAssertEqual(nextDay.todayID, 20260108)
        let other = cache.pages(for: fixture(courses: []), now: instant("2026-01-07T16:00:00Z"))
        XCTAssertFalse(other === nextDay)
        XCTAssertTrue(other.snapshot.courses.isEmpty)
    }

    func testWatchSyncStatusSpeaksFromTheWatchsSide() {
        func status(_ state: ScheduleDisplayState, _ issue: ScheduleFailure? = nil) -> String {
            state.watchStatus(connectionIssue: issue)
        }
        XCTAssertEqual(status(.valid), "课表已同步，可离线查看。")
        XCTAssertEqual(status(.refreshing), "正在请求 iPhone 同步。")
        XCTAssertEqual(status(.offlineCache, .unavailable), "等待 iPhone 连接，可查看离线课表。")
        XCTAssertEqual(status(.offlineCache), "等待 iPhone 连接，可查看离线课表。")
        // What stands in the way is named, in the Watch's words and not the phone's.
        XCTAssertEqual(status(.offlineCache, .notPaired), "未检测到配对的 iPhone。")
        XCTAssertEqual(status(.failed(.notInstalled)), "请在 iPhone 上安装药大拾间。")
        XCTAssertEqual(status(.failed(.notActivated)), "正在连接 iPhone。")
        XCTAssertEqual(status(.loginRequired), ScheduleFailure.loginRequired.errorDescription)
        XCTAssertEqual(status(.awaitingFirstSync), ScheduleFailure.awaitingFirstSync.errorDescription)
        XCTAssertEqual(status(.failed(.unsupportedVersion)), ScheduleFailure.unsupportedVersion.errorDescription)
        XCTAssertFalse(status(.stale).contains("Apple Watch"))
    }

    func testComplicationDayLabelIsNilTodayThenTomorrowThenMonthAndDay() {
        let calendar = fixture().calendar
        let now = instant("2026-01-05T15:30:00Z") // 23:30 on the 5th in Asia/Shanghai.
        func label(_ value: String) -> String? {
            WatchScheduleWidgetConfiguration.dayLabel(for: instant(value), relativeTo: now, calendar: calendar)
        }
        XCTAssertNil(label("2026-01-05T00:00:00Z"))
        // Half an hour later is already tomorrow there.
        XCTAssertEqual(label("2026-01-05T16:00:00Z"), "明天")
        XCTAssertEqual(label("2026-01-07T00:00:00Z"), "1.7")
        XCTAssertEqual(label("2026-12-09T00:00:00Z"), "12.9")
    }

    func testTimezoneMidnightMovesTeachingWeekAtLocalBoundary() {
        let beforeMidnight = instant("2026-01-04T15:59:00Z")
        let afterMidnight = instant("2026-01-04T16:00:00Z")

        XCTAssertEqual(ScheduleEnvelope.teachingWeek(
            at: beforeMidnight,
            semesterStart: "2025-12-29",
            semesterEnd: "2026-01-25",
            timezone: "Asia/Shanghai"
        ), 1)
        XCTAssertEqual(ScheduleEnvelope.teachingWeek(
            at: afterMidnight,
            semesterStart: "2025-12-29",
            semesterEnd: "2026-01-25",
            timezone: "Asia/Shanghai"
        ), 2)
    }

    func testEmptyTeacherAndRoomRoundTripAsNil() throws {
        let decoded = try ScheduleEnvelope.decode(fixture().encoded())
        XCTAssertNil(decoded.courses.first?.teacher)
        XCTAssertNil(decoded.courses.first?.room)
    }

    func testCacheWriteCanBeRestoredOnColdStart() throws {
        let storage = MemoryScheduleStorage()
        let original = fixture()
        try CourseRepository(storage: storage).accept(original.encoded())

        let restored = CourseRepository(storage: storage)

        XCTAssertEqual(restored.snapshot, original)
        XCTAssertNil(restored.error)
    }

    func testLegacyCacheWithoutPeriodsIsAcceptedAndReconstructed() throws {
        let legacy = fixture(includePeriods: false)
        let decoded = try ScheduleEnvelope.decode(legacy.encoded())

        XCTAssertNil(decoded.periods)
        XCTAssertEqual(decoded.displayPeriods.map(\.number), [1, 2])
        XCTAssertEqual(decoded.displayPeriods.first?.startTime, "08:00")
        XCTAssertEqual(decoded.displayPeriods.last?.endTime, "09:40")
    }

    func testInvalidOverlappingPeriodsAreRejected() throws {
        let value = fixture()
        var json = try JSONSerialization.jsonObject(with: value.encoded()) as! [String: Any]
        json["periods"] = [
            ["number": 1, "startTime": "08:00", "endTime": "08:45"],
            ["number": 2, "startTime": "08:40", "endTime": "09:40"],
        ]
        let data = try JSONSerialization.data(withJSONObject: json)
        XCTAssertThrowsError(try ScheduleEnvelope.decode(data))
    }

    func testDuplicateSnapshotsWriteAndPublishOnlyOnce() throws {
        let storage = MemoryScheduleStorage()
        let repository = CourseRepository(storage: storage)
        let transport = MockScheduleTransport()
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: repository, transport: transport)
        var changes = 0
        coordinator.onSnapshotChange = { changes += 1 }
        let data = try fixture().encoded()

        _ = try transport.onSnapshot?(data)
        _ = try transport.onSnapshot?(data)

        XCTAssertEqual(storage.writes, 1)
        XCTAssertEqual(changes, 1)
    }

    func testPhoneStartDoesNotSendUnverifiedCacheAndTrustedSnapshotUnlocksSending() throws {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        try repository.accept(fixture().encoded())
        let transport = MockScheduleTransport()
        let provider = MockScheduleProvider()
        let coordinator = ScheduleSyncCoordinator(role: .phone, repository: repository, transport: transport, provider: provider)

        coordinator.start()
        coordinator.start()

        XCTAssertEqual(transport.activations, 1)
        coordinator.foreground()
        transport.onConnectionChange?()
        coordinator.fail(.sourceUnavailable)
        XCTAssertTrue(transport.sent.isEmpty)
        XCTAssertNil(transport.statuses.last?.1)
        provider.onSnapshot?(try fixture().encoded())
        XCTAssertEqual(transport.sent.count, 1)
        coordinator.sendLatest()
        XCTAssertEqual(transport.sent.count, 1)
    }

    func testPhoneTransportFailureIsReportedWithoutDroppingCache() throws {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        let original = fixture()
        try repository.accept(original.encoded())
        let transport = MockScheduleTransport()
        transport.snapshotFailure = .syncFailed
        let provider = MockScheduleProvider()
        let coordinator = ScheduleSyncCoordinator(role: .phone, repository: repository, transport: transport, provider: provider)

        coordinator.start()
        provider.onSnapshot?(try original.encoded())

        XCTAssertEqual(coordinator.state(), .failed(.syncFailed))
        XCTAssertEqual(repository.snapshot, original)
        XCTAssertTrue(transport.sent.isEmpty)
    }

    func testPhoneSendsTheSnapshotAgainAfterItsTransferFailed() throws {
        let transport = MockScheduleTransport()
        let provider = MockScheduleProvider()
        let coordinator = ScheduleSyncCoordinator(role: .phone, repository: CourseRepository(storage: MemoryScheduleStorage()),
                                                  transport: transport, provider: provider)
        coordinator.start()
        provider.onSnapshot?(try fixture().encoded())
        XCTAssertEqual(transport.sent.count, 1)

        // The file carrying a large snapshot did not get through.
        transport.onError?(.syncFailed)
        XCTAssertEqual(coordinator.state(), .failed(.syncFailed))
        transport.onConnectionChange?()

        XCTAssertEqual(transport.sent.count, 2)
        XCTAssertNil(coordinator.error)
        coordinator.sendLatest()
        XCTAssertEqual(transport.sent.count, 2)
    }

    func testWatchRefreshRequestFailureIsReported() {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        let transport = MockScheduleTransport()
        transport.refreshResult = .failure(.unavailable)
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: repository, transport: transport)
        coordinator.start()

        coordinator.refresh()

        XCTAssertEqual(coordinator.state(), .failed(.unavailable))
        XCTAssertFalse(coordinator.refreshing)
    }

    func testAccountChangeClearsPhoneCacheBeforePublishingLoginRequired() throws {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        try repository.accept(fixture().encoded())
        let transport = MockScheduleTransport()
        let coordinator = ScheduleSyncCoordinator(role: .phone, repository: repository, transport: transport)
        coordinator.start()

        coordinator.clearForAccountChange()

        XCTAssertNil(repository.snapshot)
        XCTAssertEqual(coordinator.state(), .loginRequired)
        XCTAssertEqual(transport.statuses.map(\.0), [.loginRequired])
        XCTAssertNil(transport.statuses.last?.1)
    }

    func testWatchClearEventRemovesCachedSnapshot() throws {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        try repository.accept(fixture().encoded())
        let transport = MockScheduleTransport()
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: repository, transport: transport)
        var changes = 0
        coordinator.onSnapshotChange = { changes += 1 }

        transport.onClear?()

        XCTAssertNil(repository.snapshot)
        XCTAssertEqual(changes, 1)
    }

    // MARK: Dated days

    private func datedFixture(generatedAt: Date? = nil, coveredWeeks: [Int] = [1, 2, 3, 4]) -> ScheduleEnvelope {
        var days: [ScheduleDatedDay] = []
        if coveredWeeks.contains(2) {
            // Monday of week 2 is a day off.
            days.append(ScheduleDatedDay(date: "2026-01-05", note: "放假，不上课", courses: []))
        }
        if coveredWeeks.contains(3) {
            // Monday of week 3: the class keeps clock times of its own.
            days.append(ScheduleDatedDay(date: "2026-01-12", note: nil, courses: [
                course(id: "course-1", startTime: "08:10", endTime: "09:30", weeks: [3]),
            ]))
        }
        return fixture(generatedAt: generatedAt, coveredWeeks: coveredWeeks, days: days)
    }

    func testDatedDayIsTheWholeTruthForItsDate() throws {
        let snapshot = datedFixture()
        try snapshot.validate()
        let holiday = try XCTUnwrap(snapshot.date("2026-01-05"))
        let ownTimes = try XCTUnwrap(snapshot.date("2026-01-12"))

        // The pattern says Monday 08:00; the phone's answer for the date wins.
        XCTAssertTrue(snapshot.courses(on: holiday).isEmpty)
        XCTAssertEqual(snapshot.day(on: holiday)?.note, "放假，不上课")
        XCTAssertNil(snapshot.currentCourse(at: instant("2026-01-05T00:10:00Z")))
        XCTAssertEqual(snapshot.courses(on: ownTimes).map(\.startTime), ["08:10"])
        XCTAssertNil(snapshot.currentCourse(at: instant("2026-01-12T00:05:00Z")))
        XCTAssertEqual(snapshot.currentCourse(at: instant("2026-01-12T00:15:00Z"))?.endTime, "09:30")
        XCTAssertNil(snapshot.currentCourse(at: instant("2026-01-12T01:35:00Z")))

        // The next class after the holiday morning is the one a week later, at its own time.
        let next = try XCTUnwrap(snapshot.nextCourseOccurrence(at: instant("2026-01-04T23:00:00Z")))
        XCTAssertEqual(next.date, ownTimes)
        XCTAssertEqual(next.course.startTime, "08:10")

        // Every other date still follows the weekly pattern.
        let plain = try XCTUnwrap(snapshot.date("2026-01-19"))
        XCTAssertNil(snapshot.day(on: plain))
        XCTAssertEqual(snapshot.courses(on: plain).map(\.startTime), ["08:00"])
    }

    func testComplicationsFollowDatedDays() throws {
        let snapshot = datedFixture()
        // Sunday night before the day off: nothing to bring forward on Monday.
        let windows = WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: instant("2026-01-04T23:00:00Z"))
        XCTAssertTrue(windows.isEmpty)
        XCTAssertNil(WatchScheduleWidgetConfiguration.currentOccurrence(in: snapshot, at: instant("2026-01-05T00:10:00Z")))

        // A class with its own times is counted down to its own end.
        let now = instant("2026-01-12T01:27:30Z") // 09:27:30 in Asia/Shanghai.
        let dates = WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: now).dates
        XCTAssertEqual(Array(dates.prefix(4)), [
            now, instant("2026-01-12T01:28:00Z"), instant("2026-01-12T01:29:00Z"), instant("2026-01-12T01:30:00Z"),
        ])
        XCTAssertEqual(
            WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, at: instant("2026-01-11T23:00:00Z")).first,
            WatchCourseRelevanceWindow(
                phase: .beforeClass, start: instant("2026-01-11T23:50:00Z"), end: instant("2026-01-12T00:10:00Z"),
                courseID: "2026-01-12:course-1"
            )
        )
    }

    func testEnvelopesWithAndWithoutDatedDaysBothDecode() throws {
        let dated = datedFixture()
        XCTAssertEqual(try ScheduleEnvelope.decode(dated.encoded()), dated)

        // A phone app from before dated days sends no such field.
        let plain = fixture()
        let json = try JSONSerialization.jsonObject(with: plain.encoded()) as! [String: Any]
        XCTAssertNil(json["days"])
        XCTAssertNil(try ScheduleEnvelope.decode(plain.encoded()).days)

        // A Watch app from before dated days drops the field, keeps the
        // pattern and names what it kept in its receipt.
        var legacy = try JSONSerialization.jsonObject(with: dated.encoded()) as! [String: Any]
        legacy["days"] = nil
        let kept = try ScheduleEnvelope.decode(JSONSerialization.data(withJSONObject: legacy))
        XCTAssertEqual(kept, dated.legacy())
        XCTAssertEqual(try kept.fingerprint(), try dated.legacy().fingerprint())
        XCTAssertNotEqual(try kept.fingerprint(), try dated.fingerprint())
        XCTAssertEqual(kept.courses(on: try XCTUnwrap(kept.date("2026-01-12"))).map(\.startTime), ["08:00"])
    }

    func testInvalidDatedDaysAreRejected() {
        let own = course(id: "course-1", startTime: "08:10", endTime: "09:30", weeks: [3])
        let invalid: [(String, ScheduleEnvelope)] = [
            ("outside the covered weeks", fixture(coveredWeeks: [1, 2], days: [
                ScheduleDatedDay(date: "2026-01-12", note: nil, courses: []),
            ])),
            ("outside the semester", fixture(days: [ScheduleDatedDay(date: "2026-02-02", note: nil, courses: [])])),
            ("not a date", fixture(days: [ScheduleDatedDay(date: "2026-01-32", note: nil, courses: [])])),
            ("out of order", fixture(days: [
                ScheduleDatedDay(date: "2026-01-12", note: nil, courses: []),
                ScheduleDatedDay(date: "2026-01-05", note: nil, courses: []),
            ])),
            ("twice", fixture(days: [
                ScheduleDatedDay(date: "2026-01-05", note: nil, courses: []),
                ScheduleDatedDay(date: "2026-01-05", note: "放假", courses: []),
            ])),
            ("a note of control characters", fixture(days: [ScheduleDatedDay(date: "2026-01-05", note: "放假\n", courses: [])])),
            ("a class of another weekday", fixture(days: [
                ScheduleDatedDay(date: "2026-01-13", note: nil, courses: [own]),
            ])),
            ("a class of another week", fixture(days: [
                ScheduleDatedDay(date: "2026-01-12", note: nil, courses: [
                    course(id: "course-1", startTime: "08:10", endTime: "09:30", weeks: [2, 3]),
                ]),
            ])),
            ("a period the bells do not have", fixture(days: [
                ScheduleDatedDay(date: "2026-01-12", note: nil, courses: [
                    course(id: "late", startPeriod: 4, endPeriod: 4, startTime: "10:50", endTime: "11:35", weeks: [3]),
                ]),
            ])),
            ("a class that ends before it starts", fixture(days: [
                ScheduleDatedDay(date: "2026-01-12", note: nil, courses: [
                    course(id: "course-1", startTime: "09:30", endTime: "08:10", weeks: [3]),
                ]),
            ])),
            ("the same class twice", fixture(days: [ScheduleDatedDay(date: "2026-01-12", note: nil, courses: [own, own])])),
        ]
        for (reason, value) in invalid {
            XCTAssertThrowsError(try value.validate(), reason) { error in
                XCTAssertEqual(error as? ScheduleFailure, .invalidData, reason)
            }
        }
    }

    func testWeekOnlyRefreshReplacesOnlyThatWeeksDatedDays() throws {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        try repository.accept(datedFixture().encoded())

        // Week 2 comes again without its day off; week 3 is not in this refresh.
        let weekTwo = fixture(generatedAt: instant("2026-01-06T00:00:00Z"), coveredWeeks: [2])
        try repository.accept(weekTwo.encoded())
        XCTAssertEqual(repository.snapshot?.coveredWeeks, [1, 2, 3, 4])
        XCTAssertEqual(repository.snapshot?.days?.map(\.date), ["2026-01-12"])

        // And once more with a note on its Tuesday.
        let tuesday = fixture(generatedAt: instant("2026-01-07T00:00:00Z"), coveredWeeks: [2], days: [
            ScheduleDatedDay(date: "2026-01-06", note: "运动会", courses: []),
        ])
        try repository.accept(tuesday.encoded())
        XCTAssertEqual(repository.snapshot?.days?.map(\.date), ["2026-01-06", "2026-01-12"])
        XCTAssertNoThrow(try repository.snapshot?.validate())
    }

    func testPhoneResolvesHolidaysAndMakeUpDaysIntoThePattern() throws {
        let chemistry = NativeScheduleCourse(nativeId: "chemistry", name: "化学", weekList: [1, 2],
            location: "A", startSlot: 1, endSlot: 2)
        let snapshot = NativeScheduleSnapshot(completeSemester: true, source: .jwxt,
            fetchedAt: instant("2026-01-05T00:00:00Z"),
            data: NativeScheduleResult(currentSemester: "test-semester", currentWeek: "1",
                cells: [NativeScheduleCell(day: 1, bigSlot: 1, courses: [chemistry])]),
            calendar: NativeScheduleCalendar(
                weeks: [NativeCalendarWeek(week: 1, days: ["2026-01-05"]), NativeCalendarWeek(week: 2, days: ["2026-01-12"])],
                adjustments: [
                    // Monday of week 2 is off; the Sunday before holds its classes.
                    NativeScheduleAdjustment(date: "2026-01-12", kind: "off", note: "元旦"),
                    NativeScheduleAdjustment(date: "2026-01-11", kind: "swap", source: "2026-01-12"),
                ]),
            auth: NativeScheduleAuth(authenticated: true))
        let envelope = try snapshot.watchEnvelope()
        try envelope.validate()

        XCTAssertEqual(envelope.days?.map(\.date), ["2026-01-11", "2026-01-12"])
        XCTAssertEqual(envelope.days?.map(\.note), ["上 01.12 的课", "元旦"])
        XCTAssertEqual(envelope.days?.map { $0.courses.map(\.name) }, [["化学"], []])
        // The pattern alone already says so, for a Watch app that reads nothing else.
        for value in [envelope, envelope.legacy()] {
            try value.validate()
            XCTAssertEqual(value.courses(on: try XCTUnwrap(value.date("2026-01-05"))).map(\.name), ["化学"])
            XCTAssertEqual(value.courses(on: try XCTUnwrap(value.date("2026-01-11"))).map(\.name), ["化学"])
            XCTAssertTrue(value.courses(on: try XCTUnwrap(value.date("2026-01-12"))).isEmpty)
        }
    }

    func testPhoneSendsACoursesOwnTimesOnlyInDatedDays() throws {
        let monday = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10", "2026-01-11"]
        let plain = NativeScheduleCourse(nativeId: "chemistry", name: "化学", weekList: [1], startSlot: 1, endSlot: 2)
        // Nothing the pattern cannot say: the snapshot is what it was before dated days.
        XCTAssertNil(try nativeSnapshot(days: monday, courses: [plain]).watchEnvelope().days)

        let own = NativeScheduleCourse(nativeId: "chemistry", customStartTime: "8:10", customEndTime: "09:30",
            name: "化学", weekList: [1], startSlot: 1, endSlot: 2)
        let envelope = try nativeSnapshot(days: monday, courses: [own]).watchEnvelope()
        try envelope.validate()
        // The pattern keeps the bells' times, which is all an older Watch app accepts.
        XCTAssertEqual(envelope.courses.map(\.startTime), ["08:00"])
        XCTAssertEqual(envelope.courses.map(\.endTime), ["09:40"])
        XCTAssertEqual(envelope.days?.map(\.date), ["2026-01-05"])
        XCTAssertNil(envelope.days?.first?.note)
        XCTAssertEqual(envelope.days?.first?.courses.map(\.startTime), ["08:10"])
        XCTAssertEqual(envelope.days?.first?.courses.map(\.endTime), ["09:30"])
        XCTAssertEqual(envelope.days?.first?.courses.map(\.id), envelope.courses.map(\.id))
        XCTAssertNil(envelope.currentCourse(at: instant("2026-01-05T00:05:00Z")))
        XCTAssertNotNil(envelope.legacy().currentCourse(at: instant("2026-01-05T00:05:00Z")))

        // Times that are no span of the day fall back to the bells.
        let backwards = NativeScheduleCourse(nativeId: "chemistry", customStartTime: "10:00", customEndTime: "09:00",
            name: "化学", weekList: [1], startSlot: 1, endSlot: 2)
        XCTAssertNil(try nativeSnapshot(days: monday, courses: [backwards]).watchEnvelope().days)
    }

    func testPhoneAppliesDisplayPriorityToWhatTheWatchShows() throws {
        let monday = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10", "2026-01-11"]
        let chemistry = NativeScheduleCourse(nativeId: "chemistry", name: "化学", weekList: [1], startSlot: 1, endSlot: 3)
        let lab = NativeScheduleCourse(nativeId: "lab", name: "实验", weekList: [1], startSlot: 1, endSlot: 2)
        let snapshot = nativeSnapshot(days: monday, courses: [chemistry, lab])

        let sideBySide = try snapshot.watchEnvelope()
        XCTAssertEqual(Set(sideBySide.courses.map { "\($0.name) \($0.startPeriod)-\($0.endPeriod)" }), ["化学 1-3", "实验 1-2"])

        // 实验 in front: 化学 keeps only the period left uncovered, at the bells' times.
        let placed = try snapshot.watchEnvelope(priorities: [NativeSchedulePriority.key("实验"): 1])
        try placed.validate()
        XCTAssertEqual(Set(placed.courses.map { "\($0.name) \($0.startPeriod)-\($0.endPeriod) \($0.startTime)" }),
                       ["实验 1-2 08:00", "化学 3-3 09:55"])
        XCTAssertNil(placed.days)
    }

    func testPhoneAcceptsTheReceiptOfAWatchThatDroppedDatedDays() throws {
        let transport = MockScheduleTransport()
        let provider = MockScheduleProvider()
        let coordinator = ScheduleSyncCoordinator(role: .phone, repository: CourseRepository(storage: MemoryScheduleStorage()),
                                                  transport: transport, provider: provider)
        coordinator.start()
        let dated = datedFixture()
        provider.onSnapshot?(try dated.encoded())
        XCTAssertNil(coordinator.lastSyncedAt)

        transport.onAcknowledgement?(try fixture(courses: []).fingerprint(), .now)
        XCTAssertNil(coordinator.lastSyncedAt)

        let received = Date.now
        transport.onAcknowledgement?(try dated.legacy().fingerprint(), received)
        XCTAssertEqual(coordinator.lastSyncedAt, received)
    }

    // MARK: Appearance

    private func appearanceFixture(
        tints: [String: Int]? = ["测试课程": 0x46D8BB],
        display: WatchWidgetDisplayOptions? = WatchWidgetDisplayOptions(
            showCourseName: true, showRoom: true, showTeacher: false, showTime: true
        ),
        coveredWeeks: [Int] = [1, 2, 3, 4]
    ) -> ScheduleEnvelope {
        var value = datedFixture(coveredWeeks: coveredWeeks)
        value.appearance = ScheduleWatchAppearance(tints: tints, display: display)
        return value
    }

    func testAppearanceTravelsWithTheSnapshotAndOlderAppsDoWithoutIt() throws {
        let sent = appearanceFixture()
        let received = try ScheduleEnvelope.decode(sent.encoded())
        XCTAssertEqual(received, sent)
        XCTAssertEqual(received.appearance?.display?.showTeacher, false)
        let tint = try XCTUnwrap(received.appearance?.tint(named: "测试课程"))
        XCTAssertEqual(tint.red, 70.0 / 255, accuracy: 0.0001)
        XCTAssertEqual(tint.green, 216.0 / 255, accuracy: 0.0001)
        XCTAssertEqual(tint.blue, 187.0 / 255, accuracy: 0.0001)
        XCTAssertNil(received.appearance?.tint(named: "别的课"))

        // A phone app from before it sends no such field.
        let plain = fixture()
        XCTAssertNil((try JSONSerialization.jsonObject(with: plain.encoded()) as! [String: Any])["appearance"])
        XCTAssertNil(try ScheduleEnvelope.decode(plain.encoded()).appearance)

        // A Watch app from before it drops the field and names what it kept.
        var json = try JSONSerialization.jsonObject(with: sent.encoded()) as! [String: Any]
        json["appearance"] = nil
        json["days"] = nil
        XCTAssertEqual(try ScheduleEnvelope.decode(JSONSerialization.data(withJSONObject: json)), sent.legacy())

        // A part this app does not know, or a switch a later phone leaves out, is no reason to refuse the timetable.
        json = try JSONSerialization.jsonObject(with: sent.encoded()) as! [String: Any]
        json["appearance"] = ["display": ["showRoom": false], "later": ["anything": 1]]
        let partial = try ScheduleEnvelope.decode(JSONSerialization.data(withJSONObject: json))
        XCTAssertEqual(partial.appearance?.display, WatchWidgetDisplayOptions(
            showCourseName: true, showRoom: false, showTeacher: true, showTime: true
        ))
        XCTAssertNil(partial.appearance?.tints)

        XCTAssertThrowsError(try appearanceFixture(tints: ["测试课程": 0x1000000]).validate())
        XCTAssertThrowsError(try appearanceFixture(tints: ["": 0]).validate())
    }

    func testPhoneAcceptsTheReceiptOfAWatchThatDroppedTheAppearance() throws {
        let transport = MockScheduleTransport()
        let provider = MockScheduleProvider()
        let coordinator = ScheduleSyncCoordinator(role: .phone, repository: CourseRepository(storage: MemoryScheduleStorage()),
                                                  transport: transport, provider: provider)
        coordinator.start()
        var sent = fixture()
        sent.appearance = ScheduleWatchAppearance(tints: ["测试课程": 0x46D8BB], display: .default)
        provider.onSnapshot?(try sent.encoded())

        let received = Date.now
        transport.onAcknowledgement?(try fixture().fingerprint(), received)
        XCTAssertEqual(coordinator.lastSyncedAt, received)
    }

    func testAChangeOfAppearanceAloneReachesTheWatchAndItsComplications() throws {
        let storage = MemoryScheduleStorage()
        let transport = MockScheduleTransport()
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: CourseRepository(storage: storage), transport: transport)
        var changes = 0
        coordinator.onSnapshotChange = { changes += 1 }

        _ = try transport.onSnapshot?(try appearanceFixture().encoded())
        // The same timetable, fetched at the same moment, with the teacher switched on and a new palette.
        let recoloured = appearanceFixture(tints: ["测试课程": 0xFF8800], display: .default)
        _ = try transport.onSnapshot?(try recoloured.encoded())

        XCTAssertEqual(coordinator.repository.snapshot, recoloured)
        XCTAssertEqual(changes, 2)
        XCTAssertEqual(storage.writes, 2)

        var publication = WatchWidgetPublication()
        let now = instant("2026-01-04T23:00:00Z")
        XCTAssertTrue(publication.record(appearanceFixture(), at: now))
        XCTAssertFalse(publication.record(appearanceFixture(), at: now))
        XCTAssertTrue(publication.record(recoloured, at: now))
    }

    func testWeekOnlyRefreshKeepsTheColoursOfTheWeeksItLeaves() throws {
        let repository = CourseRepository(storage: MemoryScheduleStorage())
        var whole = fixture(courses: [course(id: "化学", weeks: [1, 3]), course(id: "实验", weeks: [2, 4])])
        whole.appearance = ScheduleWatchAppearance(tints: ["化学": 0x111111, "实验": 0x222222, "停开的课": 0x333333], display: .default)
        try repository.accept(whole.encoded())

        // Week 2 alone, an hour later: its course in a new colour, the switches changed.
        var week = fixture(generatedAt: instant("2026-01-05T01:00:00Z"), courses: [course(id: "实验", weeks: [2])], coveredWeeks: [2])
        let display = WatchWidgetDisplayOptions(showCourseName: true, showRoom: false, showTeacher: true, showTime: true)
        week.appearance = ScheduleWatchAppearance(tints: ["实验": 0x444444], display: display)
        let merged = try repository.accept(week.encoded())

        XCTAssertEqual(merged.coveredWeeks, [1, 2, 3, 4])
        XCTAssertEqual(merged.appearance?.tints, ["化学": 0x111111, "实验": 0x444444])
        XCTAssertEqual(merged.appearance?.display, display)
        try merged.validate()
    }

    // MARK: The Watch's cache

    func testWatchForegroundLeavesAHealthyCacheAlone() throws {
        let storage = MemoryScheduleStorage()
        let transport = MockScheduleTransport()
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: CourseRepository(storage: storage), transport: transport)
        _ = try transport.onSnapshot?(try datedFixture().encoded())

        coordinator.foreground()

        XCTAssertEqual(storage.writes, 1)
        XCTAssertEqual(transport.refreshRequests, 0)
        XCTAssertFalse(coordinator.refreshing)
    }

    func testWatchForegroundRewritesALostOrDamagedCacheWithoutThePhone() throws {
        let storage = MemoryScheduleStorage()
        let transport = MockScheduleTransport()
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: CourseRepository(storage: storage), transport: transport)
        let snapshot = datedFixture()
        _ = try transport.onSnapshot?(try snapshot.encoded())

        for damage in [nil, Data("{damaged".utf8), try fixture(courses: []).encoded()] {
            storage.data = damage
            coordinator.foreground()
            XCTAssertEqual(try ScheduleEnvelope.decode(try XCTUnwrap(storage.data)), snapshot)
        }

        XCTAssertEqual(storage.writes, 4)
        XCTAssertEqual(transport.refreshRequests, 0)
    }

    func testWatchForegroundAsksThePhoneOnceWhenNothingValidIsCached() throws {
        let storage = MemoryScheduleStorage()
        let transport = MockScheduleTransport()
        transport.connection.reachable = false
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: CourseRepository(storage: storage), transport: transport)

        // The phone is out of reach: the request waits for it.
        coordinator.foreground()
        XCTAssertEqual(transport.refreshRequests, 0)
        transport.connection.reachable = true
        transport.onConnectionChange?()
        XCTAssertEqual(transport.refreshRequests, 1)
        XCTAssertTrue(coordinator.refreshing)

        // Still waiting for the answer: another visit does not ask again.
        coordinator.foreground()
        transport.onConnectionChange?()
        XCTAssertEqual(transport.refreshRequests, 1)

        // The timetable arrives and settles it.
        _ = try transport.onSnapshot?(try fixture().encoded())
        XCTAssertFalse(coordinator.refreshing)
        coordinator.foreground()
        transport.onConnectionChange?()
        XCTAssertEqual(transport.refreshRequests, 1)
    }

    func testWatchForegroundDoesNotAskASignedOutPhone() {
        let transport = MockScheduleTransport()
        let coordinator = ScheduleSyncCoordinator(role: .watch, repository: CourseRepository(storage: MemoryScheduleStorage()),
                                                  transport: transport)
        coordinator.start()
        transport.onError?(.loginRequired)

        coordinator.foreground()

        XCTAssertEqual(transport.refreshRequests, 0)
        XCTAssertEqual(coordinator.state(), .loginRequired)
    }

    func testCacheThatCouldNotBeRewrittenIsSavedWithTheNextSnapshot() throws {
        let storage = MemoryScheduleStorage()
        let repository = CourseRepository(storage: storage)
        let data = try fixture().encoded()
        try repository.accept(data)
        XCTAssertTrue(repository.repairCache())

        storage.data = nil
        storage.writeFailure = true
        XCTAssertFalse(repository.repairCache())
        XCTAssertNil(storage.data)

        // The same snapshot again would not normally be written.
        storage.writeFailure = false
        try repository.accept(data)
        XCTAssertEqual(storage.data, data)
        XCTAssertEqual(storage.writes, 2)
        XCTAssertFalse(CourseRepository(storage: MemoryScheduleStorage()).repairCache())
    }

    func testWidgetsAreToldOnlyWhenTheTimetableOrItsWindowsChange() {
        var publication = WatchWidgetPublication()
        let now = instant("2026-01-04T23:00:00Z")
        let snapshot = fixture()

        XCTAssertTrue(publication.record(snapshot, at: now))
        XCTAssertFalse(publication.record(snapshot, at: now))
        // The same timetable fetched again an hour later.
        XCTAssertFalse(publication.record(fixture(generatedAt: instant("2026-01-05T01:00:00Z")), at: now))
        // This morning's class is over: the Smart Stack's windows have moved on.
        XCTAssertTrue(publication.record(snapshot, at: instant("2026-01-05T03:00:00Z")))
        XCTAssertFalse(publication.record(snapshot, at: instant("2026-01-05T03:30:00Z")))
        // A day off appears on a date the pattern has a class.
        XCTAssertTrue(publication.record(datedFixture(), at: instant("2026-01-05T03:30:00Z")))
        // Signed out, and told once.
        XCTAssertTrue(publication.record(nil, at: instant("2026-01-05T03:30:00Z")))
        XCTAssertFalse(publication.record(nil, at: instant("2026-01-05T04:00:00Z")))

        var first = WatchWidgetPublication()
        XCTAssertTrue(first.record(nil, at: now))
    }

    func testBackgroundTaskFinishesOnDrain() async {
        let finisher = WatchConnectivityBackgroundTaskFinisher(timeout: .seconds(10))
        let task = MockBackgroundTask()
        finisher.append(task)

        await finisher.completeIfReady(after: {}, transportReady: { false }, localIdle: { true })
        XCTAssertEqual(task.completions, 0)

        await finisher.completeIfReady(after: {}, transportReady: { true }, localIdle: { true })

        XCTAssertEqual(task.completions, 1)
        XCTAssertNil(task.expirationHandler)
        XCTAssertEqual(finisher.pendingCount, 0)
    }

    func testBackgroundTaskWaitsForTheSaveADeliveryStarted() async {
        let finisher = WatchConnectivityBackgroundTaskFinisher(timeout: .seconds(10))
        let task = MockBackgroundTask()
        finisher.append(task)
        // A second delivery registers work while the first wait is resuming.
        var waits = 0

        await finisher.completeIfReady(after: {
            XCTAssertEqual(task.completions, 0)
            waits += 1
        }, transportReady: { true }, localIdle: { waits >= 2 })

        XCTAssertEqual(waits, 2)
        XCTAssertEqual(task.completions, 1)
    }

    func testBackgroundTaskStaysOpenWhenMoreContentArrivesDuringTheSave() async {
        let finisher = WatchConnectivityBackgroundTaskFinisher(timeout: .seconds(10))
        let task = MockBackgroundTask()
        finisher.append(task)
        var drained = true

        await finisher.completeIfReady(after: { drained = false }, transportReady: { drained }, localIdle: { true })

        XCTAssertEqual(task.completions, 0)
        XCTAssertEqual(finisher.pendingCount, 1)
        finisher.completeAll()
    }

    func testPendingOperationsReleaseWaitersWhenTheLastOneLeaves() async {
        let operations = SchedulePendingOperations()
        XCTAssertTrue(operations.isIdle)
        await operations.waitUntilIdle()

        operations.enter()
        operations.enter()
        XCTAssertFalse(operations.isIdle)
        var finished = false
        let waiter = Task { @MainActor in
            await operations.waitUntilIdle()
            finished = true
        }
        await Task.yield()
        operations.leave()
        await Task.yield()
        XCTAssertFalse(finished)
        operations.leave()
        await waiter.value

        XCTAssertTrue(finished)
        XCTAssertTrue(operations.isIdle)
    }

    func testBackgroundTaskExpirationFinishesPendingWork() async {
        let finisher = WatchConnectivityBackgroundTaskFinisher(timeout: .seconds(10))
        let first = MockBackgroundTask()
        let second = MockBackgroundTask()
        finisher.append(first)
        finisher.append(second)

        first.expirationHandler?()
        await Task.yield()

        XCTAssertEqual(first.completions, 1)
        XCTAssertEqual(second.completions, 1)
        XCTAssertEqual(finisher.pendingCount, 0)
    }

    func testBackgroundTaskTimeoutFinishesPendingWork() async throws {
        let finisher = WatchConnectivityBackgroundTaskFinisher(timeout: .milliseconds(10))
        let task = MockBackgroundTask()
        finisher.append(task)

        try await Task.sleep(for: .milliseconds(50))

        XCTAssertEqual(task.completions, 1)
        XCTAssertEqual(finisher.pendingCount, 0)
    }
}

final class ScheduleArchiveRecoveryTests: XCTestCase {
    func testDamagedAndOversizedArchivesAreQuarantined() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let url = directory.appendingPathComponent("cache.json")
        let archive = NativeScheduleFileArchive(url: url)
        for data in [Data("{invalid".utf8), Data(repeating: 32, count: NativeScheduleFileArchive.maximumArchiveBytes + 1)] {
            try data.write(to: url)
            XCTAssertNil(archive.read())
            XCTAssertFalse(FileManager.default.fileExists(atPath: url.path))
            XCTAssertTrue(FileManager.default.fileExists(atPath: url.appendingPathExtension("invalid").path))
            XCTAssertNil(archive.read())
        }
    }
}
