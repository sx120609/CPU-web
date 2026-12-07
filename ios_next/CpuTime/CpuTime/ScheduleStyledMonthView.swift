import SwiftUI

/// The month page of the NapTable styles: a calendar whose cells list the
/// day's courses, one name a line. Tapping a day of the term opens its day
/// view. Month data stays in `NativeScheduleMonthView`; this view only draws it.
@available(iOS 17.0, *)
struct ScheduleStyledMonthPage: View {
    let days: [NativeScheduleMonthView.Day]
    let todayDate: String?
    /// The teaching week today is in, set off in the week column.
    var currentWeek: Int? = nil
    /// The calendar's type scale (`ScheduleMonthLayout.textScale`).
    var scale: CGFloat = 1
    /// Off where the calendar is the top of a panel it shares with 当天安排.
    var showsSurface = true
    let accessibilityLabel: (NativeScheduleMonthView.Day) -> String
    let onDay: (NativeScheduleMonthView.Day) -> Void
    /// VoiceOver's 查看当天安排 on a day.
    var onDetails: (NativeScheduleMonthView.Day) -> Void = { _ in }

    @Environment(\.scheduleCouple) private var couple
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.scheduleHasBackground) private var hasBackground
    @Environment(\.scheduleThemeBrand) private var brand
    @Environment(\.schedulePalette) private var palette
    @Environment(\.scheduleMonthAvailableHeight) private var availableHeight

    private typealias Day = NativeScheduleMonthView.Day
    private static let weekdayLabels = ["一", "二", "三", "四", "五", "六", "日"]

    private var dark: Bool { colorScheme == .dark }
    private var ink: Color { style.inkColor(dark: dark) }
    private var accent: Color { style.styleAccent(dark: dark, fallback: ThemePalette.of(brand).text(dark: dark)) }
    private var ownsCanvas: Bool { style == .paper || style == .board }
    /// The selected day's disc and the number on it. Paper and board mark
    /// with their own accent and page colour, the others with the theme's.
    private var fill: Color { ownsCanvas ? accent : ThemePalette.of(brand).fill(dark: dark) }
    private var onFill: Color {
        ownsCanvas ? (style.canvasColor(dark: dark) ?? .white) : ThemePalette.of(brand).onFill(dark: dark)
    }
    /// The weekday row and the week column: one quiet colour for all of it.
    private var meta: AnyShapeStyle {
        ownsCanvas ? AnyShapeStyle(ink.opacity(0.78)) : AnyShapeStyle(.scheduleMeta)
    }
    private var rule: Color { ink.opacity(contrast == .increased ? 0.6 : 0.24) }
    /// The board's heavy rule, as between morning, afternoon and evening in its week view.
    private var boardRule: Color { ink.opacity(0.65) }
    /// A statutory holiday's name. The badge red is too dim on the dark canvas, so dark uses a lighter pink.
    private var holidayColor: Color {
        dark ? Color(.sRGB, red: 1, green: 0.55, blue: 0.65, opacity: 1) : ScheduleAdjustmentBadge.offColor
    }

    private var rows: [[Day]] {
        stride(from: 0, to: days.count, by: 7).map { Array(days[$0..<min($0 + 7, days.count)]) }
    }

    /// The date, then three course names; taller while the partner's count
    /// sits under the user's courses. On an iPad the rows share the height
    /// the calendar is given.
    private var rowHeight: CGFloat {
        let base = ScheduleMonthLayout.dateHeight(scale: scale) + (couple == nil ? 53 : 69)
        guard let availableHeight else { return base }
        // What is not a row: minimal's padding, weekday line and the gap under it.
        let chrome = style == .minimal ? 36 + headerHeight : 64
        return SchedulePadLayout.monthRowHeight(base: base, available: availableHeight,
                                                chrome: chrome, spacing: style == .minimal ? rowSpacing : 6,
                                                weeks: rows.count)
    }

    var body: some View {
        grid
            .foregroundStyle(ink)
            .background {
                // Dense text sits on a flat base; no per-cell material.
                if !showsSurface {
                    Color.clear
                } else if style == .paper || style == .board {
                    (style.canvasColor(dark: dark) ?? .clear).opacity(hasBackground ? 0.96 : 1)
                } else {
                    ScheduleSurface(cornerRadius: style == .grid ? 12 : 20, isPanel: true, showsBorder: style != .table)
                }
            }
            .overlay {
                if style == .paper {
                    Rectangle().strokeBorder(ink.opacity(0.6), lineWidth: 1.2)
                        .overlay { Rectangle().inset(by: 3).stroke(rule, lineWidth: 0.6) }
                        .allowsHitTesting(false)
                } else if style == .table {
                    Rectangle().strokeBorder(rule, lineWidth: 0.6).allowsHitTesting(false)
                }
            }
            .frame(maxWidth: .infinity, alignment: .top)
    }

    // MARK: Calendar

    private var grid: some View {
        let rows = rows
        let rowWeeks = rows.map { row in row.lazy.compactMap(\.week).first }
        // A month of the term names each row's teaching week in a narrow
        // leading column; a vacation month does not give the space away.
        let showsWeeks = rowWeeks.contains { $0 != nil }
        let gutter = ScheduleMonthLayout.weekColumnWidth(scale)
        // Minimal takes NapTable's month: 12 points under the weekday line.
        return VStack(spacing: style == .minimal ? 12 : (style == .grid ? 6 : 0)) {
            if style == .paper, let date = days.first(where: \.inMonth)?.date {
                Text(Self.paperMonthTitle(date))
                    .font(.system(.subheadline, design: style.fontDesign).weight(.semibold))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(height: 30)
                    .padding(.horizontal, 12)
            }
            HStack(spacing: columnSpacing) {
                if showsWeeks {
                    Text("周")
                        .font(.system(size: 9 * scale, weight: .medium, design: style.fontDesign))
                        .foregroundStyle(meta)
                        .frame(width: gutter)
                        .accessibilityHidden(true)
                }
                // One colour for the seven weekdays; the date numbers set the weekend apart.
                ScheduleFoldRow(count: Self.weekdayLabels.count, spacing: columnSpacing) { index in
                    Text(Self.weekdayLabels[index])
                        .font(.system(size: (style == .paper ? 12 : 11) * scale,
                                      weight: style == .board ? .bold : .medium,
                                      design: style.fontDesign))
                        .foregroundStyle(meta)
                        .frame(maxWidth: .infinity)
                }
            }
            .frame(height: headerHeight)
            .background(style == .table ? Color.primary.opacity(dark ? 0.06 : 0.045) : Color.clear)
            .overlay(alignment: .bottom) {
                if style == .table { Rectangle().fill(rule).frame(height: 0.6) }
            }
            if style == .paper {
                Rectangle().fill(ink.opacity(0.24)).frame(height: 0.8).padding(.horizontal, 12)
            } else if style == .board {
                // The board is divided by a heavy rule under the weekdays.
                Rectangle().fill(boardRule).frame(height: 2)
            }
            VStack(spacing: rowSpacing) {
                ForEach(Array(rows.enumerated()), id: \.element.first?.date) { position, row in
                    HStack(spacing: columnSpacing) {
                        if showsWeeks { weekCell(rowWeeks[position], width: gutter) }
                        // On a partly folded iPhone Duo the fold is left empty.
                        ScheduleFoldRow(count: row.count, spacing: columnSpacing) { index in cell(row[index]) }
                    }
                    .overlay(alignment: .bottom) {
                        if style == .board && position != rows.count - 1 {
                            Rectangle().fill(ink.opacity(dark ? 0.24 : 0.16)).frame(height: 0.6)
                        }
                    }
                }
            }
        }
        .padding(.horizontal, style == .table || style == .board ? 0 : 10)
        // The table's heading fill and rules have to meet its frame.
        .padding(.top, style == .paper ? 12 : (style == .table ? 0 : (style == .minimal ? 14 : 8)))
        .padding(.bottom, style == .paper ? 12 : (style == .table || style == .board ? 0 : (style == .minimal ? 10 : 8)))
    }

    private var squared: Bool { style == .table || style == .paper || style == .board }

    /// Minimal's numbers are NapTable's: 4 points between columns, 2 between rows.
    private var columnSpacing: CGFloat { style == .grid ? 5 : (style == .minimal ? 4 : 0) }
    private var rowSpacing: CGFloat { style == .grid ? 5 : (style == .minimal ? 2 : 0) }
    /// The weekday line; minimal's grows with the calendar's type.
    private var headerHeight: CGFloat {
        if style == .minimal { return 16 * scale }
        return style == .table || style == .board ? 28 : 22
    }

    /// The row's teaching week, level with its dates; this week is bold, in
    /// the accent colour.
    private func weekCell(_ week: Int?, width: CGFloat) -> some View {
        let isCurrent = week != nil && week == currentWeek
        return Text(week.map(String.init) ?? "")
            .font(.system(size: 10 * scale, weight: isCurrent ? .bold : .medium,
                          design: style == .board ? .monospaced : style.fontDesign))
            .monospacedDigit()
            .foregroundStyle(isCurrent ? AnyShapeStyle(accent) : meta)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(height: ScheduleMonthLayout.discSize(scale))
            .padding(.top, ScheduleMonthLayout.topInset)
            .frame(width: width, height: rowHeight, alignment: .top)
            .modifier(TableRules(active: style == .table, trailing: true, rule: rule))
            .accessibilityHidden(true)
    }

    @ViewBuilder
    private func cell(_ day: Day) -> some View {
        if day.inMonth {
            dayButton(day)
        } else {
            // A day of the month before or after: not drawn, not tappable,
            // not read. The table still closes its cell.
            (style == .table && day.weekday >= 6 ? ink.opacity(0.04) : Color.clear)
                .frame(maxWidth: .infinity)
                .frame(height: rowHeight)
                .modifier(TableRules(active: style == .table, trailing: day.weekday < 7, rule: rule))
                .accessibilityHidden(true)
        }
    }

    private func dayButton(_ day: Day) -> some View {
        let isToday = day.date == todayDate
        let radius: CGFloat = style == .grid ? 8 : 10
        return Button { onDay(day) } label: {
            VStack(spacing: 0) {
                // The selected day's disc is filled; today's is a ring while
                // another day is selected.
                ScheduleMonthDateLabel(
                    day: day, isToday: isToday, scale: scale, squared: squared,
                    fill: fill, onFill: onFill, accent: accent,
                    numberColor: numberColor(day), subtitleColor: subtitleColor(day),
                    numberDesign: style == .board ? .monospaced : style.fontDesign,
                    subtitleDesign: style.fontDesign, edgeSlack: 2
                ) {
                    adjustmentBadge(day.adjustment)
                }
                ScheduleMonthCourseLines(
                    lines: lines(day), partner: partner(day), radius: squared ? 0 : 3,
                    meta: ink.opacity(0.62), design: style.textDesign,
                    large: availableHeight != nil,
                    dateHeight: ScheduleMonthLayout.dateHeight(scale: scale), rowHeight: rowHeight
                )
                .padding(.top, 2)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 2)
            .padding(.top, ScheduleMonthLayout.topInset)
            .frame(maxWidth: .infinity)
            .frame(height: rowHeight, alignment: .top)
            .background {
                switch style {
                case .grid:
                    ZStack {
                        RoundedRectangle(cornerRadius: radius).fill(Color.scheduleCellSurface(hasBackground: hasBackground, dark: dark))
                        if day.adjustment?.kind == "off" { RoundedRectangle(cornerRadius: radius).fill(holidayColor.opacity(0.14)) }
                    }
                case .table:
                    ZStack {
                        if day.weekday >= 6 { ink.opacity(0.04) }
                        if isToday { accent.opacity(dark ? 0.18 : 0.10) }
                    }
                default: Color.clear
                }
            }
            .overlay {
                if style == .grid {
                    RoundedRectangle(cornerRadius: radius, style: .continuous)
                        .strokeBorder(isToday ? fill : rule, lineWidth: isToday ? style.layout.borderWidth : 0.7)
                }
            }
            .modifier(TableRules(active: style == .table, trailing: day.weekday < 7, rule: rule))
            .contentShape(Rectangle())
        }
        .buttonStyle(ScheduleMonthDayButtonStyle())
        .modifier(ScheduleMonthDayAccessibility(day: day, label: accessibilityLabel(day)) { onDetails(day) })
    }

    /// The table rules only the trailing and bottom edges, so a shared edge is drawn once.
    private struct TableRules: ViewModifier {
        let active: Bool
        let trailing: Bool
        let rule: Color

        func body(content: Content) -> some View {
            content
                .overlay(alignment: .trailing) {
                    if active && trailing { Rectangle().fill(rule).frame(width: 0.6) }
                }
                .overlay(alignment: .bottom) {
                    if active { Rectangle().fill(rule).frame(height: 0.6) }
                }
        }
    }

    /// The day's courses, one name each. While the partner's courses are
    /// shown every one of the user's takes the user's colour.
    private func lines(_ day: Day) -> [ScheduleMonthCourseLines.Line] {
        let mine = couple.map { CoupleRules.personTone(color: $0.myColor, dark: dark) }
        return NativeScheduleMonthView.courseNames(day.courses).map { name in
            if let mine { return .init(name: name, text: mine.text.color, fill: mine.fill.color) }
            let color = ScheduleStyleCourseColor(name: name, palette: palette)
            return .init(name: name, text: color.accent(dark: dark), fill: color.fill(dark: dark, hasBackground: hasBackground))
        }
    }

    private func partner(_ day: Day) -> ScheduleMonthCourseLines.Partner? {
        guard let couple, day.partnerCourses > 0 else { return nil }
        return .init(count: day.partnerCourses, tint: CoupleRules.personTone(color: couple.partnerColor, dark: dark))
    }

    /// Weekend dates are quieter; a day off is told by its badge and by the
    /// holiday's name, not by the number.
    private func numberColor(_ day: Day) -> Color {
        guard day.weekday >= 6 else { return ink }
        return ownsCanvas ? ink.opacity(0.62) : .secondary
    }

    /// Only a festival or solar term is coloured, in the holiday colour when
    /// it is a statutory holiday.
    private func subtitleColor(_ day: Day) -> Color {
        guard day.isFestival else { return ink.opacity(contrast == .increased ? 0.9 : 0.72) }
        if day.isStatutoryHoliday { return style == .paper ? accent : holidayColor }
        return accent
    }

    @ViewBuilder
    private func adjustmentBadge(_ adjustment: NativeScheduleAdjustment?) -> some View {
        if let adjustment {
            if ownsCanvas {
                Text(adjustment.kind == "off" ? "休" : "班")
                    .font(.system(size: 9, weight: .bold, design: style.fontDesign))
                    .foregroundStyle(adjustment.kind == "off" ? onFill : ink)
                    .frame(width: 12, height: 12)
                    .background(adjustment.kind == "off" ? accent : Color.clear)
                    .overlay { Rectangle().stroke(ink, lineWidth: adjustment.kind == "off" ? 0 : 1) }
                    .accessibilityHidden(true)
            } else {
                ScheduleAdjustmentBadge(kind: adjustment.kind)
            }
        }
    }

    private static func chineseNumber(_ value: Int) -> String {
        let digits = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"]
        guard (0...31).contains(value) else { return String(value) }
        if value < 10 { return digits[value] }
        let tens = value < 20 ? "十" : digits[value / 10] + "十"
        return tens + (value % 10 == 0 ? "" : digits[value % 10])
    }

    /// "二〇二六年 · 十月"
    private static func paperMonthTitle(_ date: String) -> String {
        let parts = date.split(separator: "-")
        let digits = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"]
        guard parts.count == 3, let month = Int(parts[1]) else { return date }
        let year = parts[0].compactMap { $0.wholeNumberValue }.map { digits[$0] }.joined()
        return year + "年 · " + chineseNumber(month) + "月"
    }
}

