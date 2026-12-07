import Foundation
import WidgetKit

/// App 里拿到的课表按日期展开后写进 App Group，iPhone 小组件只读这一份，不再请求服务端。
/// 整学期的快照整份覆盖；只按周取的快照（翻到别的周、研究生课表）只替换那一周的日子。
@MainActor
enum NativeWidgetLocalSchedule {
    static let fileName = "schedule-widget-local-days.json"

    /// 和小组件那边 `ScheduleDay` / `ScheduleCourse` 的字段一一对应。
    struct Day: Codable, Equatable {
        let day: Int
        let label: String
        let date: String
        let week: Int
        let courses: [Course]
    }

    struct Course: Codable, Equatable {
        let name: String
        let teacher: String?
        let location: String?
        let note: String?
        let slotNote: String?
        let startTime: String?
        let endTime: String?
        let startSlot: Int?
        let endSlot: Int?
        /// 情侣课表开着、TA 也上这节课（同名同时间）时为 true，小组件在这节课上写「一起」。别的时候不写这一项。
        var together: Bool? = nil
    }

    struct Record: Codable, Equatable {
        let semester: String
        let days: [Day]
        /// 调休表里的法定放假日，小组件拿去覆盖离线推算的假期。旧版本写的文件没有这一项。
        var holidays: [PublishedHoliday]? = nil
        /// 学期第一天和最后一天，小组件靠它认出寒暑假、课表过期。旧版本写的文件没有。
        var termStart: String? = nil
        var termEnd: String? = nil
        /// The days the term's 调休表 gives off and the days it makes up classes on. 上课闹钟 tells
        /// them apart once 节假日响铃 is off; a file from an older version has neither.
        var offDays: [String]? = nil
        var makeupDays: [String]? = nil
    }

    /// 各学期的「优先显示」（课名 → 优先级）。重叠的课在小组件里和课表、实时活动一样只留排在前面的。
    private static var priorities: [String: [String: Int]] = [:]
    /// TA 的课，按日期。只用来判断哪节课是一起上的；写进小组件文件的只有那个「一起」标记，没有 TA 的课表。
    private static var partnerMeetings: [String: [NativeClassReminderRules.Meeting]] = [:]
    private static weak var store: NativeScheduleStore?

    /// 情侣课表显示、隐藏或 TA 的课表变了：重写一遍，小组件上的「一起」跟着变。
    static func setPartner(_ meetings: [String: [NativeClassReminderRules.Meeting]]) {
        guard meetings != partnerMeetings else { return }
        partnerMeetings = meetings
        if let snapshot = store?.latestSnapshot { accept(snapshot) }
    }

    static func connect(to store: NativeScheduleStore) {
        removeLegacyEndpoint()
        self.store = store
        priorities = store.prioritiesBySemester
        store.onLatestSnapshotChange = { snapshot in accept(snapshot) }
        store.onPrioritiesChange = { [weak store] value in
            guard value != priorities else { return }
            priorities = value
            // 调了优先级：按新的先后重写一遍，小组件跟着刷新。
            if let snapshot = store?.latestSnapshot { accept(snapshot) }
        }
        accept(store.latestSnapshot)
    }

    static func accept(_ snapshot: NativeScheduleSnapshot?) {
        guard let snapshot else {
            // 退出登录、换账号：别让下一个人的小组件看到上一个人的课。
            ChineseCalendarInfo.usePublishedHolidays([])
            write(nil)
            return
        }
        guard snapshot.auth.authenticated, snapshot.error == nil,
              let record = record(from: snapshot, merging: read(),
                                  priorities: priorities[snapshot.data?.currentSemester ?? ""] ?? [:]) else { return }
        // App 里的课表、月视图也按这份放假安排显示假期。
        ChineseCalendarInfo.usePublishedHolidays(record.holidays ?? [])
        write(record)
    }

