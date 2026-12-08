import SwiftUI

// Day layouts of the NapTable styles. Each style reads the same resolved
// blocks and bell schedule; tapping a course opens the editor and tapping an
// empty period adds one, as in the classic grid.

/// A course's place relative to "now" on the day being shown.
struct ScheduleStyledDayStatus {
    enum Phase { case current, upcoming, completed, cancelled }
    let clocks: [ScheduleSlot]
    /// Minutes since midnight when the day shown is today and "now" is marked.
    let now: Int?
    /// Courses ending by this minute are finished; also set for past days.
    let completedBefore: Int?

    /// A custom course may carry its own clock times; they win over the bell schedule.
    func start(_ block: NativeScheduleCourseBlock) -> String {
        Self.clock(block.course.customStartTime) ?? clocks.first { $0.number == block.startSlot }?.start ?? "—"
    }

    func end(_ block: NativeScheduleCourseBlock) -> String {
        Self.clock(block.course.customEndTime) ?? clocks.first { $0.number == block.endSlot }?.end ?? "—"
    }

    private static func clock(_ value: String?) -> String? {
        guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines),
              scheduleClockMinutes(value) != nil else { return nil }
        return value
    }

    /// A cancelled meeting is neither in progress nor finished, whatever the time.
    func phase(_ block: NativeScheduleCourseBlock) -> Phase {
        block.cancelledOccurrence != nil ? .cancelled : timePhase(block)
    }

    /// Where the meeting's time falls, cancelled or not.
    func timePhase(_ block: NativeScheduleCourseBlock) -> Phase {
        guard let end = scheduleClockMinutes(end(block)), let start = scheduleClockMinutes(start(block)) else {
            return .upcoming
        }
        if let limit = completedBefore ?? now, end <= limit { return .completed }
        if let now, start <= now && now < end { return .current }
        return .upcoming
    }

    func label(_ block: NativeScheduleCourseBlock) -> String? {
        switch phase(block) {
        case .cancelled: return "本次停课"
        case .completed: return "已结束"
        case .current:
            let remaining = (scheduleClockMinutes(end(block)) ?? 0) - (now ?? 0)
            return "正在上 · 还剩 \(max(1, remaining)) 分"
        case .upcoming:
            guard let now, let start = scheduleClockMinutes(start(block)), start > now else { return nil }
            return start - now < 60 ? "\(start - now) 分钟后" : nil
        }
    }

    /// The state VoiceOver reads after a course. A cancelled meeting's card
    /// already carries 本次停课 as its value, so it is not said twice.
    func spokenLabel(_ block: NativeScheduleCourseBlock) -> String? {
        phase(block) == .cancelled ? nil : label(block)
    }
}

private func scheduleSlotText(_ block: NativeScheduleCourseBlock) -> String {
    "第 \(block.startSlot)\(block.startSlot == block.endSlot ? "" : "–\(block.endSlot)") 节"
}

/// "高等数学，教室 A101，第 1–2 节，08:00 至 09:40，已结束"
private func scheduleSpokenLabel(_ block: NativeScheduleCourseBlock, status: ScheduleStyledDayStatus,
                                 state: String?) -> String {
    [block.course.name,
     ScheduleStyleTime.location(block.course.location).map { "教室 \($0)" },
     scheduleSlotText(block),
     "\(status.start(block)) 至 \(status.end(block))",
     state].compactMap { $0 }.joined(separator: "，")
}

private extension View {
    /// A course card with its state and long-press menu: one tap opens its
    /// details, and the card dims while pressed.
    @available(iOS 17.0, *)
    func scheduleCourseAction(_ block: NativeScheduleCourseBlock, _ action: @escaping () -> Void) -> some View {
        Button(action: action) { contentShape(Rectangle()) }
            .buttonStyle(ScheduleCoursePressStyle())
            .scheduleCourseInteractions(block)
            .scheduleCourseHint(block)
    }
}

/// The day view of every style except classic.
@available(iOS 17.0, *)
struct ScheduleStyledDayView: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    @Environment(\.scheduleStaticRendering) private var staticRendering
    /// Standard card height; the compact density scales it down.
    static let standardCardHeight: CGFloat = 108

    /// Weekday (1–7) of the page.
    let day: Int
    let blocks: [NativeScheduleCourseBlock]
    var clocks: [ScheduleSlot] = ScheduleSlot.all
    var slotCount: Int = ScheduleSlot.all.count
    /// Set only when the page is today and "now" is marked.
    var nowMinutes: Int? = nil
    var completedBeforeMinutes: Int? = nil
    var cardHeight: CGFloat = ScheduleStyledDayView.standardCardHeight
    /// Shown under the rest card, e.g. the reason for a day off.
    var emptyNote: String? = nil
    var holidayGreeting: String? = nil
    /// The page's date is in no teaching week: the rest card says so.
    var outsideTerm = false
    /// The visible height to centre the rest card in.
    var emptyHeight: CGFloat = 0
    var showLocation = true
    var showTeacher = true
    /// The day's 日程 with a time, which the minimal timeline lists among the
    /// classes in clock order. Empty in every other style.
    var agenda: [NativeAgendaOccurrence] = []
    var onAgendaOpen: (NativeAgendaOccurrence) -> Void = { _ in }
    var onAgendaToggle: (NativeAgendaOccurrence) -> Void = { _ in }
    let onCourseSelected: (NativeScheduleCourseBlock) -> Void
    let onEmptySlot: (Int) -> Void

    private var visibleClocks: [ScheduleSlot] { Array(clocks.prefix(slotCount)) }
    private var status: ScheduleStyledDayStatus {
        .init(clocks: clocks, now: staticRendering ? nil : nowMinutes,
              completedBefore: staticRendering ? nil : completedBeforeMinutes)
    }
    private var orderedBlocks: [NativeScheduleCourseBlock] {
        blocks.sorted { ($0.startSlot, $0.endSlot, $0.id) < ($1.startSlot, $1.endSlot, $1.id) }
    }

    /// Minimal, paper and board show the rest card on a free day; grid and
    /// table keep their empty rows so a course can still be added there. A
    /// day with 日程 in its timeline is not a free one.
    static func showsRestCard(style: ScheduleStyle, blocks: [NativeScheduleCourseBlock], agendaCount: Int = 0) -> Bool {
        blocks.isEmpty && agendaCount == 0 && (style == .minimal || style == .paper || style == .board)
    }

    var body: some View {
        if Self.showsRestCard(style: style, blocks: blocks, agendaCount: agenda.count) {
            ScheduleEmptyDayView(note: emptyNote, holidayGreeting: holidayGreeting, outsideTerm: outsideTerm)
                .frame(height: max(emptyHeight, Self.restCardHeight(cardHeight)))
        } else {
            switch style {
            case .minimal:
                ScheduleDayTimeline(blocks: orderedBlocks, status: status, cardHeight: cardHeight,
                                    showLocation: showLocation, showTeacher: showTeacher,
                                    agenda: agenda, onAgendaOpen: onAgendaOpen, onAgendaToggle: onAgendaToggle,
                                    onCourseSelected: onCourseSelected)
            case .grid: grid
            case .table: table
            case .paper: paper
            case .board:
                ScheduleBoardDayView(blocks: orderedBlocks, status: status, cardHeight: cardHeight,
                                     showLocation: showLocation, showTeacher: showTeacher,
                                     onCourseSelected: onCourseSelected)
            case .classic: EmptyView()
            }
        }
    }

    /// The pager around the day view has a fixed cross axis, so the height has
    /// to match the rows drawn here.
    static func height(style: ScheduleStyle, blocks: [NativeScheduleCourseBlock], clocks: [ScheduleSlot],
                       slotCount: Int, cardHeight: CGFloat, agendaCount: Int = 0) -> CGFloat {
        if showsRestCard(style: style, blocks: blocks, agendaCount: agendaCount) { return restCardHeight(cardHeight) }
        let rows = Array(clocks.prefix(slotCount))
        switch style {
        case .classic: return 0
        case .minimal:
            return ScheduleDayTimeline.height(blocks: blocks, clocks: clocks, cardHeight: cardHeight,
                                              agendaCount: agendaCount)
        case .grid:
            return CGFloat(rows.count) * gridRowHeight(cardHeight)
                + CGFloat(max(0, rows.count - 1)) * NativeScheduleStyledDayColumn.slotGap
        case .table:
            return 32 + rows.reduce(CGFloat(0)) { value, slot in
                let count = blocks.filter { $0.startSlot <= slot.number && slot.number <= $0.endSlot }.count
                return value + CGFloat(max(1, count)) * tableRowHeight(cardHeight)
            }
        case .paper:
            let sections = Set(blocks.map { block in
                ScheduleStyleTime.session(clocks.first { $0.number == block.startSlot }?.start ?? "")
            }).count
            return CGFloat(blocks.count) * cardHeight + CGFloat(sections) * 40 + 24
        case .board:
            return ScheduleBoardDayView.height(blocks: blocks, cardHeight: cardHeight)
        }
    }

    private static func restCardHeight(_ cardHeight: CGFloat) -> CGFloat { max(360, cardHeight * 2) }
    private static func gridRowHeight(_ cardHeight: CGFloat) -> CGFloat { max(48, cardHeight * 0.52) }
    private static func tableRowHeight(_ cardHeight: CGFloat) -> CGFloat { max(58, cardHeight * 0.60) }

    private var grid: some View {
        let height = Self.gridRowHeight(cardHeight)
        return GeometryReader { geometry in
            HStack(alignment: .top, spacing: 8) {
                VStack(spacing: NativeScheduleStyledDayColumn.slotGap) {
                    ForEach(visibleClocks, id: \.number) { slot in
                        ScheduleStyledSlotLabel(slot: slot).frame(width: 48, height: height)
                    }
                }
                NativeScheduleStyledDayColumn(
                    day: day, dateText: nil, isToday: nowMinutes != nil,
                    columnWidth: max(24, geometry.size.width - 56), rowHeight: height,
                    slotCount: visibleClocks.count, clocks: clocks, compactCards: false,
                    showsDateHeader: false, blocks: blocks, showLocation: showLocation,
                    onCourseSelected: onCourseSelected, onEmptySlot: onEmptySlot,
                    nowMinutes: status.now, dayPresentation: true, completedBeforeMinutes: status.completedBefore
                )
            }
        }
        .frame(height: CGFloat(visibleClocks.count) * height
            + CGFloat(max(0, visibleClocks.count - 1)) * NativeScheduleStyledDayColumn.slotGap)
    }

    private var table: some View {
        VStack(spacing: 0) {
            ScheduleDayTableHeading()
            ForEach(visibleClocks, id: \.number) { slot in
                ScheduleDayTableRow(
                    slot: slot, blocks: blocks.filter { $0.startSlot <= slot.number && slot.number <= $0.endSlot },
                    rowHeight: Self.tableRowHeight(cardHeight), status: status, showLocation: showLocation,
                    showsBottomRule: slot.number != visibleClocks.last?.number,
                    onCourseSelected: onCourseSelected, onEmptySlot: onEmptySlot
                )
            }
        }
        // The frame is stroked on top: course rows fill their cells edge to
        // edge and would paint over a border drawn beneath them.
        // A page of running text, not of coloured blocks: over a photo it takes
        // the firm content surface rather than the week panel's thin veil.
        .background { ScheduleSurface(cornerRadius: 0, isCard: true, showsBorder: false) }
        .overlay {
            Rectangle().strokeBorder(Color.scheduleCellBorder(dark: scheme == .dark), lineWidth: 0.5)
                .allowsHitTesting(false)
        }
    }

    private var paper: some View {
        let status = status
        let sections = ["上午", "下午", "晚上", "课程"]
            .map { session in
                (title: session, courses: orderedBlocks.filter { ScheduleStyleTime.session(status.start($0)) == session })
            }
            .filter { !$0.courses.isEmpty }
        return VStack(alignment: .leading, spacing: 0) {
            ForEach(sections, id: \.title) { section in
                ScheduleDaySectionHeading(title: section.title).frame(height: 40)
                ForEach(section.courses) { block in
                    // The last row closes the list; one more rule there would sit on the panel's edge.
                    let last = section.title == sections.last?.title && block.id == section.courses.last?.id
                    ScheduleStyledDepartureRow(block: block, status: status, showLocation: showLocation,
                                               showsDivider: !last)
                        .frame(height: cardHeight)
                        .scheduleCourseAction(block) { onCourseSelected(block) }
                }
            }
        }
        .padding(12)
        // Firm under a photo, as the table's; the double rule stays.
        .background { ScheduleSurface(cornerRadius: 2, isCard: true) }
    }
}

