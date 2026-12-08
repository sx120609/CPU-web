import Foundation
import CryptoKit

/// One source of truth for the property-list protocol carried by
/// WatchConnectivity. Keeping keys and message kinds here prevents the phone,
/// Watch and tests from silently drifting apart.
nonisolated enum ScheduleWireProtocol {
    static let schemaVersion = 1

    enum Key {
        static let schemaVersion = "schemaVersion"
        static let messageType = "messageType"
        static let schedule = "schedule"
        static let status = "status"
        static let snapshotID = "snapshotID"
        static let receivedAt = "receivedAt"
        static let accepted = "accepted"
        /// 日程: the encoded `WatchAgenda`, and the three parts of one tick.
        static let agenda = "agenda"
        static let itemID = "itemID"
        static let date = "date"
        static let done = "done"
    }

    enum MessageType {
        static let snapshot = "schedule.snapshot"
        static let refresh = "schedule.refresh"
        static let receipt = "schedule.receipt"
        /// 日程, both queued with `transferUserInfo`: the phone's list, and a tick made on the watch.
        static let agendaList = "agenda.list"
        static let agendaTick = "agenda.tick"
    }
}

nonisolated enum ScheduleFailure: String, Error, LocalizedError, Codable {
    case invalidData, unsupportedVersion, storage, unavailable, notActivated, notPaired
    case notInstalled, loginRequired, awaitingFirstSync, syncFailed, sourceUnavailable

    var errorDescription: String? {
        switch self {
        case .invalidData: return "课表数据无效，已保留上次课表。"
        case .unsupportedVersion: return "课表版本不受支持，请更新两端 App。"
        case .storage: return "无法读取或保存课表缓存，请稍后重试。"
        case .unavailable: return "设备暂时不可达，连接恢复后将同步最新课表。"
        case .notActivated: return "正在连接 Apple Watch，请稍后重试。"
        case .notPaired: return "尚未检测到已配对的 Apple Watch。"
        case .notInstalled: return "请在配对设备上安装药大拾间 App。"
        case .loginRequired: return "请先在 iPhone 打开教务页面并完成登录授权。"
        case .awaitingFirstSync: return "尚未收到首次课表，请在 iPhone 中打开课表并同步。"
        case .syncFailed: return "同步失败，已保留上次课表，请重试。"
        case .sourceUnavailable: return "暂时无法获取完整课表或校历，请在 iPhone 打开课表后重试。"
        }
    }
}

nonisolated struct WatchCourse: Codable, Equatable, Identifiable {
    let id: String
    let name: String
    let teacher: String?
    let room: String?
    let campus: String?
    let weekday: Int
    let startPeriod: Int
    let endPeriod: Int
    let startTime: String
    let endTime: String
    let weeks: [Int]
}

nonisolated struct SchedulePeriod: Codable, Equatable, Identifiable {
    let number: Int
    let startTime: String
    let endTime: String
    var id: Int { number }
}

nonisolated struct ScheduleSemester: Codable, Equatable {
    let id: String
    /// Monday of teaching week 1, derived from the existing calendar, never guessed.
    let startDate: String
    let endDate: String
    let weekCount: Int
}

nonisolated struct ScheduleCourseOccurrence: Equatable {
    let course: WatchCourse
    let date: Date
}

/// One date as the phone resolved it, sent when the weekly pattern cannot say
/// it all: the school calendar has a note for the day (放假, 调休补课), or one
/// of its classes keeps clock times of its own.
nonisolated struct ScheduleDatedDay: Codable, Equatable {
    /// "yyyy-MM-dd" in the envelope's time zone.
    let date: String
    let note: String?
    /// Every class held that day. `weekday` and `weeks` name the date itself.
    let courses: [WatchCourse]
}

/// How the phone shows the classes, for the Watch and its complications to
/// follow. Every part is optional: a part a Watch app does not know is
/// dropped, and one a phone app does not send falls back to the Watch's own.
nonisolated struct ScheduleWatchAppearance: Codable, Equatable {
    /// The colour of each course name in the phone's timetable, as 0xRRGGBB,
    /// already resolved for a dark surface. The phone alone knows its palette.
    var tints: [String: Int]? = nil
    /// The fields the complications show, as set for the widgets on the phone.
    var display: WatchWidgetDisplayOptions? = nil
    /// The timetable's style as the phone stores it (`classic`, `minimal`,
    /// `grid`, `table`, `paper`, `board`). The Watch takes its typeface from it.
    var style: String? = nil

    /// Red, green and blue, each 0 to 1, of the colour sent for a course.
    func tint(named name: String) -> (red: Double, green: Double, blue: Double)? {
        guard let value = tints?[name] else { return nil }
        return (Double((value >> 16) & 255) / 255, Double((value >> 8) & 255) / 255, Double(value & 255) / 255)
    }

    /// A snapshot of some weeks only brings the colours of those weeks'
    /// courses: the courses kept from the other weeks keep theirs.
    func keepingTints(from existing: ScheduleWatchAppearance?, for names: Set<String>) -> ScheduleWatchAppearance {
        var value = self
        let merged = (existing?.tints ?? [:]).merging(tints ?? [:]) { $1 }.filter { names.contains($0.key) }
        value.tints = merged.isEmpty ? nil : merged
        return value
    }
}

