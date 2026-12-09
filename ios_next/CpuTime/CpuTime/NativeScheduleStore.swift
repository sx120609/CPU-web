import Combine
import Foundation
import WebKit

// MARK: - Web bridge contract

/// The request passed to the authenticated WKWebView schedule bridge.
public struct NativeScheduleRequest: Hashable, Sendable {
    public let semester: String?
    public let week: String?
    public let force: Bool
    /// Background revalidation must never trigger a credential recovery flow.
    /// The visible grid stays usable while the bridge checks for changes.
    public let background: Bool

    public init(
        semester: String? = nil,
        week: String? = nil,
        force: Bool = false,
        background: Bool = false
    ) {
        self.semester = semester?.trimmedNonEmpty
        self.week = week?.trimmedNonEmpty
        self.force = force
        self.background = background
    }
}

/// A loader is supplied by the shell after its WKWebView has established the
/// web session. It should return the snapshot from
/// `window.CPUTimeNativeScheduleFetch(semester, week, force)`.
public typealias NativeScheduleLoader = @MainActor (NativeScheduleRequest) async throws -> NativeScheduleSnapshot

public enum NativeScheduleStoreError: LocalizedError, Equatable {
    case loaderUnavailable
    case webViewUnavailable
    case bridgeUnavailable
    case invalidResponse
    case unauthorized(String)
    case server(String)

    public var errorDescription: String? {
        switch self {
        case .loaderUnavailable:
            return "课表服务尚未连接"
        case .webViewUnavailable:
            return "网页会话尚未准备好"
        case .bridgeUnavailable:
            return "暂时无法读取网页课表"
        case .invalidResponse:
            return "课表数据无法读取"
        case .unauthorized(let message):
            return message.trimmedNonEmpty ?? "教务授权已失效，请重新登录"
        case .server(let message):
            return message.trimmedNonEmpty ?? "课表服务暂时不可用"
        }
    }
}

// MARK: - Schedule models

public enum NativeScheduleSource: String, Codable, Sendable {
    case jwxt
    case graduate
    case cache
    /// Somebody else's timetable, opened from a share code. Never produced by
    /// the web bridge.
    case shared
    case unknown

    public init(from decoder: Decoder) throws {
        let value = try String(from: decoder).lowercased()
        switch value {
        case "shared":
            self = .shared
        case "modern", "legacy", "undergraduate", "jwxt":
            self = .jwxt
        case "graduate":
            self = .graduate
        case "cache":
            self = .cache
        default:
            self = .unknown
        }
    }
}

public struct NativeScheduleAuth: Codable, Equatable, Sendable {
    public var authenticated: Bool
    public var identity: String?
    /// A non-reversible account fingerprint supplied by the web bridge. It
    /// scopes the on-disk timetable so a cold start never crosses accounts.
    public var account: String?

    public init(authenticated: Bool = false, identity: String? = nil, account: String? = nil) {
        self.authenticated = authenticated
        self.identity = identity
        self.account = account?.trimmedNonEmpty
    }
}

public struct NativeScheduleSemester: Codable, Identifiable, Equatable, Sendable {
    public let value: String
    public let label: String
    public let current: Bool

    public var id: String { value }

    public init(value: String, label: String, current: Bool = false) {
        self.value = value
        self.label = label
        self.current = current
    }

    private enum CodingKeys: String, CodingKey { case value, label, current }
    private enum LegacyCodingKeys: String, CodingKey { case value, label, current, selected, name, text, id, code }

    public init(from decoder: Decoder) throws {
        if let values = try? decoder.container(keyedBy: LegacyCodingKeys.self) {
            let value = try values.decodeFlexibleString(forKey: .value)
                ?? values.decodeFlexibleString(forKey: .id)
                ?? values.decodeFlexibleString(forKey: .code)
                ?? ""
            let label = try values.decodeFlexibleString(forKey: .label)
                ?? values.decodeFlexibleString(forKey: .name)
                ?? values.decodeFlexibleString(forKey: .text)
                ?? value
            self.init(value: value, label: label, current: values.decodeFlexibleBool(forKey: .current)
                ?? values.decodeFlexibleBool(forKey: .selected) ?? false)
            return
        }
        let single = try decoder.singleValueContainer()
        let value = (try? single.decode(String.self)) ?? (try? String(single.decode(Int.self))) ?? ""
        self.init(value: value, label: value)
    }

    /// Calendar notes run through Apple's data detectors. A raw semester ID
    /// such as `2025-2026-2` is otherwise presented as a tappable phone number.
    public static func calendarDisplayName(
        for value: String,
        options: [NativeScheduleSemester] = []
    ) -> String {
        let semester = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let matchingLabels = options
            .filter { $0.value.trimmingCharacters(in: .whitespacesAndNewlines) == semester }
            .map { $0.label.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let source = matchingLabels.first(where: { $0 != semester })
            ?? matchingLabels.first
            ?? semester

        let normalized = source
            .replacingOccurrences(of: "–", with: "-")
            .replacingOccurrences(of: "—", with: "-")
            .replacingOccurrences(of: "－", with: "-")
        let compact = normalized.replacingOccurrences(of: " ", with: "")
        let parts = compact.split(separator: "-", omittingEmptySubsequences: false)
        if parts.count >= 3,
           parts[0].count == 4, parts[1].count == 4,
           parts[0].allSatisfy(\.isNumber), parts[1].allSatisfy(\.isNumber),
           let term = Int(parts[2]), (1...9).contains(term) {
            let termName: String
            switch term {
            case 1: termName = "第一学期"
            case 2: termName = "第二学期"
            case 3: termName = "第三学期"
            default: termName = "第 \(term) 学期"
            }
            let batch = parts.dropFirst(3).filter { !$0.isEmpty }.joined(separator: "-")
            let batchLabel = batch.isEmpty ? "" : "（教务批次 \(batch)）"
            return "\(parts[0]) 至 \(parts[1]) 学年 \(termName)\(batchLabel)"
        }

        guard let academicYear = try? NSRegularExpression(
            pattern: #"(?<!\d)(\d{4})\s*-\s*(\d{4})(?!\d)"#
        ) else { return source }
        let range = NSRange(source.startIndex..<source.endIndex, in: source)
        return academicYear.stringByReplacingMatches(
            in: source,
            range: range,
            withTemplate: "$1 至 $2"
        )
    }
}

public struct NativeScheduleWeek: Codable, Identifiable, Equatable, Sendable {
    public let value: String
    public let label: String
    public let current: Bool

    public var id: String { value }

    public init(value: String, label: String, current: Bool = false) {
        self.value = value
        self.label = label
        self.current = current
    }

    private enum CodingKeys: String, CodingKey { case value, label, current }
    private enum LegacyCodingKeys: String, CodingKey { case value, label, current, selected, name, text, id, code }

    public init(from decoder: Decoder) throws {
        if let values = try? decoder.container(keyedBy: LegacyCodingKeys.self) {
            let value = try values.decodeFlexibleString(forKey: .value)
                ?? values.decodeFlexibleString(forKey: .id)
                ?? values.decodeFlexibleString(forKey: .code)
                ?? ""
            let label = try values.decodeFlexibleString(forKey: .label)
                ?? values.decodeFlexibleString(forKey: .name)
                ?? values.decodeFlexibleString(forKey: .text)
                ?? value
            self.init(value: value, label: label, current: values.decodeFlexibleBool(forKey: .current)
                ?? values.decodeFlexibleBool(forKey: .selected) ?? false)
            return
        }
        let single = try decoder.singleValueContainer()
        let value = (try? single.decode(String.self)) ?? (try? String(single.decode(Int.self))) ?? ""
        self.init(value: value, label: value)
    }
}

public struct NativeScheduleCourse: Codable, Identifiable, Equatable, Sendable {
    /// Stable occurrence identity supplied by the trusted schedule bridge. It
    /// excludes mutable presentation fields such as room and teacher.
    public let nativeId: String?
    public let customStartTime: String?
    public let customEndTime: String?
    public let name: String
    public let teacher: String?
    public let weeks: String
    public let weekList: [Int]
    public let location: String?
    public let slotNote: String?
    public let startSlot: Int?
    public let endSlot: Int?
    public let sourceKey: String?
    public let customId: String?
    public let custom: Bool
    public let orphaned: Bool
    /// Set on a course shown in place of a single meeting that was moved
    /// (调整这一次): the edit key of the course it came from and the date it was
    /// meant for. See `NativeScheduleOccurrenceChange`.
    public let occurrenceKey: String?
    public let occurrenceFrom: String?
    /// The week text the course came with when one of its meetings was cancelled
    /// or moved and `weeks` was rewritten; its edit key is built from this.
    public let sourceWeeks: String?
    /// The schedule-edit keys of the rows this course was drawn from, before
    /// the site merged split rows; empty from an older site. Single-meeting
    /// changes name the course by one of these.
    public let editKeys: [String]
    /// The note the course arrived with. A merged block replaces `slotNote`
    /// with its period label and keeps the original here. Not part of the
    /// stored or transmitted course.
    public let sourceNote: String?

    /// The note a person wrote, without the period labels the academic system
    /// and a save with an empty note generate (「06-07节」, 「第 6-7 节」). The
    /// same rule as `noteFromCourse` on the Web.
    public nonisolated var editableNote: String? {
        guard let note = (sourceNote ?? slotNote)?.trimmedNonEmpty else { return nil }
        let generated = note.range(
            of: #"^(?:第\s*\d+\s*(?:-\s*\d+)?\s*节|\d{1,2}(?:-\d{1,2})?节)$"#,
            options: .regularExpression
        ) != nil
        return generated ? nil : note
    }

    public var id: String {
        if let customId = customId?.trimmedNonEmpty { return "custom:\(customId)" }
        if let sourceKey = sourceKey?.trimmedNonEmpty { return sourceKey }
        return [name, teacher, location, weeks, startSlot.map(String.init), endSlot.map(String.init)]
            .compactMap { $0?.trimmedNonEmpty }
            .joined(separator: "|")
    }

    public init(
        nativeId: String? = nil,
        customStartTime: String? = nil,
        customEndTime: String? = nil,
        name: String,
        teacher: String? = nil,
        weeks: String = "",
        weekList: [Int] = [],
        location: String? = nil,
        slotNote: String? = nil,
        startSlot: Int? = nil,
        endSlot: Int? = nil,
        sourceKey: String? = nil,
        customId: String? = nil,
        custom: Bool = false,
        orphaned: Bool = false,
        sourceNote: String? = nil,
        occurrenceKey: String? = nil,
        occurrenceFrom: String? = nil,
        sourceWeeks: String? = nil,
        editKeys: [String] = []
    ) {
        self.editKeys = editKeys
        self.occurrenceKey = occurrenceKey?.trimmedNonEmpty
        self.occurrenceFrom = occurrenceFrom?.trimmedNonEmpty
        self.sourceWeeks = sourceWeeks
        self.customStartTime = customStartTime
        self.customEndTime = customEndTime
        self.nativeId = nativeId?.trimmedNonEmpty
        self.name = name
        self.teacher = teacher?.trimmedNonEmpty
        self.weeks = weeks
        self.weekList = weekList
        self.location = location?.trimmedNonEmpty
        self.slotNote = slotNote?.trimmedNonEmpty
        self.startSlot = startSlot
        self.endSlot = endSlot
        self.sourceKey = sourceKey?.trimmedNonEmpty
        self.customId = customId?.trimmedNonEmpty
        self.custom = custom
        self.orphaned = orphaned
        self.sourceNote = sourceNote?.trimmedNonEmpty
    }

    private enum CodingKeys: String, CodingKey {
        case customStartTime, customEndTime
        case nativeId, name, teacher, weeks, weekList, location, slotNote, startSlot, endSlot
        case sourceKey, customId, custom, orphaned
        case occurrenceKey, occurrenceFrom, sourceWeeks, editKeys
    }

    public init(from decoder: Decoder) throws {
        guard let values = try? decoder.container(keyedBy: CodingKeys.self) else {
            let single = try decoder.singleValueContainer()
            self.init(name: (try? single.decode(String.self)) ?? "课程")
            return
        }
        self.init(
            nativeId: try values.decodeFlexibleString(forKey: .nativeId),
            customStartTime: try values.decodeFlexibleString(forKey: .customStartTime),
            customEndTime: try values.decodeFlexibleString(forKey: .customEndTime),
            name: try values.decodeFlexibleString(forKey: .name) ?? "课程",
            teacher: try values.decodeFlexibleString(forKey: .teacher),
            weeks: try values.decodeFlexibleString(forKey: .weeks) ?? "",
            weekList: try values.decodeFlexibleIntArray(forKey: .weekList),
            location: try values.decodeFlexibleString(forKey: .location),
            slotNote: try values.decodeFlexibleString(forKey: .slotNote),
            startSlot: try values.decodeFlexibleInt(forKey: .startSlot),
            endSlot: try values.decodeFlexibleInt(forKey: .endSlot),
            sourceKey: try values.decodeFlexibleString(forKey: .sourceKey),
            customId: try values.decodeFlexibleString(forKey: .customId),
            custom: values.decodeFlexibleBool(forKey: .custom) ?? false,
            orphaned: values.decodeFlexibleBool(forKey: .orphaned) ?? false,
            occurrenceKey: try values.decodeFlexibleString(forKey: .occurrenceKey),
            occurrenceFrom: try values.decodeFlexibleString(forKey: .occurrenceFrom),
            sourceWeeks: try values.decodeFlexibleString(forKey: .sourceWeeks),
            editKeys: ((try? values.decodeIfPresent([String].self, forKey: .editKeys)) ?? nil)?
                .compactMap { $0.trimmedNonEmpty } ?? []
        )
    }
}

public struct NativeSchedulePeriod: Codable, Equatable, Sendable {
    public let number: Int
    public let startTime: String
    public let endTime: String

    /// Compatibility table for a deployed web bridge that predates the
    /// `periods` field. Keep this aligned with the web schedule slots.
    public nonisolated static let bundledTimetable = [
        NativeSchedulePeriod(number: 1, startTime: "08:00", endTime: "08:45"),
        NativeSchedulePeriod(number: 2, startTime: "08:55", endTime: "09:40"),
        NativeSchedulePeriod(number: 3, startTime: "09:55", endTime: "10:40"),
        NativeSchedulePeriod(number: 4, startTime: "10:50", endTime: "11:35"),
        NativeSchedulePeriod(number: 5, startTime: "13:30", endTime: "14:15"),
        NativeSchedulePeriod(number: 6, startTime: "14:25", endTime: "15:10"),
        NativeSchedulePeriod(number: 7, startTime: "15:25", endTime: "16:10"),
        NativeSchedulePeriod(number: 8, startTime: "16:20", endTime: "17:05"),
        NativeSchedulePeriod(number: 9, startTime: "18:30", endTime: "19:15"),
        NativeSchedulePeriod(number: 10, startTime: "19:25", endTime: "20:10"),
        NativeSchedulePeriod(number: 11, startTime: "20:20", endTime: "21:05"),
        NativeSchedulePeriod(number: 12, startTime: "21:15", endTime: "22:00")
    ]

    /// Clamp imported course ranges to the available timetable before
    /// native or Watch code looks up times.
    nonisolated static func normalizedRange(
        bigSlot: Int,
        startSlot: Int?,
        endSlot: Int?,
        periods: [NativeSchedulePeriod]
    ) -> (start: Int, end: Int) {
        let available = periods.map(\.number)
        let minimum = available.min() ?? 1
        let maximum = available.max() ?? minimum
        let fallbackStart = min(max(bigSlot * 2 - 1, minimum), maximum)
        let fallbackEnd = min(max(bigSlot * 2, fallbackStart), maximum)
        let start = min(max(startSlot ?? fallbackStart, minimum), maximum)
        let end = min(max(endSlot ?? fallbackEnd, start), maximum)
        return (start, end)
    }

    public init(number: Int, startTime: String, endTime: String) {
        self.number = number
        self.startTime = startTime
        self.endTime = endTime
    }

