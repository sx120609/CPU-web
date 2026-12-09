import SwiftUI

/// 月视图：课表界面的第三种视图，和「日」「周」共用同一个顶栏切换。
///
/// 周视图和日视图都是按节次画网格的课表；月视图不再画网格，而是一张日历：每天一
/// 格，格子里是公历日、农历/节日，下面直接列出当天的课，一门一行，放不下的收成
/// 「+N」。点一天就选中它，月历下面的「当天安排」列出那天的课和日程。教学周信息
/// 保留在每行左侧的「周」栏里，这样月历和学期周次仍能对上。
///
/// As in NapTable: only the month's own days are drawn (the cells that complete
/// the first and last week stay empty), the selected day's number sits in a
/// filled disc and today's in a ring, and a month with no teaching week has
/// no 「周」 column.

/// A turn of the month asked for from outside the calendar (an arrow, 今):
/// the pager slides to `month` from the side `direction` names, then reports
/// it settled.
struct ScheduleMonthTurn: Equatable {
    let id: Int
    /// `yyyy-MM`.
    let month: String
    /// 1 comes in from the trailing side, -1 from the leading one.
    let direction: Int
}

/// 左右翻月，和 NapTable 一样是真的翻页：相邻的月份就排在两边，跟着手指一起走，
/// 松手后过半（或顺势一甩）就翻过去，不够就弹回来。竖向拖动留给页面自己滚动。
/// 翻页途中只报告「看到的是哪个月」给标题，停稳以后才提交月份。
///
/// The pages are built once in `init`, outside the body the drag redraws, so
/// following the finger lays the three months out again without rebuilding them.
@available(iOS 17.0, *)
struct ScheduleMonthPager<Page: View>: View {
    /// The month on screen, `yyyy-MM`.
    let month: String
    let turn: ScheduleMonthTurn?
    /// How far past its own edges a page stays visible while it slides: the
    /// page margin on a phone, nothing where something stands beside the calendar.
    let outset: CGFloat
    /// The month most of which is on screen, while a page is on its way.
    let onVisibleMonth: (String) -> Void
    /// The page has landed on this month.
    let onSettle: (String) -> Void
    /// Told while a sideways drag is under way, so the day it started on is
    /// not taken for a tap when the finger lifts.
    let swipe: ScheduleMonthSwipeState
    private let months: [String]
    private let pages: ForEach<[String], String, ModifiedContent<Page, ScheduleMonthPagerSlot>>

    /// The room between two pages: a page margin on either side.
    private static var gap: CGFloat { 32 }

    private struct Destination: Equatable {
        let month: String
        let direction: Int
    }

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var drag: CGFloat = 0
    /// 这一次拖动是不是横向的；一旦判定为竖向，整次拖动都不再理会。
    @State private var horizontal: Bool?
    /// Where in the gesture the page began to follow the finger: where the
    /// drag was recognised, or where a page still landing made way for the next.
    @State private var origin: CGFloat = 0
    @State private var width: CGFloat = 0
    /// The month a slide is heading for, until it lands.
    @State private var destination: Destination?
    @State private var slideToken = 0
    @State private var announced: String?
    @State private var waitingTurn: Int?
    @GestureState private var dragging = false

    init(month: String, turn: ScheduleMonthTurn?, outset: CGFloat, swipe: ScheduleMonthSwipeState,
         onVisibleMonth: @escaping (String) -> Void, onSettle: @escaping (String) -> Void,
         @ViewBuilder page: @escaping (String) -> Page) {
        self.month = month
        self.turn = turn
        self.outset = outset
        self.swipe = swipe
        self.onVisibleMonth = onVisibleMonth
        self.onSettle = onSettle
        // A turn over several months puts its month on the side it comes from,
        // so the slide does not pass through the ones between.
        let jump = turn.flatMap { $0.month == month ? nil : $0 }
        let previous = jump?.direction == -1 ? jump?.month : nil
        let next = jump?.direction == 1 ? jump?.month : nil
        var months = [previous ?? Self.shift(month, by: -1), month, next ?? Self.shift(month, by: 1)]
        // A month that cannot be read has no neighbours: it stands alone and does not turn.
        if Set(months).count != 3 { months = [month] }
        self.months = months
        pages = ForEach(months, id: \.self) { value in
            page(value).modifier(ScheduleMonthPagerSlot(current: value == month))
        }
    }

