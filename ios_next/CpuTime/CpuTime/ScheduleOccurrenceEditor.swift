import SwiftUI

/// The meeting 调整这一次 works on.
struct NativeOccurrenceEditorContext: Identifiable {
    let course: NativeScheduleCourse
    /// The course's edit keys; every row of a merged course moves together.
    let keys: [String]
    /// "yyyy-MM-dd", the meeting as planned.
    let date: String
    /// Periods it is drawn on now (moved or not).
    let startSlot: Int
    let endSlot: Int
    /// The change already saved for it, when it was moved before.
    let existing: NativeScheduleOccurrenceChange?
    /// Its planned periods, before any change.
    let original: (Int, Int)?

    var id: String { "\(keys.sorted().joined(separator: ","))@\(date)" }
}

enum NativeOccurrenceText {
    static let zone = TimeZone(identifier: "Asia/Shanghai") ?? .current

    static func parse(_ value: String) -> Date? {
        let parts = value.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }

    static func string(_ date: Date) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    /// "11月12日 周四".
    static func date(_ value: String) -> String {
        guard let date = parse(value) else { return value }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = calendar.dateComponents([.month, .day, .weekday], from: date)
        let names = ["日", "一", "二", "三", "四", "五", "六"]
        let weekday = names[((parts.weekday ?? 1) - 1) % 7]
        return "\(parts.month ?? 0)月\(parts.day ?? 0)日 周\(weekday)"
    }

    static func slots(_ start: Int, _ end: Int) -> String {
        start == end ? "第 \(start) 节" : "第 \(start)–\(end) 节"
    }
}

