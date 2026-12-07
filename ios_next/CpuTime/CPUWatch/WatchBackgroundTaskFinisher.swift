import Foundation

@MainActor
protocol WatchBackgroundTaskCompleting: AnyObject {
    var expirationHandler: (() -> Void)? { get set }
    func completeWithoutSnapshot()
}

/// Bounds WatchConnectivity background execution even when activation or
/// delivery never reaches a clean, drained state.
@MainActor
final class WatchConnectivityBackgroundTaskFinisher {
    private var pending: [any WatchBackgroundTaskCompleting] = []
    private var timeoutTask: Task<Void, Never>?
    private let timeout: Duration
    var onBecameIdle: (() -> Void)?

    init(timeout: Duration = .seconds(8)) {
        self.timeout = timeout
    }

    var pendingCount: Int { pending.count }

    func append(_ task: any WatchBackgroundTaskCompleting) {
        task.expirationHandler = { [weak self] in
            Task { @MainActor in self?.completeAll() }
        }
        pending.append(task)
        guard timeoutTask == nil else { return }
        let timeout = timeout
        timeoutTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: timeout)
            guard !Task.isCancelled else { return }
            self?.completeAll()
        }
    }

    /// Completes once WCSession has drained and the work its deliveries
    /// started here (decoding, saving, the receipt) has finished. watchOS may
    /// suspend the app right after completion, so a timetable still being
    /// saved would be lost.
    func completeIfReady(after localWork: () async -> Void, transportReady: () -> Bool, localIdle: () -> Bool) async {
        while !pending.isEmpty && transportReady() {
            await localWork()
            guard transportReady() else { return }
            // Another delivery may have registered work while this task was resuming.
            if localIdle() {
                completeAll()
                return
            }
        }
    }

    func completeAll() {
        guard !pending.isEmpty else { return }
        timeoutTask?.cancel()
        timeoutTask = nil
        let tasks = pending
        pending.removeAll()
        for task in tasks {
            task.expirationHandler = nil
            task.completeWithoutSnapshot()
        }
        onBecameIdle?()
    }
}