/// What a day page's callbacks were made for: the timetable, its data and the
/// page they act on. A page that is not drawn again keeps the callbacks it
/// has, so these are compared along with what it shows.
struct ScheduleDayPageSource: Equatable {
    let storeID: ObjectIdentifier
    let result: NativeScheduleResult
    let week: Int?
    /// "yyyy-MM-dd".
    let date: String?
}

/// A styled day, drawn again only when what it shows changes. The timetable
/// page is evaluated on every change of its own (the strip's mark moving, a
/// page sliding, another day's minute passing) and makes each day's view anew
/// with new closures, which SwiftUI cannot tell from the old ones. The
/// callbacks are not compared: what they capture is in `source`. What the
/// cards take from the environment reaches them anyway.
@available(iOS 17.0, *)
struct ScheduleStyledDayContent: View, Equatable {
    let source: ScheduleDayPageSource
    let view: ScheduleStyledDayView

    var body: some View { view }

    static func == (lhs: Self, rhs: Self) -> Bool {
        let a = lhs.view
        let b = rhs.view
        return lhs.source == rhs.source
            && a.day == b.day
            && a.blocks == b.blocks
            && a.clocks == b.clocks
            && a.slotCount == b.slotCount
            && a.nowMinutes == b.nowMinutes
            && a.completedBeforeMinutes == b.completedBeforeMinutes
            && a.cardHeight == b.cardHeight
            && a.emptyNote == b.emptyNote
            && a.holidayGreeting == b.holidayGreeting
            && a.outsideTerm == b.outsideTerm
            && a.emptyHeight == b.emptyHeight
            && a.showLocation == b.showLocation
            && a.showTeacher == b.showTeacher
            && a.agenda == b.agenda
    }
}

// MARK: - Minimal: timeline

/// Courses in order of their start time, with no rows reserved for empty
/// periods. Courses starting together share one node on the rail. The day's
/// 日程 with a time stand between them, each a row as tall as a class with a node of its
/// own, so the day reads in clock order.
@available(iOS 17.0, *)
private struct ScheduleDayTimeline: View {
    let blocks: [NativeScheduleCourseBlock]
    let status: ScheduleStyledDayStatus
    let cardHeight: CGFloat
    let showLocation: Bool
    let showTeacher: Bool
    var agenda: [NativeAgendaOccurrence] = []
    var onAgendaOpen: (NativeAgendaOccurrence) -> Void = { _ in }
    var onAgendaToggle: (NativeAgendaOccurrence) -> Void = { _ in }
    let onCourseSelected: (NativeScheduleCourseBlock) -> Void

    private static let groupGap: CGFloat = 20
    private static let cardGap: CGFloat = 10
    /// The node's position in each group, level with the first line of the time.
    private static let nodeY: CGFloat = 28
    /// A break this long between two groups gets a row of its own; an ordinary
    /// ten minutes between classes does not.
    private static let minimumLabeledGap = 30

    private enum Phase: Equatable {
        case none
        case past
        case current(remaining: Int)
        case next(minutesUntil: Int)
    }

    /// The row naming a long break: as tall as the text needs, growing with the cards.
    private static func gapRowHeight(_ cardHeight: CGFloat) -> CGFloat { max(18, cardHeight * 0.16) }

    /// A 日程 row is as tall as a class card, as NapTable's note rows are.
    private static func agendaRowHeight(_ cardHeight: CGFloat) -> CGFloat { cardHeight }

    static func height(blocks: [NativeScheduleCourseBlock], clocks: [ScheduleSlot], cardHeight: CGFloat,
                       agendaCount: Int = 0) -> CGFloat {
        let agendaRows = CGFloat(agendaCount) * (agendaRowHeight(cardHeight) + groupGap)
        guard !blocks.isEmpty else { return agendaCount == 0 ? max(220, cardHeight * 2) : agendaRows - groupGap }
        let groups = groups(blocks)
        let status = ScheduleStyledDayStatus(clocks: clocks, now: nil, completedBefore: nil)
        let gapRows = labeledGaps(groups, status: status).compactMap { $0 }.count
        return agendaRows + CGFloat(blocks.count) * cardHeight
            + CGFloat(blocks.count - groups.count) * cardGap
            + CGFloat(groups.count - 1) * groupGap
            + CGFloat(gapRows) * (gapRowHeight(cardHeight) + groupGap)
    }

    /// Courses starting at the same period form one group.
    private static func groups(_ blocks: [NativeScheduleCourseBlock]) -> [[NativeScheduleCourseBlock]] {
        Dictionary(grouping: blocks, by: \.startSlot)
            .sorted { $0.key < $1.key }
            .map { _, courses in courses.sorted { ($0.lane, $0.endSlot, $0.id) < ($1.lane, $1.endSlot, $1.id) } }
    }

    /// From the first bell to the last of a group. A cancelled meeting takes no time.
    private static func range(_ courses: [NativeScheduleCourseBlock], status: ScheduleStyledDayStatus) -> Range<Int>? {
        let active = courses.filter { $0.cancelledOccurrence == nil }
        guard let start = active.compactMap({ scheduleClockMinutes(status.start($0)) }).min(),
              let end = active.compactMap({ scheduleClockMinutes(status.end($0)) }).max(),
              start < end else { return nil }
        return start..<end
    }

