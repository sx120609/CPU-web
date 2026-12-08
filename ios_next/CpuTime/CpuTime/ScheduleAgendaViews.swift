import SwiftUI

/// The user's 日程 while the timetable draws them; nil for somebody else's timetable and for
/// static renderings (the shared image).
@available(iOS 17.0, *)
struct ScheduleAgendaContext {
    let items: [NativeAgendaItem]
    let open: (NativeAgendaOccurrence) -> Void
    let toggle: (NativeAgendaOccurrence) -> Void

    /// The cards of a week column: its timed items in the free time between the classes in `blocks`.
    func chips(date: String?, rowHeight: CGFloat, gap: CGFloat, blocks: [NativeScheduleCourseBlock]) -> [NativeAgendaChip] {
        placed(date: date, rowHeight: rowHeight, gap: gap, blocks: blocks).filter { !$0.beside }
    }

    /// The items that start during one of the classes in `blocks`, by the block's id: a count on
    /// that class's card, read from `scheduleAgendaAttached`.
    func attached(date: String?, rowHeight: CGFloat, gap: CGFloat, blocks: [NativeScheduleCourseBlock]) -> [String: [NativeAgendaOccurrence]] {
        let byIndex = NativeAgendaRules.attached(placed(date: date, rowHeight: rowHeight, gap: gap, blocks: blocks))
        var result: [String: [NativeAgendaOccurrence]] = [:]
        for (index, entries) in byIndex where blocks.indices.contains(index) { result[blocks[index].id, default: []] += entries }
        return result
    }

    private func placed(date: String?, rowHeight: CGFloat, gap: CGFloat, blocks: [NativeScheduleCourseBlock]) -> [NativeAgendaChip] {
        guard let date, !items.isEmpty else { return [] }
        return NativeAgendaRules.chips(items, date: date, rows: ScheduleSlot.all.map { NativeSchedulePeriod(number: $0.number, startTime: $0.start, endTime: $0.end) }, rowHeight: rowHeight, gap: gap,
                                       courses: blocks.map { $0.startSlot...max($0.startSlot, $0.endSlot) })
    }

    func headerDot(date: String?) -> Bool {
        guard let date else { return false }
        return NativeAgendaRules.headerDot(items, date: date)
    }
}

@available(iOS 17.0, *)
private struct ScheduleAgendaKey: EnvironmentKey {
    static let defaultValue: ScheduleAgendaContext? = nil
}

private struct ScheduleAgendaAttachedKey: EnvironmentKey {
    static let defaultValue: [String: [NativeAgendaOccurrence]] = [:]
}

private struct ScheduleCourseBadgeReserveKey: EnvironmentKey {
    static let defaultValue: CGFloat = 0
}

@available(iOS 17.0, *)
extension EnvironmentValues {
    var scheduleAgenda: ScheduleAgendaContext? {
        get { self[ScheduleAgendaKey.self] }
        set { self[ScheduleAgendaKey.self] = newValue }
    }

    /// A week column's items that start during a class, by the course block's id. Empty
    /// outside the week view, where the day timeline lists them in clock order instead.
    var scheduleAgendaAttached: [String: [NativeAgendaOccurrence]] {
        get { self[ScheduleAgendaAttachedKey.self] }
        set { self[ScheduleAgendaAttachedKey.self] = newValue }
    }

    /// The room a course card keeps free at its foot for `ScheduleAgendaCourseBadge`, so the
    /// badge never covers the last line of text: NapTable's footer of the badge's 11pt and 2pt.
    var scheduleCourseBadgeReserve: CGFloat {
        get { self[ScheduleCourseBadgeReserveKey.self] }
        set { self[ScheduleCourseBadgeReserveKey.self] = newValue }
    }
}

/// The timed items of one week column, at their clock time. Taps are resolved by the column's
/// own gesture (see `NativeAgendaChip.frame`), which opens a lone item or sets `expanded` to
/// list a cell's several items in a popover. The long press lifts a lone item's card, or a
/// cell's several cards with a submenu for each. Items during a class are not drawn here:
/// their class's card counts them (`ScheduleAgendaCourseBadge`).
@available(iOS 17.0, *)
struct ScheduleAgendaChipLayer: View {
    let chips: [NativeAgendaChip]
    let columnWidth: CGFloat
    @Binding var expanded: String?
    @Environment(\.scheduleAgenda) private var agenda
    /// NapTable's popover row height.
    @ScaledMetric(relativeTo: .subheadline) private var rowHeight: CGFloat = 60

