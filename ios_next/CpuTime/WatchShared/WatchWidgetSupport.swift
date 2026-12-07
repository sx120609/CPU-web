import Foundation

nonisolated enum WatchScheduleWidgetConfiguration {
    static var appGroupIdentifier: String { AppGroupIdentifier.resolved() }
    static let cacheFileName = "watch-schedule-v1.json"
    static let kind = "cn.cputime.mobile.watch.widget.next"
    /// 「课程进度」, the watch face corner.
    static let cornerKind = "cn.cputime.mobile.watch.widget.progress"
    static let kinds = [kind, cornerKind]
    /// Where the phone keeps the widgets' display options, in its App Group.
    static let displayOptionsKey = "scheduleWidgetDisplayOptions"

    static func sharedCacheURL(fileManager: FileManager = .default) -> URL? {
        fileManager.containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier)?
            .appendingPathComponent(cacheFileName)
    }

    static func legacyCacheURL(fileManager: FileManager = .default) -> URL {
        fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(cacheFileName)
    }

    static func migrateLegacyCacheIfNeeded(
        from legacyURL: URL,
        to sharedURL: URL,
        fileManager: FileManager = .default
    ) throws {
        guard !fileManager.fileExists(atPath: sharedURL.path),
              fileManager.fileExists(atPath: legacyURL.path) else { return }
        try fileManager.createDirectory(at: sharedURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try fileManager.copyItem(at: legacyURL, to: sharedURL)
    }

    static func courseStartDate(
        for occurrence: ScheduleCourseOccurrence,
        calendar: Calendar
    ) -> Date? {
        guard let minutes = ScheduleEnvelope.minutes(occurrence.course.startTime) else { return nil }
        return calendar.date(byAdding: .minute, value: minutes, to: calendar.startOfDay(for: occurrence.date))
    }

    static func dayOffset(from reference: Date, to date: Date, calendar: Calendar) -> Int? {
        calendar.dateComponents(
            [.day],
            from: calendar.startOfDay(for: reference),
            to: calendar.startOfDay(for: date)
        ).day
    }

    static func courseEndDate(
        for occurrence: ScheduleCourseOccurrence,
        calendar: Calendar
    ) -> Date? {
        guard let minutes = ScheduleEnvelope.minutes(occurrence.course.endTime) else { return nil }
        return calendar.date(byAdding: .minute, value: minutes, to: calendar.startOfDay(for: occurrence.date))
    }

    /// The class on at a moment, with the day it belongs to.
    static func currentOccurrence(in snapshot: ScheduleEnvelope, at now: Date) -> ScheduleCourseOccurrence? {
        snapshot.currentCourse(at: now).map {
            ScheduleCourseOccurrence(course: $0, date: snapshot.calendar.startOfDay(for: now))
        }
    }

    /// Whole minutes until a class ends, rounded up: 1 through its last minute.
    static func remainingMinutes(until end: Date, at now: Date) -> Int {
        max(1, Int((end.timeIntervalSince(now) / 60).rounded(.up)))
    }

    /// Why a date cannot list its classes as usual, if anything.
    static func notice(in snapshot: ScheduleEnvelope, at date: Date) -> WatchScheduleNotice? {
        let week = snapshot.week(on: date)
        if week != 0 { return snapshot.coveredWeeks.contains(week) ? nil : .stale }
        guard let start = snapshot.date(snapshot.semester.startDate),
              let end = snapshot.date(snapshot.semester.endDate) else { return .stale }
        let calendar = snapshot.calendar
        let day = calendar.startOfDay(for: date)
        let ended = day > end
        return .vacation(.resolve(
            termEnded: ended,
            termStartMonth: calendar.component(.month, from: start),
            distance: calendar.dateComponents([.day], from: ended ? end : day, to: ended ? day : start).day,
            month: calendar.component(.month, from: day)
        ))
    }

    /// The class a complication shows next. None while a notice stands: the
    /// timetable has nothing to say about a day off term or a week it lacks.
    static func nextOccurrence(in snapshot: ScheduleEnvelope, at now: Date) -> ScheduleCourseOccurrence? {
        notice(in: snapshot, at: now) == nil ? snapshot.nextCourseOccurrence(at: now) : nil
    }

    /// Why today has no class left to show, once none is on.
    static func restState(in snapshot: ScheduleEnvelope, at now: Date) -> WatchRestState {
        snapshot.courses(on: now).isEmpty ? .freeDay : .finished
    }

    /// The day of a class as a complication's narrow caption names it: nil
    /// today, 「明天」, otherwise 「12.9」.
    static func dayLabel(for day: Date, relativeTo now: Date, calendar: Calendar) -> String? {
        switch dayOffset(from: now, to: day, calendar: calendar) {
        case 0: return nil
        case 1: return "明天"
        default:
            let parts = calendar.dateComponents([.month, .day], from: day)
            return "\(parts.month ?? 0).\(parts.day ?? 0)"
        }
    }

    /// The most entries one timeline spends on counting a class down.
    static let countdownEntries = 90

    /// The complications change when a class starts and when it ends, once a
    /// minute while one is on, which is what counts down the minutes left,
    /// and where a Smart Stack window opens or closes. Only today and
    /// tomorrow are laid out: the timeline is asked for again at the next
    /// class boundary, an hour into a class, and at midnight at the latest.
    static func timelinePlan(for snapshot: ScheduleEnvelope?, startingAt now: Date) -> WatchWidgetTimelinePlan {
        guard let snapshot else {
            // Nothing cached is most often a first sync still on its way.
            return WatchWidgetTimelinePlan(dates: [now], reload: now.addingTimeInterval(5 * 60))
        }
        let calendar = snapshot.calendar
        let today = calendar.startOfDay(for: now)
        guard let midnight = calendar.date(byAdding: .day, value: 1, to: today), midnight > now else {
            return WatchWidgetTimelinePlan(dates: [now], reload: now.addingTimeInterval(60 * 60))
        }
        // The "今天" / "明天" label is relative to the entry date, so midnight
        // needs its own entry.
        var dates: Set<Date> = [now, midnight]
        var intervals: [ClosedRange<Date>] = []
        for day in [today, midnight] {
            for lesson in lessons(in: snapshot, on: day) {
                if lesson.interval.lowerBound > now { dates.insert(lesson.interval.lowerBound) }
                if lesson.interval.upperBound > now { dates.insert(lesson.interval.upperBound) }
                intervals.append(lesson.interval)
            }
        }
        // Each whole minute before a class ends, so the reading turns over
        // exactly when the minutes left do.
        let countdown = intervals.flatMap { interval -> [Date] in
            let start = max(now, interval.lowerBound)
            let minutes = Int((max(0, interval.upperBound.timeIntervalSince(start)) / 60).rounded(.up))
            guard minutes > 1 else { return [] }
            let first = interval.upperBound.addingTimeInterval(-Double(minutes - 1) * 60)
            return (0..<min(countdownEntries, minutes - 1))
                .map { first.addingTimeInterval(Double($0) * 60) }
                .filter { $0 > now }
        }.sorted().prefix(countdownEntries)
        dates.formUnion(countdown)

        var reload = midnight
        let current = currentOccurrence(in: snapshot, at: now)
        let boundary = current.flatMap { courseEndDate(for: $0, calendar: calendar) }
            ?? nextOccurrence(in: snapshot, at: now).flatMap { courseStartDate(for: $0, calendar: calendar) }
        if let boundary, boundary > now { reload = min(reload, boundary) }
        // A class longer than the countdown gets the rest of its minutes here.
        if current != nil { reload = min(reload, now.addingTimeInterval(60 * 60)) }

        for window in relevanceWindows(for: snapshot, at: now) {
            for date in [window.start, window.end] where date > now && date < reload { dates.insert(date) }
        }
        return WatchWidgetTimelinePlan(dates: dates.sorted(), reload: reload)
    }

    /// How long before a class the Smart Stack brings the widget forward.
    static let relevanceLeadTime: TimeInterval = 20 * 60
    /// The longest gap between two classes that still counts as a break.
    static let relevanceMaximumBreak: TimeInterval = 45 * 60
    static let relevanceHorizon: TimeInterval = 48 * 60 * 60
    static let relevanceMaximumWindows = 48

    /// When the Smart Stack should bring the widget forward over the next two
    /// days: the twenty minutes before a class, the class itself, and a break
    /// of at most forty-five minutes between two classes. Nothing while a
    /// notice stands.
    static func relevanceWindows(for snapshot: ScheduleEnvelope, at now: Date) -> [WatchCourseRelevanceWindow] {
        guard notice(in: snapshot, at: now) == nil else { return [] }
        let calendar = snapshot.calendar
        let limit = now.addingTimeInterval(relevanceHorizon)
        var cursor = calendar.startOfDay(for: now)
        var result: [WatchCourseRelevanceWindow] = []
        while cursor < limit {
            result.append(contentsOf: relevanceWindows(for: snapshot, onDayStarting: cursor))
            guard let next = calendar.date(byAdding: .day, value: 1, to: cursor), next > cursor else { break }
            cursor = next
        }
        return selectedRelevanceWindows(result, at: now)
    }

    /// The window an entry falls in, the most pressing when two overlap.
    static func currentRelevanceWindow(in snapshot: ScheduleEnvelope, at now: Date) -> WatchCourseRelevanceWindow? {
        WatchCourseRelevanceProjection(snapshot: snapshot, dates: [now]).current(at: now)
    }

    /// One day's windows, before the horizon and the cap are applied.
    fileprivate static func relevanceWindows(
        for snapshot: ScheduleEnvelope,
        onDayStarting dayStart: Date
    ) -> [WatchCourseRelevanceWindow] {
        var result: [WatchCourseRelevanceWindow] = []
        var previousEnd: Date?
        for lesson in lessons(in: snapshot, on: dayStart) {
            let interval = lesson.interval
            let beforeStart = max(dayStart, interval.lowerBound.addingTimeInterval(-relevanceLeadTime), previousEnd ?? dayStart)
            if beforeStart < interval.lowerBound {
                result.append(.init(phase: .beforeClass, start: beforeStart, end: interval.lowerBound, courseID: lesson.id))
            }
            result.append(.init(phase: .inClass, start: interval.lowerBound, end: interval.upperBound, courseID: lesson.id))
            if let previousEnd, previousEnd < interval.lowerBound,
               interval.lowerBound.timeIntervalSince(previousEnd) <= relevanceMaximumBreak {
                result.append(.init(phase: .betweenClasses, start: previousEnd, end: interval.lowerBound, courseID: lesson.id))
            }
            previousEnd = max(previousEnd ?? interval.upperBound, interval.upperBound)
        }
        return result
    }

    /// Windows still to come inside the horizon, earliest first, capped.
    fileprivate static func selectedRelevanceWindows(
        _ windows: [WatchCourseRelevanceWindow],
        at now: Date
    ) -> [WatchCourseRelevanceWindow] {
        let limit = now.addingTimeInterval(relevanceHorizon)
        var seen: Set<WatchCourseRelevanceWindow> = []
        return Array(windows.filter { $0.end > now && $0.start < limit }.map {
            WatchCourseRelevanceWindow(phase: $0.phase, start: $0.start, end: min($0.end, limit), courseID: $0.courseID)
        }.sorted {
            if $0.start != $1.start { return $0.start < $1.start }
            if $0.phase.score != $1.phase.score { return $0.phase.score > $1.phase.score }
            return $0.courseID < $1.courseID
        }.filter { seen.insert($0).inserted }.prefix(relevanceMaximumWindows))
    }

    /// A day's classes with the span each one takes, in order. None on a day
    /// under a notice.
    private static func lessons(
        in snapshot: ScheduleEnvelope,
        on dayStart: Date
    ) -> [(id: String, interval: ClosedRange<Date>)] {
        guard notice(in: snapshot, at: dayStart) == nil else { return [] }
        let calendar = snapshot.calendar
        let day = calendar.dateComponents([.year, .month, .day], from: dayStart)
        let prefix = String(format: "%04d-%02d-%02d:", day.year ?? 0, day.month ?? 0, day.day ?? 0)
        return snapshot.courses(on: dayStart).compactMap { course -> (id: String, interval: ClosedRange<Date>)? in
            let occurrence = ScheduleCourseOccurrence(course: course, date: dayStart)
            guard let start = courseStartDate(for: occurrence, calendar: calendar),
                  let end = courseEndDate(for: occurrence, calendar: calendar), end > start else { return nil }
            return (prefix + course.id, start...end)
        }.sorted { ($0.interval.lowerBound, $0.id) < ($1.interval.lowerBound, $1.id) }
    }
}