    private enum CodingKeys: String, CodingKey { case number, id, startTime, endTime, start, end }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            number: try values.decodeFlexibleInt(forKey: .number)
                ?? values.decodeFlexibleInt(forKey: .id) ?? 0,
            startTime: try values.decodeFlexibleString(forKey: .startTime)
                ?? values.decodeFlexibleString(forKey: .start) ?? "",
            endTime: try values.decodeFlexibleString(forKey: .endTime)
                ?? values.decodeFlexibleString(forKey: .end) ?? ""
        )
    }

    public func encode(to encoder: Encoder) throws {
        var values = encoder.container(keyedBy: CodingKeys.self)
        try values.encode(number, forKey: .number)
        try values.encode(startTime, forKey: .startTime)
        try values.encode(endTime, forKey: .endTime)
    }
}

public struct NativeScheduleAdjustment: Codable, Equatable, Sendable {
    public let date: String
    public let kind: String
    public let source: String?
    public let note: String?

    public init(date: String, kind: String, source: String? = nil, note: String? = nil) {
        self.date = date
        self.kind = kind
        self.source = source
        self.note = note
    }
}

/// The same edit payload used by the Web timetable. Keeping this contract in
/// the native target lets the iOS editor persist through the authenticated Web
/// session instead of maintaining a second, incompatible edit store.
public struct NativeScheduleCustomItem: Codable, Equatable, Sendable {
    public var id: String
    public var sourceKey: String?
    public var day: Int
    public var bigSlot: Int
    public var course: NativeScheduleCourse

    public init(id: String, sourceKey: String? = nil, day: Int, bigSlot: Int, course: NativeScheduleCourse) {
        self.id = id
        self.sourceKey = sourceKey
        self.day = day
        self.bigSlot = bigSlot
        self.course = course
    }
}

/// One meeting of a course changed on its own: 这次停课, or 调整这一次 to
/// another date, other periods or another room. The server keeps them with the
/// schedule edits (`server/src/shared/scheduleOccurrences.ts`) and the site
/// writes them into the timetable before it reaches the app.
public struct NativeScheduleOccurrenceChange: Codable, Equatable, Hashable, Sendable {
    /// The course's edit key (`jwxt|…`, or `custom:<id>`).
    public var key: String
    /// "yyyy-MM-dd", the meeting as it was meant to be held.
    public var date: String
    public var cancelled: Bool?
    public var toDate: String?
    public var startSlot: Int?
    public var endSlot: Int?
    public var location: String?
    public var note: String?

    public init(key: String, date: String, cancelled: Bool? = nil, toDate: String? = nil,
                startSlot: Int? = nil, endSlot: Int? = nil, location: String? = nil, note: String? = nil) {
        self.key = key
        self.date = date
        self.cancelled = cancelled == true ? true : nil
        self.toDate = toDate
        self.startSlot = startSlot
        self.endSlot = endSlot
        self.location = location?.trimmedNonEmpty
        self.note = note?.trimmedNonEmpty
    }

    public var isCancelled: Bool { cancelled == true }
}

public struct NativeScheduleEditState: Codable, Equatable, Sendable {
    public var hidden: [String]
    public var custom: [NativeScheduleCustomItem]
    /// Single meetings cancelled or moved. Nil when the site does not keep them
    /// yet; a save then leaves them out and the server keeps what it has.
    public var occurrences: [NativeScheduleOccurrenceChange]?
    /// Display priority by `NativeSchedulePriority.key`. Always sent on save, so
    /// the server takes this client's map as it stands; a client that omits
    /// the field leaves the saved one alone.
    public var priority: [String: Int]

    public init(hidden: [String] = [], custom: [NativeScheduleCustomItem] = [], priority: [String: Int] = [:],
                occurrences: [NativeScheduleOccurrenceChange]? = nil) {
        self.hidden = hidden
        self.custom = custom
        self.priority = priority
        self.occurrences = occurrences
    }

    private enum CodingKeys: String, CodingKey { case hidden, custom, priority, occurrences }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            hidden: try values.decodeIfPresent([String].self, forKey: .hidden) ?? [],
            custom: try values.decodeIfPresent([NativeScheduleCustomItem].self, forKey: .custom) ?? [],
            priority: ((try? values.decodeIfPresent([String: Int].self, forKey: .priority)) ?? nil) ?? [:],
            occurrences: (try? values.decodeIfPresent([NativeScheduleOccurrenceChange].self, forKey: .occurrences)) ?? nil
        )
    }
}

public struct NativeScheduleCell: Codable, Identifiable, Equatable, Sendable {
    public let day: Int
    public let bigSlot: Int
    public let courses: [NativeScheduleCourse]

    public var id: String { "\(day)-\(bigSlot)" }

    public init(day: Int, bigSlot: Int, courses: [NativeScheduleCourse] = []) {
        self.day = day
        self.bigSlot = bigSlot
        self.courses = courses
    }

    private enum CodingKeys: String, CodingKey { case day, bigSlot, courses }
    private enum LegacyCodingKeys: String, CodingKey { case day, weekday, weekDay, dayOfWeek, bigSlot, slot, section, lesson, period, courses, course, items }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: LegacyCodingKeys.self)
        let day = try values.decodeFlexibleInt(forKey: .day)
            ?? values.decodeFlexibleInt(forKey: .weekday)
            ?? values.decodeFlexibleInt(forKey: .weekDay)
            ?? values.decodeFlexibleInt(forKey: .dayOfWeek) ?? 0
        let bigSlot = try values.decodeFlexibleInt(forKey: .bigSlot)
            ?? values.decodeFlexibleInt(forKey: .slot)
            ?? values.decodeFlexibleInt(forKey: .section)
            ?? values.decodeFlexibleInt(forKey: .lesson)
            ?? values.decodeFlexibleInt(forKey: .period) ?? 0
        let courses: [NativeScheduleCourse]
        if let decoded = try? values.decode([NativeScheduleCourse].self, forKey: .courses) {
            courses = decoded
        } else if let decoded = try? values.decode([NativeScheduleCourse].self, forKey: .items) {
            courses = decoded
        } else if let decoded = try? values.decode(NativeScheduleCourse.self, forKey: .course) {
            courses = [decoded]
        } else {
            courses = []
        }
        self.init(day: day, bigSlot: bigSlot, courses: courses)
    }
}

public struct NativeCalendarWeek: Codable, Identifiable, Equatable, Sendable {
    public let week: Int
    public let days: [String]
    public let monday: String
    public let sunday: String

    public var id: Int { week }

    public init(week: Int, days: [String] = [], monday: String = "", sunday: String = "") {
        self.week = week
        self.days = days
        self.monday = monday
        self.sunday = sunday
    }

    private enum CodingKeys: String, CodingKey { case week, days, monday, sunday }
    private enum LegacyCodingKeys: String, CodingKey { case week, days, monday, sunday, start, end }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: LegacyCodingKeys.self)
        let week = try values.decodeFlexibleInt(forKey: .week) ?? 0
        let days = (try? values.decode([String].self, forKey: .days)) ?? []
        let monday = try values.decodeFlexibleString(forKey: .monday)
            ?? values.decodeFlexibleString(forKey: .start) ?? days.first ?? ""
        let sunday = try values.decodeFlexibleString(forKey: .sunday)
            ?? values.decodeFlexibleString(forKey: .end) ?? days.last ?? ""
        self.init(week: week, days: days, monday: monday, sunday: sunday)
    }
}

public struct NativeScheduleCalendar: Codable, Equatable, Sendable {
    public let source: NativeScheduleSource?
    public let semesters: [NativeScheduleSemester]
    public let currentSemester: String
    public let currentWeek: Int
    public let semesterStart: String
    public let semesterEnd: String
    public let weeks: [NativeCalendarWeek]
    public let periods: [NativeSchedulePeriod]
    public let adjustments: [NativeScheduleAdjustment]
    /// The school the timetable belongs to, by name; empty from an older site
    /// or a share published before schools were named. Couple and shared
    /// timetables compare it with the user's own.
    public let school: String

    public init(
        source: NativeScheduleSource? = nil,
        semesters: [NativeScheduleSemester] = [],
        currentSemester: String = "",
        currentWeek: Int = 0,
        semesterStart: String = "",
        semesterEnd: String = "",
        weeks: [NativeCalendarWeek] = [],
        periods: [NativeSchedulePeriod] = [],
        adjustments: [NativeScheduleAdjustment] = [],
        school: String = ""
    ) {
        self.school = school.trimmingCharacters(in: .whitespacesAndNewlines)
        self.source = source
        self.semesters = semesters
        self.currentSemester = currentSemester
        self.currentWeek = currentWeek
        self.semesterStart = semesterStart
        self.semesterEnd = semesterEnd
        self.weeks = weeks
        self.periods = periods
        self.adjustments = adjustments
    }

    private enum CodingKeys: String, CodingKey {
        case source, semesters, currentSemester, currentWeek, semesterStart, semesterEnd, weeks, periods, adjustments, school
    }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        let decodedWeeks = try values.decodeIfPresent([NativeCalendarWeek].self, forKey: .weeks) ?? []
        let decodedCurrentWeek = try values.decodeFlexibleInt(forKey: .currentWeek) ?? 0
        // Older schedule payloads did not mark a current week. Keep the
        // calendar usable by selecting its first advertised week instead of
        // leaving SwiftUI with week zero and an empty grid.
        let advertisedWeeks = Set(decodedWeeks.map(\.week).filter { $0 > 0 })
        let currentWeek = decodedCurrentWeek > 0
            && (advertisedWeeks.isEmpty || advertisedWeeks.contains(decodedCurrentWeek))
            ? decodedCurrentWeek
            : decodedWeeks.first(where: { $0.week > 0 })?.week ?? 0
        self.init(
            source: try values.decodeIfPresent(NativeScheduleSource.self, forKey: .source),
            semesters: try values.decodeIfPresent([NativeScheduleSemester].self, forKey: .semesters) ?? [],
            currentSemester: try values.decodeIfPresent(String.self, forKey: .currentSemester) ?? "",
            currentWeek: currentWeek,
            semesterStart: try values.decodeIfPresent(String.self, forKey: .semesterStart) ?? "",
            semesterEnd: try values.decodeIfPresent(String.self, forKey: .semesterEnd) ?? "",
            weeks: decodedWeeks,
            periods: try values.decodeIfPresent([NativeSchedulePeriod].self, forKey: .periods) ?? [],
            adjustments: try values.decodeIfPresent([NativeScheduleAdjustment].self, forKey: .adjustments) ?? [],
            school: (try? values.decodeIfPresent(String.self, forKey: .school)) ?? ""
        )
    }
}

/// A course the school lists without a weekday or periods (a practice course,
/// an online course). It has no place in the grid and is listed on its own.
public struct NativeScheduleUnscheduledCourse: Codable, Equatable, Sendable, Identifiable {
    public let name: String
    /// The weeks as the school writes them, e.g. "1-16周".
    public let weeks: String?
    public let note: String?
    public let credits: Double?

    public var id: String { [name, weeks ?? "", note ?? ""].joined(separator: "|") }

    public init(name: String, weeks: String? = nil, note: String? = nil, credits: Double? = nil) {
        self.name = name
        self.weeks = weeks
        self.note = note
        self.credits = credits
    }
}

public struct NativeScheduleResult: Codable, Equatable, Sendable {
    public let source: NativeScheduleSource?
    public let semesters: [NativeScheduleSemester]
    public let weeks: [NativeScheduleWeek]
    public let currentSemester: String
    public let currentWeek: String
    public let cells: [NativeScheduleCell]
    /// Courses without a fixed time. Empty when the school does not report them.
    public let unscheduled: [NativeScheduleUnscheduledCourse]

    public init(
        source: NativeScheduleSource? = nil,
        semesters: [NativeScheduleSemester] = [],
        weeks: [NativeScheduleWeek] = [],
        currentSemester: String = "",
        currentWeek: String = "",
        cells: [NativeScheduleCell] = [],
        unscheduled: [NativeScheduleUnscheduledCourse] = []
    ) {
        self.source = source
        self.semesters = semesters
        self.weeks = weeks
        self.currentSemester = currentSemester
        self.currentWeek = currentWeek
        self.cells = cells
        self.unscheduled = unscheduled
    }

    private enum CodingKeys: String, CodingKey {
        case source, semesters, weeks, currentSemester, currentWeek, cells, unscheduled
    }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        let decodedWeeks = (try? values.decodeIfPresent([NativeScheduleWeek].self, forKey: .weeks)) ?? []
        let weeks = decodedWeeks.contains(where: { $0.current })
            ? decodedWeeks
            : decodedWeeks.enumerated().map { index, week in
                NativeScheduleWeek(value: week.value, label: week.label, current: index == 0)
            }
        let decodedCurrentWeek = try values.decodeFlexibleString(forKey: .currentWeek) ?? ""
        let advertisedWeeks = Set(weeks.compactMap { Int($0.value) }.filter { $0 > 0 })
        let usableCurrentWeek = decodedCurrentWeek.trimmedNonEmpty.flatMap { value in
            guard let number = Int(value) else { return value }
            guard number > 0, advertisedWeeks.isEmpty || advertisedWeeks.contains(number) else { return nil }
            return value
        }
        let currentWeek = usableCurrentWeek
            ?? weeks.first(where: { $0.current })?.value
            ?? weeks.first?.value
        self.init(
            source: try values.decodeIfPresent(NativeScheduleSource.self, forKey: .source),
            semesters: (try? values.decodeIfPresent([NativeScheduleSemester].self, forKey: .semesters)) ?? [],
            weeks: weeks,
            currentSemester: try values.decodeFlexibleString(forKey: .currentSemester) ?? "",
            currentWeek: currentWeek ?? "",
            cells: (try? values.decodeIfPresent([NativeScheduleCell].self, forKey: .cells)) ?? [],
            // A malformed list never costs the timetable itself.
            unscheduled: ((try? values.decodeIfPresent([NativeScheduleUnscheduledCourse].self, forKey: .unscheduled)) ?? [])
                .filter { !$0.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        )
    }
}

/// The JSON object published by the web layer. `data.cells` already includes
/// the user's hidden and custom-course edits, so native rendering does not
/// apply a second edit pass.
public struct NativeScheduleSnapshot: Codable, Equatable, Sendable {
    public let version: Int
    public let completeSemester: Bool
    /// True when a newer selection superseded this request before it could
    /// produce a usable schedule. This is a normal race outcome, not an error.
    public let cancelled: Bool
    public let source: NativeScheduleSource
    public let fetchedAt: Date?
    public let periods: [NativeSchedulePeriod]
    public let data: NativeScheduleResult?
    public let calendar: NativeScheduleCalendar?
    public let auth: NativeScheduleAuth
    public let error: String?
    /// The single meetings cancelled or moved this term, already written into
    /// `data`. Nil from a site that does not support them.
    public let occurrenceChanges: [NativeScheduleOccurrenceChange]?

    public init(
        version: Int = 1,
        completeSemester: Bool = false,
        cancelled: Bool = false,
        source: NativeScheduleSource = .unknown,
        fetchedAt: Date? = nil,
        periods: [NativeSchedulePeriod] = [],
        data: NativeScheduleResult? = nil,
        calendar: NativeScheduleCalendar? = nil,
        auth: NativeScheduleAuth = NativeScheduleAuth(),
        error: String? = nil,
        occurrenceChanges: [NativeScheduleOccurrenceChange]? = nil
    ) {
        self.occurrenceChanges = occurrenceChanges
        self.version = version
        self.completeSemester = completeSemester
        self.cancelled = cancelled
        self.source = source
        self.fetchedAt = fetchedAt
        self.periods = periods.isEmpty ? NativeSchedulePeriod.bundledTimetable : periods
        self.data = data
        self.calendar = calendar
        self.auth = auth
        self.error = error?.trimmedNonEmpty
    }