    private static func shift(_ month: String, by offset: Int) -> String {
        ScheduleMiniMonthGrid.month(month, offset: offset) ?? month
    }

    private var stride: CGFloat { width + Self.gap }

    var body: some View {
        ScheduleMonthPagerLayout(drag: drag, gap: Self.gap) { pages }
            .clipShape(ScheduleMonthPagerClip(outset: outset))
            .contentShape(Rectangle())
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .simultaneousGesture(
                DragGesture(minimumDistance: 14)
                    .updating($dragging) { _, state, _ in state = true }
                    .onChanged { value in
                        if horizontal == nil {
                            horizontal = abs(value.translation.width) > abs(value.translation.height) * 1.2
                            // The page starts from where it lies, not a
                            // gesture's first 14 points further on.
                            origin = value.translation.width
                        }
                        guard horizontal == true, width > 0, months.count == 3 else { return }
                        swipe.active = true
                        if let destination {
                            // A page still on its way lands first; the finger
                            // takes the next one from where it is now.
                            land(destination)
                            origin = value.translation.width
                            return
                        }
                        drag = value.translation.width - origin
                        announce(abs(drag) > stride / 2 ? months[drag < 0 ? 2 : 0] : month)
                    }
                    .onEnded { value in
                        defer {
                            horizontal = nil
                            origin = 0
                        }
                        guard horizontal == true, width > 0, months.count == 3, destination == nil else { return }
                        // 往左是下一个月，往右是上一个月，和周、日视图翻页的方向一致。
                        let distance = value.translation.width - origin
                        let thrown = value.predictedEndTranslation.width - origin
                        let turns = abs(distance) > stride / 2 || (abs(thrown) > stride / 2 && thrown * distance > 0)
                        guard turns, distance != 0 else {
                            settleBack()
                            return
                        }
                        let direction = distance < 0 ? 1 : -1
                        slide(to: Destination(month: months[direction > 0 ? 2 : 0], direction: direction))
                    }
            )
            // A drag the system took away never ends: the page goes back by
            // itself. One turn of the run loop later, when a drag that did end
            // has been handled and the touch has reached the day under it.
            .onChange(of: dragging) { _, active in
                guard !active else { return }
                DispatchQueue.main.async {
                    if destination == nil, drag != 0 { settleBack() }
                    horizontal = nil
                    origin = 0
                    swipe.active = false
                }
            }
            .onChange(of: turn) { _, turn in
                if let turn { perform(turn) }
            }
            // A pager rebuilt while a turn was pending (an iPad turned mid-slide) never
            // sees it change: it takes the turn here, or the title would name a month
            // that is not shown.
            .onAppear {
                if let turn { perform(turn) }
            }
    }

    private func announce(_ value: String) {
        guard announced != value else { return }
        announced = value
        onVisibleMonth(value)
    }

    private func settleBack() {
        announce(month)
        withAnimation(.snappy(duration: 0.25)) { drag = 0 }
    }

    private func perform(_ turn: ScheduleMonthTurn) {
        // One slide at a time: the page on its way lands, then this one starts.
        let from = destination?.month ?? month
        if let destination { land(destination) }
        let target = Destination(month: turn.month, direction: turn.direction)
        guard !reduceMotion, width > 0 else {
            land(target)
            return
        }
        // 0.3 s to the next month and 0.35 s for a jump, as the day pages turn.
        let adjacent = Self.shift(from, by: turn.direction) == turn.month
        waitingTurn = turn.id
        Task { @MainActor in
            // The destination has to be in the pager before it starts to move.
            try? await Task.sleep(for: .milliseconds(30))
            guard waitingTurn == turn.id, destination == nil else { return }
            waitingTurn = nil
            slide(to: target, duration: adjacent ? 0.3 : 0.35)
        }
    }

    private func slide(to target: Destination, duration: Double = 0.3) {
        slideToken &+= 1
        let token = slideToken
        destination = target
        announce(target.month)
        withAnimation(.easeOut(duration: duration)) {
            drag = -CGFloat(target.direction) * stride
        } completion: {
            guard token == slideToken else { return }
            land(target)
        }
    }

