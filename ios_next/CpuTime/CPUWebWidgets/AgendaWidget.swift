import AppIntents
import SwiftUI
import WidgetKit

// The 日程 widget, after NapTable's sticky-note widget: the open to-dos and the
// coming fortnight of 日程, ticked off right on the widget. Data and rules are
// in AgendaWidgetSnapshot.swift; the app side is NativeAgendaWidgetBridge.
// Like ScheduleWidgetViews.swift, the app's Debug build compiles this file for
// the widget gallery.

// MARK: - Configuration

@available(iOS 17.0, *)
enum AgendaWidgetScopeOption: String, AppEnum {
    case all, todos, events

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "显示范围"
    static let caseDisplayRepresentations: [Self: DisplayRepresentation] = [
        .all: "全部日程",
        .todos: "只看待办",
        .events: "只看有时间的日程",
    ]
}

@available(iOS 17.0, *)
struct AgendaWidgetFilter: Equatable, Sendable {
    var scope: AgendaWidgetScopeOption = .all
    var showsUndated = true

    func apply(_ entries: [AgendaWidgetRules.Entry]) -> [AgendaWidgetRules.Entry] {
        entries.filter { entry in
            if !showsUndated && entry.group == .undated { return false }
            switch scope {
            case .all: return true
            case .todos: return entry.item.todo
            case .events: return !entry.item.start.isEmpty
            }
        }
    }
}

@available(iOS 17.0, *)
struct AgendaWidgetIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "日程"
    static let description = IntentDescription("选择小组件显示哪些日程。")

    @Parameter(title: "显示范围", default: .all)
    var scope: AgendaWidgetScopeOption

    @Parameter(title: "显示没有日期的待办", default: true)
    var showsUndated: Bool

    init() {}

    var filter: AgendaWidgetFilter { AgendaWidgetFilter(scope: scope, showsUndated: showsUndated) }
}

/// The check circle on the widget. It runs in the widget extension: the tick
/// is kept in the App Group and shown at once, and the app saves it through
/// its signed-in page the next time it is open (`NativeAgendaWidgetBridge`).
@available(iOS 17.0, *)
struct CompleteAgendaIntent: AppIntent {
    static let title: LocalizedStringResource = "完成日程"
    static let isDiscoverable = false

    @Parameter(title: "日程")
    var itemID: String

    @Parameter(title: "日期")
    var date: String

    init() {}

    init(itemID: String, date: String) {
        self.itemID = itemID
        self.date = date
    }

    func perform() async throws -> some IntentResult {
        AgendaWidgetStore.addPending(AgendaWidgetCompletion(itemID: itemID, date: date, done: true))
        WidgetCenter.shared.reloadTimelines(ofKind: AgendaWidgetSnapshot.widgetKind)
        return .result()
    }
}

// MARK: - Timeline

@available(iOS 17.0, *)
struct AgendaWidgetEntry: TimelineEntry {
    enum State: Equatable {
        case loaded([AgendaWidgetRules.Entry])
        case missing
        case failed
    }

    let date: Date
    var state: State
    /// The widget's own filter left nothing though there are 日程: the empty
    /// state says so instead of 暂时空闲.
    var filteredOut = false

    /// A fortnight of sample 日程 around `now`, for the widget gallery and the picker.
    static func sample(at now: Date) -> Self {
        let today = AgendaWidgetClock.date(now)
        func day(_ offset: Int) -> String { AgendaWidgetClock.adding(offset, to: today) }
        let soon = AgendaWidgetClock.minutes(now) + 40
        let soonText = String(format: "%02d:%02d", min(23, soon / 60), soon % 60)
        let items: [AgendaWidgetSnapshot.Item] = [
            .init(itemID: "s1", date: day(-2), title: "交药理学实验报告", todo: true, start: "", end: "", location: "", repeats: false, done: false),
            .init(itemID: "s2", date: day(0), title: "领取实验服", todo: true, start: "", end: "", location: "", repeats: false, done: false),
            .init(itemID: "s3", date: day(0), title: "组会：课题进展汇报", todo: false, start: soonText, end: "", location: "药学楼 302", repeats: false, done: false),
            .init(itemID: "s4", date: day(0), title: "羽毛球", todo: false, start: "19:00", end: "20:30", location: "体育馆", repeats: true, done: false),
            .init(itemID: "s5", date: day(1), title: "药物分析期中复习", todo: false, start: "14:00", end: "16:00", location: "图书馆", repeats: false, done: false),
            .init(itemID: "s6", date: day(3), title: "学术讲座：AI 与新药发现", todo: false, start: "14:00", end: "16:00", location: "江宁校区 药学楼 101", repeats: false, done: false),
            .init(itemID: "s7", date: "", title: "给导员交材料", todo: true, start: "", end: "", location: "", repeats: false, done: false),
        ]
        let snapshot = AgendaWidgetSnapshot(version: AgendaWidgetSnapshot.currentVersion, today: today, items: items)
        return Self(date: now, state: .loaded(AgendaWidgetRules.entries(snapshot, pending: [], now: now)))
    }
}

