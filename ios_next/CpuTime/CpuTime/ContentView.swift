import Combine
import Photos
import SwiftUI
import CoreSpotlight
import UIKit
import UserNotifications

extension Color {
    /// Keep native controls aligned with the Web brand instead of relying on
    /// the system blue accent that a presented sheet may inherit.
    static var cpuBrand: Color { Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255) }
}

@main
struct CpuTimeApp: App {
    @UIApplicationDelegateAdaptor(CpuTimeAppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup {
            if #available(iOS 17.0, *) {
#if DEBUG
                let canvases = DebugDisplayCanvas<ContentView>.canvases
                if NativeWidgetGallery.isRequested {
                    // `CPU_DEBUG_WIDGET_GALLERY=1`: every widget at its real size, see ios_next/README.md.
                    NativeWidgetGallery()
                } else if !canvases.isEmpty {
                    DebugDisplayCanvas(canvases: canvases) { ContentView() }
                } else {
                    ContentView()
                }
#else
                ContentView()
#endif
            } else {
                LegacyWebView()
            }
        }
    }
}

final class CpuTimeAppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // BGTaskScheduler raises if a handler is registered after launch
        // finishes; SwiftUI's first onAppear is too late on iOS 18.
        if #available(iOS 17.0, *) {
            LiveActivityBackgroundRefresh.shared.register()
            // Set before launch finishes, so a tapped 日程 reminder that
            // launched the app is delivered here.
            UNUserNotificationCenter.current().delegate = self
            NativeScheduleNotifications.registerCategories()
        }
        // Subscribe early: MetricKit delivers pending crash reports at launch.
        ClientDiagnosticsCollector.shared.start()
        // Newer App Store versions are announced over the native timetable.
        AppUpdatePrompt.shared.start()
        // So is the question that follows a Live Activity being swiped away.
        if #available(iOS 17.0, *) { LiveActivityDismissalPrompt.shared.start() }
        // Timetable pictures and calendar files a closed share sheet missed.
        Task.detached(priority: .utility) { NativeShareFiles.removeAbandonedFiles() }
        return true
    }

    /// 日程 reminders also show while the app is open; anything else keeps
    /// the system's default of not showing.
    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        guard #available(iOS 17.0, *),
              NativeAgendaReminders.isAgenda(notification) || NativeScheduleNotifications.isOurs(notification) else { return [] }
        return [.banner, .list, .sound]
    }

    /// A tapped 日程 reminder opens its item on the Web page.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard #available(iOS 17.0, *) else { return }
        // 课前提醒, a partner's class ending, a changed timetable: these open the timetable.
        if await NativeScheduleNotifications.handle(response) { return }
        let info = response.notification.request.content.userInfo
        guard let id = info[NativeAgendaReminders.itemKey] as? String else { return }
        let date = info[NativeAgendaReminders.dateKey] as? String ?? ""
        await NativeAgendaService.shared.openFromNotification(id: id, date: date)
    }
}

@available(iOS 17.0, *)
struct ContentView: View {
    @StateObject private var webSession = HybridWebViewStore()
    @StateObject private var scheduleStore: NativeScheduleStore
    @StateObject private var shell = NativeShellCoordinator()
    @StateObject private var watchSchedule = PhoneWatchScheduleStore()
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("CPUHasSeenWelcomeV3") private var hasSeenWelcome = false
    /// A course was picked in system search while signed out.
    @State private var spotlightNeedsLogin = false
    private let debugMockSchedule: Bool
    private let debugAssistant: Bool
    private let debugAssistantMenu: Bool

    init() {
#if DEBUG
        self.debugAssistant = ProcessInfo.processInfo.environment["CPU_DEBUG_ASSISTANT"] == "1"
        self.debugAssistantMenu = ProcessInfo.processInfo.environment["CPU_DEBUG_ASSISTANT"] == "menu"
        let useMockSchedule = ProcessInfo.processInfo.environment["CPU_DEBUG_MOCK_SCHEDULE"] == "1"
        self.debugMockSchedule = useMockSchedule
        if useMockSchedule {
            _scheduleStore = StateObject(wrappedValue: NativeScheduleStore(
                loader: { _ in NativeScheduleDebugFixture.snapshot },
                archive: nil
            ))
        } else {
            _scheduleStore = StateObject(wrappedValue: NativeScheduleStore())
        }
#else
        self.debugAssistant = false
        self.debugAssistantMenu = false
        self.debugMockSchedule = false
        _scheduleStore = StateObject(wrappedValue: NativeScheduleStore())
#endif
    }

    /// `CPU_DEBUG_LOGIN_GATE=1` shows the native login page even with a
    /// session, to check the school choice and scan step against a site.
    private var debugLoginGate: Bool {
#if DEBUG
        ProcessInfo.processInfo.environment["CPU_DEBUG_LOGIN_GATE"] == "1"
#else
        false
#endif
    }

    /// Past the launch wait: the session has answered or a saved timetable
    /// can be shown.
    private var launchSettled: Bool {
        shell.isAuthResolved || scheduleStore.result != nil
    }

    var body: some View {
        rootView
            // NapTable's launch: the first real screen fades in over 0.24s
            // instead of cutting in; with Reduce Motion it simply appears.
            .animation(reduceMotion ? nil : .easeOut(duration: 0.24), value: launchSettled)
            .onOpenURL { url in
                // A deep link can arrive before the first SwiftUI frame. Keep
                // WebKit startup on the next run-loop turn so it cannot block
                // the launch surface, then replay the link against the shared
                // session once it exists.
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: 50_000_000)
                    guard !Task.isCancelled else { return }
                    shell.connect(webSession: webSession, scheduleStore: scheduleStore)
                    watchSchedule.connect(to: scheduleStore)
                    NativeWidgetLocalSchedule.connect(to: scheduleStore)
                    NativeScheduleSharingService.shared.connect(to: scheduleStore)
                    NativeCoupleService.shared.connect(to: scheduleStore)
                    NativeDormService.shared.connect(to: scheduleStore)
                    // 在 App 中打开: a shared site page, opened once signed in.
                    if let path = NativeAppLink.path(from: url) {
                        shell.openLink(path: path)
                        return
                    }
                    guard url.scheme == "cputime-next", url.host == "schedule" else { return }
                    guard !shell.requiresLogin else { return }
                    shell.userSelected(.schedule)
                    let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
                    // The 日程 widget: one item, the list, or a new one.
                    if NativeAgendaWidgetLink.isLink(query) {
                        try? await Task.sleep(for: .milliseconds(400))
                        NativeAgendaWidgetLink.open(query)
                        return
                    }
                    // The Control Center's 记一笔: a new 日程 at the class on now or next.
                    if query.contains(where: { $0.name == "action" && $0.value == "agenda" }) {
                        let target = ScheduleShortcutRouter.agendaTarget()
                        try? await Task.sleep(for: .milliseconds(400))
                        NativeAgendaService.shared.openNew(date: target.date, start: target.start)
                        return
                    }
                    var values: [String: String] = [:]
                    for item in query {
                        if let value = item.value { values[item.name] = value }
                    }
                    let semester = (values["semester"] ?? values["widgetSemester"])
                        .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                        .flatMap { $0.isEmpty ? nil : $0 }
                    let rawWeek = (values["week"] ?? values["widgetWeek"])
                        .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                    let week: String? = {
                        guard let rawWeek, rawWeek != "current", !rawWeek.isEmpty else { return nil }
                        return rawWeek
                    }()
                    if webSession.bridgeReady {
                        await scheduleStore.load(semester: semester, week: week, force: false)
                    }
                }
            }
            .onReceive(ScheduleShortcutRouter.shared.$pending) { action in
                guard let action else { return }
                ScheduleShortcutRouter.shared.pending = nil
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(300))
                    guard !shell.requiresLogin else {
                        // A course 打开课程 queued cannot be shown signed out; left queued it
                        // would pop up on its own after a later sign-in.
                        let router = ScheduleShortcutRouter.shared
                        if router.pendingCourse != nil || router.pendingCourseFailure != nil {
                            router.pendingCourse = nil
                            router.pendingCourseFailure = nil
                            spotlightNeedsLogin = true
                        }
                        return
                    }
                    shell.userSelected(.schedule)
                    if action == .agenda {
                        let target = ScheduleShortcutRouter.agendaTarget()
                        try? await Task.sleep(for: .milliseconds(400))
                        NativeAgendaService.shared.openNew(date: target.date, start: target.start)
                    }
                }
            }
            .onContinueUserActivity(CSSearchableItemActionType) { activity in
                guard let identifier = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String else { return }
                guard !shell.requiresLogin else {
                    spotlightNeedsLogin = true
                    return
                }
                // The timetable takes the request once it has its data, so no delay is needed here.
                shell.userSelected(.schedule)
                ScheduleShortcutRouter.shared.openCourse(identifier: identifier)
            }
            .alert(NativeScheduleSpotlight.loginMessage, isPresented: $spotlightNeedsLogin) {
                Button("好", role: .cancel) {}
            }
            .onAppear {
                // Text stops growing at the largest standard size, sheets included.
                NativeTextSizeLimit.install()
#if DEBUG
                let env = ProcessInfo.processInfo.environment
                if let raw = env["CPU_DEBUG_TAB"], let tab = ShellTab(rawValue: raw) {
                    let delay = Double(env["CPU_DEBUG_TAB_DELAY"] ?? "") ?? 0
                    Task { @MainActor in
                        try? await Task.sleep(for: .seconds(delay))
                        await webSession.debugDump("before")
                        shell.userSelected(tab)
                        try? await Task.sleep(for: .milliseconds(120))
                        await webSession.debugDump("t+120ms")
                        try? await Task.sleep(for: .seconds(3))
                        await webSession.debugDump("settled")
                    }
                }
                if env["CPU_DEBUG_WEB_PROBE"] == "1" {
                    Task { @MainActor in
                        for tick in 0..<45 {
                            try? await Task.sleep(for: .seconds(1))
                            // `CPU_DEBUG_WEB_EVAL` runs once, at tick `CPU_DEBUG_WEB_EVAL_AT` (default 3).
                            if tick == Int(env["CPU_DEBUG_WEB_EVAL_AT"] ?? "") ?? 3, let script = env["CPU_DEBUG_WEB_EVAL"] {
                                await webSession.debugEvaluate(script)
                            }
                            await webSession.debugProbe("t\(tick)")
                        }
                    }
                }
                // `CPU_DEBUG_OPEN_PATH=/announcements` opens a web page in the home tab.
                if let path = env["CPU_DEBUG_OPEN_PATH"], path.hasPrefix("/") {
                    let delay = Double(env["CPU_DEBUG_TAB_DELAY"] ?? "") ?? 0
                    Task { @MainActor in
                        try? await Task.sleep(for: .seconds(delay))
                        shell.openWeb(path: path, tab: .home)
                    }
                }
                if let list = env["CPU_DEBUG_TAB_CYCLE"] {
                    let tabs = list.split(separator: ",").compactMap { ShellTab(rawValue: String($0)) }
                    Task { @MainActor in
                        try? await Task.sleep(for: .seconds(8))
                        for tab in tabs {
                            shell.userSelected(tab)
                            for step in [16, 34, 50, 120, 400] {
                                try? await Task.sleep(for: .milliseconds(step))
                                await webSession.debugDump("\(tab.rawValue)+\(step)")
                            }
                            try? await Task.sleep(for: .seconds(3))
                            await webSession.debugDump("\(tab.rawValue) settled")
                        }
                    }
                }
#endif
            }
            .task(id: hasSeenWelcome) {
                guard !debugMockSchedule, hasSeenWelcome else { return }
                // Let SwiftUI commit the waiting page before constructing
                // WKWebView. Creating a WebKit process is synchronous on the
                // main actor and can otherwise leave a cold launch blank.
                try? await Task.sleep(nanoseconds: 50_000_000)
                guard !Task.isCancelled else { return }
                shell.connect(webSession: webSession, scheduleStore: scheduleStore)
                watchSchedule.connect(to: scheduleStore)
                NativeWidgetLocalSchedule.connect(to: scheduleStore)
                NativeScheduleSharingService.shared.connect(to: scheduleStore)
                NativeCoupleService.shared.connect(to: scheduleStore)
                NativeDormService.shared.connect(to: scheduleStore)
                NativeScheduleChangeAlerts.connect(to: scheduleStore)
                // What a background wake-up does besides the Live Activity: see whether 教务
                // changed the timetable, then arrange the reminders from the result.
                LiveActivityBackgroundRefresh.shared.timetableWork = { [weak scheduleStore] in
                    if NativeScheduleChangeAlerts.enabled { await scheduleStore?.refreshForChanges(minimumInterval: 60 * 60) }
                    if NativeClassReminders.shared.enabled { await NativeClassReminders.shared.refreshNow() }
                }
                await shell.resolveInitialAuth(webSession: webSession)
                IosClientHeartbeat.shared.report()
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active {
                    watchSchedule.foreground()
                    IosClientHeartbeat.shared.report()
                    NativeLiveActivityController.shared.foreground()
                    // A timetable somebody shared may have changed while the app was away.
                    Task { await NativeScheduleSharingService.shared.refresh() }
                    // The partner's timetable too; spaced out by the service itself.
                    Task { await NativeCoupleService.shared.refresh() }
                    // 日程 edited on another device or on the Web page.
                    Task { await NativeAgendaService.shared.refresh() }
                    // 教务's exam arrangements, at most every half hour.
                    Task { await NativeExamService.shared.refresh() }
                    // Class alarms for the coming week, from the timetable as it is now.
                    if NativeRoutineAlarms.shared.morningOn || NativeRoutineAlarms.shared.napOn { NativeRoutineAlarms.shared.refresh() }
                    // 课前提醒 only holds the next few classes: carry on from where it stopped.
                    if NativeClassReminders.shared.enabled { NativeClassReminders.shared.refresh() }
                    if NativeCoupleExtras.shared.classOverOn { NativeCoupleExtras.shared.refresh() }
                    // Whatever page the app opens on, see whether 教务 changed the timetable.
                    Task { await scheduleStore.refreshForChanges() }
                    if #available(iOS 17.2, *) { LiveActivityPushService.shared.activate() }
                } else if phase == .background {
                    NativeLiveActivityController.shared.leaveForeground()
                    LiveActivityBackgroundRefresh.shared.enteredBackground()
                }
            }
    }