/// 调整这一次: another date, other periods or another room for one meeting.
/// The rest of the semester is untouched; 恢复原安排 takes the change away.
@available(iOS 17.0, *)
struct NativeOccurrenceEditorSheet: View {
    let context: NativeOccurrenceEditorContext
    let calendar: NativeScheduleCalendar?
    let slots: [ScheduleSlot]
    /// The other courses on a date, for the clash line.
    let coursesOn: (String) -> [NativeScheduleCourseBlock]
    let save: (@escaping (String) -> NativeScheduleOccurrenceChange) async throws -> Void
    let restore: (() async throws -> Void)?

    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.schedulePalette) private var palette
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var target: Date
    @State private var start: Int
    @State private var end: Int
    /// The first period was just picked; the next tap picks the last.
    @State private var extending = false
    @State private var location: String
    @State private var note: String
    @State private var saving = false
    @State private var confirmingClash = false
    @State private var showingClashes = false
    @State private var error: String?
    /// What the sheet opened with. 保存 stays off until something differs from
    /// it, so reopening a moved meeting does not resave the same change.
    private let initialDate: String
    private let initialLocation: String
    private let initialNote: String

    init(context: NativeOccurrenceEditorContext, calendar: NativeScheduleCalendar?, slots: [ScheduleSlot],
         coursesOn: @escaping (String) -> [NativeScheduleCourseBlock],
         save: @escaping (@escaping (String) -> NativeScheduleOccurrenceChange) async throws -> Void,
         restore: (() async throws -> Void)?) {
        self.context = context
        self.calendar = calendar
        self.slots = slots
        self.coursesOn = coursesOn
        self.save = save
        self.restore = restore
        let existing = context.existing
        _target = State(initialValue: NativeOccurrenceText.parse(existing?.toDate ?? context.date) ?? .now)
        _start = State(initialValue: context.startSlot)
        _end = State(initialValue: context.endSlot)
        let location = existing?.location ?? context.course.location ?? ""
        let note = existing?.note ?? ""
        _location = State(initialValue: location)
        _note = State(initialValue: note)
        initialDate = existing?.toDate ?? context.date
        initialLocation = location.trimmingCharacters(in: .whitespacesAndNewlines)
        initialNote = note.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var targetDate: String { NativeOccurrenceText.string(target) }
    private var original: (Int, Int) { context.original ?? (context.startSlot, context.endSlot) }
    private var accent: Color {
        NativeScheduleThemeColor.accent(for: context.course.name, palette: palette, scheme: colorScheme)
    }

    private var termRange: ClosedRange<Date>? {
        let days = (calendar?.weeks ?? []).flatMap(\.days).compactMap(NativeOccurrenceText.parse)
        guard let first = days.min(), let last = days.max() else { return nil }
        return first...last
    }

    /// Why the chosen date cannot take the meeting, if it cannot.
    private var dateProblem: String? {
        guard let calendar else { return nil }
        guard calendar.weeks.contains(where: { $0.days.contains(targetDate) }) else { return "这一天不在本学期内" }
        if let adjustment = calendar.adjustments.first(where: { $0.date == targetDate }) {
            return adjustment.kind == "off" ? "这一天放假，课表上不会显示这节课" : "这一天是调休补课日，暂时不能把课调到这天"
        }
        return nil
    }

    private var clashes: [String] {
        coursesOn(targetDate).filter { $0.courseStartSlot <= end && start <= $0.courseEndSlot }
            .map(\.course.name).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
    }

    private var trimmedLocation: String { location.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var changed: Bool {
        targetDate != initialDate || (start, end) != (context.startSlot, context.endSlot)
            || trimmedLocation != initialLocation || note.trimmingCharacters(in: .whitespacesAndNewlines) != initialNote
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    header
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                } footer: {
                    Text("只改这一次，其他周照常上课。")
                }

                Section {
                    Group {
                        if let range = termRange {
                            DatePicker("日期", selection: $target, in: range, displayedComponents: .date)
                        } else {
                            DatePicker("日期", selection: $target, displayedComponents: .date)
                        }
                    }
                    .environment(\.locale, Locale(identifier: "zh_CN"))
                    .environment(\.timeZone, NativeOccurrenceText.zone)
                    if let dateProblem {
                        Label(dateProblem, systemImage: "exclamationmark.triangle.fill")
                            .font(.footnote)
                            .foregroundStyle(.orange)
                    }
                } header: {
                    destinationHeader
                }

                Section {
                    slotPicker
                        .listRowInsets(EdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12))
                } header: {
                    HStack {
                        Text("节次")
                        Spacer()
                        Text(timeText).textCase(nil).monospacedDigit()
                    }
                } footer: {
                    Text(extending ? "再点一下结束的节次；只上一节就点同一个。" : "先点开始的节次，再点结束的节次。")
                }

                Section("教室") {
                    TextField("上课地点", text: $location)
                }

                Section {
                    TextField("例如：改为线上，腾讯会议号见群", text: $note, axis: .vertical)
                        .lineLimit(1...3)
                } header: {
                    Text("备注")
                }

                if let restore {
                    Section {
                        Button(role: .destructive) {
                            run { try await restore() }
                        } label: {
                            Label("恢复原安排", systemImage: "arrow.uturn.backward")
                        }
                    }
                }
            }
            // Nothing in the form reacts while a save is under way.
            .allowsHitTesting(!saving)
            .navigationTitle("调整这一次")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { dismiss() } label: { Label("取消", systemImage: "xmark") }
                        .scheduleDismissButtonStyle()
                        .disabled(saving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    // The checkmark stays in place while saving, only disabled,
                    // so the toolbar does not change under the closing sheet.
                    Button {
                        // A clash is allowed (two half-term courses do share
                        // a period), but only on a second, deliberate tap.
                        if clashes.isEmpty { saveChange() } else { confirmingClash = true }
                    } label: {
                        Label("保存", systemImage: "checkmark")
                    }
                    .scheduleSaveButtonStyle()
                    .disabled(saving || !changed || dateProblem != nil)
                }
            }
            .interactiveDismissDisabled(saving)
            .confirmationDialog("与其他课程时间重叠", isPresented: $confirmingClash, titleVisibility: .visible) {
                Button("仍然保存") { saveChange() }
                Button("取消", role: .cancel) {}
            } message: {
                Text("这个时间还有「\(clashes.joined(separator: "」「"))」。")
            }
            // A failure is an alert rather than a row added at the foot of the
            // form, which may be below the fold.
            .alert("未能保存", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("好", role: .cancel) { error = nil }
            } message: {
                Text(error ?? "")
            }
        }
        .tint(.cpuBrand)
    }

    /// 「改到」 with the clash status at its trailing edge. The status is always
    /// laid out and only hidden when nothing clashes, so the form keeps its
    /// height while periods are tapped; a tap lists the courses.
    private var destinationHeader: some View {
        let clashes = clashes
        let status = Label("与 \(clashes.count) 门课重叠", systemImage: "exclamationmark.triangle")
            .textCase(nil)
            .multilineTextAlignment(.trailing)
            .foregroundStyle(Self.clashColor)
        return HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text("改到")
            Spacer(minLength: 0)
            // The header is as tall as its text; the button's 44pt target hangs over it.
            status.hidden().accessibilityHidden(true)
                .overlay {
                    if !clashes.isEmpty {
                        Button { showingClashes = true } label: {
                            status.frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("查看重叠课程")
                    }
                }
        }
        .alert("与其他课程时间重叠", isPresented: $showingClashes) {
            Button("关闭", role: .cancel) {}
        } message: {
            Text(clashes.joined(separator: "\n"))
        }
    }

    /// A dark amber that reads on the grouped background, lighter in dark mode.
    private static let clashColor = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0xFF / 255, green: 0xC1 / 255, blue: 0x76 / 255, alpha: 1)
            : UIColor(red: 0x91 / 255, green: 0x53 / 255, blue: 0x08 / 255, alpha: 1)
    })

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                RoundedRectangle(cornerRadius: 2).fill(accent).frame(width: 4, height: 26)
                Text(context.course.name)
                    .font(.title2.weight(.bold))
                    .lineLimit(2)
            }
            HStack(spacing: 6) {
                Image(systemName: "calendar")
                Text("原定 \(NativeOccurrenceText.date(context.date)) · \(NativeOccurrenceText.slots(original.0, original.1))"
                     + (clockText(original.0, original.1).map { " · \($0)" } ?? "")
                     + (context.course.location?.trimmedNonEmpty.map { " · \(ScheduleClassroom.only($0))" } ?? ""))
            }
            .font(.subheadline.monospacedDigit())
            .foregroundStyle(.secondary)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: Capsule())
        }
        .padding(.horizontal, 4)
    }

    private var timeText: String { clockText(start, end) ?? "" }

    /// "08:00–09:50" from the start of the first period to the end of the last.
    private func clockText(_ start: Int, _ end: Int) -> String? {
        let first = slots.first { $0.number == start }?.start ?? ""
        let last = slots.first { $0.number == end }?.end ?? ""
        return first.isEmpty || last.isEmpty ? nil : "\(first)–\(last)"
    }

    private var slotPicker: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
            ForEach(slots, id: \.number) { slot in
                let selected = (start...end).contains(slot.number)
                let wasOriginal = (original.0...original.1).contains(slot.number)
                Button {
                    pick(slot.number)
                } label: {
                    VStack(spacing: 2) {
                        Text("\(slot.number)")
                            .font(.headline.monospacedDigit())
                        Text(slot.start)
                            .font(.caption2.monospacedDigit())
                            .opacity(0.75)
                    }
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .foregroundStyle(selected ? Color.white : Color.primary)
                    .background {
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .fill(selected ? AnyShapeStyle(accent.gradient) : AnyShapeStyle(Color(uiColor: .tertiarySystemFill)))
                    }
                    .overlay {
                        if wasOriginal && !selected {
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .strokeBorder(accent.opacity(0.6), style: StrokeStyle(lineWidth: 1.2, dash: [4, 3]))
                        }
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("第 \(slot.number) 节，\(slot.start)")
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: start)
        .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: end)
    }

    private func pick(_ number: Int) {
        if extending, number >= start {
            end = number
            extending = false
        } else {
            start = number
            end = number
            extending = true
        }
    }

    private func saveChange() {
        let date = context.date
        let toDate = targetDate == date ? nil : targetDate
        let moved = (start, end) != original
        let room = trimmedLocation != (context.course.location ?? "") && !trimmedLocation.isEmpty ? trimmedLocation : nil
        let remark = note.trimmingCharacters(in: .whitespacesAndNewlines)
        run {
            try await save { key in
                NativeScheduleOccurrenceChange(
                    key: key, date: date, toDate: toDate,
                    startSlot: moved || toDate != nil ? start : nil, endSlot: moved || toDate != nil ? end : nil,
                    location: room, note: remark.isEmpty ? nil : remark
                )
            }
        }
    }

    private func run(_ work: @escaping () async throws -> Void) {
        saving = true
        error = nil
        Task { @MainActor in
            do {
                try await work()
                // `saving` stays on: the sheet is going away, and turning it
                // off would flash the form back to life during the dismissal.
                dismiss()
            } catch {
                self.error = error.localizedDescription
                saving = false
            }
        }
    }
}