@available(iOS 17.0, *)
struct AgendaWidgetProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> AgendaWidgetEntry { .sample(at: .now) }

    func snapshot(for configuration: AgendaWidgetIntent, in context: Context) async -> AgendaWidgetEntry {
        // 小组件库里也用真实的日程；还没同步过才用示例，不摆一块「等待同步」。
        let entry = Self.entries(at: .now, filter: configuration.filter).first ?? .sample(at: .now)
        if context.isPreview, case .loaded = entry.state {} else if context.isPreview { return .sample(at: .now) }
        return entry
    }

    func timeline(for configuration: AgendaWidgetIntent, in context: Context) async -> Timeline<AgendaWidgetEntry> {
        Timeline(entries: Self.entries(at: .now, filter: configuration.filter), policy: .atEnd)
    }

    static func entries(at now: Date, filter: AgendaWidgetFilter) -> [AgendaWidgetEntry] {
        switch AgendaWidgetStore.read() {
        case .loaded(let snapshot):
            let pending = AgendaWidgetStore.pending()
            return AgendaWidgetRules.timelineDates(snapshot, pending: pending, now: now).map { date in
                let all = AgendaWidgetRules.entries(snapshot, pending: pending, now: date)
                let shown = filter.apply(all)
                return AgendaWidgetEntry(date: date, state: .loaded(shown), filteredOut: shown.isEmpty && !all.isEmpty)
            }
        case .missing:
            return [AgendaWidgetEntry(date: now, state: .missing)]
        case .failed:
            return [AgendaWidgetEntry(date: now, state: .failed)]
        }
    }
}

// MARK: - Widget

@available(iOS 17.0, *)
struct AgendaWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: AgendaWidgetSnapshot.widgetKind, intent: AgendaWidgetIntent.self,
                               provider: AgendaWidgetProvider()) { entry in
            AgendaWidgetView(entry: entry)
        }
        .configurationDisplayName("日程")
        .description("列出待办和接下来两周的日程，可以直接勾选完成。")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryInline, .accessoryCircular, .accessoryRectangular,
        ])
    }
}

/// Links into the app's 日程 sheets (`NativeAgendaWidgetLink` in the app).
enum AgendaWidgetLinks {
    static let list = URL(string: "cputime-next://schedule?action=agenda-list")!
    static let new = URL(string: "cputime-next://schedule?action=agenda-new")!

    static func item(_ item: AgendaWidgetSnapshot.Item) -> URL {
        var components = URLComponents(string: "cputime-next://schedule")!
        components.queryItems = [
            URLQueryItem(name: "action", value: "agenda-item"),
            URLQueryItem(name: "item", value: item.itemID),
            URLQueryItem(name: "date", value: item.date),
        ]
        return components.url ?? list
    }
}

// MARK: - Views

@available(iOS 17.0, *)
struct AgendaWidgetView: View {
    let entry: AgendaWidgetEntry
    var overrides = ScheduleWidgetOverrides()
    @Environment(\.widgetFamily) private var systemFamily

    private var family: WidgetFamily { overrides.family ?? systemFamily }