/// See `WatchScheduleWidgetConfiguration.timelinePlan(for:startingAt:)`.
nonisolated struct WatchWidgetTimelinePlan: Equatable {
    /// When each entry takes over, in order. The first is now.
    let dates: [Date]
    /// When to ask for a new timeline.
    let reload: Date
}

/// Why a complication does not list a date's classes.
nonisolated enum WatchScheduleNotice: Equatable {
    /// Inside the term, on a week the phone has not sent.
    case stale
    /// Outside the term.
    case vacation(WatchVacationKind)
}

/// Why today has no class left for a complication to show.
nonisolated enum WatchRestState: Equatable {
    /// No class today at all.
    case freeDay
    /// Today's classes are over.
    case finished

    /// The short form, for a corner or under a symbol.
    var title: String { self == .freeDay ? "无课" : "已完成" }
    /// One line, for a corner's label and the inline family.
    var detail: String { self == .freeDay ? "今天没有课程" : "今天课程已结束" }
    /// The heading of the rectangular family.
    var heading: String { self == .freeDay ? "今天没有课" : "今天的课上完了" }
}

nonisolated enum WatchVacationKind: Equatable {
    case winter, summer
    /// Neither the term nor the month says which.
    case other

    var title: String {
        switch self {
        case .winter: return "寒假ing"
        case .summer: return "暑假ing"
        case .other: return "放假ing"
        }
    }

    /// Further than this many days from the term, the term no longer says
    /// which break it is (the app has likely not been opened for months) and
    /// the month decides.
    static let termReach = 100

    /// An autumn term (starting August to October) that has ended, or a
    /// spring term (February or March) about to start, makes it winter; the
    /// reverse makes it summer. Otherwise December to March is winter and
    /// June to September summer.
    static func resolve(termEnded: Bool, termStartMonth: Int?, distance: Int?, month: Int) -> Self {
        if let termStartMonth, (distance ?? 0) <= termReach {
            let autumn = (8...10).contains(termStartMonth)
            let spring = (2...3).contains(termStartMonth)
            if (termEnded && autumn) || (!termEnded && spring) { return .winter }
            if (termEnded && spring) || (!termEnded && autumn) { return .summer }
        }
        switch month {
        case 12, 1, 2, 3: return .winter
        case 6...9: return .summer
        default: return .other
        }
    }
}

