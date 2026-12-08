import AppIntents
import SwiftUI
import WidgetKit

@main
struct CPUWebWidgetBundle: WidgetBundle {
    var body: some Widget {
        UpcomingScheduleWidget()
        TodayScheduleWidget()
        TwoDayScheduleWidget()
        WeekScheduleWidget()
        OverviewScheduleWidget()
        AgendaWidget()
        liveActivity
        #if canImport(AlarmKit)
        // The countdown of a snoozed 上课闹钟.
        if #available(iOS 26.0, *) {
            RoutineAlarmLiveActivityWidget()
        }
        #endif
        // Control Center buttons.
        if #available(iOS 18.0, *) {
            ScheduleOpenControl()
            ScheduleAgendaControl()
        }
    }

    private var liveActivity: some Widget {
        // WidgetBundleBuilder supports availability without an else branch.
        // Its public availability wrapper keeps one activity configuration
        // registered on both iOS 17 and versions with Watch family support.
        if #available(iOS 18.0, *) {
            return WidgetBundleBuilder.buildOptional(
                WidgetBundleBuilder.buildLimitedAvailability(ScheduleLiveActivityModernWidget())
            )
        }
        return WidgetBundleBuilder.buildOptional(
            WidgetBundleBuilder.buildLimitedAvailability(ScheduleLiveActivityWidget())
        )
    }
}

@available(iOS 18.0, *)
private struct ScheduleLiveActivityModernWidget: Widget {
    var body: some WidgetConfiguration {
        ScheduleLiveActivityWidget().body
            .supplementalActivityFamilies([.small, .medium])
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ScheduleLiveActivityAttributes.self) { context in
            let state = context.state.resolvedForBroadcast(attributes: context.attributes)
            Group {
                if #available(iOS 18.0, *) {
                    ScheduleLiveActivityAdaptiveContent(state: state)
                } else {
                    ScheduleLiveActivityLockScreen(state: state)
                        .modifier(ScheduleLiveActivitySurface())
                }
            }
            .activitySystemActionForegroundColor(.white)
            .fontDesign(ScheduleLiveActivityStyle.current.fontDesign)
        } dynamicIsland: { context in
            let state = context.state.resolvedForBroadcast(attributes: context.attributes)
            let style = ScheduleLiveActivityStyle.current
            return DynamicIsland {
                // The camera owns the centre of the expanded island. Put the
                // title in the full-width bottom region rather than squeezing
                // it between the logo, camera and a growing timer.
                // The logo with the status on the left and the countdown on the
                // right are two regions the system aligns by their top edge:
                // both take the height of the two-line countdown and centre in
                // it. Neither uses `belowIfTooWide`, which judges a full-width
                // row too wide every time and pushes it under the camera.
                DynamicIslandExpandedRegion(.leading, priority: 1) {
                    // With a row each for two people the top row is left out:
                    // the rows say whose class is which and carry a timer
                    // each, and the island's height goes to them at full size.
                    if state.pairedCompanion == nil {
                        HStack(spacing: 6) {
                            ScheduleLiveActivityLogo(size: 22)
                            Text(state.islandTitle)
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(ScheduleLiveActivityPalette.accent)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                        .padding(.leading, ScheduleLiveActivityIslandHeader.leadingInset)
                        .frame(maxWidth: .infinity, minHeight: ScheduleLiveActivityIslandHeader.height, alignment: .leading)
                        .fontDesign(style.fontDesign)
                    }
                }
                DynamicIslandExpandedRegion(.trailing, priority: 1) {
                    if state.pairedCompanion == nil {
                        ScheduleLiveActivityCountdown(state: state, compact: true)
                            .padding(.trailing, ScheduleLiveActivityIslandHeader.trailingInset)
                            .frame(maxWidth: .infinity, minHeight: ScheduleLiveActivityIslandHeader.height, alignment: .trailing)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Group {
                        if state.pairedCompanion != nil {
                            ScheduleLiveActivityPairRows(state: state)
                                .padding(.horizontal, 6)
                                .padding(.bottom, 8)
                                .padding(.top, 6)
                        } else if state.phase == .idle {
                            ScheduleLiveActivityFinishedRow(title: state.finishedTitle)
                                .padding(.top, 6)
                        } else {
                            ScheduleLiveActivityExpandedDetails(state: state)
                                .padding(.top, 6)
                        }
                    }
                    .fontDesign(style.fontDesign)
                }
            } compactLeading: {
                ScheduleLiveActivityCompactLeading(state: state)
            } compactTrailing: {
                ScheduleLiveActivityCompactTimer(state: state)
            } minimal: {
                ScheduleLiveActivityMinimalAdaptive(state: state)
            }
            .widgetURL(context.attributes.deepLinkURL)
            .keylineTint(style.keyline ?? ScheduleLiveActivityPalette.brand)
        }
    }
}