    /// The free time after each group, up to the next group's start; nil when it
    /// is shorter than `minimumLabeledGap`. Measured from the latest end so far, so
    /// a long class still running is not a break.
    private static func labeledGaps(_ groups: [[NativeScheduleCourseBlock]],
                                    status: ScheduleStyledDayStatus) -> [Range<Int>?] {
        var latestEnd: Int?
        return groups.indices.map { index in
            if let range = range(groups[index], status: status) {
                latestEnd = max(latestEnd ?? range.upperBound, range.upperBound)
            }
            guard index + 1 < groups.count, let end = latestEnd,
                  let next = range(groups[index + 1], status: status)?.lowerBound,
                  next - end >= minimumLabeledGap else { return nil }
            return end..<next
        }
    }

    private func phases(_ ranges: [Range<Int>?]) -> [Phase] {
        // Any day but today keeps plain nodes and times: on a past day the
        // check on each card already says the class is over.
        guard let now = status.now else { return ranges.map { _ in .none } }
        var foundNext = false
        let inClass = ranges.contains { $0?.contains(now) == true }
        return ranges.map { range in
            guard let range else { return .none }
            if now >= range.upperBound { return .past }
            if now >= range.lowerBound { return .current(remaining: range.upperBound - now) }
            if !inClass && !foundNext {
                foundNext = true
                return .next(minutesUntil: range.lowerBound - now)
            }
            return .none
        }
    }

    private func heightOfGroup(_ courses: [NativeScheduleCourseBlock]) -> CGFloat {
        CGFloat(courses.count) * cardHeight + CGFloat(courses.count - 1) * Self.cardGap
    }

    /// Where everything sits down the column: the top of each group, a node
    /// for every group and every 日程 row, and the height of it all.
    private struct Layout {
        var groupTops: [CGFloat] = []
        var nodes: [(y: CGFloat, phase: Phase)] = []
        var height: CGFloat = 0
    }

    /// The 日程 of a bucket come above their group; a break's row follows its
    /// group, and whatever comes next starts a gap below that.
    private func layout(groups: [[NativeScheduleCourseBlock]], phases: [Phase], gaps: [Range<Int>?],
                        buckets: [[NativeAgendaOccurrence]]) -> Layout {
        let agendaStep = Self.agendaRowHeight(cardHeight) + Self.groupGap
        var layout = Layout()
        var top: CGFloat = 0
        func placeAgenda(_ entries: [NativeAgendaOccurrence]) {
            for _ in entries {
                layout.nodes.append((top + Self.nodeY, .none))
                top += agendaStep
            }
        }
        for index in groups.indices {
            placeAgenda(buckets[index])
            layout.groupTops.append(top)
            layout.nodes.append((top + Self.nodeY, phases[index]))
            top += heightOfGroup(groups[index]) + Self.groupGap
                + (gaps[index] == nil ? 0 : Self.gapRowHeight(cardHeight) + Self.groupGap)
        }
        placeAgenda(buckets[groups.count])
        layout.height = max(0, top - Self.groupGap)
        return layout
    }

    private func agendaRows(_ entries: [NativeAgendaOccurrence]) -> some View {
        ForEach(entries) { entry in
            ScheduleTimelineAgendaRow(entry: entry,
                                      isHomework: blocks.contains { NativeAgendaRules.isHomework(entry.item, course: $0.course.name) },
                                      onOpen: { onAgendaOpen(entry) }, onToggle: { onAgendaToggle(entry) })
                .frame(height: Self.agendaRowHeight(cardHeight))
        }
    }

