import Combine
import CryptoKit
import Foundation
import SwiftUI

#if !SWIFT_PACKAGE
@MainActor
private final class NativeWatchScheduleProvider: ScheduleDataProvider {
    weak var store: NativeScheduleStore?
    /// 「优先显示」 by semester: where courses overlap, the Watch shows what the timetable shows.
    var priorities: [String: [String: Int]] = [:]
    /// The timetable's palette and the widgets' display options: the Watch follows both.
    var palette = "color-glass"
    var display = WatchWidgetDisplayOptions.load()
    /// The timetable's style: the Watch sets its titles in the style's typeface.
    var style = WidgetDisplayOptionsObservation.timetableStyle()
    var onSnapshot: ((Data) -> Void)?
    var onFailure: ((ScheduleFailure) -> Void)?

    func accept(_ snapshot: NativeScheduleSnapshot) {
        guard snapshot.version == 1 else {
            onFailure?(.unsupportedVersion)
            return
        }
        guard snapshot.auth.authenticated else {
            onFailure?(.loginRequired)
            return
        }
        if snapshot.cancelled { return }
        guard snapshot.error == nil else {
            onFailure?(.sourceUnavailable)
            return
        }
        do {
            let priorities = priorities[snapshot.data?.currentSemester ?? ""] ?? [:]
            var envelope = try snapshot.watchEnvelope(priorities: priorities)
            envelope.appearance = appearance(for: envelope)
            onSnapshot?(try envelope.encoded())
        } catch {
            onFailure?(error as? ScheduleFailure ?? .invalidData)
        }
    }

    /// Each course in the colour the timetable gives it on a dark surface,
    /// worked out here so the Watch needs to know nothing of palettes.
    private func appearance(for envelope: ScheduleEnvelope) -> ScheduleWatchAppearance {
        var tints: [String: Int] = [:]
        if #available(iOS 17.0, *) {
            for name in Set(envelope.courses.map(\.name)) {
                var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0
                guard UIColor(ScheduleStyleCourseColor(name: name, palette: palette).accent(dark: true))
                    .getRed(&red, green: &green, blue: &blue, alpha: nil) else { continue }
                func channel(_ value: CGFloat) -> Int { Int((min(1, max(0, value)) * 255).rounded()) }
                tints[name] = channel(red) << 16 | channel(green) << 8 | channel(blue)
            }
        }
        return ScheduleWatchAppearance(tints: tints.isEmpty ? nil : tints, display: display, style: style)
    }

    func refresh() {
        guard let store else {
            onFailure?(.sourceUnavailable)
            return
        }
        Task { @MainActor [weak self, weak store] in
            guard let self, let store else { return }
            await store.refresh()
            switch store.state {
            case .unauthorized:
                // JWXT authorization can expire while the site account and the
                // last valid timetable remain intact. Re-submit that snapshot
                // so Watch keeps its offline data and the refresh operation
                // settles without publishing a login-required status.
                if store.result != nil, let snapshot = store.snapshotForWatch() {
                    self.accept(snapshot)
                } else {
                    self.onFailure?(.loginRequired)
                }
            case .failed:
                self.onFailure?(.sourceUnavailable)
            case .stale:
                // A stale state can mean JWXT expired while the native store
                // still has a valid cached timetable. Always submit that
                // snapshot so the Watch request settles instead of remaining
                // stuck in its connecting state.
                if let snapshot = store.snapshotForWatch() {
                    self.accept(snapshot)
                } else {
                    self.onFailure?(.sourceUnavailable)
                }
            default:
                break
            }
        }
    }
}

@MainActor
final class PhoneWatchScheduleStore: ObservableObject {
    let coordinator: ScheduleSyncCoordinator
    private let provider: NativeWatchScheduleProvider
    private weak var nativeStore: NativeScheduleStore?
    private var prioritiesObservation: AnyCancellable?
    private var paletteObservation: AnyCancellable?
    private var displayObservation: WidgetDisplayOptionsObservation?

    init() {
        let provider = NativeWatchScheduleProvider()
        self.provider = provider
        let transport = WatchSessionTransport()
        coordinator = ScheduleSyncCoordinator(
            role: .phone,
            repository: CourseRepository(storage: FileScheduleStorage.local()),
            transport: transport,
            provider: provider,
            defaults: .standard
        )
        coordinator.onChange = { [weak self] in self?.objectWillChange.send() }
        // 日程 for the watch ride the same session.
        if #available(iOS 17.0, *) { PhoneWatchAgenda.attach(transport) }
    }

