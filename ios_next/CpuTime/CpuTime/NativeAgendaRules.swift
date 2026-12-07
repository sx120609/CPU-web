import CoreGraphics
import Foundation

// The rules for 日程 in the iOS app, kept apart from the views so
// ios_next/scripts/check-agenda.sh can run them on their own. They follow
// server/src/shared/agenda.ts, the Android and HarmonyOS ports, and the Web
// timetable's chips (web/src/views/agenda/agendaChips.ts).

/// One item as the bridge sends it. Anything missing or malformed falls back to empty.
struct NativeAgendaItem: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var kind: String
    var title: String
    /// "yyyy-MM-dd", or empty for an undated to-do.
    var date: String
    /// "HH:mm", or empty for an all-day item.
    var start: String
    var end: String
    var location: String
    var note: String
    /// Minutes before the start; -1 for no reminder.
    var remind: Int
    /// "none", "daily", "weekdays", "weekly" or "monthly".
    var repeatRule: String
    var until: String
    var done: Bool
    /// The days a repeating item was ticked off.
    var doneDates: [String]
    var createdAt: Double

    enum CodingKeys: String, CodingKey {
        case id, kind, title, date, start, end, location, note, remind
        case repeatRule = "repeat"
        case until, done, doneDates, createdAt
    }

    init(id: String, kind: String = "event", title: String, date: String = "", start: String = "", end: String = "",
         location: String = "", note: String = "", remind: Int = -1, repeatRule: String = "none", until: String = "",
         done: Bool = false, doneDates: [String] = [], createdAt: Double = 0) {
        self.id = id
        self.kind = kind
        self.title = title
        self.date = date
        self.start = start
        self.end = end
        self.location = location
        self.note = note
        self.remind = remind
        self.repeatRule = repeatRule
        self.until = until
        self.done = done
        self.doneDates = doneDates
        self.createdAt = createdAt
    }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        func text(_ key: CodingKeys) -> String { (try? values.decodeIfPresent(String.self, forKey: key)) ?? "" }
        id = text(.id)
        kind = text(.kind) == "todo" ? "todo" : "event"
        title = text(.title)
        date = text(.date)
        start = text(.start)
        end = text(.end)
        location = text(.location)
        note = text(.note)
        remind = (try? values.decodeIfPresent(Int.self, forKey: .remind)) ?? -1
        repeatRule = text(.repeatRule)
        until = text(.until)
        done = (try? values.decodeIfPresent(Bool.self, forKey: .done)) ?? false
        doneDates = (try? values.decodeIfPresent([String].self, forKey: .doneDates)) ?? []
        createdAt = (try? values.decodeIfPresent(Double.self, forKey: .createdAt)) ?? 0
    }

    /// The item made safe to draw; nil when it lacks an id or a title.
    var sanitized: NativeAgendaItem? {
        guard !id.isEmpty, !title.isEmpty else { return nil }
        var copy = self
        if NativeAgendaRules.dayNumber(date) == nil { copy.date = "" }
        if NativeAgendaRules.minutes(start) == nil { copy.start = "" }
        if NativeAgendaRules.minutes(end) == nil { copy.end = "" }
        if NativeAgendaRules.dayNumber(until) == nil { copy.until = "" }
        if !["daily", "weekdays", "weekly", "monthly"].contains(repeatRule) { copy.repeatRule = "none" }
        copy.doneDates = doneDates.filter { NativeAgendaRules.dayNumber($0) != nil }
        return copy
    }

    var repeats: Bool { repeatRule != "none" }
}

/// An item on one day.
struct NativeAgendaOccurrence: Equatable, Identifiable {
    let item: NativeAgendaItem
    /// "yyyy-MM-dd".
    let date: String
    let done: Bool

    var id: String { item.id + "@" + date }

    /// "全天", "14:00" or "14:00–15:30".
    var timeText: String {
        guard !item.start.isEmpty else { return "全天" }
        return item.end.isEmpty ? item.start : "\(item.start)–\(item.end)"
    }
}

