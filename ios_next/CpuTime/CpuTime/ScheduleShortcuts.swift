import AppIntents
import Combine
import Foundation

/// What the Shortcuts actions read: the dated timetable the app keeps in the
/// App Group for the widgets (`NativeWidgetLocalSchedule`), so a shortcut
/// answers without opening the app or reaching the network.
enum ScheduleShortcutReader {
    struct Meeting: Equatable {
        let name: String
        let location: String?
        let date: String
        /// Minutes since midnight.
        let start: Int
        let end: Int

        var timeText: String { "\(clock(start))–\(clock(end))" }
        var place: String { location.map { " · \(ScheduleClassroom.only($0))" } ?? "" }
    }

    static let zone = TimeZone(identifier: "Asia/Shanghai") ?? .current

    static func record() -> NativeWidgetLocalSchedule.Record? {
        guard let url = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: NextWidgetConfiguration.appGroup)?
            .appendingPathComponent(NativeWidgetLocalSchedule.fileName),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(NativeWidgetLocalSchedule.Record.self, from: data)
    }

    /// The meetings of one date in time order; nil when that date is not in the saved term.
    static func meetings(on date: String, in record: NativeWidgetLocalSchedule.Record) -> [Meeting]? {
        guard let day = record.days.first(where: { $0.date == date }) else { return nil }
        return day.courses.compactMap { course in
            guard let start = course.startTime.flatMap(minutes), let end = course.endTime.flatMap(minutes), end > start else { return nil }
            return Meeting(name: course.name, location: course.location?.trimmedNonEmpty, date: date, start: start, end: end)
        }
        .sorted { $0.start < $1.start }
    }

    static func minutes(_ value: String) -> Int? {
        let parts = value.split(separator: ":").compactMap { Int($0) }
        return parts.count >= 2 ? parts[0] * 60 + parts[1] : nil
    }

    static func clock(_ minutes: Int) -> String { String(format: "%02d:%02d", minutes / 60, minutes % 60) }

    static func today(_ now: Date = .now) -> (date: String, minute: Int) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: now)
        return (String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0),
                (parts.hour ?? 0) * 60 + (parts.minute ?? 0))
    }

    static func date(byAdding days: Int, to date: String) -> String? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = date.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3,
              let value = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)),
              let next = calendar.date(byAdding: .day, value: days, to: value) else { return nil }
        let out = calendar.dateComponents([.year, .month, .day], from: next)
        return String(format: "%04d-%02d-%02d", out.year ?? 0, out.month ?? 0, out.day ?? 0)
    }

    /// The class going on at `minute`, if any.
    static func current(_ meetings: [Meeting], minute: Int) -> Meeting? {
        meetings.first { $0.start <= minute && minute < $0.end }
    }

    /// The next class from `minute` on this date or on any later date of the saved term.
    static func next(after minute: Int, on date: String, in record: NativeWidgetLocalSchedule.Record) -> Meeting? {
        if let found = meetings(on: date, in: record)?.first(where: { $0.start > minute }) { return found }
        // Dates are yyyy-MM-dd, so string order is date order.
        for day in Set(record.days.map(\.date).filter { $0 > date }).sorted() {
            if let first = meetings(on: day, in: record)?.first { return first }
        }
        return nil
    }

    static func dayText(_ date: String, today: String) -> String {
        if date == today { return "今天" }
        if date == self.date(byAdding: 1, to: today) { return "明天" }
        if date == self.date(byAdding: 2, to: today) { return "后天" }
        let parts = date.split(separator: "-").compactMap { Int($0) }
        return parts.count == 3 ? "\(parts[1])月\(parts[2])日" : date
    }

    static let missing = "还没有课表。打开药大拾间登录并刷新一次课表后再试。"

    /// The saved timetable, or an error when there is none: an automation such
    /// as "in class → silent mode" must stop rather than read "no class".
    static func requireRecord() throws -> NativeWidgetLocalSchedule.Record {
        guard let record = record() else { throw ScheduleShortcutError.missing }
        return record
    }

    /// Every dated meeting of the saved term, as courses Shortcuts can read, in time order.
    @available(iOS 17.0, *)
    static func occurrences(in record: NativeWidgetLocalSchedule.Record) -> [ScheduleCourseEntity] {
        NativeScheduleSpotlight.arrangements(in: record)
            .flatMap { arrangement in arrangement.meetings.map { ScheduleCourseEntity(arrangement, meeting: $0) } }
            .sorted { ($0.startDate, $0.id) < ($1.startDate, $1.id) }
    }
}

