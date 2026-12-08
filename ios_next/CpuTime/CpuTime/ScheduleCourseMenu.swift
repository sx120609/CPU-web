import SwiftUI

/// One command of a course's long-press menu.
struct ScheduleCourseMenuAction: Identifiable {
    let id: String
    let title: String
    let systemImage: String
    var role: ButtonRole? = nil
    /// A colour of its own for the symbol, such as green for 恢复原安排.
    var tint: UIColor? = nil
    let perform: () -> Void

    init(_ title: String, systemImage: String, role: ButtonRole? = nil, tint: UIColor? = nil,
         perform: @escaping () -> Void) {
        id = title
        self.title = title
        self.systemImage = systemImage
        self.role = role
        self.tint = tint
        self.perform = perform
    }

    /// The symbol, in its own colour when it has one. A system menu draws
    /// every icon in the label colour, so the colour is baked into the image.
    var icon: Image {
        if let tint, let symbol = UIImage(systemName: systemImage) {
            return Image(uiImage: symbol.withTintColor(tint, renderingMode: .alwaysOriginal))
        }
        return Image(systemName: systemImage)
    }
}

/// What a long press on a course shows: the commands in groups, and the
/// larger card above them. The groups are split by a plain divider, not
/// sections: a section of one or two rows brings its own margins and the
/// rows end up twice as far apart. The timetable page supplies it; every style's
/// course cards read it from the environment.
struct ScheduleCourseMenuProvider {
    let sections: (NativeScheduleCourseBlock) -> [[ScheduleCourseMenuAction]]
    let preview: (NativeScheduleCourseBlock) -> AnyView
    /// Whether the menu can change the user's courses. Not on the graduate
    /// timetable, whose menu only looks things up.
    var editsCourses = true
}

private struct ScheduleCourseMenuKey: EnvironmentKey {
    static let defaultValue: ScheduleCourseMenuProvider? = nil
}

private struct ScheduleCourseCancelledKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var scheduleCourseMenu: ScheduleCourseMenuProvider? {
        get { self[ScheduleCourseMenuKey.self] }
        set { self[ScheduleCourseMenuKey.self] = newValue }
    }

    /// This meeting of the course is cancelled: its card strikes the name through.
    var scheduleCourseCancelled: Bool {
        get { self[ScheduleCourseCancelledKey.self] }
        set { self[ScheduleCourseCancelledKey.self] = newValue }
    }
}

/// A course card's state for this one meeting, and its long-press menu.
@available(iOS 17.0, *)
private struct ScheduleCourseInteractions: ViewModifier {
    let block: NativeScheduleCourseBlock
    @Environment(\.scheduleCourseMenu) private var menu
    @Environment(\.scheduleStaticRendering) private var staticRendering
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scheduleAgendaAttached) private var agendaAttached

    func body(content: Content) -> some View {
        let cancelled = block.cancelledOccurrence != nil
        // The 日程 that start during this meeting: a count at the card's foot, said by
        // VoiceOver, and lifted with the card by a long press.
        let attached = agendaAttached[block.id] ?? []
        let decorated = content
            .environment(\.scheduleCourseCancelled, cancelled)
            .environment(\.scheduleCourseBadgeReserve, attached.isEmpty ? 0 : ScheduleAgendaCourseBadge.reserve)
            .saturation(cancelled ? 0 : 1)
            .opacity(cancelled ? 0.55 : 1)
            .overlay { if cancelled { ScheduleCancelledMark().transition(.opacity) } }
            .overlay(alignment: .topTrailing) { if block.isMovedOccurrence { ScheduleMovedBadge() } }
            .overlay { if !attached.isEmpty { ScheduleAgendaCourseBadge(count: attached.count, leading: block.hiddenOverlaps > 0) } }
            // Cancelling and restoring fade over rather than snap.
            .animation(staticRendering || reduceMotion ? nil : .easeInOut(duration: 0.3), value: cancelled)
            .accessibilityValue([cancelled ? "本次停课" : block.isMovedOccurrence ? "本次已调课" : nil,
                                 attached.isEmpty ? nil : "同时有 \(attached.count) 条日程"].compactMap { $0 }.joined(separator: "，"))
        if let menu, !staticRendering {
            let sections = menu.sections(block).filter { !$0.isEmpty }
            if !sections.isEmpty {
                decorated
                    // VoiceOver reaches the menu's commands without the long press.
                    .accessibilityActions {
                        ForEach(sections.flatMap { $0 }) { action in
                            Button(action.title, action: action.perform)
                        }
                    }
                    .contextMenu {
                    ForEach(Array(sections.enumerated()), id: \.offset) { index, section in
                        if index > 0 { Divider() }
                        ForEach(section) { action in
                            Button(role: action.role, action: action.perform) {
                                Label { Text(action.title) } icon: { action.icon }
                            }
                        }
                    }
                } preview: {
                    if attached.isEmpty {
                        menu.preview(block)
                    } else {
                        ScheduleAgendaCoursePreview(course: menu.preview(block), entries: attached,
                                                    menuRows: sections.reduce(0) { $0 + $1.count })
                    }
                }
                    // The same order whichever side of the card the menu opens
                    // on, so 这次停课 is never the row nearest the finger by chance.
                    .menuOrder(.fixed)
            } else {
                decorated
            }
        } else {
            decorated
        }
    }
}

