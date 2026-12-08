import SwiftUI

/// The day whose whole 当天安排 is open in a sheet.
struct ScheduleMonthDaySelection: Identifiable {
    /// `yyyy-MM-dd`.
    let date: String
    var id: String { date }
}

/// One line of the month's 当天安排: a class or a 日程.
@available(iOS 17.0, *)
struct ScheduleMonthDayEntry: Identifiable {
    enum Content {
        case course(NativeScheduleCourseBlock)
        case agenda(NativeAgendaOccurrence)
    }

    let content: Content
    var id: String {
        switch content {
        case .course(let block): return "course-" + block.id
        case .agenda(let entry): return "agenda-" + entry.id
        }
    }

    /// The day in the order it runs, as in NapTable: classes and the 日程 with
    /// a time by when they start (a class first at the same minute), then the
    /// 日程 without a time, in the order they are given.
    static func entries(courses: [NativeScheduleCourseBlock], agenda: [NativeAgendaOccurrence],
                        start: (NativeScheduleCourseBlock) -> String) -> [Self] {
        var timed: [(minute: Int, rank: Int, entry: Self)] = courses.map {
            (scheduleClockMinutes(start($0)) ?? 0, 0, Self(content: .course($0)))
        }
        var untimed: [Self] = []
        for item in agenda {
            if let minute = NativeAgendaRules.minutes(item.item.start) {
                timed.append((minute, 1, Self(content: .agenda(item))))
            } else {
                untimed.append(Self(content: .agenda(item)))
            }
        }
        // The sort is not stable: what was given first stays first by its place.
        let ordered = timed.enumerated().sorted {
            ($0.element.minute, $0.element.rank, $0.offset) < ($1.element.minute, $1.element.rank, $1.offset)
        }
        return ordered.map(\.element.entry) + untimed
    }
}