    private enum CodingKeys: String, CodingKey {
        case version, completeSemester, cancelled, source, fetchedAt, periods, data, calendar, auth, error
        case occurrenceChanges
    }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            version: try values.decodeIfPresent(Int.self, forKey: .version) ?? 1,
            completeSemester: try values.decodeIfPresent(Bool.self, forKey: .completeSemester) ?? false,
            cancelled: try values.decodeIfPresent(Bool.self, forKey: .cancelled) ?? false,
            source: try values.decodeIfPresent(NativeScheduleSource.self, forKey: .source) ?? .unknown,
            fetchedAt: try values.decodeFlexibleDate(forKey: .fetchedAt),
            periods: try values.decodeIfPresent([NativeSchedulePeriod].self, forKey: .periods) ?? [],
            data: try values.decodeIfPresent(NativeScheduleResult.self, forKey: .data),
            calendar: try values.decodeIfPresent(NativeScheduleCalendar.self, forKey: .calendar),
            auth: try values.decodeIfPresent(NativeScheduleAuth.self, forKey: .auth) ?? NativeScheduleAuth(),
            error: try values.decodeIfPresent(String.self, forKey: .error),
            occurrenceChanges: (try? values.decodeIfPresent([NativeScheduleOccurrenceChange].self, forKey: .occurrenceChanges)) ?? nil
        )
    }
}

/// A platform-neutral timetable block used by the native schedule renderer.
/// Keeping the merge step in the shared target lets the iOS view and its
/// regression checks use exactly the same course identity rules.
public struct NativeScheduleCourseBlockRecord: Equatable, Sendable {
    public let id: String
    public let course: NativeScheduleCourse
    public let bigSlot: Int
    public let startSlot: Int
    public let endSlot: Int

    public init(
        id: String,
        course: NativeScheduleCourse,
        bigSlot: Int,
        startSlot: Int,
        endSlot: Int
    ) {
        self.id = id
        self.course = course
        self.bigSlot = bigSlot
        self.startSlot = startSlot
        self.endSlot = endSlot
    }
}

public enum NativeScheduleCourseBlockMerger {
    /// Merge repeated records for the same occurrence while retaining distinct
    /// teachers, rooms and adjacent classes as separate courses. Week text is
    /// occurrence metadata, so a different week range alone must not create a
    /// second card.
    public static func merge(_ blocks: [NativeScheduleCourseBlockRecord]) -> [NativeScheduleCourseBlockRecord] {
        var merged: [NativeScheduleCourseBlockRecord] = []
        for block in blocks.sorted(by: { ($0.startSlot, $0.endSlot, $0.id) < ($1.startSlot, $1.endSlot, $1.id) }) {
            guard let index = merged.firstIndex(where: { canMerge($0, block) }) else {
                merged.append(NativeScheduleCourseBlockRecord(
                    id: block.id,
                    course: courseWithRange(
                        block.course,
                        merging: nil,
                        startSlot: block.startSlot,
                        endSlot: block.endSlot
                    ),
                    bigSlot: max(1, Int(ceil(Double(block.startSlot) / 2))),
                    startSlot: block.startSlot,
                    endSlot: block.endSlot
                ))
                continue
            }
            let previous = merged[index]
            let start = min(previous.startSlot, block.startSlot)
            let end = max(previous.endSlot, block.endSlot)
            merged[index] = NativeScheduleCourseBlockRecord(
                id: previous.id,
                course: courseWithRange(
                    previous.course,
                    merging: block.course,
                    startSlot: start,
                    endSlot: end
                ),
                bigSlot: max(1, Int(ceil(Double(start) / 2))),
                startSlot: start,
                endSlot: end
            )
        }
        return merged.sorted { ($0.startSlot, $0.endSlot, $0.id) < ($1.startSlot, $1.endSlot, $1.id) }
    }

    private static func canMerge(
        _ left: NativeScheduleCourseBlockRecord,
        _ right: NativeScheduleCourseBlockRecord
    ) -> Bool {
        let a = left.course
        let b = right.course
        if let aCustom = a.customId?.trimmedNonEmpty, let bCustom = b.customId?.trimmedNonEmpty {
            return aCustom == bCustom && rangesOverlap(left, right)
        }
        if a.customId != nil || b.customId != nil { return false }
        // A bridge id can identify a physical row, not a unique course. Check
        // visible occurrence/subset rules below before rejecting different ids.
        // Explicit clock overrides still identify distinct scheduled events.
        guard a.customStartTime == b.customStartTime,
              a.customEndTime == b.customEndTime else { return false }
        let sameName = identityPart(a.name) == identityPart(b.name)
        let compatibleTeacher = compatibleTeacher(a.teacher, b.teacher)
        let compatibleLocation = locationCompatible(a.location, b.location)
        let sameSource = a.sourceKey?.trimmedNonEmpty != nil
            && a.sourceKey == b.sourceKey
        guard sameName, compatibleTeacher, compatibleLocation else { return false }
        guard rangesOverlap(left, right) || sameSource && rangesAdjacent(left, right) else { return false }
        if left.startSlot == right.startSlot, left.endSlot == right.endSlot,
           sameVisibleOccurrence(a, b) {
            return true
        }
        // `sourceKey`/`nativeId` are the only stable identity supplied by the
        // bridge for parallel sections that share all visible fields. Treat
        // generated official ids as fallbacks because repeated physical rows
        // intentionally reuse them and still need to collapse.
        let leftIdentity = explicitIdentity(a)
        let rightIdentity = explicitIdentity(b)
        if let leftIdentity, let rightIdentity, leftIdentity != rightIdentity {
            // JWXT may assign a new id to a repeated physical row. A subset
            // week range identifies that duplicate; equal or disjoint ranges
            // remain independent teaching groups.
            guard weekListsCanIndicateRepeatedRow(a, b) else { return false }
        }
        return true
    }

    private static func sameVisibleOccurrence(
        _ left: NativeScheduleCourse,
        _ right: NativeScheduleCourse
    ) -> Bool {
        let a = left.weekList.filter { $0 > 0 }
        let b = right.weekList.filter { $0 > 0 }
        let sameWeeks = !a.isEmpty && !b.isEmpty
            ? a == b
            : keyPart(left.weeks) == keyPart(right.weeks)
        return identityPart(left.name) == identityPart(right.name)
            && compatibleTeacher(left.teacher, right.teacher)
            && locationCompatible(left.location, right.location)
            && sameWeeks
    }

    private static func weekListsCanIndicateRepeatedRow(
        _ left: NativeScheduleCourse,
        _ right: NativeScheduleCourse
    ) -> Bool {
        let a = Set(left.weekList.filter { $0 > 0 })
        let b = Set(right.weekList.filter { $0 > 0 })
        if a.isEmpty || b.isEmpty { return true }
        if a.count == b.count { return false }
        return a.isSubset(of: b) || b.isSubset(of: a)
    }

    private static func explicitIdentity(_ course: NativeScheduleCourse) -> String? {
        guard let native = course.nativeId?.trimmedNonEmpty,
              native.hasPrefix("source:") || native.hasPrefix("custom:") else { return nil }
        return native
    }

    private static func rangesOverlap(
        _ left: NativeScheduleCourseBlockRecord,
        _ right: NativeScheduleCourseBlockRecord
    ) -> Bool {
        left.startSlot <= right.endSlot && right.startSlot <= left.endSlot
    }

    private static func rangesAdjacent(
        _ left: NativeScheduleCourseBlockRecord,
        _ right: NativeScheduleCourseBlockRecord
    ) -> Bool {
        left.endSlot + 1 == right.startSlot || right.endSlot + 1 == left.startSlot
    }

    private static func compatibleTeacher(_ left: String?, _ right: String?) -> Bool {
        let a = teacherTokens(left)
        let b = teacherTokens(right)
        return a.isEmpty || b.isEmpty || a.contains(where: { b.contains($0) })
    }

    private static func teacherTokens(_ value: String?) -> [String] {
        keyPart(value)
            .lowercased()
            .split { "、,，;；/&+和".contains($0) }
            .map { teacherIdentity(String($0)) }
            .filter { !$0.isEmpty }
    }

    private static func locationCompatible(_ left: String?, _ right: String?) -> Bool {
        let a = locationIdentity(left)
        let b = locationIdentity(right)
        return a.isEmpty || b.isEmpty || a == b
    }

    private static func identityPart(_ value: String?) -> String {
        keyPart(value)
            .lowercased()
            .unicodeScalars
            .filter { scalar in
                !CharacterSet.whitespacesAndNewlines.contains(scalar)
                    && !CharacterSet.punctuationCharacters.contains(scalar)
                    && !CharacterSet.symbols.contains(scalar)
            }
            .map(String.init)
            .joined()
    }

    private static func teacherIdentity(_ value: String?) -> String {
        identityPart(value).replacingOccurrences(
            of: #"(?:其他正高级|其他副高级|正高级|副高级|主任医师|副主任医师|高级实验师|副研究员|实验师|研究员|副教授|教授|讲师|助教|未评级)$"#,
            with: "",
            options: .regularExpression
        ).replacingOccurrences(of: "老师$", with: "", options: .regularExpression)
    }

    private static func locationIdentity(_ value: String?) -> String {
        let compact = identityPart(value)
        guard !compact.isEmpty else { return "" }
        if let range = compact.range(of: #"[a-z]?\d{2,4}[a-z]?$"#, options: .regularExpression) {
            let token = String(compact[range])
            let prefix = String(compact[..<range.lowerBound])
            let boundary = prefix.unicodeScalars.last.map { scalar in
                !((48...57).contains(scalar.value) || (97...122).contains(scalar.value))
            } ?? true
            if boundary {
                return token
            }
        }
        return compact
    }

    private static func courseWithRange(
        _ course: NativeScheduleCourse,
        merging next: NativeScheduleCourse?,
        startSlot: Int,
        endSlot: Int
    ) -> NativeScheduleCourse {
        let weekList = Set((course.weekList + (next?.weekList ?? [])).filter { $0 > 0 }).sorted()
        let weeks: String
        if let next, keyPart(course.weeks) != keyPart(next.weeks), !weekList.isEmpty {
            weeks = formatWeeks(weekList)
        } else {
            weeks = course.weeks.trimmedNonEmpty ?? next?.weeks.trimmedNonEmpty ?? ""
        }
        let slotNote = startSlot == endSlot
            ? "\(String(format: "%02d", startSlot))节"
            : "\(String(format: "%02d", startSlot))-\(String(format: "%02d", endSlot))节"
        // A note someone wrote wins over the period label of the other half.
        let ownNote = course.sourceNote ?? course.slotNote
        let otherNote = next?.sourceNote ?? next?.slotNote
        let sourceNote: String?
        if course.editableNote != nil {
            sourceNote = ownNote
        } else if next?.editableNote != nil {
            sourceNote = otherNote
        } else {
            sourceNote = ownNote ?? otherNote
        }
        return NativeScheduleCourse(
            nativeId: course.nativeId ?? next?.nativeId,
            customStartTime: course.customStartTime,
            customEndTime: course.customEndTime,
            name: course.name,
            teacher: course.teacher ?? next?.teacher,
            weeks: weeks,
            weekList: weekList,
            location: course.location ?? next?.location,
            slotNote: slotNote,
            startSlot: startSlot,
            endSlot: endSlot,
            sourceKey: course.sourceKey,
            customId: course.customId,
            custom: course.custom,
            orphaned: course.orphaned,
            sourceNote: sourceNote,
            occurrenceKey: course.occurrenceKey ?? next?.occurrenceKey,
            occurrenceFrom: course.occurrenceFrom ?? next?.occurrenceFrom,
            sourceWeeks: course.sourceWeeks ?? next?.sourceWeeks,
            editKeys: Array(NSOrderedSet(array: course.editKeys + (next?.editKeys ?? []))) as? [String] ?? course.editKeys
        )
    }

    private static func formatWeeks(_ values: [Int]) -> String {
        guard let first = values.first else { return "" }
        var ranges: [String] = []
        var start = first
        var end = first
        for value in values.dropFirst() {
            if value == end + 1 {
                end = value
            } else {
                ranges.append(start == end ? "\(start)" : "\(start)-\(end)")
                start = value
                end = value
            }
        }
        ranges.append(start == end ? "\(start)" : "\(start)-\(end)")
        return "\(ranges.joined(separator: "、"))周"
    }

    private static func keyPart(_ value: String?) -> String {
        (value ?? "")
            .precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: "[\u{200B}-\u{200D}\u{FEFF}]", with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
    }
}

// MARK: - Display priority

/// Which course shows when several sit in the same periods.
///
/// A priority belongs to a course, not to one of its meetings, so it is keyed
/// by the course name and saved with the schedule edits (`priority` in the edit
/// payload; `server/src/shared/schedulePriority.ts` is the other side).
public enum NativeSchedulePriority {
    /// The saved key for a course name: trimmed, inner whitespace collapsed.
    public static func key(_ name: String) -> String {
        name.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }

    /// 0 means the course has no priority.
    public static func value(of name: String, in priorities: [String: Int]) -> Int {
        max(0, priorities[key(name)] ?? 0)
    }

    /// The value that puts a course in front of every other one.
    public static func top(in priorities: [String: Int]) -> Int {
        (priorities.values.max() ?? 0) + 1
    }

    /// One visible piece of a course on one day.
    public struct Placed: Equatable, Sendable {
        /// The block's own identifier, or one naming the piece when a course
        /// in front covers part of it.
        public var id: String
        public var block: NativeScheduleCourseBlockRecord
        public var startSlot: Int
        public var endSlot: Int
        public var lane: Int
    }

    /// Lays out one day's blocks, already filtered to the week on screen.
    ///
    /// A course with a strictly higher priority covers the periods it shares
    /// with a lower one. The lower course keeps the runs of periods left
    /// uncovered and disappears only when nothing is left. Courses of equal
    /// priority, which includes every course when none is set, sit side by
    /// side in lanes exactly as before. Nothing is removed from the timetable
    /// itself: `block` is always the whole original.
    ///
    /// `behind` names blocks that rank below every other one whatever their
    /// priority: a cancelled meeting, which the course actually held at that
    /// time (one moved onto it, say) covers instead of sharing its width.
    public static func place(
        _ blocks: [NativeScheduleCourseBlockRecord],
        priorities: [String: Int],
        behind: Set<String> = []
    ) -> [Placed] {
        func priority(_ block: NativeScheduleCourseBlockRecord) -> Int {
            behind.contains(block.id) ? -1 : value(of: block.course.name, in: priorities)
        }
        var pieces: [Placed] = []
        for block in blocks {
            let own = priority(block)
            let covering = blocks.filter {
                priority($0) > own && $0.startSlot <= block.endSlot && block.startSlot <= $0.endSlot
            }
            var start: Int?
            func close(at end: Int) {
                guard let from = start else { return }
                let whole = from == block.startSlot && end == block.endSlot
                pieces.append(Placed(
                    id: whole ? block.id : "\(block.id)-segment-\(from)-\(end)",
                    block: block, startSlot: from, endSlot: end, lane: 0
                ))
                start = nil
            }
            guard block.startSlot <= block.endSlot else { continue }
            for slot in block.startSlot...block.endSlot {
                if covering.contains(where: { $0.startSlot <= slot && slot <= $0.endSlot }) {
                    close(at: slot - 1)
                } else if start == nil {
                    start = slot
                }
            }
            close(at: block.endSlot)
        }
        pieces.sort { ($0.startSlot, $0.endSlot, $0.id) < ($1.startSlot, $1.endSlot, $1.id) }
        var laneEnds: [Int] = []
        return pieces.map { piece in
            var placed = piece
            let lane = laneEnds.firstIndex(where: { $0 < piece.startSlot }) ?? laneEnds.count
            if lane == laneEnds.count { laneEnds.append(piece.endSlot) } else { laneEnds[lane] = piece.endSlot }
            placed.lane = lane
            return placed
        }
    }

    /// Of several courses in one period, the one in front, when exactly one is.
    /// `nil` leaves the choice to whoever asked.
    public static func preferred(among names: [String: String], priorities: [String: Int]) -> String? {
        let ranked = names.map { (source: $0.key, value: value(of: $0.value, in: priorities)) }
        guard let best = ranked.map(\.value).max(), best > 0 else { return nil }
        let winners = ranked.filter { $0.value == best }
        return winners.count == 1 ? winners[0].source : nil
    }
}