/// The date at the top of a month cell: the number in its disc, the 休/班 badge
/// on the disc's corner and the lunar day or festival under it. As in NapTable
/// the disc is filled on the selected day and a thin ring on today while
/// another day is selected, so the strongest mark follows the selection.
@available(iOS 17.0, *)
struct ScheduleMonthDateLabel<Badge: View>: View {
    let day: NativeScheduleMonthView.Day
    let isToday: Bool
    let scale: CGFloat
    /// Table, paper and board mark with a square.
    var squared = false
    let fill: Color
    let onFill: Color
    /// Today's ring and number.
    let accent: Color
    let numberColor: Color
    let subtitleColor: Color
    var numberDesign: Font.Design = .rounded
    var subtitleDesign: Font.Design = .default
    /// The cell's own padding either side of the label, which the badge may use.
    var edgeSlack: CGFloat = 0
    @ViewBuilder let badge: () -> Badge

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// The width the cell gives the label; 0 until it is measured.
    @State private var width: CGFloat = 0

    /// The 休/班 badge stays inside its own cell (`ScheduleMonthLayout.badgeReach`).
    private var badgeReach: CGFloat {
        ScheduleMonthLayout.badgeReach(cellWidth: width, scale: scale, slack: edgeSlack)
    }

    var body: some View {
        let selected = day.selected
        let disc = ScheduleMonthLayout.discSize(scale)
        let reach = badgeReach
        VStack(spacing: ScheduleMonthLayout.dateSpacing) {
            Text("\(day.number)")
                .font(.system(size: ScheduleMonthLayout.numberSize(scale),
                              weight: selected || isToday ? .bold : .medium, design: numberDesign))
                .monospacedDigit()
                .foregroundStyle(selected ? onFill : (isToday ? accent : numberColor))
                .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: selected)
                .frame(width: disc, height: disc)
                .background {
                    Group {
                        if squared { marks(Rectangle(), selected: selected) } else { marks(Circle(), selected: selected) }
                    }
                    .modifier(ScheduleMonthBadgeCutout(active: day.adjustment != nil, squared: squared, reach: reach))
                }
                .overlay(alignment: .topTrailing) {
                    if day.adjustment != nil { badge().offset(x: reach, y: -5) }
                }
                .overlay(alignment: .topLeading) {
                    // 日程 not yet done: a dot at the corner the badge leaves free.
                    if day.agenda > 0 {
                        Circle()
                            .fill(Color.orange)
                            .frame(width: 5, height: 5)
                            .offset(x: squared ? -6 : 0)
                            .accessibilityHidden(true)
                    }
                }
            Text(day.subtitle.isEmpty ? " " : day.subtitle)
                .font(.system(size: ScheduleMonthLayout.subtitleSize(scale),
                              weight: day.isFestival ? .medium : .regular, design: subtitleDesign))
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .foregroundStyle(subtitleColor)
        }
        .frame(maxWidth: .infinity)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    }

    /// Both marks are always there and only fade and scale, so a selection
    /// moving inside the month can be animated: the fade over 0.22 s, the
    /// scale from 0.7 on NapTable's spring (stiffness 260, damping 16). A
    /// month that is turned brings new cells, which simply appear.
    private func marks<Mark: InsettableShape>(_ shape: Mark, selected: Bool) -> some View {
        ZStack {
            mark(shape.fill(fill), visible: selected)
            mark(shape.strokeBorder(accent, lineWidth: 1), visible: isToday && !selected)
        }
    }

    private func mark(_ shape: some View, visible: Bool) -> some View {
        shape
            .opacity(visible ? 1 : 0)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.22), value: visible)
            .scaleEffect(visible ? 1 : 0.7)
            .animation(reduceMotion ? nil : .spring(response: 0.39, dampingFraction: 0.5), value: visible)
    }
}