/// One stretch the Smart Stack should bring the widget forward for.
nonisolated struct WatchCourseRelevanceWindow: Hashable {
    nonisolated enum Phase: String {
        case beforeClass, inClass, betweenClasses

        var score: Float {
            switch self {
            case .inClass: return 100
            case .betweenClasses: return 80
            case .beforeClass: return 70
            }
        }
    }

    let phase: Phase
    let start: Date
    let end: Date
    /// The date and the class the window covers or leads up to.
    let courseID: String

    func contains(_ date: Date) -> Bool { start <= date && date < end }
}

/// Lives only while a timeline is built: each day's windows are worked out
/// once, and every entry keeps just the one it falls in.
nonisolated struct WatchCourseRelevanceProjection {
    private let calendar: Calendar
    private let windowsByDay: [Date: [WatchCourseRelevanceWindow]]

    init(snapshot: ScheduleEnvelope?, dates: [Date]) {
        calendar = snapshot?.calendar ?? Calendar(identifier: .gregorian)
        var windows: [Date: [WatchCourseRelevanceWindow]] = [:]
        if let snapshot {
            for date in dates {
                let day = calendar.startOfDay(for: date)
                if windows[day] == nil {
                    windows[day] = WatchScheduleWidgetConfiguration.relevanceWindows(for: snapshot, onDayStarting: day)
                }
            }
        }
        windowsByDay = windows
    }

    func current(at now: Date) -> WatchCourseRelevanceWindow? {
        // A class ends by midnight, so only its own day's windows can hold a
        // moment. They are kept whole until asked: an entry late in the day
        // may fall in a window past the cap as counted from the first entry.
        let day = calendar.startOfDay(for: now)
        return WatchScheduleWidgetConfiguration.selectedRelevanceWindows(windowsByDay[day] ?? [], at: now)
            .filter { $0.contains(now) }
            .max {
                if $0.phase.score != $1.phase.score { return $0.phase.score < $1.phase.score }
                return $0.courseID > $1.courseID
            }
    }
}