// MARK: - Cold-start archive

/// The last displayed timetable, kept so a relaunch can show it before the web
/// session finishes restoring. Always scoped to one account fingerprint.
public struct NativeScheduleArchivedSchedule: Codable, Equatable, Sendable {
    /// The web account fingerprint, empty on web builds that do not send one.
    public let account: String
    /// A fingerprint of the web session cookie. The archive is only ever shown
    /// again while the same signed-in session is still present, so this is the
    /// check that keeps one account's timetable away from another's.
    public let session: String
    public let semester: String
    public let week: String
    public let savedAt: Date
    public let snapshot: NativeScheduleSnapshot

    public init(account: String, session: String, semester: String, week: String,
                savedAt: Date, snapshot: NativeScheduleSnapshot) {
        self.account = account
        self.session = session
        self.semester = semester
        self.week = week
        self.savedAt = savedAt
        self.snapshot = snapshot
    }
}

public protocol NativeScheduleArchive: AnyObject {
    func read() -> NativeScheduleArchivedSchedule?
    func write(_ record: NativeScheduleArchivedSchedule)
    func removeAll()
}

/// File-backed archive in Application Support. iOS protects the file until the
/// device is first unlocked, and it is excluded from backups because it only
/// mirrors data the schedule service can return again.
public final class NativeScheduleFileArchive: NativeScheduleArchive {
    private let url: URL?
    static let maximumArchiveBytes = 8 * 1024 * 1024

    init(url: URL) { self.url = url }

    // The native timetable payload has had several normalization revisions.
    // Keep a revisioned archive name so an upgrade cannot paint an old grid
    // (including pre-deduplication course records) before the Web bridge has
    // had a chance to fetch the current semester.
    public init(fileName: String = "native-schedule-latest-v2.json") {
        // A tool or test process has no bundle identifier; stay memory-only.
        guard let bundleIdentifier = Bundle.main.bundleIdentifier,
              let base = try? FileManager.default.url(
                  for: .applicationSupportDirectory, in: .userDomainMask,
                  appropriateFor: nil, create: true) else {
            url = nil
            return
        }
        var directory = base.appendingPathComponent(bundleIdentifier, isDirectory: true)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        try? directory.setResourceValues(resourceValues)
        url = directory.appendingPathComponent(fileName, isDirectory: false)
    }

    public func read() -> NativeScheduleArchivedSchedule? {
        guard let url, let handle = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? handle.close() }
        // Bound the read itself as well as decoding, including a file that
        // changes after opening. A damaged cache must never block app launch.
        guard let data = try? handle.read(upToCount: Self.maximumArchiveBytes + 1) else { return nil }
        guard data.count <= Self.maximumArchiveBytes,
              let record = try? JSONDecoder.nativeScheduleDecoder.decode(NativeScheduleArchivedSchedule.self, from: data) else {
            let quarantine = url.appendingPathExtension("invalid")
            try? FileManager.default.removeItem(at: quarantine)
            try? FileManager.default.moveItem(at: url, to: quarantine)
            return nil
        }
        return record
    }

    public func write(_ record: NativeScheduleArchivedSchedule) {
        // ISO8601 on both sides; the flexible decoder cannot read the
        // encoder's default reference-date doubles as fetch timestamps.
        guard let url, let data = try? JSONEncoder.nativeScheduleEncoder.encode(record),
              data.count <= Self.maximumArchiveBytes else { return }
        try? data.write(to: url, options: .atomic)
    }

    public func removeAll() {
        guard let url else { return }
        try? FileManager.default.removeItem(at: url)
    }
}

// MARK: - Store state

public enum NativeScheduleState: Equatable, Sendable {
    case idle
    case loading
    case loaded
    case stale
    case unauthorized
    case failed
}

/// A lightweight native equivalent of Web's official timetable change notice.
/// The detailed edit state remains owned by the Web bridge; this value only
/// carries enough information for the native surface to prompt a re-check.
public struct NativeScheduleChangeNotice: Identifiable, Equatable, Sendable {
    public let id: String
    public let semester: String
    public let changedCount: Int
    public let details: [String]

    public init(id: String, semester: String, changedCount: Int, details: [String]) {
        self.id = id
        self.semester = semester
        self.changedCount = changedCount
        self.details = details
    }
}

@MainActor
public final class NativeScheduleStore: ObservableObject {
    @Published public private(set) var state: NativeScheduleState = .idle
    @Published public private(set) var result: NativeScheduleResult? { didSet { layoutRevision &+= 1 } }
    @Published public private(set) var calendar: NativeScheduleCalendar? { didSet { layoutRevision &+= 1 } }
    @Published public var selectedSemester: String = "" { didSet { layoutRevision &+= 1 } }
    @Published public var selectedWeek: String = ""
    @Published public private(set) var errorMessage: String?
    @Published public private(set) var lastUpdatedAt: Date?
    @Published public private(set) var source: NativeScheduleSource?
    @Published public private(set) var scheduleChangeNotice: NativeScheduleChangeNotice?
    /// The most recent authenticated snapshot, including prefetched weeks,
    /// published to the phone-to-Watch transport.
    public private(set) var latestSnapshot: NativeScheduleSnapshot? {
        didSet {
            guard latestSnapshot != oldValue else { return }
            // Its periods are the grid's rows (`ScheduleSlot.all`).
            layoutRevision &+= 1
            if latestSnapshot?.occurrenceChanges != occurrenceChanges, latestSnapshot?.occurrenceChanges != nil || latestSnapshot == nil {
                occurrenceChanges = latestSnapshot?.occurrenceChanges
            }
            pendingLatestSnapshotChange?.cancel()
            pendingLatestSnapshotChange = nil
            // While weeks are paged the widgets hear only of the last one, once it stops.
            // Signing out (nil) always reaches them at once.
            guard deferSnapshotPublish, latestSnapshot != nil else {
                onLatestSnapshotChange?(latestSnapshot)
                return
            }
            pendingLatestSnapshotChange = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 700_000_000)
                guard let self, !Task.isCancelled else { return }
                self.pendingLatestSnapshotChange = nil
                self.onLatestSnapshotChange?(self.latestSnapshot)
            }
        }
    }
    private var pendingLatestSnapshotChange: Task<Void, Never>?
    /// The single meetings cancelled or moved this term; nil when the site
    /// cannot keep them, and the 调整这一次 / 这次停课 actions are then hidden.
    @Published public private(set) var occurrenceChanges: [NativeScheduleOccurrenceChange]? { didSet { layoutRevision &+= 1 } }
    /// Moves on whenever something the timetable's course layout is worked out
    /// from changes: the timetable, its calendar, the term, single-meeting
    /// changes and their saves, and 优先显示. A view keeps its laid-out days
    /// for as long as it stays the same.
    public private(set) var layoutRevision = 0

    /// Cancels or moves one meeting of the course with these edit keys (one
    /// per row the site merged into it), or with `nil` puts it back as planned.
    ///
    /// 这次停课 and putting a cancelled meeting back show at once: the card
    /// greys out (or regains its colour) before the request, and a failure
    /// rolls it back before the error is thrown. A second action on a meeting
    /// that is still saving is ignored.
    public func changeOccurrence(keys: [String], date: String,
                                 to change: ((String) -> NativeScheduleOccurrenceChange)?) async throws {
        let keys = Set(keys)
        guard !keys.isEmpty else { return }
        let ids = Set(keys.map { "\($0)@\(date)" })
        guard savingOccurrences.isDisjoint(with: ids) else { return }
        savingOccurrences.formUnion(ids)
        defer { savingOccurrences.subtract(ids) }

        let matches: (NativeScheduleOccurrenceChange) -> Bool = { keys.contains($0.key) && $0.date == date }
        let planned = change.map { keys.sorted().map($0) } ?? []
        let before = occurrenceChanges
        let cancelling = !planned.isEmpty && planned.allSatisfy(\.isCancelled)
        let uncancelling = planned.isEmpty && (before ?? []).contains { matches($0) && $0.isCancelled }
        if before != nil, cancelling {
            occurrenceChanges = (before ?? []).filter { !matches($0) } + planned
        } else if uncancelling {
            // The ghost stays until the reloaded timetable has the meeting
            // back, drawn as held, so the slot never flashes empty.
            restoringOccurrences.formUnion(ids)
        }
        defer { restoringOccurrences.subtract(ids) }

        do {
            try await serializedEdit {
                var edits = try await self.loadScheduleEdits()
                var list = edits.occurrences ?? self.occurrenceChanges ?? []
                list.removeAll(where: matches)
                list.append(contentsOf: planned)
                edits.occurrences = list
                try await self.saveScheduleEdits(edits)
            }
        } catch {
            if cancelling, occurrenceChanges != nil {
                occurrenceChanges = (occurrenceChanges ?? []).filter { !matches($0) } + (before ?? []).filter(matches)
            }
            throw error
        }
    }

    /// Meetings ("key@date") with a change still being saved.
    private var savingOccurrences: Set<String> = []
    /// Cancelled meetings ("key@date") being put back: drawn as held while
    /// the save is under way.
    @Published public private(set) var restoringOccurrences: Set<String> = [] { didSet { layoutRevision &+= 1 } }
    /// The last load-modify-save of the schedule edits. Each one waits for the
    /// one before, so two quick actions cannot read the same state and have
    /// the later save undo the earlier one.
    private var editQueue: Task<Void, Error>?

    /// The course editor's load-modify-save, queued behind 这次停课 and the
    /// other quick actions: `change` is handed the edits as they are once those
    /// have saved, so it cannot write back an older list and undo one of them.
    public func updateScheduleEdits(_ change: @escaping @MainActor (inout NativeScheduleEditState) throws -> Void) async throws {
        try await serializedEdit {
            var edits = try await self.loadScheduleEdits()
            try change(&edits)
            try await self.saveScheduleEdits(edits)
        }
    }

    private func serializedEdit(_ work: @escaping @MainActor () async throws -> Void) async throws {
        let previous = editQueue
        let task = Task { @MainActor in
            _ = await previous?.result
            try await work()
        }
        editQueue = task
        try await task.value
    }
    public var onWatchSnapshot: ((NativeScheduleSnapshot) -> Void)?
    /// The last snapshot handed to the Watch and the Live Activity.
    private var deliveredSnapshot: NativeScheduleSnapshot?
    /// Set while a paged-to week loads: its snapshot waits in `pendingSnapshotPublish`.
    private var deferSnapshotPublish = false
    private var pendingSnapshotPublish: Task<Void, Never>?
    /// 最新快照变了（包括退出登录时清空成 `nil`）。小组件的本地课表跟着它写。
    public var onLatestSnapshotChange: ((NativeScheduleSnapshot?) -> Void)?
    public var onWatchReset: (() -> Void)?
    /// Display priority of overlapping courses, by semester and then by
    /// `NativeSchedulePriority.key`. Read with the schedule edits, kept across
    /// launches so the grid does not reshuffle once the edits arrive.
    @Published public private(set) var prioritiesBySemester: [String: [String: Int]] = [:] { didSet { layoutRevision &+= 1 } }
    /// A store that shows somebody else's shared timetable. It never loads or
    /// saves edits and never feeds the Watch, widgets, Live Activity or the
    /// cold-start archive: those belong to the signed-in user's own timetable.
    public let isReadOnly: Bool

    public let cacheLifetime: TimeInterval

    private var loader: NativeScheduleLoader?
    private var webViewLoader: NativeScheduleWebViewLoader?
    private var cache: [CacheKey: CacheEntry] = [:]
    private var backgroundRefreshTasks: [CacheKey: Task<Void, Never>] = [:]
    private var lastBackgroundRefreshAt: [CacheKey: Date] = [:]
    private var lastChangeCheckAt: Date?
    /// 教务 changed the timetable on screen. The sheet over the timetable shows it; this is for
    /// telling the user when they are not looking at it.
    public var onScheduleChangeNotice: ((NativeScheduleChangeNotice) -> Void)?
    private var refreshStartedAt: [String: Date] = [:]
    private var requestGeneration = 0
    private var displayedKey: CacheKey?
    private let archive: NativeScheduleArchive?
    private var accountKey = ""
    private var sessionKey = ""
    private var sessionCheckGeneration = 0
    private var didReadArchive = false
    /// Reads a fingerprint of the signed-in web session. Supplied by `attach`
    /// from the shared WKWebView cookie store; injectable for checks.
    public var sessionFingerprint: (@MainActor () async -> String?)?

    private static let prioritiesKey = "nativeSchedule.displayPriorities.v1"
    private let priorityDefaults: UserDefaults?

    public init(
        loader: NativeScheduleLoader? = nil,
        cacheLifetime: TimeInterval = 12 * 60 * 60,
        archive: NativeScheduleArchive? = NativeScheduleFileArchive(),
        priorityDefaults: UserDefaults? = .standard
    ) {
        self.loader = loader
        self.cacheLifetime = max(0, cacheLifetime)
        self.archive = archive
        self.isReadOnly = false
        self.priorityDefaults = priorityDefaults
        if let data = priorityDefaults?.data(forKey: Self.prioritiesKey),
           let saved = try? JSONDecoder().decode([String: [String: Int]].self, from: data) {
            prioritiesBySemester = saved
        }
    }

    /// A read-only store over one shared timetable. `snapshot` is called for
    /// every request, so a refreshed share shows up on the next load.
    public init(shared snapshot: @escaping @MainActor () -> NativeScheduleSnapshot) {
        self.loader = { _ in snapshot() }
        self.cacheLifetime = 0
        self.archive = nil
        self.isReadOnly = true
        self.priorityDefaults = nil
    }

    /// The display priorities of the semester on screen.
    public var displayPriorities: [String: Int] {
        prioritiesBySemester[selectedSemester.trimmedNonEmpty ?? result?.currentSemester ?? ""] ?? [:]
    }

    /// Reads the saved priorities of the semester on screen. A failure keeps
    /// what is known: the grid then simply shows overlapping courses side by side.
    public func refreshDisplayPriorities() async {
        guard !isReadOnly, webViewLoader != nil, result?.source != .graduate else { return }
        let semester = selectedSemester.trimmedNonEmpty ?? result?.currentSemester.trimmedNonEmpty ?? ""
        guard !semester.isEmpty, let edits = try? await loadScheduleEdits() else { return }
        setPriorities(edits.priority, semester: semester)
    }

#if DEBUG
    /// Sets the priorities of the semester on screen for a screenshot run.
    public func installDebugPriorities(_ priorities: [String: Int]) {
        prioritiesBySemester[selectedSemester.trimmedNonEmpty ?? result?.currentSemester ?? ""] = priorities
    }