    /// `existing` 是上一次写的那份：只按周取的快照缺别的周的课，同一学期时保留那些日子。
    /// `priorities` 是这个学期的「优先显示」：同一时段有先后时只写排在前面的课，被盖住一部分的课
    /// 只写露出来的那几节（和课表格子的规则一样，`NativeSchedulePriority.place`）；没排过先后的照旧都写。
    static func record(from snapshot: NativeScheduleSnapshot, merging existing: Record? = nil,
                       priorities: [String: Int] = [:]) -> Record? {
        guard let data = snapshot.data, let calendar = snapshot.calendar,
              !data.currentSemester.isEmpty else { return nil }
        let coveredWeeks: Set<Int>
        if snapshot.completeSemester {
            coveredWeeks = Set(calendar.weeks.map(\.week))
        } else if let week = Int(data.currentWeek) {
            coveredWeeks = [week]
        } else {
            return nil
        }
        let periods = snapshot.periods
        let byNumber = Dictionary(periods.map { ($0.number, $0) }, uniquingKeysWith: { first, _ in first })

        var days: [Day] = []
        for week in calendar.weeks where coveredWeeks.contains(week.week) {
            for date in week.days {
                // 星期按日期本身算：教务的周历有的从周日排起，下标不一定是星期几。
                guard let day = weekday(of: date) else { continue }
                guard let resolved = resolvedDay(date: date, day: day, week: week.week, calendar: calendar) else {
                    // 放假：这一天明确没课。
                    days.append(Day(day: day, label: dayLabel(day), date: date, week: week.week, courses: []))
                    continue
                }
                var blocks: [NativeScheduleCourseBlockRecord] = []
                for cell in data.cells where cell.day == resolved.day {
                    for course in cell.courses where course.weekList.isEmpty || course.weekList.contains(resolved.week) {
                        let range = NativeSchedulePeriod.normalizedRange(
                            bigSlot: cell.bigSlot, startSlot: course.startSlot, endSlot: course.endSlot, periods: periods
                        )
                        blocks.append(NativeScheduleCourseBlockRecord(
                            id: course.id, course: course, bigSlot: cell.bigSlot,
                            startSlot: range.start, endSlot: range.end
                        ))
                    }
                }
                let merged = NativeScheduleCourseBlockMerger.merge(blocks)
                let courses = NativeSchedulePriority.place(merged, priorities: priorities).map { piece -> Course in
                    let block = piece.block
                    let course = block.course
                    let slotNote = course.slotNote?.trimmedNonEmpty
                    // 自定的起止时间是整门课的：被盖掉开头或结尾的那一段按节次的时间算。
                    let customStart = piece.startSlot == block.startSlot ? course.customStartTime?.trimmedNonEmpty : nil
                    let customEnd = piece.endSlot == block.endSlot ? course.customEndTime?.trimmedNonEmpty : nil
                    let startTime = customStart ?? byNumber[piece.startSlot]?.startTime
                    let endTime = customEnd ?? byNumber[piece.endSlot]?.endTime
                    var together: Bool?
                    if let theirs = partnerMeetings[date], let start = startTime.flatMap(ScheduleShortcutReader.minutes),
                       let end = endTime.flatMap(ScheduleShortcutReader.minutes),
                       NativeClassReminderRules.isTogether(
                        NativeClassReminderRules.Meeting(name: course.name, location: nil, date: date, start: start, end: end), with: theirs) {
                        together = true
                    }
                    return Course(
                        name: course.name,
                        teacher: course.teacher,
                        location: course.location.map(ScheduleClassroom.only),
                        // 和服务端一样：先节次备注，没有就写上课周次。
                        note: slotNote ?? course.weeks.trimmedNonEmpty,
                        slotNote: slotNote,
                        startTime: startTime,
                        endTime: endTime,
                        startSlot: piece.startSlot,
                        endSlot: piece.endSlot,
                        together: together
                    )
                }
                .sorted { ($0.startTime ?? "", $0.name) < ($1.startTime ?? "", $1.name) }
                days.append(Day(day: day, label: dayLabel(day), date: date, week: week.week, courses: courses))
            }
        }
        guard !days.isEmpty else { return nil }
        var byDate = Dictionary(days.map { ($0.date, $0) }, uniquingKeysWith: { first, _ in first })
        var holidays = PublishedHoliday.fromOffDays(
            calendar.adjustments
                .filter { $0.kind == "off" }
                .map { (date: $0.date, note: $0.note ?? "") }
        )
        var offDays = calendar.adjustments.filter { $0.kind == "off" }.map(\.date).sorted()
        var makeupDays = calendar.adjustments.filter { $0.kind == "swap" }.map(\.date).sorted()
        if !snapshot.completeSemester, let existing, existing.semester == data.currentSemester {
            for day in existing.days where byDate[day.date] == nil { byDate[day.date] = day }
            if holidays.isEmpty { holidays = existing.holidays ?? [] }
            if offDays.isEmpty, makeupDays.isEmpty {
                offDays = existing.offDays ?? []
                makeupDays = existing.makeupDays ?? []
            }
        }
        // 学期起止按校历的周：第一周的第一天到最后一周的最后一天，没有周历时用校历写的起止。
        let calendarDays = calendar.weeks.flatMap(\.days).sorted()
        let termStart = calendarDays.first ?? calendar.semesterStart.trimmedNonEmpty
        let termEnd = calendarDays.last ?? calendar.semesterEnd.trimmedNonEmpty
        return Record(
            semester: data.currentSemester,
            days: byDate.values.sorted { $0.date < $1.date },
            holidays: holidays,
            termStart: termStart.flatMap { $0.count == 10 ? $0 : nil },
            termEnd: termEnd.flatMap { $0.count == 10 ? $0 : nil },
            offDays: offDays,
            makeupDays: makeupDays
        )
    }