/// What WidgetKit was last told about. A snapshot that only carries a newer
/// fetch time leaves the same classes and the same Smart Stack windows, and
/// is not worth the complications' reload budget.
nonisolated struct WatchWidgetPublication {
    private var published = false
    private var snapshot: ScheduleEnvelope?
    private var windows: [Window] = []

    /// A window without its end: the last one is cut off at the horizon,
    /// which moves with the clock and would make every look a change.
    private nonisolated struct Window: Equatable {
        let phase: WatchCourseRelevanceWindow.Phase
        let start: Date
        let courseID: String
    }

    /// Remembers what is about to be published; false when it already was.
    mutating func record(_ snapshot: ScheduleEnvelope?, at now: Date) -> Bool {
        let windows = (snapshot.map { WatchScheduleWidgetConfiguration.relevanceWindows(for: $0, at: now) } ?? [])
            .map { Window(phase: $0.phase, start: $0.start, courseID: $0.courseID) }
        let sameTimetable: Bool
        switch (self.snapshot, snapshot) {
        case (nil, nil): sameTimetable = true
        case (let previous?, let next?): sameTimetable = previous.sameTimetable(as: next)
        default: sameTimetable = false
        }
        if published, sameTimetable, self.windows == windows { return false }
        published = true
        self.snapshot = snapshot
        self.windows = windows
        return true
    }
}