#endif

    private func setPriorities(_ priorities: [String: Int], semester: String) {
        let cleaned = priorities.filter { $0.value > 0 }
        guard (prioritiesBySemester[semester] ?? [:]) != cleaned else { return }
        if cleaned.isEmpty { prioritiesBySemester[semester] = nil } else { prioritiesBySemester[semester] = cleaned }
        if let data = try? JSONEncoder().encode(prioritiesBySemester) {
            priorityDefaults?.set(data, forKey: Self.prioritiesKey)
        }
        publishPriorities()
    }

    /// Called with every semester's priorities when they change, and with
    /// none when the account is reset. The widget timetable follows them.
    public var onPrioritiesChange: (([String: [String: Int]]) -> Void)?

    private func publishPriorities() {
        if !isReadOnly { onPrioritiesChange?(prioritiesBySemester) }
        #if os(iOS) && canImport(ActivityKit)
        if #available(iOS 17.0, *), !isReadOnly {
            NativeLiveActivityController.shared.setDisplayPriorities(prioritiesBySemester)
        }
        #endif
    }

    /// Connects the store to the shell's authenticated WKWebView. Keeping the
    /// bridge here lets the UI use the same `NativeScheduleStore()` regardless
    /// of whether the web view has finished booting yet.
    public func attach(webView: WKWebView) {
        let bridge = NativeScheduleWebViewLoader(webView: webView)
        webViewLoader = bridge
        loader = { request in
            try await bridge.load(request)
        }
        sessionFingerprint = { await bridge.sessionFingerprint() }
        publishPriorities()
        // Learn the session early so an auth notification never has to guess.
        Task { @MainActor [weak self] in
            guard let self, self.sessionKey.isEmpty,
                  let session = await self.sessionFingerprint?() else { return }
            if self.sessionKey.isEmpty { self.sessionKey = session }
        }
    }

    public func detach() {
        webViewLoader = nil
        loader = nil
        reset()
    }

    /// Called by the shell when the web account or JWXT identity changes.
    /// A session that finished restoring the same account keeps the timetable
    /// on screen; any other change drops every account-scoped byte, on disk
    /// included, before the next load.
    public func handleAuthChanged(account: String = "") {
        let next = account.trimmingCharacters(in: .whitespacesAndNewlines)
        if !next.isEmpty, next == accountKey {
            return
        }
        if !next.isEmpty, accountKey.isEmpty {
            // A legacy archive may not contain the Web account fingerprint.
            // Adopt the first confirmed account after restoring it instead of
            // throwing away the already-validated same-session timetable.
            accountKey = next
            return
        }
        if next.isEmpty {
            // An older web build sends no fingerprint, and its very first
            // notification is only the session finishing its restore. Keep the
            // timetable on screen and drop it solely once the session cookie
            // proves this is a different account, or none at all.
            requestGeneration += 1
            discardIfSessionChanged()
            return
        }
        archive?.removeAll()
        reset()
        accountKey = next
    }

    public func waitForBridge() {
        guard result == nil else { return }
        errorMessage = nil
        state = .loading
    }

    public func reportBridgeFailure(_ message: String) {
        requestGeneration += 1
        errorMessage = message
        state = .failed
    }

    public func clear() {
        reset()
    }

    /// Loads the requested semester/week. A fresh in-memory entry is used for
    /// repeated renders; a cache hit is painted first and then refreshed in a
    /// separate task so a timetable never disappears behind a spinner. `force`
    /// is used by an explicit refresh action and the background refresh task. No disk
    /// cache is used here, avoiding cross-account data leakage.
    public func load(
        semester: String? = nil,
        week: String? = nil,
        force: Bool = false,
        background: Bool = false
    ) async {
        let requestedSemester = (semester ?? selectedSemester).trimmedNonEmpty
        let requestedWeek = (week ?? selectedWeek).trimmedNonEmpty
        if let requestedSemester { setIfChanged(\.selectedSemester, requestedSemester) }
        if let requestedWeek { setIfChanged(\.selectedWeek, requestedWeek) }
        webViewLoader?.prioritize(semester: selectedSemester, week: selectedWeek)

        let key = CacheKey(semester: requestedSemester ?? "", week: requestedWeek ?? "")
        if force { refreshStartedAt[key.semester] = .now }
        requestGeneration += 1
        let generation = requestGeneration
        // Paint any account-scoped cache before asking the bridge for a fresh
        // response. A stale entry is still the last known timetable and keeps
        // the grid interactive while the quiet revalidation runs; only an
        // explicit pull-to-refresh bypasses this first paint.
        if !force, let cached = cachedEntry(for: key) {
            apply(
                cached.snapshot,
                state: cached.snapshot.source == .cache ? .stale : .loaded,
                requestedSemester: requestedSemester,
                requestedWeek: requestedWeek,
                key: key
            )
            if !background { refreshInBackground(semester: requestedSemester, week: requestedWeek) }
            return
        }

        if !background, displayedKey != nil, displayedKey != key {
            // A missing week is a different grid and can still use the old
            // behavior. A semester switch keeps the current grid visible until
            // the new semester is accepted or rejected.
            if displayedKey?.semester == key.semester {
                clearDisplayedData()
            }
        }

        guard let loader else {
            state = .failed
            errorMessage = NativeScheduleStoreError.loaderUnavailable.localizedDescription
            return
        }

        if !background || result == nil {
            state = .loading
            errorMessage = nil
        }

        do {
            let snapshot = try await loader(NativeScheduleRequest(
                semester: requestedSemester,
                week: requestedWeek,
                force: force,
                background: background
            ))
            guard generation == requestGeneration else { return }
            if snapshot.cancelled {
                state = result == nil ? .idle : .stale
                errorMessage = nil
                return
            }
            try accept(snapshot, for: key, requestedSemester: requestedSemester, requestedWeek: requestedWeek)
        } catch is CancellationError {
            guard generation == requestGeneration else { return }
            state = result == nil ? .idle : .stale
        } catch {
            guard generation == requestGeneration else { return }
            if background, result != nil, error as? NativeScheduleStoreError == .bridgeUnavailable {
                // The page may still be loading after the bounded startup
                // wait. Keep the verified archive quiet; bridgeReady schedules
                // another revalidation when the page can actually answer.
                state = .stale
                errorMessage = nil
                return
            }
            handle(error, for: key)
        }
    }

    public func loadScheduleEdits() async throws -> NativeScheduleEditState {
        guard !isReadOnly else { throw NativeScheduleStoreError.server("共享课表只读") }
        guard let webViewLoader else { throw NativeScheduleStoreError.webViewUnavailable }
        let semester = selectedSemester.trimmedNonEmpty ?? result?.currentSemester.trimmedNonEmpty ?? ""
        guard !semester.isEmpty else { return NativeScheduleEditState() }
        return try await webViewLoader.loadEdits(semester: semester)
    }

    /// Shows the course called `name` in front of `covering`, the course drawn
    /// over it at one time (优先显示). Only that order turns round: the course
    /// goes one above `covering` instead of above everything, so choices made
    /// at other times stay. `here` names the courses meeting at this time,
    /// which may all end up behind it; `elsewhere` those it meets at other
    /// times. When one of those is in front of it now and would end up behind,
    /// nothing is saved and the error says to sort it out in the editor.
    public func preferCourse(named name: String, over covering: String,
                             here: Set<String> = [], elsewhere: Set<String> = []) async throws {
        try await serializedEdit {
            try await self.savePreference(named: name, over: covering, here: here, elsewhere: elsewhere)
        }
    }

    private func savePreference(named name: String, over covering: String,
                                here: Set<String>, elsewhere: Set<String>) async throws {
        var edits = try await loadScheduleEdits()
        let own = NativeSchedulePriority.value(of: name, in: edits.priority)
        let target = NativeSchedulePriority.value(of: covering, in: edits.priority) + 1
        guard own < target else { return }
        let hereKeys = Set(here.map(NativeSchedulePriority.key))
        let turned = elsewhere.contains { other in
            guard !hereKeys.contains(NativeSchedulePriority.key(other)) else { return false }
            let value = NativeSchedulePriority.value(of: other, in: edits.priority)
            return value > own && value < target
        }
        if turned { throw NativeScheduleStoreError.server("这样会和其他时段排好的先后矛盾，请在编辑页调整。") }
        edits.priority[NativeSchedulePriority.key(name)] = target
        try await saveScheduleEdits(edits)
    }

    public func saveScheduleEdits(_ edits: NativeScheduleEditState) async throws {
        guard !isReadOnly else { throw NativeScheduleStoreError.server("共享课表只读") }
        guard let webViewLoader else { throw NativeScheduleStoreError.webViewUnavailable }
        let semester = selectedSemester.trimmedNonEmpty ?? result?.currentSemester.trimmedNonEmpty ?? ""
        guard !semester.isEmpty else { throw NativeScheduleStoreError.invalidResponse }
        let week = selectedWeek.trimmedNonEmpty ?? result?.currentWeek ?? ""
        let snapshot = try await webViewLoader.saveEdits(edits, semester: semester, week: week)
        setPriorities(edits.priority, semester: semester)
        let key = CacheKey(semester: semester, week: week)
        try accept(snapshot, for: key, requestedSemester: semester, requestedWeek: week, notifyChange: false)
    }

#if DEBUG
    /// A debug run on the mock timetable has no web session. Set this to send
    /// the site API requests somewhere else, such as a local server.
    public var debugAPI: ((_ method: String, _ path: String, _ body: Data?) async throws -> Data)?
