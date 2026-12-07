import SwiftUI
import WidgetKit

/// Things a student can put within reach outside the app: the timetable and
/// 日程 widgets, and the Control Center's 「课表」.
enum HomePlacement: String, CaseIterable, Identifiable {
    case widget, agendaWidget, control

    var id: Self { self }

    /// The control needs iOS 18 to be added, and to be asked about.
    static var available: [HomePlacement] {
        if #available(iOS 18.0, *) { return allCases }
        return [.widget, .agendaWidget]
    }

    var tipTitle: String {
        switch self {
        case .widget: "把课表放到主屏幕"
        case .agendaWidget: "把日程放到主屏幕"
        case .control: "在控制中心打开课表"
        }
    }

    var tipDetail: String {
        switch self {
        case .widget: "下一节课在哪上，回到桌面就能看到。"
        case .agendaWidget: "在主屏幕看待办，做完就勾掉。"
        case .control: "从屏幕右上角下滑，一下打开课表。"
        }
    }

    var listTitle: String {
        switch self {
        case .widget: "课表小组件"
        case .agendaWidget: "日程小组件"
        case .control: "控制中心「课表」"
        }
    }

    /// Asked of the system each time; nothing about it is stored.
    @MainActor func isAdded() async throws -> Bool {
        switch self {
        case .widget, .agendaWidget:
            let widgets = try await withCheckedThrowingContinuation { continuation in
                WidgetCenter.shared.getCurrentConfigurations { continuation.resume(with: $0) }
            }
            let kinds = self == .widget ? Self.scheduleWidgetKinds : [AgendaWidgetSnapshot.widgetKind]
            return widgets.contains { kinds.contains($0.kind) }
        case .control:
            guard #available(iOS 18.0, *) else { return false }
            let controls = try await ControlCenter.shared.currentControls()
            return controls.contains { $0.kind == "cn.cputime.control.schedule" }
        }
    }

    private static let scheduleWidgetKinds: Set<String> = [
        AppWidgetConfiguration.overviewKind, AppWidgetConfiguration.upcomingKind,
        AppWidgetConfiguration.todayKind, AppWidgetConfiguration.twoDayKind, AppWidgetConfiguration.weekKind,
    ]
}

/// When to mention, once in a while, that the timetable or 日程 can sit on
/// the home screen.
///
/// Only when the student keeps doing the same thing: the third time the
/// timetable comes to the front in one day, or the second 日程 created in
/// the app. Every tip shares a three-day cooldown and shows at most three
/// times. The counts stay on this device.
enum HomePlacementTips {
    static let maxShows = 3
    static let cooldown: TimeInterval = 3 * 24 * 60 * 60

    static func threshold(_ placement: HomePlacement) -> Int {
        switch placement {
        case .widget: 3
        case .agendaWidget, .control: 2
        }
    }

    /// The timetable came to the front. Counted per day, starting again after midnight.
    static func recordScheduleOpen(defaults: UserDefaults = .standard, now: Date = Date(),
                                   calendar: Calendar = .current) {
        let day = calendar.startOfDay(for: now).timeIntervalSinceReferenceDate
        if defaults.double(forKey: Key.openDay) != day {
            defaults.set(day, forKey: Key.openDay)
            defaults.set(0, forKey: Key.signal(.widget))
        }
        increment(.widget, defaults: defaults)
    }

    /// A new 日程 was saved in the app.
    static func recordAgendaCreated(defaults: UserDefaults = .standard) {
        increment(.agendaWidget, defaults: defaults)
    }

    /// Leaves out whether it is already added: that is asked of the system afterwards.
    static func isDue(_ placement: HomePlacement, defaults: UserDefaults = .standard, now: Date = Date()) -> Bool {
        guard defaults.integer(forKey: Key.shows(placement)) < maxShows,
              defaults.integer(forKey: Key.signal(placement)) >= threshold(placement) else { return false }
        guard let last = defaults.object(forKey: Key.lastShown) as? Date else { return true }
        return now.timeIntervalSince(last) >= cooldown
    }

    /// The tip seen fewest times first; ties keep the page's order.
    static func duePlacements(_ placements: [HomePlacement], defaults: UserDefaults = .standard,
                              now: Date = Date()) -> [HomePlacement] {
        placements.filter { isDue($0, defaults: defaults, now: now) }
            .sorted { defaults.integer(forKey: Key.shows($0)) < defaults.integer(forKey: Key.shows($1)) }
    }