    var body: some View {
        let groups = Self.groups(blocks)
        let ranges = groups.map { Self.range($0, status: status) }
        let phases = phases(ranges)
        let gaps = Self.labeledGaps(groups, status: status)
        let gapRowHeight = Self.gapRowHeight(cardHeight)
        let buckets = NativeAgendaRules.timelineBuckets(
            agenda, before: groups.map { scheduleClockMinutes(status.start($0[0])) })
        let layout = layout(groups: groups, phases: phases, gaps: gaps, buckets: buckets)
        let groupTops = layout.groupTops
        let contentHeight = layout.height
        let segments = groups.indices.compactMap { index -> ScheduleDayTimelineProgress.Segment? in
            guard let range = ranges[index] else { return nil }
            return .init(start: range.lowerBound, end: range.upperBound, top: groupTops[index],
                         height: heightOfGroup(groups[index]))
        }
        let progress = status.now.flatMap { ScheduleDayTimelineProgress.presentation(now: $0, segments: segments) }
        VStack(alignment: .leading, spacing: Self.groupGap) {
            ForEach(groups.indices, id: \.self) { index in
                agendaRows(buckets[index])
                let courses = groups[index]
                let phase = phases[index]
                let startSlot = courses[0].startSlot
                let endSlot = courses.map(\.endSlot).max() ?? startSlot
                HStack(alignment: .top, spacing: 12) {
                    // The start time leads; the end time and the periods step back
                    // beneath it. In class or next up, the third line becomes a countdown.
                    let endTime = status.clocks.first { $0.number == endSlot }?.end ?? "—"
                    let slotRange = startSlot == endSlot ? "第 \(startSlot) 节" : "\(startSlot)–\(endSlot) 节"
                    VStack(alignment: .trailing, spacing: 3) {
                        Text(status.start(courses[0]))
                            .font(.system(size: 17, weight: .semibold, design: .rounded))
                            .foregroundStyle(startStyle(phase))
                        Text(endTime)
                            .font(.system(size: 12, weight: .regular, design: .rounded))
                            .foregroundStyle(.scheduleMeta)
                            .lineLimit(2)
                        // The periods may wrap at large text sizes rather than be cut short.
                        Group {
                            if let text = statusText(phase) {
                                Text(text)
                                    .font(.system(size: 10, weight: .semibold))
                                    .lineLimit(1)
                                    .foregroundStyle(.themeText)
                                    .padding(.horizontal, 5)
                                    .padding(.vertical, 2)
                                    .background(.themeTint(0.12), in: Capsule())
                            } else {
                                Text(slotRange)
                                    .font(.caption2.weight(.medium))
                                    .foregroundStyle(.scheduleMeta)
                            }
                        }
                        .lineLimit(2)
                        .multilineTextAlignment(.trailing)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 2)
                    }
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(width: 56, alignment: .trailing)
                    .padding(.top, 17)
                    // Read as one sentence, not as the separate lines of the column.
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(
                        ["\(slotRange)，\(status.start(courses[0])) 至 \(endTime)", statusText(phase)]
                            .compactMap { $0 }.joined(separator: "，")
                    )

                    VStack(spacing: Self.cardGap) {
                        ForEach(courses) { block in
                            Button { onCourseSelected(block) } label: {
                                ScheduleTimelineCourseCard(
                                    course: block.course,
                                    // A cancelled meeting was never held: it gets no check.
                                    isCompleted: status.phase(block) == .completed,
                                    // The left column already names the periods; a card repeats
                                    // them only when several courses start together.
                                    slotLabel: courses.count > 1
                                        ? "\(scheduleSlotText(block)) · \(status.start(block))–\(status.end(block))" : nil,
                                    showLocation: showLocation, showTeacher: showTeacher
                                )
                                .frame(height: cardHeight)
                                .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                            }
                            .buttonStyle(ScheduleCoursePressStyle())
                            .scheduleCourseInteractions(block)
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(scheduleSpokenLabel(block, status: status, state: status.spokenLabel(block)))
                            .accessibilityAddTraits(.isButton)
                            .scheduleCourseHint(block)
                            .accessibilityAction { onCourseSelected(block) }
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .padding(.leading, 16)
                if let gap = gaps[index] {
                    gapRow(gap, height: gapRowHeight)
                }
            }
            // Whatever comes after the last class of the day.
            agendaRows(buckets[groups.count])
        }
        .background(alignment: .topLeading) {
            // One rail for the whole column, outside the times; it breaks around
            // each node, so a solid dot covers it and a ring stays open.
            ScheduleTimelineRail(
                nodes: layout.nodes.map { .init(y: $0.y, diameter: TimelineNode.diameter(for: $0.phase)) },
                height: contentHeight, progress: progress
            )
        }
        .overlay(alignment: .topLeading) {
            ZStack(alignment: .top) {
                ForEach(layout.nodes.indices, id: \.self) { index in
                    TimelineNode(phase: layout.nodes[index].phase)
                        .offset(y: layout.nodes[index].y - TimelineNode.size / 2)
                }
            }
            .frame(width: 5, height: contentHeight, alignment: .top)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    /// A long break between two groups: its length in line with the cards' leading
    /// edge, then a dashed line setting the groups apart. The rail runs through the
    /// row, and the tick for "now" travels down it while the break lasts.
    private func gapRow(_ gap: Range<Int>, height: CGFloat) -> some View {
        HStack(spacing: 8) {
            Text(Self.gapText(gap))
                .font(.caption.weight(.medium))
                .foregroundStyle(.scheduleMeta)
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .layoutPriority(1)
            GapLine()
                .stroke(Color.secondary.opacity(0.35), style: StrokeStyle(lineWidth: 1, lineCap: .round, dash: [2, 4]))
                .frame(height: 1)
                .accessibilityHidden(true)
        }
        // 16 for the rail, 56 for the times and 12 between: the cards' leading edge.
        .padding(.leading, 84)
        .frame(maxWidth: .infinity, alignment: .leading)
        .frame(height: height)
        .accessibilityElement(children: .combine)
    }

    static func gapText(_ gap: Range<Int>) -> String {
        let minutes = gap.count
        let duration = minutes < 60
            ? "\(minutes) 分钟"
            : minutes % 60 == 0 ? "\(minutes / 60) 小时" : "\(minutes / 60) 小时 \(minutes % 60) 分"
        // A break that spans 12:30 is the lunch break.
        return gap.contains(12 * 60 + 30) ? "午休 · \(duration)" : "空闲 \(duration)"
    }

    private struct GapLine: Shape {
        func path(in rect: CGRect) -> Path {
            Path { path in
                path.move(to: CGPoint(x: rect.minX, y: rect.midY))
                path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
            }
        }
    }

    private func startStyle(_ phase: Phase) -> AnyShapeStyle {
        switch phase {
        case .current, .next: AnyShapeStyle(.themeText)
        case .past: AnyShapeStyle(.scheduleMeta)
        case .none: AnyShapeStyle(Color.primary)
        }
    }

    private func statusText(_ phase: Phase) -> String? {
        switch phase {
        case .current(let remaining):
            return "剩 \(max(1, remaining)) 分"
        case .next(let minutes):
            if minutes < 60 { return "\(max(1, minutes)) 分钟后" }
            return "\(Int((Double(minutes) / 60).rounded())) 小时后"
        case .past, .none:
            return nil
        }
    }

    /// In class: a solid dot with a halo. Next up: a theme-colour ring. Finished: a solid theme-colour dot.
    private struct TimelineNode: View {
        static let size: CGFloat = 13
        let phase: Phase

        static func diameter(for phase: Phase) -> CGFloat {
            switch phase {
            case .current, .past: 7
            case .next: 8
            case .none: 5
            }
        }

        var body: some View {
            let diameter = Self.diameter(for: phase)
            ZStack {
                switch phase {
                case .current:
                    Circle().fill(.themeTint(0.2))
                    Circle().fill(.themeFill).frame(width: diameter, height: diameter)
                case .next:
                    Circle().strokeBorder(.themeText, lineWidth: 1.5).frame(width: diameter, height: diameter)
                case .past:
                    Circle().fill(.themeText.opacity(0.6)).frame(width: diameter, height: diameter)
                case .none:
                    Circle().fill(Color.secondary.opacity(0.45)).frame(width: diameter, height: diameter)
                }
            }
            .frame(width: Self.size, height: Self.size)
        }
    }
}

/// A 日程 with a time, in the day timeline, laid out as NapTable's note row:
/// its times in the clock column as a class has them, with what the time
/// means under them, and a card as tall as a class with its content at the
/// top. The card opens it; the circle ticks it off, and so does the long press.
@available(iOS 17.0, *)
private struct ScheduleTimelineAgendaRow: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    let entry: NativeAgendaOccurrence
    /// A to-do written for one of the day's classes: labelled 作业.
    var isHomework = false
    let onOpen: () -> Void
    let onToggle: () -> Void

    /// As the content of a class card in the timeline.
    private static let topInset: CGFloat = 16

    private var isExam: Bool { NativeExamRules.isExam(entry.item.id) }
    private var label: String { isExam ? "考试" : isHomework ? "作业" : "日程" }
    private var symbol: String {
        isExam ? "pencil.and.list.clipboard" : entry.item.kind == "todo" ? "checklist" : "calendar"
    }
    /// NapTable's words for the time: a to-do's is when it is due, an event's
    /// when it starts, or the span it runs.
    private var caption: String {
        entry.item.kind == "todo" ? "截止时间" : entry.item.end.isEmpty ? "开始时间" : "进行时段"
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .trailing, spacing: 3) {
                Text(entry.item.start)
                    .font(.system(size: 17, weight: .semibold, design: .rounded))
                    .foregroundStyle(.primary)
                if !entry.item.end.isEmpty {
                    Text(entry.item.end)
                        .font(.system(size: 12, weight: .regular, design: .rounded))
                        .foregroundStyle(.scheduleMeta)
                        .lineLimit(2)
                }
                Text(caption)
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.scheduleMeta)
                    .lineLimit(2)
                    .multilineTextAlignment(.trailing)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 2)
            }
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .frame(width: 56, alignment: .trailing)
            .padding(.top, 17)
            .accessibilityHidden(true)

            Button(action: onOpen) {
                VStack(alignment: .leading, spacing: 7) {
                    HStack(spacing: 5) {
                        Image(systemName: symbol)
                            .font(.system(size: 12, weight: .semibold))
                        Text(label)
                            .font(.caption.weight(.medium))
                    }
                    Text(entry.item.title)
                        .font(.headline.weight(.semibold))
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .foregroundStyle(.themeText)
                .padding(.horizontal, 16)
                // Clear of the circle at the trailing edge.
                .padding(.trailing, isExam ? 0 : 28)
                .padding(.top, Self.topInset)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background {
                    shape.fill(.themeTint(scheme == .dark ? 0.16 : 0.08))
                        .overlay {
                            shape.strokeBorder(.themeText.opacity(contrast == .increased ? 0.8 : 0.3), lineWidth: 0.75)
                        }
                }
                .contentShape(shape)
            }
            .buttonStyle(.plain)
            .contentShape(.contextMenuPreview, shape)
            .modifier(ScheduleAgendaMenu(entry: entry, open: onOpen, toggle: onToggle))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel([caption, entry.timeText, label, entry.item.title].joined(separator: "，"))
            .accessibilityHint(isExam ? "轻点查看考试安排" : "轻点查看或修改")
            .accessibilityAddTraits(.isButton)
            .overlay(alignment: .topTrailing) {
                // An exam is 教务's, not something to tick off.
                if !isExam {
                    Button(action: onToggle) {
                        Image(systemName: "circle")
                            .font(.system(size: 20))
                            .foregroundStyle(.themeText)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 4)
                    .accessibilityLabel("完成\(entry.item.title)")
                }
            }
        }
        .padding(.leading, 16)
    }
}

// MARK: - Minimal: the rail's progress

/// Where "now" is down the day timeline. Progress follows elapsed time across
/// the whole height of a group, independent of where the nodes sit, and ends at
/// the class boundary.
nonisolated enum ScheduleDayTimelineProgress {
    struct Segment {
        let start: Int
        let end: Int
        let top: CGFloat
        let height: CGFloat
    }

    struct Presentation {
        let filled: [Range<CGFloat>]
        let ticks: [CGFloat]
    }

    static func presentation(now: Int, segments: [Segment]) -> Presentation? {
        guard let position = position(now: now, segments: segments) else { return nil }
        var filled: [Range<CGFloat>] = []
        var ticks: [CGFloat] = []
        var start: CGFloat = 0
        for segment in segments {
            guard let elapsed = offset(now: now, start: segment.start, end: segment.end,
                                       height: segment.height) else { continue }
            let before = min(position, segment.top)
            if start < before { filled.append(start..<before) }
            // Overlapping classes still advance independently within their own cards.
            let tick = segment.top + elapsed
            if segment.top < tick { filled.append(segment.top..<tick) }
            ticks.append(tick)
            start = segment.top + segment.height
        }
        if start < position { filled.append(start..<position) }
        if ticks.isEmpty && segments.contains(where: { now < $0.end }) {
            ticks.append(position)
        }
        return Presentation(filled: filled, ticks: ticks)
    }

    /// Course cards and the space between them share one continuous position.
    /// Before the first class there is no elapsed progress and no tick.
    static func position(now: Int, segments: [Segment]) -> CGFloat? {
        var knots: [(minutes: Int, y: CGFloat)] = []
        for segment in segments where segment.start < segment.end && segment.height > 0 {
            knots.append((max(segment.start, knots.last?.minutes ?? segment.start), segment.top))
            knots.append((max(segment.end, knots.last?.minutes ?? segment.end), segment.top + segment.height))
        }
        guard let first = knots.first, now >= first.minutes else { return nil }
        for (a, b) in zip(knots, knots.dropFirst()) where now < b.minutes {
            let fraction = CGFloat(now - a.minutes) / CGFloat(max(1, b.minutes - a.minutes))
            return a.y + (b.y - a.y) * fraction
        }
        return knots.last?.y
    }

    static func offset(now: Int, start: Int, end: Int, height: CGFloat) -> CGFloat? {
        guard end > start, height > 0, height.isFinite, start <= now, now < end else { return nil }
        return height * CGFloat(now - start) / CGFloat(end - start)
    }
}