    var body: some View {
        let defaults = UserDefaults(suiteName: AppWidgetConfiguration.appGroup)
        let style = overrides.style ?? WidgetStyle.load(from: defaults)
        let theme = overrides.theme ?? AppWidgetConfiguration.scheduleTheme
        let textSize = family.isAccessory ? .standard : (overrides.options ?? AppWidgetConfiguration.displayOptions).textSize
        WidgetTextScaled(size: textSize) { content }
            .environment(\.scheduleWidgetStyle, style)
            .environment(\.scheduleWidgetTheme, theme)
            .environment(\.scheduleWidgetFamily, family)
            .environment(\.scheduleWidgetNow, entry.date)
            .containerBackground(for: .widget) {
                if family.isAccessory {
                    Color.clear
                } else {
                    ScheduleWidgetBackground(style: style, kind: .agenda)
                }
            }
    }

    @ViewBuilder
    private var content: some View {
        switch entry.state {
        case .loaded(let entries):
            let model = AgendaWidgetModel(entries: entries, now: entry.date)
            if family == .accessoryCircular {
                AgendaCircularView(model: model)
            } else if let first = entries.first {
                switch family {
                case .systemSmall: AgendaSmallView(primary: first, model: model)
                case .systemMedium: AgendaMediumView(model: model)
                case .systemLarge, .systemExtraLarge: AgendaLargeView(model: model)
                case .accessoryInline: AgendaInlineView(primary: first, model: model)
                default: AgendaRectangularView(model: model)
                }
            } else {
                AgendaEmptyView(family: family, filtered: entry.filteredOut)
            }
        case .missing:
            AgendaMessageView(symbol: "checklist", title: "打开 App 同步日程", compact: family.isAccessory)
        case .failed:
            AgendaMessageView(symbol: "exclamationmark.triangle", title: "日程读取失败，请打开 App", compact: family.isAccessory)
        }
    }
}

@available(iOS 17.0, *)
private struct AgendaWidgetModel {
    let now: Date
    let entries: [AgendaWidgetRules.Entry]
    let sections: [AgendaWidgetRules.Section]
    let counts: (today: Int, overdue: Int, total: Int)

    init(entries: [AgendaWidgetRules.Entry], now: Date) {
        self.now = now
        self.entries = entries
        sections = AgendaWidgetRules.sections(entries)
        counts = AgendaWidgetRules.counts(entries)
    }

    func label(_ entry: AgendaWidgetRules.Entry) -> AgendaWidgetRules.Label? {
        AgendaWidgetRules.label(for: entry.item, now: now)
    }

    var summary: String {
        var parts: [String] = []
        if counts.today > 0 { parts.append("今天 \(counts.today)") }
        if counts.overdue > 0 { parts.append("逾期 \(counts.overdue)") }
        return parts.isEmpty ? "共 \(counts.total) 项" : parts.joined(separator: " · ")
    }
}

@available(iOS 17.0, *)
private enum AgendaWidgetPalette {
    static let overdue = Color(uiColor: .systemRed)

    static func symbol(_ item: AgendaWidgetSnapshot.Item) -> String {
        if item.todo { return "checklist" }
        if item.start.isEmpty { return "calendar" }
        return item.repeats ? "repeat" : "clock"
    }
}

/// 页眉：「日程」＋「今天 2 · 逾期 1」，逾期那段用红字。
@available(iOS 17.0, *)
private struct AgendaHeader: View {
    let model: AgendaWidgetModel
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Label {
                Text("日程")
            } icon: {
                Image(systemName: "checklist")
            }
            .font(style.widgetFont(size: 15, weight: .semibold))
            .foregroundStyle(colors.accent(for: theme))
            .widgetAccentable()
            Spacer(minLength: 4)
            summary.font(style.digitFont(size: 12)).lineLimit(1)
        }
    }

    private var summary: Text {
        let counts = model.counts
        guard counts.today > 0 || counts.overdue > 0 else {
            return Text("共 \(counts.total) 项").foregroundStyle(colors.secondary)
        }
        var text = Text("")
        if counts.today > 0 { text = text + Text("今天 \(counts.today)").foregroundStyle(colors.secondary) }
        if counts.today > 0 && counts.overdue > 0 { text = text + Text(" · ").foregroundStyle(colors.secondary) }
        if counts.overdue > 0 { text = text + Text("逾期 \(counts.overdue)").foregroundStyle(AgendaWidgetPalette.overdue) }
        return text
    }
}