    /// The month is committed and the pages are put back in one step, without
    /// an animation: the page that slid in is the one that stays.
    private func land(_ target: Destination) {
        slideToken &+= 1
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            onSettle(target.month)
            drag = 0
            destination = nil
            announced = nil
            waitingTurn = nil
        }
    }
}

/// Whether the month is being dragged sideways. A reference, so the pager
/// can tell the day cells without redrawing them.
final class ScheduleMonthSwipeState {
    var active = false
}

/// A page of the pager: only the one on screen is touched or read.
@available(iOS 17.0, *)
struct ScheduleMonthPagerSlot: ViewModifier {
    let current: Bool

    func body(content: Content) -> some View {
        content
            .allowsHitTesting(current)
            .accessibilityHidden(!current)
    }
}

/// Lays the previous, the shown and the next month side by side and moves
/// them with the drag. The pager is as tall as the month on screen and grows
/// or shrinks towards its neighbour's height as that one slides in, so a
/// six-week month does not jump the rows under the calendar.
@available(iOS 17.0, *)
private struct ScheduleMonthPagerLayout: Layout {
    var drag: CGFloat
    let gap: CGFloat

    var animatableData: CGFloat {
        get { drag }
        set { drag = newValue }
    }

    /// The months' heights at one width. Each frame of a slide lays the pager
    /// out again; measuring three month grids every time made paging stutter.
    /// The frame around the pager asks with more than one proposal per pass,
    /// so the measurements are kept by proposed width (nil for none).
    struct Cache {
        var subviews: [LayoutSubview] = []
        var measured: [CGFloat?: (width: CGFloat, heights: [CGFloat])] = [:]
    }

    func makeCache(subviews: Subviews) -> Cache { Cache() }

    func updateCache(_ cache: inout Cache, subviews: Subviews) {
        // At rest every pass measures afresh, so a month that changed is never
        // drawn at an old height; while a page moves the heights it started with stay.
        if drag == 0 { cache = Cache() }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        if cache.subviews != Array(subviews) { cache = Cache(subviews: Array(subviews)) }
        let width: CGFloat
        let heights: [CGFloat]
        if let kept = cache.measured[proposal.width] {
            (width, heights) = kept
        } else {
            width = proposal.width ?? subviews.map { $0.sizeThatFits(.unspecified).width }.max() ?? 0
            heights = subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)).height }
            cache.measured[proposal.width] = (width, heights)
        }
        guard heights.count == 3 else { return CGSize(width: width, height: heights.max() ?? 0) }
        let stride = width + gap
        let progress = stride > 0 ? min(1, abs(drag) / stride) : 0
        let neighbour = drag < 0 ? heights[2] : heights[0]
        return CGSize(width: width, height: heights[1] + (neighbour - heights[1]) * progress)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
        let page = ProposedViewSize(width: bounds.width, height: nil)
        let stride = bounds.width + gap
        // With three pages the middle one is on screen; a lone page stays put.
        let leading = subviews.count == 3 ? 1 : 0
        for (index, subview) in subviews.enumerated() {
            subview.place(at: CGPoint(x: bounds.minX + CGFloat(index - leading) * stride + drag, y: bounds.minY),
                          anchor: .topLeading, proposal: page)
        }
    }
}

/// The pager's bounds, wider by `outset` on both sides.
private struct ScheduleMonthPagerClip: Shape {
    let outset: CGFloat

    func path(in rect: CGRect) -> Path {
        Path(rect.insetBy(dx: -outset, dy: 0))
    }
}

/// What VoiceOver is told about a day of the month, as in NapTable: its
/// label, that it is the selected one, what a tap does, and on a day with a
/// class or an open 日程 the action 查看当天安排.
@available(iOS 17.0, *)
struct ScheduleMonthDayAccessibility: ViewModifier {
    let day: NativeScheduleMonthView.Day
    let label: String
    let onDetails: () -> Void