    /// What the column's tap does with a cell.
    static func tap(_ chip: NativeAgendaChip, agenda: ScheduleAgendaContext?, expanded: inout String?) {
        if chip.entries.count > 1 { expanded = chip.id } else { agenda?.open(chip.entry) }
    }

    var body: some View {
        ForEach(chips.filter { !$0.beside }) { chip in
            let frame = chip.frame(columnWidth: columnWidth)
            Group {
                if chip.entries.count == 1, let agenda {
                    ScheduleAgendaChip(entries: chip.entries, columnWidth: frame.width, marks: chip.marks.map { $0 - chip.y })
                        .contentShape(.contextMenuPreview, Rectangle())
                        .modifier(ScheduleAgendaMenu(entry: chip.entry, open: { agenda.open(chip.entry) },
                                                     toggle: { agenda.toggle(chip.entry) }))
                } else if let agenda {
                    ScheduleAgendaChip(entries: chip.entries, columnWidth: frame.width, marks: chip.marks.map { $0 - chip.y })
                        .contentShape(.contextMenuPreview, Rectangle())
                        .modifier(ScheduleAgendaStackMenu(entries: chip.entries, agenda: agenda,
                                                          openAll: { expanded = chip.id }))
                } else {
                    ScheduleAgendaChip(entries: chip.entries, columnWidth: frame.width, marks: chip.marks.map { $0 - chip.y })
                        .allowsHitTesting(false)
                }
            }
            // VoiceOver: a double tap does what a tap does; each item's commands are actions.
            .accessibilityAction {
                if chip.entries.count > 1 { expanded = chip.id } else { agenda?.open(chip.entry) }
            }
            .modifier(ScheduleAgendaAccessibilityActions(entries: chip.entries, agenda: agenda))
            .frame(width: frame.width, height: frame.height)
            .popover(isPresented: Binding(get: { expanded == chip.id }, set: { if !$0 { expanded = nil } })) {
                popover(chip.entries)
            }
            // Padding rather than an offset, so the popover points at the cell.
            .padding(.leading, frame.minX)
            .padding(.top, frame.minY)
        }
    }

    /// NapTable's list of a cell's items: 280pt wide, rows 60pt apart, scrolling past 360pt.
    private func popover(_ entries: [NativeAgendaOccurrence]) -> some View {
        let content = CGFloat(entries.count) * rowHeight
        let rows = VStack(spacing: 0) {
            ForEach(entries) { entry in
                ScheduleAgendaPopoverRow(entry: entry, height: rowHeight, showsDivider: entry.id != entries.last?.id) {
                    expanded = nil
                    // The sheet waits for the popover to close; two cannot be presented at once.
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { agenda?.open(entry) }
                } onToggle: {
                    agenda?.toggle(entry)
                }
            }
        }
        return VStack(spacing: 0) {
            if content + 16 > 360 {
                ScrollView { rows }
                    .scrollBounceBehavior(.basedOnSize)
                    .frame(height: 360 - 16)
            } else {
                rows
            }
        }
        .padding(.vertical, 8)
        .frame(width: 280, height: min(content + 16, 360), alignment: .top)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .contain)
        .presentationCompactAdaptation(.popover)
    }
}

/// One item in a cell's popover: icon, title, 「14:00 · 定时」, chevron.
@available(iOS 17.0, *)
private struct ScheduleAgendaPopoverRow: View {
    let entry: NativeAgendaOccurrence
    let height: CGFloat
    let showsDivider: Bool
    let onOpen: () -> Void
    let onToggle: () -> Void