/// The grey rail of the day timeline, from the first node to the last, with the
/// part already passed in the theme colour and a tick at "now".
@available(iOS 17.0, *)
private struct ScheduleTimelineRail: View {
    struct Node {
        let y: CGFloat
        var diameter: CGFloat = 5
    }

    let nodes: [Node]
    let height: CGFloat
    var progress: ScheduleDayTimelineProgress.Presentation? = nil

    private func rail(tail: CGFloat?) -> Path {
        Path { path in
            guard let first = nodes.first else { return }
            var start = first.y
            for node in nodes {
                let end = node.y - node.diameter / 2
                if end > start {
                    path.addRect(CGRect(x: 2, y: start, width: 1, height: end - start))
                }
                start = node.y + node.diameter / 2
            }
            // The last class has no node below it: the rail follows the tick to the card's foot.
            if let tail, tail > start {
                path.addRect(CGRect(x: 2, y: start, width: 1, height: tail - start))
            }
        }
    }

    var body: some View {
        let tickHeight: CGFloat = 2
        let tickRadius = tickHeight / 2
        let ticks = progress?.ticks.map { min($0, height - tickRadius) } ?? []
        let rail = rail(tail: ticks.last)
        ZStack(alignment: .top) {
            rail.fill(Color.secondary.opacity(0.3))
                .frame(width: 5, height: height)
            if let progress, let first = nodes.first {
                rail.fill(.themeText.opacity(0.6))
                    .mask {
                        Path { path in
                            for range in progress.filled {
                                path.addRect(CGRect(x: 2, y: range.lowerBound, width: 1,
                                                    height: range.upperBound - range.lowerBound))
                            }
                        }
                    }
                    .frame(width: 5, height: height)
                ForEach(ticks.filter { first.y < $0 }, id: \.self) { tick in
                    Capsule()
                        .fill(.themeText)
                        .frame(width: 9, height: tickHeight)
                        .offset(y: tick - tickRadius)
                }
            }
        }
        .frame(width: 5, height: height, alignment: .top)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// The minimal day card: a pale tint held by a light edge and a soft shadow.
@available(iOS 17.0, *)
private struct ScheduleTimelineCourseCard: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.scheduleHasBackground) private var hasBackground
    @Environment(\.schedulePalette) private var palette
    let course: NativeScheduleCourse
    let isCompleted: Bool
    let slotLabel: String?
    let showLocation: Bool
    let showTeacher: Bool

    var body: some View {
        let dark = scheme == .dark
        let tint = ScheduleStyleCourseColor(name: course.name, palette: palette)
        let accent = tint.accent(dark: dark)
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        let detail = [
            showLocation ? ScheduleStyleTime.location(course.location).map { "@\($0)" } : nil,
            showTeacher ? course.teacher?.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
        ].compactMap { $0 }.filter { !$0.isEmpty }
        VStack(alignment: .leading, spacing: 7) {
            Text(course.name)
                .font(.headline.weight(isCompleted ? .medium : .semibold))
                .lineLimit(2)
                .minimumScaleFactor(0.85)
                .layoutPriority(1)
                .padding(.trailing, isCompleted ? 26 : 0)
            if !detail.isEmpty {
                Text(detail.joined(separator: " · "))
                    .font(.footnote)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            if let slotLabel {
                Text(slotLabel)
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(isCompleted ? AnyShapeStyle(.scheduleMeta) : AnyShapeStyle(accent))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }
        }
        .foregroundStyle(accent)
        // From the top, so the name is level with the start time beside the card.
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(.horizontal, 18)
        .padding(.vertical, 16)
        .background { shape.fill(tint.fill(dark: dark, hasBackground: hasBackground)).allowsHitTesting(false) }
        .overlay {
            shape.strokeBorder(isCompleted ? Color.secondary.opacity(0.12) : tint.border(dark: dark), lineWidth: 1)
                .overlay {
                    if !isCompleted { shape.strokeBorder(Color.white.opacity(dark ? 0.10 : 0.62), lineWidth: 0.6) }
                }
        }
        .clipShape(shape)
        .overlay(alignment: .topTrailing) {
            if isCompleted {
                Image(systemName: "checkmark")
                    .font(.system(size: 13, weight: .bold, design: .rounded))
                    .foregroundStyle(accent)
                    .frame(width: 25, height: 25)
                    .background {
                        RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .fill(accent.opacity(dark ? 0.20 : 0.12))
                            .overlay {
                                RoundedRectangle(cornerRadius: 8, style: .continuous)
                                    .strokeBorder(accent.opacity(0.22), lineWidth: 1)
                            }
                    }
                    .rotationEffect(.degrees(10))
                    .padding(.trailing, 12)
                    .offset(y: -12.5)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .shadow(color: isCompleted ? .clear : Color.black.opacity(dark ? 0.18 : 0.07), radius: 7, y: 3)
    }
}

// MARK: - Table

@available(iOS 17.0, *)
private struct ScheduleDayTableHeading: View {
    var body: some View {
        HStack(spacing: 0) {
            Text("节").frame(width: 28)
            Text("时间").frame(width: 58)
            Text("课程").frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 8)
            // Same 6pt inset as the room text in the rows below.
            Text("教室").padding(.leading, 6).frame(width: 80, alignment: .leading)
        }
        .font(.caption.weight(.semibold))
        .frame(height: 32)
        .background(Color.primary.opacity(0.06))
    }
}

@available(iOS 17.0, *)
private struct ScheduleDayTableRow: View {
    @Environment(\.colorScheme) private var scheme
    let slot: ScheduleSlot
    let blocks: [NativeScheduleCourseBlock]
    let rowHeight: CGFloat
    let status: ScheduleStyledDayStatus
    let showLocation: Bool
    /// The last row sits on the table frame, which already closes it.
    var showsBottomRule = true
    let onCourseSelected: (NativeScheduleCourseBlock) -> Void
    let onEmptySlot: (Int) -> Void

    private var rule: Color { .scheduleCellBorder(dark: scheme == .dark) }

    var body: some View {
        HStack(spacing: 0) {
            Text(String(slot.number)).font(.caption.bold()).frame(width: 28)
            Rectangle().fill(rule).frame(width: 0.5)
            VStack(spacing: 3) {
                Text(slot.start)
                Text(slot.end)
            }
            .font(.system(size: 10, design: .monospaced))
            // 28 + 0.5 + 57 + 0.5 = the heading's 28 + 58, so the course column starts under its title.
            .frame(width: 57)
            Rectangle().fill(rule).frame(width: 0.5)
            if blocks.isEmpty {
                HStack(spacing: 0) {
                    Text("—").frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 8)
                    Rectangle().fill(rule).frame(width: 0.5)
                    Text("—").padding(.leading, 6).frame(width: 79.5, alignment: .leading)
                }
                .foregroundStyle(.scheduleMeta)
                .contentShape(Rectangle())
                .onTapGesture { onEmptySlot(slot.number) }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("第 \(slot.number) 节，空节次")
                .accessibilityHint("轻点添加课程")
                .accessibilityAddTraits(.isButton)
            } else {
                VStack(spacing: 0) {
                    ForEach(blocks) { block in
                        ScheduleDayTableCourse(block: block, status: status, showLocation: showLocation,
                                               continuation: slot.number > block.startSlot)
                            .frame(height: rowHeight)
                            .scheduleCourseAction(block) { onCourseSelected(block) }
                    }
                }
            }
        }
        .frame(height: CGFloat(max(1, blocks.count)) * rowHeight)
        .overlay(alignment: .bottom) {
            if showsBottomRule { Rectangle().fill(rule).frame(height: 0.5) }
        }
    }
}

@available(iOS 17.0, *)
private struct ScheduleDayTableCourse: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.schedulePalette) private var palette
    let block: NativeScheduleCourseBlock
    let status: ScheduleStyledDayStatus
    let showLocation: Bool
    let continuation: Bool

    var body: some View {
        let tint = ScheduleStyleCourseColor(name: block.course.name, palette: palette)
        let ink = tint.accent(dark: scheme == .dark)
        HStack(spacing: 0) {
            Rectangle().fill(ink).frame(width: 3)
            VStack(alignment: .leading, spacing: 3) {
                Text(block.course.name).font(.subheadline.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.8)
                // The status belongs to the course, so it is written once, on its first period.
                if continuation {
                    Text("续课").font(.caption2)
                } else if let label = status.label(block) {
                    Text(label).font(.caption2).lineLimit(1)
                }
            }
            .padding(.horizontal, 5)
            .frame(maxWidth: .infinity, alignment: .leading)
            Rectangle().fill(.scheduleCellBorder(dark: scheme == .dark)).frame(width: 0.5)
            Text((showLocation ? ScheduleStyleTime.location(block.course.location) : nil) ?? "—")
                .font(.caption).lineLimit(3).minimumScaleFactor(0.8)
                .frame(width: 67.5, alignment: .leading).padding(.horizontal, 6)
        }
        .foregroundStyle(ink)
        .background(tint.fill(dark: scheme == .dark))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(scheduleSpokenLabel(block, status: status, state: status.spokenLabel(block)))
    }
}