    /// Called when a tip really appears: counts it and starts everyone's cooldown.
    static func markShown(_ placement: HomePlacement, defaults: UserDefaults = .standard, now: Date = Date()) {
        defaults.set(defaults.integer(forKey: Key.shows(placement)) + 1, forKey: Key.shows(placement))
        defaults.set(now, forKey: Key.lastShown)
        // It has to be earned again, so it does not pop up the moment the cooldown ends.
        if placement != .widget { defaults.set(0, forKey: Key.signal(placement)) }
    }

    private static func increment(_ placement: HomePlacement, defaults: UserDefaults) {
        defaults.set(defaults.integer(forKey: Key.signal(placement)) + 1, forKey: Key.signal(placement))
    }

    private enum Key {
        static let lastShown = "placementTips.lastShown"
        static let openDay = "placementTips.widget.openDay"
        static func signal(_ placement: HomePlacement) -> String { "placementTips.\(placement.rawValue).signal" }
        static func shows(_ placement: HomePlacement) -> String { "placementTips.\(placement.rawValue).shows" }
    }
}

// MARK: Tip card

@available(iOS 17.0, *)
struct HomePlacementGlyph: View {
    let placement: HomePlacement
    var size: CGFloat = 44

    var body: some View {
        Image(systemName: placement == .control ? "switch.2" : "widget.small.badge.plus")
            .font(.system(size: size * 0.48, weight: .semibold))
            .foregroundStyle(Color.cpuBrand)
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

@available(iOS 17.0, *)
struct HomePlacementTipCard: View {
    let placement: HomePlacement
    let open: () -> Void
    let close: () -> Void
    private let shape = RoundedRectangle(cornerRadius: 26, style: .continuous)

    var body: some View {
        HStack(spacing: 12) {
            Button(action: open) {
                HStack(spacing: 12) {
                    HomePlacementGlyph(placement: placement)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(placement.tipTitle)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)
                        Text(placement.tipDetail)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.vertical, 12)
                .padding(.leading, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("查看添加方法")

            Button(action: close) {
                Image(systemName: "xmark")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(.secondary)
                    .frame(width: 24, height: 24)
                    .background(.primary.opacity(0.07), in: Circle())
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("关闭提示")
            .padding(.trailing, 4)
        }
        .background { surface }
        .accessibilityIdentifier("placement-tip-\(placement.rawValue)")
    }

    /// A solid surface rather than glass, so the course blocks under it do
    /// not show through the text; a thin edge and soft shadows lift it.
    private var surface: some View {
        shape.fill(Color(uiColor: .tertiarySystemGroupedBackground))
            .overlay { shape.strokeBorder(Color(uiColor: .separator).opacity(0.18), lineWidth: 0.7) }
            .shadow(color: .black.opacity(0.10), radius: 18, y: 8)
            .shadow(color: .black.opacity(0.05), radius: 2, y: 1)
    }
}

// MARK: When it shows

@available(iOS 17.0, *)
private struct HomePlacementTipHost: ViewModifier {
    let placements: [HomePlacement]
    let isActive: Bool
    let horizontalInset: CGFloat
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var visibleTip: HomePlacement?
    @State private var guide: HomePlacement?

    private var canShow: Bool { isActive && scenePhase == .active && guide == nil }

    func body(content: Content) -> some View {
        content
            .overlay(alignment: .bottom) {
                if let placement = visibleTip {
                    HomePlacementTipCard(placement: placement,
                                         open: { hide(); guide = placement },
                                         close: hide)
                        .frame(maxWidth: 480)
                        .padding(.horizontal, horizontalInset)
                        .padding(.bottom, 24)
                        .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                }
            }
            // The timetable coming to the front is what the widget tip counts.
            .onChange(of: isActive && scenePhase == .active, initial: true) { _, front in
                if front, placements.contains(.widget) { HomePlacementTips.recordScheduleOpen() }
            }
            .task(id: canShow) {
                guard canShow else { return hide() }
                // Let the page settle first, clear of launch and tab-switch animations.
                do { try await Task.sleep(for: .seconds(1.2)) } catch { return }
                let placements = placements.filter(HomePlacement.available.contains)
                for placement in HomePlacementTips.duePlacements(placements) {
                    let isAdded = try? await placement.isAdded()
                    guard !Task.isCancelled else { return }
                    guard isAdded == false, HomePlacementTips.isDue(placement) else { continue }
                    HomePlacementTips.markShown(placement)
                    withAnimation(reduceMotion ? .easeInOut(duration: 0.2) : .smooth(duration: 0.45)) {
                        visibleTip = placement
                    }
                    return
                }
            }
            .sheet(item: $guide) { HomePlacementGuide(placement: $0) }
    }

    private func hide() {
        guard visibleTip != nil else { return }
        withAnimation(reduceMotion ? .easeInOut(duration: 0.2) : .smooth(duration: 0.3)) { visibleTip = nil }
    }
}

@available(iOS 17.0, *)
extension View {
    /// The 放到手边 tip at the bottom of a page; `horizontalInset` lines it up
    /// with the page's content.
    func homePlacementTips(_ placements: [HomePlacement], isActive: Bool, horizontalInset: CGFloat) -> some View {
        modifier(HomePlacementTipHost(placements: placements, isActive: isActive, horizontalInset: horizontalInset))
    }
}

// MARK: How to add

@available(iOS 17.0, *)
struct HomePlacementGuide: View {
    let placement: HomePlacement
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    Text(placement.tipDetail)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    VStack(alignment: .leading, spacing: 20) {
                        ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                            HomePlacementStepRow(number: index + 1, title: step.0, detail: step.1)
                        }
                    }
                }
                .padding(22)
                .frame(maxWidth: 570, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .navigationTitle(placement.tipTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭", systemImage: "xmark") { dismiss() }
                }
            }
        }
        .tint(.cpuBrand)
    }