/// What VoiceOver says a course card does. Where the long-press menu can
/// change the course, the hint names the long press too; a read-only
/// timetable and somebody else's course only open their details.
@available(iOS 17.0, *)
private struct ScheduleCourseHint: ViewModifier {
    let block: NativeScheduleCourseBlock
    @Environment(\.scheduleCourseMenu) private var menu
    @Environment(\.scheduleStaticRendering) private var staticRendering

    private var text: String {
        guard let menu, menu.editsCourses, !staticRendering, block.owner != .partner else { return "查看课程详情" }
        return block.cancelledOccurrence != nil ? "轻点查看详情，长按恢复原安排" : "轻点查看详情，长按调整本次课程或编辑整门课"
    }

    func body(content: Content) -> some View {
        content.accessibilityHint(text)
    }
}

extension View {
    /// Greys out a cancelled meeting, marks a moved one, and adds the
    /// long-press menu when the page provides one.
    @available(iOS 17.0, *)
    func scheduleCourseInteractions(_ block: NativeScheduleCourseBlock) -> some View {
        modifier(ScheduleCourseInteractions(block: block))
    }

    /// The VoiceOver hint of a course card, by what a tap and a long press do to it.
    @available(iOS 17.0, *)
    func scheduleCourseHint(_ block: NativeScheduleCourseBlock) -> some View {
        modifier(ScheduleCourseHint(block: block))
    }
}

/// A course card dims a little while a finger is on it; the lift and the
/// haptic of a long press belong to the system menu. A rendered snapshot
/// draws no pressed state.
@available(iOS 17.0, *)
struct ScheduleCoursePressStyle: ButtonStyle {
    @Environment(\.scheduleStaticRendering) private var staticRendering

    func makeBody(configuration: Configuration) -> some View {
        let pressed = configuration.isPressed && !staticRendering
        configuration.label
            .opacity(pressed ? 0.72 : 1)
            .animation(staticRendering ? nil : .easeOut(duration: 0.12), value: pressed)
    }
}