// MARK: - Paper

@available(iOS 17.0, *)
private struct ScheduleDaySectionHeading: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    let title: String

    var body: some View {
        HStack(spacing: 10) {
            Text(title).font(.system(size: 13, weight: .bold, design: style.fontDesign))
            Rectangle().fill(style.inkColor(dark: scheme == .dark).opacity(0.2)).frame(height: 0.5)
        }
        .foregroundStyle(style.inkColor(dark: scheme == .dark))
        .padding(.horizontal, 12)
        .accessibilityAddTraits(.isHeader)
    }
}

/// A course row of the paper day view.
@available(iOS 17.0, *)
private struct ScheduleStyledDepartureRow: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    @Environment(\.schedulePalette) private var palette
    let block: NativeScheduleCourseBlock
    let status: ScheduleStyledDayStatus
    let showLocation: Bool
    var showsDivider = true

    private var dark: Bool { scheme == .dark }
    private var ink: Color { style.inkColor(dark: dark) }

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(status.start(block)).font(.system(size: 20, weight: .bold, design: style.fontDesign))
                Text(status.end(block)).font(.system(size: 12, design: style.fontDesign))
            }
            .lineLimit(1).minimumScaleFactor(0.7).frame(width: 64, alignment: .leading)
            Rectangle()
                .fill(ScheduleStyleCourseColor(name: block.course.name, palette: palette).accent(dark: dark))
                .frame(width: 2).padding(.vertical, 16)
            VStack(alignment: .leading, spacing: 5) {
                Text(block.course.name).font(.headline.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.8)
                if showLocation, let location = ScheduleStyleTime.location(block.course.location) {
                    Text("@\(location)").font(.subheadline).lineLimit(1)
                }
                Text(scheduleSlotText(block)).font(.caption2)
                if let label = status.label(block) {
                    Text(label).font(.caption.weight(.semibold))
                        .foregroundStyle(style.styleAccent(dark: dark, fallback: .primary))
                        .lineLimit(1).minimumScaleFactor(0.75)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .fontDesign(style.fontDesign)
        .foregroundStyle(ink)
        .padding(.horizontal, 12)
        .overlay(alignment: .bottom) {
            if showsDivider { Rectangle().fill(ink.opacity(0.15)).frame(height: 0.5) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(scheduleSpokenLabel(block, status: status, state: status.spokenLabel(block)))
    }
}

// MARK: - Board

/// The board's day view: what is on now, what comes next and how long is left.
/// Any other day, and a day with the "now" indicator off, has no "now" and
/// shows one plain timetable instead.
@available(iOS 17.0, *)
private struct ScheduleBoardDayView: View {
    @Environment(\.scheduleStyle) private var style
    /// In timetable order.
    let blocks: [NativeScheduleCourseBlock]
    let status: ScheduleStyledDayStatus
    let cardHeight: CGFloat
    let showLocation: Bool
    let showTeacher: Bool
    let onCourseSelected: (NativeScheduleCourseBlock) -> Void

    private static let nowHeight: CGFloat = 36
    private static let headingHeight: CGFloat = 40
    private static let heroGap: CGFloat = 4
    private static let verticalPadding: CGFloat = 8
    private static func heroHeight(_ cardHeight: CGFloat) -> CGFloat { max(148, cardHeight * 1.38) }
    private static func rowHeight(_ cardHeight: CGFloat) -> CGFloat { max(68, cardHeight * 0.66) }
    private static func finishedHeight(_ cardHeight: CGFloat) -> CGFloat { max(34, cardHeight * 0.34) }

    /// The pager is sized before it knows the time, so this is the layout at
    /// its tallest: every course that can be in progress at once as a hero
    /// block, the rest as full rows, and both headings.
    static func height(blocks: [NativeScheduleCourseBlock], cardHeight: CGFloat) -> CGFloat {
        let count = CGFloat(blocks.count)
        let concurrent = CGFloat(blocks.map { block in
            blocks.filter { $0.startSlot <= block.startSlot && block.startSlot <= $0.endSlot }.count
        }.max() ?? 1)
        return nowHeight + concurrent * (heroHeight(cardHeight) + heroGap)
            + (count - concurrent) * rowHeight(cardHeight) + 2 * headingHeight + 2 * verticalPadding
    }

    /// A cancelled meeting stays on the board where its time puts it, but is
    /// never the one in progress: until it would have ended it waits with what
    /// is still to come.
    private func courses(_ phase: ScheduleStyledDayStatus.Phase) -> [NativeScheduleCourseBlock] {
        blocks.filter { block in
            let time = status.timePhase(block)
            return (block.cancelledOccurrence != nil && time == .current ? .upcoming : time) == phase
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let now = status.now {
                let current = courses(.current), upcoming = courses(.upcoming), finished = courses(.completed)
                ScheduleBoardNowLine(minutes: now, remaining: (current + upcoming)
                    .filter { $0.cancelledOccurrence == nil }.count)
                    .frame(height: Self.nowHeight)
                ForEach(current) { block in
                    course(block, height: Self.heroHeight(cardHeight)) {
                        ScheduleBoardHero(block: block, status: status, now: now,
                                          showLocation: showLocation, showTeacher: showTeacher)
                    }
                    .padding(.bottom, Self.heroGap)
                }
                list("接下来", upcoming, countsDown: true)
                if !finished.isEmpty {
                    ScheduleBoardHeading(title: "已结束", ruled: false).frame(height: Self.headingHeight)
                    ForEach(finished) { block in
                        course(block, height: Self.finishedHeight(cardHeight)) {
                            ScheduleBoardFinishedRow(block: block, status: status, showLocation: showLocation)
                        }
                    }
                }
            } else {
                list("课程安排", blocks, countsDown: false)
            }
        }
        .padding(.vertical, Self.verticalPadding)
        // Firm under a photo, so the ink rows read in the dark as well.
        .background { ScheduleSurface(cornerRadius: 0, isCard: true, showsBorder: style.framesPanel) }
    }

    @ViewBuilder
    private func list(_ title: String, _ courses: [NativeScheduleCourseBlock], countsDown: Bool) -> some View {
        if !courses.isEmpty {
            ScheduleBoardHeading(title: title).frame(height: Self.headingHeight)
            // The countdown belongs to the next class that is actually held.
            let next = courses.first { $0.cancelledOccurrence == nil }
            ForEach(courses) { block in
                course(block, height: Self.rowHeight(cardHeight)) {
                    ScheduleBoardRow(block: block, status: status, showLocation: showLocation,
                                     note: note(block, isNext: countsDown && block.id == next?.id),
                                     showsDivider: block.id != courses.last?.id)
                }
            }
        }
    }

    private func course<Content: View>(_ block: NativeScheduleCourseBlock, height: CGFloat,
                                       @ViewBuilder content: () -> Content) -> some View {
        content()
            .frame(height: height)
            .scheduleCourseAction(block) { onCourseSelected(block) }
    }

    /// The trailing edge of a row: a countdown for the next course, and 已结束
    /// for a finished course in the plain timetable. Every other row leaves it
    /// empty; the times already lead. A cancelled meeting has its 已停课 mark
    /// in that corner instead.
    private func note(_ block: NativeScheduleCourseBlock, isNext: Bool) -> ScheduleBoardRow.Note? {
        if status.phase(block) == .cancelled { return nil }
        if status.phase(block) == .completed { return .init(text: "已结束", emphasized: false) }
        if isNext, let now = status.now, let start = scheduleClockMinutes(status.start(block)), start > now {
            let wait = start - now
            let text = wait < 60 ? "\(wait) 分钟后"
                : (wait % 60 == 0 ? "\(wait / 60) 小时后" : "\(wait / 60) 小时 \(wait % 60) 分后")
            return .init(text: text, emphasized: true)
        }
        return nil
    }
}

@available(iOS 17.0, *)
private struct ScheduleBoardNowLine: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    let minutes: Int
    /// Courses in progress or still to come.
    let remaining: Int

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text("现在").font(.system(size: 11, weight: .bold, design: .monospaced)).tracking(2).opacity(0.72)
            Text(String(format: "%02d:%02d", minutes / 60, minutes % 60))
                .font(.system(size: 16, weight: .bold, design: .monospaced))
            Spacer(minLength: 8)
            Text(remaining > 0 ? "今天还有 \(remaining) 门课" : "今天的课上完了")
                .font(.system(size: 12, weight: .medium)).monospacedDigit().opacity(0.72)
        }
        .foregroundStyle(style.inkColor(dark: scheme == .dark))
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .padding(.horizontal, 12)
        .accessibilityElement(children: .combine)
    }
}