    private var steps: [(String, String)] {
        switch placement {
        case .widget, .agendaWidget:
            let add: String
            if #available(iOS 18.0, *) {
                add = "轻点屏幕顶部的「编辑」，再选「添加小组件」。"
            } else {
                add = "轻点屏幕顶部的「＋」，打开小组件列表。"
            }
            let selection = placement == .widget ? "课表小组件" : "日程小组件"
            return [
                ("长按主屏幕空白处", "回到主屏幕，长按空白处，直到 App 图标开始抖动。"),
                ("找到药大拾间", add + "搜索「药大拾间」。"),
                ("选好尺寸，添加到桌面", "左右滑动，选择\(selection)及尺寸，轻点「添加小组件」，再轻点「完成」。"),
            ]
        case .control:
            return [
                ("打开控制中心", "从屏幕右上角向下轻扫。"),
                ("添加控制", "轻点左上角的「＋」，再选「添加控制」。"),
                ("找到药大拾间", "搜索「药大拾间」，轻点「课表」，再轻点空白处完成。"),
            ]
        }
    }
}

@available(iOS 17.0, *)
private struct HomePlacementStepRow: View {
    let number: Int
    let title: String
    let detail: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(number.formatted())
                .font(.subheadline.weight(.semibold).monospacedDigit())
                .foregroundStyle(Color.cpuBrand)
                .frame(width: 28, height: 28)
                .background(Color.cpuBrand.opacity(0.12), in: Circle())
                .environment(\.dynamicTypeSize, .medium)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                Text(title).font(.headline)
                Text(detail).font(.subheadline).foregroundStyle(.secondary)
                    .lineSpacing(3)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: 设备与设置 → 放到手边

@available(iOS 17.0, *)
struct HomePlacementsView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var added: Set<HomePlacement> = []
    @State private var guide: HomePlacement?

    var body: some View {
        List {
            Section {
                ForEach(HomePlacement.available) { placement in
                    Button { guide = placement } label: {
                        HStack(spacing: 14) {
                            HomePlacementGlyph(placement: placement, size: 40)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(placement.listTitle).foregroundStyle(.primary)
                                Text(placement.tipDetail)
                                    .font(.footnote).foregroundStyle(.secondary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            if added.contains(placement) {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(Color.cpuBrand)
                                    .accessibilityLabel("已添加")
                            }
                        }
                        .padding(.vertical, 4)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("placement-row-\(placement.rawValue)")
                }
            }
        }
        .navigationTitle("放到手边")
        .navigationBarTitleDisplayMode(.inline)
        // Asked again on coming back, so a widget added meanwhile gets its tick.
        .task(id: scenePhase == .active && guide == nil) {
            guard scenePhase == .active, guide == nil else { return }
            var result: Set<HomePlacement> = []
            for placement in HomePlacement.available where (try? await placement.isAdded()) == true {
                result.insert(placement)
            }
            added = result
        }
        .sheet(item: $guide) { HomePlacementGuide(placement: $0) }
    }
}