#endif

    /// One request to the site API as the signed-in user. See `NativeScheduleWebViewLoader.api`.
    public func api(method: String, path: String, body: Data? = nil) async throws -> Data {
#if DEBUG
        if let debugAPI { return try await debugAPI(method, path, body) }
#endif
        guard let webViewLoader else { throw NativeScheduleStoreError.webViewUnavailable }
        return try await webViewLoader.api(method: method, path: path, body: body)
    }

    public func sessionNickname() async -> String? {
        await webViewLoader?.sessionNickname()
    }

    /// One request to the page's 日程 bridge. See `NativeScheduleWebViewLoader.agenda`.
    public func agenda(_ requestJSON: String) async -> String? {
        await webViewLoader?.agenda(requestJSON)
    }

    /// One request to the page's 考试安排 bridge. See `NativeScheduleWebViewLoader.exams`.
    public func exams(_ requestJSON: String) async -> String? {
        await webViewLoader?.exams(requestJSON)
    }

    /// The account fingerprint of the timetable on screen, empty when unknown.
    public var accountFingerprint: String { accountKey }

    /// A trusted bridge pushes each prefetched week, then the complete semester.
    /// Cache it without changing a newer selection or a foreground loading state.
    public func receivePrefetchedSnapshot(_ snapshot: NativeScheduleSnapshot) {
        guard snapshot.version == 1, !snapshot.cancelled, snapshot.auth.authenticated,
              snapshot.error == nil, let data = snapshot.data,
              !data.currentSemester.isEmpty, let fetchedAt = snapshot.fetchedAt else { return }
        guard cache.values.contains(where: { $0.snapshot.data?.currentSemester == data.currentSemester }),
              !cache.values.contains(where: { $0.snapshot.data?.currentSemester == data.currentSemester
                  && ($0.snapshot.fetchedAt ?? .distantPast) > fetchedAt }) else { return }
        let barrier = max(refreshStartedAt[data.currentSemester] ?? .distantPast,
                          refreshStartedAt[""] ?? .distantPast)
        guard fetchedAt >= barrier else { return }
        let entry = CacheEntry(snapshot: snapshot)
        guard entry.isFresh(at: .now, lifetime: cacheLifetime) else { return }
        if snapshot.completeSemester {
            cache = cache.filter { $0.key.semester != data.currentSemester }
            cache[CacheKey(semester: data.currentSemester, week: "*")] = entry
        } else {
            guard let week = Int(data.currentWeek), (1...64).contains(week),
                  cache[CacheKey(semester: data.currentSemester, week: "*")] == nil else { return }
            cache[CacheKey(semester: data.currentSemester, week: data.currentWeek)] = entry
            latestSnapshot = snapshot
            onWatchSnapshot?(snapshot)
            deliveredSnapshot = nil
            return // Prewarming must never change the visible week's state or selection.
        }
        if selectedSemester == data.currentSemester, state == .loaded || state == .stale {
            apply(snapshot, state: .loaded, requestedSemester: selectedSemester,
                  requestedWeek: selectedWeek,
                  key: CacheKey(semester: selectedSemester, week: selectedWeek))
            archiveDisplayed(snapshot)
        } else {
            latestSnapshot = snapshot
            onWatchSnapshot?(snapshot)
            deliveredSnapshot = nil
        }
    }

    public func restoreCachedSelection() -> Bool {
        webViewLoader?.prioritize(semester: selectedSemester, week: selectedWeek)
        let key = CacheKey(semester: selectedSemester, week: selectedWeek)
        guard let entry = cachedEntry(for: key) else { return false }
        if displayedKey == key, result != nil { return true }
        requestGeneration += 1
        apply(entry.snapshot, state: entry.snapshot.source == .cache || !entry.isFresh(at: .now, lifetime: cacheLifetime) ? .stale : .loaded,
              requestedSemester: selectedSemester, requestedWeek: selectedWeek, key: key)
        return true
    }

    /// Cold start: show the last timetable before the web bridge has booted.
    /// The live session cookie is checked first, so a record is only ever shown
    /// to the session that wrote it — no other account, and nobody signed out.
    public func restoreArchivedSelection() async -> Bool {
        guard !didReadArchive, result == nil, let archive else { return false }
        didReadArchive = true
        guard let record = archive.read(), !record.session.isEmpty,
              record.snapshot.auth.authenticated, let data = record.snapshot.data else { return false }
        let entry = CacheEntry(snapshot: record.snapshot, storedAt: record.savedAt)
        // Age triggers quiet revalidation, not deletion of the only offline
        // timetable. Session/account validation still runs before first paint.
        guard let session = await sessionFingerprint?(), session == record.session,
              accountKey.isEmpty || record.account.isEmpty || accountKey == record.account,
              result == nil else {
            archive.removeAll()
            return false
        }
        if !record.account.isEmpty { accountKey = record.account }
        sessionKey = record.session
        selectedSemester = record.semester
        selectedWeek = record.week
        let key = CacheKey(semester: record.semester, week: record.week)
        cache[key] = entry
        if record.snapshot.completeSemester, !data.currentSemester.isEmpty {
            cache[CacheKey(semester: data.currentSemester, week: "*")] = entry
        }
        requestGeneration += 1
        webViewLoader?.prioritize(semester: selectedSemester, week: selectedWeek)
        apply(record.snapshot, state: .stale, requestedSemester: record.semester.trimmedNonEmpty,
              requestedWeek: record.week.trimmedNonEmpty, key: key)
        return true
    }

    /// Keeps the displayed timetable for the next cold start. The session
    /// fingerprint comes from the cookie store, so this works with web builds
    /// that do not send an account fingerprint of their own.
    private func archiveDisplayed(_ snapshot: NativeScheduleSnapshot) {
        guard archive != nil, snapshot.auth.authenticated, snapshot.source != .cache,
              snapshot.data != nil else { return }
        let account = snapshot.auth.account?.trimmedNonEmpty ?? ""
        if !account.isEmpty { accountKey = account }
        let semester = selectedSemester
        let week = selectedWeek
        Task { @MainActor [weak self] in
            guard let self, let session = await self.sessionFingerprint?(), !session.isEmpty else { return }
            self.sessionKey = session
            self.archive?.write(NativeScheduleArchivedSchedule(
                account: account,
                session: session,
                semester: semester,
                week: week,
                savedAt: snapshot.fetchedAt ?? .now,
                snapshot: snapshot
            ))
        }
    }

    public func refresh() async {
        await load(semester: selectedSemester, week: selectedWeek, force: true)
    }

    /// Returns a semester-wide snapshot for Apple Calendar. A weekly cache is
    /// still useful for rendering, but calendar import should make one quiet
    /// attempt to promote it to the complete semester before writing events.
    /// If the education service is unavailable, the last valid weekly snapshot
    /// is returned so the user can still import the visible week.
    public func snapshotForCalendarImport() async -> NativeScheduleSnapshot? {
        ensureLatestSnapshot()
        if latestSnapshot?.completeSemester == true { return latestSnapshot }
        guard loader != nil else { return latestSnapshot }
        let semester = selectedSemester.trimmedNonEmpty
            ?? result?.currentSemester.trimmedNonEmpty
        let week = selectedWeek.trimmedNonEmpty
            ?? result?.currentWeek.trimmedNonEmpty
        await load(semester: semester, week: week, force: true)
        return latestSnapshot
    }

    /// Revalidates the visible selection without changing the rendered state.
    /// The Web timetable follows the same stale-while-revalidate contract: a
    /// cached schedule remains interactive while the server is checked quietly.
    public func refreshInBackground() {
        refreshInBackground(semester: selectedSemester, week: selectedWeek)
    }

    public func dismissScheduleChangeNotice() {
        scheduleChangeNotice = nil
    }

    /// Asks 教务 again for the timetable on screen, quietly: when the app comes forward on
    /// whatever page, or a background refresh runs. It returns once the answer is in, or at once
    /// when there is nothing to compare with, no page to ask through, or it was asked within
    /// `minimumInterval`. A change found this way is announced like any other.
    public func refreshForChanges(minimumInterval: TimeInterval = 15 * 60) async {
        guard loader != nil, result != nil, state != .loading else { return }
        if let lastChangeCheckAt, Date.now.timeIntervalSince(lastChangeCheckAt) < minimumInterval { return }
        lastChangeCheckAt = .now
        await load(semester: selectedSemester.trimmedNonEmpty, week: selectedWeek.trimmedNonEmpty, force: true, background: true)
    }

    private func refreshInBackground(semester: String?, week: String?) {
        guard loader != nil else { return }
        let key = CacheKey(semester: semester?.trimmedNonEmpty ?? "", week: week?.trimmedNonEmpty ?? "")
        guard result != nil, backgroundRefreshTasks[key] == nil else { return }
        let now = Date.now
        if let previous = lastBackgroundRefreshAt[key], now.timeIntervalSince(previous) < 30 {
            return
        }
        lastBackgroundRefreshAt[key] = now
        let task = Task { @MainActor [weak self] in
            guard let self else { return }
            defer { self.backgroundRefreshTasks[key] = nil }
            await self.load(
                semester: semester,
                week: week,
                force: true,
                background: true
            )
        }
        backgroundRefreshTasks[key] = task
    }

    public func selectSemester(_ semester: String) async {
        selectedSemester = semester.trimmedNonEmpty ?? ""
        selectedWeek = ""
        await load(semester: selectedSemester, week: nil, force: false)
    }

    public func selectWeek(_ week: String) async {
        selectedWeek = week.trimmedNonEmpty ?? ""
        await load(semester: selectedSemester, week: selectedWeek, force: false)
    }

    /// Switches the displayed week synchronously so a view can swap the page
    /// and reset its slide offset inside one transaction. The matching refresh
    /// keeps running in the background, exactly like `selectWeek`.
    public func commitWeekSelection(_ week: String) {
        let value = week.trimmedNonEmpty ?? ""
        guard value != selectedWeek else { return }
        selectedWeek = value
        Task { @MainActor [weak self] in
            guard let self else { return }
            // Paging: the Watch and the Live Activity hear of the week once it stops.
            self.deferSnapshotPublish = true
            defer { self.deferSnapshotPublish = false }
            await self.load(semester: self.selectedSemester, week: self.selectedWeek, force: false)
        }
    }

    /// Clears all in-memory data when the web session changes or the user logs
    /// out. The next request starts in the idle state.
    public func reset() {
        requestGeneration += 1
        sessionCheckGeneration += 1
        backgroundRefreshTasks.values.forEach { $0.cancel() }
        backgroundRefreshTasks.removeAll(keepingCapacity: false)
        lastBackgroundRefreshAt.removeAll(keepingCapacity: false)
        cache.removeAll(keepingCapacity: false)
        refreshStartedAt.removeAll()
        accountKey = ""
        sessionKey = ""
        result = nil
        calendar = nil
        source = nil
        scheduleChangeNotice = nil
        latestSnapshot = nil
        // Nothing of the old account may reach the Watch or the Live Activity late.
        pendingSnapshotPublish?.cancel()
        pendingSnapshotPublish = nil
        deliveredSnapshot = nil
        errorMessage = nil
        lastUpdatedAt = nil
        displayedKey = nil
        selectedSemester = ""
        selectedWeek = ""
        state = .idle
        guard !isReadOnly else { return }
        prioritiesBySemester = [:]
        priorityDefaults?.removeObject(forKey: Self.prioritiesKey)
        onPrioritiesChange?([:])
        onWatchReset?()
        #if os(iOS) && canImport(ActivityKit)
        if #available(iOS 17.0, *) {
            NativeLiveActivityController.shared.reset()
        }
        #endif
    }

    private func accept(
        _ snapshot: NativeScheduleSnapshot,
        for key: CacheKey,
        requestedSemester: String?,
        requestedWeek: String?,
        notifyChange: Bool = true
    ) throws {
        guard snapshot.version == 1 else {
            throw NativeScheduleStoreError.invalidResponse
        }
        // A newer week/semester selection owns the UI now. Leave the current
        // timetable and state untouched; the newer request will publish its
        // own snapshot when it completes.
        if snapshot.cancelled { return }
        if !snapshot.auth.authenticated {
            let message = snapshot.error ?? NativeScheduleStoreError.unauthorized("").localizedDescription
            if let incoming = snapshot.auth.account?.trimmedNonEmpty,
               !accountKey.isEmpty, incoming != accountKey {
                // A different site-account fingerprint is authoritative even
                // when the cookie store has not finished rotating yet.
                archive?.removeAll()
                reset()
                errorMessage = message
                state = .unauthorized
                throw NativeScheduleStoreError.unauthorized(message)
            }
            if let account = snapshot.auth.account?.trimmedNonEmpty, accountKey.isEmpty {
                accountKey = account
            }
            // The Web bridge includes the site-account fingerprint on a JWXT
            // authorization failure. Keep the last valid grid and its Watch
            // snapshot when that fingerprint is unchanged; a real site
            // logout still arrives through authChanged and is checked against
            // the cookie fingerprint below.
            if retainVisibleSchedule(for: snapshot) {
                // JWXT expiry is recoverable. Do not replace the visible
                // timetable with a login-required banner or clear Watch's
                // last valid snapshot while the site account is intact.
                errorMessage = nil
                state = .stale
                return
            }
            discardUnauthorizedData()
            errorMessage = message
            state = .unauthorized
            throw NativeScheduleStoreError.unauthorized(message)
        }
        if let error = snapshot.error?.trimmedNonEmpty, snapshot.data == nil {
            if error == "bridge-unavailable" {
                throw NativeScheduleStoreError.bridgeUnavailable
            }
            throw NativeScheduleStoreError.server(error)
        }
        guard let data = snapshot.data else {
            throw NativeScheduleStoreError.invalidResponse
        }

        if let account = snapshot.auth.account?.trimmedNonEmpty, accountKey.isEmpty {
            accountKey = account
        }

        if !snapshot.completeSemester,
           let complete = cache[CacheKey(semester: data.currentSemester, week: "*")],
           (complete.snapshot.fetchedAt ?? .distantPast) >= (snapshot.fetchedAt ?? .distantPast) {
            try accept(complete.snapshot, for: key, requestedSemester: requestedSemester, requestedWeek: requestedWeek, notifyChange: notifyChange)
            return
        }
        let previousSnapshot = cache[key]?.snapshot ?? cache[CacheKey(semester: data.currentSemester, week: "*")]?.snapshot
        if notifyChange,
           snapshot.source == .jwxt,
           previousSnapshot?.source == .jwxt,
           let previousSnapshot,
           (previousSnapshot.fetchedAt ?? .distantPast) < (snapshot.fetchedAt ?? .distantPast),
           isVisibleSelection(key: key, data: data),
           let notice = makeScheduleChangeNotice(previous: previousSnapshot, next: snapshot) {
            scheduleChangeNotice = notice
            onScheduleChangeNotice?(notice)
        }
        let entry = CacheEntry(snapshot: snapshot)
        if !snapshot.completeSemester {
            cache = cache.filter { !($0.value.snapshot.completeSemester && $0.value.snapshot.data?.currentSemester == data.currentSemester) }
        }
        cache[key] = entry
        // The initial request commonly omits semester/week. Keep an alias for
        // the resolved values so a subsequent view render does not refetch.
        let resolvedKey = CacheKey(
            semester: requestedSemester ?? data.currentSemester,
            week: requestedWeek ?? data.currentWeek
        )
        cache[resolvedKey] = entry
        if snapshot.completeSemester {
            // Replace every older weekly alias when a semester is refreshed.
            cache = cache.filter { $0.key.semester != resolvedKey.semester }
            cache[key] = entry
            cache[resolvedKey] = entry
            cache[CacheKey(semester: resolvedKey.semester, week: "*")] = entry
        }
        if let requestedSemester { setIfChanged(\.selectedSemester, requestedSemester) }
        else if !data.currentSemester.isEmpty { setIfChanged(\.selectedSemester, data.currentSemester) }
        if let requestedWeek { setIfChanged(\.selectedWeek, requestedWeek) }
        else if let resolvedWeek = firstUsableWeek(in: data) { setIfChanged(\.selectedWeek, resolvedWeek) }
        setIfChanged(\.result, data)
        setIfChanged(\.calendar, snapshot.calendar)
        setIfChanged(\.source, snapshot.source == .unknown ? data.source : snapshot.source)
        setIfChanged(\.lastUpdatedAt, snapshot.fetchedAt ?? .now)
        setIfChanged(\.errorMessage, snapshot.error?.trimmedNonEmpty)
        setIfChanged(\.state, snapshot.source == .cache ? .stale : .loaded)
        // `key` can be empty on the first request (the bridge resolves the
        // semester/week). Record the resolved selection so a later refresh of
        // that same visible timetable does not clear it before the response
        // has a chance to report a recoverable JWXT expiry.
        displayedKey = resolvedKey
        latestSnapshot = snapshot
        guard !isReadOnly else { return }
        publishSnapshot(snapshot)
        archiveDisplayed(snapshot)
    }

    private func isVisibleSelection(key: CacheKey, data: NativeScheduleResult) -> Bool {
        guard let displayedKey else { return key.semester == selectedSemester }
        return displayedKey == key || (
            key.semester == selectedSemester &&
            (key.week == selectedWeek || key.week.isEmpty || data.currentWeek == selectedWeek)
        )
    }

    private func firstUsableWeek(in data: NativeScheduleResult) -> String? {
        data.currentWeek.trimmedNonEmpty
            ?? data.weeks.first(where: { $0.current })?.value.trimmedNonEmpty
            ?? data.weeks.first?.value.trimmedNonEmpty
    }

    private func makeScheduleChangeNotice(
        previous: NativeScheduleSnapshot,
        next: NativeScheduleSnapshot
    ) -> NativeScheduleChangeNotice? {
        guard let before = previous.data, let after = next.data else { return nil }
        let beforeEntries = scheduleChangeEntries(before)
        let afterEntries = scheduleChangeEntries(after)
        let details = describeScheduleChanges(before: beforeEntries, after: afterEntries)
        guard !details.isEmpty else { return nil }
        let fingerprint = afterEntries.map(\.key).joined(separator: "\n")
        return NativeScheduleChangeNotice(
            id: "\(after.currentSemester)-\(scheduleChangeFingerprint(fingerprint))",
            semester: after.currentSemester,
            changedCount: details.count,
            details: details
        )
    }

    /// This mirrors Web's scheduleChanges.ts. A full signature identifies an
    /// unchanged occurrence; entries with the same course name are then paired
    /// so a moved class is reported as one adjustment instead of add/remove.
    private struct ScheduleChangeEntry {
        let key: String
        let name: String
        let nameKey: String
        let teacher: String
        let teacherKey: String
        let location: String
        let locationKey: String
        let weeks: String
        let weeksKey: String
        let note: String
        let noteKey: String
        let day: Int
        let startSlot: Int
        let endSlot: Int
    }

    private func scheduleChangeEntries(_ result: NativeScheduleResult) -> [ScheduleChangeEntry] {
        let allWeeks = result.weeks.compactMap { Int($0.value) }
            .filter { $0 > 0 }
            .sorted()
        // The school's own table: NJMU's periods 13–15 must not fold into 12.
        let periods = latestSnapshot.map(\.periods).flatMap { $0.isEmpty ? nil : $0 }
            ?? NativeSchedulePeriod.bundledTimetable
        return result.cells.flatMap { cell in
            cell.courses.map { course in
                let range = NativeSchedulePeriod.normalizedRange(
                    bigSlot: cell.bigSlot,
                    startSlot: course.startSlot,
                    endSlot: course.endSlot,
                    periods: periods
                )
                let name = normalizedChangeText(course.name)
                let teacher = normalizedChangeText(course.teacher)
                let location = normalizedChangeText(course.location)
                let weeksKey = canonicalChangeWeeks(course, allWeeks: allWeeks)
                let note = canonicalChangeNote(course.slotNote)
                let entry = ScheduleChangeEntry(
                    key: "",
                    name: name,
                    nameKey: normalizedChangeKey(name),
                    teacher: teacher,
                    teacherKey: normalizedChangeKey(teacher),
                    location: location,
                    locationKey: normalizedChangeKey(location),
                    weeks: displayChangeWeeks(course, weeksKey: weeksKey),
                    weeksKey: weeksKey,
                    note: note,
                    noteKey: normalizedChangeKey(note),
                    day: cell.day,
                    startSlot: range.start,
                    endSlot: range.end
                )
                let key = [
                    String(entry.day), String(entry.startSlot), String(entry.endSlot),
                    entry.nameKey, entry.teacherKey, entry.locationKey,
                    entry.weeksKey, entry.noteKey
                ].joined(separator: "\u{1F}")
                return ScheduleChangeEntry(
                    key: key,
                    name: entry.name,
                    nameKey: entry.nameKey,
                    teacher: entry.teacher,
                    teacherKey: entry.teacherKey,
                    location: entry.location,
                    locationKey: entry.locationKey,
                    weeks: entry.weeks,
                    weeksKey: entry.weeksKey,
                    note: entry.note,
                    noteKey: entry.noteKey,
                    day: entry.day,
                    startSlot: entry.startSlot,
                    endSlot: entry.endSlot
                )
            }
        }.sorted { $0.key < $1.key }
    }

    private func canonicalChangeWeeks(_ course: NativeScheduleCourse, allWeeks: [Int]) -> String {
        let weeks = normalizedChangeWeekList(course)
        guard !weeks.isEmpty else { return "all" }
        return allWeeks == weeks ? "all" : weeks.map(String.init).joined(separator: ",")
    }

    private func normalizedChangeWeekList(_ course: NativeScheduleCourse) -> [Int] {
        let parsed = parseChangeWeekText(course.weeks)
        if !parsed.isEmpty { return parsed }
        return Array(Set(course.weekList.filter { $0 > 0 })).sorted()
    }

    private func parseChangeWeekText(_ value: String) -> [Int] {
        var source = value
        let fullWidthDigits = ["０", "１", "２", "３", "４", "５", "６", "７", "８", "９"]
        for (index, digit) in fullWidthDigits.enumerated() {
            source = source.replacingOccurrences(of: digit, with: String(index))
        }
        source = source
            .replacingOccurrences(of: "（", with: "(")
            .replacingOccurrences(of: "）", with: ")")
            .replacingOccurrences(of: "［", with: "(")
            .replacingOccurrences(of: "］", with: ")")
            .replacingOccurrences(of: "【", with: "(")
            .replacingOccurrences(of: "】", with: ")")
            .replacingOccurrences(of: "－", with: "-")
            .replacingOccurrences(of: "–", with: "-")
            .replacingOccurrences(of: "—", with: "-")
            .replacingOccurrences(of: "~", with: "-")
            .replacingOccurrences(of: "～", with: "-")
            .replacingOccurrences(of: "第", with: "")
            .components(separatedBy: .whitespacesAndNewlines).joined()
        guard !source.isEmpty else { return [] }

        let clauses = source.split { ",，、;；".contains($0) }.map(String.init)
        let pattern = #"(\d{1,2})\s*(?:[-至到]\s*(\d{1,2}))?"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        var weeks = Set<Int>()
        for clause in clauses.isEmpty ? [source] : clauses {
            let kind: ChangeWeekKind
            if clause.contains("单双") {
                kind = .all
            } else if clause.contains("单周") || clause.contains("单数周") || clause.contains("(单)") || clause.contains("单") {
                kind = .odd
            } else if clause.contains("双周") || clause.contains("双数周") || clause.contains("(双)") || clause.contains("双") {
                kind = .even
            } else {
                kind = .all
            }
            let range = NSRange(clause.startIndex..., in: clause)
            for match in regex.matches(in: clause, range: range) {
                guard let firstRange = Range(match.range(at: 1), in: clause),
                      let start = Int(clause[firstRange]) else { continue }
                let end: Int
                if let secondRange = Range(match.range(at: 2), in: clause),
                   let parsedEnd = Int(clause[secondRange]) {
                    end = parsedEnd
                } else {
                    end = start
                }
                let lower = max(1, min(start, end))
                let upper = min(64, max(start, end))
                guard lower <= upper else { continue }
                for week in lower...upper {
                    if kind == .odd && week % 2 == 0 { continue }
                    if kind == .even && week % 2 == 1 { continue }
                    weeks.insert(week)
                }
            }
        }
        return weeks.sorted()
    }

    private enum ChangeWeekKind { case all, odd, even }

    private func canonicalChangeNote(_ value: String?) -> String {
        let note = normalizedChangeText(value)
        return note.range(of: #"^(?:第\s*)?\d+\s*(?:-\s*\d+)?\s*节$"#, options: .regularExpression) == nil
            ? note : ""
    }

    private func displayChangeWeeks(_ course: NativeScheduleCourse, weeksKey: String) -> String {
        let label = normalizedChangeText(course.weeks)
        if !label.isEmpty { return label }
        return weeksKey == "all" ? "全部周" : "第 \(weeksKey.replacingOccurrences(of: ",", with: "、")) 周"
    }

    private func describeScheduleChanges(
        before: [ScheduleChangeEntry],
        after: [ScheduleChangeEntry]
    ) -> [String] {
        var remainingAfter = after
        var remainingBefore: [ScheduleChangeEntry] = []
        for entry in before {
            if let exactIndex = remainingAfter.firstIndex(where: { $0.key == entry.key }) {
                remainingAfter.remove(at: exactIndex)
            } else {
                remainingBefore.append(entry)
            }
        }

        var details: [String] = []
        var removed: [ScheduleChangeEntry] = []
        for entry in remainingBefore {
            guard let matchIndex = closestSameCourseIndex(entry, candidates: remainingAfter) else {
                removed.append(entry)
                continue
            }
            let replacement = remainingAfter.remove(at: matchIndex)
            details.append(describeChangedCourse(before: entry, after: replacement))
        }
        details.append(contentsOf: remainingAfter.map { "新增：\(describeCourse($0))" })
        details.append(contentsOf: removed.map { "移除：\(describeCourse($0))" })
        return details
    }

    private func closestSameCourseIndex(
        _ target: ScheduleChangeEntry,
        candidates: [ScheduleChangeEntry]
    ) -> Int? {
        var bestIndex: Int?
        var bestScore = Int.max
        for (index, candidate) in candidates.enumerated() {
            guard candidate.nameKey == target.nameKey else { continue }
            var score = 0
            if candidate.day != target.day { score += 1 }
            if candidate.startSlot != target.startSlot || candidate.endSlot != target.endSlot { score += 1 }
            if candidate.teacherKey != target.teacherKey { score += 1 }
            if candidate.locationKey != target.locationKey { score += 1 }
            if candidate.weeksKey != target.weeksKey { score += 1 }
            if candidate.noteKey != target.noteKey { score += 1 }
            if score < bestScore {
                bestIndex = index
                bestScore = score
            }
        }
        return bestIndex
    }

    private func describeChangedCourse(before: ScheduleChangeEntry, after: ScheduleChangeEntry) -> String {
        var fields: [String] = []
        if before.day != after.day || before.startSlot != after.startSlot || before.endSlot != after.endSlot {
            fields.append("时间 \(displayChangeTime(before)) → \(displayChangeTime(after))")
        }
        if before.weeksKey != after.weeksKey { fields.append("周次 \(before.weeks) → \(after.weeks)") }
        if before.locationKey != after.locationKey {
            fields.append("地点 \(before.location.isEmpty ? "未标注" : before.location) → \(after.location.isEmpty ? "未标注" : after.location)")
        }
        if before.teacherKey != after.teacherKey {
            fields.append("教师 \(before.teacher.isEmpty ? "未标注" : before.teacher) → \(after.teacher.isEmpty ? "未标注" : after.teacher)")
        }
        if before.noteKey != after.noteKey {
            fields.append("备注 \(before.note.isEmpty ? "无" : before.note) → \(after.note.isEmpty ? "无" : after.note)")
        }
        return "调整：\(after.name)：\(fields.joined(separator: "；"))"
    }

    private func describeCourse(_ entry: ScheduleChangeEntry) -> String {
        var parts = [displayChangeTime(entry), entry.weeks]
        if !entry.location.isEmpty { parts.append(entry.location) }
        if !entry.teacher.isEmpty { parts.append(entry.teacher) }
        return "\(entry.name)（\(parts.joined(separator: "，"))）"
    }

    private func displayChangeTime(_ entry: ScheduleChangeEntry) -> String {
        "\(changeDayLabel(entry.day)) \(entry.startSlot)-\(entry.endSlot)节"
    }

    private func changeDayLabel(_ day: Int) -> String {
        let labels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
        return labels.indices.contains(day - 1) ? labels[day - 1] : "周\(day)"
    }

    private func normalizedChangeText(_ value: String?) -> String {
        String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            .components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }.joined(separator: " ")
    }

    private func normalizedChangeKey(_ value: String) -> String {
        normalizedChangeText(value).lowercased()
    }

    private func scheduleChangeFingerprint(_ source: String) -> String {
        var hash: UInt64 = 0xcbf29ce484222325
        for byte in source.utf8 {
            hash = (hash ^ UInt64(byte)) &* 0x100000001b3
        }
        return String(hash, radix: 16)
    }

    private func apply(
        _ snapshot: NativeScheduleSnapshot,
        state: NativeScheduleState,
        requestedSemester: String?,
        requestedWeek: String?,
        key: CacheKey
    ) {
        if let data = snapshot.data {
            // Each write to a published value redraws the whole timetable, so a
            // value that is already there is not written again.
            setIfChanged(\.result, data)
            setIfChanged(\.calendar, snapshot.calendar)
            setIfChanged(\.source, snapshot.source == .unknown ? data.source : snapshot.source)
            if let requestedSemester { setIfChanged(\.selectedSemester, requestedSemester) }
            else if !data.currentSemester.isEmpty { setIfChanged(\.selectedSemester, data.currentSemester) }
            if let requestedWeek { setIfChanged(\.selectedWeek, requestedWeek) }
            else if let resolvedWeek = firstUsableWeek(in: data) { setIfChanged(\.selectedWeek, resolvedWeek) }
            setIfChanged(\.lastUpdatedAt, snapshot.fetchedAt)
            displayedKey = key
            latestSnapshot = snapshot
            if !isReadOnly {
                publishSnapshot(snapshot)
            }
        }
        setIfChanged(\.state, state)
        setIfChanged(\.errorMessage, snapshot.error?.trimmedNonEmpty)
    }

    /// Writes a published value only when it differs from the one there:
    /// SwiftUI redraws every view that reads the store on each write, the
    /// whole timetable included, whether or not the value moved.
    private func setIfChanged<Value: Equatable>(
        _ keyPath: ReferenceWritableKeyPath<NativeScheduleStore, Value>, _ value: Value
    ) {
        if self[keyPath: keyPath] != value { self[keyPath: keyPath] = value }
    }

    /// Hands the snapshot to the Watch and the Live Activity. While weeks are
    /// being paged (`commitWeekSelection`) this waits until the paging stops
    /// and passes on only the last one, so their work never lands between two
    /// swipes; otherwise it happens at once.
    private func publishSnapshot(_ snapshot: NativeScheduleSnapshot) {
        pendingSnapshotPublish?.cancel()
        pendingSnapshotPublish = nil
        // The same snapshot again (a cached week painted twice) has nothing new for them.
        guard snapshot != deliveredSnapshot else { return }
        guard deferSnapshotPublish else {
            deliverSnapshot(snapshot)
            return
        }
        pendingSnapshotPublish = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 700_000_000)
            guard let self, !Task.isCancelled else { return }
            self.pendingSnapshotPublish = nil
            self.deliverSnapshot(snapshot)
        }
    }

    private func deliverSnapshot(_ snapshot: NativeScheduleSnapshot) {
        deliveredSnapshot = snapshot
        onWatchSnapshot?(snapshot)
        #if os(iOS) && canImport(ActivityKit)
        if #available(iOS 17.0, *) {
            NativeLiveActivityController.shared.accept(snapshot)
        }
        #endif
    }

    private func handle(_ error: Error, for key: CacheKey) {
        let storeError = normalize(error)
        if case .unauthorized(let message) = storeError {
            discardUnauthorizedData()
            if result != nil {
                // Keep a usable cached grid while the education session is
                // repaired. A banner can describe the stale state without
                // replacing the grid with a login screen.
                errorMessage = nil
                state = .stale
            } else {
                errorMessage = message
                state = .unauthorized
            }
            return
        }
        if let cached = cachedEntry(for: key) {
            apply(
                cached.snapshot,
                state: .stale,
                requestedSemester: key.semester.trimmedNonEmpty,
                requestedWeek: key.week.trimmedNonEmpty,
                key: key
            )
            errorMessage = storeError.localizedDescription
            return
        }
        if let displayedKey,
           displayedKey.semester != key.semester,
           result != nil {
            // The server can answer an old/unsupported semester with the
            // current semester. Restore the visible selection and leave the
            // timetable usable so the user can choose another term.
            selectedSemester = displayedKey.semester
            if !displayedKey.week.isEmpty, displayedKey.week != "*" {
                selectedWeek = displayedKey.week
            } else if let result {
                selectedWeek = firstUsableWeek(in: result) ?? selectedWeek
            }
            let mismatchMessage = storeError.localizedDescription.contains("其他学期")
                || storeError.localizedDescription.contains("学期与请求")
                || storeError.localizedDescription.contains("不一致")
            let message = mismatchMessage
                ? "这个学期暂时没有可用课表，请重新选择其他学期。"
                : storeError.localizedDescription
            errorMessage = message
            state = .stale
            return
        }
        clearDisplayedData()
        errorMessage = storeError.localizedDescription
        state = .failed
    }

    /// An expired 教务 authorization is not a sign-out: while the same web
    /// session is still signed in, the timetable stays visible under a banner.
    /// Anything else clears it, the archive included.
    private func discardUnauthorizedData() {
        // A JWXT 401 is recoverable and the last successful timetable remains
        // safe to display while the site session is intact. The explicit
        // `handleAuthChanged(account: "")` path is reserved for a site-account
        // logout; an education request must never delete the phone or Watch
        // cache just because its authorization has expired.
        ensureLatestSnapshot()
        if result != nil, sessionFingerprint != nil { discardIfSessionChanged() }
    }

    private func retainVisibleSchedule(for snapshot: NativeScheduleSnapshot) -> Bool {
        guard result != nil else { return false }
        let incoming = snapshot.auth.account?.trimmedNonEmpty
        if let incoming {
            guard !incoming.isEmpty else { return false }
            if accountKey.isEmpty { accountKey = incoming }
            guard incoming == accountKey else { return false }
        }
        // Compatibility with older bridges that omit the account fingerprint.
        // Site-account changes are delivered through handleAuthChanged, so an
        // education-only authorization failure can retain the visible result
        // without waiting for the cookie fingerprint task to finish.
        ensureLatestSnapshot()
        if sessionFingerprint != nil { discardIfSessionChanged() }
        return true
    }

    /// Makes the Watch handoff resilient to a fast JWXT expiry or a legacy
    /// payload that populated `result` before `latestSnapshot` was introduced.
    public func snapshotForWatch() -> NativeScheduleSnapshot? {
        ensureLatestSnapshot()
        return latestSnapshot
    }

    private func ensureLatestSnapshot() {
        guard latestSnapshot == nil, let result else { return }
        latestSnapshot = NativeScheduleSnapshot(
            source: source ?? result.source ?? .cache,
            fetchedAt: lastUpdatedAt ?? .now,
            data: result,
            calendar: calendar,
            auth: NativeScheduleAuth(
                authenticated: true,
                identity: result.source == .graduate ? "graduate" : "undergraduate",
                account: accountKey
            )
        )
    }

    /// Clears every account-scoped byte unless the signed-in web session is
    /// still the one the displayed timetable was loaded for.
    private func discardIfSessionChanged() {
        // Without a way to read the session there is nothing to prove, so the
        // conservative path wins and every account-scoped byte goes.
        guard let sessionFingerprint else {
            archive?.removeAll()
            reset()
            return
        }
        let expected = sessionKey
        sessionCheckGeneration += 1
        let checkGeneration = sessionCheckGeneration
        Task { @MainActor [weak self] in
            guard let self else { return }
            let session = await sessionFingerprint() ?? ""
            guard checkGeneration == self.sessionCheckGeneration else { return }
            if !session.isEmpty {
                if expected.isEmpty {
                    // The cookie store can be populated a moment after the
                    // initial empty auth report. Learn it and keep the cache;
                    // a later account fingerprint still handles account swaps.
                    self.sessionKey = session
                    return
                }
                if session == expected { return }
            } else if expected.isEmpty {
                // Cookie storage can briefly report no value while WebKit is
                // restoring the page. Without a previously known session we
                // cannot prove a logout, so leave the visible/cache snapshot
                // intact and let the next auth report settle it.
                return
            }
            self.archive?.removeAll()
            self.reset()
            // Resetting supersedes whatever the shell just started, so the
            // timetable must never be left empty with nothing in flight.
            if self.loader != nil { await self.load(force: true) }
        }
    }

    private func clearLoadedData() {
        cache.removeAll(keepingCapacity: false)
        clearDisplayedData()
    }

    private func clearDisplayedData() {
        result = nil
        calendar = nil
        source = nil
        lastUpdatedAt = nil
        displayedKey = nil
    }

    private func normalize(_ error: Error) -> NativeScheduleStoreError {
        if let error = error as? NativeScheduleStoreError { return error }
        if error is DecodingError { return .invalidResponse }
        return .server(error.localizedDescription)
    }

    private func cachedEntry(for key: CacheKey) -> CacheEntry? {
        cache[CacheKey(semester: key.semester, week: "*")] ?? cache[key]
    }

    private struct CacheKey: Hashable {
        let semester: String
        let week: String
    }

    private struct CacheEntry {
        let snapshot: NativeScheduleSnapshot
        let storedAt: Date

        init(snapshot: NativeScheduleSnapshot, storedAt: Date = .now) {
            self.snapshot = snapshot
            self.storedAt = storedAt
        }

        func isFresh(at date: Date, lifetime: TimeInterval) -> Bool {
            guard lifetime > 0 else { return false }
            let timestamp = snapshot.fetchedAt ?? storedAt
            return date.timeIntervalSince(timestamp) <= lifetime
        }
    }
}