@available(iOS 17.0, *)
private struct ScheduleBoardHeading: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    let title: String
    /// The heavy rule that opens a list. 已结束 is a quieter footer and goes without.
    var ruled = true

    var body: some View {
        let ink = style.inkColor(dark: scheme == .dark)
        VStack(alignment: .leading, spacing: 6) {
            Spacer(minLength: 0)
            Text(title).font(.system(size: 11, weight: .bold, design: .monospaced)).tracking(2)
                .foregroundStyle(ink.opacity(0.72)).padding(.horizontal, 12)
            Rectangle().fill(ink.opacity(ruled ? 0.65 : 0)).frame(height: 2)
        }
        .accessibilityAddTraits(.isHeader)
    }
}

/// The course in progress, inverted: time range, name, room and teacher, time left and progress.
@available(iOS 17.0, *)
private struct ScheduleBoardHero: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    @Environment(\.scheduleThemeBrand) private var brand
    @Environment(\.schedulePalette) private var palette
    let block: NativeScheduleCourseBlock
    let status: ScheduleStyledDayStatus
    let now: Int
    let showLocation: Bool
    let showTeacher: Bool

    private var dark: Bool { scheme == .dark }
    /// The block swaps light and dark, so the colours on it come from the other scheme.
    private var accent: Color { ThemePalette.of(brand).text(dark: !dark) }
    private var range: (start: Int, end: Int)? {
        guard let start = scheduleClockMinutes(status.start(block)), let end = scheduleClockMinutes(status.end(block)),
              end > start else { return nil }
        return (start, end)
    }
    private var remaining: Int { max(1, (range?.end ?? now) - now) }
    private var detail: String? {
        let parts = [
            showLocation ? ScheduleStyleTime.location(block.course.location) : nil,
            showTeacher ? block.course.teacher?.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
        ].compactMap { $0 }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    var body: some View {
        let paper = style.canvasColor(dark: dark) ?? .white
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("正在上 · \(scheduleSlotText(block))")
                    .font(.system(size: 11, weight: .bold)).tracking(1).opacity(0.72)
                Spacer(minLength: 8)
                Text("还剩 \(remaining) 分")
                    .font(.system(size: 13, weight: .bold)).monospacedDigit().foregroundStyle(accent)
            }
            Spacer(minLength: 4)
            Text("\(status.start(block)) — \(status.end(block))")
                .font(.system(size: 30, weight: .bold, design: .monospaced)).minimumScaleFactor(0.6)
            Spacer(minLength: 4)
            HStack(spacing: 7) {
                RoundedRectangle(cornerRadius: 1.5)
                    .fill(ScheduleStyleCourseColor(name: block.course.name, palette: palette).accent(dark: !dark))
                    .frame(width: 9, height: 9)
                Text(block.course.name).font(.headline.weight(.bold)).minimumScaleFactor(0.75)
            }
            if let detail {
                Text(detail).font(.subheadline).opacity(0.72).padding(.top, 3)
            }
            Spacer(minLength: 8)
            Rectangle().fill(paper.opacity(0.25)).frame(height: 3)
                .overlay(alignment: .leading) {
                    GeometryReader { geometry in
                        let fraction = range.map { CGFloat(now - $0.start) / CGFloat($0.end - $0.start) } ?? 0
                        Rectangle().fill(accent).frame(width: geometry.size.width * min(1, max(0, fraction)))
                    }
                }
        }
        .lineLimit(1)
        .foregroundStyle(paper)
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(style.inkColor(dark: dark))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(scheduleSpokenLabel(block, status: status, state: "正在上，还剩 \(remaining) 分"))
    }
}

/// A course still to come, or any course in the plain timetable: the start
/// time leads, with the end time under it.
@available(iOS 17.0, *)
private struct ScheduleBoardRow: View {
    struct Note {
        let text: String
        /// The countdown to the next course takes the theme colour.
        let emphasized: Bool
    }

    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    @Environment(\.schedulePalette) private var palette
    let block: NativeScheduleCourseBlock
    let status: ScheduleStyledDayStatus
    let showLocation: Bool
    let note: Note?
    var showsDivider = true

    var body: some View {
        let ink = style.inkColor(dark: scheme == .dark)
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(status.start(block)).font(.system(size: 24, weight: .bold, design: .monospaced))
                Text(status.end(block)).font(.system(size: 12, weight: .medium, design: .monospaced)).opacity(0.72)
            }
            .minimumScaleFactor(0.7)
            .frame(width: 82, alignment: .leading)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 7) {
                    RoundedRectangle(cornerRadius: 1.5)
                        .fill(ScheduleStyleCourseColor(name: block.course.name, palette: palette)
                            .accent(dark: scheme == .dark))
                        .frame(width: 9, height: 9)
                    Text(block.course.name).font(.headline.weight(.semibold)).minimumScaleFactor(0.75)
                }
                Text([showLocation ? ScheduleStyleTime.location(block.course.location) : nil, scheduleSlotText(block)]
                    .compactMap { $0 }.joined(separator: " · "))
                    .font(.caption).opacity(0.72)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let note {
                Text(note.text).font(.caption.weight(.semibold)).monospacedDigit()
                    .foregroundStyle(note.emphasized ? AnyShapeStyle(.themeText) : AnyShapeStyle(ink.opacity(0.72)))
                    .fixedSize()
            }
        }
        .lineLimit(1)
        .foregroundStyle(ink)
        .padding(.horizontal, 12)
        .frame(maxHeight: .infinity)
        .overlay(alignment: .bottom) {
            if showsDivider { Rectangle().fill(ink.opacity(0.15)).frame(height: 0.5) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(scheduleSpokenLabel(block, status: status, state: note?.text))
    }
}

/// A finished course folds down to one quiet line.
@available(iOS 17.0, *)
private struct ScheduleBoardFinishedRow: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var scheme
    let block: NativeScheduleCourseBlock
    let status: ScheduleStyledDayStatus
    let showLocation: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(status.start(block)).font(.system(size: 14, weight: .semibold, design: .monospaced))
                .frame(width: 82, alignment: .leading)
            Text(block.course.name).font(.subheadline).minimumScaleFactor(0.8)
            Spacer(minLength: 8)
            if showLocation, let location = ScheduleStyleTime.location(block.course.location) {
                Text(location).font(.caption)
            }
        }
        .lineLimit(1)
        .foregroundStyle(style.inkColor(dark: scheme == .dark).opacity(0.62))
        .padding(.horizontal, 12)
        .frame(maxHeight: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(scheduleSpokenLabel(block, status: status,
                                                state: block.cancelledOccurrence != nil ? nil : "已结束"))
    }
}

// MARK: - Rest day