/// Why a Shortcuts action could not answer.
enum ScheduleShortcutError: Error, LocalizedError {
    case missing
    case invalidDateRange

    var errorDescription: String? {
        switch self {
        case .missing: ScheduleShortcutReader.missing
        case .invalidDateRange: "请选择先后顺序正确、最多 31 天的日期范围。"
        }
    }
}

@available(iOS 17.0, *)
struct ScheduleNowIntent: AppIntent {
    static let title: LocalizedStringResource = "现在在上课吗"
    static let description = IntentDescription("看看现在有没有课：在上的课和几点下课，或者下一节课。")

    func perform() async throws -> some IntentResult & ReturnsValue<Bool> & ProvidesDialog {
        let record = try ScheduleShortcutReader.requireRecord()
        let now = ScheduleShortcutReader.today()
        let today = ScheduleShortcutReader.meetings(on: now.date, in: record) ?? []
        if let current = ScheduleShortcutReader.current(today, minute: now.minute) {
            let left = current.end - now.minute
            return .result(value: true, dialog: "正在上「\(current.name)」\(current.place)，\(ScheduleShortcutReader.clock(current.end)) 下课，还有 \(left) 分钟。")
        }
        if let next = ScheduleShortcutReader.next(after: now.minute, on: now.date, in: record) {
            return .result(value: false, dialog: "现在没有课。下一节是\(ScheduleShortcutReader.dayText(next.date, today: now.date)) \(ScheduleShortcutReader.clock(next.start))「\(next.name)」\(next.place)。")
        }
        return .result(value: false, dialog: "现在没有课，这学期之后也没有课了。")
    }
}

@available(iOS 17.0, *)
struct ScheduleNextCourseIntent: AppIntent {
    static let title: LocalizedStringResource = "下一节课"
    static let description = IntentDescription("下一节课的名称、时间和教室。")

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let record = try ScheduleShortcutReader.requireRecord()
        let now = ScheduleShortcutReader.today()
        guard let next = ScheduleShortcutReader.next(after: now.minute, on: now.date, in: record) else {
            return .result(value: "", dialog: "这学期之后没有课了。")
        }
        let text = "\(ScheduleShortcutReader.dayText(next.date, today: now.date)) \(next.timeText)「\(next.name)」\(next.place)"
        return .result(value: text, dialog: "\(text)")
    }
}

@available(iOS 17.0, *)
struct ScheduleTodayEndIntent: AppIntent {
    static let title: LocalizedStringResource = "今天几点下课"
    static let description = IntentDescription("今天最后一节课的下课时间。")

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let record = try ScheduleShortcutReader.requireRecord()
        let now = ScheduleShortcutReader.today()
        // The latest end, not the latest start: a long lab can start earlier and end later.
        guard let last = ScheduleShortcutReader.meetings(on: now.date, in: record)?.max(by: { $0.end < $1.end }) else {
            return .result(value: "", dialog: "今天没有课。")
        }
        let end = ScheduleShortcutReader.clock(last.end)
        let dialog = last.end <= now.minute ? "今天的课已经上完了，最后一节「\(last.name)」\(end) 下课。"
            : "今天 \(end) 下课，最后一节是「\(last.name)」\(last.place)。"
        return .result(value: end, dialog: "\(dialog)")
    }
}

@available(iOS 17.0, *)
struct ScheduleTomorrowFirstIntent: AppIntent {
    static let title: LocalizedStringResource = "明天第一节课"
    static let description = IntentDescription("明天几点上第一节课，好定闹钟。")

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let record = try ScheduleShortcutReader.requireRecord()
        let now = ScheduleShortcutReader.today()
        guard let tomorrow = ScheduleShortcutReader.date(byAdding: 1, to: now.date) else { return .result(value: "", dialog: "暂时算不出明天的日期。") }
        guard let first = ScheduleShortcutReader.meetings(on: tomorrow, in: record)?.first else {
            return .result(value: "", dialog: "明天没有课。")
        }
        let start = ScheduleShortcutReader.clock(first.start)
        return .result(value: start, dialog: "明天 \(start) 第一节「\(first.name)」\(first.place)。")
    }
}

@available(iOS 17.0, *)
struct ScheduleOpenIntent: AppIntent {
    static let title: LocalizedStringResource = "打开课表"
    static let description = IntentDescription("打开药大拾间的课表。")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        ScheduleShortcutRouter.shared.pending = .schedule
        return .result()
    }
}

@available(iOS 17.0, *)
struct ScheduleAddAgendaIntent: AppIntent {
    static let title: LocalizedStringResource = "给这节课记一笔"
    static let description = IntentDescription("打开新建日程，时间定在现在这节或下一节课。")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        ScheduleShortcutRouter.shared.pending = .agenda
        return .result()
    }
}