/// Cuts the corner of a date's disc away under its 休/班 badge, 2 points clear
/// all round: the badge never touches the fill, and a background photo shows
/// through the gap.
@available(iOS 17.0, *)
private struct ScheduleMonthBadgeCutout: ViewModifier {
    let active: Bool
    let squared: Bool
    /// How far the badge stands out past the disc's trailing edge.
    var reach: CGFloat = 5

    /// The mask reaches this far past the disc, whose spring overshoots a little.
    private static let margin: CGFloat = 20

    func body(content: Content) -> some View {
        if active {
            content.mask {
                ZStack(alignment: .topTrailing) {
                    Rectangle()
                    Group {
                        if squared { Rectangle() } else { Circle() }
                    }
                    .frame(width: ScheduleAdjustmentBadge.size + 4, height: ScheduleAdjustmentBadge.size + 4)
                    .offset(x: reach + 2 - Self.margin, y: Self.margin - 7)
                    .blendMode(.destinationOut)
                }
                .compositingGroup()
                .padding(-Self.margin)
            }
        } else {
            content
        }
    }
}

/// A day of the month dims while it is pressed, as in NapTable.
@available(iOS 17.0, *)
struct ScheduleMonthDayButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// The courses inside a day cell of the month view: one name a line, at most
/// three lines, and the partner's count on a line of its own.
@available(iOS 17.0, *)
struct ScheduleMonthCourseLines: View {
    struct Line: Hashable {
        let name: String
        let text: Color
        let fill: Color
    }

