import ActivityKit
import Combine
import Foundation

@available(iOS 17.0, *)
@MainActor
final class NativeLiveActivityController: ObservableObject {
    typealias Attributes = ScheduleLiveActivityAttributes
    typealias State = Attributes.ContentState
    enum Status: Equatable {
        /// `limited`: the system has no place left for another activity. The nearest classes
        /// have theirs and later ones are arranged as places come free.
        case disabled, waiting, active, unavailable(String), failed(String), limited(String)
        var title: String {
            switch self {
            case .disabled: return "已关闭"
            case .waiting: return "等待下一节课"
            case .active: return "实时活动已显示"
            case .unavailable: return "暂时没有可显示的课程"
            case .failed: return "安排未完成"
            case .limited: return "预约名额已满"
            }
        }
        var detail: String? {
            switch self { case .unavailable(let s), .failed(let s), .limited(let s): return s; default: return nil }
        }
    }
    static let shared = NativeLiveActivityController()
    static let enabledKey = "scheduleLiveActivityEnabled"
    static let leadMinutesKey = "scheduleLiveActivityLeadMinutes"
    private let defaults: UserDefaults
    let hasSharedStorage: Bool
    @Published private(set) var recoveryMessage: String?
    static func normalizedLead(_ value: Int?) -> Int {
        guard let value, (0...60).contains(value) else { return 15 }
        return value <= 15 ? 15 : value <= 30 ? 30 : 60
    }
    var leadMinutes: Int { Self.normalizedLead(defaults.object(forKey: Self.leadMinutesKey) as? Int) }
    var leadTime: TimeInterval { TimeInterval(leadMinutes * 60) }
    var timingMode: Attributes.TimingMode { Attributes.TimingMode(rawValue: defaults.string(forKey: "cpu.liveActivity.mode") ?? "whole") ?? .whole }
    func setLeadMinutes(_ value: Int) { defaults.set(Self.normalizedLead(value), forKey: Self.leadMinutesKey); reconfigure() }
    func setTimingMode(_ value: Attributes.TimingMode) { defaults.set(value.rawValue, forKey: "cpu.liveActivity.mode"); reconfigure() }
    /// How early a cared-about classmate's or the partner's class shows; by default as early as the user's own.
    var sharedLeadMinutes: Int {
        Self.normalizedLead(defaults.object(forKey: "cpu.liveActivity.sharedLead") as? Int ?? leadMinutes)
    }
    var sharedLeadTime: TimeInterval { TimeInterval(sharedLeadMinutes * 60) }
    func setSharedLeadMinutes(_ value: Int) { defaults.set(Self.normalizedLead(value), forKey: "cpu.liveActivity.sharedLead"); reconfigure() }
    /// iOS 26 and later: the lock screen activity on glass, unless switched
    /// off. Read by the widget when it draws.
    static let glassKey = "cpu.liveActivity.glass"
    var glassBackground: Bool { defaults.object(forKey: Self.glassKey) as? Bool ?? true }
    func setGlassBackground(_ value: Bool) { defaults.set(value, forKey: Self.glassKey); reconfigure() }
    /// 上课时收起: an activity is on screen from its reminder until class starts, not until class ends,
    /// and for a class of the user's own again in each break until the next period starts.
    static let beforeClassOnlyKey = "cpu.liveActivity.beforeClassOnly"
    var beforeClassOnly: Bool { defaults.bool(forKey: Self.beforeClassOnlyKey) }
    func setBeforeClassOnly(_ value: Bool) { defaults.set(value, forKey: Self.beforeClassOnlyKey); reconfigure() }
    /// The server has to end the activity at the start of class (a channel per
    /// period start). Until it says it does, the option is neither offered nor applied.
    var supportsBeforeClassOnly: Bool { timing?.endsAtClassStart == true }
    var collapsesInClass: Bool { beforeClassOnly && supportsBeforeClassOnly }
    /// 日程也显示实时活动: a 日程 with a time gets an activity of its own, from its reminder to its end. Off unless chosen.
    static let agendaKey = "cpu.liveActivity.agenda"
    var showsAgenda: Bool { defaults.bool(forKey: Self.agendaKey) }
    func setShowsAgenda(_ value: Bool) { defaults.set(value, forKey: Self.agendaKey); reconfigure() }
    /// A 日程 ends at any time of day, so the server has to keep a channel per mark of the clock.
    var supportsAgenda: Bool { (timing?.clock?.stepMinutes ?? 0) > 0 && timing?.clock?.channels.isEmpty == false }
    /// One 日程 as the activity shows it. `end` is nil when it has no end time.
    struct AgendaEntry: Equatable {
        let id: String; let title: String; let location: String; let dateKey: String; let start: Date; let end: Date?
    }
    private var agenda: [AgendaEntry] = []
    /// The 日程 of the coming days that have a time and are not ticked off (see `NativeAgendaRules.activities`).
    func setAgenda(_ entries: [AgendaEntry]) {
        guard entries != agenda else { return }
        agenda = entries
        if showsAgenda { reconfigure() }
    }
    /// Single meetings the user said not to show (这次不显示实时活动), as "yyyy-MM-dd|source".
    private static let skippedKey = "cpu.liveActivity.skipped"
    var skipped: Set<String> { Set(defaults.stringArray(forKey: Self.skippedKey) ?? []) }
    static func skipKey(date: String, course: NativeScheduleCourse) -> String {
        "\(date)|\(course.nativeId ?? course.sourceKey ?? course.customId.map { "custom:\($0)" } ?? course.id)"
    }
    func setSkipped(_ key: String, _ value: Bool) {
        var keys = skipped
        if value { keys.insert(key) } else { keys.remove(key) }
        // Only what is still ahead is worth keeping.
        let today = String(ISO8601DateFormatter.string(from: now(), timeZone: TimeZone(identifier: "Asia/Shanghai") ?? .current,
                                                        formatOptions: [.withFullDate]))
        defaults.set(keys.filter { String($0.prefix(10)) >= today }.sorted(), forKey: Self.skippedKey)
        reconfigure()
    }
    var isEnabled: Bool { hasSharedStorage && (defaults.object(forKey: Self.enabledKey) as? Bool ?? true) }
    @Published private(set) var status: Status = .waiting
    @Published private(set) var isPreviewActive = false
    @Published var broadcastStatus = "等待学校作息及频道。"
    @Published private(set) var coverageStatus = "等待加载课表"
    @Published private(set) var conflicts: [Conflict] = []
    var remoteStartsEnabled = false
    var localHandoffComplete = false
    var recoverRemote: ((String) async throws -> String?)?
    var planDidChange: (() -> Void)?
    var resetPushService: (() -> Void)?
    var scheduleBackgroundWakeup: ((Date) -> Void)?
    /// The app left the screen. The push service hands a retry it was timing to the system.
    var didLeaveForeground: (() -> Void)?
    private var refreshTask: Task<Void, Never>?
    private var previewEndTask: Task<Void, Never>?
    /// The system's activities as last read (`refreshActivities`). Reading them is a synchronous
    /// call into the system that can take seconds, so it is made off the main actor and kept here.
    private var systemActivities: [Activity<Attributes>] = []
    private var registryLoaded = false
    /// Every activity being ended (switched off, signed out). A pass waits for it, so it never
    /// takes an activity that is about to go for one that stays.
    private var retirement: Task<Void, Never>?
    /// The test activity, and which run of the test it belongs to.
    private var previewActivity: Activity<Attributes>?
    private var previewRun = 0
    private var previewObserver: Task<Void, Never>?
    /// One watcher per activity (`observe`), and the activities that were seen on screen.
    private var stateObservers: [String: Task<Void, Never>] = [:]
    private var shown = Set<String>()
    /// The app is on screen: only then can an activity be started without a reservation.
    private(set) var isForeground = false
    /// Occurrences to start at once instead of reserving: a reservation the system left
    /// pending, or one the user asked back.
    private var startNow = Set<String>()
    /// A reservation still pending this long after its reminder time was not started by the system.
    static let overdueReservationGrace: TimeInterval = 30
    /// With less than this left of a class, nobody is asked whether its activity should come back.
    static let dismissalPromptMargin: TimeInterval = 60
    /// An activity lasts eight hours at most, its reminder included, and a reminder is an hour
    /// at most: a run of periods longer than this is cut into activities that follow each other.
    static let longestRun: TimeInterval = 7 * 3600
    /// A class whose activity the user swiped away while it was still due on screen. The app
    /// asks what to do (`LiveActivityDismissalPrompt`); until answered the activity stays away.
    struct DismissalPrompt: Equatable { let id: String; let name: String }
    @Published private(set) var dismissalPrompt: DismissalPrompt?
    enum DismissalDecision { case resume, skip, disable }
    func answerDismissal(_ id: String, _ decision: DismissalDecision) {
        guard dismissalPrompt?.id == id else { return }
        dismissalPrompt = nil
        switch decision {
        case .resume:
            // Back at once, not as a reservation for a second from now.
            startNow.insert(id)
            mark(id, state: "missing", reason: "resume")
            reconfigure()
        case .skip:
            mark(id, state: "terminal", reason: "skipped")
            reconfigure()
        case .disable:
            mark(id, state: "missing", reason: "disabled")
            setEnabled(false)
        }
    }
    private func asksAfterDismissal(_ c: Occurrence, at date: Date) -> Bool {
        !c.isAgenda && ledger[c.id]?.state == "dismissed" && ledger[c.id]?.cancellation == nil
            && c.plannedStart <= date && date < c.leaves.addingTimeInterval(-Self.dismissalPromptMargin)
    }
    private var lastSnapshot: NativeScheduleSnapshot?
    var currentScheduleMetadata: NativeScheduleSnapshot? { lastSnapshot }
    private let now: () -> Date
    private var generation = 0
    private var session = UUID().uuidString
    private var foregroundRecovery = true
    private var reconciling = false
    private var occurrences: [Occurrence] = []
    private var ledger: [String: LedgerEntry] = [:]
    private var identityRecords: [String: [IdentityRecord]] = [:]
    private var choices: [String: String] = [:]
    private var loadedAccount: String?
    private var committedRemote = Set<String>()
    func installHandoffRecords(_ records: [[String: Any]]) {
        committedRemote = Set(records.compactMap { $0["occurrenceId"] as? String })
        for row in records where row["state"] as? String == "terminal" {
            if let id = row["occurrenceId"] as? String, let c = occurrences.first(where: { $0.id == id }) { record(c, state: "terminal") }
        }
    }
    struct BusyInterval: Codable { let startAt: Double; let endAt: Double }
    private(set) var busyIntervals: [BusyInterval] = []
    private var unsupported: [String] = []
    private var failures: [String: String] = [:]
    struct BroadcastWindow: Codable, Equatable {
        let id: String; let startHour: Int; let endHour: Int; let channelID: String?
        /// The channel that ends an activity when this period starts (上课时收起). Older servers send none.
        var startChannelID: String? = nil
    }
    var broadcastWindows: [BroadcastWindow] = []
    struct TimingConfig: Codable, Equatable {
        struct Period: Codable, Equatable { let id: Int; let name: String; let start: String; let end: String }
        let protocolVersion: Int
        let scheduleId: String
        let scheduleVersion: String
        let timezone: String
        let periods: [Period]
        let issuedAt: Double
        let usableUntil: Double
        let broadcastUntil: Double
        let windows: [BroadcastWindow]
        /// The server ends an activity at its first period's start on request. Older servers do not say.
        var endsAtClassStart: Bool? = nil
        /// 日程: the channel of each mark of the day ("0805"), `stepMinutes` apart. Older servers send none.
        struct Clock: Codable, Equatable { let stepMinutes: Int; let channels: [String: String] }
        var clock: Clock? = nil
    }
    private(set) var timing: TimingConfig?
    func installTiming(_ value: TimingConfig) {
        guard value.protocolVersion == 2, TimeZone(identifier: value.timezone) != nil else {
            recoveryMessage = "学校作息配置无效，已保留本机课表，请联网刷新。"
            return
        }
        timing = value
        broadcastWindows = value.windows
        if let data = try? JSONEncoder().encode(value) { defaults.set(data, forKey: "cpu.liveActivity.timing.v2") }
        defaults.set(loadedAccount, forKey: Self.timingAccountKey)
        reconfigure()
    }
    /// The account the cached timing was issued to. The server times each school by its own bells,
    /// so one account's timing says nothing about another's.
    private static let timingAccountKey = "cpu.liveActivity.timing.account"
    /// The timetable's own bells as the server reads them, `0820-0900_0910-0950…` from period 1.
    /// A school other than the default one is timed by this table, since a campus can ring
    /// differently from its school's usual hours and only the timetable says how. Nil when the
    /// table is not numbered from 1 without gaps, has more than twenty periods or a bad time.
    static func declaredPeriods(_ values: [NativeSchedulePeriod]) -> String? {
        let periods = validPeriods(values)
        guard !periods.isEmpty, periods.count == values.count, periods.count <= 20,
              periods.enumerated().allSatisfy({ $0.element.number == $0.offset + 1 }) else { return nil }
        func digits(_ time: String) -> String {
            let parts = time.split(separator: ":").compactMap { Int($0) }
            return String(format: "%02d%02d", parts[0], parts[1])
        }
        return periods.map { "\(digits($0.startTime))-\(digits($0.endTime))" }.joined(separator: "_")
    }
    /// The table to declare: the calendar's own, never the bundled one that stands in for a missing table.
    var declaredTimetable: String? { lastSnapshot?.calendar.flatMap { Self.declaredPeriods($0.periods) } }
    struct LedgerEntry: Codable {
        var state: String
        var activityID: String?
        var generation: Int
        var plannedStart: Date
        var session: String
        var cancellation: String?
        var signature: String
    }
    struct IdentityRecord: Codable { var id: String; var periods: [Int]; var supersedes: [String] }
    struct Conflict: Identifiable {
        struct Option: Identifiable { let id: String; let name: String }
        let id: String
        let dateKey: String
        let period: Int
        let options: [Option]
        let selectedSource: String?
    }
    func selectCourse(_ source: String, for conflict: Conflict) {
        choices[conflict.id] = source
        persist()
        reconfigure()
    }
    /// Display priority of overlapping courses, by semester. A course set to
    /// show first also wins its periods here, so only overlaps nobody ranked
    /// are left for the per-period choice.
    private var displayPriorities: [String: [String: Int]] = [:]
    /// A shared timetable the user cares about. Its classes join the user's
    /// own, named after `companionLabel`.
    private var companion: NativeScheduleSnapshot?
    private var companionLabel: String?
    func setCompanion(_ snapshot: NativeScheduleSnapshot?, label: String?) {
        guard snapshot != companion || label != companionLabel else { return }
        companion = snapshot
        companionLabel = label
        reconfigure()
    }
    /// The partner's timetable of the couple view. Their courses that run
    /// around one of the user's ride along in that activity; the others get
    /// an activity of their own, named after `partnerLabel`.
    private var partner: NativeScheduleSnapshot?
    private var partnerLabel: String?
    /// The colours the two picked, as hues: the partner's and the user's.
    private var partnerHue: Int?
    private var ownHue: Int?
    func setPartner(_ snapshot: NativeScheduleSnapshot?, label: String?, hue: Int? = nil, ownHue: Int? = nil) {
        guard snapshot != partner || label != partnerLabel || hue != partnerHue || ownHue != self.ownHue else { return }
        partner = snapshot
        partnerLabel = label
        partnerHue = hue
        self.ownHue = ownHue
        reconfigure()
    }
    func setDisplayPriorities(_ value: [String: [String: Int]]) {
        guard value != displayPriorities else { return }
        displayPriorities = value
        reconfigure()
    }
    struct Occurrence {
        let id: String
        let supersedes: [String]
        let name: String
        let teacher: String
        let location: String
        let periodLabel: String
        let dateKey: String
        let week: Int
        let weekRangeLabel: String
        let adjustmentNote: String
        let segments: [Attributes.Segment]
        var plannedStart: Date
        /// The partner's courses shown beside this one.
        var companions: [Attributes.Companion] = []
        /// 上课时收起: the activity leaves the screen here, at the start of its first period. Nil: at the end of class.
        var visibleEnd: Date? = nil
        /// A 日程, not a class: one segment from its start to its end (or to its start when it has no end).
        var isAgenda = false
        /// 上课时收起, a class of the user's own: one activity before each of its periods
        /// (`beforeEachPeriod`). `segments` are that period and those after it, which is what
        /// the card says; the plan sent to the server names that period alone, so that the
        /// pieces of one class do not overlap there.
        var perPeriod = false
        /// The partner of the couple timetable, when this is a class of theirs alone: the
        /// island shows their name on its left, so it does not pass for the user's own class.
        var person: String? = nil
        var start: Date { segments.first!.startAt }
        var end: Date { segments.last!.endAt }
        /// When the activity is due off the screen.
        var leaves: Date { visibleEnd ?? end }
        var endPeriod: Int { segments.last!.period }
        var signature: String {
            segments.map { "\($0.period):\($0.startAt.timeIntervalSince1970):\($0.endAt.timeIntervalSince1970)" }.joined(separator: ",")
                + (visibleEnd == nil ? "" : "|before-class")
        }
    }
    private var currentActivity: Activity<Attributes>? { systemActivities.first { $0.activityState == .active || $0.activityState == .stale } }
    init(now: @escaping () -> Date = { .now }, sharedDefaults: UserDefaults? = UserDefaults(suiteName: NextWidgetConfiguration.appGroup)) {
        self.now = now
        self.defaults = sharedDefaults ?? .standard
        self.hasSharedStorage = sharedDefaults != nil
        if sharedDefaults == nil {
            recoveryMessage = "共享存储暂不可用，课表仍可使用；请重新打开 App 后重试实时活动。"
        }
        if let data = defaults.data(forKey: "cpu.liveActivity.timing.v2") {
            if data.count <= 512 * 1024,
               let cached = try? JSONDecoder().decode(TimingConfig.self, from: data),
               cached.protocolVersion == 2, TimeZone(identifier: cached.timezone) != nil {
                timing = cached
                broadcastWindows = cached.windows
            } else {
                defaults.removeObject(forKey: "cpu.liveActivity.timing.v2")
                recoveryMessage = "旧作息缓存无效，已使用本机课表，联网后将重新同步。"
            }
        }
        if !isEnabled { status = .disabled }
    }
    private func persist() {
        guard let loadedAccount else { return }
        for (key, data) in [("ledger", try? JSONEncoder().encode(ledger)), ("identities", try? JSONEncoder().encode(identityRecords)), ("choices", try? JSONEncoder().encode(choices))] {
            let name = "cpu.liveActivity.v2.\(loadedAccount).\(key)"
            // The loop passes every few seconds; most passes change nothing worth writing.
            if let data, persisted[name] != data {
                defaults.set(data, forKey: name)
                persisted[name] = data
            }
        }
    }
    /// What `persist` last wrote, by key.
    private var persisted: [String: Data] = [:]
    private func loadAccount(_ account: String) {
        guard loadedAccount != account else { return }
        localHandoffComplete = false
        loadedAccount = account
        // Timing issued to another account may be another school's bells. Without it classes are
        // timed by the timetable's own table until this account's timing arrives.
        if let owner = defaults.string(forKey: Self.timingAccountKey), owner != account {
            timing = nil
            broadcastWindows = []
            defaults.removeObject(forKey: "cpu.liveActivity.timing.v2")
            defaults.removeObject(forKey: Self.timingAccountKey)
        }
        ledger = defaults.data(forKey: "cpu.liveActivity.v2.\(account).ledger").flatMap { try? JSONDecoder().decode([String: LedgerEntry].self, from: $0) } ?? [:]
        identityRecords = defaults.data(forKey: "cpu.liveActivity.v2.\(account).identities").flatMap { try? JSONDecoder().decode([String: [IdentityRecord]].self, from: $0) } ?? [:]
        choices = defaults.data(forKey: "cpu.liveActivity.v2.\(account).choices").flatMap { try? JSONDecoder().decode([String: String].self, from: $0) } ?? [:]
        defaults.set(account, forKey: "cpu.liveActivity.account")
    }
    func setEnabled(_ value: Bool) {
        defaults.set(value, forKey: Self.enabledKey)
        generation += 1
        if value { session = UUID().uuidString; foregroundRecovery = true; reconfigure() }
        else { end(); status = .disabled }
        #if os(iOS)
        if #available(iOS 17.2, *) { LiveActivityPushService.shared.enabledDidChange(value) }
        #endif
    }
    private func reconfigure() { if let lastSnapshot { accept(lastSnapshot) }; objectWillChange.send() }
    func accept(_ snapshot: NativeScheduleSnapshot) {
        lastSnapshot = snapshot
        generation += 1
        guard !isPreviewActive else { return }
        if let account = snapshot.auth.account, snapshot.auth.authenticated {
            loadAccount(account)
            // Classes in the order they are planned, then 日程 beside them by start.
            occurrences = (expand(snapshot) + agendaOccurrences()).sorted { ($0.start, $0.id) < ($1.start, $1.id) }
            saveBroadcastCourses()
        } else { occurrences = []; conflicts = [] }
        planDidChange?()
        startLoop()
    }
    private func startLoop() {
        refreshTask?.cancel()
        let epoch = generation
        refreshTask = Task { @MainActor [weak self] in
            guard let self else { return }
            while !Task.isCancelled, epoch == generation {
                if reconciling {
                    // A pass of an earlier plan is still between two calls to the system. It
                    // leaves at its next check: look again shortly, not in five seconds.
                    do { try await Task.sleep(for: .milliseconds(50)) } catch { return }
                    continue
                }
                reconciling = true
                await reconcile(epoch)
                reconciling = false
                do { try await Task.sleep(for: .seconds(5)) } catch { return }
            }
        }
    }
    func foreground() {
        session = UUID().uuidString
        foregroundRecovery = true
        isForeground = true
        if isPreviewActive {
            // The test is over once its time is up or its activity is gone.
            if let previewActivity, previewActivity.content.state.endDate <= now()
                || previewActivity.activityState == .ended || previewActivity.activityState == .dismissed { endPreview() }
            return
        }
        reconfigure()
    }
    /// The app left the screen: from here an activity can only be reserved, not started.
    func leaveForeground() { isForeground = false; didLeaveForeground?() }
    func reset() {
        generation += 1
        end()
        resetPushService?()
        lastSnapshot = nil
        occurrences = []
        displayPriorities = [:]
        loadedAccount = nil
        ledger = [:]
        defaults.removeObject(forKey: Attributes.broadcastCoursesKey)
        defaults.removeObject(forKey: "cpu.liveActivity.account")
        localHandoffComplete = false
    }
    func end() {
        generation += 1
        refreshTask?.cancel(); refreshTask = nil
        previewEndTask?.cancel(); previewEndTask = nil
        previewObserver?.cancel(); previewObserver = nil
        previewActivity = nil
        isPreviewActive = false
        dismissalPrompt = nil
        startNow = []
        let previous = retirement
        retirement = Task { @MainActor [weak self] in
            await previous?.value
            await self?.retire(reason: "disabled")
        }
    }
    /// End every activity. Each is marked first, so that its going is not taken for the
    /// user's doing and it can be arranged again. One already settled keeps its record.
    private func retire(reason: String) async {
        for a in await refreshActivities() {
            if let id = a.attributes.occurrenceId, ledger[id]?.state != "terminal" { mark(id, state: "missing", reason: reason) }
            await a.end(nil, dismissalPolicy: .immediate)
        }
    }
    /// Read the system's activities off the main actor and keep the result.
    @discardableResult
    private func refreshActivities() async -> [Activity<Attributes>] {
        let list = await LiveActivitySystem.activities()
        let ids = Set(list.map(\.id))
        // One the system has stopped listing says itself how it went.
        let current = now()
        for a in systemActivities where !ids.contains(a.id) && (a.activityState == .ended || a.activityState == .dismissed) { noteGone(a, at: current) }
        systemActivities = list
        registryLoaded = true
        shown.formIntersection(ids)
        for (id, observer) in stateObservers where !ids.contains(id) { observer.cancel(); stateObservers[id] = nil }
        return list
    }
    /// Watch one activity to know that it was on screen: only one that was can have been
    /// swiped away by the user, and the app may have been suspended while it appeared. Its
    /// going is written down here as well: by the next pass the system may no longer list it.
    private func observe(_ activity: Activity<Attributes>) {
        let id = activity.id
        if activity.activityState == .active || activity.activityState == .stale { shown.insert(id) }
        guard stateObservers[id] == nil else { return }
        stateObservers[id] = Task { @MainActor [weak self] in
            for await state in activity.activityStateUpdates {
                guard !Task.isCancelled else { return }
                if state == .active || state == .stale { self?.shown.insert(id) }
                if state == .ended || state == .dismissed {
                    if let self { noteGone(activity, at: now()) }
                    break
                }
            }
            guard !Task.isCancelled else { return }
            self?.stateObservers[id] = nil
        }
    }
    /// An activity that ended or left the screen without this controller ending it (which
    /// leaves a reason in the ledger first). Past its time it is finished; swiped away, the
    /// user is asked about it (`dismissalPrompt`); otherwise it is missing and may come back.
    private func noteGone(_ a: Activity<Attributes>, at current: Date) {
        guard let id = a.attributes.occurrenceId, ledger[id]?.activityID == a.id, ledger[id]?.cancellation == nil else { return }
        // Only an activity that was on screen can have been swiped away by the
        // user; a reservation the system dropped proves nothing.
        let swiped = a.activityState == .dismissed && (shown.contains(a.id) || ["active", "dismissed"].contains(ledger[id]?.state ?? ""))
        let next = (a.attributes.reservationEnd ?? current) <= current ? "terminal" : swiped ? "dismissed" : "missing"
        guard ledger[id]?.state != next else { return }
        if ledger[id]?.session != session {
            ledger[id]?.state = next; persist()
        } else { mark(id, state: next) }
    }
    /// A background wake-up: take down what is over, bring what is on screen up to date and
    /// ask to be woken again at the next end. The app may have been launched for this with no
    /// timetable loaded, so the states come from what was saved for the widget.
    func reconcileInBackground() async {
        await retirement?.value
        let current = now()
        let saved = defaults.data(forKey: Attributes.broadcastCoursesKey).flatMap { try? JSONDecoder().decode([Attributes.LocalCourse].self, from: $0) } ?? []
        var next: Date?
        for a in await refreshActivities() where a.activityState != .ended && a.activityState != .dismissed {
            let end = a.attributes.reservationEnd ?? a.content.state.endDate
            if !isEnabled || end <= current {
                mark(a.attributes.occurrenceId, state: end <= current ? "terminal" : "missing", reason: end <= current ? "finished" : "disabled")
                await a.end(nil, dismissalPolicy: .immediate)
                continue
            }
            next = min(next ?? end, end)
            guard a.activityState == .active || a.activityState == .stale,
                  let course = saved.first(where: { $0.occurrenceId == a.attributes.occurrenceId && $0.accountScope == a.attributes.accountScope }),
                  let segments = course.segments else { continue }
            let state = a.content.state.resolvedForBroadcast(attributes: a.attributes, now: current, cachedCourses: saved)
            guard state.phase != .idle else { continue }
            let change = Attributes.nextChange(segments, companions: course.companions, mode: course.mode ?? .whole, after: current) ?? end
            await a.update(ActivityContent(state: state, staleDate: min(change, end), relevanceScore: Self.relevance(state)))
        }
        // The system runs a refresh once: ask again for the next activity to take down.
        if let next { scheduleBackgroundWakeup?(next) }
    }
    private func valid(_ epoch: Int) -> Bool { epoch == generation && isEnabled && !isPreviewActive && lastSnapshot?.auth.authenticated == true && !Task.isCancelled }
    private func mark(_ id: String?, state: String, reason: String? = nil) {
        guard let id, var entry = ledger[id] else { return }
        entry.state = state; entry.cancellation = reason; entry.session = session
        ledger[id] = entry; persist()
    }
    private func record(_ c: Occurrence, state: String, activityID: String? = nil) {
        ledger[c.id] = LedgerEntry(state: state, activityID: activityID, generation: generation,
            plannedStart: c.plannedStart, session: session, signature: c.signature + (timing?.scheduleVersion ?? ""))
        persist()
    }
    private func state(_ c: Occurrence) -> State {
        let timeline = Attributes.resolveTimeline(c.segments, mode: timingMode, now: now())!
        let phase: State.Phase = timeline.phase == .finished ? .idle : timeline.phase == .upcoming ? .upcoming : timeline.phase == .intermission ? .intermission : .inProgress
        var state = State(phase: phase, courseName: c.name, teacher: c.teacher, location: c.location, periodLabel: c.periodLabel,
            dateLabel: Self.dateLabel(day: c.dateKey, week: c.week), weekRangeLabel: c.weekRangeLabel,
            startDate: phase == .inProgress ? timeline.start : timeline.target,
            endDate: phase == .upcoming ? timeline.finalEnd : timeline.courseEnd,
            adjustmentNote: c.adjustmentNote, updatedAt: now())
        state.companion = Attributes.resolveCompanion(c.companions, mode: timingMode, now: now())
        if c.isAgenda { state.agenda = true }
        state.person = c.person
        return state
    }
    /// With a class on and the next one already counting down, the one in class has the island.
    static func relevance(_ state: State) -> Double {
        state.phase == .inProgress || state.companion?.phase == .inProgress ? 100 : 60
    }
    /// What an activity is given. It goes stale at its next display change (class starting, a
    /// period or a break ending): the system redraws it then and the widget resolves the new
    /// phase, even when the push for that boundary is late.
    private func content(_ c: Occurrence) -> ActivityContent<State> {
        let state = self.state(c)
        let change = Attributes.nextChange(c.segments, companions: c.companions, mode: timingMode, after: now()) ?? c.leaves
        return ActivityContent(state: state, staleDate: min(change, c.leaves), relevanceScore: Self.relevance(state))
    }
    private func attributes(_ c: Occurrence, channel: String?) -> Attributes {
        var a = Attributes(semester: lastSnapshot?.data?.currentSemester ?? "", dateKey: c.dateKey, week: c.week,
            broadcastWindow: String(c.endPeriod), broadcastChannel: channel, reservationStart: c.start, reservationEnd: c.leaves, reminderDate: c.plannedStart)
        a.occurrenceId = c.id; a.accountScope = loadedAccount; a.scheduleId = timing?.scheduleId; a.scheduleVersion = timing?.scheduleVersion
        return a
    }
    private func channel(_ c: Occurrence) -> String? {
        guard let timing, c.start.timeIntervalSince1970 < timing.usableUntil, c.end.timeIntervalSince1970 <= timing.broadcastUntil else { return nil }
        // A 日程 is ended by the clock mark at or after the moment it leaves.
        if c.isAgenda { return Self.clockLabel(c.leaves, clock: timing.clock, timezone: timing.timezone).flatMap { timing.clock?.channels[$0] } }
        // 上课时收起: the channel of the first period's start ends it; otherwise the last period's end does.
        if c.visibleEnd != nil { return timing.windows.first { $0.id == String(c.segments[0].period) }?.startChannelID }
        return timing.windows.first { $0.id == String(c.endPeriod) }?.channelID
    }
    /// The mark ("0805") whose channel ends something due at `date`: that minute if it is a mark, else the next; past the last, midnight.
    static func clockLabel(_ date: Date, clock: TimingConfig.Clock?, timezone: String) -> String? {
        guard let clock, clock.stepMinutes > 0, let zone = TimeZone(identifier: timezone) else { return nil }
        let local = date.timeIntervalSince1970 + TimeInterval(zone.secondsFromGMT(for: date))
        let minute = Int((local.truncatingRemainder(dividingBy: 86400) / 60).rounded(.up))
        let mark = Int((Double(minute) / Double(clock.stepMinutes)).rounded(.up)) * clock.stepMinutes % 1440
        return String(format: "%02d%02d", mark / 60, mark % 60)
    }
    /// The 日程 that get an activity: with a time, still ahead, in the next week.
    private func agendaOccurrences() -> [Occurrence] {
        guard showsAgenda, supportsAgenda else { return [] }
        let current = now()
        return agenda.compactMap { entry in
            let end = max(entry.end ?? entry.start, entry.start)
            guard end > current, entry.start < current.addingTimeInterval(7 * 86400) else { return nil }
            let plannedStart = entry.start.addingTimeInterval(-leadTime)
            return Occurrence(id: entry.id, supersedes: [], name: entry.title, teacher: "", location: entry.location,
                periodLabel: "日程", dateKey: entry.dateKey, week: 0, weekRangeLabel: "", adjustmentNote: "",
                segments: [Attributes.Segment(period: 0, startAt: entry.start, endAt: end)], plannedStart: plannedStart,
                // An activity lasts eight hours at most: a longer 日程 is shown until it starts.
                visibleEnd: end.timeIntervalSince(plannedStart) >= 8 * 3600 ? entry.start : nil, isAgenda: true)
        }
    }
    struct RemoteNote: Codable, Equatable { let occurrenceId: String; let startAt: Double; let endAt: Double }
    /// 日程 for the remote plan: an identity and two times, nothing else.
    func remoteNotes() -> [RemoteNote] {
        guard isEnabled, ActivityAuthorizationInfo().areActivitiesEnabled else { return [] }
        return occurrences.filter { $0.isAgenda && $0.leaves > now() }.map {
            RemoteNote(occurrenceId: $0.id, startAt: $0.start.timeIntervalSince1970, endAt: $0.end.timeIntervalSince1970)
        }
    }
    private func reconcile(_ epoch: Int) async {
        await retirement?.value
        guard epoch == generation, !Task.isCancelled, !isPreviewActive else { return }
        guard valid(epoch), ActivityAuthorizationInfo().areActivitiesEnabled else {
            await retire(reason: "unavailable"); status = isEnabled ? .unavailable("请登录并允许实时活动。") : .disabled; return
        }
        let current = now()
        if let prompt = dismissalPrompt, !occurrences.contains(where: { $0.id == prompt.id && asksAfterDismissal($0, at: current) }) { dismissalPrompt = nil }
        var seen = Set<String>()
        let registry = await refreshActivities()
        for a in registry {
            guard valid(epoch) else { return }
            guard a.activityState != .ended && a.activityState != .dismissed else {
                noteGone(a, at: current)
                continue
            }
            observe(a)
            let id = a.attributes.occurrenceId ?? ""
            let c = occurrences.first { $0.id == id }
            let active = a.activityState == .active || a.activityState == .stale
            let changed = c.map { a.attributes.reservationStart != $0.start || a.attributes.reservationEnd != $0.leaves || a.attributes.scheduleVersion != timing?.scheduleVersion || ledger[id]?.signature != nil && ledger[id]?.signature != $0.signature + (timing?.scheduleVersion ?? "") } ?? true
            if active, ledger[id] == nil {
                if let c { record(c, state: "active", activityID: a.id) }
                else if !id.isEmpty {
                    ledger[id] = LedgerEntry(state: "active", activityID: a.id, generation: generation, plannedStart: a.attributes.reminderDate ?? current, session: session, signature: "")
                    persist()
                }
            }
            if a.attributes.accountScope != loadedAccount || c == nil || c!.leaves <= current || ledger[id]?.state == "terminal" || active && changed {
                if active {
                    if let c, ledger[id] == nil { record(c, state: "active", activityID: a.id) }
                    mark(id, state: "terminal", reason: "courseChanged")
                }
                else { mark(id, state: "missing", reason: "reconfigure") }
                await a.end(nil, dismissalPolicy: .immediate)
                continue
            }
            guard let c else { continue }
            if seen.contains(id) { await a.end(nil, dismissalPolicy: .immediate); continue }
            if !active && (changed || a.attributes.reminderDate != c.plannedStart || a.attributes.broadcastChannel != channel(c)) {
                mark(id, state: "missing", reason: "reconfigure")
                // State is rechecked immediately before cancelling a reservation.
                if a.activityState == .active || a.activityState == .stale { continue }
                await a.end(nil, dismissalPolicy: .immediate)
                continue
            }
            if !active, isForeground, c.plannedStart.addingTimeInterval(Self.overdueReservationGrace) <= current {
                // Its reminder time passed a while ago and the system has not started it (low
                // power, a missed wake-up). With the app open it is started now instead.
                mark(id, state: "missing", reason: "overdue")
                if a.activityState == .active || a.activityState == .stale { continue }
                await a.end(nil, dismissalPolicy: .immediate)
                startNow.insert(id)
                continue
            }
            seen.insert(id)
            record(c, state: active ? "active" : "pending", activityID: a.id)
            if active { await a.update(content(c)) }
        }
        guard valid(epoch) else { return }
        for c in occurrences where c.leaves <= current {
            if ledger[c.id] != nil { mark(c.id, state: "terminal", reason: "finished") }
        }
        // 上课时收起: a class or a period that follows another with no gap has no time before it to show in.
        let targets = occurrences.filter {
            $0.leaves > current && $0.start < current.addingTimeInterval(7 * 86400) && ($0.visibleEnd == nil || $0.plannedStart < $0.leaves)
        }
        failures = [:]
        var arranged = 0
        // What the status row says of this pass: the system's quota was full, or a request failed otherwise.
        var quotaReached = false
        var requestFailed = false
        for c in targets {
            guard valid(epoch) else { return }
            if seen.contains(c.id) { arranged += 1; continue }
            if ledger[c.id]?.state == "terminal", ledger[c.id]?.cancellation == "skipped" { failures[c.id] = "本次课程不再提醒"; continue }
            if ledger[c.id]?.state == "terminal" || c.supersedes.contains(where: { committedRemote.contains($0) || ["terminal", "active"].contains(ledger[$0]?.state ?? "") }) { record(c, state: "terminal"); failures[c.id] = "本次课程变更后已终止"; continue }
            if let entry = ledger[c.id], ["active", "pending", "requesting"].contains(entry.state), entry.cancellation == nil, c.plannedStart <= current {
                // System absence is not proof of dismissal. Suppress within this
                // session; a new foreground session is allowed to recover.
                if entry.session == session { mark(c.id, state: "missing") }
            }
            if let entry = ledger[c.id], entry.state == "dismissed", entry.cancellation == nil, !c.isAgenda {
                // Swiped away: whether it comes back is the user's to say (`dismissalPrompt`).
                if dismissalPrompt == nil, asksAfterDismissal(c, at: current) { dismissalPrompt = DismissalPrompt(id: c.id, name: c.name) }
                failures[c.id] = "已手动移除"; continue
            }
            if let entry = ledger[c.id], ["dismissed", "missing"].contains(entry.state), entry.session == session, entry.cancellation == nil {
                failures[c.id] = "下次打开 App 时恢复"; continue
            }
            guard c.leaves.timeIntervalSince(c.plannedStart) < 8 * 3600, c.plannedStart < c.leaves else { failures[c.id] = "课程及提醒达到 8 小时上限"; continue }
            if committedRemote.contains(c.id), c.plannedStart > current { failures[c.id] = "已有远程提交记录，等待核对"; continue }
            var channelID = channel(c)
            var scheduled = false
            // Due and wanted on screen now: started without a reservation, which the system
            // only allows while the app is on screen.
            let immediate = startNow.remove(c.id) != nil && isForeground && c.plannedStart <= current
            if #available(iOS 26.0, *) {
                guard localHandoffComplete else { failures[c.id] = "等待完成启动方式切换"; continue }
                guard channelID != nil else { failures[c.id] = "频道缺失或映射已过期"; continue }
                scheduled = !immediate
            } else if remoteStartsEnabled {
                guard c.plannedStart <= current else { continue }
                guard foregroundRecovery, let recoverRemote else { continue }
                do { channelID = try await recoverRemote(c.id) }
                catch { failures[c.id] = "等待联网协调前台恢复"; continue }
                guard valid(epoch) else { return }
                guard channelID != nil else { failures[c.id] = "结束频道未就绪"; continue }
            } else {
                guard c.plannedStart <= current else { continue }
                if #available(iOS 18.0, *) { failures[c.id] = "等待启动配置"; continue }
            }
            guard c.leaves > now().addingTimeInterval(scheduled ? 1 : 0) else { continue }
            do {
                // A week of courses is a run of such calls, each made off the main actor
                // (`LiveActivitySystem`): hang reports showed 1.2 to 3 seconds here.
                try await request(c, channel: channelID, scheduled: scheduled)
                arranged += 1
                guard valid(epoch) else { return }
            } catch is CancellationError {
                return
            } catch {
                failures[c.id] = error.localizedDescription
                mark(c.id, state: "retryableFailure")
                if isCapacityError(error) { quotaReached = true } else { requestFailed = true }
                if isCapacityError(error), #available(iOS 26.0, *) {
                    // Replace at most one strictly later pending reservation.
                    let candidates = await refreshActivities().filter { a in
                        a.activityState == .pending && a.attributes.accountScope == loadedAccount && (a.attributes.reminderDate ?? .distantPast) > c.plannedStart
                    }.sorted { ($0.attributes.reminderDate ?? .distantPast) > ($1.attributes.reminderDate ?? .distantPast) }
                    guard let victim = candidates.first, let old = occurrences.first(where: { $0.id == victim.attributes.occurrenceId }) else { break }
                    mark(old.id, state: "missing", reason: "capacityRebalance")
                    guard valid(epoch), victim.activityState == .pending else { break }
                    await victim.end(nil, dismissalPolicy: .immediate)
                    guard valid(epoch) else { return }
                    failures[old.id] = "名额优先用于近期课程"
                    do { try await request(c, channel: channelID, scheduled: true); arranged += 1; failures[c.id] = nil }
                    catch is CancellationError { return }
                    catch {
                        failures[c.id] = error.localizedDescription
                        mark(c.id, state: "retryableFailure")
                        if !isCapacityError(error) {
                            do { try await request(old, channel: channel(old), scheduled: true) }
                            catch { mark(old.id, state: "retryableFailure", reason: "capacityRebalance") }
                        }
                        break
                    }
                }
            }
        }
        guard valid(epoch) else { return }
        let standing = await refreshActivities().filter { $0.activityState != .ended && $0.activityState != .dismissed }
        guard valid(epoch) else { return }
        let successful = Set(standing.filter { $0.attributes.accountScope == loadedAccount }.compactMap { $0.attributes.occurrenceId })
        arranged = targets.filter { successful.contains($0.id) }.count
        coverageStatus = "未来 7 天共 \(targets.count + unsupported.count) 次，已安排 \(arranged) 次"
        if let first = unsupported.first { coverageStatus += "；\(first)" }
        if let missing = targets.first(where: { !successful.contains($0.id) }) { coverageStatus += "；\(missing.dateKey) \(missing.name)：\(failures[missing.id] ?? "等待安排")" }
        let unresolvedCount = conflicts.filter { $0.selectedSource == nil }.count
        if unresolvedCount > 0 { coverageStatus += "；\(unresolvedCount) 个节次冲突待选择" }
        // A full quota is said as such: the classes without a place are arranged in a later pass,
        // and the notifications of 课程通知 are not affected.
        if quotaReached { status = .limited("系统的实时活动数量已达上限，通知提醒仍按原设置安排。") }
        else if requestFailed { status = .failed("部分提醒暂时没能安排，稍后会自动重试。") }
        else { status = currentActivity == nil ? .waiting : .active }
        // Without a push at its end (offline), a wake-up then still takes the activity down.
        if let end = standing.compactMap(\.attributes.reservationEnd).filter({ $0 > current }).min() { scheduleBackgroundWakeup?(end) }
    }
    private func isCapacityError(_ error: Error) -> Bool {
        // ActivityKit exposes a named error, never infer quota from arbitrary text.
        #if os(iOS)
        guard let error = error as? ActivityAuthorizationError else { return false }
        return error == .globalMaximumExceeded || error == .targetMaximumExceeded
        #else
        return (error as NSError).domain == "ActivityKit.capacity"
        #endif
    }
    private func request(_ c: Occurrence, channel: String?, scheduled: Bool) async throws {
        record(c, state: "requesting")
        // Before iOS 18 an activity cannot follow a channel: it is started without one.
        var followed: String?
        if #available(iOS 18.0, *) { followed = channel }
        let attributes = self.attributes(c, channel: followed)
        let activity = try await LiveActivitySystem.request(attributes: attributes, content: content(c),
            alertTitle: c.isAgenda ? "日程提醒" : "课程提醒", alertBody: c.name,
            start: scheduled ? max(c.plannedStart, now().addingTimeInterval(1)) : nil)
        // The call cannot be interrupted. One that returns after the user signed out, switched
        // the activities off or started the test has nothing left here to end it: it goes at once.
        guard isEnabled, !isPreviewActive, attributes.accountScope == loadedAccount else {
            await activity.end(nil, dismissalPolicy: .immediate)
            throw CancellationError()
        }
        systemActivities.append(activity)
        record(c, state: scheduled ? "pending" : "active", activityID: activity.id)
        observe(activity)
    }
    struct RemoteStartWindow: Codable, Equatable {
        let occurrenceId: String; let supersedes: [String]; let dateKey: String; let startPeriod: Int; let endPeriod: Int
    }
    func remoteStartWindows() -> [RemoteStartWindow] {
        guard isEnabled, ActivityAuthorizationInfo().areActivitiesEnabled else { return [] }
        return occurrences.filter { !$0.isAgenda && $0.leaves > now() && $0.start < now().addingTimeInterval(370 * 86400) }.map {
            RemoteStartWindow(occurrenceId: $0.id, supersedes: $0.supersedes, dateKey: $0.dateKey, startPeriod: $0.segments[0].period,
                              endPeriod: $0.perPeriod ? $0.segments[0].period : $0.endPeriod)
        }
    }
    /// 上课时收起, a class of the user's own: on screen before each of its periods, from the
    /// reminder to the first and through every break to the next. Each stretch is an activity
    /// of its own, ended by the channel of the period it counts down to. The first keeps the
    /// class's identity; a later one is named after it and its period, so that it is the same
    /// activity from one plan to the next. A period with no break before it gets none.
    static func beforeEachPeriod(_ c: Occurrence) -> [Occurrence] {
        c.segments.indices.map { index in
            let rest = Array(c.segments[index...])
            let suffix = index == 0 ? "" : "-p\(rest[0].period)"
            return Occurrence(id: c.id + suffix, supersedes: c.supersedes.map { $0 + suffix }, name: c.name, teacher: c.teacher, location: c.location,
                periodLabel: index == 0 ? c.periodLabel : periodLabel(start: rest[0].period, end: c.endPeriod), dateKey: c.dateKey, week: c.week,
                weekRangeLabel: c.weekRangeLabel, adjustmentNote: c.adjustmentNote, segments: rest,
                plannedStart: index == 0 ? c.plannedStart : c.segments[index - 1].endAt,
                companions: c.companions, visibleEnd: rest[0].startAt, perPeriod: true, person: c.person)
        }
    }
    private func saveBroadcastCourses() {
        let existing = defaults.data(forKey: Attributes.broadcastCoursesKey).flatMap { try? JSONDecoder().decode([Attributes.LocalCourse].self, from: $0) } ?? []
        // What an activity still on screen shows is kept after its class left the plan. Until
        // the system's activities have been read once, the ledger says which those are.
        let referenced = registryLoaded ? Set(systemActivities.compactMap { $0.attributes.occurrenceId })
            : Set(ledger.filter { ["active", "pending", "requesting"].contains($0.value.state) }.map(\.key))
        var records = existing.filter { record in record.accountScope == loadedAccount && referenced.contains(record.occurrenceId ?? "") && !occurrences.contains(where: { c in c.id == record.occurrenceId }) }
        records += occurrences.map { c in
            var r = Attributes.LocalCourse(dateKey: c.dateKey, period: c.segments[0].period, name: c.name, teacher: c.teacher, location: c.location,
                periodLabel: c.periodLabel, startDate: c.start, endDate: c.end, weekRangeLabel: c.weekRangeLabel, adjustmentNote: c.adjustmentNote)
            r.occurrenceId = c.id; r.accountScope = loadedAccount; r.segments = c.segments; r.mode = timingMode; r.contentVersion = c.signature
            r.companions = c.companions.isEmpty ? nil : c.companions
            if c.isAgenda { r.agenda = true }
            r.person = c.person
            return r
        }
        if let data = try? JSONEncoder().encode(records) { defaults.set(data, forKey: Attributes.broadcastCoursesKey) }
    }
    static func validPeriods(_ values: [NativeSchedulePeriod]) -> [NativeSchedulePeriod] {
        func minutes(_ value: String) -> Int? {
            let parts = value.split(separator: ":", omittingEmptySubsequences: false)
            guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]),
                  (0...23).contains(h), (0...59).contains(m) else { return nil }
            return h * 60 + m
        }
        var seen = Set<Int>()
        return values.filter { period in
            guard (1...48).contains(period.number), let start = minutes(period.startTime),
                  let end = minutes(period.endTime), start < end else { return false }
            return seen.insert(period.number).inserted
        }.sorted { $0.number < $1.number }
    }

    private func expand(_ snapshot: NativeScheduleSnapshot) -> [Occurrence] {
        guard let data = snapshot.data, let calendar = snapshot.calendar else { return [] }
        var dateCalendar = Calendar(identifier: .gregorian)
        dateCalendar.timeZone = TimeZone(identifier: timing?.timezone ?? "Asia/Shanghai")
            ?? TimeZone(secondsFromGMT: 8 * 3600) ?? .gmt
        let rawPeriods = timing?.periods.map { NativeSchedulePeriod(number: $0.id, startTime: $0.start, endTime: $0.end) } ?? snapshot.periods
        // Legacy caches may contain duplicate IDs. Keep the first valid period,
        // matching the order of the school's timetable, without a dictionary trap.
        let periods = Self.validPeriods(rawPeriods)
        if periods.count != rawPeriods.count {
            recoveryMessage = "已忽略重复或无效的作息节次，请联网刷新课表。"
        }
        guard !periods.isEmpty else { coverageStatus = "缺少学校作息表"; return [] }
        var byNumber: [Int: NativeSchedulePeriod] = [:]
        for period in periods { byNumber[period.number] = period }
        unsupported = []
        busyIntervals = []
        var unresolved: [Conflict] = []
        // One timetable's classes. `label` names a timetable being cared about:
        // its conflicts and unsupported times are its publisher's business, so
        // they are skipped quietly instead of being reported to this user.
        let skipped = self.skipped
        func collect(_ data: NativeScheduleResult, _ calendar: NativeScheduleCalendar, label: String?,
                     named: Bool = true, scope: String = "", lead: TimeInterval? = nil) -> [Occurrence] {
            let lead = lead ?? leadTime
            var result: [Occurrence] = []
            for week in calendar.weeks {
                for (dayIndex, day) in week.days.enumerated() {
                    guard let resolved = Self.resolvedDay(date: day, day: dayIndex + 1, week: week.week, calendar: calendar) else { continue }
                    var candidates: [Int: [String: NativeScheduleCourse]] = [:]
                    for cell in data.cells where cell.day == resolved.day {
                        for course in cell.courses where course.weekList.isEmpty || course.weekList.contains(resolved.week) {
                            if course.customStartTime != nil || course.customEndTime != nil {
                                if let startClock = course.customStartTime, let endClock = course.customEndTime,
                                   let start = date(day, time: startClock, calendar: dateCalendar), let end = date(day, time: endClock, calendar: dateCalendar), start < end {
                                    guard label == nil else { continue }
                                    busyIntervals.append(BusyInterval(startAt: start.timeIntervalSince1970, endAt: end.timeIntervalSince1970))
                                    if end > now(), start < now().addingTimeInterval(7 * 86400) { unsupported.append("\(day) \(course.name)：自定义时间暂不支持自动活动") }
                                } else if label == nil { unsupported.append("\(day) \(course.name)：自定义时间无效") }
                                continue
                            }
                            let source = course.nativeId ?? course.sourceKey ?? course.customId.map { "custom:\($0)" } ?? course.id
                            // 这次不显示实时活动: left out of this day only.
                            if label == nil, skipped.contains("\(day)|\(source)") { continue }
                            if let start = course.startSlot, let end = course.endSlot,
                               (byNumber[start] == nil || byNumber[end] == nil || start > end) {
                                if label == nil, let midnight = date(day, time: "00:00", calendar: dateCalendar),
                                   midnight.addingTimeInterval(86400) > now(), midnight < now().addingTimeInterval(7 * 86400) {
                                    unsupported.append("\(day) \(course.name)：自定义时间或节次无法对应学校作息")
                                }
                                continue
                            }
                            let range = NativeSchedulePeriod.normalizedRange(bigSlot: cell.bigSlot, startSlot: course.startSlot, endSlot: course.endSlot, periods: periods)
                            guard range.start <= range.end else { continue }
                            for period in range.start...range.end { candidates[period, default: [:]][source] = course }
                        }
                    }
                    var selected: [(Int, String, NativeScheduleCourse)] = []
                    var blocked = Set<String>()
                    let priorities = label == nil ? displayPriorities[data.currentSemester] ?? [:] : [:]
                    for period in candidates.keys.sorted() {
                        let options = candidates[period]!
                        let key = "\(data.currentSemester):\(day):\(period)"
                        let preferred = options.count > 1
                            ? NativeSchedulePriority.preferred(among: options.mapValues(\.name), priorities: priorities) : nil
                        let chosen = options.count == 1 ? options.keys.first
                            : preferred ?? choices[key].flatMap { options[$0] != nil ? $0 : nil }
                        if options.count > 1, preferred == nil, label == nil {
                            unresolved.append(Conflict(id: key, dateKey: day, period: period,
                                options: options.keys.sorted().map { Conflict.Option(id: $0, name: options[$0]!.name) }, selectedSource: chosen))
                        }
                        if let chosen, let course = options[chosen] { selected.append((period, chosen, course)) }
                        else { blocked.formUnion(options.keys) }
                    }
                    selected.removeAll { blocked.contains($0.1) }
                    var runs: [[(Int, String, NativeScheduleCourse)]] = []
                    for item in selected {
                        if let previous = runs.last?.last, previous.1 == item.1, previous.0 + 1 == item.0 { runs[runs.count - 1].append(item) }
                        else { runs.append([item]) }
                    }
                    // A whole-day practical would pass the eight hours an activity may last and
                    // get none: it is cut between two periods into activities that follow each other.
                    runs = runs.flatMap { run -> [[(Int, String, NativeScheduleCourse)]] in
                        var pieces: [[(Int, String, NativeScheduleCourse)]] = []
                        var opening = Date.distantPast
                        for item in run {
                            guard let period = byNumber[item.0], let start = date(day, time: period.startTime, calendar: dateCalendar),
                                  let end = date(day, time: period.endTime, calendar: dateCalendar) else {
                                if pieces.isEmpty { pieces.append([item]) } else { pieces[pieces.count - 1].append(item) }
                                continue
                            }
                            if pieces.isEmpty || end.timeIntervalSince(opening) >= Self.longestRun { pieces.append([item]); opening = start }
                            else { pieces[pieces.count - 1].append(item) }
                        }
                        return pieces
                    }
                    let grouped = Dictionary(grouping: runs, by: { $0[0].1 })
                    for (source, sourceRuns) in grouped {
                        // `scope` keeps another person's identities apart from the user's own.
                        let key = "\(scope)\(data.currentSemester):\(day):\(source)"
                        let old = identityRecords[key] ?? []
                        let unchanged = old.count == sourceRuns.count
                        var records: [IdentityRecord] = []
                        for (index, run) in sourceRuns.enumerated() {
                            let numbers = run.map { $0.0 }
                            // A boundary edit keeps identity; a split/merge records all
                            // replaced identities, preventing already-started fragments from restarting.
                            let record: IdentityRecord
                            if unchanged { record = IdentityRecord(id: old[index].id, periods: numbers, supersedes: old[index].supersedes) }
                            else { record = IdentityRecord(id: UUID().uuidString, periods: numbers, supersedes: old.map(\.id)) }
                            records.append(record)
                            let segments = numbers.compactMap { p -> Attributes.Segment? in
                                guard let period = byNumber[p], let start = date(day, time: period.startTime, calendar: dateCalendar), let end = date(day, time: period.endTime, calendar: dateCalendar) else { return nil }
                                return Attributes.Segment(period: p, startAt: start, endAt: end)
                            }
                            guard segments.count == numbers.count, let first = segments.first else { continue }
                            let course = run[0].2
                            result.append(Occurrence(id: record.id, supersedes: record.supersedes,
                                name: named ? (label.map { "\($0)：\(course.name)" } ?? course.name) : course.name, teacher: course.teacher ?? "", location: ScheduleClassroom.only(course.location ?? ""),
                                periodLabel: Self.periodLabel(start: numbers[0], end: numbers.last!), dateKey: day, week: week.week,
                                weekRangeLabel: course.weeks, adjustmentNote: resolved.note, segments: segments, plannedStart: first.startAt.addingTimeInterval(-lead)))
                        }
                        identityRecords[key] = records
                    }
                }
            }
            return result
        }
        var result = collect(data, calendar, label: nil)
        let ownIDs = Set(result.map(\.id))
        if let partner, let theirData = partner.data, let theirCalendar = partner.calendar {
            // The partner of the couple timetable. A course of theirs that runs
            // around one of the user's is shown in that activity, on a row of
            // its own; one that meets none gets an activity of its own.
            let label = partnerLabel?.trimmedNonEmpty ?? "TA"
            let theirs = collect(theirData, theirCalendar, label: label, named: false, scope: "ta:", lead: sharedLeadTime)
            func clean(_ name: String) -> String { name.components(separatedBy: .whitespacesAndNewlines).joined() }
            for index in result.indices {
                let own = result[index]
                result[index].companions = theirs
                    .filter { $0.start < own.end && own.plannedStart < $0.end }
                    .sorted { $0.start < $1.start }
                    .map { other in
                        Attributes.Companion(label: label, name: other.name, teacher: other.teacher, location: other.location,
                            periodLabel: other.periodLabel, segments: other.segments,
                            together: clean(other.name) == clean(own.name) && other.start == own.start && other.end == own.end,
                            hue: partnerHue, ownHue: ownHue)
                    }
            }
            let own = result
            result += theirs.filter { other in !own.contains { $0.start < other.end && other.start < $0.end } }.map { other in
                Occurrence(id: other.id, supersedes: other.supersedes, name: "\(label)：\(other.name)", teacher: other.teacher,
                    location: other.location, periodLabel: other.periodLabel, dateKey: other.dateKey, week: other.week,
                    weekRangeLabel: other.weekRangeLabel, adjustmentNote: other.adjustmentNote, segments: other.segments,
                    plannedStart: other.plannedStart, person: label)
            }
        }
        if let companion, let label = companionLabel?.trimmedNonEmpty,
           let theirData = companion.data, let theirCalendar = companion.calendar {
            // The user's own class wins a clash: one activity shows at a time,
            // and the server rejects a plan whose classes overlap.
            let own = result
            result += collect(theirData, theirCalendar, label: label, lead: sharedLeadTime).filter { theirs in
                !own.contains { $0.start < theirs.end && theirs.start < $0.end }
            }
        }
        result.sort { ($0.start, $0.id) < ($1.start, $1.id) }
        var previousEnd = Date.distantPast
        for index in result.indices {
            let busyEnd = busyIntervals.filter { $0.startAt < result[index].start.timeIntervalSince1970 }.map { Date(timeIntervalSince1970: $0.endAt) }.max() ?? .distantPast
            result[index].plannedStart = max(result[index].plannedStart, previousEnd, busyEnd)
            previousEnd = max(previousEnd, result[index].end)
            if collapsesInClass { result[index].visibleEnd = result[index].start }
        }
        // 上课时收起: the user's own class is also shown in each of its breaks, counting down to
        // the next period. Someone else's class stays one activity, gone when it starts.
        if collapsesInClass { result = result.flatMap { ownIDs.contains($0.id) ? Self.beforeEachPeriod($0) : [$0] } }
        var protectedIDs = Set(ledger.filter { $0.value.state == "terminal" || $0.value.state == "active" }.map(\.key)).union(committedRemote)
        var changed = true
        while changed {
            changed = false
            for records in identityRecords.values {
                for record in records where record.supersedes.contains(where: { protectedIDs.contains($0) }) {
                    if protectedIDs.insert(record.id).inserted { changed = true }
                }
            }
        }
        for c in result where protectedIDs.contains(c.id) && !committedRemote.contains(c.id) && ledger[c.id] == nil { record(c, state: "terminal") }
        conflicts = unresolved
        persist()
        return result
    }
    func startPreview() {
        guard isEnabled else {
            status = .disabled
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            status = .unavailable("请在系统设置中允许“实时活动”。")
            return
        }

        refreshTask?.cancel()
        refreshTask = nil
        previewEndTask?.cancel()
        previewEndTask = nil
        previewObserver?.cancel()
        previewObserver = nil
        previewActivity = nil
        previewRun += 1
        let run = previewRun
        isPreviewActive = true
        dismissalPrompt = nil
        status = .waiting

        // Fifteen minutes of a class that began twenty minutes ago.
        let start = now().addingTimeInterval(-20 * 60)
        var remaining: TimeInterval = 15 * 60
#if DEBUG
        // `CPU_DEBUG_LIVE_MINUTES=215` leaves that long, as a four-period afternoon does.
        if let minutes = ProcessInfo.processInfo.environment["CPU_DEBUG_LIVE_MINUTES"].flatMap(Double.init), minutes > 0 {
            remaining = minutes * 60
        }
#endif
        let end = now().addingTimeInterval(remaining)
        var state = ScheduleLiveActivityAttributes.ContentState(
            phase: .inProgress,
            courseName: "药理学实验",
            teacher: "李老师",
            location: "药学楼 302",
            periodLabel: "第 3-4 节",
            dateLabel: "今天 · 演示",
            weekRangeLabel: "第 3 周",
            startDate: start,
            endDate: end,
            nextCourseName: "药物化学",
            nextCoursePeriod: "第 6 节",
            nextCourseDateLabel: "今天",
            nextCourseWeekRangeLabel: "第 3 周",
            nextCourseTeacher: "王老师",
            nextCourseLocation: "教学楼 101",
            nextCourseStart: end.addingTimeInterval(40 * 60),
            nextCourseEnd: end.addingTimeInterval(130 * 60),
            updatedAt: .now
        )
        // Bound to a partner, the demo shows their row as well: a class of
        // theirs that started a little later and ends earlier.
        if let label = partnerLabel, partner != nil {
            state.companion = .init(label: label, phase: .inProgress, courseName: "临床药理学", teacher: "陈老师",
                                    location: "实验楼 305", periodLabel: "第 3 节",
                                    startDate: start.addingTimeInterval(5 * 60), endDate: now().addingTimeInterval(10 * 60),
                                    hue: partnerHue, ownHue: ownHue)
        }
#if DEBUG
        // `CPU_DEBUG_LIVE_PARTNER=together` shows a class both attend, `upcoming` a class of theirs still to start.
        switch ProcessInfo.processInfo.environment["CPU_DEBUG_LIVE_PARTNER"] {
        case "pair":
            state.companion = .init(label: "小鹿", phase: .inProgress, courseName: "临床药理学", teacher: "陈老师", location: "实验楼 305",
                                    periodLabel: "第 3 节", startDate: start.addingTimeInterval(5 * 60), endDate: now().addingTimeInterval(10 * 60),
                                    hue: 268, ownHue: 42)
        case "upcoming":
            state.companion = .init(label: "小鹿", phase: .upcoming, courseName: "临床药理学", location: "实验楼 305",
                                    periodLabel: "第 4 节", startDate: now().addingTimeInterval(12 * 60), endDate: end)
        case "together":
            state.companion = .init(label: "小鹿", phase: .inProgress, courseName: "药理学实验", location: "药学楼 302",
                                    periodLabel: "第 3-4 节", startDate: start, endDate: end, together: true)
        default: break
        }
#endif
        let attributes = ScheduleLiveActivityAttributes(
            semester: "__preview__",
            dateKey: "preview",
            week: 0
        )
        let content = ActivityContent(state: state, staleDate: end, relevanceScore: Self.relevance(state))

        let previous = retirement
        Task { @MainActor [weak self] in
            guard let self else { return }
            // The reservations make way for the test. Marked as its doing, they are arranged
            // again as soon as it ends.
            await previous?.value
            await retire(reason: "preview")
            guard isPreviewActive, isEnabled, run == previewRun else { return }
            do {
                let activity = try await LiveActivitySystem.request(attributes: attributes, content: content,
                                                                    alertTitle: "", alertBody: "", start: nil)
                guard isPreviewActive, run == previewRun else {
                    await activity.end(nil, dismissalPolicy: .immediate)
                    return
                }
                systemActivities.append(activity)
                previewActivity = activity
                status = .active
                observePreview(activity, run: run)
                previewEndTask = Task { @MainActor [weak self] in
                    let seconds = max(1, end.timeIntervalSinceNow)
                    do {
                        try await Task.sleep(for: .seconds(seconds))
                    } catch {
                        return
                    }
                    guard let self, self.isPreviewActive else { return }
                    self.endPreview()
                }
            } catch {
                guard run == previewRun else { return }
                isPreviewActive = false
                status = isCapacityError(error) ? .limited("系统暂无可用的实时活动名额，请稍后重试预览。") : .failed("预览没能启动，请稍后重试。")
            }
        }
    }

    /// Swiped away or ended by the system: the reminders come back as if 结束实时活动测试
    /// had been tapped, instead of staying held back until the test's time is up.
    private func observePreview(_ activity: Activity<Attributes>, run: Int) {
        previewObserver = Task { @MainActor [weak self] in
            for await state in activity.activityStateUpdates {
                guard !Task.isCancelled else { return }
                guard state == .ended || state == .dismissed else { continue }
                guard let self, run == previewRun, isPreviewActive else { return }
                endPreview()
                return
            }
        }
    }

    func endPreview() {
        guard isPreviewActive else { return }
        previewEndTask?.cancel()
        previewEndTask = nil
        isPreviewActive = false
        end()
        if isEnabled, let lastSnapshot {
            accept(lastSnapshot)
        } else if isEnabled {
            status = .waiting
        }
    }

    private static func resolvedDay(
        date: String,
        day: Int,
        week: Int,
        calendar: NativeScheduleCalendar
    ) -> (day: Int, week: Int, note: String)? {
        if let adjustment = calendar.adjustments.first(where: { $0.date == date }) {
            let note = adjustment.note?.trimmedNonEmpty
            if adjustment.kind == "off" { return nil }
            if adjustment.kind == "swap" {
                guard let source = adjustment.source,
                      let sourceWeek = calendar.weeks.first(where: { $0.days.contains(source) }),
                      let index = sourceWeek.days.firstIndex(of: source) else { return nil }
                return (index + 1, sourceWeek.week, note ?? "上 \(Self.shortDate(source)) \(Self.weekdayName(source))的课")
            }
            return (day, week, note ?? "")
        }
        return (day, week, "")
    }

    private static func shortDate(_ value: String) -> String {
        let pieces = value.split(separator: "-")
        guard pieces.count >= 3 else { return value }
        return "\(pieces[pieces.count - 2]).\(pieces[pieces.count - 1])"
    }

    private static func weekdayName(_ value: String) -> String {
        let parts = value.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return "" }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        guard let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) else { return "" }
        let labels = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
        let index = calendar.component(.weekday, from: date) - 1
        return labels.indices.contains(index) ? labels[index] : ""
    }

    private static func periodLabel(start: Int, end: Int) -> String {
        start == end ? "第 " + String(start) + " 节" : "第 " + String(start) + "-" + String(end) + " 节"
    }

    private static func dateLabel(day: String, week: Int) -> String {
        let parts = day.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return week > 0 ? "第 " + String(week) + " 周" : "" }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
        let weekday = date.map { calendar.component(.weekday, from: $0) }
        let labels = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
        let dayLabel = weekday.flatMap { labels.indices.contains($0 - 1) ? labels[$0 - 1] : nil }
        if let dayLabel, week > 0 { return dayLabel + " · 第 " + String(week) + " 周" }
        return dayLabel ?? (week > 0 ? "第 " + String(week) + " 周" : "")
    }

    private func date(_ day: String, time: String, calendar: Calendar) -> Date? {
        let parts = time.split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2, (0...23).contains(parts[0]), (0...59).contains(parts[1]) else { return nil }
        let dateParts = day.split(separator: "-").compactMap { Int($0) }
        guard dateParts.count == 3 else { return nil }
        var components = DateComponents()
        components.year = dateParts[0]
        components.month = dateParts[1]
        components.day = dateParts[2]
        components.hour = parts[0]
        components.minute = parts[1]
        components.second = 0
        return calendar.date(from: components)
    }
}

