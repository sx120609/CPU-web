import AppIntents
import CoreSpotlight
import CryptoKit
import Foundation
import os
import UniformTypeIdentifiers

/// The timetable's courses in system search: one entry per weekly
/// arrangement (a course in one room on one weekday and period range), dated
/// to its next meeting and gone once its last meeting ends. Tapping one opens
/// the timetable on that course's quick look. Only the user's own timetable is
/// indexed; signing out removes every entry. Everything here is worked out
/// on the device from the dated timetable the widgets read.
enum NativeScheduleSpotlight {
    static let domain = "cn.cputime.schedule.course"
    static let identifierPrefix = "cputime.course."
    /// The same ceiling NapTable uses; a term has far fewer arrangements.
    static let maximumRecords = 600
    /// Said when a search entry or 打开课程 names a course the saved timetable no longer has.
    static let notFoundMessage = "这门课已结束或不在当前课表里，请在课表中查看。"
    /// Said when one arrives while signed out.
    static let loginMessage = "请先登录并刷新课表。"

    fileprivate static let logger = Logger(subsystem: "cn.cputime.app", category: "Spotlight")

    /// One weekly arrangement and every dated meeting of it, in time order.
    struct Arrangement: Equatable {
        struct Meeting: Equatable {
            let date: String
            /// The teaching week and weekday the timetable draws it in (a 调休
            /// make-up day keeps the day it stands in for).
            let week: Int
            let day: Int
            let startSlot: Int?
            let start: Date
            let end: Date
        }

        let id: String
        let name: String
        let location: String?
        let teacher: String?
        /// 周三 · 第 3–4 节, or the clock range when the periods are unknown.
        let schedule: String
        let weeks: [Int]
        let meetings: [Meeting]

        var classroom: String { location ?? "地点待定" }
        var itemIdentifier: String { identifierPrefix + id }

        func next(at now: Date = .now) -> Meeting? { meetings.first { $0.end > now } }

        /// 周三 · 第 3–4 节 · 第 1-16 周
        var summary: String {
            [schedule, weeks.isEmpty ? "" : NativeScheduleSpotlight.weekSummary(weeks)]
                .filter { !$0.isEmpty }.joined(separator: " · ")
        }
    }

    /// What goes into the index for one arrangement.
    struct Entry: Equatable {
        let id: String
        let name: String
        let classroom: String
        let teacher: String?
        let schedule: String
        let startDate: Date
        let endDate: Date
        let expirationDate: Date

        var itemIdentifier: String { identifierPrefix + id }
    }

    /// Where the timetable should open a course picked in search or Shortcuts.
    struct Target: Equatable {
        let name: String
        let location: String?
        let date: String
        let week: Int
        let day: Int
        let startSlot: Int?
        /// The term the search index was built from: `week` counts in it.
        var semester = ""
    }

    static func index(_ record: NativeWidgetLocalSchedule.Record?) {
        let entries = record.map { entries(arrangements(in: $0)) } ?? []
        Task { @MainActor in Writer.shared.replace(with: entries) }
    }

