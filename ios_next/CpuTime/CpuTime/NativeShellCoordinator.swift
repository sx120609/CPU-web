import Combine
import Foundation
import SwiftUI

@MainActor
@available(iOS 17.0, *)
final class NativeShellCoordinator: ObservableObject {
    @Published private(set) var selectedTab: ShellTab = .schedule
    /// False until the launch session probe has decided where to start. The
    /// root view shows a neutral waiting surface instead, so the native tab bar
    /// never flashes before a guest is sent to the login gate.
    @Published private(set) var isAuthResolved = false
    /// True while the full-screen login gate replaces the native shell.
    @Published private(set) var requiresLogin = false

    /// The Web login page the gate always lands on.
    static let loginGatePath = "/login?redirect=/home"
    /// Set once this install has seen a signed-in account; until then a cold start without a
    /// session cookie is a first launch and goes straight to the login gate.
    static let signedInBeforeKey = "cpu-shell-signed-in-before"

    /// How long a still-present session cookie may defer an empty account report
    /// before the gate takes over. Overridable so checks stay fast.
    var sessionRestoreWindow: Duration = .seconds(4)
    /// How long the shell waits for the account report that follows an empty one
    /// before believing the session ended. Overridable so checks stay fast.
    var signOutGrace: Duration = .milliseconds(400)

    private weak var webSession: HybridWebViewStore?
    private var scheduleStore: NativeScheduleStore?
    private var isConnected = false
    private var scheduleTask: Task<Void, Never>?
    private var archiveRestoreTask: Task<Bool, Never>?
    private var pendingGateTask: Task<Void, Never>?
    /// The last non-empty account fingerprint the Web reported, cleared the
    /// moment the session ends.
    private var accountKey = ""

    /// True once the Web has proved a real signed-in account. This is stronger
    /// than a session cookie, which can outlive an expired server session.
    var hasAuthenticatedSession: Bool { !accountKey.isEmpty }

    func connect(webSession: HybridWebViewStore, scheduleStore: NativeScheduleStore) {
        guard !isConnected else { return }
        self.webSession = webSession
        self.scheduleStore = scheduleStore
        IosClientHeartbeat.shared.setAPIRequest { [weak webSession] path, method, body in
            guard let webSession else { throw NativeAssistantError.unavailable }
            return try await webSession.liveActivityAPIRequest(path: path, method: method, body: body)
        }
        if #available(iOS 17.2, *) {
            LiveActivityPushService.shared.setAPIRequest { [weak webSession] path, method, body in
                guard let webSession else { throw NativeAssistantError.unavailable }
                return try await webSession.liveActivityAPIRequest(path: path, method: method, body: body)
            }
            LiveActivityPushService.shared.activate()
        }