/// A timed item's place in a week column, in points down the column's periods. Items in free
/// time that cover each other too much share one cell (`entries`, earliest first).
struct NativeAgendaChip: Equatable, Identifiable {
    let entries: [NativeAgendaOccurrence]
    let y: CGFloat
    let height: CGFloat
    /// It starts during a class: no card of its own, but a count on that class's card, so the
    /// class's name stays readable. Only items in free time carry their title on the grid.
    let beside: Bool
    /// The index in `courses` of the class an item `beside` belongs to.
    let course: Int?
    /// Where each of `entries` really starts down the column, before its card was lifted or
    /// merged: a merged cell marks each one there with a dot.
    let marks: [CGFloat]

    init(entries: [NativeAgendaOccurrence], y: CGFloat, height: CGFloat, beside: Bool, course: Int? = nil,
         marks: [CGFloat]? = nil) {
        self.entries = entries
        self.y = y
        self.height = height
        self.beside = beside
        self.course = course
        self.marks = marks ?? entries.map { _ in y }
    }

    init(entry: NativeAgendaOccurrence, y: CGFloat, height: CGFloat, beside: Bool, course: Int? = nil, mark: CGFloat? = nil) {
        self.init(entries: [entry], y: y, height: height, beside: beside, course: course, marks: [mark ?? y])
    }

    /// The item the cell shows on its face.
    var entry: NativeAgendaOccurrence { entries[0] }
    var id: String { entry.id }

    func frame(columnWidth: CGFloat) -> CGRect {
        CGRect(x: 1, y: y, width: max(12, columnWidth - 2), height: height)
    }
}

struct NativeAgendaReminder: Equatable {
    let id: String
    let date: String
    let at: Date
    let title: String
    let text: String
    /// Tells apart two reminders of one occurrence (an exam's day-ahead and 30-minute ones).
    var slot = ""
}

enum NativeAgendaRules {
    private static let dayMilliseconds: Double = 86_400_000
    private static let chinaOffset: Double = 8 * 3_600_000

    /// Days since 1970-01-01 for a valid "yyyy-MM-dd".
    static func dayNumber(_ date: String) -> Int? {
        let parts = date.split(separator: "-", omittingEmptySubsequences: false)
        guard date.count == 10, parts.count == 3, parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
              let year = Int(parts[0]), let month = Int(parts[1]), let day = Int(parts[2]),
              (1...12).contains(month) else { return nil }
        let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
        let lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
        guard (1...lengths[month - 1]).contains(day) else { return nil }
        // Days from the civil date (Howard Hinnant's algorithm).
        let y = month <= 2 ? year - 1 : year
        let era = (y >= 0 ? y : y - 399) / 400
        let yearOfEra = y - era * 400
        let dayOfYear = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1
        let dayOfEra = yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear
        return era * 146_097 + dayOfEra - 719_468
    }