    /// Groups the dated meetings of `record` into weekly arrangements. The id
    /// hashes what makes the arrangement itself, so it stays the same from one
    /// refresh to the next and says nothing readable about the course.
    static func arrangements(in record: NativeWidgetLocalSchedule.Record) -> [Arrangement] {
        let weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
        struct Group {
            var name: String; var location: String?; var teacher: String?; var schedule: String
            var meetings: [Arrangement.Meeting] = []
        }
        var groups: [String: Group] = [:]
        for day in record.days {
            for course in day.courses {
                let name = course.name.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !name.isEmpty,
                      let startMinute = course.startTime.flatMap(ScheduleShortcutReader.minutes),
                      let endMinute = course.endTime.flatMap(ScheduleShortcutReader.minutes), endMinute > startMinute,
                      let start = ScheduleShortcutReader.moment(day.date, minute: startMinute),
                      let end = ScheduleShortcutReader.moment(day.date, minute: endMinute) else { continue }
                let location = course.location?.trimmedNonEmpty.map(ScheduleClassroom.only)
                let teacher = course.teacher?.trimmedNonEmpty
                let weekday = (1...7).contains(day.day) ? weekdays[day.day - 1] : ""
                let slots: String
                if let first = course.startSlot, let last = course.endSlot, first > 0, last >= first {
                    slots = first == last ? "第 \(first) 节" : "第 \(first)–\(last) 节"
                } else {
                    slots = "\(ScheduleShortcutReader.clock(startMinute))–\(ScheduleShortcutReader.clock(endMinute))"
                }
                let schedule = [weekday, slots].filter { !$0.isEmpty }.joined(separator: " · ")
                let fields = [name, teacher ?? "", location ?? "", weekday, slots]
                guard let key = try? JSONSerialization.data(withJSONObject: fields) else { continue }
                let id = SHA256.hash(data: key).map { String(format: "%02x", $0) }.joined()
                var group = groups[id] ?? Group(name: name, location: location, teacher: teacher, schedule: schedule)
                group.meetings.append(.init(date: day.date, week: day.week, day: day.day,
                                            startSlot: course.startSlot, start: start, end: end))
                groups[id] = group
            }
        }
        return groups.map { id, group in
            let meetings = group.meetings.sorted { $0.start < $1.start }
            return Arrangement(id: id, name: group.name, location: group.location, teacher: group.teacher,
                               schedule: group.schedule, weeks: Set(meetings.map(\.week)).sorted(), meetings: meetings)
        }
        .sorted { $0.id < $1.id }
    }

    /// The arrangements that still meet, dated to their next meeting and
    /// expiring after their last, soonest first, at most `maximumRecords`.
    static func entries(_ arrangements: [Arrangement], at now: Date = .now) -> [Entry] {
        let entries = arrangements.compactMap { arrangement -> Entry? in
            guard let next = arrangement.next(at: now), let last = arrangement.meetings.map(\.end).max() else { return nil }
            return Entry(id: arrangement.id, name: arrangement.name, classroom: arrangement.classroom,
                         teacher: arrangement.teacher, schedule: arrangement.summary, startDate: next.start, endDate: next.end, expirationDate: last)
        }
        return Array(entries.filter { $0.startDate < $0.endDate && $0.expirationDate > now }
            .sorted { ($0.startDate, $0.id) < ($1.startDate, $1.id) }
            .prefix(maximumRecords))
    }

    /// 第 1-8,10-16 周, as NapTable writes week lists.
    static func weekSummary(_ weeks: [Int]) -> String {
        let sorted = Set(weeks).sorted()
        guard var start = sorted.first else { return "" }
        var previous = start
        var ranges: [String] = []
        for value in sorted.dropFirst() {
            if value == previous + 1 { previous = value; continue }
            ranges.append(start == previous ? "\(start)" : "\(start)-\(previous)")
            start = value
            previous = value
        }
        ranges.append(start == previous ? "\(start)" : "\(start)-\(previous)")
        return "第 " + ranges.joined(separator: ",") + " 周"
    }

    static func attributes(for entry: Entry) -> CSSearchableItemAttributeSet {
        let attributes = CSSearchableItemAttributeSet(contentType: .content)
        attributes.title = entry.name
        attributes.displayName = entry.name
        attributes.contentDescription = [entry.classroom, entry.schedule].filter { !$0.isEmpty }.joined(separator: " · ")
        // The schedule text is a keyword too, so searching 周三 finds Wednesday's courses.
        attributes.keywords = [entry.name, entry.classroom, entry.schedule, "课程", "课表"].filter { !$0.isEmpty }
        attributes.startDate = entry.startDate
        attributes.endDate = entry.endDate
        attributes.relatedUniqueIdentifier = entry.itemIdentifier
        return attributes
    }

