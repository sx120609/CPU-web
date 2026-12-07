import Foundation

nonisolated struct ScheduleConnection: Equatable {
    var activated = false
    var paired = false
    var installed = false
    var reachable = false
}

nonisolated enum ScheduleDisplayState: Equatable {
    case loading, valid, refreshing, empty, loginRequired, awaitingFirstSync, offlineCache, stale
    case failed(ScheduleFailure)
}

/// Counts the work a WatchConnectivity delegate callback has handed to the
/// main actor: decoding a snapshot, saving it, sending its receipt. Entered
/// on the delegate's queue, before the hop, so a background wake can wait for
/// all of it without polling.
nonisolated final class SchedulePendingOperations: @unchecked Sendable {
    private let lock = NSLock()
    private var count = 0
    private var waiters: [CheckedContinuation<Void, Never>] = []

    func enter() { lock.lock(); count += 1; lock.unlock() }

    func leave() {
        lock.lock()
        count -= 1
        let completed = count == 0 ? waiters : []
        if count == 0 { waiters = [] }
        lock.unlock()
        completed.forEach { $0.resume() }
    }

    var isIdle: Bool {
        lock.lock()
        defer { lock.unlock() }
        return count == 0
    }

    func waitUntilIdle() async {
        await withCheckedContinuation { continuation in
            lock.lock()
            if count == 0 { lock.unlock(); continuation.resume() }
            else { waiters.append(continuation); lock.unlock() }
        }
    }
}

@MainActor
protocol ScheduleTransport: AnyObject {
    var connection: ScheduleConnection { get }
    var pendingOperations: SchedulePendingOperations { get }
    /// The fingerprint of the snapshot this device holds. A snapshot too
    /// large for the application context is announced by fingerprint there
    /// and follows as a file; this tells whether it has already arrived.
    var retainedSnapshotID: (() -> String?)? { get set }
    var onConnectionChange: (() -> Void)? { get set }
    /// Returns the snapshot actually retained after validation. It can be newer
    /// than an out-of-order incoming payload and is the only safe receipt target.
    var onSnapshot: ((Data) throws -> ScheduleEnvelope)? { get set }
    var onRefreshRequest: (() -> Void)? { get set }
    var onAcknowledgement: ((String, Date) -> Void)? { get set }
    var onError: ((ScheduleFailure) -> Void)? { get set }
    var onClear: (() -> Void)? { get set }
    func activate()
    func updateSnapshot(_ data: Data) throws
    func updateStatus(_ failure: ScheduleFailure, snapshot: Data?) throws
    func requestRefresh(completion: @escaping (Result<Void, ScheduleFailure>) -> Void)
}

@MainActor
protocol ScheduleDataProvider: AnyObject {
    var onSnapshot: ((Data) -> Void)? { get set }
    var onFailure: ((ScheduleFailure) -> Void)? { get set }
    func refresh()
}

@MainActor
final class ScheduleSyncCoordinator {
    enum Role {
        case phone, watch
        var sendsSnapshots: Bool { self == .phone }
        var receivesSnapshots: Bool { self == .watch }
    }
    let repository: CourseRepository
    let transport: any ScheduleTransport
    private let role: Role
    private let provider: (any ScheduleDataProvider)?
    private let defaults: UserDefaults?
    private var started = false
    private var sending = false
    private var refreshTimeout: Task<Void, Never>?
    private var lastSentData: Data?
    // The phone's persisted Watch cache has no current-session proof. Only a
    // snapshot published by the authenticated native store unlocks sending.
    private var phoneSnapshotValidated = false
    /// Watch only: nothing valid is cached and the phone has yet to be asked.
    private var cacheRequestPending = false
    private(set) var refreshing = false
    private(set) var error: ScheduleFailure?
    private(set) var lastQueuedAt: Date?
    private(set) var lastSyncedAt: Date?
    var onChange: (() -> Void)?
    var onSnapshotChange: (() -> Void)?

    var connectionIssue: ScheduleFailure? {
        guard started else { return nil }
        let connection = transport.connection
        if !connection.activated { return .notActivated }
        if !connection.paired { return .notPaired }
        if !connection.installed { return .notInstalled }
        if !connection.reachable { return .unavailable }
        return nil
    }