/// 时间：一小时内开始的用系统自动走的倒计时，逾期用红字。时间本身用强调色、半粗的等宽数字，
/// 「还有」「进行中 · 至」这样的说明用灰色的常规体。
@available(iOS 17.0, *)
private struct AgendaTimeText: View {
    let label: AgendaWidgetRules.Label
    let now: Date
    var size: CGFloat = 12
    /// 小号主条：倒计时靠左。
    var leading = false
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    var body: some View {
        Group {
            if let target = label.countdownTo, target > now {
                // 「还有 12:34」：倒计时自己会走，不用为它刷新时间线。
                HStack(spacing: 2) {
                    Text("还有")
                        .font(style.widgetFont(size: size))
                        .foregroundStyle(colors.secondary)
                    Text(timerInterval: now...target, countsDown: true, showsHours: false)
                        .font(style.digitFont(size: size, weight: .semibold))
                        .foregroundStyle(colors.accent(for: theme))
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: leading ? .infinity : 40, alignment: .leading)
                }
            } else {
                Text(styledText)
            }
        }
        .widgetAccentable()
        .lineLimit(1)
    }

    /// The words before the time are grey and regular; the time is semibold in
    /// the accent colour. An overdue label is red and semibold throughout.
    private var styledText: AttributedString {
        let tint = label.overdue ? AgendaWidgetPalette.overdue : colors.accent(for: theme)
        var text = AttributedString(label.text)
        text.font = style.widgetFont(size: size, weight: label.overdue ? .semibold : .regular)
        text.foregroundColor = label.overdue ? tint : colors.secondary
        guard !label.time.isEmpty else { return text }
        let start = text.characters.index(text.startIndex, offsetBy: label.prefix.count)
        text[start...].font = style.digitFont(size: size, weight: .semibold)
        text[start...].foregroundColor = tint
        // 「明天」「周一」「11月23日」 keep the widget's own face; only the
        // digits and the separators between them take the digit face.
        for index in text.characters[start...].indices where text.characters[index].isLetter {
            text[index..<text.characters.index(after: index)].font = style.widgetFont(size: size, weight: .semibold)
        }
        return text
    }
}

/// 勾选圈用 `Toggle(isOn:intent:)`：系统点下就先把圈画成勾上，再在后台跑意图。
@available(iOS 17.0, *)
private struct AgendaCheck: View {
    let entry: AgendaWidgetRules.Entry
    /// 小号主条：圆底的对勾按钮，点击区 44pt。
    var usesActionButton = false
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    var body: some View {
        Toggle(isOn: false, intent: CompleteAgendaIntent(itemID: entry.item.itemID, date: entry.item.date)) {
            Text("完成「\(entry.item.title)」")
        }
        .toggleStyle(AgendaCheckStyle(tint: entry.group == .overdue ? AgendaWidgetPalette.overdue : colors.accent(for: theme),
                                      title: entry.item.title, usesActionButton: usesActionButton))
    }
}

@available(iOS 17.0, *)
private struct AgendaCheckStyle: ToggleStyle {
    let tint: Color
    let title: String
    let usesActionButton: Bool

    func makeBody(configuration: Configuration) -> some View {
        Button {
            configuration.isOn.toggle()
        } label: {
            Group {
                if usesActionButton {
                    Image(systemName: "checkmark")
                        .font(.system(size: 13, weight: .semibold))
                        .frame(width: 28, height: 28)
                        .background(tint.opacity(configuration.isOn ? 0.24 : 0.1), in: Circle())
                        .frame(width: 44, height: 44, alignment: .trailing)
                } else {
                    Image(systemName: configuration.isOn ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 18))
                        .frame(width: 26, height: 26)
                }
            }
            .foregroundStyle(tint)
            .widgetAccentable()
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("完成「\(title)」")
        .accessibilityValue(configuration.isOn ? "已完成" : "未完成")
    }
}