/// The rest state of a day with no courses: a card under the day strip, or a
/// row in the month's 当天安排.
@available(iOS 17.0, *)
struct ScheduleEmptyDayView: View {
    /// The reason for a day off, from the school calendar.
    var note: String? = nil
    var holidayGreeting: String? = nil
    /// The date is in no teaching week of the term.
    var outsideTerm = false
    /// Today had classes and they are all over: the same look, with a closing word.
    var finished = false
    /// The row under the month: the words beside a small illustration.
    var compact = false

    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleHasBackground) private var hasBackground
    @Environment(\.scheduleThemeBrand) private var brand
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private var dark: Bool { colorScheme == .dark }
    private var accent: Color { style.styleAccent(dark: dark, fallback: ThemePalette.of(brand).text(dark: dark)) }

    /// A day whose classes are over is not greeted as a holiday.
    private var greeting: String? {
        guard !finished, let holidayGreeting, !holidayGreeting.isEmpty else { return nil }
        return holidayGreeting
    }

    private var reason: String? {
        guard let note = note?.trimmingCharacters(in: .whitespacesAndNewlines), !note.isEmpty else { return nil }
        return note
    }

    var body: some View {
        if style.isRuled { ruled } else if compact { row } else { card }
    }

    // MARK: The ruled styles (NapTable's last table, paper and board)

    private var ink: Color { style.inkColor(dark: dark) }
    private var ruledTitle: String { finished ? "今天的课上完了" : (outsideTerm ? "不在当前学期" : "这天没有课程") }

    /// Each ruled style's own rest: the table an empty 课程安排 sheet, paper a
    /// page left blank with a leaf, the board a 休息站 between two stops.
    private var ruled: some View {
        Group {
            switch style {
            case .paper: paperRest
            case .board: boardRest
            default: tableRest
            }
        }
        .fontDesign(style.fontDesign)
        .foregroundStyle(ink)
        .padding(.horizontal, compact ? 0 : 12)
        .frame(maxWidth: .infinity, maxHeight: compact ? nil : .infinity,
               alignment: dynamicTypeSize.isAccessibilitySize && !compact ? .top : .center)
        .modifier(ScheduleHolidayFireworks())
    }

    /// The style's own mark, or on a holiday the party popper in its place,
    /// so the fireworks are a tap away in every style.
    @ViewBuilder
    private func ruledMark(_ mark: some View) -> some View {
        if let greeting {
            ScheduleHolidayCelebrationButton(greeting: greeting, compact: true, playsOnFirstAppearance: !compact)
                .frame(width: compact ? 28 : 36, height: compact ? 28 : 36)
        } else {
            mark.accessibilityHidden(true)
        }
    }

    private func ruledLabels() -> some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(ruledTitle)
                .font(compact ? .subheadline.weight(.semibold) : .title3.weight(.semibold))
            Text(compact ? rowDetail : cardDetail)
                .font(compact ? .caption : .subheadline)
                .opacity(0.65)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    private var paperRest: some View {
        VStack(alignment: .leading, spacing: compact ? 12 : 22) {
            HStack {
                ruledMark(Image(systemName: outsideTerm && !finished ? "calendar" : "leaf")
                    .font(.system(size: compact ? 18 : 24, weight: .light))
                    .foregroundStyle(accent))
                Spacer()
                Text("留白").font(.system(size: 11, design: .serif)).tracking(3).opacity(0.55)
                    .accessibilityHidden(true)
            }
            ruledLabels()
            Rectangle().fill(ink.opacity(0.18)).frame(height: 0.5)
        }
        .padding(compact ? 16 : 24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background { ScheduleSurface(cornerRadius: 2, isCard: true) }
    }

    private var boardRest: some View {
        VStack(alignment: .leading, spacing: compact ? 14 : 22) {
            HStack(spacing: 10) {
                ruledMark(Image(systemName: "tram.fill").font(.system(size: 16)))
                Text("休息站").font(.system(size: 12, weight: .bold, design: .monospaced)).tracking(2)
                    .accessibilityHidden(true)
                Spacer(minLength: 0)
            }
            ruledLabels()
            HStack(spacing: 0) {
                Circle().strokeBorder(ink.opacity(0.65), lineWidth: 2).frame(width: 8, height: 8)
                Rectangle().fill(ink.opacity(0.25)).frame(height: 1)
                Circle().fill(ink).frame(width: 8, height: 8)
            }
            .accessibilityHidden(true)
        }
        .padding(compact ? 16 : 24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background { ScheduleSurface(cornerRadius: 2, isCard: true) }
        .overlay(alignment: .leading) { Rectangle().fill(ink).frame(width: 3) }
    }

    private var tableRest: some View {
        VStack(spacing: 0) {
            HStack {
                Text("课程安排")
                Spacer()
                Text("0 门")
            }
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 14).padding(.vertical, 9)
            .background(ink.opacity(0.05))
            Rectangle().fill(ink.opacity(0.18)).frame(height: 0.5)
            HStack(alignment: .top) {
                ruledLabels()
                    .frame(maxWidth: .infinity, alignment: .leading)
                if greeting != nil { ruledMark(EmptyView()) }
            }
            .padding(compact ? 14 : 24)
        }
        .background { ScheduleSurface(cornerRadius: 0, isCard: true) }
    }

    // MARK: Card (day view)

    private var cardDetail: String {
        if finished { return "辛苦啦，剩下的时间留给自己" }
        if outsideTerm { return "不在当前学期的教学周内" }
        return reason ?? greeting ?? "留点时间，做喜欢的事"
    }

    private var card: some View {
        let ink = style.inkColor(dark: dark)
        let shape = RoundedRectangle(cornerRadius: style == .paper || style == .board ? 2 : 32, style: .continuous)
        return VStack(spacing: 24) {
            cardIllustration
                .frame(width: 184, height: 140)
            VStack(spacing: 10) {
                Text(finished ? "今天的课上完了" : (outsideTerm ? "不在当前学期" : "这天没有课程"))
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(ink)
                // Paper and board write on their own page colour, in their own ink.
                Text(cardDetail)
                    .font(.subheadline)
                    .foregroundStyle(style == .paper || style == .board ? AnyShapeStyle(ink.opacity(0.65)) : AnyShapeStyle(.secondary))
                    .lineSpacing(4)
            }
            .fontDesign(style.fontDesign)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityElement(children: .combine)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 32)
        .frame(maxWidth: 360)
        .background {
            if let canvas = style.canvasColor(dark: dark), !hasBackground {
                shape.fill(canvas).overlay { shape.strokeBorder(ink.opacity(0.18), lineWidth: 1) }
            } else {
                shape.fill(ScheduleCardSurface(hasBackground: hasBackground))
                    .overlay { shape.fill(.themeTint(dark ? 0.06 : 0.025)) }
                    .overlay { shape.strokeBorder(.themeText, lineWidth: 1).opacity(dark ? 0.12 : 0.07) }
            }
        }
        .padding(.horizontal, 12)
        // At accessibility sizes read from the top instead of centring the card low on the screen.
        .frame(maxWidth: .infinity, maxHeight: .infinity,
               alignment: dynamicTypeSize.isAccessibilitySize ? .top : .center)
        .modifier(ScheduleHolidayFireworks())
    }

    /// A holiday, or a date outside the term, trades the cloud for a tinted
    /// disc with the party popper (a leaf for 清明) or a calendar in it.
    @ViewBuilder
    private var cardIllustration: some View {
        if greeting != nil || (outsideTerm && !finished) {
            ZStack {
                Circle()
                    .fill(accent.opacity(dark ? 0.10 : 0.05))
                    .frame(width: 132, height: 132)
                illustration
            }
        } else {
            illustration
        }
    }

    // MARK: Row (month view)

    private var rowDetail: String {
        if finished { return "辛苦啦，剩下的时间留给自己" }
        if outsideTerm { return "不在当前学期的教学周内" }
        if greeting != nil { return "这天没课，放松一下" }
        return reason ?? "留点时间，做喜欢的事"
    }

    private var row: some View {
        HStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text(finished ? "今天的课上完了" : greeting ?? (outsideTerm ? "暂无课程" : "这天没课"))
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                Text(rowDetail)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .multilineTextAlignment(.leading)
            .accessibilityElement(children: .combine)
            .frame(maxWidth: .infinity, alignment: .leading)
            illustration
                .frame(width: 72, height: 56)
        }
        .padding(.horizontal, 8)
    }

    @ViewBuilder
    private var illustration: some View {
        if let greeting {
            ScheduleHolidayCelebrationButton(greeting: greeting, compact: compact, playsOnFirstAppearance: !compact)
        } else if outsideTerm && !finished {
            Image(systemName: "calendar")
                .font(.system(size: compact ? 30 : 44, weight: .ultraLight))
                .foregroundStyle(accent)
                .opacity(0.55)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityHidden(true)
        } else {
            ScheduleRestIllustration()
                .accessibilityHidden(true)
        }
    }
}

/// A dozing cloud, drawn in the theme colour for both appearances.
@available(iOS 17.0, *)
private struct ScheduleRestIllustration: View {
    @Environment(\.scheduleStyle) private var style
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleThemeBrand) private var brand

    var body: some View {
        let dark = colorScheme == .dark
        let accent = style.styleAccent(dark: dark, fallback: ThemePalette.of(brand).text(dark: dark))
        Canvas { context, size in
            context.scaleBy(x: size.width / 116, y: size.height / 88)
            context.fill(Path(ellipseIn: CGRect(x: 15, y: 4, width: 78, height: 78)),
                         with: .color(accent.opacity(dark ? 0.10 : 0.05)))
            context.fill(Path(ellipseIn: CGRect(x: 24, y: 75, width: 65, height: 5)),
                         with: .color(accent.opacity(dark ? 0.10 : 0.07)))
            context.fill(Path(ellipseIn: CGRect(x: 65, y: 11, width: 29, height: 29)),
                         with: .color(accent.opacity(dark ? 0.48 : 0.24)))

            var cloud = Path()
            cloud.move(to: CGPoint(x: 32, y: 67))
            cloud.addCurve(to: CGPoint(x: 30, y: 37), control1: CGPoint(x: 11, y: 67), control2: CGPoint(x: 10, y: 39))
            cloud.addCurve(to: CGPoint(x: 66, y: 30), control1: CGPoint(x: 29, y: 15), control2: CGPoint(x: 60, y: 11))
            cloud.addCurve(to: CGPoint(x: 85, y: 42), control1: CGPoint(x: 76, y: 26), control2: CGPoint(x: 87, y: 32))
            cloud.addCurve(to: CGPoint(x: 84, y: 67), control1: CGPoint(x: 105, y: 43), control2: CGPoint(x: 103, y: 67))
            cloud.closeSubpath()
            context.fill(cloud, with: .color(dark ? Color(white: 0.20) : .white))
            context.fill(cloud, with: .color(accent.opacity(dark ? 0.09 : 0.025)))
            context.stroke(cloud, with: .color(accent.opacity(dark ? 0.35 : 0.20)), lineWidth: 1.2)

            var eyes = Path()
            for x: CGFloat in [41, 63] {
                eyes.move(to: CGPoint(x: x, y: 48))
                eyes.addQuadCurve(to: CGPoint(x: x + 10, y: 48), control: CGPoint(x: x + 5, y: 54))
            }
            context.stroke(eyes, with: .color(accent.opacity(dark ? 0.85 : 0.70)),
                           style: StrokeStyle(lineWidth: 1.8, lineCap: .round))
        }
    }
}
