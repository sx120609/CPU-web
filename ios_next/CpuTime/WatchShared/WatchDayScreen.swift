import Foundation

/// Where one class of a day stands against the clock, for the Watch app's
/// screens. Like the rest of the snapshot, a class is on from its first
/// minute up to, not including, the minute it ends.
nonisolated struct WatchCourseClock: Equatable {
    /// The class is held today. Every other reading is nil or false on another day.
    let isToday: Bool
    let isCurrent: Bool
    /// Today's class is over.
    let hasEnded: Bool
    /// Whole minutes, rounded up, until the class starts, or until it ends
    /// once it is on. Nil once it is over.
    let remainingMinutes: Int?
    /// 0 to 1 through the class while it is on.
    let progress: Double?

    init(course: WatchCourse, on day: Date, now: Date, calendar: Calendar) {
        let occurrence = ScheduleCourseOccurrence(course: course, date: day)
        guard calendar.isDate(day, inSameDayAs: now),
              let start = WatchScheduleWidgetConfiguration.courseStartDate(for: occurrence, calendar: calendar),
              let end = WatchScheduleWidgetConfiguration.courseEndDate(for: occurrence, calendar: calendar),
              end > start else {
            isToday = calendar.isDate(day, inSameDayAs: now)
            isCurrent = false
            hasEnded = false
            remainingMinutes = nil
            progress = nil
            return
        }
        isToday = true
        isCurrent = start <= now && now < end
        hasEnded = now >= end
        let remaining = Int(((isCurrent ? end : start).timeIntervalSince(now) / 60).rounded(.up))
        remainingMinutes = remaining > 0 ? remaining : nil
        progress = isCurrent
            ? min(1, max(0, now.timeIntervalSince(start) / end.timeIntervalSince(start)))
            : nil
    }

    /// What the minutes left count down to.
    var countdownLabel: String? {
        guard remainingMinutes != nil else { return nil }
        return isCurrent ? "距下课" : "距上课"
    }

    /// The line a card of today's list carries. The cards of another day carry none.
    var status: String? {
        guard isToday else { return nil }
        if hasEnded { return "已结束" }
        return isCurrent ? "正在上课" : "待上课"
    }
}

/// How the Watch app splits a day: one class on the first screen, the rest in
/// the list under it.
nonisolated struct WatchDayCourses: Equatable {
    /// The class that is on, else the next one today; a later day's first class.
    let featured: WatchCourse?
    let remaining: [WatchCourse]

    /// `courses` in the order of the day. A day gone by lists them all and
    /// features none; today leaves out the classes that are over.
    init(courses: [WatchCourse], on day: Date, now: Date, calendar: Calendar) {
        let today = calendar.startOfDay(for: now)
        let date = calendar.startOfDay(for: day)
        guard date >= today else {
            featured = nil
            remaining = courses
            return
        }
        let upcoming = date > today ? courses : courses.filter {
            !WatchCourseClock(course: $0, on: day, now: now, calendar: calendar).hasEnded
        }
        featured = upcoming.first
        remaining = Array(upcoming.dropFirst())
    }
}

/// One column of the Watch app's 「本周课数」.
nonisolated struct WatchWeekDay: Identifiable, Equatable {
    /// The start of the day in the snapshot's time zone.
    let date: Date
    /// 「一」 to 「日」.
    let weekday: String
    let dayNumber: Int
    /// Nil on a week of the term the phone has not sent, which is not a day
    /// without classes. A day outside the term has none.
    let courseCount: Int?
    var id: Date { date }
}

/// A date outside the term, as the Watch app's rest screen tells it.
nonisolated struct WatchVacation: Equatable {
    let kind: WatchVacationKind
    /// Known only before a term that has classes. Once the term is over,
    /// nothing on the Watch says when the next one starts.
    let daysUntilTerm: Int?

    var countdown: String? {
        guard let daysUntilTerm, daysUntilTerm > 0 else { return nil }
        return "距开学还有 \(daysUntilTerm) 天"
    }
}

extension WatchVacationKind {
    /// The heading of the Watch app's rest screen.
    var name: String {
        switch self {
        case .winter: return "寒假"
        case .summer: return "暑假"
        case .other: return "假期"
        }
    }
}

extension ScheduleEnvelope {
    /// The Monday-to-Sunday week around a date, with how many classes each day holds.
    func weekDays(containing date: Date) -> [WatchWeekDay] {
        let calendar = calendar
        let selected = calendar.startOfDay(for: date)
        guard let monday = calendar.date(
            byAdding: .day, value: -((calendar.component(.weekday, from: selected) + 5) % 7), to: selected
        ) else { return [] }
        let weekdays = ["一", "二", "三", "四", "五", "六", "日"]
        return (0..<7).compactMap { offset -> WatchWeekDay? in
            guard let day = calendar.date(byAdding: .day, value: offset, to: monday) else { return nil }
            let week = week(on: day)
            let count: Int? = week == 0 ? 0 : (coveredWeeks.contains(week) ? courses(on: day).count : nil)
            return WatchWeekDay(
                date: day,
                weekday: weekdays[offset],
                dayNumber: calendar.component(.day, from: day),
                courseCount: count
            )
        }
    }

    /// The break a date outside the term falls in. Nil inside the term.
    func vacation(on date: Date) -> WatchVacation? {
        guard case .vacation(let kind)? = WatchScheduleWidgetConfiguration.notice(in: self, at: date),
              let start = self.date(semester.startDate) else { return nil }
        let day = calendar.startOfDay(for: date)
        // The start of the term comes with its timetable: a term with dates
        // and no classes yet is not one to count down to.
        let days = day < start && !courses.isEmpty
            ? calendar.dateComponents([.day], from: day, to: start).day
            : nil
        return WatchVacation(kind: kind, daysUntilTerm: days)
    }
}