/// 标题一行：中间的空白折成一个空格，数字用等宽圆体。
@available(iOS 17.0, *)
private struct AgendaTitleLine: View {
    let item: AgendaWidgetSnapshot.Item
    let size: CGFloat
    var weight: Font.Weight = .medium
    @Environment(\.scheduleWidgetStyle) private var style
    @WidgetStyleColors private var colors

    var body: some View {
        let title = item.title.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        Text(title, digitFont: style.digitFont(size: size, weight: weight))
            .font(style.widgetFont(size: size, weight: weight))
            .foregroundStyle(colors.primary)
            .lineLimit(1)
            .privacySensitive()
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// 一行：勾选圈＋图标＋标题＋时间。点圈以外的地方打开这条日程。
@available(iOS 17.0, *)
private struct AgendaRow: View {
    let entry: AgendaWidgetRules.Entry
    let model: AgendaWidgetModel
    var titleSize: CGFloat = 14
    var showsLocation = false
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    var body: some View {
        let tint = entry.group == .overdue ? AgendaWidgetPalette.overdue : colors.accent(for: theme)
        HStack(spacing: 4) {
            AgendaCheck(entry: entry)
            Link(destination: AgendaWidgetLinks.item(entry.item)) {
                HStack(spacing: 8) {
                    Image(systemName: AgendaWidgetPalette.symbol(entry.item))
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(tint)
                        .widgetAccentable()
                        .frame(width: 16)
                    VStack(alignment: .leading, spacing: 0) {
                        AgendaTitleLine(item: entry.item, size: titleSize)
                        if showsLocation, !entry.item.location.isEmpty {
                            Text(entry.item.location, digitFont: style.digitFont(size: 10))
                                .font(style.widgetFont(size: 10))
                                .foregroundStyle(colors.secondary)
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if let label = model.label(entry) {
                        AgendaTimeText(label: label, now: model.now)
                            .layoutPriority(1)
                    }
                }
                .frame(maxHeight: .infinity)
                .contentShape(Rectangle())
            }
        }
    }
}

@available(iOS 17.0, *)
private struct AgendaDivider: View {
    var body: some View {
        Rectangle().fill(.separator).frame(height: 0.5).padding(.leading, 30)
    }
}

/// 小号：最要紧的一条写大，所有标题单行；分隔线下按实际高度列出其余几条，末行右侧标出剩余数量。
@available(iOS 17.0, *)
private struct AgendaSmallView: View {
    let primary: AgendaWidgetRules.Entry
    let model: AgendaWidgetModel
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    private static let iconColumn: CGFloat = 15
    private static let summarySize: CGFloat = 12

    var body: some View {
        let rest = Array(model.entries.dropFirst())
        Group {
            if rest.isEmpty {
                AgendaFocusView(entry: primary, label: model.label(primary), now: model.now, titleSize: 24, fillsHeight: true)
            } else {
                GeometryReader { geometry in
                    // 摘要字号给出容量的宽松上界，不为整份日程都造一种排法。放不下一条摘要时只留主条。
                    let maxSummaries = min(rest.count, Int(geometry.size.height / Self.summarySize))
                    // ViewThatFits 里只放一层 ForEach。
                    ViewThatFits(in: .vertical) {
                        ForEach(Array(stride(from: maxSummaries, through: 0, by: -1)), id: \.self) { count in
                            layout(rest: Array(rest.prefix(count)))
                        }
                    }
                }
            }
        }
        // 列出了别的日程就打开列表，只有一条时直接打开它。
        .widgetURL(rest.isEmpty ? AgendaWidgetLinks.item(primary.item) : AgendaWidgetLinks.list)
    }

    private func layout(rest: [AgendaWidgetRules.Entry]) -> some View {
        let hidden = model.entries.count - 1 - rest.count
        return VStack(alignment: .leading, spacing: 0) {
            AgendaFocusView(entry: primary, label: model.label(primary), now: model.now, titleSize: 18, fillsHeight: false)
            if !rest.isEmpty {
                Rectangle().fill(.separator).frame(height: 0.5).padding(.vertical, 6)
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(rest.enumerated()), id: \.element.id) { index, other in
                        HStack(spacing: 4) {
                            Image(systemName: AgendaWidgetPalette.symbol(other.item))
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(other.group == .overdue ? AgendaWidgetPalette.overdue : colors.accent(for: theme))
                                .widgetAccentable()
                                .frame(width: Self.iconColumn)
                            AgendaTitleLine(item: other.item, size: Self.summarySize)
                            // 次要行不写时间，逾期仍要看得出来。
                            if other.group == .overdue {
                                Text("逾期").font(style.widgetFont(size: 11, weight: .semibold))
                                    .foregroundStyle(AgendaWidgetPalette.overdue).fixedSize()
                            }
                            if index == rest.count - 1 && hidden > 0 {
                                Text("+\(hidden)").font(style.digitFont(size: 11)).foregroundStyle(colors.secondary).fixedSize()
                            }
                        }
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// 小号的主条：左上 28pt 的图标，右上圆底的对勾按钮（点击区 44pt），下面粗体单行标题和时间。
/// 只有这一条时中间留白展开，标题放大。
@available(iOS 17.0, *)
private struct AgendaFocusView: View {
    let entry: AgendaWidgetRules.Entry
    let label: AgendaWidgetRules.Label?
    let now: Date
    let titleSize: CGFloat
    let fillsHeight: Bool
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    var body: some View {
        let tint = entry.group == .overdue ? AgendaWidgetPalette.overdue : colors.accent(for: theme)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Image(systemName: AgendaWidgetPalette.symbol(entry.item))
                    .resizable().scaledToFit()
                    .fontWeight(.medium)
                    .frame(width: 28, height: 28)
                    .foregroundStyle(tint)
                    .widgetAccentable()
                    .accessibilityHidden(true)
                    .frame(height: 44)
                Spacer(minLength: 0)
                AgendaCheck(entry: entry, usesActionButton: true)
            }
            if fillsHeight { Spacer(minLength: 8) }
            VStack(alignment: .leading, spacing: 4) {
                AgendaTitleLine(item: entry.item, size: titleSize, weight: .bold)
                    .fixedSize(horizontal: false, vertical: true)
                if let label {
                    AgendaTimeText(label: label, now: now, size: 12, leading: true)
                        .minimumScaleFactor(0.9)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: fillsHeight ? .infinity : nil, alignment: .topLeading)
    }
}

/// 中号：页眉一行，下面整宽三行。
@available(iOS 17.0, *)
private struct AgendaMediumView: View {
    let model: AgendaWidgetModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            AgendaHeader(model: model)
            VStack(spacing: 0) {
                let items = Array(model.entries.prefix(3))
                ForEach(Array(items.enumerated()), id: \.element.id) { index, entry in
                    if index > 0 { AgendaDivider() }
                    AgendaRow(entry: entry, model: model).frame(maxHeight: 36)
                }
                Spacer(minLength: 0)
            }
        }
        .widgetURL(AgendaWidgetLinks.list)
    }
}

/// 大号：按分组往下排（行 34pt、组标题 24pt），按实际高度放满；底部「记一笔」。
@available(iOS 17.0, *)
private struct AgendaLargeView: View {
    let model: AgendaWidgetModel
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors
    private let rowHeight: CGFloat = 34
    private let headerHeight: CGFloat = 24
    private let chromeHeight: CGFloat = 44

    var body: some View {
        GeometryReader { proxy in
            content(budget: proxy.size.height - chromeHeight)
        }
        .widgetURL(AgendaWidgetLinks.list)
    }

    private func content(budget: CGFloat) -> some View {
        let visible = visibleSections(budget: budget)
        return VStack(alignment: .leading, spacing: 0) {
            AgendaHeader(model: model).padding(.bottom, 2)
            ForEach(visible, id: \.group) { section in
                Text(section.group.title)
                    .font(style.widgetFont(size: 11, weight: .semibold))
                    .foregroundStyle(section.group == .overdue ? AgendaWidgetPalette.overdue : colors.secondary)
                    .frame(height: headerHeight, alignment: .bottomLeading)
                ForEach(Array(section.entries.enumerated()), id: \.element.id) { index, entry in
                    if index > 0 { AgendaDivider() }
                    AgendaRow(entry: entry, model: model, titleSize: 15, showsLocation: true).frame(height: rowHeight)
                }
            }
            Spacer(minLength: 0)
            HStack {
                Link(destination: AgendaWidgetLinks.new) {
                    Label("记一笔", systemImage: "plus")
                        .font(style.widgetFont(size: 13, weight: .medium))
                        .foregroundStyle(colors.accent(for: theme))
                        .widgetAccentable()
                }
                Spacer()
                let hidden = model.entries.count - visible.reduce(0) { $0 + $1.entries.count }
                if hidden > 0 {
                    Text("还有 \(hidden) 项").font(style.digitFont(size: 12)).foregroundStyle(colors.secondary)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    /// 按分组往下排，放不下就停；一组至少要放得下标题和一行才出现。
    private func visibleSections(budget: CGFloat) -> [AgendaWidgetRules.Section] {
        var remaining = budget
        var result: [AgendaWidgetRules.Section] = []
        for section in model.sections {
            let rows = Int((remaining - headerHeight) / rowHeight)
            guard rows > 0 else { break }
            let entries = Array(section.entries.prefix(rows))
            remaining -= headerHeight + CGFloat(entries.count) * rowHeight
            result.append(.init(group: section.group, entries: entries))
        }
        return result
    }
}

@available(iOS 17.0, *)
private struct AgendaRectangularView: View {
    let model: AgendaWidgetModel

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            ForEach(model.entries.prefix(2)) { entry in
                let label = model.label(entry)
                AgendaAccessoryRow(title: entry.item.title, detail: label?.text,
                                   symbol: AgendaWidgetPalette.symbol(entry.item), isPrivateTitle: true,
                                   isOverdue: label?.overdue == true)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(AgendaWidgetLinks.list)
    }
}

/// 锁屏矩形的一行：16pt 的图标格，13pt 标题，下面一行灰色的时间。
@available(iOS 17.0, *)
private struct AgendaAccessoryRow: View {
    let title: String
    let detail: String?
    let symbol: String
    var isPrivateTitle = false
    var isOverdue = false

    var body: some View {
        HStack(alignment: .top, spacing: 6) {
            Image(systemName: symbol)
                .font(.system(size: 12, weight: .medium))
                .frame(width: 16, height: 16)
                .widgetAccentable()
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Text(title, digitFont: .system(size: 13, weight: .semibold, design: .rounded).monospacedDigit())
                        .font(.system(size: 13, weight: .semibold))
                        .lineLimit(1)
                        .privacySensitive(isPrivateTitle)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if isOverdue {
                        Image(systemName: "exclamationmark.circle.fill")
                            .accessibilityHidden(true)
                    }
                }
                .font(.system(size: 10, weight: .semibold))
                if let detail {
                    Text(detail)
                        .font(.system(size: 11, weight: .medium, design: .rounded).monospacedDigit())
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

@available(iOS 17.0, *)
private struct AgendaInlineView: View {
    let primary: AgendaWidgetRules.Entry
    let model: AgendaWidgetModel

    var body: some View {
        ViewThatFits(in: .horizontal) {
            Label("\(model.summary) · \(primary.item.title)", systemImage: "checklist").fixedSize()
            Label("日程 · \(model.summary)", systemImage: "checklist")
        }
        .fontDesign(.rounded)
        .monospacedDigit()
        .widgetURL(AgendaWidgetLinks.list)
    }
}

@available(iOS 17.0, *)
private struct AgendaCircularView: View {
    let model: AgendaWidgetModel

    var body: some View {
        // Everything still open in what the widget is set to show, not only
        // today's: two lines read at a glance where an icon, a number and an
        // 8pt 「今天」 did not.
        let count = model.counts.total
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text("\(count)")
                    .font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit())
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                Text("未完成")
                    .font(.system(size: 10, weight: .semibold))
            }
            .padding(.horizontal, 8)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("未完成日程 \(count) 项")
        .widgetURL(AgendaWidgetLinks.list)
    }
}

/// 没有要列的日程。左对齐的大标题和一行说明，各尺寸都带「记一笔」；筛选把日程都筛掉时另有说法。
@available(iOS 17.0, *)
private struct AgendaEmptyView: View {
    let family: WidgetFamily
    /// 「只看待办」这样的筛选把日程都筛掉了。
    let filtered: Bool
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    var body: some View {
        Group {
            switch family {
            case .systemSmall: small
            case .systemMedium: medium
            case .systemLarge, .systemExtraLarge: large
            case .accessoryInline:
                Label("日程 · \(shortDescription)", systemImage: "checklist")
            default: rectangular
            }
        }
        .widgetURL(family.isAccessory ? AgendaWidgetLinks.list : AgendaWidgetLinks.new)
    }

    private var title: String { filtered ? "暂无匹配" : "暂时空闲" }
    private var description: String { filtered ? "暂无符合条件的日程" : "没有要做的日程" }
    private var shortDescription: String { filtered ? "暂无匹配日程" : "暂无待办日程" }
    private var accent: Color { colors.accent(for: theme) }

    private var symbol: some View {
        Image(systemName: "checklist")
            .font(.system(size: 22, weight: .regular))
            .accessibilityHidden(true)
    }

    private var newItemLabel: some View {
        Label("记一笔", systemImage: "plus")
            .font(style.widgetFont(size: 13, weight: .medium))
            .foregroundStyle(accent)
            .widgetAccentable()
    }

    private func titleText(_ size: CGFloat) -> some View {
        Text(title).font(style.widgetFont(size: size, weight: .semibold)).foregroundStyle(colors.primary)
    }

    private func descriptionText(_ text: String, _ size: CGFloat) -> some View {
        Text(text).font(style.widgetFont(size: size)).foregroundStyle(colors.primary.opacity(0.65))
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            symbol.foregroundStyle(accent).widgetAccentable()
            Spacer(minLength: 8)
            titleText(21)
            descriptionText(shortDescription, 11).padding(.top, 3)
            newItemLabel.padding(.top, 10)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("日程，\(description)。记一笔")
    }

    private var medium: some View {
        VStack(alignment: .leading, spacing: 0) {
            Label("日程", systemImage: "checklist")
                .font(style.widgetFont(size: 13, weight: .semibold))
                .foregroundStyle(accent)
                .widgetAccentable()
            Spacer(minLength: 8)
            HStack(alignment: .bottom, spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    titleText(25)
                    descriptionText(description, 12)
                }
                Spacer(minLength: 0)
                Link(destination: AgendaWidgetLinks.new) {
                    Image(systemName: "plus")
                        .font(.system(size: 20, weight: .regular))
                        .foregroundStyle(accent)
                        .frame(width: 44, height: 44)
                        .background(accent.opacity(0.12), in: Circle())
                        .contentShape(Circle())
                        .widgetAccentable()
                }
                .buttonStyle(.plain)
                .accessibilityLabel("记一笔")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var large: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("日程").font(style.widgetFont(size: 13, weight: .semibold))
                Spacer()
                symbol
            }
            .foregroundStyle(accent)
            .widgetAccentable()
            Spacer(minLength: 16)
            VStack(alignment: .leading, spacing: 11) {
                titleText(36)
                descriptionText(description, 13)
            }
            Spacer(minLength: 16)
            Rectangle().fill(accent.opacity(0.2)).frame(height: 0.5)
            Link(destination: AgendaWidgetLinks.new) {
                newItemLabel
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var rectangular: some View {
        AgendaAccessoryRow(title: title, detail: description, symbol: "checklist")
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

@available(iOS 17.0, *)
private struct AgendaMessageView: View {
    let symbol: String
    let title: String
    let compact: Bool
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetTheme) private var theme
    @WidgetStyleColors private var colors

    var body: some View {
        if compact {
            Label(title, systemImage: symbol).font(.system(size: 12, weight: .medium))
                .widgetURL(AgendaWidgetLinks.list)
        } else {
            VStack(spacing: 6) {
                Image(systemName: symbol).font(.system(size: 22)).foregroundStyle(colors.accent(for: theme)).widgetAccentable()
                Text(title).font(style.widgetFont(size: 13, weight: .medium)).foregroundStyle(colors.primary)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .widgetURL(AgendaWidgetLinks.list)
        }
    }
}