    var showsStatusEntry: Bool {
        let connection = coordinator.transport.connection
        return connection.paired && connection.installed
    }

    func connect(to store: NativeScheduleStore) {
        guard nativeStore !== store else { return }
        nativeStore?.onWatchSnapshot = nil
        nativeStore?.onWatchReset = nil
        nativeStore = store
        provider.store = store
        store.onWatchSnapshot = { [weak provider] snapshot in provider?.accept(snapshot) }
        store.onWatchReset = { [weak self] in self?.coordinator.clearForAccountChange() }
        provider.priorities = store.prioritiesBySemester
        prioritiesObservation = store.$prioritiesBySemester.dropFirst().removeDuplicates()
            .sink { [weak provider, weak store] value in
                // @Published emits before the store holds the new value.
                provider?.priorities = value
                // A course moved in front: send the days again in the new order.
                if let snapshot = store?.latestSnapshot { provider?.accept(snapshot) }
            }
        provider.palette = NativeSchedulePreferences.shared.palette
        paletteObservation = NativeSchedulePreferences.shared.$palette.dropFirst().removeDuplicates()
            .sink { [weak provider, weak store] value in
                provider?.palette = value
                // The courses changed colour on the phone: send them again in the new ones.
                if let snapshot = store?.latestSnapshot { provider?.accept(snapshot) }
            }
        displayObservation = WidgetDisplayOptionsObservation { [weak self] in self?.displayOptionsChanged() }
        provider.display = .load()
        coordinator.start()
        if let snapshot = store.latestSnapshot { provider.accept(snapshot) }
    }

    /// The widgets' display options or the timetable's style were saved: the
    /// Watch's complications follow the one, its typeface the other.
    private func displayOptionsChanged() {
        let display = WatchWidgetDisplayOptions.load()
        let style = WidgetDisplayOptionsObservation.timetableStyle()
        guard display != provider.display || style != provider.style else { return }
        provider.display = display
        provider.style = style
        if let snapshot = nativeStore?.latestSnapshot { provider.accept(snapshot) }
    }

    func foreground() {
        coordinator.start()
        guard coordinator.transport.connection.installed else { return }
        // In case the options were saved without this process being told.
        displayOptionsChanged()
        coordinator.foreground()
        // The watch may have been paired, or its app installed, since the list last changed.
        if #available(iOS 17.0, *) { PhoneWatchAgenda.resend() }
    }
}

/// The widgets' display options live in the App Group, written by a settings
/// page that knows nothing of the Watch: this tells when they change. The
/// timetable's style is in the App Group as well, and is watched the same way.
private final class WidgetDisplayOptionsObservation: NSObject {
    private let defaults = UserDefaults(suiteName: WatchScheduleWidgetConfiguration.appGroupIdentifier)
    private let onChange: @MainActor () -> Void

    init(onChange: @escaping @MainActor () -> Void) {
        self.onChange = onChange
        super.init()
        defaults?.addObserver(self, forKeyPath: WatchScheduleWidgetConfiguration.displayOptionsKey, options: [], context: nil)
        defaults?.addObserver(self, forKeyPath: Self.styleKey, options: [], context: nil)
    }

    deinit {
        defaults?.removeObserver(self, forKeyPath: WatchScheduleWidgetConfiguration.displayOptionsKey)
        defaults?.removeObserver(self, forKeyPath: Self.styleKey)
    }

    /// `ScheduleStyle.storageKey`, spelled out: that type is the app's.
    static let styleKey = "scheduleVisualStyle"

    static func timetableStyle() -> String? {
        UserDefaults(suiteName: WatchScheduleWidgetConfiguration.appGroupIdentifier)?.string(forKey: styleKey)
    }

    nonisolated override func observeValue(
        forKeyPath keyPath: String?,
        of object: Any?,
        change: [NSKeyValueChangeKey: Any]?,
        context: UnsafeMutableRawPointer?
    ) {
        Task { @MainActor [weak self] in self?.onChange() }
    }
}

@available(iOS 17.0, *)
struct WatchSyncStatusSection: View {
    @ObservedObject var store: PhoneWatchScheduleStore