#if DEBUG
    /// The mock timetable has no web session. With `CPU_DEBUG_API_ORIGIN` and
    /// `CPU_DEBUG_API_TOKEN` set, share codes go to that server instead, so the
    /// sharing screens can be driven end to end against a local server.
    private func connectDebugShareAPI() {
        let environment = ProcessInfo.processInfo.environment
        guard let origin = environment["CPU_DEBUG_API_ORIGIN"].flatMap(URL.init(string:)),
              let token = environment["CPU_DEBUG_API_TOKEN"], !token.isEmpty else { return }
        scheduleStore.debugAPI = { method, path, body in
            guard let url = URL(string: "/api" + path, relativeTo: origin) else { throw NativeScheduleStoreError.invalidResponse }
            var request = URLRequest(url: url)
            request.cachePolicy = .reloadIgnoringLocalCacheData
            request.httpMethod = method
            request.httpBody = body
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            request.setValue("ios", forHTTPHeaderField: "X-CPU-Client")
            if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let envelope = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            guard (200..<300).contains(status), (envelope?["code"] as? Int ?? 0) == 0 else {
                throw NativeScheduleAPIError(status: status, message: envelope?["message"] as? String ?? "请求失败")
            }
            return try JSONSerialization.data(withJSONObject: envelope?["data"] ?? [String: Any]())
        }
        NativeScheduleSharingService.shared.connect(to: scheduleStore)
        NativeCoupleService.shared.connect(to: scheduleStore)
    }

    @State private var debugDeviceSettingsPresented = false
    @State private var debugAssistantSheetPresented = false

    /// The sample timetable on its own, or with `CPU_DEBUG_MOCK_TABS=1` inside
    /// the same tab bar as the signed-in shell, so a screenshot of it looks
    /// like the app does. The other tabs are web pages and stay empty here.
    @ViewBuilder
    private var debugMockScheduleView: some View {
        if ProcessInfo.processInfo.environment["CPU_DEBUG_MOCK_TABS"] == "1" {
            // The same chrome as `NativeShellView`: on an iPad the top bar carries the tabs.
            let padChrome = NativePadChrome.isOn(horizontalSizeClass)
            VStack(spacing: 0) {
                if padChrome {
                    NativeTopBar(session: webSession, tabs: .constant(ShellTab.schedule),
                                 onHome: {}, onRefresh: {}, onNotifications: {}, onMenu: {})
                }
                TabView(selection: .constant(ShellTab.schedule)) {
                    ForEach([ShellTab.home, .academic, .schedule, .services, .profile], id: \.self) { tab in
                        Group {
                            if tab == .schedule {
                                // The settings pages open here too, so they can be seen without signing in.
                                NativeScheduleView(store: scheduleStore, onDeviceSettings: { debugDeviceSettingsPresented = true })
                            } else {
                                Color.clear
                            }
                        }
                        .toolbar(padChrome ? .hidden : .visible, for: .tabBar)
                        .tabItem { Label(tab.label, systemImage: tab.systemImage) }
                        .tag(tab)
                    }
                }
            }
            .tint(.cpuBrand)
            .sheet(isPresented: $debugDeviceSettingsPresented) {
                NativeDeviceSettingsView(session: webSession, watchStore: watchSchedule, scheduleStore: scheduleStore)
                    .padPageSheet()
            }
            // `CPU_DEBUG_ASSISTANT=sheet`: 拾间 AI in the sheet the shell presents it in.
            .sheet(isPresented: $debugAssistantSheetPresented) {
                NativeAssistantView(session: webSession) { _ in debugAssistantSheetPresented = false }
                    .modifier(NativeAssistantSheetChrome(scheme: webSession.pageColorScheme))
            }
            .onAppear {
                guard ProcessInfo.processInfo.environment["CPU_DEBUG_ASSISTANT"] == "sheet" else { return }
                // `CPU_DEBUG_ASSISTANT_MESSAGES=12`: a conversation that long, to scroll.
                let count = Int(ProcessInfo.processInfo.environment["CPU_DEBUG_ASSISTANT_MESSAGES"] ?? "") ?? 0
                if count > 0, webSession.assistantModel.messages.isEmpty {
                    webSession.assistantModel.messages = (1...count).map { index in
                        index.isMultiple(of: 2)
                            ? NativeAssistantMessage(id: index, role: .assistant, content: "第 \(index) 条：电费在「服务 → 宿舍电费」里查，绑定宿舍之后会显示余额和最近的用电记录。余额不足时可以直接在页面里充值，到账一般需要几分钟。")
                            : NativeAssistantMessage(id: index, role: .user, content: "第 \(index) 条：宿舍电费在哪里查？")
                    }
                }
                debugAssistantSheetPresented = true
            }
        } else {
            NativeScheduleView(store: scheduleStore)
        }
    }
#else
    private func connectDebugShareAPI() {}
    private var debugMockScheduleView: some View { NativeScheduleView(store: scheduleStore) }