/// A course Shortcuts can pass on: later actions read its name, room,
/// teacher and times. One meeting's id is its arrangement's search identifier
/// plus `@date`; a course picked from search or the list has the bare
/// identifier and the times of its next meeting.
@available(iOS 17.0, *)
struct ScheduleCourseEntity: AppEntity {
    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "课程")
    static let defaultQuery = ScheduleCourseEntityQuery()

    var id: String
    @Property(title: "课程名称") var name: String
    @Property(title: "教室") var classroom: String
    @Property(title: "教师") var teacher: String?
    @Property(title: "上课时间") var startDate: Date
    @Property(title: "下课时间") var endDate: Date
    var schedule: String = ""

    var displayRepresentation: DisplayRepresentation {
        let subtitle = [classroom, schedule].filter { !$0.isEmpty }.joined(separator: " · ")
        return DisplayRepresentation(title: "\(name)", subtitle: "\(subtitle)")
    }

    init(_ arrangement: NativeScheduleSpotlight.Arrangement, meeting: NativeScheduleSpotlight.Arrangement.Meeting) {
        id = arrangement.itemIdentifier + "@" + meeting.date
        name = arrangement.name
        classroom = arrangement.classroom
        teacher = arrangement.teacher
        startDate = meeting.start
        endDate = meeting.end
        schedule = arrangement.summary
    }

    init(_ entry: NativeScheduleSpotlight.Entry) {
        id = entry.itemIdentifier
        name = entry.name
        classroom = entry.classroom
        teacher = entry.teacher
        startDate = entry.startDate
        endDate = entry.endDate
        schedule = entry.schedule
    }
}

@available(iOS 17.0, *)
struct ScheduleCourseEntityQuery: EntityStringQuery {
    @MainActor
    func entities(for identifiers: [String]) async throws -> [ScheduleCourseEntity] {
        let record = try ScheduleShortcutReader.requireRecord()
        let arrangements = NativeScheduleSpotlight.arrangements(in: record)
        let entities = NativeScheduleSpotlight.entries(arrangements).map(ScheduleCourseEntity.init)
            + ScheduleShortcutReader.occurrences(in: record)
        let byID = Dictionary(entities.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        return identifiers.compactMap { byID[$0] }
    }

    @MainActor
    func suggestedEntities() async throws -> [ScheduleCourseEntity] {
        Array(try searchEntries().prefix(20)).map(ScheduleCourseEntity.init)
    }

    @MainActor
    func entities(matching string: String) async throws -> [ScheduleCourseEntity] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines)
        return Array(try searchEntries().filter {
            query.isEmpty || $0.name.localizedStandardContains(query) || $0.classroom.localizedStandardContains(query)
        }.prefix(50)).map(ScheduleCourseEntity.init)
    }

    @MainActor
    private func searchEntries() throws -> [NativeScheduleSpotlight.Entry] {
        NativeScheduleSpotlight.entries(NativeScheduleSpotlight.arrangements(in: try ScheduleShortcutReader.requireRecord()))
    }
}

@available(iOS 18.0, *)
extension ScheduleCourseEntity: IndexedEntity {}

@available(iOS 17.0, *)
struct ScheduleCurrentCourseIntent: AppIntent {
    static let title: LocalizedStringResource = "获取当前课程"
    static let description = IntentDescription("返回正在进行的课程，可继续读取课程名称、教室、上课时间及下课时间。没有正在进行的课程时返回空值。")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<ScheduleCourseEntity?> {
        let record = try ScheduleShortcutReader.requireRecord()
        let now = Date.now
        return .result(value: ScheduleShortcutReader.occurrences(in: record).first { $0.startDate <= now && now < $0.endDate })
    }
}

@available(iOS 17.0, *)
struct ScheduleNextCourseEntityIntent: AppIntent {
    static let title: LocalizedStringResource = "获取下一节课"
    static let description = IntentDescription("返回自己当前课表中尚未开始的下一节课，可读取名称、教室和起止时间；本学期没有后续课程时返回空值。")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<ScheduleCourseEntity?> {
        let record = try ScheduleShortcutReader.requireRecord()
        let now = Date.now
        return .result(value: ScheduleShortcutReader.occurrences(in: record).first { $0.startDate > now })
    }
}