    func body(content: Content) -> some View {
        content
            .accessibilityLabel(label)
            .accessibilityHint("选择日期，查看下方的课程与日程")
            .accessibilityAddTraits(day.selected ? [.isButton, .isSelected] : .isButton)
            .accessibilityActions {
                if !NativeScheduleMonthView.courseNames(day.courses).isEmpty || day.agenda > 0 {
                    Button("查看当天安排", action: onDetails)
                }
            }
    }
}

/// The height the month's rows may share, set where the calendar should fill a
/// large window (an iPad); nil keeps the phone's fixed rows.
private struct ScheduleMonthAvailableHeightKey: EnvironmentKey {
    static let defaultValue: CGFloat? = nil
}

extension EnvironmentValues {
    var scheduleMonthAvailableHeight: CGFloat? {
        get { self[ScheduleMonthAvailableHeightKey.self] }
        set { self[ScheduleMonthAvailableHeightKey.self] = newValue }
    }
}

@available(iOS 17.0, *)
struct NativeScheduleMonthView: View {
    /// 所显示月份里的任意一天（`yyyy-MM-dd`）。
    let monthAnchor: String
    let todayDate: String?
    /// 日期 -> (教学周, 星期几)。来自课表日历，学期外的日期查不到。
    let dateIndex: [String: NativeScheduleMonthView.DaySlot]
    /// (星期几, 教学周) -> 当天课程。调休已经在里面解析过了。
    let blocks: (Int, Int) -> [NativeScheduleCourseBlock]
    /// 日期 -> 这一天的调休安排。
    let adjustments: [String: NativeScheduleAdjustment]
    let palette: String
    /// 情侣课表：日期 -> TA 这一天有几门不同的课。
    var partnerCourses: (String) -> Int = { _ in 0 }
    let canOpenDay: (String) -> Bool
    let onOpenDay: (String) -> Void
    /// 换月：1 是下一个月，-1 是上一个月。旁白的「上个月」「下个月」动作走这里。
    var onMoveMonth: (Int) -> Void = { _ in }
    /// 旁白的「查看当天安排」：选中这一天，并打开它完整的一天。
    var onOpenDetails: (String) -> Void = { _ in }
    /// 用户选中的日期，日期数字放在实心圆里。它不在某个月里时，那个月选今天，
    /// 今天也不在就选 1 号（`ScheduleMonthLayout.selection`）。
    var selectedDate: String? = nil
    /// 「今」要回到的日期：它所在的月份在翻到之前就先选好它。
    var returnDate: String? = nil
    /// An arrow or 今 asked for this turn; the pager slides to it.
    var turn: ScheduleMonthTurn? = nil
    /// The month most of which is on screen while a page is on its way (`yyyy-MM`).
    var onVisibleMonth: (String) -> Void = { _ in }
    /// The page has landed on this month (`yyyy-MM`).
    var onSettle: (String) -> Void = { _ in }
    /// 简约 on a phone: the calendar is the top of the panel it shares with
    /// 当天安排, which draws the surface and clips the sliding page.
    var sharesPanel = false
    /// How far past the calendar's edges a sliding page stays visible.
    var pageOutset: CGFloat = 0
    /// 日期 -> 这一天还没完成的日程条数，日期下面一个小点。
    var agendaCount: (String) -> Int = { _ in 0 }