    init(role: Role, repository: CourseRepository, transport: any ScheduleTransport,
         provider: (any ScheduleDataProvider)? = nil, defaults: UserDefaults? = nil) {
        self.role = role
        self.repository = repository
        self.transport = transport
        self.provider = provider
        self.defaults = defaults
        lastSyncedAt = defaults?.object(forKey: "watchScheduleLastAcknowledged") as? Date
        error = repository.error
        transport.onConnectionChange = { [weak self] in self?.connectionDidChange() }
        transport.onSnapshot = { [weak self] data in
            guard let self else { throw ScheduleFailure.invalidData }
            return try self.acceptWatchSnapshot(data)
        }
        transport.onRefreshRequest = { [weak self] in self?.refresh() }
        transport.onAcknowledgement = { [weak self] fingerprint, receivedAt in self?.acknowledge(fingerprint, at: receivedAt) }
        transport.onError = { [weak self] failure in self?.fail(failure) }
        transport.onClear = { [weak self] in self?.clearReceivedSnapshot() }
        transport.retainedSnapshotID = { [weak self] in try? self?.repository.snapshot?.fingerprint() }
        provider?.onSnapshot = { [weak self] data in self?.acceptPhoneSnapshot(data) }
        provider?.onFailure = { [weak self] failure in self?.fail(failure) }
    }

    private func connectionDidChange() {
        onChange?()
        let connection = transport.connection
        if !connection.activated || !connection.installed || !connection.paired { lastSentData = nil }
        guard role.sendsSnapshots else {
            requestMissingCache()
            return
        }
        sendLatest()
        sendSourceStatus()
    }

    private func acceptWatchSnapshot(_ data: Data) throws -> ScheduleEnvelope {
        guard role.receivesSnapshots else { throw ScheduleFailure.invalidData }
        let previous = repository.snapshot
        let retained = try repository.accept(data)
        error = nil
        refreshTimeout?.cancel()
        refreshing = false
        cacheRequestPending = false
        lastSyncedAt = .now
        if previous != retained { onSnapshotChange?() }
        onChange?()
        return retained
    }

    private func acceptPhoneSnapshot(_ data: Data) {
        guard role.sendsSnapshots else { return }
        do {
            if !phoneSnapshotValidated {
                _ = try ScheduleEnvelope.decode(data)
                try repository.clear()
            }
            let previous = repository.snapshot
            let retained = try repository.accept(data)
            phoneSnapshotValidated = true
            refreshing = false
            error = nil
            if previous != retained { onSnapshotChange?() }
            sendLatest()
            onChange?()
        } catch { fail(error as? ScheduleFailure ?? .invalidData) }
    }

    private func acknowledge(_ fingerprint: String, at receivedAt: Date) {
        // A Watch app from before dated days saves the snapshot without the
        // fields it does not know and names what it saved.
        guard role.sendsSnapshots, phoneSnapshotValidated, let snapshot = repository.snapshot,
              fingerprint == (try? snapshot.fingerprint())
                || (snapshot.legacy() != snapshot && fingerprint == (try? snapshot.legacy().fingerprint())),
              receivedAt <= Date.now.addingTimeInterval(300),
              receivedAt >= snapshot.generatedAt else { return }
        lastSyncedAt = receivedAt
        defaults?.set(lastSyncedAt, forKey: "watchScheduleLastAcknowledged")
        onChange?()
    }

    func start() {
        guard !started else { return }
        started = true
        transport.activate()
        onChange?()
    }

    func foreground() {
        start()
        if role.sendsSnapshots {
            sendLatest()
            // Outside the term, the next term may have been published since.
            if repository.snapshot == nil || repository.snapshot!.isStale(at: .now)
                || repository.snapshot!.week(on: .now) == 0 { refresh() }
        } else {
            // A healthy cache never wakes the phone. A lost or damaged file is
            // written again from memory; only with nothing to show is the
            // phone asked, once it can be reached. Signed out, there is
            // nothing to ask for: the phone sends a timetable when it has one.
            cacheRequestPending = !repository.repairCache() && error != .loginRequired
            requestMissingCache()
        }
        onChange?()
    }

    private func requestMissingCache() {
        guard role.receivesSnapshots, cacheRequestPending, !refreshing,
              transport.connection.activated, transport.connection.reachable else { return }
        cacheRequestPending = false
        refresh()
    }

    /// Nothing a delegate callback started is still being decoded, saved or
    /// acknowledged.
    var isIdle: Bool { transport.pendingOperations.isIdle }

    func waitUntilIdle() async { await transport.pendingOperations.waitUntilIdle() }

    func refresh() {
        guard !refreshing else { return }
        refreshing = true
        error = nil
        onChange?()
        if role.sendsSnapshots {
            sendLatest(force: true)
            provider?.refresh()
            if provider == nil { fail(.sourceUnavailable) }
        } else {
            transport.requestRefresh { [weak self] result in
                guard let self else { return }
                switch result {
                case .failure(let failure): self.fail(failure)
                case .success:
                    // sendMessage only accepted the request; a context or timeout finishes it.
                    if self.refreshing {
                        self.refreshTimeout?.cancel()
                        self.refreshTimeout = Task { @MainActor [weak self] in
                            try? await Task.sleep(nanoseconds: 45_000_000_000)
                            guard !Task.isCancelled else { return }
                            self?.fail(.sourceUnavailable)
                        }
                    }
                }
                self.onChange?()
            }
        }
    }