#endif

    /// The login gate is a root-view swap, not a hidden tab bar: while it is
    /// up the native TabView is never built, so there is no tab to escape
    /// through. Until the launch session probe answers, a neutral waiting
    /// surface keeps the tab bar from flashing first.
    @ViewBuilder
    private var rootView: some View {
        if debugAssistantMenu {
            // The real shell with its quick entry drawer open: 拾间 AI is
            // reached from there, in the drawer's own sheet.
            NativeShellView(webSession: webSession, scheduleStore: scheduleStore, shell: shell, watchSchedule: watchSchedule)
        } else if debugAssistant {
            NativeAssistantView(session: webSession) { _ in }
                .task {
                    _ = webSession.makeWebView()
                    _ = await webSession.waitForAuthState(timeout: .seconds(10))
                    await webSession.assistantModel.loadHistory(using: webSession)
                }
        } else if debugMockSchedule {
            debugMockScheduleView
                .task {
                    guard scheduleStore.result == nil else { return }
                    connectDebugShareAPI()
                    await scheduleStore.load(semester: "2026-2027-1", week: "1")
                }
        } else if !hasSeenWelcome {
            WelcomeView {
                withAnimation(.easeInOut(duration: 0.28)) {
                    hasSeenWelcome = true
                }
            }
        } else if shell.requiresLogin || debugLoginGate {
            LoginGateView(webSession: webSession)
        } else if !launchSettled {
            LaunchWaitingView()
                .transition(.opacity)
        } else {
            NativeShellView(
                webSession: webSession,
                scheduleStore: scheduleStore,
                shell: shell,
                watchSchedule: watchSchedule
            )
            .transition(.opacity)
        }
    }
}

#if DEBUG
/// A local, authenticated fixture used only with the `CPU_DEBUG_MOCK_SCHEDULE=1`
/// launch argument. It lets the simulator exercise empty cells, long room names
/// and the Live Activity layout without depending on a live education session.
private enum NativeScheduleDebugFixture {
    static let semester = "2026-2027-1"

    static var snapshot: NativeScheduleSnapshot {
        let semesters = [NativeScheduleSemester(value: semester, label: "2026-2027 学年第一学期", current: true)]
        // `CPU_DEBUG_WEEKS=3` runs the term on for that many weeks from this one,
        // with every course in each, so paging across weeks can be checked.
        let weekCount = max(1, min(20, Int(ProcessInfo.processInfo.environment["CPU_DEBUG_WEEKS"] ?? "") ?? 1))
        let weeks = (1...weekCount).map { NativeScheduleWeek(value: "\($0)", label: "第 \($0) 周", current: $0 == 1) }
        var calendarValue = Calendar(identifier: .gregorian)
        calendarValue.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        calendarValue.firstWeekday = 2
        let today = calendarValue.startOfDay(for: .now)
        let weekday = calendarValue.component(.weekday, from: today)
        let mondayOffset = weekday == 1 ? -6 : 2 - weekday
        let monday = calendarValue.date(byAdding: .day, value: mondayOffset, to: today) ?? today
        let dateFormatter = DateFormatter()
        dateFormatter.calendar = calendarValue
        dateFormatter.locale = Locale(identifier: "en_US_POSIX")
        dateFormatter.timeZone = calendarValue.timeZone
        dateFormatter.dateFormat = "yyyy-MM-dd"
        let termDays = (0..<(7 * weekCount)).compactMap { offset in
            calendarValue.date(byAdding: .day, value: offset, to: monday).map(dateFormatter.string(from:))
        }
        let days = Array(termDays.prefix(7))
        let now = Date.now
        let liveStart = now.addingTimeInterval(-15 * 60)
        let liveEnd = now.addingTimeInterval(45 * 60)
        let nextStart = now.addingTimeInterval(70 * 60)
        let nextEnd = now.addingTimeInterval(130 * 60)
        let timeFormatter = DateFormatter()
        timeFormatter.calendar = calendarValue
        timeFormatter.locale = Locale(identifier: "en_US_POSIX")
        timeFormatter.timeZone = calendarValue.timeZone
        timeFormatter.dateFormat = "HH:mm"
        // `CPU_DEBUG_PERIODS=15` gives the fixture NJMU's fifteen periods, so
        // rows 13–15 and a course in them can be checked without that school.
        let njmuEvening = [
            NativeSchedulePeriod(number: 13, startTime: "20:50", endTime: "21:35"),
            NativeSchedulePeriod(number: 14, startTime: "21:40", endTime: "22:25"),
            NativeSchedulePeriod(number: 15, startTime: "22:30", endTime: "23:15"),
        ]
        let fifteen = ProcessInfo.processInfo.environment["CPU_DEBUG_PERIODS"] == "15"
        let table = NativeSchedulePeriod.bundledTimetable + (fifteen ? njmuEvening : [])
        // The first periods follow the clock so a class is always running;
        // `CPU_DEBUG_BELLS=school` keeps the school's own bells instead.
        let schoolBells = ProcessInfo.processInfo.environment["CPU_DEBUG_BELLS"] == "school"
        let periods = schoolBells ? table : table.enumerated().map { index, period in
            switch index {
            case 0: return NativeSchedulePeriod(number: period.number, startTime: timeFormatter.string(from: liveStart), endTime: timeFormatter.string(from: liveEnd))
            case 1: return NativeSchedulePeriod(number: period.number, startTime: timeFormatter.string(from: liveEnd), endTime: timeFormatter.string(from: liveEnd))
            case 2: return NativeSchedulePeriod(number: period.number, startTime: timeFormatter.string(from: nextStart), endTime: timeFormatter.string(from: nextEnd))
            default: return period
            }
        }
        let todayColumn = max(1, weekday == 1 ? 7 : weekday - 1)
        let calendar = NativeScheduleCalendar(
            source: .jwxt,
            semesters: semesters,
            currentSemester: semester,
            currentWeek: 1,
            semesterStart: termDays[0],
            semesterEnd: termDays[termDays.count - 1],
            weeks: (1...weekCount).map { week in
                let slice = Array(termDays[(week - 1) * 7..<week * 7])
                return NativeCalendarWeek(week: week, days: slice, monday: slice[0], sunday: slice[6])
            }
        )
        var cells = [
            NativeScheduleCell(day: todayColumn, bigSlot: 1, courses: [
                NativeScheduleCourse(
                    nativeId: "source:debug-english",
                    name: "英语 III",
                    teacher: "李老师",
                    weeks: "第 1 周",
                    weekList: [1],
                    location: "艺术固定教室 YS403",
                    startSlot: 1,
                    endSlot: 2,
                    sourceKey: "jwxt|2|1|2|英语III|李老师|艺术固定教室YS403|第1周"
                ),
            ]),
            NativeScheduleCell(day: todayColumn, bigSlot: 2, courses: [
                NativeScheduleCourse(
                    nativeId: "source:debug-next",
                    name: "药理学实验与实践",
                    teacher: "王老师",
                    weeks: "第 1 周",
                    weekList: [1],
                    location: "药学楼 302",
                    startSlot: 3,
                    endSlot: 3,
                    sourceKey: "jwxt|2|3|3|药理学实验与实践|王老师|药学楼302|第1周"
                ),
            ]),
            NativeScheduleCell(day: 4, bigSlot: 3, courses: [
                NativeScheduleCourse(
                    nativeId: "source:debug-lab",
                    name: "药理学实验与实践",
                    teacher: "王老师",
                    weeks: "第 1 周",
                    weekList: [1],
                    location: "药学楼 302",
                    startSlot: 5,
                    endSlot: 6,
                    sourceKey: "jwxt|4|5|6|药理学实验与实践|王老师|药学楼302|第1周"
                ),
            ]),
        ]
        if ProcessInfo.processInfo.environment["CPU_DEBUG_VISUAL_SCHEDULE"] == "1" {
            let names = ["高等数学", "大学英语", "有机化学", "药理学", "人体解剖生理学", "药物分析", "生物化学", "大学物理", "思想道德与法治", "体育", "药剂学", "中药学", "微生物学与免疫学", "分析化学", "药理学实验与实践", "高等数学", "大学英语", "药事管理学"]
            cells = names.enumerated().map { index, name in
                // `CPU_DEBUG_SCHEDULE_OVERLAP=1` puts two courses in Monday's first
                // periods and moves every class into a block of the teaching building.
                let overlap = ProcessInfo.processInfo.environment["CPU_DEBUG_SCHEDULE_OVERLAP"] == "1"
                let day = overlap && index == 1 ? 1 : index % 6 + 1
                let start = index == 16 ? 12 : (index == 17 ? 11 : (index / 6) * 4 + 1)
                return NativeScheduleCell(day: day, bigSlot: (start + 1) / 2, courses: [
                    NativeScheduleCourse(
                        nativeId: "source:visual-\(index)",
                        name: name,
                        teacher: "\(["李", "王", "张"][index % 3])老师",
                        weeks: weekCount > 1 ? "第 1-\(weekCount) 周" : "第 1 周",
                        weekList: Array(1...weekCount),
                        location: overlap ? "教学楼\(["A", "E"][index % 2])\(201 + index)" : "教学楼 \(201 + index)",
                        // `CPU_DEBUG_SCHEDULE_NOTE=带实验报告` gives the first course a written note.
                        slotNote: index == 0 ? ProcessInfo.processInfo.environment["CPU_DEBUG_SCHEDULE_NOTE"] : nil,
                        startSlot: start,
                        endSlot: start + ([14, 16].contains(index) ? 0 : 1),
                        sourceKey: "visual|\(index)|\(name)"
                    ),
                ])
            }
        }
        if fifteen {
            cells.append(NativeScheduleCell(day: 2, bigSlot: 7, courses: [
                NativeScheduleCourse(
                    nativeId: "source:debug-evening", name: "医学伦理学", teacher: "周老师", weeks: "第 1 周", weekList: [1],
                    location: "江宁校区 学海楼 201", startSlot: 13, endSlot: 15, sourceKey: "visual|evening|医学伦理学"
                ),
            ]))
        }
        if ProcessInfo.processInfo.environment["CPU_DEBUG_SCHEDULE_OVERLAP"] == "1" {
            // One course across four Monday periods, on top of whatever is there.
            cells.append(NativeScheduleCell(day: 1, bigSlot: 1, courses: [
                NativeScheduleCourse(
                    nativeId: "source:overlap", name: "形势与政策", teacher: "赵老师", weeks: "第 1 周", weekList: [1],
                    location: "报告厅", startSlot: 1, endSlot: 4, sourceKey: "visual|overlap|形势与政策"
                ),
            ]))
        }
        // `CPU_DEBUG_OCCURRENCES=1` (with the visual timetable): Monday's first
        // course is cancelled this week and Tuesday's first is moved to
        // Thursday evening, as the site would hand them over.
        var occurrenceChanges: [NativeScheduleOccurrenceChange]? = nil
        if ProcessInfo.processInfo.environment["CPU_DEBUG_OCCURRENCES"] == "1", cells.count > 1, days.count == 7 {
            func rewritten(_ cell: NativeScheduleCell, key: String) -> NativeScheduleCell {
                let course = cell.courses[0]
                return NativeScheduleCell(day: cell.day, bigSlot: cell.bigSlot, courses: [NativeScheduleCourse(
                    nativeId: course.nativeId, name: course.name, teacher: course.teacher, weeks: "第 2 周", weekList: [2],
                    location: course.location, slotNote: course.slotNote, startSlot: course.startSlot, endSlot: course.endSlot,
                    sourceKey: course.sourceKey, sourceWeeks: "第 1-2 周", editKeys: [key]
                )])
            }
            let cancelledKey = cells[0].courses[0].sourceKey ?? "debug-cancelled"
            let movedKey = cells[1].courses[0].sourceKey ?? "debug-moved"
            let moving = cells[1].courses[0]
            cells[0] = rewritten(cells[0], key: cancelledKey)
            cells[1] = rewritten(cells[1], key: movedKey)
            cells.append(NativeScheduleCell(day: 4, bigSlot: 5, courses: [NativeScheduleCourse(
                nativeId: "occ:debug", name: moving.name, teacher: moving.teacher, weeks: "第 1 周", weekList: [1],
                location: "教学楼 B305", startSlot: 9, endSlot: 10, occurrenceKey: movedKey, occurrenceFrom: days[1]
            )]))
            occurrenceChanges = [
                NativeScheduleOccurrenceChange(key: cancelledKey, date: days[0], cancelled: true),
                NativeScheduleOccurrenceChange(key: movedKey, date: days[1], toDate: days[3], startSlot: 9, endSlot: 10,
                                               location: "教学楼 B305"),
            ]
        }
        // `CPU_DEBUG_UNSCHEDULED=1`: two courses the school lists without a time.
        let unscheduled = ProcessInfo.processInfo.environment["CPU_DEBUG_UNSCHEDULED"] == "1" ? [
            NativeScheduleUnscheduledCourse(name: "毕业实习", weeks: "1-16周", note: "实践课程", credits: 8),
            NativeScheduleUnscheduledCourse(name: "大学生职业发展与就业指导", weeks: "3-10周", note: "网络课程", credits: 1.5),
        ] : []
        let result = NativeScheduleResult(
            source: .jwxt,
            semesters: semesters,
            weeks: weeks,
            currentSemester: semester,
            currentWeek: "1",
            cells: cells,
            unscheduled: unscheduled
        )
        return NativeScheduleSnapshot(
            completeSemester: true,
            source: .jwxt,
            fetchedAt: .now,
            periods: periods,
            data: result,
            calendar: calendar,
            auth: NativeScheduleAuth(authenticated: true, identity: "debug", account: "debug"),
            occurrenceChanges: occurrenceChanges
        )
    }
}
#endif