@available(iOS 18.0, *)
private struct ScheduleLiveActivityAdaptiveContent: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    @Environment(\.activityFamily) private var family

    var body: some View {
        switch family {
        case .small:
            ScheduleLiveActivityWatchCard(state: state)
        case .medium:
            ScheduleLiveActivityLockScreen(state: state).modifier(ScheduleLiveActivitySurface())
        @unknown default:
            ScheduleLiveActivityLockScreen(state: state).modifier(ScheduleLiveActivitySurface())
        }
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityLockScreen: View {
    let state: ScheduleLiveActivityAttributes.ContentState

    /// On the dark glass the wallpaper shows through the card: no brand wash
    /// is laid over it, and the faintest text takes the lighter grey.
    private var onGlass: Bool { ScheduleLiveActivitySurface.usesGlass }
    private var paired: Bool { state.pairedCompanion != nil }

    var body: some View {
        Group {
            if state.phase == .idle {
                // Over, or its details cannot be read for now: the logo and
                // one line, without the empty rows of a class.
                ScheduleLiveActivityFinishedCard(title: state.finishedTitle)
            } else {
                course
            }
        }
        .background {
            if !onGlass {
                LinearGradient(
                    colors: [ScheduleLiveActivityPalette.brand.opacity(0.2), .clear],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            }
        }
        .environment(\.scheduleLiveActivityOnGlass, onGlass)
    }

    private var course: some View {
        VStack(alignment: .leading, spacing: paired ? 9 : 7) {
            if paired {
                // The partner has a class around this one: a row each.
                HStack(spacing: 8) {
                    ScheduleLiveActivityLogo(size: 24)
                    Text(state.islandTitle)
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                        .lineLimit(1)
                    Spacer(minLength: 4)
                }
                if let note = state.normalizedAdjustmentNote {
                    ScheduleLiveActivityAdjustmentChip(note: note)
                }
                ScheduleLiveActivityPairRows(state: state, showsProgress: true)
            } else {
            HStack(alignment: .center, spacing: 10) {
                ScheduleLiveActivityLogo(size: 34)
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 5) {
                        Text(state.courseName)
                            .font(.system(size: 19, weight: .bold))
                            .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                            .lineLimit(1)
                            .truncationMode(.tail)
                        if let companion = state.companion, companion.together {
                            ScheduleLiveActivityTogetherTag(label: companion.label, hue: companion.hue)
                        }
                    }
                    Text(ScheduleLiveActivityFormatting.timeRange(start: state.startDate, end: state.endDate))
                        .font(.system(size: 12, weight: .medium, design: .rounded).monospacedDigit())
                        .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                ScheduleLiveActivityCountdown(state: state)
            }

            if let note = state.normalizedAdjustmentNote {
                ScheduleLiveActivityAdjustmentChip(note: note)
            }
            ScheduleLiveActivityCourseDetails(state: state)
            ScheduleLiveActivityProgress(state: state)
            }

            if state.hasNextCourse {
                ScheduleLiveActivityNextCourse(state: state)
                    .padding(.top, 1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // ActivityKit supplies the rounded background, not content insets.
        // Keep every baseline clear of its corners, including the next row.
        .padding(.horizontal, 21)
        .padding(.vertical, paired ? 12 : 14)
    }
}

/// What is left of an activity once its class is over, or while its details
/// cannot be read: the logo and one line.
@available(iOS 16.1, *)
private struct ScheduleLiveActivityFinishedCard: View {
    let title: String
    /// The Apple Watch Smart Stack card's, a size smaller.
    var compact = false

    var body: some View {
        HStack(spacing: compact ? 8 : 12) {
            ScheduleLiveActivityLogo(size: compact ? 20 : 32)
            Text(title)
                .font(.system(size: compact ? 13 : 17, weight: .bold))
                .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, compact ? 12 : 21)
        .padding(.vertical, compact ? 10 : 16)
    }
}

/// The same line in the bottom of the expanded island.
@available(iOS 16.1, *)
private struct ScheduleLiveActivityFinishedRow: View {
    let title: String

    var body: some View {
        Text(title)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 6)
            .padding(.bottom, 8)
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityExpandedDetails: View {
    let state: ScheduleLiveActivityAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                HStack(spacing: 5) {
                    Text(state.courseName)
                        .font(.system(size: 19, weight: .bold))
                        .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    if let companion = state.companion, companion.together {
                        ScheduleLiveActivityTogetherTag(label: companion.label, hue: companion.hue)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Text(ScheduleLiveActivityFormatting.timeRange(start: state.startDate, end: state.endDate))
                    .font(.system(size: 11, weight: .medium, design: .rounded).monospacedDigit())
                    .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
                    .fixedSize()
            }
            if let note = state.normalizedAdjustmentNote {
                ScheduleLiveActivityAdjustmentChip(note: note)
            }
            ScheduleLiveActivityCourseDetails(state: state)
            ScheduleLiveActivityProgress(state: state)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // The bottom region is clipped by Dynamic Island's own capsule. Keep
        // the progress track and the metadata away from its lower corners.
        .padding(.horizontal, 6)
        .padding(.bottom, 8)
    }
}

/// 情侣课表：两人这段时间都有课时，一人一行。自己的在上、TA 的在下，
/// 各有自己的倒计时；行首的小标签写明是谁的课。
@available(iOS 16.1, *)
private struct ScheduleLiveActivityPairRows: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    var showsProgress = false
    var compact = false

    var body: some View {
        VStack(alignment: .leading, spacing: compact ? 5 : 8) {
            ScheduleLiveActivityPairRow(entry: .own(state), showsProgress: showsProgress, compact: compact)
            if let companion = state.pairedCompanion {
                ScheduleLiveActivityPairRow(entry: .partner(companion), showsProgress: showsProgress, compact: compact)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct ScheduleLiveActivityPairEntry {
    let tag: String
    let tint: Color
    let courseName: String
    let detail: String
    let inProgress: Bool
    /// The countdown; nil while there is nothing to count down to.
    let timer: ClosedRange<Date>?
    let progress: ClosedRange<Date>?

    static func own(_ state: ScheduleLiveActivityAttributes.ContentState) -> Self {
        let end = state.phase == .inProgress ? state.endDate : state.startDate
        return Self(tag: "我", tint: ScheduleLiveActivityPalette.person(state.companion?.ownHue, fallback: ScheduleLiveActivityPalette.accent),
                    courseName: state.courseName,
                    detail: detail(location: state.location, teacher: state.teacher, period: state.periodLabel),
                    inProgress: state.phase == .inProgress,
                    timer: state.phase == .idle ? nil : min(state.updatedAt, end)...end,
                    progress: state.phase == .inProgress && state.endDate > state.startDate ? state.startDate...state.endDate : nil)
    }

    static func partner(_ companion: ScheduleLiveActivityAttributes.ContentState.Companion) -> Self {
        let inProgress = companion.phase == .inProgress
        let end = inProgress ? companion.endDate : companion.startDate
        return Self(tag: companion.label.isEmpty ? "TA" : companion.label, tint: ScheduleLiveActivityPalette.partner(companion.hue),
                    courseName: companion.courseName,
                    detail: detail(location: companion.location, teacher: companion.teacher, period: companion.periodLabel),
                    inProgress: inProgress, timer: min(companion.updatedAt, end)...end,
                    progress: inProgress && companion.endDate > companion.startDate ? companion.startDate...companion.endDate : nil)
    }

    private static func detail(location: String, teacher: String, period: String?) -> String {
        [location.isEmpty ? teacher : location, period ?? ""]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityPairRow: View {
    let entry: ScheduleLiveActivityPairEntry
    var showsProgress = false
    var compact = false
    @Environment(\.scheduleLiveActivityOnGlass) private var onGlass

    /// Each row takes the colour its person picked for the couple
    /// timetable, so the two can be told apart before either tag is read.
    private var tint: Color { entry.tint }

    var body: some View {
        HStack(alignment: .top, spacing: compact ? 6 : 8) {
            Capsule()
                .fill(tint)
                .frame(width: 3)
                .padding(.vertical, 1)
            VStack(alignment: .leading, spacing: compact ? 1 : 3) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(entry.courseName)
                        .font(.system(size: compact ? 13 : 15, weight: .bold))
                        .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    ScheduleLiveActivityTimer(interval: entry.timer)
                        .font(.system(size: compact ? 13 : 15, weight: .semibold, design: .rounded).monospacedDigit())
                        .foregroundStyle(tint)
                }
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text(entry.tag)
                        .font(.system(size: compact ? 9 : 10, weight: .bold))
                        .foregroundStyle(tint)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .padding(.horizontal, 5)
                        .padding(.vertical, 1)
                        .background(tint.opacity(0.18), in: Capsule())
                        .frame(maxWidth: compact ? 44 : 72, alignment: .leading)
                        .fixedSize(horizontal: true, vertical: false)
                    if !entry.detail.isEmpty {
                        Text(entry.detail)
                            .font(.system(size: compact ? 10 : 11, weight: .medium))
                            .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
                            .lineLimit(1)
                            .truncationMode(.middle)
                    }
                    Spacer(minLength: 4)
                    if !compact, entry.timer != nil {
                        Text(entry.inProgress ? "距下课" : "距上课")
                            .font(.system(size: 10, weight: .medium))
                            .foregroundStyle(ScheduleLiveActivityPalette.tertiaryText(onGlass: onGlass))
                            .fixedSize()
                    }
                }
                if showsProgress, let progress = entry.progress {
                    ProgressView(timerInterval: progress, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                        .progressViewStyle(.linear)
                        .tint(tint)
                        .frame(height: 4)
                        .background(ScheduleLiveActivityPalette.divider, in: Capsule())
                        .padding(.top, 1)
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(entry.tag)：\(entry.courseName)，\(entry.inProgress ? "正在上课" : "即将上课")")
    }
}

/// 两人上的是同一节课：不拆成两行，课名后面标一下。
@available(iOS 16.1, *)
private struct ScheduleLiveActivityTogetherTag: View {
    let label: String
    var hue: Int? = nil

    var body: some View {
        let tint = ScheduleLiveActivityPalette.partner(hue)
        HStack(spacing: 2) {
            Image(systemName: "heart.fill").font(.system(size: 8))
            Text("一起上").font(.system(size: 10, weight: .bold))
        }
        .foregroundStyle(tint)
        .padding(.horizontal, 5)
        .padding(.vertical, 1)
        .background(tint.opacity(0.18), in: Capsule())
        .fixedSize()
        .accessibilityLabel("和\(label.isEmpty ? "TA" : label)一起上")
    }
}

/// 调休那天锁屏上多一行说明。补课日显示的是另一天的课，不说清楚就是一节
/// 看起来不该存在的课。
@available(iOS 16.1, *)
private struct ScheduleLiveActivityAdjustmentChip: View {
    let note: String

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "calendar.badge.exclamationmark")
                .font(.system(size: 10, weight: .semibold))
            Text(note)
                .font(.system(size: 11, weight: .medium))
                .lineLimit(1)
                .truncationMode(.tail)
        }
        .foregroundStyle(ScheduleLiveActivityPalette.brand)
        .padding(.horizontal, 7)
        .padding(.vertical, 2)
        .background(ScheduleLiveActivityPalette.brand.opacity(0.16), in: Capsule())
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityCourseDetails: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    @Environment(\.scheduleLiveActivityOnGlass) private var onGlass

    // The title and the countdown carry the weight; this line stays light,
    // and on glass the room steps back to the grey of the teacher beside it.
    var body: some View {
        HStack(spacing: 10) {
            if !state.location.isEmpty {
                Text(state.location)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(onGlass ? ScheduleLiveActivityPalette.secondaryText : ScheduleLiveActivityPalette.primaryText)
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .minimumScaleFactor(0.78)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack(spacing: 6) {
                if !state.teacher.isEmpty {
                    Text(state.teacher)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .minimumScaleFactor(0.72)
                }
                if let period = state.periodLabel, !period.isEmpty {
                    Text(period)
                        .fixedSize()
                }
            }
            .font(.system(size: 12, weight: .regular))
            .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
            .frame(maxWidth: .infinity, alignment: state.location.isEmpty ? .leading : .trailing)
        }
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityCountdown: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    /// The expanded island's, a size smaller than the lock screen's.
    var compact = false

    var body: some View {
        // Nothing is left to count once the class is over: no label, no dash.
        if state.phase != .idle {
            VStack(alignment: .trailing, spacing: compact ? 0 : 3) {
                Text(state.countdownTitle)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
                ScheduleLiveActivityTimer(state: state)
                    .font(.system(size: compact ? 21 : 25, weight: .medium, design: .rounded).monospacedDigit())
                    .foregroundStyle(ScheduleLiveActivityPalette.accent)
            }
            .fixedSize()
            .accessibilityElement(children: .combine)
        }
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityNextCourse: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    @Environment(\.scheduleLiveActivityOnGlass) private var onGlass

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Divider()
                .overlay(ScheduleLiveActivityPalette.divider)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text("下一节")
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(ScheduleLiveActivityPalette.tertiaryText(onGlass: onGlass))
                    .fixedSize()
                Text([state.nextCourseName, state.nextCourseContext].compactMap { $0 }.joined(separator: "  "))
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let start = state.nextCourseStart {
                    Text(ScheduleLiveActivityFormatting.timeRange(start: start, end: state.nextCourseEnd))
                        .font(.system(size: 10, weight: .medium, design: .rounded).monospacedDigit())
                        .foregroundStyle(ScheduleLiveActivityPalette.tertiaryText(onGlass: onGlass))
                        .lineLimit(1)
                        .frame(width: 80, alignment: .trailing)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 1)
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityWatchCard: View {
    let state: ScheduleLiveActivityAttributes.ContentState

    var body: some View {
        // Smart Stack's mirrored small activity has a much shorter proposal
        // than the phone lock screen. Fit within it instead of overflowing a
        // six-row stack and losing the logo/top baseline to the system clip.
        Group {
            if state.phase == .idle {
                ScheduleLiveActivityFinishedCard(title: state.finishedTitle, compact: true)
                    .frame(maxHeight: .infinity, alignment: .center)
            } else {
                Group {
                    if state.pairedCompanion != nil {
                        ViewThatFits(in: .vertical) {
                            merged(titleSize: 13, spacing: 4)
                            merged(titleSize: 11, spacing: 1)
                        }
                    } else {
                        ViewThatFits(in: .vertical) {
                            content(showsTimeRange: true)
                            content(showsTimeRange: false)
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
            }
        }
        // The Smart Stack card keeps a surface of its own, whatever the
        // phone's card is set to.
        .activityBackgroundTint(ScheduleLiveActivityStyle.current.canvas ?? ScheduleLiveActivityPalette.compactSurface)
        .activitySystemActionForegroundColor(.white)
    }

    /// 情侣课表：一人一行，自己的在上。The phone's two-line rows do not fit
    /// the card, so a row here is the tag, the course and its countdown.
    private func merged(titleSize: CGFloat, spacing: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: spacing) {
            courseRow(.own(state), titleSize: titleSize)
            if let companion = state.pairedCompanion {
                courseRow(.partner(companion), titleSize: titleSize)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .fixedSize(horizontal: false, vertical: true)
    }

    private func courseRow(_ entry: ScheduleLiveActivityPairEntry, titleSize: CGFloat) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(entry.tag)
                .font(.system(size: 10, weight: .medium))
                .foregroundStyle(entry.tint)
                .lineLimit(1)
                .frame(width: 22, alignment: .leading)
            Text(entry.courseName)
                .font(.system(size: titleSize, weight: .bold))
                .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                .lineLimit(1)
                .truncationMode(.tail)
                .frame(maxWidth: .infinity, alignment: .leading)
            ScheduleLiveActivityTimer(interval: entry.timer, allowsHours: false)
                .font(.system(size: 12, weight: .semibold, design: .rounded).monospacedDigit())
                .foregroundStyle(entry.tint)
                .lineLimit(1)
                .frame(width: 48, alignment: .trailing)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(entry.tag)：\(entry.courseName)，\(entry.inProgress ? "正在上课" : "即将上课")")
    }

    private func content(showsTimeRange: Bool) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 5) {
                ScheduleLiveActivityLogo(size: 16)
                Text(state.courseName)
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack(spacing: 4) {
                Text(state.phaseTitle)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(ScheduleLiveActivityPalette.accent)
                    .lineLimit(1)
                Spacer(minLength: 2)
                if state.phase != .idle {
                    // A fixed width keeps the phase title still as the digits change.
                    ScheduleLiveActivityTimer(state: state)
                        .font(.system(size: 12, weight: .semibold, design: .rounded).monospacedDigit())
                        .foregroundStyle(ScheduleLiveActivityPalette.primaryText)
                        .frame(width: 46, alignment: .trailing)
                }
            }
            Text([state.location.isEmpty ? state.teacher : state.location, state.periodLabel ?? ""]
                .filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
                .lineLimit(1)
            if showsTimeRange, state.phase != .idle {
                Text(ScheduleLiveActivityFormatting.timeRange(start: state.startDate, end: state.endDate))
                    .font(.system(size: 10, weight: .medium, design: .rounded).monospacedDigit())
                    .foregroundStyle(ScheduleLiveActivityPalette.secondaryText)
                    .lineLimit(1)
            }
            ScheduleLiveActivityProgress(state: state)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .fixedSize(horizontal: false, vertical: true)
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityLogo: View {
    let size: CGFloat

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: size * 18 / 84, style: .continuous)
        ZStack {
            Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255)
                .clipShape(shape)
            Image("CPUActivityLogo")
                .resizable()
                .renderingMode(.original)
                .aspectRatio(contentMode: .fit)
        }
        .frame(width: size, height: size)
        .clipShape(shape)
        .accessibilityHidden(true)
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityProgress: View {
    let state: ScheduleLiveActivityAttributes.ContentState

    var body: some View {
        if state.phase == .inProgress, state.endDate > state.startDate {
            ProgressView(timerInterval: state.startDate...state.endDate, countsDown: false) {
                EmptyView()
            } currentValueLabel: {
                // The default timer progress label draws another clock below
                // the track even when its frame is only a few points tall.
                EmptyView()
            }
            .progressViewStyle(.linear)
            .tint(ScheduleLiveActivityPalette.accent)
            .frame(height: 4)
            // The system's timer progress leaves the rest of its track clear
            // on the lock screen's materials; this keeps the whole length
            // readable.
            .background(ScheduleLiveActivityPalette.divider, in: Capsule())
            .accessibilityLabel("本节课程进度")
        }
    }
}

/// The countdown on the right of the compact island, or 已下课 once the class
/// is over. Where the island is limited in width (iOS 27: the iPhone Duo's
/// closed display stands it upright in the status column, about 27 points
/// across) "214:37" cannot fit on one line at any readable size, so a single
/// field is shown there: "5分", then "40秒".
@available(iOS 16.1, *)
private struct ScheduleLiveActivityCompactTimer: View {
    let state: ScheduleLiveActivityAttributes.ContentState

    var body: some View {
        if #available(iOS 27.0, *) {
            ScheduleLiveActivityNarrowAwareTimer(state: state)
        } else {
            wide
        }
    }

    @ViewBuilder
    fileprivate var wide: some View {
        if state.hasEnded {
            Text(state.endedTitle)
                .font(.system(size: 14, weight: .semibold, design: .rounded))
                .foregroundStyle(ScheduleLiveActivityPalette.accent)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .fixedSize()
        } else {
            ScheduleLiveActivityTimer(state: state, allowsHours: false)
                .font(.system(size: 15, weight: .semibold, design: .rounded).monospacedDigit())
                .foregroundStyle(ScheduleLiveActivityPalette.accent)
        }
    }
}

/// The height both halves of the expanded island's top row take, and how far
/// each stays from its edge: the left lines up with the course below, the
/// right keeps the countdown's label off the island's corner.
private enum ScheduleLiveActivityIslandHeader {
    static let height: CGFloat = 38
    static let leadingInset: CGFloat = 6
    static let trailingInset: CGFloat = 9
}

/// What the left of the compact island and the minimal island show: the
/// partner's name on a class of theirs alone, the room to walk to before a
/// class, a ring running down while a class or a break is on, and the logo
/// when there is nothing to count.
@available(iOS 16.1, *)
private enum ScheduleLiveActivityCompactContent {
    case name(String)
    case room(String)
    case ring(ClosedRange<Date>)
    case logo

    init(_ state: ScheduleLiveActivityAttributes.ContentState) {
        // A ring or a room alone would pass for the user's own class at a
        // glance, so the partner's class carries their name all the way.
        if state.phase != .idle, let person = state.personLabel {
            self = .name(person)
            return
        }
        let room = state.location.trimmingCharacters(in: .whitespacesAndNewlines)
        if state.phase == .upcoming, !state.isAgenda, !room.isEmpty {
            self = .room(room)
            return
        }
        // In class the ring covers the whole class; before one, from when this
        // countdown began: the reminder, or the end of the period before. Both
        // are stored instants, so a later render does not start the ring full
        // again. The render time stands in only when neither is known.
        let end = state.phase == .inProgress ? state.endDate : state.startDate
        let start = state.phase == .inProgress ? state.startDate : state.countdownOrigin ?? state.updatedAt
        self = state.phase != .idle && start < end ? .ring(start...end) : .logo
    }

    /// Text that takes the whole slot, leaving no corner for the heart.
    var fillsSlot: Bool {
        switch self {
        case .name, .room: true
        case .ring, .logo: false
        }
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityCompactLeading: View {
    let state: ScheduleLiveActivityAttributes.ContentState

    var body: some View {
        if #available(iOS 27.0, *) {
            ScheduleLiveActivityNarrowAwareLeading(state: state)
        } else {
            regular
        }
    }

    fileprivate var regular: some View {
        HStack(spacing: 3) {
            switch ScheduleLiveActivityCompactContent(state) {
            case .name(let name):
                Text(name)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(ScheduleLiveActivityPalette.accent)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .frame(maxWidth: 62, alignment: .leading)
                    .accessibilityLabel("\(name)的课")
            case .room(let room):
                // The text takes the width the system offers: a fixed size can
                // overrun the compact region the first time it is shown.
                Text(room)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(ScheduleLiveActivityPalette.accent)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .truncationMode(.middle)
                    .frame(maxWidth: 62, alignment: .leading)
                    .accessibilityLabel("教室，\(room)")
                heart
            case .ring(let interval):
                ScheduleLiveActivityRing(interval: interval, inClass: state.phase == .inProgress)
                    .overlay(alignment: .bottomTrailing) { heart.offset(x: 4, y: 3) }
            case .logo:
                ScheduleLiveActivityLogo(size: 21)
                    .overlay(alignment: .bottomTrailing) { heart.offset(x: 4, y: 3) }
                    .accessibilityLabel(state.companion == nil ? "药大拾间课表" : "药大拾间课表，\(state.islandTitle)")
            }
        }
    }

    /// The partner has a class around this one.
    @ViewBuilder
    fileprivate var heart: some View {
        if let companion = state.companion {
            Image(systemName: "heart.fill")
                .font(.system(size: 8))
                .foregroundStyle(ScheduleLiveActivityPalette.partner(companion.hue))
                .accessibilityHidden(true)
        }
    }
}

/// Limited in width, the left of the island is as narrow as the minimal
/// island and shows what that one shows, 28 points across.
@available(iOS 27.0, *)
private struct ScheduleLiveActivityNarrowAwareLeading: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    @Environment(\.isDynamicIslandLimitedInWidth) private var limited

    var body: some View {
        let leading = ScheduleLiveActivityCompactLeading(state: state)
        if !limited {
            leading.regular
        } else if state.hasEnded {
            // Nothing is left to count on the right, so the word goes here.
            Text(state.endedTitle)
                .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                .foregroundStyle(ScheduleLiveActivityPalette.accent)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .frame(maxWidth: 28)
        } else if ScheduleLiveActivityCompactContent(state).fillsSlot {
            // The room or the name takes the whole slot; no corner is left for the heart.
            ScheduleLiveActivityMinimal(state: state, diameter: 28)
        } else {
            ScheduleLiveActivityMinimal(state: state, diameter: 28)
                .overlay(alignment: .bottomTrailing) { leading.heart.offset(x: 4, y: 3) }
        }
    }
}

/// The minimal island, 28 points across where the island is limited in width.
@available(iOS 16.1, *)
private struct ScheduleLiveActivityMinimalAdaptive: View {
    let state: ScheduleLiveActivityAttributes.ContentState

    var body: some View {
        if #available(iOS 27.0, *) {
            ScheduleLiveActivityNarrowAwareMinimal(state: state)
        } else {
            ScheduleLiveActivityMinimal(state: state)
        }
    }
}

@available(iOS 27.0, *)
private struct ScheduleLiveActivityNarrowAwareMinimal: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    @Environment(\.isDynamicIslandLimitedInWidth) private var limited

    var body: some View {
        ScheduleLiveActivityMinimal(state: state, diameter: limited ? 28 : 34)
    }
}

@available(iOS 16.1, *)
private struct ScheduleLiveActivityMinimal: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    var diameter: CGFloat = 34

    var body: some View {
        switch ScheduleLiveActivityCompactContent(state) {
        case .name(let name):
            Text(name)
                .font(.system(size: diameter <= 28 ? 10 : 12, weight: .semibold))
                .foregroundStyle(ScheduleLiveActivityPalette.accent)
                .lineLimit(1)
                .truncationMode(.tail)
                .frame(width: diameter - 4, height: diameter)
                .accessibilityLabel("\(name)的课")
        case .room(let room):
            Text(room)
                .font(.system(size: diameter <= 28 ? 9 : 10, weight: .semibold))
                .foregroundStyle(ScheduleLiveActivityPalette.accent)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
                .multilineTextAlignment(.center)
                .frame(width: diameter - 4, height: diameter)
                .accessibilityLabel("教室，\(room)")
        case .ring(let interval):
            ScheduleLiveActivityRing(interval: interval, inClass: state.phase == .inProgress)
        case .logo:
            ScheduleLiveActivityLogo(size: min(21, diameter - 7))
                .accessibilityLabel("药大拾间课表")
        }
    }
}

/// A ring that runs down with the countdown beside it, drawn like the timer
/// of the system's Clock: a dim track and a bright arc from twelve o'clock
/// round to what is left. Only a system timer moves by itself in a Live
/// Activity, with no update from the app, so the arc takes its shape from
/// one. The Clock's turning hand is left out: public API has nothing that
/// rotates a view by the time, and the private type that does is not used.
@available(iOS 16.1, *)
private struct ScheduleLiveActivityRing: View {
    let interval: ClosedRange<Date>
    let inClass: Bool

    private static let ring = ClockTimerRing(diameter: 21)
    private var ring: ClockTimerRing { Self.ring }
    private var accent: Color { ScheduleLiveActivityPalette.accent }

    var body: some View {
        ZStack {
            Circle().strokeBorder(accent.opacity(ClockTimerRing.trackOpacity), lineWidth: ring.lineWidth)
            accent.mask { arcMask.mask { lastSecond(finished: false) } }
            hand.accessibilityHidden(true)
        }
        .accessibilityRepresentation { timer.tint(accent) }
        .frame(width: ring.diameter, height: ring.diameter)
        .accessibilityLabel(inClass ? "本节课程进度" : "课前倒计时进度")
    }

    private var timer: some View {
        ProgressView(timerInterval: interval, countsDown: true) {
            EmptyView()
        } currentValueLabel: {
            EmptyView()
        }
        .progressViewStyle(.circular)
        .frame(width: ring.diameter, height: ring.diameter)
    }

    private var arcMask: some View {
        // The system's ring is thinner than the Clock's: one is laid at the
        // outer edge and one at the inner, adding up to the Clock's width.
        // Its dim track is translucent and a lighten blend would land on each
        // layer inside it, so it is flattened over black before blending.
        let opaqueTimer = timer.background(.black).compositingGroup()
        return ZStack {
            opaqueTimer.scaleEffect(ring.outerArcScale)
            opaqueTimer.scaleEffect(ring.innerArcScale).blendMode(.lighten)
        }
        .tint(.white)
        .background(.black)
        .compositingGroup()
        // The dim track is a grey of about 0.35, pressed to black here; 0.7
        // and above goes to full white, which closes the seam at the arc's
        // round end.
        .brightness(-0.075)
        .contrast(4)
        .luminanceToAlpha()
        .mask { Circle().strokeBorder(lineWidth: ring.lineWidth) }
    }

    /// A short hand standing at twelve, shown only in the countdown's last
    /// second: while the countdown runs only the arc is drawn.
    private var hand: some View {
        ring.handAtTwelve.fill(accent)
            .frame(width: ring.diameter, height: ring.diameter)
            .mask { lastSecond(finished: true) }
    }

    /// At zero the system's ring leaves a round dot at twelve. For the last
    /// second the arc goes, and the drawn hand stands in.
    private func lastSecond(finished: Bool) -> some View {
        let deadline = interval.upperBound
        return progressMask(max(interval.lowerBound, deadline.addingTimeInterval(-1))...deadline, filling: finished)
    }

    /// A linear system progress bar stretched over the whole ring: over
    /// `window` it goes from black to white when `filling`, else from white
    /// to black.
    private func progressMask(_ window: ClosedRange<Date>, filling: Bool) -> some View {
        ProgressView(timerInterval: window, countsDown: !filling) {
            EmptyView()
        } currentValueLabel: {
            EmptyView()
        }
        .progressViewStyle(.linear)
        .tint(.white)
        .scaleEffect(x: 1, y: ring.diameter)
        .frame(width: ring.diameter, height: ring.diameter)
        .background(.black)
        .compositingGroup()
        .contrast(3)
        .luminanceToAlpha()
    }
}

/// The geometry of the island's ring, measured from screenshots of the
/// system's Clock timer: the line is a ninth of the diameter, and the hand,
/// as wide as the line, runs from 0.065 D off the centre out to 0.33 D.
private struct ClockTimerRing {
    /// The island blends in linear light: 0.13 comes out at about four tenths
    /// of the bright arc, like the Clock's dim track.
    static let trackOpacity = 0.13
    /// The line of the system's circular timer, as a share of its diameter.
    private static let systemLineRatio: CGFloat = 1 / 10.5

    let diameter: CGFloat

    var lineWidth: CGFloat { diameter / 9 }
    private var systemLineWidth: CGFloat { diameter * Self.systemLineRatio }
    /// The outer system ring reaches just past the line's outer edge and the
    /// inner one just inside its inner edge; the line's mask cuts both edges.
    var outerArcScale: CGFloat { (diameter / 2 + 0.1) / (diameter / 2) }
    var innerArcScale: CGFloat { (diameter / 2 - lineWidth - 0.1) / ((diameter - systemLineWidth) / 2 - systemLineWidth / 2) }

    var handAtTwelve: Path {
        let inner = diameter * 0.065, outer = diameter * 0.33
        return Path(roundedRect: CGRect(x: (diameter - lineWidth) / 2, y: diameter / 2 - outer,
                                        width: lineWidth, height: outer - inner),
                    cornerRadius: lineWidth / 2)
    }
}

/// Picks the single-field countdown where the island is limited in width.
/// An ended class has nothing on this side there: the left says so.
@available(iOS 27.0, *)
private struct ScheduleLiveActivityNarrowAwareTimer: View {
    let state: ScheduleLiveActivityAttributes.ContentState
    @Environment(\.isDynamicIslandLimitedInWidth) private var limited

    var body: some View {
        if !limited {
            ScheduleLiveActivityCompactTimer(state: state).wide
        } else if state.phase != .idle {
            ScheduleLiveActivityShortCountdown(deadline: state.phase == .inProgress ? state.endDate : state.startDate)
                .foregroundStyle(ScheduleLiveActivityPalette.accent)
        }
    }
}

/// One field of a live countdown: "15分" down to "1分", then "59秒". The
/// system keeps it running with no update from the app.
@available(iOS 18.0, *)
private struct ScheduleLiveActivityShortCountdown: View {
    let deadline: Date
    // The Japanese duration format has the short units 分 and 秒 that Chinese uses too.
    private static let unitLocale = Locale(identifier: "ja")

    var body: some View {
        // Counting down looks at the deadline only; the start a day back
        // keeps the timer running whenever the system renders it.
        Text(.currentDate, format: SystemFormatStyle.Timer(
            countingDownIn: deadline.addingTimeInterval(-86_400)..<deadline,
            showsHours: false,
            maxFieldCount: 1
        ))
        .environment(\.locale, Self.unitLocale)
        // The right of the island is 28 points across here; a reading such
        // as "15分" that does not fit is scaled down by the system.
        .font(.system(size: 13, weight: .semibold, design: .rounded).monospacedDigit())
        .lineLimit(1)
        .minimumScaleFactor(0.55)
        .multilineTextAlignment(.center)
        .frame(width: 28)
    }
}

/// A countdown as wide as the longest value it will show. A timer Text takes
/// all the width it is offered, so it is laid over a hidden text of that
/// length (`countdownTemplate`) instead of being given a fixed width, which
/// cut "100:00" and longer short. With an hour or more to go it has an hours
/// field ("2:15:00"), except where `allowsHours` is off: the compact island
/// and the watch card's rows of two stay in minutes ("135:00").
@available(iOS 16.1, *)
private struct ScheduleLiveActivityTimer: View {
    /// Nil while there is nothing to count down to.
    let interval: ClosedRange<Date>?
    var alignment: Alignment = .trailing
    var allowsHours = true

    init(interval: ClosedRange<Date>?, alignment: Alignment = .trailing, allowsHours: Bool = true) {
        self.interval = interval
        self.alignment = alignment
        self.allowsHours = allowsHours
    }

    init(state: ScheduleLiveActivityAttributes.ContentState, alignment: Alignment = .trailing, allowsHours: Bool = true) {
        let end = state.phase == .inProgress ? state.endDate : state.startDate
        // Use the content's stable origin, not Date.now. A stale render must
        // never create a reversed ClosedRange after the deadline has passed.
        self.init(interval: state.phase == .idle ? nil : min(state.updatedAt, end)...end, alignment: alignment, allowsHours: allowsHours)
    }

    var body: some View {
        if let interval {
            let showsHours = allowsHours && ScheduleLiveActivityAttributes.countdownShowsHours(interval)
            Text(ScheduleLiveActivityAttributes.countdownTemplate(interval, showsHours: showsHours))
                .hidden()
                .overlay(alignment: alignment) {
                    Text(timerInterval: interval, countsDown: true, showsHours: showsHours)
                        .multilineTextAlignment(alignment == .center ? .center : .trailing)
                }
                .lineLimit(1)
                .fixedSize()
        } else {
            Text("—")
        }
    }
}

/// What the timetable's style brings to the Live Activity, after NapTable's
/// `liveActivityStyle`: 经典, 简约, 格子 and 表格 keep the activity's own look;
/// 素笺 and 站牌 bring their dark page as the solid surface (not over the
/// glass), their accent as the island's keyline, and 素笺 its serif. The
/// white text and the course colours stay, so the rows read as before.
private struct ScheduleLiveActivityStyle {
    var fontDesign: Font.Design = .default
    var canvas: Color?
    var keyline: Color?

    static var current: Self {
        guard #available(iOS 17.0, *) else { return Self() }
        let style = WidgetStyle.load(from: UserDefaults(suiteName: AppWidgetConfiguration.appGroup))
        switch style {
        case .paper, .board:
            return Self(fontDesign: style.fontDesign, canvas: style.canvasColor(dark: true),
                        keyline: style.styleAccent(dark: true, fallback: ScheduleLiveActivityPalette.brand))
        case .minimal, .table:
            return Self()
        }
    }
}

private enum ScheduleLiveActivityPalette {
    static let brand = Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255)
    static let accent = Color(red: 70 / 255, green: 216 / 255, blue: 187 / 255)
    /// The partner's row of the couple timetable when no colour came along.
    static let partner = Color(red: 255 / 255, green: 133 / 255, blue: 173 / 255)

    static func partner(_ hue: Int?) -> Color { person(hue, fallback: partner) }

    /// The colour a person picked for the couple timetable, light enough
    /// for the dark surface: hsl(hue 88% 72%).
    static func person(_ hue: Int?, fallback: Color) -> Color {
        guard let hue else { return fallback }
        let h = Double(((hue % 360) + 360) % 360), s = 0.88, l = 0.72
        let chroma = (1 - abs(2 * l - 1)) * s
        let x = chroma * (1 - abs((h / 60).truncatingRemainder(dividingBy: 2) - 1))
        let m = l - chroma / 2
        let (r, g, b): (Double, Double, Double)
        switch Int(h / 60) {
        case 0: (r, g, b) = (chroma, x, 0)
        case 1: (r, g, b) = (x, chroma, 0)
        case 2: (r, g, b) = (0, chroma, x)
        case 3: (r, g, b) = (0, x, chroma)
        case 4: (r, g, b) = (x, 0, chroma)
        default: (r, g, b) = (chroma, 0, x)
        }
        return Color(red: r + m, green: g + m, blue: b + m)
    }
    static let surface = Color(red: 18 / 255, green: 23 / 255, blue: 24 / 255)
    /// The Apple Watch Smart Stack card's.
    static let compactSurface = Color.black.opacity(0.8)
    static let primaryText = Color.white
    /// Light enough to read on glass over a bright wallpaper as well.
    static let secondaryText = Color(white: 0.83)
    static let tertiaryText = Color(red: 128 / 255, green: 143 / 255, blue: 144 / 255)
    /// Over a bright wallpaper the darker grey is lost in the glass, so the
    /// faintest text there is as light as the secondary.
    static func tertiaryText(onGlass: Bool) -> Color { onGlass ? secondaryText : tertiaryText }
    static let divider = Color.white.opacity(0.16)
}

private struct ScheduleLiveActivityGlassKey: EnvironmentKey {
    static let defaultValue = false
}

private extension EnvironmentValues {
    /// Whether the content sits on the lock screen's dark glass. False on the
    /// island, the watch card and the solid lock screen surface.
    var scheduleLiveActivityOnGlass: Bool {
        get { self[ScheduleLiveActivityGlassKey.self] }
        set { self[ScheduleLiveActivityGlassKey.self] = newValue }
    }
}

private enum ScheduleLiveActivityFormatting {
    private static let clock: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.timeZone = TimeZone(identifier: "Asia/Shanghai")
        formatter.dateFormat = "HH:mm"
        return formatter
    }()

    private static let day: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.timeZone = TimeZone(identifier: "Asia/Shanghai")
        formatter.dateFormat = "M月d日"
        return formatter
    }()

    static func timeRange(start: Date, end: Date?) -> String {
        guard let end else { return clock.string(from: start) }
        return "\(clock.string(from: start))–\(clock.string(from: end))"
    }

    static func dayContext(for date: Date, relativeTo reference: Date) -> String? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: reference), to: calendar.startOfDay(for: date)).day
        if days == 0 { return nil }
        if days == 1 { return "明天" }
        return day.string(from: date)
    }
}

private extension ScheduleLiveActivityAttributes.ContentState {
    /// A 日程 is not a class: it starts and ends, it is not attended.
    var phaseTitle: String {
        if isAgenda { return phase == .idle ? "已结束或暂不可用" : phase == .inProgress ? "正在进行" : "即将开始" }
        return phase == .idle ? "已结束或暂不可用" : phase == .inProgress ? "正在上课" : phase == .intermission ? "课间休息" : "即将上课"
    }

    /// What the countdown counts to. There is no countdown once the class
    /// is over.
    var countdownTitle: String {
        if isAgenda { return phase == .inProgress ? "距结束" : "距开始" }
        return phase == .inProgress ? "距下课" : "距上课"
    }

    /// The class or 日程 is over, as opposed to its details not being
    /// readable for now: only an ended state has no time left between its
    /// two dates.
    var hasEnded: Bool { phase == .idle && endDate <= startDate }

    /// What the compact island says in place of a countdown once it is over.
    var endedTitle: String { isAgenda ? "已结束" : "已下课" }

    /// The one line of the closing card: what the state was resolved to
    /// (课程已结束, 日程已结束, 课程信息暂不可用).
    var finishedTitle: String {
        let title = courseName.trimmingCharacters(in: .whitespacesAndNewlines)
        return title.isEmpty ? (isAgenda ? "日程已结束" : "课程已结束") : title
    }

    /// The partner's course on a row of its own. A class taken together is
    /// shown once, with a tag, so it has no second row.
    var pairedCompanion: Companion? {
        guard phase != .idle, let companion, !companion.together else { return nil }
        return companion
    }

    /// 情侣课表：两边都在上课就说「同时在上课」，一起上的课说「一起上课」，
    /// 否则还是自己这节课的状态。
    var islandTitle: String {
        guard phase != .idle, let companion else { return phaseTitle }
        if companion.together { return phase == .inProgress ? "一起上课" : "一起\(phaseTitle)" }
        if phase == .inProgress && companion.phase == .inProgress { return "同时在上课" }
        return phaseTitle
    }

    var hasNextCourse: Bool {
        !(nextCourseName?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true)
            && nextCourseStart != nil
    }

    var nextCourseContext: String? {
        guard let start = nextCourseStart else { return nil }
        let value = [
            ScheduleLiveActivityFormatting.dayContext(for: start, relativeTo: startDate),
            nextCourseLocation,
        ].compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
        return value.isEmpty ? nil : value
    }
}

// MARK: - Schedule widgets
//
// The views are in ScheduleWidgetViews.swift, which the app's widget gallery
// compiles too.

private struct UpcomingScheduleWidget: Widget {
    let kind = AppWidgetConfiguration.upcomingKind

    var body: some WidgetConfiguration {
        // 沿用原来的 kind：换成可编辑的配置后，已经放在桌面上的小组件照样在，取默认值。
        AppIntentConfiguration(
            kind: kind,
            intent: UpcomingScheduleWidgetIntent.self,
            provider: ScheduleIntentTimelineProvider<UpcomingScheduleWidgetIntent>()
        ) { entry in
            ScheduleWidgetView(kind: .upcoming, entry: entry)
        }
        .configurationDisplayName("临近课程")
        .description("小号、中号和锁屏显示当前与下一节课，大号显示今天的完整安排。")
        .supportedFamilies([
            .systemSmall,
            .systemMedium,
            .systemLarge,
            .accessoryInline,
            .accessoryCircular,
            .accessoryRectangular,
        ])
    }
}

private struct TodayScheduleWidget: Widget {
    let kind = AppWidgetConfiguration.todayKind

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: TodayScheduleWidgetIntent.self,
            provider: ScheduleIntentTimelineProvider<TodayScheduleWidgetIntent>()
        ) { entry in
            ScheduleWidgetView(kind: .today, entry: entry)
        }
        .configurationDisplayName("今日课表")
        .description("查看今天的课程安排和还剩几节。")
        .supportedFamilies([
            .systemSmall,
            .systemMedium,
            .systemLarge,
            .accessoryInline,
            .accessoryCircular,
            .accessoryRectangular,
        ])
    }
}

private struct TwoDayScheduleWidget: Widget {
    let kind = AppWidgetConfiguration.twoDayKind

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: TwoDayScheduleWidgetIntent.self,
            provider: ScheduleIntentTimelineProvider<TwoDayScheduleWidgetIntent>()
        ) { entry in
            ScheduleWidgetView(kind: .twoDay, entry: entry)
        }
        .configurationDisplayName("两日课表")
        .description("并排显示今天和下一个有课日的课程。")
        .supportedFamilies([
            .systemMedium,
            .systemLarge,
            // iPad。
            .systemExtraLarge,
            .accessoryInline,
            .accessoryCircular,
            .accessoryRectangular,
        ])
    }
}

private struct WeekScheduleWidget: Widget {
    let kind = AppWidgetConfiguration.weekKind

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: WeekScheduleWidgetIntent.self,
            provider: ScheduleIntentTimelineProvider<WeekScheduleWidgetIntent>()
        ) { entry in
            ScheduleWidgetView(kind: .week, entry: entry)
        }
        .configurationDisplayName("本周课表")
        .description("一天一列看完这一周的课；周末上完后换成下一周。")
        // 超大号只有 iPad 有。
        .supportedFamilies([.systemLarge, .systemExtraLarge])
    }
}

private struct OverviewScheduleWidget: Widget {
    let kind = AppWidgetConfiguration.overviewKind

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: OverviewScheduleWidgetIntent.self,
            provider: ScheduleIntentTimelineProvider<OverviewScheduleWidgetIntent>()
        ) { entry in
            ScheduleWidgetView(kind: .overview, entry: entry)
        }
        .configurationDisplayName("今日概览")
        .description("下一节课、今天还剩几节和要办的日程，放在一个小组件里。")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

#Preview(as: .systemSmall) {
    UpcomingScheduleWidget()
} timeline: {
    ScheduleEntry.placeholder
}