    struct Partner {
        let count: Int
        let tint: CoupleTint
    }

    let lines: [Line]
    var partner: Partner? = nil
    var radius: CGFloat = 3
    var meta: Color = .secondary
    var design: Font.Design = .default
    /// The iPad's wider cells: larger names, and as many as the row holds.
    var large = false
    /// What the date above takes from the cell (`ScheduleMonthLayout.dateHeight`).
    var dateHeight: CGFloat = 38
    /// The cell's height; nil keeps the phone's three lines.
    var rowHeight: CGFloat? = nil

    private var lineHeight: CGFloat { large ? 17 : 14 }

    private var limit: Int {
        guard let rowHeight else { return 3 }
        return SchedulePadLayout.monthLineLimit(rowHeight: rowHeight, reserved: dateHeight + (partner == nil ? 4 : 20),
                                                lineHeight: lineHeight + 1)
    }

    var body: some View {
        // More than fit (three on a phone): all but the last line, and how many are left.
        let limit = limit
        let shown = lines.count > limit ? Array(lines.prefix(limit - 1)) : lines
        VStack(spacing: 1) {
            ForEach(shown, id: \.name) { line in
                Text(line.name)
                    .font(.system(size: large ? 12 : 10, weight: .semibold, design: design))
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .foregroundStyle(line.text)
                    .padding(.horizontal, large ? 4 : 2)
                    .frame(maxWidth: .infinity, minHeight: lineHeight, maxHeight: lineHeight, alignment: .leading)
                    .background(line.fill, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            }
            if lines.count > limit {
                Text("+\(lines.count - (limit - 1))")
                    .font(.system(size: 9, weight: .semibold, design: design))
                    .foregroundStyle(meta)
                    .frame(maxWidth: .infinity, minHeight: 12, maxHeight: 12, alignment: .leading)
                    .padding(.leading, 2)
            }
            if let partner {
                HStack(spacing: 2) {
                    Text("TA").font(.system(size: 8, weight: .heavy)).tracking(0.3)
                    Text("\(partner.count) 门").font(.system(size: 9, weight: .semibold))
                }
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .foregroundStyle(partner.tint.text.color)
                .frame(maxWidth: .infinity, minHeight: 14, maxHeight: 14)
                .background(partner.tint.fill.color, in: Capsule())
                .padding(.top, 1)
            }
        }
        .accessibilityHidden(true)
    }
}