/// A cancelled meeting: 停课 in its corner, and on a narrow card, where the
/// word would cover the name, a line through it instead.
@available(iOS 17.0, *)
private struct ScheduleCancelledMark: View {
    var body: some View {
        GeometryReader { proxy in
            if proxy.size.width >= 64, proxy.size.height >= 30 {
                Text("已停课")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(Color.gray, in: Capsule())
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(6)
            } else {
                Path { path in
                    path.move(to: CGPoint(x: 3, y: proxy.size.height - 3))
                    path.addLine(to: CGPoint(x: proxy.size.width - 3, y: 3))
                }
                .stroke(Color.gray.opacity(0.8), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// The corner mark of a meeting moved here from another time.
@available(iOS 17.0, *)
private struct ScheduleMovedBadge: View {
    var body: some View {
        Text("调")
            .font(.system(size: 8, weight: .heavy))
            .foregroundStyle(.white)
            .frame(width: 13, height: 13)
            .background(Color.orange.gradient, in: Circle())
            .overlay(Circle().stroke(.white.opacity(0.8), lineWidth: 1))
            .padding(2)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// The larger card above a course's long-press menu: a block filled as the
/// pressed card is in the timetable's style, with when it meets and its name,
/// then its details, inside one hairline outline.
@available(iOS 17.0, *)
struct ScheduleCoursePreviewCard: View {
    static let width: CGFloat = 320
    let title: String
    let tint: Color
    /// The timetable's palette, for the card fill of the course.
    let palette: String
    /// 「11月12日 · 第 1–2 节 · 08:00–09:40」
    var time: String? = nil
    /// Whose course it is, when it is not the user's own.
    var owner: String? = nil
    /// This meeting is cancelled: the name is struck through.
    var cancelled = false
    /// Lines under the header, each with a symbol and a label: 本次, room,
    /// teacher, weeks and note, as the quick look lists them.
    let rows: [(symbol: String, label: String, text: String)]
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleStyle) private var style

    /// The header is filled as the course's card is on the timetable, so the
    /// preview reads as that card enlarged. The departure board's rows have no
    /// fill of their own; there the header keeps a wash of the course colour.
    private var headerFill: AnyShapeStyle {
        let dark = colorScheme == .dark
        if style == .classic {
            let tone = NativeSchedulePalette.tone(name: title, palette: palette, dark: dark)
            return AnyShapeStyle(LinearGradient(colors: [tone.top.color, tone.bottom.color],
                                                startPoint: .top, endPoint: .bottom))
        }
        let fill = ScheduleStyleCourseColor(name: title, palette: palette).fill(dark: dark)
        switch style.layout.course {
        case .card, .stripe: return AnyShapeStyle(fill)
        case .ink: return AnyShapeStyle(fill.opacity(0.7))
        case .departure: return AnyShapeStyle(tint.opacity(dark ? 0.24 : 0.14))
        }
    }

    var body: some View {
        // The ruled styles keep their own square or nearly square corner.
        let outline = RoundedRectangle(cornerRadius: style.rowCornerRadius(32), style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                if let owner {
                    Label(owner, systemImage: "person.2")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(tint)
                }
                if let time {
                    Label(time, systemImage: "clock")
                        .font(.subheadline.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(tint)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                Text(title)
                    .strikethrough(cancelled)
                    .font(.system(.title2, design: style.textDesign, weight: .bold))
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(headerFill, in: .rect)

            if !rows.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                        HStack(alignment: .firstTextBaseline, spacing: 14) {
                            Label {
                                Text(row.label)
                            } icon: {
                                Image(systemName: row.symbol)
                                    .foregroundStyle(tint)
                                    .frame(width: 18)
                            }
                            .font(.subheadline)
                            // The timetable's meta grey; the card floats on the
                            // system background, never on a photo.
                            .foregroundStyle(ScheduleMetaTextStyle.color(dark: colorScheme == .dark))
                            .fixedSize()
                            Text(row.text)
                                .font(.subheadline)
                                .foregroundStyle(.primary)
                                .lineLimit(3)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                .padding(20)
            }
        }
        .frame(width: Self.width, alignment: .leading)
        .fixedSize(horizontal: false, vertical: true)
        .background(Color(uiColor: .systemBackground))
        .clipShape(outline)
        .overlay { outline.strokeBorder(tint.opacity(colorScheme == .dark ? 0.56 : 0.32), lineWidth: 0.5) }
    }
}