@available(iOS 17.0, *)
struct ScheduleCoursesInRangeIntent: AppIntent {
    static let title: LocalizedStringResource = "查询课程安排"
    static let description = IntentDescription("查询自己当前课表在所选日期内的课程，包含开始日和结束日，最多 31 天。返回课程名称、教室与实际上课时间。")
    static let openAppWhenRun = false
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "开始日期", kind: .date) var startDate: Date
    @Parameter(title: "结束日期", kind: .date) var endDate: Date

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<[ScheduleCourseEntity]> {
        let record = try ScheduleShortcutReader.requireRecord()
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = ScheduleShortcutReader.zone
        let from = calendar.startOfDay(for: startDate)
        let through = calendar.startOfDay(for: endDate)
        guard through >= from,
              let maximum = calendar.date(byAdding: .day, value: 31, to: from), through < maximum,
              let until = calendar.date(byAdding: .day, value: 1, to: through) else {
            throw ScheduleShortcutError.invalidDateRange
        }
        return .result(value: ScheduleShortcutReader.occurrences(in: record).filter { $0.startDate >= from && $0.startDate < until })
    }
}

@available(iOS 17.0, *)
struct ScheduleOpenCourseIntent: OpenIntent {
    static let title: LocalizedStringResource = "打开课程"
    static let openAppWhenRun = true
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @Parameter(title: "课程") var target: ScheduleCourseEntity

    @MainActor
    func perform() async throws -> some IntentResult {
        let router = ScheduleShortcutRouter.shared
        router.pending = .schedule
        // The timetable takes it once it has its data.
        router.openCourse(identifier: target.id)
        return .result()
    }
}

/// What a shortcut that opens the app asked for, picked up by the shell.
@MainActor
final class ScheduleShortcutRouter: ObservableObject {
    enum Action: Equatable { case schedule, agenda }
    static let shared = ScheduleShortcutRouter()
    @Published var pending: Action?
    /// A course to open in the timetable, from system search or 打开课程. It
    /// stays here until the timetable has its data and takes it, so a cold
    /// launch or a timetable not yet on screen cannot lose it.
    @Published var pendingCourse: NativeScheduleSpotlight.Target?
    /// Said instead when the course asked for is no longer in the timetable.
    @Published var pendingCourseFailure: String?

    /// Queues the course a search entry names, or the reason it cannot be opened.
    func openCourse(identifier: String) {
        if let target = NativeScheduleSpotlight.target(forIdentifier: identifier) {
            pendingCourse = target
        } else {
            // The newest request wins, so an older course must not open in its place.
            pendingCourse = nil
            pendingCourseFailure = NativeScheduleSpotlight.notFoundMessage
        }
    }

    /// The date and start time a new 日程 from a shortcut gets: the class on
    /// now, else the next one today, else now.
    static func agendaTarget() -> (date: String, start: String?) {
        let now = ScheduleShortcutReader.today()
        guard let record = ScheduleShortcutReader.record(),
              let meetings = ScheduleShortcutReader.meetings(on: now.date, in: record) else { return (now.date, nil) }
        let meeting = ScheduleShortcutReader.current(meetings, minute: now.minute) ?? meetings.first { $0.start > now.minute }
        return (now.date, meeting.map { ScheduleShortcutReader.clock($0.start) })
    }
}

@available(iOS 17.0, *)
struct ScheduleShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: ScheduleNowIntent(), phrases: [
            "\(.applicationName) 现在有课吗", "\(.applicationName) 现在在上课吗",
        ], shortTitle: "现在有课吗", systemImageName: "clock")
        AppShortcut(intent: ScheduleNextCourseIntent(), phrases: [
            "\(.applicationName) 下一节课", "\(.applicationName) 下节课是什么",
        ], shortTitle: "下一节课", systemImageName: "forward")
        AppShortcut(intent: ScheduleTodayEndIntent(), phrases: [
            "\(.applicationName) 今天几点下课",
        ], shortTitle: "今天几点下课", systemImageName: "figure.walk.departure")
        AppShortcut(intent: ScheduleTomorrowFirstIntent(), phrases: [
            "\(.applicationName) 明天第一节课", "\(.applicationName) 明天几点上课",
        ], shortTitle: "明天第一节课", systemImageName: "alarm")
        AppShortcut(intent: ScheduleCoursesInRangeIntent(), phrases: [
            "查询 \(.applicationName) 的课程安排",
        ], shortTitle: "查询课程安排", systemImageName: "calendar")
        AppShortcut(intent: ScheduleAddAgendaIntent(), phrases: [
            "\(.applicationName) 记作业", "\(.applicationName) 给这节课记一笔",
        ], shortTitle: "记一笔", systemImageName: "square.and.pencil")
    }
}