/// ActivityKit's registry and its requests are synchronous calls into the system that can
/// wait on it for seconds. They are made here, off the main actor, and only their results go
/// back to the controller; nothing of the controller is touched from here.
@available(iOS 17.0, *)
nonisolated enum LiveActivitySystem {
    typealias Attributes = ScheduleLiveActivityAttributes

    @concurrent static func activities() async -> sending [Activity<Attributes>] {
        Activity<Attributes>.activities
    }

    /// With `start` on iOS 26 a reservation that the system starts then, with its alert;
    /// otherwise an activity that starts now. It follows the attributes' channel when it has one.
    @concurrent static func request(attributes: Attributes, content: ActivityContent<Attributes.ContentState>,
                                    alertTitle: String, alertBody: String, start: Date?) async throws -> sending Activity<Attributes> {
        if #available(iOS 26.0, *), let start, let channel = attributes.broadcastChannel {
            return try Activity.request(attributes: attributes, content: content, pushType: .channel(channel), style: .standard,
                alertConfiguration: AlertConfiguration(title: LocalizedStringResource(stringLiteral: alertTitle),
                                                       body: LocalizedStringResource(stringLiteral: alertBody), sound: .default),
                start: start)
        }
        if #available(iOS 18.0, *), let channel = attributes.broadcastChannel {
            return try Activity.request(attributes: attributes, content: content, pushType: .channel(channel))
        }
        return try Activity.request(attributes: attributes, content: content, pushType: nil)
    }
}
