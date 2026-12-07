#if canImport(AlarmKit)
import AlarmKit
import AppIntents
import SwiftUI
import WidgetKit

/// The countdown of a snoozed 上课闹钟 on the lock screen and in the Dynamic Island.
/// The system starts and ends it with the alarm; the app only schedules the alarm.
@available(iOS 26.0, *)
struct RoutineAlarmLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: AlarmAttributes<CPURoutineAlarmMetadata>.self) { context in
            HStack(spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Label(context.attributes.metadata?.title ?? "上课闹钟", systemImage: "alarm.fill")
                        .font(.headline)
                        .lineLimit(1)
                    Text("稍后再响")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    RoutineAlarmCountdown(state: context.state)
                        .font(.system(.largeTitle, design: .rounded, weight: .semibold))
                }
                Spacer(minLength: 0)
                RoutineAlarmStopButton(alarmID: context.state.alarmID)
            }
            .padding(16)
            .activityBackgroundTint(.black)
            .activitySystemActionForegroundColor(RoutineAlarmPalette.tint)
            .foregroundStyle(RoutineAlarmPalette.tint)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.attributes.metadata?.title ?? "上课闹钟", systemImage: "alarm.fill")
                        .font(.headline)
                        .lineLimit(1)
                        .foregroundStyle(RoutineAlarmPalette.tint)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    RoutineAlarmCountdown(state: context.state)
                        .font(.system(.title2, design: .rounded, weight: .semibold))
                        .foregroundStyle(RoutineAlarmPalette.tint)
                        .frame(width: 72)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text("稍后再响")
                            .foregroundStyle(.secondary)
                        Spacer()
                        RoutineAlarmStopButton(alarmID: context.state.alarmID)
                    }
                }
            } compactLeading: {
                Image(systemName: "zzz")
                    .foregroundStyle(RoutineAlarmPalette.tint)
            } compactTrailing: {
                RoutineAlarmCountdown(state: context.state)
                    .fontDesign(.rounded)
                    .foregroundStyle(RoutineAlarmPalette.tint)
                    .frame(width: 48)
            } minimal: {
                Image(systemName: "zzz")
                    .foregroundStyle(RoutineAlarmPalette.tint)
            }
            .keylineTint(RoutineAlarmPalette.tint)
        }
    }
}

private enum RoutineAlarmPalette {
    /// The class Live Activity's accent: the brand colour, light enough for the black surface.
    static let tint = Color(red: 70 / 255, green: 216 / 255, blue: 187 / 255)
}

@available(iOS 26.0, *)
private struct RoutineAlarmCountdown: View {
    let state: AlarmPresentationState

    var body: some View {
        Group {
            switch state.mode {
            case .countdown(let countdown):
                Text(timerInterval: countdown.startDate...countdown.fireDate, countsDown: true)
            case .paused(let paused):
                let remaining = max(0, Int(paused.totalCountdownDuration - paused.previouslyElapsedDuration))
                Text(String(format: "%d:%02d", remaining / 60, remaining % 60))
            case .alert:
                Text("正在响铃")
            @unknown default:
                Text("闹钟")
            }
        }
        .monospacedDigit()
    }
}

@available(iOS 26.0, *)
private struct RoutineAlarmStopButton: View {
    let alarmID: UUID

    var body: some View {
        Button(intent: CPUStopRoutineAlarmIntent(alarmID: alarmID)) {
            Label("关闭", systemImage: "stop.fill")
                .font(.headline)
                .frame(minWidth: 60, minHeight: 44)
                .padding(.horizontal, 12)
                .background(RoutineAlarmPalette.tint, in: Capsule())
                .foregroundStyle(.black)
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("关闭本次闹钟")
    }
}
#endif