nonisolated struct ScheduleEnvelope: Codable, Equatable {
    static let currentVersion = ScheduleWireProtocol.schemaVersion
    /// The most a snapshot may weigh, in a file transfer or in the cache.
    static let maximumBytes = 1024 * 1024
    /// A larger snapshot does not ride in the WatchConnectivity application
    /// context; it is sent as a file.
    static let contextBytes = 48_000
    /// What a Watch app from before dated days agrees to decode. Leaves room
    /// for WCApplicationContext property-list overhead.
    static let legacyMaximumBytes = 60 * 1024
    static let staleInterval: TimeInterval = 24 * 60 * 60

    let schemaVersion: Int
    let messageType: String
    let generatedAt: Date
    let semester: ScheduleSemester
    let timezone: String
    let currentWeek: Int
    /// Only these weeks are known, including explicitly empty weeks.
    let coveredWeeks: [Int]
    /// The authoritative school-day slots supplied by the existing web schedule.
    /// Optional so a pre-upgrade cache can still be read until the next sync.
    let periods: [SchedulePeriod]?
    let courses: [WatchCourse]
    /// The dates the weekly pattern alone gets wrong or has more to say
    /// about, resolved on the phone. Nil from a phone app that predates them;
    /// the pattern then answers for every date.
    var days: [ScheduleDatedDay]? = nil
    /// Nil from a phone app that predates it; the Watch then shows every
    /// field in colours of its own.
    var appearance: ScheduleWatchAppearance? = nil

    static func decode(_ data: Data) throws -> Self {
        guard data.count <= maximumBytes else { throw ScheduleFailure.invalidData }
        struct Header: Decodable { let schemaVersion: Int; let messageType: String }
        do {
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .millisecondsSince1970
            let header = try decoder.decode(Header.self, from: data)
            guard header.schemaVersion == currentVersion,
                  header.messageType == ScheduleWireProtocol.MessageType.snapshot else {
                throw ScheduleFailure.unsupportedVersion
            }
            let value = try decoder.decode(Self.self, from: data)
            try value.validate()
            return value
        } catch let error as ScheduleFailure { throw error }
        catch { throw ScheduleFailure.invalidData }
    }

    func encoded() throws -> Data {
        try validate()
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .millisecondsSince1970
        encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(self)
        guard data.count <= Self.maximumBytes else { throw ScheduleFailure.invalidData }
        return data
    }

    func fingerprint() throws -> String {
        SHA256.hash(data: try encoded()).map { String(format: "%02x", $0) }.joined()
    }

    func validate(now: Date = .now) throws {
        guard schemaVersion == Self.currentVersion,
              messageType == ScheduleWireProtocol.MessageType.snapshot else {
            throw ScheduleFailure.unsupportedVersion
        }
        guard TimeZone(identifier: timezone) != nil,
              (1...64).contains(semester.weekCount),
              Self.validText(semester.id, maximum: 120),
              let start = date(semester.startDate), let end = date(semester.endDate), end >= start,
              calendar.component(.weekday, from: start) == 2,
              calendar.dateComponents([.day], from: start, to: end).day == semester.weekCount * 7 - 1,
              generatedAt.timeIntervalSince1970 > 0, generatedAt <= now.addingTimeInterval(300),
              currentWeek == week(on: generatedAt),
              !coveredWeeks.isEmpty, coveredWeeks == Array(Set(coveredWeeks)).sorted(),
              coveredWeeks.allSatisfy({ (1...semester.weekCount).contains($0) }),
              courses.count <= 500, Set(courses.map(\.id)).count == courses.count else {
            throw ScheduleFailure.invalidData
        }
        if let periods {
            guard !periods.isEmpty, periods.count <= 32,
                  periods.map(\.number) == Array(Set(periods.map(\.number))).sorted(),
                  periods.allSatisfy({ (1...32).contains($0.number)
                      && Self.minutes($0.startTime) != nil
                      && (Self.minutes($0.endTime) ?? 0) > (Self.minutes($0.startTime) ?? 0) }),
                  zip(periods, periods.dropFirst()).allSatisfy({
                      (Self.minutes($0.endTime) ?? 0) <= (Self.minutes($1.startTime) ?? 0)
                  }) else {
                throw ScheduleFailure.invalidData
            }
        }
        for course in courses {
            guard Self.validText(course.id, maximum: 128), Self.validText(course.name, maximum: 200),
                  [course.teacher, course.room, course.campus].allSatisfy({ $0 == nil || Self.validText($0!, maximum: 200, allowEmpty: true) }),
                  (1...7).contains(course.weekday), (1...32).contains(course.startPeriod),
                  (course.startPeriod...32).contains(course.endPeriod),
                  let start = Self.minutes(course.startTime), let end = Self.minutes(course.endTime), end > start,
                  !course.weeks.isEmpty, course.weeks == Array(Set(course.weeks)).sorted(),
                  course.weeks.allSatisfy({ coveredWeeks.contains($0) }) else {
                throw ScheduleFailure.invalidData
            }
            if let periods {
                let numbers = Set(periods.map(\.number))
                guard let start = periods.first(where: { $0.number == course.startPeriod }),
                      let end = periods.first(where: { $0.number == course.endPeriod }),
                      (course.startPeriod...course.endPeriod).allSatisfy(numbers.contains),
                      start.startTime == course.startTime, end.endTime == course.endTime else {
                    throw ScheduleFailure.invalidData
                }
            }
        }
        try validateDays(semesterStart: start)
        if let tints = appearance?.tints {
            guard tints.count <= 500, tints.allSatisfy({
                Self.validText($0.key, maximum: 200) && (0...0xFFFFFF).contains($0.value)
            }) else { throw ScheduleFailure.invalidData }
        }
    }

    private func validateDays(semesterStart: Date) throws {
        guard let days else { return }
        guard days.count <= semester.weekCount * 7,
              days.map(\.date) == Array(Set(days.map(\.date))).sorted() else {
            throw ScheduleFailure.invalidData
        }
        let calendar = calendar
        let formatter = Self.dayFormatter(calendar)
        let numbers = periods.map { Set($0.map(\.number)) }
        for day in days {
            guard let date = formatter.date(from: day.date), formatter.string(from: date) == day.date,
                  let offset = calendar.dateComponents([.day], from: semesterStart, to: date).day,
                  (0..<semester.weekCount * 7).contains(offset),
                  coveredWeeks.contains(offset / 7 + 1),
                  day.note == nil || Self.validText(day.note!, maximum: 200),
                  day.courses.count <= 64, Set(day.courses.map(\.id)).count == day.courses.count else {
                throw ScheduleFailure.invalidData
            }
            for course in day.courses {
                // Unlike the pattern, a dated class may keep clock times of
                // its own; they only have to be a real span of the day.
                guard Self.validText(course.id, maximum: 128), Self.validText(course.name, maximum: 200),
                      [course.teacher, course.room, course.campus].allSatisfy({ $0 == nil || Self.validText($0!, maximum: 200, allowEmpty: true) }),
                      course.weekday == offset % 7 + 1, course.weeks == [offset / 7 + 1],
                      (1...32).contains(course.startPeriod), (course.startPeriod...32).contains(course.endPeriod),
                      numbers.map({ (course.startPeriod...course.endPeriod).allSatisfy($0.contains) }) ?? true,
                      let start = Self.minutes(course.startTime), let end = Self.minutes(course.endTime), end > start else {
                    throw ScheduleFailure.invalidData
                }
            }
        }
    }

    /// The snapshot as a Watch app from before dated days keeps it: that
    /// decoder drops the fields it does not know.
    func legacy() -> ScheduleEnvelope {
        var value = self
        value.days = nil
        value.appearance = nil
        return value
    }

    /// The same classes on the same dates, shown the same way, whenever the
    /// two were fetched.
    func sameTimetable(as other: ScheduleEnvelope) -> Bool {
        semester == other.semester && timezone == other.timezone && coveredWeeks == other.coveredWeeks
            && periods == other.periods && courses == other.courses && days == other.days
            && appearance == other.appearance
    }

    /// New snapshots carry every authoritative slot. For a pre-upgrade cache,
    /// reconstruct only the occupied period numbers without inventing times.
    var displayPeriods: [SchedulePeriod] {
        if let periods, !periods.isEmpty { return periods }
        guard let last = courses.map(\.endPeriod).max(), last > 0 else { return [] }
        return (1...last).map { number in
            SchedulePeriod(
                number: number,
                startTime: courses.first(where: { $0.startPeriod == number })?.startTime ?? "",
                endTime: courses.first(where: { $0.endPeriod == number })?.endTime ?? ""
            )
        }
    }

    private static func validText(_ value: String, maximum: Int, allowEmpty: Bool = false) -> Bool {
        (allowEmpty || !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            && value.count <= maximum && !value.unicodeScalars.contains { CharacterSet.controlCharacters.contains($0) }
    }

    var calendar: Calendar {
        var value = Calendar(identifier: .gregorian)
        value.timeZone = TimeZone(identifier: timezone) ?? TimeZone(secondsFromGMT: 0)!
        value.firstWeekday = 2
        return value
    }

    func date(_ text: String) -> Date? {
        guard text.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return nil }
        let formatter = Self.dayFormatter(calendar)
        guard let result = formatter.date(from: text), formatter.string(from: result) == text else { return nil }
        return result
    }

    private static func dayFormatter(_ calendar: Calendar) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.isLenient = false
        return formatter
    }

    func week(on date: Date) -> Int {
        Self.teachingWeek(
            at: date,
            semesterStart: semester.startDate,
            semesterEnd: semester.endDate,
            timezone: timezone
        )
    }

    static func teachingWeek(
        at date: Date,
        semesterStart: String,
        semesterEnd: String,
        timezone: String
    ) -> Int {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: timezone) ?? TimeZone(secondsFromGMT: 0)!
        calendar.firstWeekday = 2
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.isLenient = false
        guard let start = formatter.date(from: semesterStart),
              let end = formatter.date(from: semesterEnd),
              formatter.string(from: start) == semesterStart,
              formatter.string(from: end) == semesterEnd else { return 0 }
        let day = calendar.startOfDay(for: date)
        guard day >= start, day <= end else { return 0 }
        return (calendar.dateComponents([.day], from: start, to: day).day ?? 0) / 7 + 1
    }

    /// The phone's own answer for a date, when it sent one.
    func day(on date: Date) -> ScheduleDatedDay? {
        guard let days, !days.isEmpty else { return nil }
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        let text = String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
        return days.first { $0.date == text }
    }

    /// A dated day is the whole truth for its date. Every other date, and
    /// every date of a snapshot without them, follows the weekly pattern.
    func courses(on date: Date) -> [WatchCourse] {
        if let day = day(on: date) {
            return day.courses.sorted { ($0.startTime, $0.id) < ($1.startTime, $1.id) }
        }
        let week = week(on: date)
        let weekday = (calendar.component(.weekday, from: date) + 5) % 7 + 1
        return courses.filter { $0.weekday == weekday && $0.weeks.contains(week) }
            .sorted { ($0.startTime, $0.id) < ($1.startTime, $1.id) }
    }

    func currentCourse(at now: Date) -> WatchCourse? {
        let minutes = calendar.component(.hour, from: now) * 60 + calendar.component(.minute, from: now)
        return courses(on: now).first { (Self.minutes($0.startTime) ?? 0) <= minutes && minutes < (Self.minutes($0.endTime) ?? 0) }
    }

    func nextCourse(at now: Date) -> WatchCourse? {
        nextCourseOccurrence(at: now)?.course
    }

    /// Finds the next authoritative occurrence, including later days. Stop at
    /// the first uncovered week because a course there could be closer than any
    /// later cached result.
    func nextCourseOccurrence(at now: Date) -> ScheduleCourseOccurrence? {
        guard let semesterStart = date(semester.startDate), let semesterEnd = date(semester.endDate) else { return nil }
        let today = calendar.startOfDay(for: now)
        var day = max(today, semesterStart)
        guard day <= semesterEnd else { return nil }
        while day <= semesterEnd {
            let week = week(on: day)
            guard week == 0 || coveredWeeks.contains(week) else { return nil }
            let threshold = calendar.isDate(day, inSameDayAs: now)
                ? calendar.component(.hour, from: now) * 60 + calendar.component(.minute, from: now)
                : -1
            if let course = courses(on: day).first(where: { (Self.minutes($0.startTime) ?? 0) > threshold }) {
                return ScheduleCourseOccurrence(course: course, date: day)
            }
            guard let nextDay = calendar.date(byAdding: .day, value: 1, to: day) else { return nil }
            day = nextDay
        }
        return nil
    }

    /// Too old to trust without a look at the phone. A day outside the term
    /// is a holiday, not a reason of its own: a fresh snapshot stays fresh.
    func isStale(at now: Date) -> Bool {
        now.timeIntervalSince(generatedAt) > Self.staleInterval
    }

    static func minutes(_ value: String) -> Int? {
        guard value.range(of: #"^([01]\d|2[0-3]):[0-5]\d$"#, options: .regularExpression) != nil else { return nil }
        let parts = value.split(separator: ":").compactMap { Int($0) }
        return parts[0] * 60 + parts[1]
    }
}