/// A 日程 among the classes of 当天安排. In the list under the month its times
/// stand in the classes' time column and the card is as tall as theirs; in the
/// sheet of the whole day the times are at the trailing edge, as a class has
/// them there. The circle ticks it off, the rest opens it.
@available(iOS 17.0, *)
struct ScheduleMonthDayAgendaRow: View {
    let entry: NativeAgendaOccurrence
    let accent: Color
    /// The row of the sheet rather than of the list under the month.
    var detailed = false
    let onOpen: () -> Void
    let onToggle: () -> Void

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleStyle) private var style

    private var isExam: Bool { NativeExamRules.isExam(entry.item.id) }
    /// What kind of thing it is. An exam's title says 考试 already; it gives
    /// 教务's own word for the exam instead.
    private var kind: String {
        isExam ? entry.item.note.trimmingCharacters(in: .whitespacesAndNewlines)
            : entry.item.kind == "todo" ? "待办" : "日程"
    }
    private var timed: Bool { !entry.item.start.isEmpty }
    /// 「日程 · 图书馆」 under the title in the list.
    private var summary: String {
        [kind, entry.item.location.trimmingCharacters(in: .whitespacesAndNewlines)]
            .filter { !$0.isEmpty }.joined(separator: " · ")
    }

    var body: some View {
        // The ruled styles keep their own square or nearly square corner.
        let radius = style.rowCornerRadius(detailed ? 16 : 14)
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        HStack(spacing: 10) {
            if !detailed { times(start: 14, end: 11, spacing: 3).frame(width: 46, alignment: .trailing) }
            HStack(spacing: detailed ? 10 : 6) {
                mark
                Button(action: onOpen) {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            if detailed, !kind.isEmpty {
                                Text(kind)
                                    .font(.footnote.weight(.medium))
                                    .foregroundStyle(accent)
                            }
                            Text(entry.item.title)
                                .font(.system(detailed ? .body : .subheadline, design: style.rowTextDesign).weight(.semibold))
                                .strikethrough(entry.done)
                                .foregroundStyle(.primary)
                                .lineLimit(detailed ? 2 : 1)
                            if !detailed, !summary.isEmpty {
                                Text(summary)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if detailed { times(start: 15, end: 12, spacing: 2) }
                    }
                    .frame(maxHeight: detailed ? nil : .infinity)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel([kind, entry.timeText, entry.item.title, entry.item.location]
                    .filter { !$0.isEmpty }.joined(separator: "，"))
                .accessibilityValue(entry.done ? "已完成" : "")
                .accessibilityHint(isExam ? "轻点查看考试安排" : "轻点查看或修改")
                .accessibilityAddTraits(.isButton)
            }
            .padding(.horizontal, detailed ? 16 : 12)
            .padding(.vertical, detailed ? 14 : 0)
            .frame(maxHeight: detailed ? nil : .infinity)
            .background(accent.opacity(colorScheme == .dark ? 0.16 : 0.08), in: shape)
            // The dashed edge tells it from a class, as in the day view.
            .overlay { shape.strokeBorder(accent.opacity(0.45), style: StrokeStyle(lineWidth: 1, dash: [3, 2])) }
            .opacity(entry.done ? 0.55 : 1)
            .contentShape(.contextMenuPreview, shape)
            .modifier(ScheduleAgendaMenu(entry: entry, open: onOpen, toggle: onToggle))
        }
    }

    /// 「14:00」 over 「15:30」, or 「全天」.
    private func times(start: CGFloat, end: CGFloat, spacing: CGFloat) -> some View {
        VStack(alignment: .trailing, spacing: spacing) {
            Text(timed ? entry.item.start : "全天")
                .font(.system(size: start, weight: .semibold, design: style.timeDesign))
            if timed, !entry.item.end.isEmpty {
                Text(entry.item.end)
                    .font(.system(size: end, weight: .medium, design: style.timeDesign))
                    .foregroundStyle(.secondary)
            }
        }
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private var mark: some View {
        if isExam {
            // An exam is 教务's, not something to tick off.
            Image(systemName: "pencil.and.list.clipboard")
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(accent)
                .frame(width: 28)
                .accessibilityHidden(true)
        } else {
            Button(action: onToggle) {
                Image(systemName: entry.done ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 19))
                    .foregroundStyle(accent)
                    .frame(width: 28)
                    .frame(maxHeight: detailed ? nil : .infinity)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(entry.done ? "\(entry.item.title)，已完成" : "完成\(entry.item.title)")
        }
    }
}

/// The whole of one day, opened from the count in the month's 当天安排, which
/// itself lists only the first few lines. As in NapTable: the date as a
/// title with 日视图 beside it, then every class and 日程 of the day in the
/// order it runs, the name at the leading edge and the times at the trailing one.
///
/// The timetable page presents it and runs what a row asks for once the sheet
/// has closed, since a course's quick look and the 日程 editor are sheets of
/// the same page.
@available(iOS 17.0, *)
struct ScheduleMonthDayDetails: View {
    /// 「12月7日 周一」
    let title: String
    /// 「第 14 周 · 十月廿九 · 大雪」
    let subtitle: String
    let entries: [ScheduleMonthDayEntry]
    /// The colour of 日视图 and of the 日程 rows.
    let accent: Color
    /// The partner's name, for the tag on a class that is theirs.
    var partnerName: String? = nil
    /// nil on a date outside the term, which has no day view.
    var onOpenDay: (() -> Void)? = nil
    let onCourse: (NativeScheduleCourseBlock) -> Void
    let onAgenda: (NativeAgendaOccurrence) -> Void
    let onToggleAgenda: (NativeAgendaOccurrence) -> Void
    /// nil where 日程 cannot be added.
    var onAddAgenda: (() -> Void)? = nil

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleStyle) private var style
    @Environment(\.schedulePalette) private var palette
    @ObservedObject private var preferences = NativeSchedulePreferences.shared

    var body: some View {
        // The sheet is the surface: the rows lie on it without a card around them.
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header
                if entries.isEmpty {
                    ScheduleEmptyDayView(outsideTerm: onOpenDay == nil, compact: true)
                } else {
                    VStack(spacing: 8) {
                        ForEach(entries) { entry in
                            switch entry.content {
                            case .course(let block):
                                courseRow(block)
                            case .agenda(let item):
                                ScheduleMonthDayAgendaRow(entry: item, accent: accent, detailed: true,
                                                          onOpen: { onAgenda(item) }, onToggle: { onToggleAgenda(item) })
                            }
                        }
                    }
                }
                if let onAddAgenda {
                    Button(action: onAddAgenda) {
                        Label("添加日程", systemImage: "plus.circle.fill")
                            .font(.subheadline.weight(.semibold))
                            .frame(minHeight: 36)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(accent)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.top, 24)
            .padding(.bottom, 16)
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private var header: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.system(.title2, design: style.isRuled ? style.fontDesign : .default).weight(.bold))
                    .accessibilityAddTraits(.isHeader)
                if !subtitle.isEmpty {
                    Text(subtitle)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let onOpenDay {
                Button(action: onOpenDay) {
                    Text("日视图")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 7)
                        .background(accent.opacity(colorScheme == .dark ? 0.2 : 0.1), in: Capsule())
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .foregroundStyle(accent)
                .accessibilityLabel("在日视图中打开")
            }
        }
    }

    /// A class: a block in its colour, as its card in the day view has it.
    private func courseRow(_ block: NativeScheduleCourseBlock) -> some View {
        let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        let dark = colorScheme == .dark
        // Classic keeps the Web palette; the other styles use their own course colours.
        let classic = NativeScheduleThemeColor.accent(for: block.course.name, palette: palette, scheme: colorScheme)
        let styled = ScheduleStyleCourseColor(name: block.course.name, palette: palette)
        let fill = style == .classic ? classic.opacity(dark ? 0.14 : 0.07) : styled.fill(dark: dark)
        let slots = block.courseStartSlot == block.courseEndSlot
            ? "第 \(block.courseStartSlot) 节" : "第 \(block.courseStartSlot)–\(block.courseEndSlot) 节"
        let details = [preferences.showLocation ? ScheduleStyleTime.location(block.course.location) : nil,
                       preferences.showTeacher ? block.course.teacher?.trimmedNonEmpty : nil,
                       slots].compactMap { $0 }.joined(separator: " · ")
        let shape = RoundedRectangle(cornerRadius: style.rowCornerRadius(16), style: .continuous)
        return HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(block.course.name)
                        .font(.system(.body, design: style.rowTextDesign).weight(.semibold))
                        .strikethrough(block.cancelledOccurrence != nil)
                        .foregroundStyle(.primary)
                        .lineLimit(2)
                    if block.owner == .partner, let partnerName {
                        Text(partnerName)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.teal)
                            .lineLimit(1)
                    }
                }
                Text(details)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 2) {
                Text(status.start(block))
                    .font(.system(size: 15, weight: .semibold, design: style.timeDesign))
                Text(status.end(block))
                    .font(.system(size: 12, weight: .medium, design: style.timeDesign))
                    .foregroundStyle(.secondary)
            }
            .monospacedDigit()
            .lineLimit(1)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .background {
            ScheduleStyledRowBackground(fill: fill, accent: style == .classic ? classic : styled.accent(dark: dark),
                                        cornerRadius: 16)
        }
        .contentShape(shape)
        .contentShape(.contextMenuPreview, shape)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .scheduleCourseHint(block)
        .scheduleCourseInteractions(block)
        .onTapGesture { onCourse(block) }
    }
}
