import SwiftUI

/// The day view's seven-day selector in the styles that came from NapTable:
/// NapTable's day picker, the day of the month above the weekday, each style
/// marking the picked day in its own way. The classic style keeps its own strip.
@available(iOS 17.0, *)
struct ScheduleDayStrip: View {
    struct Day: Identifiable {
        /// Weekday, 1–7.
        let day: Int
        /// Day of the month, 「9」.
        let number: String?
        /// 「10.09」, read out by VoiceOver.
        let date: String?
        let isToday: Bool
        /// "off" or "swap" when the date is adjusted.
        let adjustmentKind: String?
        /// What the adjustment means, for VoiceOver.
        let adjustmentDetail: String?
        let courseCount: Int
        var id: Int { day }
    }

    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let days: [Day]
    /// The teaching week the seven days belong to; the dates roll when it changes.
    var week: Int? = nil
    let selectedDay: Int
    let onSelect: (Int) -> Void

    private var rule: Color { .scheduleCellBorder(dark: scheme == .dark) }

    /// NapTable's day picker is 54pt tall in every style.
    static func cellHeight(_ style: ScheduleStyle) -> CGFloat { 54 }

    var body: some View {
        // NapTable's picker keeps 4pt between days; the table's cells touch so its rules run through.
        HStack(spacing: style == .table ? 0 : 4) {
            ForEach(days) { day in
                let isSelected = selectedDay == day.day
                Button { onSelect(day.day) } label: {
                    cell(day, isSelected: isSelected)
                        .frame(maxWidth: .infinity, minHeight: Self.cellHeight(style), maxHeight: Self.cellHeight(style))
                        .overlay(alignment: .trailing) {
                            // The table rules between its days, like the columns of its week view.
                            if style == .table && day.id != days.last?.id {
                                Rectangle().fill(rule).frame(width: 0.5)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(
                    [day.isToday ? "今天" : nil, ScheduleStyleTime.weekday(day.day), day.date, day.adjustmentDetail]
                        .compactMap { $0 }.joined(separator: "，")
                )
                .accessibilityValue(day.courseCount > 0 ? "\(day.courseCount) 门课" : "没有课")
                .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : [.isButton])
            }
        }
        // The picked tile springs into place, as NapTable's day picker does (the
        // spring of the month view's selected disc), and the dates roll over to
        // a new week. A swipe between days writes the selection back with
        // animations off so the pages do not move twice; the strip turns them
        // on again for itself, unless Reduce Motion is on.
        .animation(reduceMotion ? nil : .spring(response: 0.39, dampingFraction: 0.5), value: selectedDay)
        .animation(reduceMotion ? nil : .smooth, value: week)
        .transaction { $0.disablesAnimations = reduceMotion }
        .background {
            if style == .table { ScheduleSurface(cornerRadius: 0, isPanel: true, showsBorder: false) }
        }
        .overlay {
            // Stroked on top: the selected day fills its cell edge to edge.
            if style == .table { Rectangle().strokeBorder(rule, lineWidth: 0.5).allowsHitTesting(false) }
        }
    }

    @ViewBuilder
    private func cell(_ day: Day, isSelected: Bool) -> some View {
        if style == .minimal {
            minimalCell(day, isSelected: isSelected)
        } else {
            styledCell(day, isSelected: isSelected)
        }
    }

    /// The highlight pops in from 0.7 times its size and fades, as the month
    /// view's selected disc does; the old one shrinks away.
    private func popping<Highlight: View>(_ highlight: Highlight) -> some View {
        highlight.transition(.opacity.combined(with: .scale(scale: 0.7)))
    }

    /// NapTable's day picker in the other styles: the day of the month above
    /// the weekday in the style's own face. The grid outlines every day and
    /// fills the picked one with a theme wash; the table fills the picked cell
    /// with the theme colour over its weekend grey and holiday hatching; paper
    /// rules each day and underlines the picked one in vermilion; the board
    /// sets each day on a faint ink tile and inverts the picked one. Today
    /// takes the theme colour while it is not the one picked.
    private func styledCell(_ day: Day, isSelected: Bool) -> some View {
        let dark = scheme == .dark
        let ink = style.inkColor(dark: dark)
        let accent = style.styleAccent(dark: dark, fallback: ink)
        let holiday = day.adjustmentKind == "off"
        let foreground: AnyShapeStyle = {
            if day.isToday && !isSelected { return AnyShapeStyle(.themeText) }
            guard isSelected else { return AnyShapeStyle(ink) }
            switch style {
            case .table: return AnyShapeStyle(.themeOnFill)
            case .paper: return AnyShapeStyle(accent)
            case .board: return AnyShapeStyle(style.canvasColor(dark: dark) ?? .white)
            default: return AnyShapeStyle(.themeText)
            }
        }()
        return VStack(spacing: style == .board ? 5 : 3) {
            Text(day.number ?? "–")
                .font(.system(size: style == .paper ? 20 : 17, weight: .semibold, design: style.fontDesign))
                .monospacedDigit()
                .contentTransition(.numericText(value: Double(day.number ?? "") ?? 0))
                .overlay(alignment: .topTrailing) {
                    if let kind = day.adjustmentKind {
                        ScheduleStyledAdjustmentMark(kind: kind, onInk: isSelected && style == .board)
                            .frame(width: 0, alignment: .leading)
                            .offset(x: 2, y: -1)
                    }
                }
            Text(ScheduleStyleTime.weekday(day.day))
                .font(.system(size: 11, weight: isSelected ? .semibold : .regular, design: style.fontDesign))
                .opacity(isSelected || day.isToday ? 1 : 0.7)
                .contentTransition(.opacity)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .foregroundStyle(foreground)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background {
            let shape = RoundedRectangle(cornerRadius: style.rowCornerRadius(16), style: .continuous)
            switch style {
            case .grid:
                let stroke = StrokeStyle(lineWidth: holiday ? 1 : 0.5, dash: holiday ? [3, 3] : [])
                ZStack {
                    shape.strokeBorder(Color.primary.opacity(0.12), style: stroke)
                    if isSelected {
                        popping(shape.fill(.themeTint(dark ? 0.18 : 0.08))
                            .overlay { shape.strokeBorder(Color.primary.opacity(0.5), style: stroke) })
                    }
                }
            case .table:
                ZStack {
                    if holiday {
                        ScheduleHolidayHatch()
                    } else if day.day >= 6 && day.adjustmentKind != "swap" {
                        Color.primary.opacity(0.035)
                    }
                    if isSelected { popping(Rectangle().fill(.themeFill)) }
                }
            case .board:
                ZStack {
                    shape.fill(ink.opacity(0.04))
                    if isSelected { popping(shape.fill(ink)) }
                }
            default:
                EmptyView()
            }
        }
        .overlay(alignment: .bottom) {
            if style == .paper {
                Rectangle().fill(ink.opacity(0.18)).frame(height: 0.5).padding(.horizontal, 5)
                if isSelected {
                    popping(Rectangle().fill(accent).frame(height: 2)).padding(.horizontal, 5)
                }
            }
        }
    }

    /// The day of the month above and the weekday below, as in the minimal
    /// week header; the selected day sits on a pale rounded tile.
    private func minimalCell(_ day: Day, isSelected: Bool) -> some View {
        let highlighted = isSelected || day.isToday
        return VStack(spacing: 3) {
            Text(day.number ?? "–")
                .font(.system(size: 17, weight: .semibold, design: .rounded))
                .monospacedDigit()
                // Rolls up into a later date and down into an earlier one.
                .contentTransition(.numericText(value: Double(day.number ?? "") ?? 0))
                .foregroundStyle(highlighted ? AnyShapeStyle(.themeText) : AnyShapeStyle(.primary))
                .overlay(alignment: .topTrailing) {
                    if let kind = day.adjustmentKind {
                        ScheduleAdjustmentBadge(kind: kind)
                            .frame(width: 0, alignment: .leading)
                            .offset(x: 2, y: -1)
                    }
                }
            // Always the weekday: today is told apart by its colour, as in the week header.
            Text(ScheduleStyleTime.weekday(day.day))
                .font(.system(size: 11, weight: isSelected ? .semibold : .regular, design: .rounded))
                .foregroundStyle(highlighted ? AnyShapeStyle(.themeText) : AnyShapeStyle(.primary))
                .opacity(highlighted ? 1 : 0.7)
                .contentTransition(.opacity)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background {
            if isSelected {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(.themeTint(scheme == .dark ? 0.2 : 0.1))
                    .transition(.opacity.combined(with: .scale(scale: 0.7)))
            }
        }
    }
}