    // One status card, one time and one button: the raw 是/否 rows told a
    // student nothing they could act on.
    var body: some View {
        let sync = store.coordinator
        let connection = sync.transport.connection
        let ready = connection.paired && connection.installed
        Section {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: connection.reachable ? "applewatch.radiowaves.left.and.right" : "applewatch")
                    .font(.title2)
                    .foregroundStyle(.tint)
                    .frame(width: 32)
                VStack(alignment: .leading, spacing: 4) {
                    Text(status(connection))
                        .font(.headline)
                    Text(ready
                        ? "课表与日程自动同步，手表保存后，离线也能查看。"
                        : "在 iPhone 的 Watch App 中配对手表，并安装「药大拾间」。")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    if ready, let error = sync.error {
                        Text(error.localizedDescription)
                            .font(.subheadline)
                            .foregroundStyle(.orange)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)
        }

        Section {
            if let date = sync.lastSyncedAt {
                LabeledContent("手表已保存", value: date.formatted(date: .abbreviated, time: .shortened))
                    .monospacedDigit()
            } else if let date = sync.lastQueuedAt {
                LabeledContent("已发送", value: date.formatted(date: .abbreviated, time: .shortened))
                    .monospacedDigit()
            }
            Button {
                sync.refresh()
            } label: {
                Label(sync.refreshing ? "正在同步…" : "重新同步", systemImage: "arrow.triangle.2.circlepath")
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .disabled(!ready || sync.refreshing)
        }
    }

    private func status(_ connection: ScheduleConnection) -> String {
        if !connection.paired { return "未配对 Apple Watch" }
        if !connection.installed { return "手表 App 未安装" }
        return connection.reachable ? "已连接" : "暂不可连接"
    }
}

#endif

extension NativeScheduleSnapshot {
    /// Every covered date is resolved the way the timetable and the widgets
    /// resolve it (放假 and 调休补课 from the school calendar, courses merged,
    /// 「优先显示」 applied), and the weekly pattern is built from those dates. A
    /// Watch app that only knows the pattern therefore already skips a
    /// holiday and holds a make-up day. The dated days add what the pattern
    /// cannot say: the calendar's note for a day, and clock times a course
    /// keeps of its own.
    func watchEnvelope(priorities: [String: Int] = [:]) throws -> ScheduleEnvelope {
        guard version == 1 else { throw ScheduleFailure.unsupportedVersion }
        guard auth.authenticated, error == nil,
              let fetchedAt, let data, let sourceCalendar = calendar,
              !data.currentSemester.isEmpty else { throw ScheduleFailure.invalidData }

        let calendarWeeks = sourceCalendar.weeks.sorted { $0.week < $1.week }
        guard !calendarWeeks.isEmpty,
              calendarWeeks.map(\.week) == Array(1...calendarWeeks.count),
              let firstWeek = calendarWeeks.first,
              let lastWeek = calendarWeeks.last else {
            throw ScheduleFailure.invalidData
        }
        let semesterStart = try firstWeek.watchWeekDays()[0]
        let semesterEnd = try lastWeek.watchWeekDays()[6]

        let coveredWeeks: [Int]
        if completeSemester {
            coveredWeeks = calendarWeeks.map(\.week)
        } else if let week = Int(data.currentWeek), calendarWeeks.contains(where: { $0.week == week }) {
            coveredWeeks = [week]
        } else {
            throw ScheduleFailure.invalidData
        }

        let schedulePeriods = periods.map {
            SchedulePeriod(number: $0.number, startTime: $0.startTime, endTime: $0.endTime)
        }.sorted { $0.number < $1.number }
        guard !schedulePeriods.isEmpty,
              Set(schedulePeriods.map(\.number)).count == schedulePeriods.count else {
            throw ScheduleFailure.invalidData
        }
        let periodByNumber = Dictionary(uniqueKeysWithValues: schedulePeriods.map { ($0.number, $0) })

        let timezone = "Asia/Shanghai"
        let formatter = NativeCalendarWeek.watchDayFormatter()
        guard let firstDay = formatter.date(from: semesterStart) else { throw ScheduleFailure.invalidData }

        var mappedCourses: [String: WatchCourse] = [:]
        var digests: [[String]: String] = [:]
        var days: [ScheduleDatedDay] = []
        for week in coveredWeeks {
            for weekday in 1...7 {
                guard let date = formatter.calendar.date(byAdding: .day, value: (week - 1) * 7 + weekday - 1, to: firstDay) else {
                    throw ScheduleFailure.invalidData
                }
                let dateText = formatter.string(from: date)
                // 调休: a day off has no classes, a make-up day holds the classes of the day it
                // stands in for. Its week comes from the calendar's week rows, as the phone's
                // timetable and widgets find it: a count of days from week 1's Monday is a
                // week short when the calendar's weeks start on Sunday.
                let adjustment = sourceCalendar.adjustments.first { $0.date == dateText }
                let source = ScheduleMakeupRules.resolvedDay(
                    date: dateText, day: weekday, week: week, calendar: sourceCalendar
                ).map { (week: $0.week, weekday: $0.day) }

                var blocks: [NativeScheduleCourseBlockRecord] = []
                if let source {
                    for cell in data.cells where cell.day == source.weekday {
                        for course in cell.courses where course.weekList.isEmpty || course.weekList.contains(source.week) {
                            let range = NativeSchedulePeriod.normalizedRange(
                                bigSlot: cell.bigSlot,
                                startSlot: course.startSlot,
                                endSlot: course.endSlot,
                                periods: periods
                            )
                            blocks.append(NativeScheduleCourseBlockRecord(
                                id: course.id, course: course, bigSlot: cell.bigSlot,
                                startSlot: range.start, endSlot: range.end
                            ))
                        }
                    }
                }

                var dated: [WatchCourse] = []
                var keepsOwnTimes = false
                for piece in NativeSchedulePriority.place(NativeScheduleCourseBlockMerger.merge(blocks), priorities: priorities) {
                    let course = piece.block.course
                    let startPeriod = piece.startSlot
                    let endPeriod = piece.endSlot
                    guard let start = periodByNumber[startPeriod], let end = periodByNumber[endPeriod] else {
                        throw ScheduleFailure.invalidData
                    }
                    let sourceIdentity = course.nativeId?.trimmedNonEmpty
                        ?? course.customId.map { "custom:\($0)" }
                        ?? course.sourceKey.map { "source:\($0)" }
                        ?? ["official", data.currentSemester, String(weekday), String(startPeriod), course.name]
                            .joined(separator: "|")
                    // One stable source may have different rooms, teachers or
                    // lengths in different weeks. Keep those variants separate;
                    // covered-week replacement removes obsolete variants on edits.
                    let variant = [sourceIdentity, course.name, course.teacher ?? "",
                                   course.location ?? "", String(weekday),
                                   String(startPeriod), String(endPeriod), start.startTime, end.endTime]
                    let digest: String
                    if let known = digests[variant] {
                        digest = known
                    } else {
                        digest = SHA256.hash(data: try JSONEncoder().encode(variant))
                            .map { String(format: "%02x", $0) }.joined()
                        digests[variant] = digest
                    }
                    // The pattern keeps the bells' times: a Watch app from
                    // before dated days rejects a snapshot whose pattern has others.
                    let previousWeeks = mappedCourses[digest]?.weeks ?? []
                    mappedCourses[digest] = WatchCourse(
                        id: digest,
                        name: course.name,
                        teacher: course.teacher,
                        room: course.location.map(ScheduleClassroom.only),
                        campus: nil,
                        weekday: weekday,
                        startPeriod: startPeriod,
                        endPeriod: endPeriod,
                        startTime: start.startTime,
                        endTime: end.endTime,
                        weeks: Array(Set(previousWeeks + [week])).sorted()
                    )
                    // Clock times set on a course are the whole course's: a piece
                    // cut short by a course in front follows the bells at that end.
                    var startTime = start.startTime
                    var endTime = end.endTime
                    if startPeriod == piece.block.startSlot, let custom = Self.watchClock(course.customStartTime) { startTime = custom }
                    if endPeriod == piece.block.endSlot, let custom = Self.watchClock(course.customEndTime) { endTime = custom }
                    if startTime >= endTime {
                        startTime = start.startTime
                        endTime = end.endTime
                    }
                    if startTime != start.startTime || endTime != end.endTime { keepsOwnTimes = true }
                    guard !dated.contains(where: { $0.id == digest }) else { continue }
                    dated.append(WatchCourse(
                        id: digest,
                        name: course.name,
                        teacher: course.teacher,
                        room: course.location.map(ScheduleClassroom.only),
                        campus: nil,
                        weekday: weekday,
                        startPeriod: startPeriod,
                        endPeriod: endPeriod,
                        startTime: startTime,
                        endTime: endTime,
                        weeks: [week]
                    ))
                }
                let note = adjustment.flatMap { Self.watchDayNote($0) }
                if note != nil || keepsOwnTimes {
                    days.append(ScheduleDatedDay(date: dateText, note: note, courses: dated))
                }
            }
        }

        let semester = ScheduleSemester(
            id: data.currentSemester,
            startDate: semesterStart,
            endDate: semesterEnd,
            weekCount: calendarWeeks.count
        )
        let currentWeek = ScheduleEnvelope.teachingWeek(
            at: fetchedAt,
            semesterStart: semesterStart,
            semesterEnd: semesterEnd,
            timezone: timezone
        )
        return ScheduleEnvelope(
            schemaVersion: ScheduleEnvelope.currentVersion,
            messageType: ScheduleWireProtocol.MessageType.snapshot,
            generatedAt: fetchedAt,
            semester: semester,
            timezone: timezone,
            currentWeek: currentWeek,
            coveredWeeks: coveredWeeks,
            periods: schedulePeriods,
            courses: mappedCourses.values.sorted { $0.id < $1.id },
            // Left out when there is none, so the snapshot stays what older Watch apps expect.
            days: days.isEmpty ? nil : days
        )
    }

