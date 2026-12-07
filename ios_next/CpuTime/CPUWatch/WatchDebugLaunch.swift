#if DEBUG
import Foundation

/// DEBUG ONLY — never compiled into Release. Lets the simulator, which cannot
/// pair with a phone, show the app with a timetable:
///
/// - `CPU_WATCH_DEBUG_SAMPLE=1` replaces the cache with a sample snapshot,
///   fed through the transport's receive path so it is validated as a real one.
/// - `CPU_WATCH_DEBUG_NOW=HH:mm` pins the app's clock to that time today
///   (10:20 when only the sample is asked for).
/// - `CPU_WATCH_DEBUG_SCREEN=` opens a screen directly: `rest` (today's
///   second page), `tomorrow`, `dates`, `settings`, `sync`, `course`, `agenda`,
///   `empty` (no timetable), `stale` (a snapshot over a day old).
///
/// Launch with `SIMCTL_CHILD_CPU_WATCH_DEBUG_SAMPLE=1 xcrun simctl launch …`.
enum WatchDebugLaunch {
    private static let environment = ProcessInfo.processInfo.environment
    static let usesSample = environment["CPU_WATCH_DEBUG_SAMPLE"] == "1"
    static let screen = environment["CPU_WATCH_DEBUG_SCREEN"] ?? ""
    static let longCourseID = "debug-long"

    /// The pinned clock: today at the given time, the time passing from launch on.
    static let now: Date? = {
        guard usesSample else { return nil }
        let text = environment["CPU_WATCH_DEBUG_NOW"] ?? "10:20"
        guard let minutes = ScheduleEnvelope.minutes(text) else { return nil }
        let pinned = calendar.date(byAdding: .minute, value: minutes, to: calendar.startOfDay(for: launch))!
        return pinned
    }()

    private static let launch = Date()
    private static var calendar: Calendar {
        var value = Calendar(identifier: .gregorian)
        value.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        value.firstWeekday = 2
        return value
    }

    /// The time the app shows instead of `date`, which keeps ticking from the pin.
    static func clock(_ date: Date) -> Date {
        guard let now else { return date }
        return now.addingTimeInterval(date.timeIntervalSince(launch))
    }

    @MainActor
    static func apply(to coordinator: ScheduleSyncCoordinator) {
        guard usesSample else { return }
        try? coordinator.repository.clear()
        guard screen != "empty" else { return }
        do {
            let data = try sample(stale: screen == "stale").encoded()
            _ = try coordinator.transport.onSnapshot?(data)
        } catch {
            print("CPU_WATCH_DEBUG_SAMPLE rejected: \(error)")
        }
        if let agenda = agenda().encoded() { WatchAgendaStore.shared.accept(agenda) }
    }

    private static let periods: [SchedulePeriod] = [
        ("08:00", "08:45"), ("08:55", "09:40"), ("10:00", "10:45"), ("10:55", "11:40"),
        ("14:00", "14:45"), ("14:55", "15:40"), ("16:00", "16:45"), ("16:55", "17:40"),
        ("19:00", "19:45"), ("19:55", "20:40"),
    ].enumerated().map { SchedulePeriod(number: $0.offset + 1, startTime: $0.element.0, endTime: $0.element.1) }

    private static func text(_ date: Date) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!)
    }

    private static func sample(stale: Bool) -> ScheduleEnvelope {
        let generatedAt = stale ? launch.addingTimeInterval(-30 * 3600) : launch
        let today = calendar.startOfDay(for: launch)
        let weekday = (calendar.component(.weekday, from: today) + 5) % 7 + 1 // 1 = Monday
        let monday = calendar.date(byAdding: .day, value: 1 - weekday, to: today)!
        let start = calendar.date(byAdding: .day, value: -7 * 12, to: monday)! // today is in week 13
        let weekCount = 18
        let end = calendar.date(byAdding: .day, value: weekCount * 7 - 1, to: start)!
        let weeks = Array(1...weekCount)
        func course(_ id: String, _ name: String, day: Int, _ first: Int, _ last: Int,
                    room: String?, teacher: String?, weeks: [Int] = weeks) -> WatchCourse {
            WatchCourse(id: id, name: name, teacher: teacher, room: room, campus: "江宁校区",
                        weekday: (day - 1) % 7 + 1, startPeriod: first, endPeriod: last,
                        startTime: periods[first - 1].startTime, endTime: periods[last - 1].endTime, weeks: weeks)
        }
        let courses = [
            course("debug-a", "药理学", day: weekday, 1, 2, room: "博学楼 B201", teacher: "王老师"),
            course("debug-b", "有机化学", day: weekday, 3, 4, room: "致远楼 305", teacher: "李老师"),
            course(longCourseID, "药物分析与质量控制综合实验（含仪器分析）", day: weekday, 5, 6,
                   room: "江宁校区实验中心 A 区 4 楼 412 仪器分析实验室", teacher: "陈老师"),
            course("debug-d", "大学英语", day: weekday, 7, 8, room: "明德楼 108", teacher: "Smith"),
            course("debug-e", "形势与政策", day: weekday, 9, 10, room: nil, teacher: nil),
            course("debug-f", "生物化学", day: weekday + 1, 1, 2, room: "博学楼 C102", teacher: "赵老师"),
            course("debug-g", "体育", day: weekday + 1, 5, 6, room: "体育馆", teacher: "孙老师"),
            course("debug-h", "物理化学", day: weekday + 2, 3, 4, room: "致远楼 210", teacher: "周老师"),
        ]
        // Three days on: a make-up day the school calendar has a note for.
        let noted = calendar.date(byAdding: .day, value: 3, to: today)!
        let offset = calendar.dateComponents([.day], from: start, to: noted).day!
        let datedDay = ScheduleDatedDay(
            date: text(noted), note: "调休补课：上周五的课",
            courses: [course("debug-dated", "微生物学", day: offset % 7 + 1, 3, 4,
                             room: "博学楼 B105", teacher: "吴老师", weeks: [offset / 7 + 1])]
        )
        return ScheduleEnvelope(
            schemaVersion: ScheduleEnvelope.currentVersion,
            messageType: ScheduleWireProtocol.MessageType.snapshot,
            generatedAt: generatedAt,
            semester: ScheduleSemester(id: "2026-2027-1", startDate: text(start), endDate: text(end), weekCount: weekCount),
            timezone: "Asia/Shanghai",
            currentWeek: ScheduleEnvelope.teachingWeek(at: generatedAt, semesterStart: text(start),
                                                       semesterEnd: text(end), timezone: "Asia/Shanghai"),
            coveredWeeks: weeks,
            periods: periods,
            courses: courses,
            days: [datedDay],
            appearance: ScheduleWatchAppearance(tints: ["有机化学": 0xFF9F0A, "药理学": 0x64D2FF])
        )
    }

    private static func agenda() -> WatchAgenda {
        let days = WatchAgendaStore.days()
        func item(_ id: String, _ date: String, _ title: String, start: String = "", done: Bool = false) -> WatchAgenda.Item {
            WatchAgenda.Item(itemID: id, date: date, title: title, todo: start.isEmpty, start: start,
                             end: "", location: "", done: done)
        }
        return WatchAgenda(today: days.today, items: [
            item("d1", days.today, "药物分析与质量控制综合实验（含仪器分析）：实验报告"),
            item("d2", days.today, "社团例会", start: "18:30"),
            item("d3", days.tomorrow, "有机化学：第五章习题", done: true),
            item("d4", "", "借图书馆的书"),
        ])
    }
}
#endif