/// A one-time first-run surface that gives the user a clear entry point before
/// the shared web session decides whether login is required.
@available(iOS 17.0, *)
private struct WelcomeView: View {
    let onContinue: () -> Void
    @State private var appeared = false

    var body: some View {
        ZStack {
            Color(uiColor: .systemGroupedBackground).ignoresSafeArea()
            VStack(spacing: 0) {
                Spacer(minLength: 48)
                Image("CPULogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 112, height: 112)
                    .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
                    .shadow(color: .black.opacity(0.14), radius: 24, y: 12)
                    .scaleEffect(appeared ? 1 : 0.86)
                    .opacity(appeared ? 1 : 0)
                VStack(spacing: 9) {
                    Text("药大拾间")
                        .font(.system(size: 32, weight: .bold, design: .rounded))
                        .foregroundStyle(Color.cpuBrand)
                    Text("你的校园信息助手")
                        .font(.title3.weight(.medium))
                        .foregroundStyle(.primary)
                    Text("登录后即可同步课表、成绩和校园服务")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .padding(.top, 24)
                .opacity(appeared ? 1 : 0)
                Spacer()
                Button(action: onContinue) {
                    Label("开始使用", systemImage: "arrow.right")
                        .font(.headline.weight(.semibold))
                        .padding(.horizontal, 22)
                        .frame(minHeight: 46)
                }
                .buttonStyle(.borderedProminent)
                .tint(.cpuBrand)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .padding(.bottom, 12)
                HStack(spacing: 6) {
                    Image("CPULogo")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 16, height: 16)
                        .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
                    Text("药大拾间")
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                }
                .padding(.bottom, 16)
                .opacity(appeared ? 1 : 0)
            }
        }
        .task {
            withAnimation(.easeOut(duration: 0.45)) { appeared = true }
        }
    }
}

/// Shown for the instant between the first frame and the session decision.
@available(iOS 17.0, *)
private struct LaunchWaitingView: View {
    @State private var appeared = false
    @State private var showsProgress = false

    var body: some View {
        ZStack {
            Color(uiColor: .systemGroupedBackground).ignoresSafeArea()
            VStack(spacing: 18) {
                Image("CPULogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 84, height: 84)
                    .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .shadow(color: Color.black.opacity(0.12), radius: 18, y: 8)
                    .scaleEffect(appeared ? 1 : 0.84)
                    .opacity(appeared ? 1 : 0)
                VStack(spacing: 5) {
                    Text("药大拾间")
                        .font(.title3.weight(.bold))
                        .foregroundStyle(Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255))
                    Text("校园服务正在准备")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .opacity(appeared ? 1 : 0)
                // Only a wait that runs long gets a spinner: a quick launch
                // fades straight into the app, as NapTable's does.
                ProgressView()
                    .controlSize(.small)
                    .tint(Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255))
                    .opacity(showsProgress ? 1 : 0)
            }
        }
        .task {
            withAnimation(.easeOut(duration: 0.45)) { appeared = true }
            try? await Task.sleep(for: .seconds(1))
            withAnimation(.easeOut(duration: 0.24)) { showsProgress = true }
        }
    }
}

private enum NativeLoginMode: String, CaseIterable, Identifiable {
    case school
    case account

    var id: String { rawValue }

    var title: String {
        switch self {
        case .school: return "统一认证"
        case .account: return "站内账号"
        }
    }
}

private enum NativeLoginFieldKind: Hashable {
    case username
    case password
    case captcha
}

/// A native login surface with no escape route. A one-pixel WebView remains
/// mounted behind it so the existing Web auth store can perform the SSO
/// handshake and set the shared HttpOnly session cookie.
@available(iOS 17.0, *)
private struct LoginGateView: View {
    @ObservedObject var webSession: HybridWebViewStore

    @State private var mode: NativeLoginMode = .school
    @State private var accountLoginUnlocked = false
    @State private var username = ""
    @State private var password = ""
    @State private var captcha = ""
    @State private var captchaImage = ""
    @State private var needCaptcha = false
    @State private var remember = true
    @State private var privacyAccepted = false
    @State private var isLoading = false
    @State private var isPreparing = true
    @State private var errorMessage = ""
    @State private var statusMessage = ""
    /// Schools from `/api/schools`; a choice is shown only when there are two or more.
    @State private var schools: [NativeLoginSchool] = []
    @State private var school: NativeLoginSchool?
    /// A school's scan-to-verify step (NJMU asks a new device once).
    @State private var mfaQr = ""
    @State private var mfaState = ""
    @State private var mfaGuide: NativeMfaGuide?
    @State private var mfaRevision = 0
    @State private var requestRevision = 0
    @FocusState private var focusedField: NativeLoginFieldKind?
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    private var brandName: String { school?.brandName ?? "药大拾间" }
    private var schoolHasSSO: Bool { school?.ssoLogin ?? true }

    var body: some View {
        ZStack {
            HybridWebView(session: webSession, tab: .profile, isActive: true)
                .frame(width: 1, height: 1)
                .opacity(0)
                .allowsHitTesting(false)
                .accessibilityHidden(true)

            Color(uiColor: .systemGroupedBackground)
                .ignoresSafeArea()

            GeometryReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        header
                        if !mfaQr.isEmpty {
                            mfaPanel
                        } else {
                            schoolPicker
                            if accountLoginUnlocked && schoolHasSSO {
                                modePicker
                            }
                            form
                        }
                    }
                    .frame(maxWidth: 430)
                    .padding(.horizontal, 24)
                    .padding(.vertical, 28)
                    // A window much taller than the form (an iPad) holds it in
                    // the middle instead of leaving it against the top edge.
                    .frame(maxWidth: .infinity,
                           minHeight: horizontalSizeClass == .regular && verticalSizeClass == .regular ? proxy.size.height : nil)
                }
                .scrollDismissesKeyboard(.interactively)
            }
        }
        .task { await prepareSchoolLogin() }
        .task { await loadSchools() }
        .onDisappear { mfaRevision += 1 }