    /// "HH:mm" for a clock time typed on a course, or nil when it is not one.
    private static func watchClock(_ value: String?) -> String? {
        guard let parts = value?.split(separator: ":").map({ Int($0.trimmingCharacters(in: .whitespaces)) }),
              parts.count >= 2, let hour = parts[0], let minute = parts[1],
              (0...23).contains(hour), (0...59).contains(minute) else { return nil }
        return String(format: "%02d:%02d", hour, minute)
    }

    /// What the school calendar says about a day off or a make-up day, in the timetable's own words.
    private static func watchDayNote(_ adjustment: NativeScheduleAdjustment) -> String? {
        guard adjustment.kind == "off" || adjustment.kind == "swap" else { return nil }
        let source = adjustment.source?.trimmedNonEmpty
        if adjustment.kind == "swap", source == nil { return "补班，课程待确认" }
        // The envelope takes one line of plain text.
        let note = String(String.UnicodeScalarView(
            (adjustment.note ?? "").unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) }
        ))
        if let note = note.trimmedNonEmpty { return String(note.prefix(200)) }
        if adjustment.kind == "off" { return "放假，不上课" }
        let parts = (source ?? "").split(separator: "-")
        return parts.count == 3 ? "上 \(parts[1]).\(parts[2]) 的课" : "调课"
    }
}