#Preview(as: .systemMedium) {
    TodayScheduleWidget()
} timeline: {
    ScheduleEntry.placeholder
}

#Preview(as: .systemLarge) {
    TwoDayScheduleWidget()
} timeline: {
    ScheduleEntry.placeholder
}

#Preview(as: .accessoryRectangular) {
    UpcomingScheduleWidget()
} timeline: {
    ScheduleEntry.placeholder
}

private extension ScheduleLiveActivityAttributes {
    static var preview: Self {
        Self(semester: "2026 秋", dateKey: "2026-09-15", week: 3)
    }
}

private extension ScheduleLiveActivityAttributes.ContentState {
    static var upcomingPreview: Self {
        let start = Date.now.addingTimeInterval(8 * 60)
        return Self(
            phase: .upcoming,
            courseName: "药理学实验",
            teacher: "李老师",
            location: "药学楼 302",
            startDate: start,
            endDate: start.addingTimeInterval(90 * 60),
            updatedAt: .now
        )
    }

    static var inProgressPreview: Self {
        let start = Date.now.addingTimeInterval(-25 * 60)
        return Self(
            phase: .inProgress,
            courseName: "药理学实验",
            teacher: "李老师",
            location: "药学楼 302",
            startDate: start,
            endDate: start.addingTimeInterval(90 * 60),
            updatedAt: .now
        )
    }
}