    /// The arrangement a search entry's identifier names, worked out again
    /// from the saved timetable. Entries written before arrangements existed
    /// (`course:name|room`) match every arrangement of that course and room.
    static func arrangements(forIdentifier identifier: String,
                             in record: NativeWidgetLocalSchedule.Record?) -> [Arrangement] {
        guard let record else { return [] }
        if identifier.hasPrefix(identifierPrefix) {
            // A Shortcuts course for one meeting adds `@date` to its arrangement's identifier.
            let id = String(identifier.dropFirst(identifierPrefix.count).prefix { $0 != "@" })
            return arrangements(in: record).filter { $0.id == id }
        }
        guard identifier.hasPrefix("course:") else { return [] }
        let fields = identifier.dropFirst("course:".count).split(separator: "|", maxSplits: 1, omittingEmptySubsequences: false)
        guard let name = fields.first.map(String.init) else { return [] }
        let location = fields.count > 1 ? String(fields[1]).trimmedNonEmpty : nil
        return arrangements(in: record).filter { $0.name == name && $0.location == location }
    }

    /// Where to open a search entry: its next meeting that has not ended,
    /// else, once the term is over for it, its first meeting. Nil when the
    /// saved timetable no longer has it (say `notFoundMessage`).
    static func target(forIdentifier identifier: String,
                       in record: NativeWidgetLocalSchedule.Record? = ScheduleShortcutReader.record(),
                       at now: Date = .now) -> Target? {
        let found = arrangements(forIdentifier: identifier, in: record)
        // A Shortcuts course for one meeting opens that meeting while the timetable still has it.
        if let date = identifier.split(separator: "@", maxSplits: 1).dropFirst().first.map(String.init),
           let arrangement = found.first, let meeting = arrangement.meetings.first(where: { $0.date == date }) {
            return Target(name: arrangement.name, location: arrangement.location, date: meeting.date,
                          week: meeting.week, day: meeting.day, startSlot: meeting.startSlot,
                          semester: record?.semester ?? "")
        }
        let upcoming = found.compactMap { arrangement in arrangement.next(at: now).map { (arrangement, $0) } }
            .min { $0.1.start < $1.1.start }
        let earliest = found.compactMap { arrangement in arrangement.meetings.first.map { (arrangement, $0) } }
            .min { $0.1.start < $1.1.start }
        guard let pick = upcoming ?? earliest else { return nil }
        let (arrangement, meeting) = pick
        return Target(name: arrangement.name, location: arrangement.location, date: meeting.date,
                      week: meeting.week, day: meeting.day, startSlot: meeting.startSlot,
                      semester: record?.semester ?? "")
    }

    /// The course name of a search entry's identifier.
    static func courseName(fromIdentifier identifier: String) -> String? {
        if identifier.hasPrefix(identifierPrefix) {
            return arrangements(forIdentifier: identifier, in: ScheduleShortcutReader.record()).first?.name
        }
        guard identifier.hasPrefix("course:") else { return nil }
        return identifier.dropFirst("course:".count).split(separator: "|", omittingEmptySubsequences: false).first.map(String.init)
    }

    /// Index writes one at a time: each clears the domain and writes the new
    /// set, and a write that a newer one has overtaken stops where it is, so
    /// a late index can never land after a sign-out's delete. An unchanged
    /// set is not written again.
    @MainActor
    private final class Writer {
        static let shared = Writer()
        private var generation = 0
        private var pending: Task<Void, Never>?
        private var written: [Entry]?

        func replace(with entries: [Entry]) {
            guard entries != written else { return }
            written = entries
            generation += 1
            let requested = generation
            let previous = pending
            pending = Task { @MainActor in
                await previous?.value
                guard requested == self.generation else { return }
                let index = CSSearchableIndex.default()
                do {
                    try await index.deleteSearchableItems(withDomainIdentifiers: [domain])
                    guard requested == self.generation, !entries.isEmpty else { return }
                    let items = entries.map { entry in
                        let item = CSSearchableItem(uniqueIdentifier: entry.itemIdentifier, domainIdentifier: domain,
                                                    attributeSet: attributes(for: entry))
                        item.expirationDate = entry.expirationDate
                        // Spotlight and Shortcuts then know the result is the same course as 打开课程's.
                        if #available(iOS 18.0, *) { item.associateAppEntity(ScheduleCourseEntity(entry)) }
                        return item
                    }
                    try await index.indexSearchableItems(items)
                } catch {
                    logger.error("Spotlight update failed: \(error.localizedDescription, privacy: .public)")
                    // Try again on the next write even if the set has not changed.
                    if requested == self.generation { self.written = nil }
                }
            }
        }
    }
}