// MARK: - WKWebView loader

/// Convenience loader for the native shell. The web app owns authentication;
/// this class only asks the existing WKWebView to execute the bridge function.
@MainActor
public final class NativeScheduleWebViewLoader {
    private weak var webView: WKWebView?

    public init(webView: WKWebView) {
        self.webView = webView
    }

    /// A non-reversible fingerprint of the signed-in web session cookie. It
    /// changes on sign-out and on a different account's sign-in, and the raw
    /// value never leaves the cookie store.
    public func sessionFingerprint() async -> String? {
        guard let webView else { return nil }
        let cookies = await webView.configuration.websiteDataStore.httpCookieStore.allCookies()
        guard let value = cookies.first(where: {
            $0.name == "__Host-cpu-session" || $0.name == "cpu-session"
        })?.value, value.count >= 16 else { return nil }
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in Array(value.utf8) {
            hash = (hash ^ UInt64(byte)) &* 0x0000_0100_0000_01b3
        }
        return "s" + String(hash, radix: 16)
    }

    public func prioritize(semester: String, week: String) {
        guard !semester.isEmpty, !week.isEmpty, let webView else { return }
        Task { @MainActor in
            _ = try? await webView.callAsyncJavaScript(
                "window.CPUTimeNativeSchedulePrioritize?.(semester, week);",
                arguments: ["semester": semester, "week": week], in: nil, contentWorld: .page
            )
        }
    }