private extension NativeCalendarWeek {
    static func watchDayFormatter() -> DateFormatter {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.isLenient = false
        return formatter
    }

    /// Match the shared Web calendar's Sunday-first and missing-day handling.
    func watchWeekDays() throws -> [String] {
        let formatter = Self.watchDayFormatter()
        let calendar = formatter.calendar!
        let anchors = days.enumerated().compactMap { index, value -> (Int, Date, Int)? in
            let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let date = formatter.date(from: text), formatter.string(from: date) == text else { return nil }
            let weekday = calendar.component(.weekday, from: date)
            return (index, date, weekday == 1 ? 7 : weekday - 1)
        }
        guard let anchor = anchors.first else { throw ScheduleFailure.invalidData }
        let sundayScore = anchors.filter { $0.2 == ($0.0 == 0 ? 7 : $0.0) }.count
        let mondayScore = anchors.filter { $0.2 == $0.0 + 1 }.count
        let offset = sundayScore > mondayScore ? (anchor.0 == 0 ? -1 : anchor.0 - 1) : anchor.0
        guard let monday = calendar.date(byAdding: .day, value: -offset, to: anchor.1),
              calendar.component(.weekday, from: monday) == 2 else { throw ScheduleFailure.invalidData }
        return try (0..<7).map { offset in
            guard let date = calendar.date(byAdding: .day, value: offset, to: monday) else {
                throw ScheduleFailure.invalidData
            }
            return formatter.string(from: date)
        }
    }
}