        // The web app owns its router for the web tabs. It reports route intents
        // here so a web link to /schedule can select the native tab instead of
        // creating a second schedule page inside WKWebView.
        webSession.onNavigate = { [weak self, weak webSession] path, source in
            self?.handleNavigate(path: path, source: source, webSession: webSession)
        }
        // History notifications describe Web content, not a new tab selection.
        // A delayed /home or /login redirect must never undo the user's tap.
        // While the gate is up they also police SPA routing: a guest who lands
        // on /home in-page is pulled straight back to the login page.
        webSession.onRoute = { [weak self] path, source in
            self?.handleRouteChanged(path: path, source: source)
        }
        // Site authentication and 教务 authorization are separate sessions.
        // Only the explicit, ready site-auth report may open or close the
        // native login gate. JWXT expiry is handled by the schedule bridge and
        // must leave the cached timetable and Watch snapshot intact.
        webSession.onAuthStateChanged = { [weak self, weak scheduleStore] state in
            guard state.ready else { return }
            guard let self else { return }
            self.handleAuthChanged(state, scheduleStore: scheduleStore)
        }
        webSession.onSchedulePrefetched = { [weak scheduleStore] snapshot in
            scheduleStore?.receivePrefetchedSnapshot(snapshot)
        }
        webSession.onBridgeReady = { [weak self] in
            Task { await NativeAgendaService.shared.refresh(force: true) }
            // 上次没交成功的赞助交易（断网、换号后又登回来）在登录态就绪后补交。
            Task { await NativeSponsorService.shared.processUnfinished() }
            guard let self, self.selectedTab == .schedule else { return }
            self.requestScheduleLoad(force: false, refreshCached: true)
        }
        // 日程 travel through the same page and are edited over the timetable, which a reminder or
        // an /agenda link brings to the front.
        NativeAgendaService.shared.connect(to: scheduleStore) { [weak self] in
            self?.userSelected(.schedule)
        }
        // 教务's exam arrangements, where the school has them, travel the same way.
        NativeExamService.shared.connect(to: scheduleStore)
        // The dorm sheet shows over the timetable, whichever tab asked for it.
        NativeDormService.shared.onPresent = { [weak self] in
            self?.userSelected(.schedule)
        }
        webSession.onDormRequested = { [weak self] code in
            guard let self, !self.requiresLogin else { return false }
            self.openDormSchedule(code: code)
            return true
        }
        webSession.onAgendaChanged = {
            Task { await NativeAgendaService.shared.refresh(force: true) }
        }
        webSession.onOpenAgenda = { request in
            NativeAgendaService.shared.openRequest(request)
        }
        // 赞助走 App Store 内购：交易交给服务端用的是和实时活动同一条带登录态的请求。
        NativeSponsorService.shared.setAPIRequest { [weak webSession] path, method, body in
            guard let webSession else { throw NativeAssistantError.unavailable }
            return try await webSession.liveActivityAPIRequest(path: path, method: method, body: body)
        }
        webSession.onOpenSponsor = {
            NativeSponsorService.shared.present()
        }
        NativeSponsorService.shared.activate()
#if DEBUG
        NativeSponsorService.shared.debugPresentIfRequested()
#endif
        webSession.onFailure = { [weak scheduleStore] message in
            scheduleStore?.reportBridgeFailure(message)
        }
        isConnected = true
        webSession.activate(tab: selectedTab)
        // Prewarm the shared WebView without presenting a Web tab. The native
        // timetable stays visible while its authenticated bridge starts up.
        scheduleStore.attach(webView: webSession.makeWebView())
        // Archive restoration must survive bridge/auth notifications that
        // supersede a network load while the cookie store is still answering.
        archiveRestoreTask = Task { await scheduleStore.restoreArchivedSelection() }
        if selectedTab == .schedule {
            requestScheduleLoad(force: false, refreshCached: true)
        }
    }

    /// Decides where a cold start lands before anything is shown. The Web auth
    /// store is authoritative; the cookie check remains only as a bounded
    /// fallback for an older bundle that cannot report its store state.
    func resolveInitialAuth(webSession: HybridWebViewStore) async {
        guard !isAuthResolved else { return }
        // A first launch has no session to restore: the login gate shows at once instead of after
        // the restore window. A cold WebKit start can report an empty cookie store for a while, so
        // only an install that has never been signed in takes this path.
        if !UserDefaults.standard.bool(forKey: Self.signedInBeforeKey), !(await webSession.hasSessionCookie()) {
            guard !isAuthResolved else { return }
            applyLoginGate(navigateToLogin: false)
            return
        }
        if let state = await webSession.waitForAuthState(timeout: sessionRestoreWindow) {
            guard !isAuthResolved else { return }
            if state.authenticated, !state.account.isEmpty {
                applyAuthenticated(navigateToHome: false)
            } else {
                // Re-probe once before gating. A stale JWXT response must never
                // be able to turn into the full native site-login layer.
                let confirmed = await webSession.refreshAuthCapability()
                guard !isAuthResolved else { return }
                if confirmed?.authenticated == true, !(confirmed?.account.isEmpty ?? true) {
                    applyAuthenticated(navigateToHome: false)
                } else if confirmed == nil || confirmed?.ready == false {
                    // A failed / incomplete profile probe is a transport or
                    // WebKit restore problem, not proof of a signed-out user.
                    // Keep the shell alive while the bounded gate task waits
                    // for the session to settle.
                    scheduleLoginGate()
                } else {
                    applyLoginGate(navigateToLogin: !webSession.isShowingAuthPage)
                }
            }
            return
        }

        guard !isAuthResolved else { return }
        if await webSession.hasSessionCookie(), !webSession.isShowingAuthPage {
            // An old Web bundle may not expose the auth report at all. A
            // surviving cookie is enough to keep the shell usable while the
            // page itself performs its normal session restore.
            applyAuthenticated(navigateToHome: false)
        } else {
            // The page has not answered yet: loading the login page now would restart it halfway
            // through its first start. The native gate does not need the page there to sign in.
            applyLoginGate(navigateToLogin: false)
        }
    }

    /// Applies a confirmed site-auth report. JWXT expiry does not call this
    /// path because the Web bridge reports the site account independently.
    private func handleAuthChanged(_ state: NativeAuthState, scheduleStore: NativeScheduleStore?) {
        let normalized = state.authenticated
            ? state.account.trimmingCharacters(in: .whitespacesAndNewlines)
            : ""
        guard !normalized.isEmpty else {
            // Verify the site cookie through the live Web store before clearing
            // the schedule or presenting login. This absorbs a transient empty
            // report during WebKit restore and any JWXT-only expiry noise.
            guard let webSession = self.webSession else { return }
            guard pendingGateTask == nil else { return }
            let verification = Task { @MainActor [weak self, weak scheduleStore, weak webSession] in
                guard let self, let webSession else { return }
                let confirmed = await webSession.refreshAuthCapability()
                guard !Task.isCancelled else { return }
                if let confirmed, confirmed.authenticated,
                   !confirmed.account.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    self.handleAuthChanged(confirmed, scheduleStore: scheduleStore)
                    self.pendingGateTask = nil
                    return
                }
                self.pendingGateTask = nil
                if confirmed == nil || confirmed?.ready == false {
                    // Do not turn a temporary /user/me failure into a logout.
                    // The next auth report or the bounded cookie check will
                    // decide whether the account really ended.
                    self.scheduleLoginGate()
                } else {
                    scheduleStore?.handleAuthChanged(account: "")
                    NativeAgendaService.shared.clear()
                    NativeExamService.shared.clear()
                    self.accountKey = ""
                    self.applyLoginGate(navigateToLogin: !webSession.isShowingAuthPage)
                }
            }
            pendingGateTask = verification
            return
        }

        pendingGateTask?.cancel()
        pendingGateTask = nil
        let accountChanged = accountKey != normalized
        accountKey = normalized
        scheduleStore?.handleAuthChanged(account: normalized)
        if accountChanged, #available(iOS 17.2, *) { LiveActivityPushService.shared.activate() }
        if accountChanged { Task { await NativeAgendaService.shared.refresh(force: true) } }
        // Only a login that follows the gate moves the shell to the home tab.
        // The launch report keeps the existing default tab (the timetable).
        applyAuthenticated(navigateToHome: requiresLogin)
        if accountChanged, selectedTab == .schedule {
            requestScheduleLoad(force: false, refreshCached: true)
        }
    }

    func userSelected(_ tab: ShellTab) {
        guard !requiresLogin else { return }
        guard tab != selectedTab else { return }
        setSelectedTab(tab)
        guard isConnected else { return }
        webSession?.activate(tab: tab)
        if tab == .schedule {
            requestScheduleLoad(force: false)
            return
        }
        webSession?.navigate(path: tab.defaultPath)
    }

    func openWeb(path: String, tab: ShellTab = .profile) {
        // Opening the Web login or register page is a gate entry, not a tab
        // switch: the native tab bar stays hidden until the session exists.
        if ShellTab.isLoginPath(path) {
            applyLoginGate(navigateToLogin: true)
            return
        }
        // The gate is the only screen while it is up; nothing may open a tab.
        guard !requiresLogin else { return }
        guard tab != .schedule else { return }
        setSelectedTab(tab)
        webSession?.activate(tab: tab)
        webSession?.navigate(path: path)
    }

    /// A site link opened from outside the app (`NativeAppLink`). It opens as
    /// an in-app link would; while the launch probe or the login gate is up it
    /// waits, and opens right after sign-in instead of the home tab.
    func openLink(path: String) {
        guard isConnected, isAuthResolved, !requiresLogin else {
            pendingLink = path
            return
        }
        pendingLink = nil
        showLink(path)
    }

    private var pendingLink: String?

    private func showLink(_ path: String) {
        // The timetable is native. A page the shell opens itself is not
        // reported back by the Web router, so /schedule is selected here; a
        // dorm invite (`?dorm=1`) goes to the Web, which sends it to the dorm page.
        let pathname = path.split(whereSeparator: { $0 == "?" || $0 == "#" }).first.map(String.init) ?? path
        if pathname == "/schedule", !path.contains("dorm=1") {
            userSelected(.schedule)
            return
        }
        // Every other page opens in the Web tab, /schedule/share/… included.
        var tab = ShellTab.from(path: path) ?? .profile
        if tab == .schedule { tab = .profile }
        setSelectedTab(tab)
        webSession?.activate(tab: tab)
        webSession?.navigate(path: path)
    }

    private func handleRouteChanged(path: String, source: String) {
        // A stale session may navigate the shared WebView to the login page
        // before its account probe reports back. Do not gate on that route
        // until the Web auth store has published a complete result: a JWXT
        // expiry and a cookie-restore navigation are both allowed to pass
        // through this callback while the site account is still signed in.
        if isAuthResolved,
           webSession?.authState.ready == true,
           webSession?.authState.authenticated != true,
           !hasAuthenticatedSession,
           !requiresLogin {
            applyLoginGate(navigateToLogin: false)
            return
        }
        guard requiresLogin else { return }
        guard !ShellTab.isAuthPath(path) else { return }
        // A session the Web already proved is signed in is not an escape
        // attempt: the login page redirects signed-in visitors straight home on
        // its own. Follow it and lift the gate instead of fighting its router.
        if hasAuthenticatedSession {
            applyAuthenticated(navigateToHome: true)
            return
        }
        // The Web page reached somewhere the gate forbids (a "back to home"
        // link, a redirect, an in-page router push): put it back on login.
        applyLoginGate(navigateToLogin: true)
    }

    /// The dorm timetable is a native sheet over the timetable
    /// (`NativeDormSheet`); an invite link fills in its code.
    func openDormSchedule(code: String = "") {
        guard !requiresLogin else { return }
        NativeDormService.shared.open(code: code)
    }

    private func handleNavigate(path: String, source: String, webSession: HybridWebViewStore?) {
        guard !requiresLogin else { return }
        guard selectedTab != .schedule, source == selectedTab.rawValue else { return }
        // A dorm invite link opened inside the app opens the dorm sheet with its code.
        if let code = DormRules.linkCode(path) {
            openDormSchedule(code: code)
            return
        }
        if let destination = ShellTab.from(path: path) {
            setSelectedTab(destination)
            webSession?.activate(tab: destination)
            if destination == .schedule {
                requestScheduleLoad(force: false)
            } else {
                webSession?.navigate(path: path)
            }
            return
        }

    }

    /// Waits for the account report that normally follows an empty one, then
    /// lets the shared cookie jar settle it: a cookie that is gone means the
    /// session really ended, a cookie that is still there only buys the bounded
    /// restore window. Either way the gate eventually takes over on its own.
    private func scheduleLoginGate() {
        // Already gated: only a non-empty account report can open it again.
        guard !requiresLogin else {
            pendingGateTask?.cancel()
            pendingGateTask = nil
            return
        }
        guard pendingGateTask == nil else { return }
        let grace = signOutGrace
        let window = sessionRestoreWindow
        pendingGateTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: grace)
            guard let self, !Task.isCancelled else { return }
            if await self.webSession?.hasSessionCookie() == true {
                try? await Task.sleep(for: window)
                guard !Task.isCancelled else { return }
            }
            // No complete auth report means a transport/restore failure. A
            // still-present session may continue using its verified cache;
            // only a confirmed guest report closes that session.
            if await self.webSession?.hasSessionCookie() == true {
                self.applyAuthenticated(navigateToHome: false)
            } else {
                self.applyLoginGate(navigateToLogin: true)
            }
        }
    }

    /// Hides the native shell behind a full-screen Web login page. The tab bar
    /// is not rendered at all (the root view swaps), so there is no tab to
    /// leave through and no back gesture to dismiss it.
    private func applyLoginGate(navigateToLogin: Bool) {
        pendingGateTask?.cancel()
        pendingGateTask = nil
        requiresLogin = true
        isAuthResolved = true
        guard isConnected else { return }
        webSession?.blocksInternalNavigation = true
        webSession?.setBackForwardNavigationGesturesEnabled(false)
        if selectedTab != .profile { setSelectedTab(.profile) }
        webSession?.activate(tab: .profile)
        if navigateToLogin, webSession?.isShowingAuthPage != true {
            webSession?.navigate(path: Self.loginGatePath)
        }
    }

    /// Lifts the gate, restoring the native tab bar and the normal back gesture.
    private func applyAuthenticated(navigateToHome: Bool) {
        requiresLogin = false
        isAuthResolved = true
        UserDefaults.standard.set(true, forKey: Self.signedInBeforeKey)
        guard isConnected else { return }
        // Links this install to the signed-in account in the admin statistics.
        IosClientHeartbeat.shared.report(force: true)
        webSession?.blocksInternalNavigation = false
        webSession?.setBackForwardNavigationGesturesEnabled(true)
        if let path = pendingLink {
            pendingLink = nil
            showLink(path)
            return
        }
        guard navigateToHome else { return }
        setSelectedTab(.home)
        webSession?.activate(tab: .home)
        webSession?.navigate(path: ShellTab.home.defaultPath)
    }

    private func requestScheduleLoad(force: Bool, refreshCached: Bool = false) {
        guard let scheduleStore else { return }
        let restoredCache = !force && scheduleStore.restoreCachedSelection()
        if restoredCache, !refreshCached {
            scheduleTask?.cancel()
            return
        }
        scheduleTask?.cancel()
        scheduleTask = Task { @MainActor in
            // A relaunch shows the archived timetable before the web bridge has
            // booted, then refreshes it in place.
            var restoredArchive = false
            if !force, !restoredCache {
                restoredArchive = await self.archiveRestoreTask?.value ?? false
            }
            guard !Task.isCancelled else { return }
            guard self.webSession?.bridgeReady == true else {
                if let message = self.webSession?.errorMessage { scheduleStore.reportBridgeFailure(message) }
                else { scheduleStore.waitForBridge() }
                return
            }
            // Login can update account and JWXT state in consecutive messages.
            // Wait for that burst to settle before starting the next request.
            try? await Task.sleep(for: .milliseconds(100))
            guard !Task.isCancelled else { return }
            await self.webSession?.restoreAcademicSession()
            guard !Task.isCancelled else { return }
            if restoredCache || restoredArchive {
                // Calling the normal non-forced load lets the store paint the
                // restored snapshot immediately and schedule its own
                // stale-while-revalidate request. Keeping this path on the
                // existing load contract also keeps lightweight coordinator
                // test doubles source-compatible.
                if refreshCached { await scheduleStore.load(force: false) }
                return
            }
            await scheduleStore.load(force: force)
        }
    }

    private func setSelectedTab(_ tab: ShellTab) {
        guard selectedTab != tab else { return }
        // TabView provides the system tab selection handoff. Animating the
        // state here also animates the shared WKWebView host, which briefly
        // exposes its old page during a route load.
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) { selectedTab = tab }
    }
}