#if DEBUG
        // A debug run against a local server signs in with one of its seeded
        // accounts (`CPU_DEBUG_LOGIN_USER`, `CPU_DEBUG_LOGIN_PASSWORD`), so
        // the signed-in shell can be reached without typing.
        .task {
            let environment = ProcessInfo.processInfo.environment
            guard let user = environment["CPU_DEBUG_LOGIN_USER"], !user.isEmpty,
                  let secret = environment["CPU_DEBUG_LOGIN_PASSWORD"], !secret.isEmpty else { return }
            let response = await webSession.nativeAccountLogin(username: user, password: secret)
            statusMessage = response.ok ? "登录成功，正在进入\(brandName)…" : ""
            if !response.ok { errorMessage = response.error }
        }
#endif
        .onChange(of: mode) { _, next in
            errorMessage = ""
            statusMessage = ""
            isPreparing = next == .school && !webSession.bridgeReady
            if next == .school && captchaImage.isEmpty && !isLoading {
                Task { await prepareSchoolLogin() }
            }
        }
        .preferredColorScheme(webSession.pageColorScheme)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 16) {
            Image("CPULogo")
                .resizable()
                .scaledToFit()
                .frame(width: 58, height: 58)
                .clipShape(RoundedRectangle(cornerRadius: 17, style: .continuous))
                .shadow(color: .black.opacity(0.12), radius: 16, y: 8)
                .contentShape(Rectangle())
                .onLongPressGesture(minimumDuration: 1.0, maximumDistance: 24) {
                    withAnimation(.easeOut(duration: 0.2)) {
                        accountLoginUnlocked = true
                    }
                }
                .accessibilityLabel(brandName)

            VStack(alignment: .leading, spacing: 7) {
                Text("欢迎回来")
                    .font(.system(size: 32, weight: .bold, design: .rounded))
                    .foregroundStyle(.primary)
                Text("登录\(brandName)，继续查看你的校园信息")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.bottom, 28)
    }

    private var modePicker: some View {
        Picker("登录方式", selection: $mode) {
            ForEach(NativeLoginMode.allCases) { option in
                Text(option.title).tag(option)
            }
        }
        .pickerStyle(.segmented)
        .tint(.cpuBrand)
        .padding(.bottom, 24)
    }

    /// The school to sign in to. Its unified login, captcha and scan step all
    /// follow the choice, which the Web keeps in the same `cpu-school-choice`
    /// as its own login page.
    @ViewBuilder
    private var schoolPicker: some View {
        if schools.count > 1 {
            Menu {
                ForEach(schools) { option in
                    Button {
                        Task { await chooseSchool(option) }
                    } label: {
                        if option.id == school?.id {
                            Label(option.name, systemImage: "checkmark")
                        } else {
                            Text(option.name)
                        }
                    }
                }
            } label: {
                HStack(spacing: 11) {
                    Image(systemName: "building.columns")
                        .font(.system(size: 16, weight: .medium))
                        .foregroundStyle(.secondary)
                        .frame(width: 20)
                    Text(school?.name ?? "选择学校")
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.secondary)
                }
                .font(.body)
                .padding(.horizontal, 15)
                .frame(minHeight: 52)
                .background(Color(uiColor: .secondarySystemGroupedBackground))
                .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                .contentShape(Rectangle())
            }
            // Keep the field's own colours instead of the menu's accent tint.
            .buttonStyle(.plain)
            .disabled(isLoading)
            .accessibilityLabel("学校：\(school?.name ?? "未选择")")
            .padding(.bottom, 14)
        }
    }

    /// A school's scan verification: some schools ask a new device to confirm
    /// its first login by scanning a code in another app (NJMU uses WeChat).
    /// The user most likely holds this very phone, so the code is saved to
    /// Photos first and the scanning app opened to pick it from the album.
    private var mfaPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("扫码验证")
                .font(.title3.weight(.bold))
            Text(mfaGuide?.hint.isEmpty == false
                 ? mfaGuide!.hint
                 : "学校统一认证要求这台设备先验证一次：用\(scannerName)扫描下面的二维码，并在手机上确认。验证后这台设备会被记住。")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)

            ZStack {
                NativeCaptchaImage(source: mfaQr, fit: true)
                    .frame(width: 200, height: 200)
                    .accessibilityLabel("学校统一认证二维码")
                if let overlay = mfaOverlay {
                    Text(overlay)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(Color(red: 23 / 255, green: 32 / 255, blue: 51 / 255))
                        .multilineTextAlignment(.center)
                        .padding(16)
                        .frame(width: 220, height: 220)
                        .background(Color.white.opacity(0.92), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
            }
            .frame(width: 220, height: 220)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .frame(maxWidth: .infinity)

            Button {
                Task { await saveMfaCode() }
            } label: {
                Label(mfaGuide?.appName.isEmpty == false ? "保存二维码并打开\(mfaGuide!.appName)" : "保存二维码到相册",
                      systemImage: "square.and.arrow.down")
                    .font(.headline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 46)
            }
            .buttonStyle(.borderedProminent)
            .tint(.cpuBrand)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .disabled(mfaState == "done" || mfaState == "expired")

            Text(mfaGuide?.appName.isEmpty == false
                 ? "保存后会打开\(mfaGuide!.appName)，在「扫一扫」里从相册选这张二维码；也可以用另一台手机直接扫屏幕。"
                 : "保存后在扫码 App 的「扫一扫」里从相册选这张二维码；也可以用另一台手机直接扫屏幕。")
                .font(.caption)
                .foregroundStyle(.tertiary)
                .fixedSize(horizontal: false, vertical: true)

            HStack {
                Button("换一张") { Task { await refreshMfa() } }
                    .frame(maxWidth: .infinity)
                Button("返回登录") { leaveMfa() }
                    .frame(maxWidth: .infinity)
            }
            .font(.subheadline.weight(.medium))
            .tint(.cpuBrand)
            .disabled(mfaState == "done")

            if !errorMessage.isEmpty {
                Label(errorMessage, systemImage: "exclamationmark.circle.fill")
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !statusMessage.isEmpty {
                Label(statusMessage, systemImage: "checkmark.circle.fill")
                    .font(.footnote)
                    .foregroundStyle(.green)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var scannerName: String {
        let name = mfaGuide?.appName ?? ""
        return name.isEmpty ? "手机" : name
    }

    private var mfaOverlay: String? {
        switch mfaState {
        case "scanned": return "已扫描，请在手机上确认"
        case "expired": return "二维码已失效，点「换一张」"
        case "done": return "验证通过，正在登录…"
        default: return nil
        }
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 14) {
            NativeLoginField(
                systemImage: "person",
                placeholder: mode == .school ? "学号 / 工号" : "用户名",
                text: $username,
                isSecure: false,
                focusedField: $focusedField,
                field: .username,
                disabled: isLoading
            )

            NativeLoginField(
                systemImage: "lock",
                placeholder: "密码",
                text: $password,
                isSecure: true,
                focusedField: $focusedField,
                field: .password,
                disabled: isLoading
            )

            if mode == .school && needCaptcha {
                HStack(spacing: 10) {
                    NativeLoginField(
                        systemImage: "number",
                        placeholder: "验证码",
                        text: $captcha,
                        isSecure: false,
                        focusedField: $focusedField,
                        field: .captcha,
                        disabled: isLoading
                    )
                    .frame(maxWidth: .infinity)

                    Button {
                        Task { await prepareSchoolLogin() }
                    } label: {
                        NativeCaptchaImage(source: captchaImage)
                            .frame(width: 112, height: 48)
                    }
                    .buttonStyle(.plain)
                    .disabled(isLoading)
                    .accessibilityLabel("刷新验证码")
                }
            }

            Toggle(isOn: $remember) {
                Text("保持登录状态")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .tint(.cpuBrand)
            .padding(.top, 2)

            consent

            Button(action: submit) {
                HStack(spacing: 8) {
                    if isLoading { ProgressView().tint(.white) }
                    Text(isPreparing ? "准备登录…" : (mode == .school ? "登录并继续" : "登录"))
                        .font(.headline.weight(.semibold))
                }
                .padding(.horizontal, 24)
                .frame(minHeight: 46)
            }
            .buttonStyle(.borderedProminent)
            .tint(.cpuBrand)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .frame(maxWidth: .infinity)
            .disabled(isLoading || isPreparing || !privacyAccepted)

            if !errorMessage.isEmpty {
                Label(errorMessage, systemImage: "exclamationmark.circle.fill")
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !statusMessage.isEmpty {
                Label(statusMessage, systemImage: "checkmark.circle.fill")
                    .font(.footnote)
                    .foregroundStyle(.green)
            }
        }
    }

    private var consent: some View {
        HStack(alignment: .top, spacing: 10) {
            Button {
                privacyAccepted.toggle()
            } label: {
                Image(systemName: privacyAccepted ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundStyle(privacyAccepted ? Color.cpuBrand : .secondary)
                    .frame(width: 24, height: 24)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(privacyAccepted ? "已同意隐私政策和用户协议" : "同意隐私政策和用户协议")

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 0) {
                    Text("我已阅读并同意 ")
                    policyLink("《隐私政策》", path: "/privacy.html")
                    Text(" 和 ")
                    policyLink("《用户协议》", path: "/terms.html")
                }
                .font(.footnote)
                .fixedSize(horizontal: false, vertical: true)

                Text("登录后，应用会根据你的授权同步课表和校园服务数据。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .foregroundStyle(.secondary)
        .padding(.top, 4)
    }

    private func policyLink(_ title: String, path: String) -> some View {
        Button(title) {
            guard let url = IOSNextWebConfiguration.routeURL(path) else { return }
            UIApplication.shared.open(url)
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color.cpuBrand)
        .underline()
    }

    private func prepareSchoolLogin() async {
        guard mode == .school, !isLoading else { return }
        isPreparing = true
        errorMessage = ""
        statusMessage = ""
        // The login method probe below also waits for a cold WebView. The
        // navigation-ready flag can be cleared by the /login route transition
        // even though the injected auth methods are already available.
        requestRevision += 1
        let revision = requestRevision
        let response = await webSession.nativeLoginBegin()
        guard mode == .school, revision == requestRevision else { return }
        applySchool(response.school)
        needCaptcha = response.needCaptcha
        captchaImage = response.captchaImage
        if !response.ok && !response.error.isEmpty { errorMessage = response.error }
        isPreparing = false
    }

    /// The bridge call itself waits for a page that is still loading, so one
    /// call is enough; an older site without the school list leaves it empty.
    private func loadSchools() async {
        let response = await webSession.nativeLoginSchools()
        guard !response.schools.isEmpty else { return }
        schools = response.schools
        if school == nil { applySchool(response.school) }
    }

    private func applySchool(_ next: NativeLoginSchool?) {
        guard let next else { return }
        school = next
        if !next.ssoLogin {
            // Account login is the only way in for a school without unified login.
            accountLoginUnlocked = true
            mode = .account
        } else if !accountLoginUnlocked {
            mode = .school
        }
    }

    private func chooseSchool(_ target: NativeLoginSchool) async {
        guard target.id != school?.id, !isLoading else { return }
        requestRevision += 1
        let revision = requestRevision
        isPreparing = true
        errorMessage = ""
        statusMessage = ""
        captcha = ""
        applySchool(target)
        let response = await webSession.nativeChooseSchool(id: target.id)
        guard revision == requestRevision else { return }
        applySchool(response.school)
        if mode == .school {
            needCaptcha = response.needCaptcha
            captchaImage = response.captchaImage
            if !response.ok && !response.error.isEmpty { errorMessage = response.error }
        }
        isPreparing = false
    }

    private func startMfa(_ response: NativeLoginResponse) {
        errorMessage = ""
        statusMessage = ""
        mfaQr = response.mfaQr
        mfaGuide = response.mfaGuide
        mfaState = "waiting"
        mfaRevision += 1
        pollMfa(revision: mfaRevision, after: .seconds(2))
    }

    /// Ask for the scan result every two seconds (four after a hiccup). On
    /// `done` the Web is already signed in; the shell closes this page when
    /// it hears the new account.
    private func pollMfa(revision: Int, after delay: Duration) {
        Task {
            try? await Task.sleep(for: delay)
            guard revision == mfaRevision, !mfaQr.isEmpty,
                  mfaState != "expired", mfaState != "done" else { return }
            let response = await webSession.nativeMfaPoll()
            guard revision == mfaRevision, !mfaQr.isEmpty else { return }
            switch response.status {
            case "done":
                mfaState = "done"
                password = ""
                captcha = ""
                errorMessage = ""
                statusMessage = "验证通过，正在进入\(brandName)…"
            case "waiting", "scanned", "expired", "retry":
                mfaState = response.status
                errorMessage = response.status == "retry" ? response.error : ""
                if response.status != "expired" {
                    pollMfa(revision: revision, after: .seconds(response.status == "retry" ? 4 : 2))
                }
            default:
                mfaQr = ""
                mfaState = ""
                errorMessage = response.error.isEmpty ? "验证失败，请重新登录" : response.error
                await prepareSchoolLogin()
            }
        }
    }

    private func refreshMfa() async {
        let response = await webSession.nativeMfaRefresh()
        if response.ok && !response.mfaQr.isEmpty {
            mfaQr = response.mfaQr
            mfaState = "waiting"
            errorMessage = ""
            mfaRevision += 1
            pollMfa(revision: mfaRevision, after: .seconds(2))
        } else {
            errorMessage = response.error.isEmpty ? "二维码刷新失败，请重新登录" : response.error
        }
    }

    private func leaveMfa() {
        mfaRevision += 1
        mfaQr = ""
        mfaState = ""
        errorMessage = ""
        statusMessage = ""
        Task {
            await webSession.nativeMfaCancel()
            await prepareSchoolLogin()
        }
    }

    private func saveMfaCode() async {
        guard let image = NativeCaptchaImage.decode(mfaQr) else {
            errorMessage = "保存二维码失败，可以截屏后再识别"
            return
        }
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else {
            errorMessage = "没有相册写入权限，可以截屏后再识别"
            return
        }
        do {
            try await PHPhotoLibrary.shared().performChanges {
                PHAssetChangeRequest.creationRequestForAsset(from: image)
            }
        } catch {
            errorMessage = "保存二维码失败，可以截屏后再识别"
            return
        }
        errorMessage = ""
        let appName = mfaGuide?.appName ?? ""
        if let link = mfaGuide?.appURL, let url = URL(string: link), !link.isEmpty,
           await UIApplication.shared.open(url) {
            statusMessage = "已保存到相册"
        } else {
            statusMessage = appName.isEmpty
                ? "已保存到相册，请在扫码 App 的「扫一扫」里从相册选择"
                : "已保存到相册，请在\(appName)「扫一扫」里从相册选择"
        }
    }

    private func submit() {
        guard !isLoading else { return }
        let trimmedUsername = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedUsername.isEmpty else {
            errorMessage = mode == .school ? "请输入学号或工号" : "请输入用户名"
            focusedField = .username
            return
        }
        guard !password.isEmpty else {
            errorMessage = "请输入密码"
            focusedField = .password
            return
        }
        if mode == .school && needCaptcha && captcha.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            errorMessage = "请输入验证码"
            focusedField = .captcha
            return
        }
        errorMessage = ""
        statusMessage = ""
        isLoading = true
        let submittedMode = mode
        Task {
            let response: NativeLoginResponse
            if submittedMode == .school {
                response = await webSession.nativeSsoLogin(
                    username: trimmedUsername,
                    password: password,
                    captcha: captcha.trimmingCharacters(in: .whitespacesAndNewlines),
                    remember: remember
                )
            } else {
                response = await webSession.nativeAccountLogin(username: trimmedUsername, password: password)
            }
            guard submittedMode == mode else { return }
            await MainActor.run {
                isLoading = false
                if !response.ok && response.needMfa && !response.mfaQr.isEmpty {
                    startMfa(response)
                } else if response.ok {
                    password = ""
                    captcha = ""
                    statusMessage = "登录成功，正在进入\(brandName)…"
                } else {
                    needCaptcha = response.needCaptcha
                    captchaImage = response.captchaImage
                    errorMessage = response.error
                }
            }
        }
    }
}

@available(iOS 17.0, *)
private struct NativeLoginField: View {
    let systemImage: String
    let placeholder: String
    @Binding var text: String
    let isSecure: Bool
    let focusedField: FocusState<NativeLoginFieldKind?>.Binding
    let field: NativeLoginFieldKind
    let disabled: Bool

    var body: some View {
        HStack(spacing: 11) {
            Image(systemName: systemImage)
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(.secondary)
                .frame(width: 20)
            if isSecure {
                SecureField(placeholder, text: $text)
                    .focused(focusedField, equals: field)
                    .textContentType(.password)
            } else {
                TextField(placeholder, text: $text)
                    .focused(focusedField, equals: field)
                    .textContentType(field == .username ? .username : .oneTimeCode)
                    .keyboardType(.default)
            }
        }
        .font(.body)
        .padding(.horizontal, 15)
        .frame(minHeight: 52)
        .background(Color(uiColor: .secondarySystemGroupedBackground))
        .overlay {
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .stroke(focusedField.wrappedValue == field ? Color.cpuBrand : Color.clear, lineWidth: 1.5)
        }
        .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
        .opacity(disabled ? 0.65 : 1)
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .disabled(disabled)
    }
}

@available(iOS 17.0, *)
private struct NativeCaptchaImage: View {
    let source: String
    /// A scan-verification QR code: shown whole and unframed instead of
    /// filling a captcha-sized box.
    var fit = false

    var body: some View {
        if fit {
            Group {
                if let image = Self.decode(source) {
                    Image(uiImage: image)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                } else {
                    placeholder
                }
            }
        } else {
            Group {
                if let image = Self.decode(source) {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                } else if let url = URL(string: source), !source.isEmpty {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() }
                        else { placeholder }
                    }
                } else {
                    placeholder
                }
            }
            .clipped()
            .background(Color(uiColor: .tertiarySystemFill))
            .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 9, style: .continuous)
                    .stroke(Color.primary.opacity(0.12), lineWidth: 1)
            }
        }
    }

    private var placeholder: some View {
        Image(systemName: "arrow.clockwise")
            .font(.system(size: 16, weight: .semibold))
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    /// A `data:` image as the Web login sends captchas and scan codes.
    static func decode(_ source: String) -> UIImage? {
        guard source.hasPrefix("data:"), let comma = source.firstIndex(of: ",") else { return nil }
        let payload = String(source[source.index(after: comma)...])
        guard let data = Data(base64Encoded: payload, options: [.ignoreUnknownCharacters]) else { return nil }
        return UIImage(data: data)
    }
}


@available(iOS 17.0, *)
struct NativeShellView: View {
    @ObservedObject var webSession: HybridWebViewStore
    @ObservedObject var scheduleStore: NativeScheduleStore
    @ObservedObject var shell: NativeShellCoordinator
    @ObservedObject var watchSchedule: PhoneWatchScheduleStore
    @State private var deviceSettingsPresented = false
    @State private var nativeOverlayPresented = false
    @State private var nativeOverlayMode: NativeShellOverlay = .quickEntry
    @State private var quickEntryOpening = false
    @State private var quickEntryContentHeight: CGFloat = 0
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    /// On an iPad wide enough for it, one bar carries the logo, the five tabs
    /// and the page actions, and the system tab bar is hidden: stacked, the
    /// two bars took a sixth of a landscape screen before any content.
    private var padChrome: Bool { NativePadChrome.isOn(horizontalSizeClass) }

    /// Pages with their own navigation own the whole surface. The timetable
    /// has its own header: it keeps the bar only where the bar carries the tabs.
    private var showsTopBar: Bool {
        if shell.selectedTab == .schedule { return padChrome }
        return !NativePageChrome.usesPageNavigation(webSession.currentPath)
    }

    var body: some View {
        VStack(spacing: 0) {
            if showsTopBar {
                NativeTopBar(
                    session: webSession,
                    tabs: padChrome ? selection : nil,
                    onHome: { shell.userSelected(.home) },
                    onRefresh: {
                        if shell.selectedTab == .schedule {
                            Task { await scheduleStore.load(force: true) }
                        } else {
                            webSession.refreshCurrentPage()
                        }
                    },
                    onNotifications: { shell.openWeb(path: "/messages", tab: .profile) },
                    onMenu: {
                        guard !quickEntryOpening else { return }
                        quickEntryOpening = true
                        Task { @MainActor in
                            await webSession.refreshAuthCapability()
                            quickEntryOpening = false
                            quickEntryContentHeight = 0
                            nativeOverlayMode = .quickEntry
                            nativeOverlayPresented = true
                        }
                    }
                )
            }
            TabView(selection: selection) {
            WebTabScreen(
                session: webSession,
                tab: .home,
                isActive: shell.selectedTab == .home,
                hidesTabBar: padChrome,
                showsNativePostButton: NativePageChrome.showsPostButton(webSession.currentPath),
                onNativePost: { shell.openWeb(path: "/post", tab: .home) }
            )
            .tabItem {
                Label(ShellTab.home.label, systemImage: ShellTab.home.systemImage)
            }
            .tag(ShellTab.home)

            WebTabScreen(session: webSession, tab: .academic, isActive: shell.selectedTab == .academic, hidesTabBar: padChrome)
                .tabItem {
                    Label(ShellTab.academic.label, systemImage: ShellTab.academic.systemImage)
                }
                .tag(ShellTab.academic)

            NativeScheduleView(
                store: scheduleStore,
                onLogin: { shell.openWeb(path: "/login", tab: .profile) },
                onDeviceSettings: { deviceSettingsPresented = true }
            )
            // 放到手边: the timetable and 日程 widget tips, only while the timetable is in front.
            .homePlacementTips([.widget, .agendaWidget], isActive: shell.selectedTab == .schedule, horizontalInset: 28)
            .toolbar(padChrome ? .hidden : .visible, for: .tabBar)
            .tabItem {
                Label(ShellTab.schedule.label, systemImage: ShellTab.schedule.systemImage)
            }
            .tag(ShellTab.schedule)

            WebTabScreen(session: webSession, tab: .services, isActive: shell.selectedTab == .services, hidesTabBar: padChrome)
                .tabItem {
                    Label(ShellTab.services.label, systemImage: ShellTab.services.systemImage)
                }
                .tag(ShellTab.services)

            WebTabScreen(session: webSession, tab: .profile, isActive: shell.selectedTab == .profile, hidesTabBar: padChrome)
                .tabItem {
                    Label(ShellTab.profile.label, systemImage: ShellTab.profile.systemImage)
                }
                .tag(ShellTab.profile)
            }
        }
        .sheet(isPresented: $deviceSettingsPresented) {
            NativeDeviceSettingsView(session: webSession, watchStore: watchSchedule, scheduleStore: scheduleStore)
                .preferredColorScheme(webSession.pageColorScheme)
                .padPageSheet()
        }
        .sheet(isPresented: $nativeOverlayPresented) {
            switch nativeOverlayMode {
            case .quickEntry:
                quickEntrySheetContent()
            case .assistant:
                NativeAssistantView(session: webSession) { path in
                    nativeOverlayPresented = false
                    guard path != "/search" else { return }
                    shell.openWeb(path: path, tab: .home)
                }
                .modifier(NativeAssistantSheetChrome(scheme: webSession.pageColorScheme))
            }
        }
        .tint(.cpuBrand)
        // The native top bar owns the appearance control, so its choice drives
        // the whole shell, including the native timetable and the tab bar.
        .preferredColorScheme(webSession.pageColorScheme)
        .onAppear {
            // Web links and older Web bundles still ask for the native
            // assistant; send them to the Web 拾间AI instead.
            webSession.onAssistantRequested = {
                nativeOverlayPresented = false
                shell.openWeb(path: Self.webAssistantPath, tab: .home)
            }
            #if DEBUG
            if ProcessInfo.processInfo.environment["CPU_DEBUG_ASSISTANT"] == "menu" {
                nativeOverlayMode = .quickEntry
                nativeOverlayPresented = true
            }
            #endif
        }
        .onDisappear {
            webSession.onAssistantRequested = nil
        }
    }

    private static let webAssistantPath = "/search/ai"

    private var selection: Binding<ShellTab> {
        Binding(
            get: { shell.selectedTab },
            set: { shell.userSelected($0) }
        )
    }

    @ViewBuilder
    private func quickEntrySheetContent() -> some View {
        let quickEntry = NativeQuickEntryView(session: webSession) { path, tab in
            if path == "/search" {
                // 拾间AI uses the Web page for now (tasks and proactive check-ins
                // live there). `/search/ai` is the same page under a path the
                // route guard below does not treat as the native assistant.
                nativeOverlayPresented = false
                shell.openWeb(path: Self.webAssistantPath, tab: .home)
                return
            }
            nativeOverlayPresented = false
            if let tab { shell.userSelected(tab) }
            if let path { shell.openWeb(path: path, tab: tab ?? .home) }
        }

        // Measure the actual drawer content so the system sheet opens at the
        // right height instead of clipping the last row behind a scroll view.
        // The large detent remains available as an accessibility escape hatch
        // for very large Dynamic Type settings.
        quickEntry
            .frame(maxWidth: .infinity)
            .onPreferenceChange(NativeQuickEntryHeightKey.self) { value in
                guard value > 0 else { return }
                quickEntryContentHeight = value
            }
            .presentationDetents([.height(quickEntryDetentHeight), .large])
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(28)
            .presentationBackground(.regularMaterial)
            .tint(.cpuBrand)
            .preferredColorScheme(webSession.pageColorScheme)
    }

    private var quickEntryDetentHeight: CGFloat {
        let fallback: CGFloat = webSession.isLoggedIn ? 520 : 440
        let measured = quickEntryContentHeight > 0 ? quickEntryContentHeight + 68 : fallback
        return min(max(measured, 360), WindowGeometry.size.height * 0.86)
    }
}

/// How the sheet that holds 拾间 AI is presented.
@available(iOS 17.0, *)
struct NativeAssistantSheetChrome: ViewModifier {
    let scheme: ColorScheme?

    func body(content: Content) -> some View {
        content
            .presentationDetents([.large])
            .presentationDragIndicator(.hidden)
            .presentationCornerRadius(28)
            .padPageSheet()
            // Keep the AI surface opaque while WebKit is restoring its
            // route. A translucent sheet briefly revealed the underlying
            // page during streaming and looked like a flash.
            .presentationBackground(Color(uiColor: .systemBackground))
            .tint(.cpuBrand)
            .preferredColorScheme(scheme)
    }
}

private enum NativeShellOverlay: String, Identifiable {
    case quickEntry
    case assistant

    var id: String { rawValue }
}

@available(iOS 17.0, *)
private struct NativeQuickEntryView: View {
    @ObservedObject var session: HybridWebViewStore
    let onOpen: (String?, ShellTab?) -> Void
    private var entries: [(String, String, String?, ShellTab?)] {
        var values: [(String, String, String?, ShellTab?)] = [
            ("square.and.pencil", "发帖", "/post", .home), ("envelope", "消息", "/messages", .profile),
            ("arrow.down.circle", "客户端下载", "/download", .services), ("bubble.left.and.bubble.right", "校园论坛", "/forum", .home),
            ("bell", "校园公告", "/announcements", .home), ("book.closed", "教务数据", "/jwxt", .academic),
            ("calendar", "课表", nil, .schedule), ("wrench.and.screwdriver", "校园服务", "/services", .services),
            ("bag", "二手交流", "/market", .home), ("sparkles", "拾间AI", "/search", .home)
        ]
        if session.canAccessAdmin {
            // Keep the management entry in the first row, matching the Web
            // drawer's early account actions and keeping it visible on compact
            // sheet detents.
            values.insert(("lock.shield", "管理后台", "/admin", .profile), at: 2)
        }
        return values
    }
    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 14) {
                // Web's bottom drawer uses one compact grid. Keeping the
                // same grouping avoids redundant section headers and lets the
                // system sheet fit the full menu without a second scroll view.
                quickGrid(entries: entries[...])
                VStack(alignment: .leading, spacing: 10) {
                    Text("外观").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                    HStack(spacing: 6) {
                        ForEach([("跟随系统", "circle.lefthalf.filled", "system"), ("浅色", "sun.max", "light"), ("深色", "moon", "dark")], id: \.2) { item in
                            Button { session.setAppearanceMode(item.2) } label: {
                                Label(item.0, systemImage: item.1).font(.caption.weight(.medium)).lineLimit(1)
                                    .minimumScaleFactor(0.7).frame(maxWidth: .infinity, minHeight: 34)
                                    .background(session.appearanceMode == item.2 ? Color.cpuBrand.opacity(0.18) : Color.primary.opacity(0.05)).clipShape(Capsule())
                            }.buttonStyle(.plain).foregroundStyle(session.appearanceMode == item.2 ? Color.cpuBrand : .secondary)
                        }
                    }
                }
                if session.isLoggedIn {
                    HStack(spacing: 12) {
                        Image(systemName: "person.crop.circle.fill").font(.system(size: 30)).foregroundStyle(Color.cpuBrand)
                        VStack(alignment: .leading, spacing: 2) { Text("个人中心").font(.subheadline.weight(.semibold)); Text("管理账号与资料").font(.caption).foregroundStyle(.secondary) }
                        Spacer()
                        Button("进入") { onOpen("/profile", .profile) }
                            .font(.caption.weight(.semibold))
                            .buttonStyle(.borderedProminent)
                            .tint(.cpuBrand)
                    }.padding(12).background(Color.primary.opacity(0.045)).clipShape(RoundedRectangle(cornerRadius: 14))
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .topLeading)
            .background(GeometryReader { proxy in
                Color.clear.preference(key: NativeQuickEntryHeightKey.self, value: proxy.size.height)
            })
            .navigationTitle("快捷入口")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("完成") { onOpen(nil, nil) }
                }
            }
        }
        // SwiftUI may keep a presented sheet's environment snapshot while its
        // parent changes color scheme. The identity follows the selected mode
        // so the menu repaints immediately after a tap.
        .id("quick-entry-\(session.appearanceMode)")
        .preferredColorScheme(session.pageColorScheme)
        .animation(.easeInOut(duration: 0.18), value: session.appearanceMode)
    }

    @ViewBuilder
    private func quickGrid(entries: ArraySlice<(String, String, String?, ShellTab?)>) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
                ForEach(Array(entries.enumerated()), id: \.offset) { _, entry in
                    Button { onOpen(entry.2, entry.3) } label: {
                        VStack(spacing: 4) {
                            Image(systemName: entry.0)
                                .font(.system(size: 20, weight: .semibold))
                                .frame(width: 22, height: 22)
                            Text(entry.1)
                                .font(.caption.weight(.medium))
                                .lineLimit(1)
                                .minimumScaleFactor(0.72)
                        }
                        .foregroundStyle(Color.cpuBrand)
                        .frame(maxWidth: .infinity, minHeight: 62)
                        .background(Color(uiColor: .systemBackground))
                        .overlay {
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .stroke(Color(uiColor: .separator).opacity(0.45), lineWidth: 1)
                        }
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }.buttonStyle(.plain)
                }
            }
        }
    }
}