/// One page of the Watch app: a date.
nonisolated struct WatchSchedulePage: Identifiable, Equatable {
    /// The date as a number, 20261209, in the snapshot's time zone.
    let id: Int
    /// The start of the day.
    let date: Date
}

/// The dates of one teaching week in the Watch app's date list.
nonisolated struct WatchSchedulePageGroup: Identifiable, Equatable {
    /// 0 for today outside the term, which is the only such date with a page.
    let week: Int
    let pages: [WatchSchedulePage]
    var id: Int { week }
}

/// The Watch app's pages for one snapshot on one day. Every date of the term
/// has a page, and so does today when it falls outside the term: that page
/// is the holiday screen. The app asks for them on every tick of its clock,
/// so they are built once and looked up by id from then on.
final class WatchSchedulePages {
    let snapshot: ScheduleEnvelope
    let todayID: Int
    let days: [WatchSchedulePage]
    /// The pages by teaching week, in order, for the date list.
    let groups: [WatchSchedulePageGroup]
    private let indices: [Int: Int]
    private var weeks: [Date: [WatchWeekDay]] = [:]

    init(snapshot: ScheduleEnvelope, now: Date) {
        self.snapshot = snapshot
        let calendar = snapshot.calendar
        todayID = Self.dayID(now, calendar: calendar)
        var days: [WatchSchedulePage] = []
        if let start = snapshot.date(snapshot.semester.startDate), let end = snapshot.date(snapshot.semester.endDate) {
            var date = start
            while date <= end {
                days.append(WatchSchedulePage(id: Self.dayID(date, calendar: calendar), date: date))
                guard let next = calendar.date(byAdding: .day, value: 1, to: date) else { break }
                date = next
            }
            let today = calendar.startOfDay(for: now)
            if today < start {
                days.insert(WatchSchedulePage(id: todayID, date: today), at: 0)
            } else if today > end {
                days.append(WatchSchedulePage(id: todayID, date: today))
            }
        }
        self.days = days
        indices = Dictionary(days.enumerated().map { ($0.element.id, $0.offset) }, uniquingKeysWith: { first, _ in first })
        var groups: [WatchSchedulePageGroup] = []
        for day in days {
            let week = snapshot.week(on: day.date)
            if let last = groups.last, last.week == week {
                groups[groups.count - 1] = WatchSchedulePageGroup(week: week, pages: last.pages + [day])
            } else {
                groups.append(WatchSchedulePageGroup(week: week, pages: [day]))
            }
        }
        self.groups = groups
    }

    static func dayID(_ date: Date, calendar: Calendar) -> Int {
        let values = calendar.dateComponents([.year, .month, .day], from: date)
        return (values.year ?? 0) * 10_000 + (values.month ?? 0) * 100 + (values.day ?? 0)
    }

    func index(of id: Int) -> Int? { indices[id] }

    func page(_ id: Int) -> WatchSchedulePage? { indices[id].map { days[$0] } }

    func page(on date: Date) -> WatchSchedulePage? { page(Self.dayID(date, calendar: snapshot.calendar)) }

    /// The page asked for, else today's, else the first of the term.
    func selection(_ requested: Int) -> WatchSchedulePage? {
        page(requested) ?? page(todayID) ?? days.first
    }

    /// The page a step before or after, or nil at either end.
    func adjacent(to id: Int, offset: Int) -> WatchSchedulePage? {
        guard let index = indices[id], days.indices.contains(index + offset) else { return nil }
        return days[index + offset]
    }

    /// 「本周课数」 for the week around a date, counted once for all seven of its days.
    func week(containing date: Date) -> [WatchWeekDay] {
        let calendar = snapshot.calendar
        let selected = calendar.startOfDay(for: date)
        guard let monday = calendar.date(
            byAdding: .day, value: -((calendar.component(.weekday, from: selected) + 5) % 7), to: selected
        ) else { return [] }
        if let cached = weeks[monday] { return cached }
        let result = snapshot.weekDays(containing: monday)
        weeks[monday] = result
        return result
    }
}

/// Keeps the pages until the timetable or the day changes.
final class WatchSchedulePageCache {
    private var cached: WatchSchedulePages?

    func pages(for snapshot: ScheduleEnvelope, now: Date) -> WatchSchedulePages {
        if let cached, cached.todayID == WatchSchedulePages.dayID(now, calendar: snapshot.calendar),
           cached.snapshot == snapshot {
            return cached
        }
        let pages = WatchSchedulePages(snapshot: snapshot, now: now)
        cached = pages
        return pages
    }
}

extension ScheduleEnvelope {
    /// What the Watch app's date list says about a date: the break it falls
    /// in, 「未同步」 on a week the phone has not sent, else how many classes.
    func daySummary(on date: Date) -> String {
        if let vacation = vacation(on: date) { return vacation.kind.name }
        guard coveredWeeks.contains(week(on: date)) else { return "未同步" }
        let count = courses(on: date).count
        return count == 0 ? "无课" : "\(count) 节课"
    }
}

extension WatchCourse {
    /// Where the class sits in the school day: the bells are how a timetable here is read.
    var periodLabel: String {
        startPeriod == endPeriod ? "第 \(startPeriod) 节" : "第 \(startPeriod)–\(endPeriod) 节"
    }
}