    /// 调休：放假返回 `nil`，补课换成被补的那一天。和实时活动的规则一样。
    /// The Watch snapshot (`PhoneWatchSchedule`) uses it too, so both find the week of the
    /// day being made up from the calendar's own week rows and never disagree.
    static func resolvedDay(
        date: String,
        day: Int,
        week: Int,
        calendar: NativeScheduleCalendar
    ) -> (day: Int, week: Int)? {
        ScheduleMakeupRules.resolvedDay(date: date, day: day, week: week, calendar: calendar)
    }

    private static var url: URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: NextWidgetConfiguration.appGroup)?
            .appendingPathComponent(fileName)
    }

    private static func read() -> Record? {
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Record.self, from: data)
    }

    /// 以前小组件自己请求服务端，App 会写一份带 token 的接口地址；现在用不上了，别留在共享容器里。
    private static func removeLegacyEndpoint() {
        UserDefaults(suiteName: NextWidgetConfiguration.appGroup)?
            .removeObject(forKey: NextWidgetConfiguration.legacyWidgetEndpointKey)
        guard let container = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: NextWidgetConfiguration.appGroup
        ) else { return }
        for name in NextWidgetConfiguration.legacyWidgetFileNames {
            try? FileManager.default.removeItem(at: container.appendingPathComponent(name))
        }
    }

    private static func write(_ record: Record?) {
        // System search follows the same dated timetable.
        NativeScheduleSpotlight.index(record)
        defer {
            // So do the class alarms, once the file is written.
            if NativeRoutineAlarms.shared.morningOn || NativeRoutineAlarms.shared.napOn { NativeRoutineAlarms.shared.refresh() }
            // And 课前提醒.
            if #available(iOS 17.0, *), NativeClassReminders.shared.enabled { NativeClassReminders.shared.refresh() }
            // And 「TA 下课了」, whose wording depends on the user's own classes.
            if #available(iOS 17.0, *), NativeCoupleExtras.shared.classOverOn { NativeCoupleExtras.shared.refresh() }
        }
        guard let url else { return }
        guard let record else {
            guard FileManager.default.fileExists(atPath: url.path) else { return }
            try? FileManager.default.removeItem(at: url)
            WidgetCenter.shared.reloadAllTimelines()
            return
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        guard let data = try? encoder.encode(record) else { return }
        // 内容没变就不写、不刷新，省得每次切周都去催小组件。
        if let existing = try? Data(contentsOf: url), existing == data { return }
        do {
            try data.write(to: url, options: .atomic)
            try FileManager.default.setAttributes(
                [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
                ofItemAtPath: url.path
            )
        } catch {
            return
        }
        WidgetCenter.shared.reloadAllTimelines()
    }

    private static func dayLabel(_ day: Int) -> String {
        let labels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
        return labels.indices.contains(day - 1) ? labels[day - 1] : "周\(day)"
    }

    /// 周一为 1、周日为 7。
    private static func weekday(of date: String) -> Int? {
        guard let value = formatter.date(from: date), formatter.string(from: value) == date else { return nil }
        let weekday = formatter.calendar.component(.weekday, from: value)
        return weekday == 1 ? 7 : weekday - 1
    }

    private static let formatter: DateFormatter = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.isLenient = false
        return formatter
    }()
}