#Preview("实时活动", as: .content, using: ScheduleLiveActivityAttributes.preview) {
    ScheduleLiveActivityWidget()
} contentStates: {
    ScheduleLiveActivityAttributes.ContentState.upcomingPreview
    ScheduleLiveActivityAttributes.ContentState.inProgressPreview
}

/// The lock screen activity's background: the dark surface, or on iOS 26 and
/// later, when 锁屏玻璃背景 is on in the app, dark-tinted glass that keeps the
/// white text readable over any wallpaper.
private struct ScheduleLiveActivitySurface: ViewModifier {
    /// On from iOS 26 unless switched off in the app (锁屏玻璃背景). The card
    /// reads it as well, for the colours that differ on glass.
    static var usesGlass: Bool {
        guard #available(iOS 26.0, *) else { return false }
        return UserDefaults(suiteName: AppWidgetConfiguration.appGroup)?.object(forKey: "cpu.liveActivity.glass") as? Bool ?? true
    }

    @ViewBuilder
    func body(content: Content) -> some View {
        // The glass is drawn as dark glass over a black tint whatever the
        // system appearance, so the white text reads on any wallpaper.
        if #available(iOS 26.0, *), Self.usesGlass {
            content
                .background {
                    ContainerRelativeShape().fill(.clear)
                        .glassEffect(.regular, in: ContainerRelativeShape())
                        .environment(\.colorScheme, .dark)
                }
                .activityBackgroundTint(.black.opacity(0.6))
                .activitySystemActionForegroundColor(.white)
        } else {
            content.activityBackgroundTint(ScheduleLiveActivityStyle.current.canvas ?? ScheduleLiveActivityPalette.surface)
        }
    }
}

/// 控制中心「课表」: opens the timetable.
@available(iOS 18.0, *)
private struct ScheduleOpenControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "cn.cputime.control.schedule") {
            ControlWidgetButton(action: OpenURLIntent(URL(string: "cputime-next://schedule")!)) {
                Label("课表", systemImage: "calendar")
            }
        }
        .displayName("课表")
        .description("打开药大拾间的课表。")
    }
}

/// 控制中心「记一笔」: a new 日程 at the class on now, or the next one today.
@available(iOS 18.0, *)
private struct ScheduleAgendaControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "cn.cputime.control.agenda") {
            ControlWidgetButton(action: OpenURLIntent(URL(string: "cputime-next://schedule?action=agenda")!)) {
                Label("记一笔", systemImage: "square.and.pencil")
            }
        }
        .displayName("给这节课记一笔")
        .description("新建日程，时间定在现在这节或下一节课。")
    }
}
