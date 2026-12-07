import BackgroundTasks
import Foundation

/// Best-effort work while the app is suspended: dismissing an expired Activity (APNs remains
/// the precise path), sending the timing plan a sync could not send while the phone was offline,
/// asking 教务 whether the timetable changed, arranging the next 课前提醒, and topping the
/// class alarms up to seven days ahead.
/// iOS decides when this task runs, and whether it runs at all.
@available(iOS 17.0, *)
@MainActor
final class LiveActivityBackgroundRefresh {
    static let shared = LiveActivityBackgroundRefresh()
    static let identifier = "cn.cputime.ios.next.liveactivity.refresh"
    private var registered = false
    private var pending: Date?
    /// Whatever else should happen on a background wake-up: the timetable check and the
    /// reminders that follow from it. Set by the app once its stores exist; a launch straight
    /// into the background has none and does only the Activity work.
    var timetableWork: (() async -> Void)?
    /// How long after the app leaves the screen the system is first asked to wake it.
    static let interval: TimeInterval = 2 * 3600

    func register() {
        guard !registered else { return }
        registered = true
        NativeLiveActivityController.shared.scheduleBackgroundWakeup = { [weak self] date in
            self?.schedule(at: date)
        }
        // 上课闹钟 asks to be woken after midnight, when its seven days gain one, and plans
        // again when an alarm is stopped on the lock screen with the app not running.
        NativeRoutineAlarms.shared.scheduleBackgroundWakeup = { [weak self] date in
            self?.schedule(at: date)
        }
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            CPUStopRoutineAlarmIntent.refreshReservations = {
                await NativeRoutineAlarms.shared.refreshInBackground()
            }
        }
        #endif
        registered = BGTaskScheduler.shared.register(
            forTaskWithIdentifier: Self.identifier, using: .main, launchHandler: Self.handle
        )
    }

    // The scheduler and expiration callbacks do not inherit the app's default
    // MainActor isolation. Only controller work crosses onto the main actor.
    nonisolated private static func handle(_ task: BGTask) {
        let completion = Completion(task: task)
        let work = Task { @MainActor in
            // A refresh request is used up when it runs. The Activity work asks for the next
            // one itself, at the end of the next activity; the one below is kept only if earlier.
            shared.pending = nil
            await NativeLiveActivityController.shared.reconcileInBackground()
            // A sync that failed left its retry to this wake-up (`LiveActivityPushService`).
            if #available(iOS 17.2, *) { await LiveActivityPushService.shared.retryInBackground() }
            await shared.timetableWork?()
            // After the timetable check, so the alarms follow what it found.
            await NativeRoutineAlarms.shared.refreshInBackground()
            shared.schedule(at: Date().addingTimeInterval(interval))
            completion.finish(success: !Task.isCancelled)
        }
        task.expirationHandler = { @Sendable in
            work.cancel()
            completion.finish(success: false)
        }
    }

    /// The app has left the screen: ask to be woken in a while.
    func enteredBackground() {
        guard registered, timetableWork != nil else { return }
        let target = Date().addingTimeInterval(Self.interval)
        // An earlier wake-up already asked for (an Activity about to expire) stands.
        if let pending, pending > Date(), pending < target { return }
        schedule(at: target)
    }

    /// One request serves every caller: an earlier one already asked for stands, and its run
    /// asks again for what remains.
    func schedule(at date: Date) {
        let earliest = max(date, Date().addingTimeInterval(60))
        if let pending, pending > Date(), pending < earliest.addingTimeInterval(30) { return }
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: Self.identifier)
        let request = BGAppRefreshTaskRequest(identifier: Self.identifier)
        request.earliestBeginDate = earliest
        do {
            try BGTaskScheduler.shared.submit(request)
            pending = earliest
        } catch {
            pending = nil
        }
    }

    nonisolated private final class Completion: @unchecked Sendable {
        private let task: BGTask
        private let lock = NSLock()
        private var finished = false

        init(task: BGTask) { self.task = task }

        func finish(success: Bool) {
            lock.lock()
            guard !finished else { lock.unlock(); return }
            finished = true
            lock.unlock()
            task.setTaskCompleted(success: success)
        }
    }
}