/// Mirrors the iPhone widget preferences stored in the phone's App Group.
/// The phone reads them from there with `load` and sends them in the
/// snapshot's appearance, which is where the complications take them from: a
/// Watch does not share the phone's App Group container. This type lives in
/// WatchShared so neither side depends on the iOS widget extension.
nonisolated struct WatchWidgetDisplayOptions: Codable, Equatable {
    var showCourseName: Bool
    var showRoom: Bool
    var showTeacher: Bool
    var showTime: Bool

    static let `default` = WatchWidgetDisplayOptions(
        showCourseName: true,
        showRoom: true,
        showTeacher: true,
        showTime: true
    )

    init(showCourseName: Bool, showRoom: Bool, showTeacher: Bool, showTime: Bool) {
        self.showCourseName = showCourseName
        self.showRoom = showRoom
        self.showTeacher = showTeacher
        self.showTime = showTime
    }

    /// A field that is missing is shown: one absent switch must not make a
    /// whole snapshot unreadable.
    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        showCourseName = try values.decodeIfPresent(Bool.self, forKey: .showCourseName) ?? true
        showRoom = try values.decodeIfPresent(Bool.self, forKey: .showRoom) ?? true
        showTeacher = try values.decodeIfPresent(Bool.self, forKey: .showTeacher) ?? true
        showTime = try values.decodeIfPresent(Bool.self, forKey: .showTime) ?? true
    }

    static func load(defaults: UserDefaults? = UserDefaults(suiteName: WatchScheduleWidgetConfiguration.appGroupIdentifier)) -> Self {
        guard let data = defaults?.data(forKey: WatchScheduleWidgetConfiguration.displayOptionsKey),
              let value = try? JSONDecoder().decode(Self.self, from: data) else {
            return .default
        }
        return value
    }

    func metadata(for course: WatchCourse) -> String? {
        [showRoom ? course.room : nil, showTeacher ? course.teacher : nil, course.campus]
            .compactMap { value in
                let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                return trimmed.isEmpty ? nil : trimmed
            }
            .joined(separator: " · ")
            .nilIfEmpty
    }

    /// The room alone, for where the whole of `metadata` does not fit.
    func location(for course: WatchCourse) -> String? {
        showRoom ? course.room?.nilIfEmpty : nil
    }

    func primaryValue(for course: WatchCourse) -> String? {
        if showCourseName { return course.name }
        if showRoom { return course.room?.nilIfEmpty }
        if showTeacher { return course.teacher?.nilIfEmpty }
        if showTime { return "\(course.startTime) - \(course.endTime)" }
        return nil
    }
}

private extension String {
    nonisolated var nilIfEmpty: String? {
        let value = trimmingCharacters(in: .whitespacesAndNewlines)
        return value.isEmpty ? nil : value
    }
}