private struct NativeQuickEntryHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 0

    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

@available(iOS 17.0, *)
struct NativeTopBar: View {
    @ObservedObject var session: HybridWebViewStore
    /// The selected tab, where this bar also carries the tabs (`NativePadChrome`).
    var tabs: Binding<ShellTab>? = nil
    let onHome: () -> Void
    let onRefresh: () -> Void
    let onNotifications: () -> Void
    let onMenu: () -> Void

    var body: some View {
        HStack(spacing: 4) {
            Button(action: onHome) {
                HStack(spacing: 9) {
                    Image("CPULogo")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 32, height: 32)
                        .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                    Text("药大拾间")
                        .font(.headline.weight(.bold))
                        .foregroundStyle(Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255))
                        .lineLimit(1)
                }
                .frame(minHeight: 36)
            }
            .buttonStyle(.plain)
            .layoutPriority(2)
            .fixedSize(horizontal: true, vertical: false)
            .accessibilityLabel("首页")
            // With the tabs in the middle, the two sides take equal shares
            // so the tabs sit on the window's centre line.
            .frame(maxWidth: tabs == nil ? nil : .infinity, alignment: .leading)

            if let tabs {
                NativePadTabStrip(selection: tabs)
                    .layoutPriority(3)
            } else {
                Spacer(minLength: 4)
            }