    public func load(_ request: NativeScheduleRequest) async throws -> NativeScheduleSnapshot {
        let functionBody = """
        const fetchSchedule = window.CPUTimeNativeScheduleFetch;
        const loadSchedule = window.CPUTimeNative?.loadSchedule;
        if (typeof fetchSchedule !== 'function' && typeof loadSchedule !== 'function') {
          return '__cpuScheduleBridgeStarting__';
        }
        const value = typeof fetchSchedule === 'function'
          ? await fetchSchedule(semester || null, week || null, Boolean(force), Boolean(background))
          : await loadSchedule({semester: semester || null, week: week || null, force: Boolean(force), background: Boolean(background)});
        return typeof value === 'string' ? value : JSON.stringify(value);
        """
        // Archive restoration and a foreground change check can precede the
        // first page's bridgeReady event. Re-enter WebKit until the actual
        // fetch method exists, including across the initial document load.
        // A fixed sleep or a single ready flag cannot establish that.
        let deadline = ProcessInfo.processInfo.systemUptime + 12
        while true {
            try Task.checkCancellation()
            guard let webView else { throw NativeScheduleStoreError.webViewUnavailable }
            do {
                let rawValue = try await webView.callAsyncJavaScript(
                    functionBody,
                    arguments: [
                        "semester": request.semester ?? "",
                        "week": request.week ?? "",
                        "force": request.force,
                        "background": request.background
                    ],
                    in: nil,
                    contentWorld: .page
                )
                try Task.checkCancellation()
                guard let raw = rawValue as? String else {
                    throw NativeScheduleStoreError.invalidResponse
                }
                if raw != "__cpuScheduleBridgeStarting__" {
                    guard let data = raw.data(using: .utf8),
                          let snapshot = try? JSONDecoder.nativeScheduleDecoder.decode(NativeScheduleSnapshot.self, from: data) else {
                        throw NativeScheduleStoreError.invalidResponse
                    }
                    return snapshot
                }
            } catch {
                try Task.checkCancellation()
                let failure = error as NSError
                let completionWasLost = failure.code == WKError.javaScriptExceptionOccurred.rawValue
                    && (failure.userInfo["WKJavaScriptExceptionMessage"] as? String)
                        == "Completion handler for function call is no longer reachable"
                // Navigation can invalidate the frame between the readiness
                // check and its JavaScript call. Service/auth errors returned
                // by a working bridge are real answers and are never replayed.
                guard failure.domain == WKError.errorDomain,
                      webView.isLoading || completionWasLost
                        || failure.code == WKError.javaScriptInvalidFrameTarget.rawValue else { throw error }
            }
            guard ProcessInfo.processInfo.systemUptime < deadline else { throw NativeScheduleStoreError.bridgeUnavailable }
            try await Task.sleep(nanoseconds: 125_000_000)
        }
    }

    public func loadEdits(semester: String) async throws -> NativeScheduleEditState {
        guard let webView else { throw NativeScheduleStoreError.webViewUnavailable }
        let raw = try await webView.callAsyncJavaScript("""
        try {
          const cookie = (name) => {
            const part = document.cookie.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='));
            return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
          };
          const stores = document.getElementById('app')?.__vue_app__?.config?.globalProperties?.$pinia?._s;
          const auth = stores?.get('auth');
          const jwxt = stores?.get('jwxt');
          const headers = {
            'X-CPU-Auth-Mode': 'cookie', 'X-CPU-Client': 'ios',
            'X-CSRF-Token': cookie('__Host-cpu-csrf') || cookie('cpu-csrf')
          };
          if (jwxt?.token && jwxt.token !== '__cpu_jwxt_cookie_session__') headers['X-Jwxt-Token'] = String(jwxt.token);
          if (auth?.token && auth.token !== '__cpu_cookie_session__') headers.Authorization = 'Bearer ' + String(auth.token);
          const response = await fetch('/api/jwxt/schedule-edits?semester=' + encodeURIComponent(semester), {
            credentials: 'same-origin', headers
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok || (typeof body.code === 'number' && body.code !== 0)) {
            return JSON.stringify({__cpuError: body.message || '课表编辑读取失败'});
          }
          const payload = typeof body.code === 'number' ? body.data : body;
          return JSON.stringify(payload?.edits || {hidden: [], custom: []});
        } catch (error) {
          return JSON.stringify({__cpuError: error?.message || '课表编辑读取失败'});
        }
        """, arguments: ["semester": semester], in: nil, contentWorld: .page)
        let data = try bridgeData(from: raw)
        return try JSONDecoder.nativeScheduleDecoder.decode(NativeScheduleEditState.self, from: data)
    }

    public func saveEdits(_ edits: NativeScheduleEditState, semester: String, week: String) async throws -> NativeScheduleSnapshot {
        guard let webView else { throw NativeScheduleStoreError.webViewUnavailable }
        let editsData = try JSONEncoder().encode(edits)
        guard let payload = String(data: editsData, encoding: .utf8) else { throw NativeScheduleStoreError.invalidResponse }
        let raw = try await webView.callAsyncJavaScript("""
        try {
          const cookie = (name) => {
            const part = document.cookie.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='));
            return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
          };
          const stores = document.getElementById('app')?.__vue_app__?.config?.globalProperties?.$pinia?._s;
          const auth = stores?.get('auth');
          const jwxt = stores?.get('jwxt');
          const headers = {
            'Content-Type': 'application/json', 'X-CPU-Auth-Mode': 'cookie',
            'X-CPU-Client': 'ios',
            'X-CSRF-Token': cookie('__Host-cpu-csrf') || cookie('cpu-csrf')
          };
          if (jwxt?.token && jwxt.token !== '__cpu_jwxt_cookie_session__') headers['X-Jwxt-Token'] = String(jwxt.token);
          if (auth?.token && auth.token !== '__cpu_cookie_session__') headers.Authorization = 'Bearer ' + String(auth.token);
          const response = await fetch('/api/jwxt/schedule-edits', {
            method: 'PUT', credentials: 'same-origin', headers,
            body: JSON.stringify({semester, edits: JSON.parse(editsJSON)})
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok || (typeof body.code === 'number' && body.code !== 0)) {
            return JSON.stringify({__cpuError: body.message || '课表编辑保存失败'});
          }
          const fetchSchedule = window.CPUTimeNativeScheduleFetch || window.CPUTimeNative?.loadSchedule;
          if (typeof fetchSchedule !== 'function') {
            return JSON.stringify({__cpuError: '课表刷新桥接尚未准备好，请稍后重试'});
          }
          const value = window.CPUTimeNativeScheduleFetch
            ? await fetchSchedule(semester || null, week || null, true)
            : await fetchSchedule({semester: semester || null, week: week || null, force: true});
          return typeof value === 'string' ? value : JSON.stringify(value);
        } catch (error) {
          return JSON.stringify({__cpuError: error?.message || '课表编辑保存失败'});
        }
        """, arguments: ["semester": semester, "week": week, "editsJSON": payload], in: nil, contentWorld: .page)
        let snapshotData = try bridgeData(from: raw)
        return try JSONDecoder.nativeScheduleDecoder.decode(NativeScheduleSnapshot.self, from: snapshotData)
    }

    /// One authenticated JSON request to the site API through the signed-in
    /// web session, the same way the schedule edits travel. `path` starts
    /// after `/api`. Returns the `data` member of the site's response envelope.
    public func api(method: String, path: String, body: Data? = nil) async throws -> Data {
        guard let webView else { throw NativeScheduleStoreError.webViewUnavailable }
        let raw = try await webView.callAsyncJavaScript("""
        try {
          const cookie = (name) => {
            const part = document.cookie.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='));
            return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
          };
          const stores = document.getElementById('app')?.__vue_app__?.config?.globalProperties?.$pinia?._s;
          const auth = stores?.get('auth');
          const headers = {
            'X-CPU-Auth-Mode': 'cookie', 'X-CPU-Client': 'ios',
            'X-CSRF-Token': cookie('__Host-cpu-csrf') || cookie('cpu-csrf')
          };
          if (auth?.token && auth.token !== '__cpu_cookie_session__') headers.Authorization = 'Bearer ' + String(auth.token);
          // Never from the HTTP cache: a share that was just updated or
          // withdrawn must not come back as it was a minute ago.
          const init = { method, credentials: 'same-origin', headers, cache: 'no-store' };
          if (bodyJSON) { headers['Content-Type'] = 'application/json'; init.body = bodyJSON; }
          const response = await fetch('/api' + path, init);
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || (typeof payload.code === 'number' && payload.code !== 0)) {
            return JSON.stringify({__cpuError: payload.message || '请求失败，请稍后再试', __cpuStatus: response.status});
          }
          return JSON.stringify((typeof payload.code === 'number' ? payload.data : payload) ?? {});
        } catch (error) {
          return JSON.stringify({__cpuError: error?.message || '网络请求失败', __cpuStatus: 0});
        }
        """, arguments: [
            "method": method, "path": path,
            "bodyJSON": body.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        ], in: nil, contentWorld: .page)
        guard let text = raw as? String, let data = text.data(using: .utf8) else {
            throw NativeScheduleStoreError.invalidResponse
        }
        if let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let message = (object["__cpuError"] as? String)?.trimmedNonEmpty {
            throw NativeScheduleAPIError(status: (object["__cpuStatus"] as? NSNumber)?.intValue ?? 0, message: message)
        }
        return data
    }

    /// The signed-in user's site nickname, for naming a share they publish.
    public func sessionNickname() async -> String? {
        guard let webView else { return nil }
        let raw = try? await webView.callAsyncJavaScript("""
        const stores = document.getElementById('app')?.__vue_app__?.config?.globalProperties?.$pinia?._s;
        return String(stores?.get('auth')?.user?.nickname || '');
        """, arguments: [:], in: nil, contentWorld: .page)
        return (raw as? String)?.trimmedNonEmpty
    }

    /// One request to the page's 日程 bridge `CPUTimeNativeAgenda`
    /// (web/src/utils/nativeAgendaBridge.ts), answered as its JSON. A site
    /// without the bridge answers `{"missing":true}`; nil when the page did not answer.
    public func agenda(_ requestJSON: String) async -> String? {
        guard let webView else { return nil }
        let raw = try? await webView.callAsyncJavaScript("""
        if (typeof window.CPUTimeNativeAgenda !== 'function') return JSON.stringify({missing: true});
        return JSON.stringify(await window.CPUTimeNativeAgenda(JSON.parse(requestJSON)));
        """, arguments: ["requestJSON": requestJSON], in: nil, contentWorld: .page)
        return raw as? String
    }

    /// One request to the page's 考试安排 bridge `CPUTimeNativeExams`
    /// (web/src/utils/nativeExamsBridge.ts), answered as its JSON. A site without the bridge
    /// answers `{"missing":true}`; nil when the page did not answer.
    public func exams(_ requestJSON: String) async -> String? {
        guard let webView else { return nil }
        let raw = try? await webView.callAsyncJavaScript("""
        if (typeof window.CPUTimeNativeExams !== 'function') return JSON.stringify({missing: true});
        return JSON.stringify(await window.CPUTimeNativeExams(JSON.parse(requestJSON)));
        """, arguments: ["requestJSON": requestJSON], in: nil, contentWorld: .page)
        return raw as? String
    }

    private func bridgeData(from rawValue: Any?) throws -> Data {
        guard let raw = rawValue as? String, let data = raw.data(using: .utf8) else {
            throw NativeScheduleStoreError.invalidResponse
        }
        if let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let message = object["__cpuError"] as? String,
           let trimmed = message.trimmedNonEmpty {
            throw NativeScheduleStoreError.server(trimmed)
        }
        return data
    }
}

/// A site API request that the server answered with an error. `status` is the
/// HTTP status, or 0 when the request never got an answer.
public struct NativeScheduleAPIError: LocalizedError, Equatable, Sendable {
    public let status: Int
    public let message: String

    public init(status: Int, message: String) {
        self.status = status
        self.message = message
    }

    public var errorDescription: String? { message }
}

// MARK: - Codable compatibility helpers

extension String {
    nonisolated var trimmedNonEmpty: String? {
        let value = trimmingCharacters(in: .whitespacesAndNewlines)
        return value.isEmpty ? nil : value
    }
}

private extension KeyedDecodingContainer {
    func decodeFlexibleString(forKey key: Key) throws -> String? {
        if let value = try? decodeIfPresent(String.self, forKey: key) { return value }
        if let value = try? decodeIfPresent(Int.self, forKey: key) { return String(value) }
        if let value = try? decodeIfPresent(Double.self, forKey: key) { return String(Int(value)) }
        return nil
    }

    func decodeFlexibleInt(forKey key: Key) throws -> Int? {
        if let value = try? decodeIfPresent(Int.self, forKey: key) { return value }
        if let value = try? decodeIfPresent(String.self, forKey: key) { return Int(value.trimmedNonEmpty ?? "") }
        if let value = try? decodeIfPresent(Double.self, forKey: key) { return Int(value) }
        return nil
    }

    func decodeFlexibleBool(forKey key: Key) -> Bool? {
        if let value = try? decodeIfPresent(Bool.self, forKey: key) { return value }
        if let value = try? decodeIfPresent(String.self, forKey: key) {
            switch value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
            case "1", "true", "yes", "y", "是": return true
            case "0", "false", "no", "n", "否": return false
            default: return nil
            }
        }
        if let value = try? decodeIfPresent(Int.self, forKey: key) { return value != 0 }
        return nil
    }

    func decodeFlexibleIntArray(forKey key: Key) throws -> [Int] {
        if let values = try? decodeIfPresent([Int].self, forKey: key) { return values }
        if let values = try? decodeIfPresent([String].self, forKey: key) {
            return values.compactMap { Int($0.trimmingCharacters(in: .whitespacesAndNewlines)) }
        }
        if let value = try? decodeIfPresent(String.self, forKey: key) {
            return value
                .split { ",，、;； ".contains($0) }
                .compactMap { Int($0) }
        }
        return []
    }

    func decodeFlexibleDate(forKey key: Key) throws -> Date? {
        if let value = try? decodeIfPresent(Double.self, forKey: key) {
            return Date(timeIntervalSince1970: value > 10_000_000_000 ? value / 1000 : value)
        }
        if let value = try? decodeIfPresent(String.self, forKey: key) {
            if let numeric = Double(value) {
                return Date(timeIntervalSince1970: numeric > 10_000_000_000 ? numeric / 1000 : numeric)
            }
            return ISO8601DateFormatter().date(from: value)
        }
        return nil
    }
}

private extension JSONDecoder {
    static var nativeScheduleDecoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }
}

private extension JSONEncoder {
    static var nativeScheduleEncoder: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }
}

/// 调休 for one date: `nil` on a day off, the day being made up on a make-up
/// day, the date's own weekday and week otherwise. The week of the day being
/// made up comes from the calendar's own week rows, so the timetable, the
/// widgets, Live Activities and the Watch snapshot never disagree about it.
/// Lives beside the calendar because the Watch package compiles this file too.
enum ScheduleMakeupRules {
    static func resolvedDay(
        date: String,
        day: Int,
        week: Int,
        calendar: NativeScheduleCalendar
    ) -> (day: Int, week: Int)? {
        guard let adjustment = calendar.adjustments.first(where: { $0.date == date }) else { return (day, week) }
        if adjustment.kind == "off" { return nil }
        if adjustment.kind == "swap" {
            guard let source = adjustment.source,
                  let sourceWeek = calendar.weeks.first(where: { $0.days.contains(source) }),
                  let sourceDay = weekday(of: source) else { return nil }
            return (sourceDay, sourceWeek.week)
        }
        return (day, week)
    }

    /// Monday is 1, Sunday is 7.
    private static func weekday(of date: String) -> Int? {
        let calendar = weekdayFormatter.calendar!
        let formatter = weekdayFormatter
        guard let value = formatter.date(from: date), formatter.string(from: value) == date else { return nil }
        let weekday = calendar.component(.weekday, from: value)
        return weekday == 1 ? 7 : weekday - 1
    }

    private static let weekdayFormatter: DateFormatter = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
}
