#if canImport(AlarmKit)
import AlarmKit
import AppIntents
import Foundation

/// What 上课闹钟 attaches to each system alarm.
/// This file is compiled into both the app, which schedules the alarms, and the
/// widget extension, which draws their countdown while one is snoozed.
@available(iOS 26.0, *)
nonisolated struct CPURoutineAlarmMetadata: AlarmMetadata {
    let kind: String
    let date: String
    /// The line the countdown shows. An alarm scheduled before the countdown existed has none.
    var title: String? = nil
}

/// 关闭 on a ringing or snoozed alarm. The system runs it in the app, which then plans
/// again: the day that just rang is replaced by the seventh day without the app being opened.
@available(iOS 26.0, *)
struct CPUStopRoutineAlarmIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "关闭闹钟"
    static let isDiscoverable = false
    /// Set by the app as it launches. The widget extension has nothing to plan.
    static var refreshReservations: (() async -> Void)?

    @Parameter(title: "闹钟")
    var alarmID: String

    init() {}

    init(alarmID: UUID) {
        self.alarmID = alarmID.uuidString
    }

    func perform() async throws -> some IntentResult {
        if let id = UUID(uuidString: alarmID) { try? AlarmManager.shared.stop(id: id) }
        await Self.refreshReservations?()
        return .result()
    }
}
#endif