            HStack(spacing: 4) {
                topBarIconButton(
                    systemName: session.appearanceIconName,
                    label: "外观：\(session.appearanceModeLabel)"
                ) {
                    session.cycleAppearanceMode()
                }

                topBarIconButton(systemName: "arrow.clockwise", label: "刷新页面", action: onRefresh)
                    .keyboardShortcut("r", modifiers: .command)

                topBarIconButton(
                    systemName: "bell",
                    label: session.notificationButtonLabel,
                    badge: session.unreadNotificationCount,
                    action: onNotifications
                )

                topBarIconButton(systemName: "ellipsis.circle", label: "更多", action: onMenu)
            }
            .frame(maxWidth: tabs == nil ? nil : .infinity, alignment: .trailing)
        }
        .padding(.horizontal, tabs == nil ? 12 : 16)
        .frame(minHeight: 56)
        .padding(.vertical, 4)
        .background(.ultraThinMaterial)
        .overlay(alignment: .bottom) {
            Divider()
        }
    }

    private func topBarIconButton(
        systemName: String,
        label: String,
        badge: Int = 0,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            ZStack(alignment: .topTrailing) {
                Image(systemName: systemName)
                    .font(.system(size: 17, weight: .semibold))
                    .frame(width: 36, height: 36)
                if badge > 0 {
                    Text(badge > 99 ? "99+" : String(badge))
                        .font(.system(size: 9, weight: .bold, design: .rounded))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .padding(.horizontal, badge > 9 ? 3 : 0)
                        .frame(minWidth: 15, minHeight: 15)
                        .background(Color.red, in: Capsule())
                        .overlay(Capsule().stroke(Color(uiColor: .systemBackground), lineWidth: 1.5))
                        .offset(x: 5, y: -3)
                        .allowsHitTesting(false)
                }
            }
            .frame(width: 36, height: 36)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(.primary)
        .hoverEffect(.highlight)
        .accessibilityLabel(label)
    }
}