    var body: some View {
        Button(action: onOpen) {
            HStack(spacing: 10) {
                Image(systemName: entry.done ? "checkmark.circle" : entry.item.kind == "todo" ? "checklist" : "calendar")
                    .font(.subheadline)
                    .frame(width: 20)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) {
                    Text(entry.item.title)
                        .font(.subheadline.weight(.semibold))
                        .strikethrough(entry.done)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    Text(entry.timeText + " · " + NativeAgendaRules.timeKind(entry.item))
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .frame(height: height)
            .overlay(alignment: .bottom) {
                if showsDivider { Rectangle().fill(Color.primary.opacity(0.12)).frame(height: 0.5) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .modifier(ScheduleAgendaMenu(entry: entry, open: onOpen, toggle: onToggle))
    }
}

/// NapTable's VoiceOver actions for each item of a cell: 编辑「…」 and 完成「…」 (完成本次 for a
/// repeating item, 标为未完成 once ticked), or 查看「…」 for 教务's exams.
@available(iOS 17.0, *)
struct ScheduleAgendaAccessibilityActions: ViewModifier {
    let entries: [NativeAgendaOccurrence]
    let agenda: ScheduleAgendaContext?

    func body(content: Content) -> some View {
        content.accessibilityActions {
            if let agenda {
                ForEach(entries) { entry in
                    if NativeExamRules.isExam(entry.item.id) {
                        Button("查看「\(entry.item.title)」") { agenda.open(entry) }
                    } else {
                        Button("编辑「\(entry.item.title)」") { agenda.open(entry) }
                        Button("\(ScheduleAgendaMenu.toggleTitle(entry))「\(entry.item.title)」") { agenda.toggle(entry) }
                    }
                }
            }
        }
    }
}

/// The long press on a cell of several items: their cards lifted together, as many as the
/// window leaves room for above the menu, the rest summed up in 「还有 N 条」; the menu has a
/// submenu per lifted card, named by its title, with 编辑 and 完成. A system menu's preview
/// takes no taps, so 查看全部 is a row of the menu, opening the cell's list.
@available(iOS 17.0, *)
private struct ScheduleAgendaStackMenu: ViewModifier {
    let entries: [NativeAgendaOccurrence]
    let agenda: ScheduleAgendaContext
    let openAll: () -> Void

    func body(content: Content) -> some View {
        let shown = ScheduleAgendaStackFit.count(entries, menuRows: { $0 + ($0 < entries.count ? 1 : 0) })
        content.contextMenu {
            ForEach(entries.prefix(max(1, shown))) { entry in
                Menu {
                    ScheduleAgendaMenu.items(entry, open: { agenda.open(entry) }, toggle: { agenda.toggle(entry) })
                } label: {
                    Label(entry.item.title, systemImage: entry.item.kind == "todo" ? "checklist" : "calendar")
                }
            }
            if max(1, shown) < entries.count {
                Button("查看全部 \(entries.count) 条", systemImage: "list.bullet") {
                    // The popover waits for the menu to close.
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: openAll)
                }
            }
        } preview: {
            ScheduleAgendaStackPreview(entries: entries, shown: shown)
                .frame(width: ScheduleCoursePreviewCard.width)
        }
    }
}

/// How many cards of a stack fit above its menu: NapTable's budget, the window's safe height
/// less a row of max(48, body line + 26) per menu item and 48 of margins.
@available(iOS 17.0, *)
@MainActor
enum ScheduleAgendaStackFit {
    /// Cards 10pt apart, and the 「还有 N 条」 capsule's 44pt when some are left out.
    static func count(_ entries: [NativeAgendaOccurrence], reserved: CGFloat = 0, menuRows: (Int) -> Int) -> Int {
        let body = UIFont.preferredFont(forTextStyle: .body)
        let row = max(48, body.lineHeight + 26)
        let height = safeHeight
        var best = 0
        for count in 0...entries.count {
            let cards = entries.prefix(count).reduce(CGFloat(0)) { $0 + cardHeight($1) } + CGFloat(max(0, count - 1)) * 10
            let capsule: CGFloat = count < entries.count ? 44 + (count > 0 || reserved > 0 ? 10 : 0) : 0
            let available = height - CGFloat(menuRows(count)) * row - 48
            if reserved + cards + capsule <= available { best = count } else if count != entries.count - 1 { break }
        }
        return best
    }

    private static var safeHeight: CGFloat {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let scene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
        guard let window = scene?.windows.first(where: \.isKeyWindow) ?? scene?.windows.first else {
            return WindowGeometry.size.height - 100
        }
        return window.safeAreaLayoutGuide.layoutFrame.height
    }

    /// `ScheduleAgendaStackCard`'s height: 16 all round, the clock, a title of up to two lines
    /// and the kind, 6pt apart.
    private static func cardHeight(_ entry: NativeAgendaOccurrence) -> CGFloat {
        let clock = UIFont.preferredFont(forTextStyle: .subheadline).lineHeight
        let title = UIFont.preferredFont(forTextStyle: .title3)
        let bold = UIFont(descriptor: title.fontDescriptor.withSymbolicTraits(.traitBold) ?? title.fontDescriptor, size: title.pointSize)
        let footnote = UIFont.preferredFont(forTextStyle: .footnote).lineHeight
        let width = ScheduleCoursePreviewCard.width - 32
        let measured = (entry.item.title as NSString).boundingRect(
            with: CGSize(width: width, height: .greatestFiniteMagnitude), options: .usesLineFragmentOrigin,
            attributes: [.font: bold], context: nil).height
        let lines = min(ceil(measured), bold.lineHeight * 2)
        return 32 + (entry.item.start.isEmpty ? 0 : clock + 6) + lines + 6 + footnote
    }
}

/// The lifted cards of a stack, 10pt apart, and 「还有 N 条」 for those left out.
@available(iOS 17.0, *)
struct ScheduleAgendaStackPreview: View {
    let entries: [NativeAgendaOccurrence]
    let shown: Int

    var body: some View {
        VStack(spacing: 10) {
            ForEach(entries.prefix(shown)) { ScheduleAgendaStackCard(entry: $0) }
            if shown < entries.count {
                Text("还有 \(entries.count - shown) 条")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 6)
                    .background(Color(uiColor: .secondarySystemGroupedBackground), in: Capsule())
                    .frame(minHeight: 44)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// A class's long-press card with the 日程 that start during it lifted under it, 10pt apart,
/// as many as fit above the menu (NapTable's course preview).
@available(iOS 17.0, *)
struct ScheduleAgendaCoursePreview: View {
    let course: AnyView
    let entries: [NativeAgendaOccurrence]
    let menuRows: Int
    /// About what the course's own card takes: its header and three detail rows.
    private static let courseHeight: CGFloat = 230

    var body: some View {
        let shown = ScheduleAgendaStackFit.count(entries, reserved: Self.courseHeight + 10, menuRows: { _ in menuRows })
        VStack(spacing: 10) {
            course
            ScheduleAgendaStackPreview(entries: entries, shown: shown)
        }
        .frame(width: ScheduleCoursePreviewCard.width)
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// One card of a stack, NapTable's: the clock and 截止 / 定时, the title in up to two lines, then
/// what kind of item it is.
@available(iOS 17.0, *)
struct ScheduleAgendaStackCard: View {
    let entry: NativeAgendaOccurrence
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleStyle) private var style

    private var kind: (String, String) {
        if NativeExamRules.isExam(entry.item.id) { return ("考试", "doc.text") }
        return entry.item.kind == "todo" ? ("待办", "checklist") : ("日程", "calendar")
    }

    var body: some View {
        // The ruled styles keep their own corner, as their course cards do.
        let shape = RoundedRectangle(cornerRadius: style.rowCornerRadius(20), style: .continuous)
        VStack(alignment: .leading, spacing: 6) {
            if !entry.item.start.isEmpty {
                Label("\(entry.item.start) \(NativeAgendaRules.timeKind(entry.item))", systemImage: "clock")
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(.themeText)
            }
            Text(entry.item.title)
                .strikethrough(entry.done)
                .font(.system(.title3, design: style.textDesign, weight: .bold))
                .foregroundStyle(.primary)
                .lineLimit(2)
            Label(kind.0, systemImage: kind.1)
                .font(.footnote)
                .foregroundStyle(ScheduleMetaTextStyle.color(dark: colorScheme == .dark))
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(ScheduleThemeTintStyle(amount: colorScheme == .dark ? 0.22 : 0.16), in: shape)
        .background(.background, in: shape)
    }
}

/// The count of items that start during a class, at the foot of its card (NapTable's week
/// badge): 11pt tall, max(23, 7 per digit + 20) wide, 2pt in from the corner, on a white
/// capsule (near black in the dark).
@available(iOS 17.0, *)
struct ScheduleAgendaCourseBadge: View {
    /// Its height and the gap under it, kept free of text on the card.
    static let reserve: CGFloat = 11 + 2
    let count: Int
    /// At the leading corner, where the trailing one holds the card's +N of covered courses.
    var leading = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let dark = scheme == .dark
        GeometryReader { proxy in
            let width = min(proxy.size.width - 4, max(23, CGFloat(String(count).count) * 7 + 20))
            HStack(spacing: 1) {
                Image(systemName: "calendar").font(.system(size: 8))
                Text("\(count)").font(.system(size: 9, weight: .semibold)).monospacedDigit()
            }
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .foregroundStyle(dark ? Color.white : Color.black)
            .padding(.horizontal, 3)
            .frame(width: max(0, width), height: 11)
            .background(Capsule().fill(Color(white: dark ? 0.15 : 1, opacity: dark ? 0.72 : 0.78)))
            .clipShape(Capsule())
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: leading ? .bottomLeading : .bottomTrailing)
            .padding(leading ? .leading : .trailing, 2)
            .padding(.bottom, 2)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// An item in free time. 简约 and 格子 draw NapTable's note card: three rounded corners and a
/// folded one (bottom-right in 简约, top-right in 格子), the earliest item on its face and,
/// for several, a second card slanting out behind with a count. The other styles keep their
/// own corners and ink with a dashed outline, which tells an item from a class.
@available(iOS 17.0, *)
private struct ScheduleAgendaChip: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    let entries: [NativeAgendaOccurrence]
    let columnWidth: CGFloat
    /// Where each item really starts, down from the cell's top: a merged cell's dots.
    var marks: [CGFloat] = []

    private var entry: NativeAgendaOccurrence { entries[0] }
    private var narrow: Bool { columnWidth < 28 }
    private var noteCard: Bool { style == .minimal || style == .grid }

    /// Paper and board set their classes in ink; the other styles in the theme colour.
    private var ink: AnyShapeStyle {
        style == .paper || style == .board
            ? AnyShapeStyle(style.inkColor(dark: scheme == .dark)) : AnyShapeStyle(.themeText)
    }

    /// The bare start in a narrow column; otherwise 「课前 07:00」 or 「20:00 截止」.
    private var time: String {
        columnWidth < 80 ? entry.item.start
            : NativeAgendaRules.chipCaption(entry, rows: ScheduleSlot.all.map { NativeSchedulePeriod(number: $0.number, startTime: $0.start, endTime: $0.end) })
    }

    var body: some View {
        Group {
            if noteCard {
                label
                    .background { card }
            } else {
                let shape = RoundedRectangle(cornerRadius: min(style.layout.cornerRadius, 6), style: .continuous)
                label
                    .background {
                        // The board's classes have no fill, and paper's only a faint wash.
                        if style.layout.course != .departure {
                            shape.fill(ScheduleThemeTintStyle(amount: style.layout.course == .ink ? 0.08 : 0.16))
                        }
                    }
                    // NapTable's last outline for these styles: the dash a little lighter than the
                    // classes' ink, full again with Increase Contrast.
                    .overlay {
                        shape.strokeBorder(ink, style: StrokeStyle(lineWidth: 1, dash: [3, 2]))
                            .opacity(contrast == .increased ? 0.85 : 0.65)
                    }
                    .clipShape(shape)
                    .overlay { if entries.count > 1 { timeDots } }
            }
        }
        .opacity(entry.done ? 0.55 : 1)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(entries.map { "日程，\(NativeAgendaRules.chipCaption($0, rows: ScheduleSlot.all.map { NativeSchedulePeriod(number: $0.number, startTime: $0.start, endTime: $0.end) }))，\($0.item.title)\($0.done ? "，已完成" : "")" }
            .joined(separator: "；"))
        .accessibilityHint(entries.count > 1 ? "展开此处的日程" : "")
        .accessibilityAddTraits(.isButton)
    }

    @ViewBuilder
    private var label: some View {
        let title = Text((entry.done ? "✓ " : "") + entry.item.title).strikethrough(entry.done)
        if style == .grid {
            // 格子: centred like its classes, the time over a title of up to two lines.
            VStack(spacing: 0) {
                Text(time)
                    .font(.system(size: 9, weight: .semibold, design: style.textDesign)).monospacedDigit()
                    .foregroundStyle(.themeText)
                    .lineLimit(1).minimumScaleFactor(0.7)
                    // Clear of the fold on both sides, so the time stays centred.
                    .padding(.horizontal, 3)
                title
                    .font(.system(size: 10, weight: .semibold, design: style.textDesign))
                    .foregroundStyle(Color.primary)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 4)
            .padding(.bottom, entries.count > 1 ? 16 : 0)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            let centered = style.layout.centered
            VStack(alignment: centered ? .center : .leading, spacing: 2) {
                HStack(spacing: 3) {
                    if columnWidth >= 80 {
                        Image(systemName: entry.item.kind == "todo" ? "checklist" : "calendar")
                            .font(.system(size: 10, weight: .semibold))
                    }
                    Text(time)
                        .font(.system(size: 9, weight: .semibold, design: style.textDesign)).monospacedDigit()
                        .lineLimit(1).minimumScaleFactor(0.7)
                }
                .foregroundStyle(ink)
                // A merged cell says how many it holds; its dots show when each starts.
                (entries.count > 1 ? Text("\(entries.count) 条日程") : title)
                    .font(.system(size: 10, weight: style == .minimal ? .medium : .semibold, design: style.textDesign))
                    .foregroundStyle(style == .minimal ? AnyShapeStyle(Color.primary) : ink)
                    .multilineTextAlignment(centered ? .center : .leading)
                    .lineLimit(2)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: centered ? .top : .topLeading)
            .padding(.leading, narrow ? 1 : 4)
            .padding(.trailing, narrow ? 1 : 5)
            .padding(.top, 4)
        }
    }

    /// 经典, 表格, 素笺 and 站牌: a 7pt dot in the ink with a 1.5pt ring of the page at each merged
    /// item's real start, on the right edge 3pt out, kept inside the cell.
    private var timeDots: some View {
        GeometryReader { proxy in
            let size: CGFloat = 7, ring: CGFloat = 1.5
            let half = size / 2 + ring
            ForEach(Array(marks.enumerated()), id: \.offset) { _, mark in
                Circle()
                    .fill(ink)
                    .frame(width: size, height: size)
                    .padding(ring)
                    .background(Circle().fill(Color(uiColor: .systemBackground)))
                    .position(x: proxy.size.width - size / 2 + 3,
                              y: min(max(mark, half), max(half, proxy.size.height - half)))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// NapTable's card: the system background under the theme's wash, the fold in a deeper
    /// tint; 格子 strokes card and fold, 简约 only with Increase Contrast on.
    private var card: some View {
        GeometryReader { proxy in
            let size = proxy.size
            let dark = scheme == .dark
            let grid = style == .grid
            let radius = CGFloat(style.layout.cornerRadius)
            let fold: CGFloat = grid ? 10 : 9
            let shape = ScheduleAgendaCardShape(cornerRadius: radius, fold: fold, top: grid)
            let flap = ScheduleAgendaFoldShape(fold: fold, top: grid)
            let line = StrokeStyle(lineWidth: 1, lineJoin: .round)
            // The slant shrinks on a long card, so only about 8pt shows at the corner.
            let angle = min(7 * Double.pi / 180, atan(8 / max(1, Double(max(size.width, size.height)) / 2)))
            ZStack {
                if entries.count > 1 {
                    RoundedRectangle(cornerRadius: radius, style: .continuous)
                        .fill(ScheduleThemeTintStyle(amount: dark ? 0.45 : 0.3))
                        .overlay {
                            if grid { RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(.themeText, lineWidth: 1) }
                        }
                        .rotationEffect(.radians(angle))
                        .offset(x: 3, y: -3)
                }
                shape.fill(Color(uiColor: .systemBackground))
                shape.fill(ScheduleThemeTintStyle(amount: dark ? 0.22 : 0.16)).opacity(dark ? 1 : 0.7)
                if grid || contrast == .increased { shape.stroke(.themeText, style: line) }
                flap.fill(.themeText).opacity(dark ? 0.55 : 0.35)
                if grid { flap.stroke(.themeText, style: line) }
            }
            .overlay(alignment: grid ? .bottomTrailing : .topTrailing) {
                if entries.count > 1 {
                    if grid { gridBadge.padding(2) } else { countBadge.offset(x: 5, y: -6) }
                }
            }
        }
    }

    /// 简约: the count on the corner the second card peeks out of.
    private var countBadge: some View {
        let size: CGFloat = 9
        return Text("\(entries.count)")
            .font(.system(size: size, weight: .bold, design: style.fontDesign)).monospacedDigit()
            .foregroundStyle(scheme == .dark ? Color.black : Color.white)
            .fixedSize()
            .padding(.horizontal, size * 0.4)
            .frame(minWidth: size * 1.6, minHeight: size * 1.6)
            .background(Capsule().fill(.themeText))
            .overlay { Capsule().strokeBorder(Color(uiColor: .systemBackground), lineWidth: 1.5) }
    }

    /// 格子: NapTable's note badge at the foot of a card.
    private var gridBadge: some View {
        let dark = scheme == .dark
        return HStack(spacing: 2) {
            Image(systemName: "calendar").font(.system(size: 9))
            Text("\(entries.count)").font(.system(size: 10, weight: .semibold)).monospacedDigit()
        }
        .fixedSize()
        .foregroundStyle(dark ? Color.white : Color.black)
        .padding(.horizontal, 5)
        .frame(minWidth: 23, minHeight: 17)
        .background(Capsule().fill(Color(white: dark ? 0.15 : 1, opacity: dark ? 0.72 : 0.78)))
    }
}

/// A card with three rounded corners and the bottom-right one cut off (top-right with `top`).
private struct ScheduleAgendaCardShape: Shape {
    let cornerRadius: CGFloat
    let fold: CGFloat
    var top = false

    func path(in rect: CGRect) -> Path {
        let radius = min(cornerRadius, rect.width / 2, rect.height / 2)
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + radius, y: rect.minY))
        path.addArc(tangent1End: CGPoint(x: rect.maxX, y: rect.minY), tangent2End: CGPoint(x: rect.maxX, y: rect.maxY), radius: radius)
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - fold))
        path.addLine(to: CGPoint(x: rect.maxX - fold, y: rect.maxY))
        path.addArc(tangent1End: CGPoint(x: rect.minX, y: rect.maxY), tangent2End: CGPoint(x: rect.minX, y: rect.minY), radius: radius)
        path.addArc(tangent1End: CGPoint(x: rect.minX, y: rect.minY), tangent2End: CGPoint(x: rect.maxX, y: rect.minY), radius: radius)
        path.closeSubpath()
        return path.applying(top ? ScheduleAgendaFoldShape.flip(rect) : .identity)
    }
}

/// The folded corner, its inner point softened by a 1.5pt curve.
private struct ScheduleAgendaFoldShape: Shape {
    let fold: CGFloat
    var top = false

    static func flip(_ rect: CGRect) -> CGAffineTransform {
        CGAffineTransform(translationX: 0, y: rect.minY + rect.maxY).scaledBy(x: 1, y: -1)
    }

    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.maxX, y: rect.maxY - fold))
        path.addLine(to: CGPoint(x: rect.maxX - fold + 1.5, y: rect.maxY - fold))
        path.addQuadCurve(to: CGPoint(x: rect.maxX - fold, y: rect.maxY - fold + 1.5),
                          control: CGPoint(x: rect.maxX - fold, y: rect.maxY - fold))
        path.addLine(to: CGPoint(x: rect.maxX - fold, y: rect.maxY))
        path.closeSubpath()
        return path.applying(top ? Self.flip(rect) : .identity)
    }
}

/// The long press on a 日程: a lifted card, then 编辑 and 完成 (完成本次 for a repeating item,
/// 标为未完成 once ticked). 教务's exams only open (查看详情).
@available(iOS 17.0, *)
struct ScheduleAgendaMenu: ViewModifier {
    let entry: NativeAgendaOccurrence
    let open: () -> Void
    let toggle: () -> Void

    /// 完成, 完成本次 for a repeating item, 标为未完成 once ticked.
    static func toggleTitle(_ entry: NativeAgendaOccurrence) -> String {
        entry.done ? "标为未完成" : entry.item.repeats ? "完成本次" : "完成"
    }

    @ViewBuilder
    static func items(_ entry: NativeAgendaOccurrence, open: @escaping () -> Void, toggle: @escaping () -> Void) -> some View {
        if NativeExamRules.isExam(entry.item.id) {
            Button("查看详情", systemImage: "info.circle", action: open)
        } else {
            Button("编辑", systemImage: "square.and.pencil", action: open)
            Button(toggleTitle(entry), systemImage: entry.done ? "arrow.uturn.backward.circle" : "checkmark.circle", action: toggle)
        }
    }

    func body(content: Content) -> some View {
        content.contextMenu {
            Self.items(entry, open: open, toggle: toggle)
        } preview: {
            ScheduleAgendaPreviewCard(entry: entry)
        }
    }
}

/// The card a long press lifts, laid out as the course preview: time and title on the theme's
/// wash, then 地点, 重复 and 备注.
@available(iOS 17.0, *)
private struct ScheduleAgendaPreviewCard: View {
    let entry: NativeAgendaOccurrence
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var colorScheme

    private var rows: [(symbol: String, label: String, text: String)] {
        let repeatText = AgendaText.repeatChoices.first { $0.0 == entry.item.repeatRule }?.1 ?? ""
        return [("mappin.and.ellipse", "地点", entry.item.location),
                ("repeat", "重复", entry.item.repeats ? repeatText : ""),
                ("text.alignleft", "备注", entry.item.note)]
            .map { ($0.0, $0.1, $0.2.trimmingCharacters(in: .whitespacesAndNewlines)) }
            .filter { !$0.2.isEmpty }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                Label(entry.item.start.isEmpty ? entry.timeText : "\(entry.timeText) \(NativeAgendaRules.timeKind(entry.item))",
                      systemImage: "clock")
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(.themeText)
                Text(entry.item.title)
                    .strikethrough(entry.done)
                    .font(.system(.title2, design: style.fontDesign, weight: .bold))
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(ScheduleThemeTintStyle(amount: colorScheme == .dark ? 0.22 : 0.16), in: .rect)

            if !rows.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                        HStack(alignment: .firstTextBaseline, spacing: 14) {
                            Label {
                                Text(row.label)
                            } icon: {
                                Image(systemName: row.symbol)
                                    .foregroundStyle(.themeText)
                                    .frame(width: 18)
                            }
                            .font(.subheadline)
                            .foregroundStyle(ScheduleMetaTextStyle.color(dark: colorScheme == .dark))
                            .fixedSize()
                            Text(row.text)
                                .font(.subheadline)
                                .foregroundStyle(.primary)
                                .lineLimit(3)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
                .padding(20)
            }
        }
        .frame(width: 320)
        .fixedSize(horizontal: false, vertical: true)
        .background(.background)
    }
}

/// The dot under a date that has all-day items or to-dos still open.
@available(iOS 17.0, *)
struct ScheduleAgendaHeaderDot: View {
    var body: some View {
        Circle()
            .fill(.themeText)
            .frame(width: 4, height: 4)
            .accessibilityHidden(true)
    }
}

/// The day's 日程 above the day view: tick one off, open it on the Web page, or add one.
@available(iOS 17.0, *)
struct ScheduleAgendaDayList: View {
    @Environment(\.scheduleStyle) private var style
    let entries: [NativeAgendaOccurrence]
    let onToggle: (NativeAgendaOccurrence) -> Void
    let onOpen: (NativeAgendaOccurrence) -> Void
    let onAdd: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Text("日程")
                    .font(.subheadline.weight(.semibold))
                Spacer(minLength: 8)
                Button(action: onAdd) {
                    Label("添加", systemImage: "plus")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 8)
                        .frame(minHeight: 28)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .foregroundStyle(Color.cpuBrand)
                .accessibilityLabel("添加日程")
            }
            .padding(.leading, 12)
            .padding(.trailing, 4)
            .padding(.top, 6)

            ForEach(entries) { entry in
                HStack(spacing: 4) {
                    Button { onToggle(entry) } label: {
                        Image(systemName: entry.done ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 19))
                            .foregroundStyle(entry.done ? Color.cpuBrand : Color.secondary)
                            .frame(width: 36, height: 36)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(entry.done ? "\(entry.item.title)，已完成" : "完成\(entry.item.title)")

                    Button { onOpen(entry) } label: {
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Text(entry.timeText)
                                .font(.caption.weight(.medium).monospacedDigit())
                                .fontDesign(style.isRuled ? style.timeDesign : nil)
                                .foregroundStyle(.secondary)
                                .frame(minWidth: 76, alignment: .leading)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(entry.item.title)
                                    .font(.subheadline.weight(.medium))
                                    .strikethrough(entry.done)
                                    .foregroundStyle(entry.done ? Color.secondary : Color.primary)
                                    .lineLimit(2)
                                if !entry.item.location.isEmpty {
                                    Text(entry.item.location)
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.vertical, 6)
                        .padding(.trailing, 10)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("在日程页打开")
                }
                .padding(.leading, 2)
                .contentShape(.contextMenuPreview, Rectangle())
                .modifier(ScheduleAgendaMenu(entry: entry, open: { onOpen(entry) }, toggle: { onToggle(entry) }))
            }
        }
        .padding(.bottom, 4)
        // The ruled styles set it in their own face on their own surface.
        .fontDesign(style.isRuled ? style.rowTextDesign : nil)
        .background {
            if style.isRuled {
                ScheduleRuledCardSurface()
            } else {
                let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
                NativeScheduleBackgroundSurface()
                    .clipShape(shape)
                    .overlay { shape.strokeBorder(Color.primary.opacity(0.08), lineWidth: 1) }
            }
        }
    }
}