    func sendLatest(force: Bool = false) {
        guard role.sendsSnapshots, phoneSnapshotValidated, !sending, let snapshot = repository.snapshot else { return }
        let connection = transport.connection
        guard connection.activated, connection.paired, connection.installed else { return }
        sending = true
        defer { sending = false }
        do {
            let data = try snapshot.encoded()
            if !force && lastSentData == data { return }
            try transport.updateSnapshot(data)
            lastSentData = data
            if error == .syncFailed || error == .unavailable { error = nil }
            lastQueuedAt = .now // Accepted by the OS, not proof of Watch delivery.
        } catch { self.error = error as? ScheduleFailure ?? .syncFailed }
        onChange?()
    }

    func fail(_ failure: ScheduleFailure) {
        refreshTimeout?.cancel()
        error = failure
        refreshing = false
        // A snapshot whose file transfer failed has not reached the Watch:
        // the next foreground or connection change sends it again.
        if failure == .syncFailed { lastSentData = nil }
        sendSourceStatus()
        onChange?()
    }

    /// Clears account-scoped course data before publishing a signed-out status.
    /// A normal JWXT authorization expiry does not use this path, so an offline
    /// timetable remains available while the website account is still the same.
    func clearForAccountChange() {
        phoneSnapshotValidated = false
        do {
            try repository.clear()
            lastSentData = nil
            lastQueuedAt = nil
            lastSyncedAt = nil
            defaults?.removeObject(forKey: "watchScheduleLastAcknowledged")
            error = .loginRequired
            sendSourceStatus()
            onSnapshotChange?()
            onChange?()
        } catch {
            fail(.storage)
        }
    }

    private func clearReceivedSnapshot() {
        guard role.receivesSnapshots else { return }
        do {
            try repository.clear()
            lastSentData = nil
            lastSyncedAt = nil
            onSnapshotChange?()
            onChange?()
        } catch {
            fail(.storage)
        }
    }

    private func sendSourceStatus() {
        guard role.sendsSnapshots, let error, [.loginRequired, .sourceUnavailable, .invalidData, .unsupportedVersion].contains(error),
              transport.connection.activated, transport.connection.paired, transport.connection.installed else { return }
        do {
            try transport.updateStatus(error, snapshot: phoneSnapshotValidated ? repository.snapshot?.encoded() : nil)
            lastSentData = nil // A later recovery must replace the status, even if course data is unchanged.
        } catch { /* Keep the original actionable provider error. Retry on the next connection change. */ }
    }

    func state(at now: Date = .now) -> ScheduleDisplayState {
        if refreshing { return .refreshing }
        if let error { return error == .loginRequired ? .loginRequired : .failed(error) }
        guard let value = repository.snapshot else {
            guard started else { return .loading }
            let connection = transport.connection
            guard connection.activated else { return .loading }
            if !connection.paired { return .failed(.notPaired) }
            if !connection.installed { return .failed(.notInstalled) }
            return .awaitingFirstSync
        }
        if value.isStale(at: now) { return .stale }
        if !transport.connection.reachable { return .offlineCache }
        return value.courses.isEmpty ? .empty : .valid
    }
}

extension ScheduleFailure {
    /// The failure as the Watch tells it. The descriptions above are the
    /// phone's, which speaks of the Watch where the Watch means its iPhone.
    var watchDescription: String {
        switch self {
        case .notActivated: return "正在连接 iPhone。"
        case .notPaired: return "未检测到配对的 iPhone。"
        case .notInstalled: return "请在 iPhone 上安装药大拾间。"
        default: return errorDescription ?? "同步失败，已保留上次课表，请重试。"
        }
    }
}

extension ScheduleDisplayState {
    /// The one line the Watch's 「同步与连接」 page says about the sync.
    /// `connectionIssue` is what stands between the Watch and its iPhone.
    func watchStatus(connectionIssue: ScheduleFailure?) -> String {
        switch self {
        case .loading: return "正在连接 iPhone。"
        case .refreshing: return "正在请求 iPhone 同步。"
        case .valid: return "课表已同步，可离线查看。"
        case .empty: return "课表已同步，这学期还没有课程。"
        case .stale: return "课表超过一天没有更新，连接 iPhone 后会同步。"
        case .offlineCache:
            // Out of reach is the ordinary case; anything else is worth naming.
            guard let connectionIssue, connectionIssue != .unavailable else { return "等待 iPhone 连接，可查看离线课表。" }
            return connectionIssue.watchDescription
        case .loginRequired: return ScheduleFailure.loginRequired.watchDescription
        case .awaitingFirstSync: return ScheduleFailure.awaitingFirstSync.watchDescription
        case .failed(let failure): return failure.watchDescription
        }
    }
}