    struct DaySlot: Equatable {
        let week: Int
        let day: Int
    }

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleStyle) private var style
    @Environment(\.scheduleCouple) private var couple
    @Environment(\.scheduleMonthAvailableHeight) private var availableHeight
    /// The dates follow the text size and grow with the calendar's width
    /// (`ScheduleMonthLayout.textScale`).
    @ScaledMetric(relativeTo: .caption) private var typeScale: CGFloat = 1
    @State private var gridWidth: CGFloat = 0
    @State private var swipe = ScheduleMonthSwipeState()

    private var scale: CGFloat {
        ScheduleMonthLayout.textScale(width: gridWidth, dynamicTypeScale: typeScale)
    }

    private static let weekdayLabels = ["一", "二", "三", "四", "五", "六", "日"]
    private static let gutterWidth: CGFloat = 26
    private static let gridInset: CGFloat = 8
    private static let columnSpacing: CGFloat = 2

    var body: some View {
        ScheduleMonthPager(
            month: String(monthAnchor.prefix(7)), turn: turn, outset: sharesPanel ? 0 : pageOutset, swipe: swipe,
            onVisibleMonth: onVisibleMonth, onSettle: onSettle
        ) { month in
            page(month)
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { gridWidth = $0 }
        .accessibilityElement(children: .contain)
        .accessibilityAction(named: Text("上个月")) { onMoveMonth(-1) }
        .accessibilityAction(named: Text("下个月")) { onMoveMonth(1) }
    }

    /// One month of the pager: the shown one, or a neighbour waiting beside it.
    @ViewBuilder
    private func page(_ month: String) -> some View {
        // 每月铺满整周；农历与课程数据只构建一次。
        let days = buildDays(month: month)
        if style == .classic {
            let rowHeight = rowHeight(weeks: weeks(days).count)
            monthGrid(days, rowHeight: rowHeight)
                .frame(height: CGFloat(weeks(days).count) * (rowHeight + 6) + 38, alignment: .top)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            ScheduleStyledMonthPage(
                days: days, todayDate: todayDate, currentWeek: currentWeek, scale: scale,
                showsSurface: !sharesPanel, accessibilityLabel: accessibilityLabel, onDay: open,
                onDetails: { onOpenDetails($0.date) }
            )
        }
    }

    /// The teaching week today is in, set off in the 「周」 column.
    private var currentWeek: Int? { todayDate.flatMap { dateIndex[$0]?.week } }

    /// The date, then room for three course names, and for 「TA N 门」 under
    /// them while the partner's timetable is shown.
    private var baseRowHeight: CGFloat {
        ScheduleMonthLayout.dateHeight(scale: scale) + (couple == nil ? 50 : 66)
    }

    /// iPad 上各行平分给月历的高度，不低于手机上的固定行高。
    private func rowHeight(weeks: Int) -> CGFloat {
        guard let availableHeight else { return baseRowHeight }
        return SchedulePadLayout.monthRowHeight(base: baseRowHeight, available: availableHeight,
                                                chrome: 38, spacing: 6, weeks: weeks)
    }

    /// 点一天就选中它，下面的「当天安排」跟着换。横向拖动翻月时抬手不算点。
    private func open(_ day: Day) {
        guard !swipe.active else { return }
        if canOpenDay(day.date) { onOpenDay(day.date) }
    }

    /// 一天的课名：同名的只算一门，按上课先后。
    static func courseNames(_ blocks: [NativeScheduleCourseBlock]) -> [String] {
        var seen = Set<String>()
        // 停了的课不算这一天的课。
        return blocks.filter { $0.cancelledOccurrence == nil }
            .sorted { ($0.startSlot, $0.endSlot) < ($1.startSlot, $1.endSlot) }
            .map { $0.course.name.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty && seen.insert($0).inserted }
    }

    // MARK: 月历

    /// 折叠到一半的 iPhone Duo 上，折痕两边各排几天，折痕上不放日期（`ScheduleFoldRow`）。
    private func monthGrid(_ days: [Day], rowHeight: CGFloat) -> some View {
        let rows = weeks(days)
        let rowWeeks = rows.map { row in row.lazy.compactMap(\.week).first }
        // The 「周」 column is there only when a row of the month is a teaching
        // week: a vacation month does not give the space away.
        let showsWeeks = rowWeeks.contains { $0 != nil }
        return VStack(spacing: 6) {
            HStack(spacing: Self.columnSpacing) {
                if showsWeeks {
                    Text("周")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.tertiary)
                        .frame(width: Self.gutterWidth)
                        .accessibilityHidden(true)
                }
                // One colour for the seven weekdays; the date numbers set the weekend apart.
                ScheduleFoldRow(count: Self.weekdayLabels.count, spacing: Self.columnSpacing) { index in
                    Text(Self.weekdayLabels[index])
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity)
                }
            }

            ForEach(Array(rows.enumerated()), id: \.element.first?.date) { position, row in
                HStack(spacing: Self.columnSpacing) {
                    if showsWeeks {
                        let week = rowWeeks[position]
                        let isCurrent = week != nil && week == currentWeek
                        // Level with the dates of its row; this week is bold, in the theme colour.
                        Text(week.map(String.init) ?? "")
                            .font(.caption2.weight(isCurrent ? .bold : .semibold).monospacedDigit())
                            .foregroundStyle(isCurrent ? AnyShapeStyle(Color.cpuBrand) : AnyShapeStyle(.tertiary))
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                            .frame(height: ScheduleMonthLayout.discSize(scale))
                            .padding(.top, ScheduleMonthLayout.topInset)
                            .frame(width: Self.gutterWidth, height: rowHeight, alignment: .top)
                            .accessibilityHidden(true)
                    }
                    ScheduleFoldRow(count: row.count, spacing: Self.columnSpacing) { index in
                        dayCell(row[index], rowHeight: rowHeight)
                            .frame(maxWidth: .infinity)
                    }
                }
            }
        }
        .padding(.vertical, 10)
        .padding(.horizontal, Self.gridInset)
        .background { NativeScheduleBackgroundSurface() }
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
    }

    @ViewBuilder
    private func dayCell(_ day: Day, rowHeight: CGFloat) -> some View {
        if day.inMonth {
            dayButton(day, rowHeight: rowHeight)
        } else {
            // A day of the month before or after: not drawn, not tappable, not read.
            Color.clear
                .frame(height: rowHeight)
                .accessibilityHidden(true)
        }
    }

    private func dayButton(_ day: Day, rowHeight: CGFloat) -> some View {
        let isToday = day.date == todayDate
        let dark = colorScheme == .dark
        let mine = couple.map { CoupleRules.personTone(color: $0.myColor, dark: dark) }
        let lines = Self.courseNames(day.courses).map { name -> ScheduleMonthCourseLines.Line in
            if let mine { return .init(name: name, text: mine.text.color, fill: mine.fill.color) }
            let tone = NativeSchedulePalette.tone(name: name, palette: palette, dark: dark)
            return .init(name: name, text: tone.text.color, fill: tone.top.color)
        }
        let partner = couple.flatMap { layer in
            day.partnerCourses > 0
                ? ScheduleMonthCourseLines.Partner(count: day.partnerCourses, tint: CoupleRules.personTone(color: layer.partnerColor, dark: dark))
                : nil
        }
        return Button {
            open(day)
        } label: {
            VStack(spacing: 0) {
                // The selected day's disc is filled; today's is a ring while another day is selected.
                ScheduleMonthDateLabel(
                    day: day, isToday: isToday, scale: scale,
                    fill: Color.cpuBrand, onFill: .white, accent: Color.cpuBrand,
                    numberColor: day.weekday >= 6 ? .secondary : .primary,
                    subtitleColor: subtitleColor(day)
                ) {
                    ScheduleAdjustmentBadge(kind: day.adjustment?.kind ?? "")
                }
                ScheduleMonthCourseLines(lines: lines, partner: partner, large: availableHeight != nil,
                                         dateHeight: ScheduleMonthLayout.dateHeight(scale: scale), rowHeight: rowHeight)
                    .padding(.top, 2)
                Spacer(minLength: 0)
            }
            .padding(.top, ScheduleMonthLayout.topInset)
            .frame(maxWidth: .infinity)
            .frame(height: rowHeight, alignment: .top)
            .contentShape(Rectangle())
        }
        .buttonStyle(ScheduleMonthDayButtonStyle())
        .modifier(ScheduleMonthDayAccessibility(day: day, label: accessibilityLabel(day)) { onOpenDetails(day.date) })
    }

    /// Only a festival or solar term is coloured, pink when it is a statutory
    /// holiday; a lunar date stays secondary.
    private func subtitleColor(_ day: Day) -> Color {
        guard day.isFestival else { return .secondary }
        return day.isStatutoryHoliday ? .pink : Color.cpuBrand
    }

    /// 「7 日，大雪，今天，第 14 周，高等数学、有机化学，1 条日程未完成」
    private func accessibilityLabel(_ day: Day) -> String {
        var parts = ["\(day.number) 日", day.subtitle]
        if day.date == todayDate { parts.append("今天") }
        if let slot = dateIndex[day.date] { parts.append("第 \(slot.week) 周") }
        if let adjustment = day.adjustment { parts.append(adjustmentText(adjustment)) }
        let names = Self.courseNames(day.courses)
        parts.append(names.isEmpty ? "没有课程" : names.joined(separator: "、"))
        if couple != nil, day.partnerCourses > 0 { parts.append("TA \(day.partnerCourses) 门课") }
        if day.agenda > 0 { parts.append("\(day.agenda) 条日程未完成") }
        return parts.filter { !$0.isEmpty }.joined(separator: "，")
    }

    private func adjustmentText(_ adjustment: NativeScheduleAdjustment) -> String {
        if adjustment.kind == "swap", adjustment.source?.isEmpty != false { return "补班，课程待确认" }
        let note = adjustment.note?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !note.isEmpty { return note }
        if adjustment.kind == "off" { return "放假，不上课" }
        guard let source = adjustment.source else { return "调课" }
        let parts = source.split(separator: "-")
        return parts.count == 3 ? "上 \(parts[1]).\(parts[2]) 的课" : "调课"
    }

    // MARK: 月份网格数据

    struct Day: Identifiable {
        let date: String
        let number: Int
        let inMonth: Bool
        /// 1...7，周一为 1。
        let weekday: Int
        /// A festival or solar term on its own day, else the lunar date.
        let subtitle: String
        let isFestival: Bool
        let isStatutoryHoliday: Bool
        /// The teaching week the date is in; nil outside the term.
        var week: Int? = nil
        let adjustment: NativeScheduleAdjustment?
        let courses: [NativeScheduleCourseBlock]
        /// 情侣课表：TA 这一天有几门不同的课。
        var partnerCourses = 0
        /// 下面「当天安排」正在看的这一天。
        var selected = false
        /// 这一天有几条还没完成的日程。
        var agenda = 0

        var id: String { date }
    }

    private func weeks(_ days: [Day]) -> [[Day]] {
        stride(from: 0, to: days.count, by: 7).map { Array(days[$0..<min($0 + 7, days.count)]) }
    }

    private func buildDays(month: String) -> [Day] {
        let calendar = ChineseCalendarInfo.gregorian
        let selection = ScheduleMonthLayout.selection(in: month, selected: selectedDate, returning: returnDate,
                                                      today: todayDate)
        guard let anchor = ChineseCalendarInfo.date(fromDate: String(month.prefix(7)) + "-01"),
              let monthRange = calendar.range(of: .day, in: .month, for: anchor),
              let firstOfMonth = calendar.date(from: calendar.dateComponents([.year, .month], from: anchor)) else {
            return []
        }
        let month = calendar.component(.month, from: anchor)
        // 网格从这个月第一天所在的周一开始，铺满整周为止。
        let leading = (calendar.component(.weekday, from: firstOfMonth) + 5) % 7
        let total = Int(ceil(Double(leading + monthRange.count) / 7)) * 7
        return (0..<total).compactMap { offset -> Day? in
            guard let date = calendar.date(byAdding: .day, value: offset - leading, to: firstOfMonth) else { return nil }
            let key = ChineseCalendarInfo.dateString(date)
            let info = ChineseCalendarInfo.info(forDate: key)
            let slot = dateIndex[key]
            // A holiday is named on its own day only: the rest of a break keeps
            // its lunar dates, and the 休 badge says the days are off.
            let festival = info?.festivals.first ?? info?.solarTerm
            let weekdayIndex = (calendar.component(.weekday, from: date) + 5) % 7 + 1
            // The days that complete the first and last week are not drawn:
            // with three months built for the pager their classes are not looked up.
            let inMonth = calendar.component(.month, from: date) == month
            return Day(
                date: key,
                number: calendar.component(.day, from: date),
                inMonth: inMonth,
                weekday: weekdayIndex,
                subtitle: festival ?? info?.lunar.shortLabel ?? "",
                isFestival: festival != nil,
                isStatutoryHoliday: info?.isStatutoryHoliday ?? false,
                week: slot?.week,
                adjustment: adjustments[key],
                courses: inMonth ? slot.map { blocks($0.day, $0.week) } ?? [] : [],
                partnerCourses: inMonth ? partnerCourses(key) : 0,
                selected: key == selection,
                agenda: inMonth ? agendaCount(key) : 0
            )
        }
    }
}