    static func date(ofDay number: Int) -> String {
        let z = number + 719_468
        let era = (z >= 0 ? z : z - 146_096) / 146_097
        let dayOfEra = z - era * 146_097
        let yearOfEra = (dayOfEra - dayOfEra / 1460 + dayOfEra / 36524 - dayOfEra / 146_096) / 365
        let dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100)
        let mp = (5 * dayOfYear + 2) / 153
        let day = dayOfYear - (153 * mp + 2) / 5 + 1
        let month = mp < 10 ? mp + 3 : mp - 9
        let year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0)
        func pad(_ value: Int, _ width: Int) -> String {
            let text = String(value)
            return String(repeating: "0", count: max(0, width - text.count)) + text
        }
        return "\(pad(year, 4))-\(pad(month, 2))-\(pad(day, 2))"
    }

    /// 1 = Monday … 7 = Sunday.
    static func weekday(_ date: String) -> Int? {
        guard let day = dayNumber(date) else { return nil }
        // 1970-01-01 was a Thursday.
        return ((day % 7 + 7) % 7 + 3) % 7 + 1
    }

    /// "08:05" → 485.
    static func minutes(_ value: String) -> Int? {
        let parts = value.split(separator: ":", omittingEmptySubsequences: false)
        guard value.count == 5, parts.count == 2, let hours = Int(parts[0]), let minutes = Int(parts[1]),
              (0...23).contains(hours), (0...59).contains(minutes) else { return nil }
        return hours * 60 + minutes
    }

    /// What is still to do: past to-dos left unticked (oldest first), then the ones without a day,
    /// in the order they were added (Web `agendaOpen`). A to-do is owed until it is ticked, its
    /// time or not, as NapTable keeps an overdue deadline listed; homework is given the time of
    /// the class it is due at, and would otherwise drop out the day after. An event of a day
    /// gone by is over unless it had no time.
    static func openTodos(_ items: [NativeAgendaItem], today: String) -> [NativeAgendaItem] {
        let candidates = items.filter { !$0.repeats && !$0.done }
        let base = dayNumber(today) ?? 0
        let overdue = candidates.filter { ($0.start.isEmpty || $0.kind == "todo") && (dayNumber($0.date).map { $0 < base } ?? false) }
            .sorted { ($0.date, $0.start) < ($1.date, $1.start) }
        return overdue + candidates.filter { $0.date.isEmpty }.sorted { $0.createdAt < $1.createdAt }
    }

    /// 作业: a to-do written from a class. It is an ordinary 日程 and is stored as one; what ties
    /// it to the course is its title, which begins with the course's name and a colon. That
    /// survives the site, other devices and the Web page, none of which know about courses.
    static func homeworkTitle(_ course: String) -> String { course + "：" }

    /// The to-dos still open that were written for `course`, due soonest first, undated last.
    static func homework(_ items: [NativeAgendaItem], course: String) -> [NativeAgendaItem] {
        let name = course.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return [] }
        return items.filter { item in !item.done && !item.repeats && isHomework(item, course: name) }
        .sorted { ($0.date.isEmpty ? "9999" : $0.date, $0.createdAt) < ($1.date.isEmpty ? "9999" : $1.date, $1.createdAt) }
    }

    /// The homework of `course` already ticked off, newest due date first, undated last: the
    /// course sheet keeps them under a folded 「已完成 · N」.
    static func finishedHomework(_ items: [NativeAgendaItem], course: String) -> [NativeAgendaItem] {
        let name = course.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return [] }
        return items.filter { item in item.done && !item.repeats && isHomework(item, course: name) }
            .sorted { ($0.date.isEmpty ? "0000" : $0.date, $0.start, $0.createdAt) > ($1.date.isEmpty ? "0000" : $1.date, $1.start, $1.createdAt) }
    }

    /// Whether `item` is a to-do written for `course`, open or not.
    static func isHomework(_ item: NativeAgendaItem, course: String) -> Bool {
        let name = course.trimmingCharacters(in: .whitespacesAndNewlines)
        return !name.isEmpty && item.kind == "todo" && (item.title.hasPrefix(name + "：") || item.title.hasPrefix(name + ":"))
    }

    /// A new piece of homework for `course`, due when the course next meets (`due`, at `start`)
    /// and reminded of the day before. With no later meeting it is left undated.
    static func homeworkDraft(course: String, due: String, start: String) -> NativeAgendaItem {
        let dated = dayNumber(due) != nil
        return NativeAgendaItem(id: "", kind: "todo", title: homeworkTitle(course.trimmingCharacters(in: .whitespacesAndNewlines)),
                                date: dated ? due : "", start: dated && minutes(start) != nil ? start : "", remind: dated ? 1440 : -1)
    }

    /// The first of `meetings` (each a date and a start clock) after `date`.
    static func nextMeeting(_ meetings: [(date: String, start: String)], after date: String) -> (date: String, start: String)? {
        meetings.filter { $0.date > date }.min { ($0.date, $0.start) < ($1.date, $1.start) }
    }

    /// Today in China time.
    static func today(_ now: Date = Date()) -> String { chinaParts(now).date }

    /// `clock` ("HH:mm", or the start of the day when empty) on `date`, China time.
    static func moment(_ date: String, _ clock: String = "") -> Date? {
        guard let day = dayNumber(date) else { return nil }
        let minute = minutes(clock) ?? 0
        return Date(timeIntervalSince1970: (Double(day) * dayMilliseconds + Double(minute) * 60_000 - chinaOffset) / 1000)
    }

    private static func weekdayName(_ date: String) -> String {
        weekday(date).map { ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][$0 - 1] } ?? ""
    }

    /// The day of one item, as NapTable writes a deadline: 「今天 18:00」, 「明天 18:00」,
    /// 「10 月 23 日 周五 18:00」 this year and 「2027 年 1 月 5 日 18:00」 in another. Without
    /// a time the clock is left off. Section titles keep `AgendaText.dayTitle`.
    static func deadlineText(date: String, start: String = "", now: Date = Date()) -> String {
        guard let day = dayNumber(date), let base = dayNumber(today(now)) else { return "" }
        let clock = minutes(start) != nil ? " " + start : ""
        let parts = date.split(separator: "-").compactMap { Int($0) }
        switch day - base {
        case 0: return "今天" + clock
        case 1: return "明天" + clock
        default:
            if date.prefix(4) == today(now).prefix(4) { return "\(parts[1]) 月 \(parts[2]) 日 \(weekdayName(date))" + clock }
            return "\(parts[0]) 年 \(parts[1]) 月 \(parts[2]) 日" + clock
        }
    }

    /// An open to-do past its due: its time, or the whole day when it has none. Events are never
    /// overdue; their time has only passed.
    static func isOverdue(_ item: NativeAgendaItem, on date: String, now: Date) -> Bool {
        guard item.kind == "todo", let day = dayNumber(date), let base = dayNumber(today(now)) else { return false }
        if minutes(item.start) != nil, let due = moment(date, item.start) { return due < now }
        return day < base
    }

    /// How long an open to-do has been overdue, one wording for the list, the course sheet and
    /// the widget. With a time it is NapTable's elapsed rule: 「逾期不足 1 小时」, then whole hours,
    /// then whole 24-hour days; without one, calendar days. Nil when it is not overdue.
    static func overdueText(_ item: NativeAgendaItem, on date: String, now: Date) -> String? {
        guard isOverdue(item, on: date, now: now) else { return nil }
        if minutes(item.start) != nil, let due = moment(date, item.start) {
            let elapsed = now.timeIntervalSince(due)
            if elapsed < 3_600 { return "逾期不足 1 小时" }
            if elapsed < 86_400 { return "逾期 \(Int(elapsed / 3_600)) 小时" }
            return "逾期 \(Int(elapsed / 86_400)) 天"
        }
        let days = (dayNumber(today(now)) ?? 0) - (dayNumber(date) ?? 0)
        return "逾期 \(max(1, days)) 天"
    }

    /// How far off an item's time is (NapTable's `remaining`): a later day counts calendar days,
    /// 「还有 N 天」; the same day whole hours or minutes (at least 1). A time gone by reads
    /// `overdueText` for a to-do and 「时间已过 N 分钟/小时/天」 for an event. Nil for an undated
    /// item, and for an all-day one on its day or after it.
    static func remainingText(_ item: NativeAgendaItem, on date: String, now: Date) -> String? {
        if let overdue = overdueText(item, on: date, now: now) { return overdue }
        guard let day = dayNumber(date), let base = dayNumber(today(now)) else { return nil }
        guard minutes(item.start) != nil, let at = moment(date, item.start) else {
            return day > base ? "还有 \(day - base) 天" : nil
        }
        let seconds = at.timeIntervalSince(now)
        if seconds >= 0, day > base { return "还有 \(day - base) 天" }
        let magnitude = abs(seconds)
        let amount = seconds <= -86_400 ? "\(Int(magnitude / 86_400)) 天"
            : magnitude >= 3_600 ? "\(Int(magnitude / 3_600)) 小时" : "\(max(1, Int(magnitude / 60))) 分钟"
        return (seconds >= 0 ? "还有 " : "时间已过 ") + amount
    }

    /// The time line of a row in the course sheet, NapTable's: 「截止 · 今天 18:00」 (「开始」 for
    /// an event, 「全天」 for one without a time, 「考试」 for an exam), 「结束 · …」 while an event is on, 「 · 已逾期」 once an open
    /// to-do is past due, and 「未设日期」 without a day. `overdue` draws it in red.
    static func dueLine(_ entry: NativeAgendaOccurrence, now: Date) -> (text: String, overdue: Bool) {
        let item = entry.item
        guard dayNumber(entry.date) != nil else { return ("未设日期", false) }
        if item.kind != "todo", !entry.done, let start = moment(entry.date, item.start), minutes(item.start) != nil,
           minutes(item.end) != nil, let end = moment(entry.date, item.end), start <= now, now < end {
            return ("结束 · " + deadlineText(date: entry.date, start: item.end, now: now), false)
        }
        // 教务's exams (`NativeExamRules.isExam`); an event without a time has no start to name.
        let label = item.kind == "todo" ? "截止" : item.id.hasPrefix("exam:") ? "考试" : item.start.isEmpty ? "全天" : "开始"
        let overdue = !entry.done && isOverdue(item, on: entry.date, now: now)
        return (label + " · " + deadlineText(date: entry.date, start: item.start, now: now) + (overdue ? " · 已逾期" : ""), overdue)
    }

    static func occurs(_ item: NativeAgendaItem, on date: String) -> Bool {
        guard let first = dayNumber(item.date), let day = dayNumber(date), day >= first else { return false }
        if let until = dayNumber(item.until), day > until { return false }
        switch item.repeatRule {
        case "daily": return true
        case "weekdays": return (weekday(date) ?? 7) <= 5
        case "weekly": return weekday(date) == weekday(item.date)
        case "monthly": return date.suffix(2) == item.date.suffix(2)
        default: return day == first
        }
    }

    static func isDone(_ item: NativeAgendaItem, on date: String) -> Bool {
        item.repeats ? item.doneDates.contains(date) : item.done
    }

    /// Everything on a day: all-day items first, then by start time, then in the order they were added.
    static func on(_ items: [NativeAgendaItem], date: String) -> [NativeAgendaOccurrence] {
        guard dayNumber(date) != nil else { return [] }
        return items.filter { occurs($0, on: date) }
            .sorted { a, b in
                if a.start.isEmpty != b.start.isEmpty { return a.start.isEmpty }
                if a.start != b.start { return a.start < b.start }
                return a.createdAt < b.createdAt
            }
            .map { NativeAgendaOccurrence(item: $0, date: date, done: isDone($0, on: date)) }
    }

    /// The timed items of a day, shared out among the day timeline's class groups so the day
    /// reads in clock order. `starts` holds each group's first bell in minutes, in the order
    /// the groups are drawn; bucket `n` goes above group `n`, and the last one under them all.
    /// An item at the minute a class starts goes above it. Items without a time are left out.
    static func timelineBuckets(_ entries: [NativeAgendaOccurrence], before starts: [Int?]) -> [[NativeAgendaOccurrence]] {
        var buckets = Array(repeating: [NativeAgendaOccurrence](), count: starts.count + 1)
        for entry in entries {
            guard let minute = minutes(entry.item.start) else { continue }
            let index = starts.firstIndex { start in start.map { minute <= $0 } ?? false } ?? starts.count
            buckets[index].append(entry)
        }
        return buckets
    }

    /// A day with all-day items or to-dos still open: a dot in the week header.
    static func headerDot(_ items: [NativeAgendaItem], date: String) -> Bool {
        on(items, date: date).contains { $0.item.start.isEmpty && !$0.done }
    }

    /// Where a clock time falls down a grid of `rowHeight` periods `gap` apart: inside a period in
    /// proportion, across a break in proportion, clamped before the first and after the last period.
    static func gridOffset(_ minutes: Int, rows: [NativeSchedulePeriod], rowHeight: CGFloat, gap: CGFloat) -> CGFloat {
        let step = rowHeight + gap
        var previousEnd: Int?
        for (index, period) in rows.enumerated() {
            guard let start = Self.minutes(period.startTime), let end = Self.minutes(period.endTime) else { return 0 }
            if minutes < start {
                if index == 0 { return 0 }
                let breakStart = previousEnd ?? start
                let length = max(1, start - breakStart)
                return CGFloat(index) * step - gap + gap * CGFloat(min(length, max(0, minutes - breakStart))) / CGFloat(length)
            }
            if minutes <= end {
                return CGFloat(index) * step + rowHeight * CGFloat(minutes - start) / CGFloat(max(1, end - start))
            }
            previousEnd = end
        }
        return max(0, CGFloat(rows.count) * step - gap)
    }

    /// The timed items of a day for a week column. `courses` are the periods its classes take.
    /// NapTable's placement: an item whose start falls on a class (one before the first
    /// period is pinned onto period 1) belongs to that class. Any other gets a card whose top
    /// is its time, at least a period tall (its length when it has an end), stopped at the
    /// next class and the foot of the column. Squeezed under min(half a period, 22pt), or past
    /// the last period, the card is lifted instead, never over the class above it. One that
    /// still cannot get that much (a short break) counts with the nearer class instead.
    /// A finished item leaves the grid, as NapTable's completed notes do; the day list and the
    /// month keep it, struck through, so the tick can be undone there.
    static func chips(_ items: [NativeAgendaItem], date: String, rows: [NativeSchedulePeriod], rowHeight: CGFloat,
                      gap: CGFloat, courses: [ClosedRange<Int>]) -> [NativeAgendaChip] {
        let step = rowHeight + gap
        let height = max(0, CGFloat(rows.count) * step - gap)
        guard rowHeight > 0, height > 0 else { return [] }
        let obstacles = courses.map { CGFloat($0.lowerBound - 1) * step...max(CGFloat($0.lowerBound - 1) * step, CGFloat($0.upperBound) * step - gap) }
        let minimum = min(rowHeight / 2, 22)
        let placed: [NativeAgendaChip] = on(items, date: date).compactMap { entry in
            guard !entry.done, let start = minutes(entry.item.start) else { return nil }
            let offset = gridOffset(start, rows: rows, rowHeight: rowHeight, gap: gap)
            let y = min(max(0, offset), height)
            let length = minutes(entry.item.end).flatMap { $0 > start ? gridOffset($0, rows: rows, rowHeight: rowHeight, gap: gap) - offset : nil } ?? 0
            if let index = obstacles.firstIndex(where: { $0.contains(y) }) {
                return NativeAgendaChip(entry: entry, y: y, height: max(0, length), beside: true, course: index)
            }
            var top = y
            let desired = max(length, rowHeight)
            let above = obstacles.filter { $0.upperBound <= top }.map(\.upperBound).max() ?? 0
            if top + desired > height { top = max(above, height - desired) }
            let below = obstacles.filter { $0.lowerBound > top }.map(\.lowerBound).min() ?? height
            let bottom = min(top + desired, below, height)
            if bottom - top < minimum { top = max(above, bottom - minimum) }
            // NapTable has no rule for a break too short to hold a card (a 日程 at 09:45
            // between two classes): its card would be a sliver nobody can tap. It goes with
            // the class it is nearer to instead, the earlier one on a tie, as a count on
            // that card, like an item that starts during a class.
            if bottom - top < minimum {
                let before = obstacles.indices.filter { obstacles[$0].upperBound <= y }.max { obstacles[$0].upperBound < obstacles[$1].upperBound }
                let after = obstacles.indices.filter { obstacles[$0].lowerBound > y }.min { obstacles[$0].lowerBound < obstacles[$1].lowerBound }
                let nearer = switch (before, after) {
                case let (before?, after?): y - obstacles[before].upperBound <= obstacles[after].lowerBound - y ? before : after
                case let (before, after): before ?? after
                }
                if let nearer { return NativeAgendaChip(entry: entry, y: y, height: 0, beside: true, course: nearer) }
            }
            return NativeAgendaChip(entry: entry, y: top, height: bottom - top, beside: false, mark: y)
        }
        return placed.filter(\.beside) + clusters(placed.filter { !$0.beside })
    }

    /// The items each class carries, by its index in `courses`, in the order they start.
    static func attached(_ chips: [NativeAgendaChip]) -> [Int: [NativeAgendaOccurrence]] {
        var result: [Int: [NativeAgendaOccurrence]] = [:]
        for chip in chips where chip.beside {
            if let course = chip.course { result[course, default: []].append(contentsOf: chip.entries) }
        }
        return result
    }

    /// NapTable's cells for notes in free time: in order down the column (then by time, then
    /// id), an item joins the cell above when they overlap by more than min(8pt, a fifth of
    /// either); the cell then spans both. A slight overlap keeps two cells, the later one
    /// covering the earlier one's bottom edge.
    static func clusters(_ chips: [NativeAgendaChip]) -> [NativeAgendaChip] {
        let ordered = chips.sorted { a, b in
            if a.y != b.y { return a.y < b.y }
            if a.entry.item.start != b.entry.item.start { return a.entry.item.start < b.entry.item.start }
            return a.entry.id < b.entry.id
        }
        var cells: [NativeAgendaChip] = []
        var group: [NativeAgendaOccurrence] = []
        var marks: [CGFloat] = []
        var top: CGFloat = 0
        var bottom: CGFloat = 0
        func flush() {
            if !group.isEmpty { cells.append(NativeAgendaChip(entries: group, y: top, height: bottom - top, beside: false, marks: marks)) }
        }
        for chip in ordered {
            let overlap = min(bottom, chip.y + chip.height) - max(top, chip.y)
            let allowance = min(8, (bottom - top) / 5, chip.height / 5)
            if !group.isEmpty, overlap > allowance {
                group.append(chip.entry)
                marks.append(chip.marks.first ?? chip.y)
                top = min(top, chip.y)
                bottom = max(bottom, chip.y + chip.height)
            } else {
                flush()
                group = [chip.entry]
                marks = [chip.marks.first ?? chip.y]
                top = chip.y
                bottom = chip.y + chip.height
            }
        }
        flush()
        return cells
    }

    /// The time on a week cell: 「课前 」 or 「课后 」 when it falls outside the periods, then
    /// the start, then 「 截止」 for a to-do (NapTable's caption).
    static func chipCaption(_ entry: NativeAgendaOccurrence, rows: [NativeSchedulePeriod]) -> String {
        let minute = minutes(entry.item.start) ?? 0
        let first = rows.first.flatMap { minutes($0.startTime) } ?? 0
        let last = rows.last.flatMap { minutes($0.endTime) } ?? 1440
        let edge = minute < first ? "课前 " : minute > last ? "课后 " : ""
        return edge + entry.item.start + (entry.item.kind == "todo" ? " 截止" : "")
    }

    /// 「截止」 for a to-do and 「定时」 for an event, as a popover row or long-press preview says.
    static func timeKind(_ item: NativeAgendaItem) -> String { item.kind == "todo" ? "截止" : "定时" }

    private static func chinaParts(_ date: Date) -> (date: String, minutes: Int) {
        let shifted = date.timeIntervalSince1970 * 1000 + chinaOffset
        let day = Int(floor(shifted / dayMilliseconds))
        return (Self.date(ofDay: day), Int((shifted - Double(day) * dayMilliseconds) / 60_000))
    }

    /// The 日程 a Live Activity can show: those with a start time that are not ticked off, from
    /// today through the next `days` days, earliest first. `end` is nil without a later end time.
    /// The identity is stable for one item on one day and safe to send (letters, digits, - and _).
    static func activities(_ items: [NativeAgendaItem], now: Date, days: Int = 8, limit: Int = 60) -> [NativeAgendaActivity] {
        guard let today = dayNumber(chinaParts(now).date) else { return [] }
        var result: [NativeAgendaActivity] = []
        for item in items {
            guard let clock = minutes(item.start), let first = dayNumber(item.date) else { continue }
            var day = max(first, today)
            while day <= today + days {
                let date = Self.date(ofDay: day)
                if occurs(item, on: date), !isDone(item, on: date) {
                    func moment(_ minute: Int) -> Date {
                        Date(timeIntervalSince1970: (Double(day) * dayMilliseconds + Double(minute) * 60_000 - chinaOffset) / 1000)
                    }
                    let end = minutes(item.end).flatMap { $0 > clock ? moment($0) : nil }
                    if (end ?? moment(clock)) > now {
                        let safe = String(item.id.unicodeScalars.map { scalar in
                            CharacterSet.alphanumerics.contains(scalar) && scalar.isASCII || scalar == "-" || scalar == "_" ? Character(scalar) : "_"
                        }.prefix(100))
                        result.append(NativeAgendaActivity(id: "agenda-\(safe)-\(date.replacingOccurrences(of: "-", with: ""))",
                                                           itemID: item.id, date: date, title: item.title, location: item.location,
                                                           start: moment(clock), end: end))
                    }
                }
                if !item.repeats { break }
                day += 1
            }
        }
        // Two items whose identities read the same once made safe: keep the earlier, so
        // the plan they are sent in never carries a duplicate.
        var seen = Set<String>()
        return Array(result.sorted { ($0.start, $0.id) < ($1.start, $1.id) }.filter { seen.insert($0.id).inserted }.prefix(limit))
    }

    /// The reminders due in (from, until], earliest first; an occurrence already ticked off is skipped.
    /// 教务's exams are also reminded of 30 minutes before they start, as NapTable reminds of
    /// anything one has to attend; the two stay apart by `slot`.
    static func reminders(_ items: [NativeAgendaItem], from: Date, until: Date, limit: Int) -> [NativeAgendaReminder] {
        guard let today = dayNumber(chinaParts(from).date),
              let lastDay = dayNumber(chinaParts(until.addingTimeInterval(7 * 86_400)).date) else { return [] }
        var result: [NativeAgendaReminder] = []
        for item in items where item.remind >= 0 {
            guard let first = dayNumber(item.date) else { continue }
            var day = max(first, today - 1)
            while day <= lastDay {
                let date = Self.date(ofDay: day)
                if occurs(item, on: date), !isDone(item, on: date) {
                    func moment(_ minute: Int) -> Date {
                        Date(timeIntervalSince1970: (Double(day) * dayMilliseconds + Double(minute) * 60_000 - chinaOffset) / 1000)
                    }
                    let clock = minutes(item.start).map { $0 - item.remind } ?? 8 * 60 - (item.remind >= 1440 ? 1440 : 0)
                    var points = [(at: moment(clock), lead: item.remind, slot: "")]
                    if item.id.hasPrefix("exam:"), let start = minutes(item.start), item.remind != 30 {
                        points.append((at: moment(start - 30), lead: 30, slot: "30"))
                    }
                    for point in points where point.at > from && point.at <= until {
                        let words = reminderWords(item, date: date, lead: point.lead, at: point.at)
                        result.append(NativeAgendaReminder(id: item.id, date: date, at: point.at, title: String(words.title.prefix(60)),
                                                           text: words.body, slot: point.slot))
                    }
                }
                if !item.repeats { break }
                day += 1
            }
        }
        return Array(result.sorted { $0.at < $1.at }.prefix(limit))
    }

    /// NapTable's notification wording, by kind and lead: 「明天截止：X」 「还有 2 小时截止：X」
    /// 「还有 30 分钟开始：X」 「开始时间到了：X」 (考试 for an exam), the body 「明天 18:00 截止。」,
    /// 「14:00 开始，请提前做好准备。」 or 「14:00 开始，请准时参加。」, then the place.
    private static func reminderWords(_ item: NativeAgendaItem, date: String, lead: Int, at: Date) -> (title: String, body: String) {
        let exam = item.id.hasPrefix("exam:")
        // An exam's title already starts with 考试; the verb says it.
        let name = exam && item.title.hasPrefix("考试 · ") ? String(item.title.dropFirst(5)) : item.title
        let verb = item.kind == "todo" ? "截止" : exam ? "考试" : "开始"
        let sameDay = chinaParts(at).date == date
        let day = sameDay ? "今天" : "明天"
        let title: String
        var body: String
        if item.start.isEmpty {
            // A whole day has no time to count down to.
            title = item.kind == "todo" ? "\(day)截止：\(name)" : "\(day)：\(name)"
            body = item.kind == "todo" ? "\(day)截止。" : "\(day)全天。"
        } else {
            let time = sameDay ? item.start : "明天 " + item.start
            if lead == 0 {
                title = "\(verb)时间到了：\(name)"
                body = item.kind == "todo" ? "\(time) 截止。" : "\(time) \(verb)，请准时参加。"
            } else {
                title = !sameDay ? "明天\(verb)：\(name)"
                    : lead % 60 == 0 ? "还有 \(lead / 60) 小时\(verb)：\(name)" : "还有 \(lead) 分钟\(verb)：\(name)"
                body = item.kind == "todo" ? "\(time) 截止。" : "\(time) \(verb)，请提前做好准备。"
            }
        }
        if !item.location.isEmpty { body += "地点：\(item.location)" }
        return (title, body)
    }
}

/// One 日程 on one day, as a Live Activity shows it (`NativeAgendaRules.activities`).
struct NativeAgendaActivity: Equatable, Sendable {
    let id: String
    let itemID: String
    let date: String
    let title: String
    let location: String
    let start: Date
    /// Nil when the item has no end time after its start.
    let end: Date?
}