/// Whether the shell draws its tabs in the top bar and hides the system tab
/// bar. iPad only: an iPhone keeps the tab bar at the foot, and on an
/// unfolded iPhone Duo the system moves the bars to the trailing edge itself.
/// A narrow split or Slide Over window is compact and gets the phone's shell.
enum NativePadChrome {
    @MainActor
    static func isOn(_ horizontal: UserInterfaceSizeClass?) -> Bool {
        UIDevice.current.userInterfaceIdiom == .pad && horizontal == .regular
    }
}

/// The five tabs as one capsule in the iPad's top bar. ⌘1–⌘5 pick a tab
/// from a keyboard.
@available(iOS 17.0, *)
struct NativePadTabStrip: View {
    @Binding var selection: ShellTab
    @Namespace private var pill

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Array(ShellTab.allCases.enumerated()), id: \.element) { index, tab in
                let selected = selection == tab
                Button {
                    selection = tab
                } label: {
                    Label(tab.label, systemImage: tab.systemImage)
                        .labelStyle(.titleAndIcon)
                        .font(.subheadline.weight(selected ? .semibold : .medium))
                        .lineLimit(1)
                        .foregroundStyle(selected ? Color.cpuBrand : Color.primary.opacity(0.78))
                        .padding(.horizontal, 13)
                        .frame(height: 36)
                        .background {
                            if selected {
                                Capsule().fill(Color.cpuBrand.opacity(0.15))
                                    .matchedGeometryEffect(id: "selected", in: pill)
                            }
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .hoverEffect(.highlight)
                .keyboardShortcut(KeyEquivalent(Character(String(index + 1))), modifiers: .command)
                .accessibilityAddTraits(selected ? [.isSelected] : [])
            }
        }
        .padding(3)
        .background(Color.primary.opacity(0.06), in: Capsule())
        .animation(.snappy(duration: 0.22), value: selection)
        .fixedSize()
        .accessibilityElement(children: .contain)
        .accessibilityLabel("页面")
    }
}

@available(iOS 17.0, *)
private struct WebTabScreen: View {
    @ObservedObject var session: HybridWebViewStore
    let tab: ShellTab
    let isActive: Bool
    /// The iPad's top bar carries the tabs, so the system tab bar stays hidden.
    var hidesTabBar = false
    var showsNativePostButton = false
    var onNativePost: (() -> Void)? = nil

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            HybridWebView(session: session, tab: tab, isActive: isActive)
                .ignoresSafeArea(.container, edges: [.bottom])
            if isActive, let unavailable = unavailableState {
                NativeServiceUnavailableView(
                    title: unavailable.title,
                    message: unavailable.message,
                    action: session.retry
                )
            }
            if isActive, tab == .home, unavailableState == nil, showsNativePostButton, let onNativePost {
                Button(action: onNativePost) {
                    Label("投稿", systemImage: "square.and.pencil")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Color.cpuBrand)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 44)
                        .background(.ultraThinMaterial)
                        .overlay {
                            Capsule().stroke(Color.cpuBrand.opacity(0.35), lineWidth: 1)
                        }
                        .clipShape(Capsule())
                        .shadow(color: .black.opacity(0.14), radius: 12, y: 5)
                }
                .buttonStyle(.plain)
                .padding(.trailing, 16)
                .padding(.bottom, 16)
                .transition(.opacity.combined(with: .scale(scale: 0.94)))
                .accessibilityLabel("投稿")
            }
        }
        .background(Color(uiColor: .systemBackground).ignoresSafeArea())
        .overlay(alignment: .top) {
            if isActive, session.isLoading { ProgressView().padding(8) }
        }
        .toolbar(hidesTabBar || NativePageChrome.usesPageNavigation(session.currentPath) ? .hidden : .visible, for: .tabBar)
    }

    private var unavailableState: (title: String, message: String)? {
        if session.isNetworkUnavailable {
            return ("当前没有网络连接", "请检查 Wi‑Fi 或切换蜂窝网络后重试。")
        }
        if let message = session.serviceUnavailableMessage, !message.isEmpty {
            return ("服务暂时不可用", message)
        }
        if let message = session.errorMessage, !message.isEmpty {
            return ("服务暂时不可用", message)
        }
        return nil
    }
}

@available(iOS 17.0, *)
private struct NativeServiceUnavailableView: View {
    let title: String
    let message: String
    let action: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "wifi.exclamationmark")
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(Color.cpuBrand)
            Text(title)
                .font(.title3.weight(.semibold))
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Button("重试", action: action)
                .buttonStyle(.borderedProminent)
                .tint(.cpuBrand)
                .padding(.top, 2)
        }
        .padding(.horizontal, 28)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(uiColor: .systemBackground))
    }
}

#Preview {
    if #available(iOS 17.0, *) {
        ContentView()
    }
}
