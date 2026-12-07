import SwiftUI

/// The course quick look: the name, "weekday · periods · times", then room,
/// teacher, weeks and note. Tapping a course anywhere on the timetable opens
/// it, a cancelled meeting too; "编辑" opens the editor over it.
@available(iOS 17.0, *)
struct ScheduleCourseQuickLook: View {
    let course: NativeScheduleCourse
    /// "周一 · 第 1–2 节 · 08:00–09:40".
    var schedule: String? = nil
    /// 「小鹿的课」 above the name of a course that is the partner's.
    var ownerTitle: String? = nil
    /// 日程 of this meeting: on its date, at its time or naming the course.
    var related: [NativeAgendaOccurrence] = []
    /// Every open homework of the course, whatever its day, due soonest first:
    /// as NapTable's course sheet lists all notes of a course.
    var homework: [NativeAgendaOccurrence] = []
    /// The homework of the course already ticked off, newest first: folded under 「已完成 · N」.
    var finishedHomework: [NativeAgendaOccurrence] = []
    var onOpenAgenda: ((NativeAgendaOccurrence) -> Void)? = nil
    var onToggleAgenda: ((NativeAgendaOccurrence) -> Void)? = nil
    /// Adds a 日程 at this meeting; nil where 日程 are not available.
    var onAddAgenda: (() -> Void)? = nil
    /// 「原定 12月9日 周三，仅本次调整」 for a single meeting moved here,
    /// 「12月9日 周三 停课」 for a cancelled one.
    var occurrenceNote: String? = nil
    /// How much of the term's periods of this course are over; nil hides the card.
    var progress: ScheduleCourseTermProgress? = nil
    /// The courses this one is shown in front of at the same time.
    var hidden: [HiddenCourse] = []
    /// Puts one of them in front instead; nil hides the button.
    var onPrefer: ((HiddenCourse) async throws -> Void)? = nil
    /// This meeting is cancelled: the name is struck through.
    var cancelled = false
    /// Puts a cancelled meeting back; nil hides 恢复原安排.
    var onRestore: (() async throws -> Void)? = nil
    /// Puts back a cancelled meeting listed under 同一时间还有; nil hides its 恢复原安排.
    var onRestoreHidden: ((HiddenCourse) async throws -> Void)? = nil
    /// nil hides the edit button.
    var onEdit: (() -> Void)? = nil
    /// 「共享课表只读」 at the foot of a course that cannot be edited here, so
    /// the missing 编辑 has a reason.
    var readOnlyNotice: String? = nil

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.schedulePalette) private var palette

    typealias HiddenCourse = ScheduleHiddenCourse

    @State private var preferring: String?
    @State private var preferError: String?
    @State private var restoring = false
    @State private var restoreError: String?
    @State private var showsFinished = false

    private struct Detail: Identifiable {
        let title: String
        let symbol: String
        let value: String
        var id: String { title }
    }

    private static func clean(_ value: String?) -> String? {
        guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else { return nil }
        return value
    }

    /// Rows without a value take no space.
    private var details: [Detail] {
        [("本次", "calendar.badge.clock", occurrenceNote),
         ("教室", "mappin.and.ellipse", ScheduleStyleTime.location(course.location)),
         ("老师", "person", Self.clean(course.teacher)),
         ("周次", "calendar", Self.clean(course.weeks)),
         ("备注", "text.alignleft", course.editableNote)]
            .compactMap { title, symbol, value in value.map { Detail(title: title, symbol: symbol, value: $0) } }
    }

    private var accent: Color {
        NativeScheduleThemeColor.accent(for: course.name, palette: palette, scheme: colorScheme)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header

                // The four titles are two characters each, so the values line up in a column.
                let rows = details
                if !rows.isEmpty {
                    Divider()
                    VStack(alignment: .leading, spacing: 14) {
                        ForEach(rows) { detail in
                            HStack(alignment: .firstTextBaseline, spacing: 16) {
                                Label {
                                    Text(detail.title)
                                } icon: {
                                    Image(systemName: detail.symbol)
                                        .foregroundStyle(accent)
                                        .frame(width: 18)
                                }
                                .font(.subheadline)
                                .foregroundStyle(.scheduleMeta)
                                .fixedSize()
                                Text(detail.value)
                                    .font(.body)
                                    .foregroundStyle(.primary)
                                    .textSelection(.enabled)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                }

                if let onRestore {
                    restoreButton(onRestore)
                }

                if let progress {
                    ScheduleCourseProgressCard(progress: progress, accent: accent)
                }

                if !hidden.isEmpty {
                    Divider()
                    hiddenSection
                }

                // The due and overdue wording is read again each minute, as NapTable's notes block.
                if !related.isEmpty {
                    Divider()
                    ScheduleMinuteTimeline { context in
                        agendaSection("这节课的日程", systemImage: "checklist", entries: related, now: context.date)
                    }
                }

                // What is listed under this meeting already is not listed twice.
                let laterHomework = homework.filter { due in !related.contains { $0.item.id == due.item.id } }
                let finished = finishedHomework.filter { done in !related.contains { $0.item.id == done.item.id } }
                if !laterHomework.isEmpty || !finished.isEmpty {
                    Divider()
                    ScheduleMinuteTimeline { context in
                        agendaSection("这门课的作业", systemImage: "square.and.pencil", entries: laterHomework,
                                      open: homework.filter { !$0.done }.count, finished: finished, now: context.date)
                    }
                }

                // One full-width button at the foot; a course with no 日程 shows
                // no empty section above it.
                if let onAddAgenda {
                    Button(action: onAddAgenda) {
                        Label("记一条日程", systemImage: "pencil.and.list.clipboard")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.large)
                    .tint(accent)
                }

                if course.orphaned {
                    Label("教务课表里已找不到这门课，请核对后保留或删除。", systemImage: "exclamationmark.triangle")
                        .font(.footnote)
                        .foregroundStyle(.orange)
                        .fixedSize(horizontal: false, vertical: true)
                } else if course.custom {
                    Label("自己添加或修改过的课程", systemImage: "pencil.line")
                        .font(.footnote)
                        .foregroundStyle(.scheduleMeta)
                }

                if onEdit == nil, let readOnlyNotice {
                    Label(readOnlyNotice, systemImage: "lock")
                        .font(.footnote)
                        .foregroundStyle(.scheduleMeta)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.top, 24)
            .padding(.bottom, 16)
            // The one detent is the content's height, given during the first
            // layout: the sheet comes up at its size instead of resizing after it
            // appears. Taller than the screen, the system caps it and the list scrolls.
            .background {
                GeometryReader { proxy in
                    Color.clear.presentationDetents([.height(ceil(proxy.size.height))])
                }
            }
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    /// 恢复原安排 under a cancelled meeting's details: one tap puts it back.
    private func restoreButton(_ action: @escaping () async throws -> Void) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                guard !restoring else { return }
                restoring = true
                restoreError = nil
                Task { @MainActor in
                    do { try await action() } catch { restoreError = error.localizedDescription }
                    restoring = false
                }
            } label: {
                Label("恢复原安排", systemImage: "arrow.uturn.backward")
                    .font(.subheadline.weight(.semibold))
                    .opacity(restoring ? 0 : 1)
                    .overlay { if restoring { ProgressView().controlSize(.small) } }
            }
            .buttonStyle(.bordered)
            .buttonBorderShape(.capsule)
            .tint(accent)
            .disabled(restoring)
            .accessibilityValue(restoring ? "正在保存" : "")
            if let restoreError {
                Text(restoreError)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    /// 同一时间还有: the courses this one covers, each with a way to bring it to the front.
    private var hiddenSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("同一时间还有")
                .font(.subheadline.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            ForEach(hidden) { item in
                HStack(spacing: 12) {
                    Capsule()
                        .fill(NativeScheduleThemeColor.accent(for: item.name, palette: palette, scheme: colorScheme))
                        .frame(width: 4)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.name)
                            .font(.body)
                        let line = [item.time, item.location].compactMap { $0 }.joined(separator: " · ")
                        if !line.isEmpty {
                            Text(line)
                                .font(.footnote)
                                .monospacedDigit()
                                .foregroundStyle(.scheduleMeta)
                        }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityElement(children: .combine)
                    if item.restoreDate != nil {
                        // A cancelled meeting behind this course: it can only be put back.
                        if let onRestoreHidden {
                            Button {
                                prefer(item, with: onRestoreHidden)
                            } label: {
                                Text("恢复原安排")
                                    .opacity(preferring == item.id ? 0 : 1)
                                    .overlay { if preferring == item.id { ProgressView().controlSize(.small) } }
                                    .fixedSize(horizontal: true, vertical: false)
                            }
                            .buttonStyle(.bordered)
                            .buttonBorderShape(.capsule)
                            .controlSize(.small)
                            .tint(.green)
                            .accessibilityLabel("恢复\(item.name)的原安排")
                            .accessibilityValue(preferring == item.id ? "正在保存" : "")
                        }
                    } else if let onPrefer {
                        Button {
                            prefer(item, with: onPrefer)
                        } label: {
                            Text("优先显示")
                                .opacity(preferring == item.id ? 0 : 1)
                                .overlay { if preferring == item.id { ProgressView().controlSize(.small) } }
                                .fixedSize(horizontal: true, vertical: false)
                        }
                        .buttonStyle(.bordered)
                        .buttonBorderShape(.capsule)
                        .controlSize(.small)
                        // The timetable's own colour, the same on every row, so it
                        // never clashes with the bar of the course beside it.
                        .tint(ScheduleThemeTextStyle())
                        .accessibilityLabel("优先显示\(item.name)")
                        .accessibilityValue(preferring == item.id ? "正在保存" : "")
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            if let preferError {
                Text(preferError)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func prefer(_ item: HiddenCourse, with action: @escaping (HiddenCourse) async throws -> Void) {
        guard preferring == nil else { return }
        preferring = item.id
        preferError = nil
        Task { @MainActor in
            // On success the sheet closes with the spinner still on the row;
            // resetting it first would flash the label back for a frame.
            do {
                try await action(item)
            } catch {
                preferring = nil
                preferError = error.localizedDescription
            }
        }
    }

    private var metaColor: Color { Color.primary.opacity(colorScheme == .dark ? 0.74 : 0.66) }

    /// NapTable's overdue red: darker in light mode, lifted in dark, 4.5:1 on the card either way.
    private var overdueColor: Color {
        colorScheme == .dark ? Color(red: 1, green: 0x68 / 255, blue: 0x6D / 255)
            : Color(red: 0xB3 / 255, green: 0x26 / 255, blue: 0x2D / 255)
    }

    /// 这节课的日程 (homework due, an exam, a note to self) or 这门课的作业, NapTable's notes block:
    /// a headline with what is still open at the trailing edge, the items in one card, and the
    /// finished homework folded under 「已完成 · N」.
    private func agendaSection(_ title: String, systemImage: String, entries: [NativeAgendaOccurrence], open: Int? = nil,
                               finished: [NativeAgendaOccurrence] = [], now: Date) -> some View {
        let open = open ?? entries.filter { !$0.done }.count
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Label(title, systemImage: systemImage)
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                Text(open > 0 ? "\(open) 项待办" : "全部已完成")
                    .font(.caption)
                    .foregroundStyle(metaColor)
            }
            if !entries.isEmpty {
                agendaList(entries, now: now)
            }
            if !finished.isEmpty {
                // A plain binding and no animation: the fold and the sheet's fitted height
                // change in the same frame, as in NapTable.
                DisclosureGroup(isExpanded: $showsFinished) {
                    agendaList(finished, now: now)
                } label: {
                    Label("已完成 · \(finished.count)", systemImage: "checkmark.circle")
                        .font(.subheadline)
                        .foregroundStyle(metaColor)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                }
                .tint(accent)
                .transaction {
                    $0.animation = nil
                    $0.disablesAnimations = true
                }
            }
        }
    }

    /// One card of rows split by dividers inset past the tick, as NapTable's course notes.
    private func agendaList(_ entries: [NativeAgendaOccurrence], now: Date) -> some View {
        VStack(spacing: 0) {
            ForEach(entries) { entry in
                if entry.id != entries.first?.id {
                    Divider().padding(.leading, 52)
                }
                agendaRow(entry, now: now)
            }
        }
        .background(accent.opacity(colorScheme == .dark ? 0.12 : 0.10),
                    in: RoundedRectangle(cornerRadius: Self.sectionCorner, style: .continuous))
    }

    /// NapTable's section corner: the system's grouped sections grew to about 26pt in iOS 26.
    private static var sectionCorner: CGFloat {
        if #available(iOS 26.0, *) { return 26 }
        return 16
    }

    /// The tick (its own button), the title, 「截止 · 今天 18:00」 with 「 · 已逾期」 in red once
    /// past, a line of the note, and a chevron: the rest of the row opens the item.
    private func agendaRow(_ entry: NativeAgendaOccurrence, now: Date) -> some View {
        let due = NativeAgendaRules.dueLine(entry, now: now)
        let note = entry.item.note.trimmingCharacters(in: .whitespacesAndNewlines)
        return HStack(alignment: .top, spacing: 10) {
            Button { onToggleAgenda?(entry) } label: {
                Image(systemName: entry.done ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 20))
                    .foregroundStyle(entry.done ? accent : Color.secondary)
                    .frame(width: 28, height: 28)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(entry.done ? "\(entry.item.title)，已完成" : "完成\(entry.item.title)")
            Button { onOpenAgenda?(entry) } label: {
                HStack(alignment: .top, spacing: 10) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(entry.item.title)
                            .font(.subheadline.weight(entry.done ? .regular : .semibold))
                            .strikethrough(entry.done)
                            .foregroundStyle(entry.done ? metaColor : Color.primary)
                            .lineLimit(2)
                        Text(due.text)
                            .font(.caption)
                            .monospacedDigit()
                            .foregroundStyle(due.overdue ? overdueColor : metaColor)
                            .fixedSize(horizontal: false, vertical: true)
                        if !note.isEmpty {
                            Text(note)
                                .font(.footnote)
                                .foregroundStyle(metaColor)
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.right")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.tertiary)
                        .padding(.top, 7)
                        .accessibilityHidden(true)
                }
                .multilineTextAlignment(.leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(agendaAccessibilityLabel(entry, due: due.text, now: now))
            .accessibilityHint(NativeExamRules.isExam(entry.item.id) ? "查看考试详情" : "打开日程详情")
        }
        .padding(14)
    }

    /// The title, the time line, then how far off it is (「还有 2 天」, 「逾期 3 小时」) and the note.
    private func agendaAccessibilityLabel(_ entry: NativeAgendaOccurrence, due: String, now: Date) -> String {
        var parts = [entry.item.title, entry.done ? "已完成" : "未完成", due]
        if !entry.done, let remaining = NativeAgendaRules.remainingText(entry.item, on: entry.date, now: now) {
            parts.append(remaining)
        }
        let note = entry.item.note.trimmingCharacters(in: .whitespacesAndNewlines)
        if !note.isEmpty { parts.append(note) }
        return parts.joined(separator: "，")
    }

    private var header: some View {
        HStack(alignment: .top, spacing: 12) {
            // The course-colour bar matches the card on the timetable.
            Capsule()
                .fill(accent)
                .frame(width: 4)
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 6) {
                if let ownerTitle {
                    Text(ownerTitle)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.scheduleMeta)
                }
                Text(course.name)
                    .strikethrough(cancelled)
                    .font(.title2.weight(.bold))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                if let schedule {
                    Label(schedule, systemImage: "clock")
                        .font(.subheadline)
                        .monospacedDigit()
                        .foregroundStyle(.scheduleMeta)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            // The name and its time can both be copied.
            .textSelection(.enabled)
            .frame(maxWidth: .infinity, alignment: .leading)

            if let onEdit {
                Button(action: onEdit) {
                    Label("编辑", systemImage: "square.and.pencil")
                        .labelStyle(.titleAndIcon)
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 7)
                        .background(.themeTint(colorScheme == .dark ? 0.2 : 0.1), in: Capsule())
                }
                .buttonStyle(.plain)
                .foregroundStyle(.themeText)
                .accessibilityLabel("编辑课程")
            }
        }
        // The bar is as tall as the name and time lines beside it.
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// A course covered by the one on show in the quick look.
struct ScheduleHiddenCourse: Identifiable {
    let name: String
    /// 「第 3–4 节 · 10:00–11:40」.
    let time: String?
    let location: String?
    /// For a cancelled meeting behind the course: the keys and date 恢复原安排 puts back.
    var restoreKeys: [String] = []
    var restoreDate: String? = nil
    var id: String { [name, time ?? "", location ?? "", restoreDate ?? ""].joined(separator: "|") }
}

/// How many of a course's periods this term are over.
enum ScheduleCourseTermProgress: Equatable {
    case loading
    case counted(finished: Int, total: Int)
    case unavailable

    /// The count at `now`. Each period counts from its own bell, so a class
    /// over two periods is one period further at its break.
    static func of(_ timeline: ScheduleCoursePeriodTimeline, at now: Date = Date()) -> Self {
        .counted(finished: timeline.finished(at: now), total: timeline.ends.count)
    }
}

/// 本学期课时: the share of the term's periods of this course already taught.
@available(iOS 17.0, *)
private struct ScheduleCourseProgressCard: View {
    let progress: ScheduleCourseTermProgress
    let accent: Color

    @Environment(\.colorScheme) private var colorScheme

    private var counted: (finished: Int, total: Int)? {
        if case .counted(let finished, let total) = progress { return (finished, total) }
        return nil
    }

    var body: some View {
        let percentage = counted.flatMap { $0.total > 0 ? $0.finished * 100 / $0.total : nil }
        let fraction = counted.map { $0.total > 0 ? Double($0.finished) / Double($0.total) : 0 } ?? 0
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                HStack(spacing: 6) {
                    Image(systemName: "chart.bar.xaxis").foregroundStyle(accent)
                        .accessibilityHidden(true)
                    Text("本学期课时").font(.subheadline.weight(.semibold))
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Text("\(percentage ?? 0)%")
                    .font(.system(.title3, design: .rounded).weight(.bold))
                    .monospacedDigit()
                    .fixedSize()
                    .opacity(percentage == nil ? 0 : 1)
                    .accessibilityHidden(percentage == nil)
            }
            GeometryReader { proxy in
                Capsule().fill(.quaternary)
                    .overlay(alignment: .leading) {
                        Capsule().fill(accent).frame(width: proxy.size.width * fraction)
                    }
            }
            .frame(height: 6)
            .accessibilityHidden(true)
            if let counted, counted.total > 0 {
                Text("已上 \(counted.finished) / \(counted.total) 节")
                    .monospacedDigit()
                    .font(.footnote)
                    .foregroundStyle(.scheduleMeta)
            } else {
                Text(counted != nil ? "本学期没有排课" : progress == .loading ? "正在统计课时…" : "暂时无法统计课时")
                    .font(.footnote)
                    .foregroundStyle(.scheduleMeta)
            }
        }
        .padding(14)
        .background(accent.opacity(colorScheme == .dark ? 0.14 : 0.08),
                    in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("schedule.course.progress")
    }
}
