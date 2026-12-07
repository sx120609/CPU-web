import SwiftUI
import ActivityKit
import WidgetKit

/// Native companion settings are intentionally split by product surface. The
/// entry page stays short; each destination owns the controls for one thing.
@available(iOS 17.0, *)
struct NativeDeviceSettingsView: View {
    @ObservedObject var session: HybridWebViewStore
    @ObservedObject var watchStore: PhoneWatchScheduleStore
    @ObservedObject var scheduleStore: NativeScheduleStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    SettingsDestinationRow(
                        title: "课表",
                        detail: "显示内容、排版和背景",
                        systemImage: "calendar"
                    ) {
                        NativeScheduleSettingsView(preferences: .shared, scheduleStore: scheduleStore)
                    }
                    SettingsDestinationRow(
                        title: "iPhone 小组件",
                        detail: session.widgetSettings.isConfigured ? "课表已同步，可在主屏幕添加" : "等待课表同步",
                        systemImage: "square.grid.2x2"
                    ) {
                        NativeWidgetSettingsPage(session: session)
                    }
                    SettingsDestinationRow(
                        title: "放到手边",
                        detail: "小组件和控制中心",
                        // 「iPhone 小组件」 above already uses NapTable's square.grid.2x2.
                        systemImage: "widget.small.badge.plus"
                    ) {
                        HomePlacementsView()
                    }
                    SettingsDestinationRow(
                        title: "Apple Watch",
                        detail: watchStatus,
                        systemImage: "applewatch"
                    ) {
                        NativeWatchSettingsPage(store: watchStore)
                    }
                    if #available(iOS 16.1, *) {
                        SettingsDestinationRow(
                            title: "实时活动",
                            detail: liveActivityStatus,
                            systemImage: "rectangle.topthird.inset.filled"
                        ) {
                            NativeLiveActivitySettingsPage()
                        }
                    }
                    SettingsDestinationRow(
                        title: "课程通知",
                        detail: NativeClassReminders.shared.enabled ? "每节课前 \(NativeClassReminders.shared.lead) 分钟提醒" : "课前提醒和课表变化提醒",
                        systemImage: "bell.badge"
                    ) {
                        NativeClassReminderSettingsPage()
                    }
                    SettingsDestinationRow(
                        title: "上课闹钟",
                        detail: routineAlarmStatus,
                        systemImage: "alarm"
                    ) {
                        NativeRoutineAlarmSettingsPage()
                    }
                    SettingsDestinationRow(
                        title: "Apple 日历",
                        detail: "导入课程和管理提醒",
                        systemImage: "calendar.badge.plus"
                    ) {
                        NativeCalendarSettingsPage(store: scheduleStore)
                    }
                } header: {
                    Text("设备与服务")
                } footer: {
                    Text("每项设置独立保存，调整后会立即同步到对应设备。")
                }
            }
            .navigationTitle("设备与设置")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭", systemImage: "xmark") { dismiss() }
                        .scheduleDismissButtonStyle()
                }
            }
        }
        .tint(.cpuBrand)
        .preferredColorScheme(session.pageColorScheme)
    }

    private var watchStatus: String {
        let connection = watchStore.coordinator.transport.connection
        if connection.reachable { return "已连接" }
        if connection.installed { return "等待连接" }
        if connection.paired { return "未安装" }
        return "未配对"
    }

    private var liveActivityStatus: String {
        let enabled = UserDefaults(suiteName: NextWidgetConfiguration.appGroup)?
            .object(forKey: NativeLiveActivityController.enabledKey) as? Bool ?? true
        return enabled ? "已开启，临近课程自动显示" : "已关闭"
    }

    /// An alarm switched on without the system's permission rings nothing (a restored
    /// backup brings the switch back but not the permission): the row says so, in the
    /// alarm page's own words, instead of 已开启.
    private var routineAlarmStatus: String {
        let alarms = NativeRoutineAlarms.shared
        guard alarms.morningOn || alarms.napOn else { return "早课和午休后叫醒你" }
        return alarms.alarmsAllowed ? "已开启" : "需要允许闹钟"
    }
}

@available(iOS 17.0, *)
private struct SettingsDestinationRow<Destination: View>: View {
    let title: String
    let detail: String
    let systemImage: String
    @ViewBuilder let destination: () -> Destination

    var body: some View {
        NavigationLink(destination: destination) {
            HStack(spacing: 12) {
                Image(systemName: systemImage)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color.cpuBrand)
                    .frame(width: 28, height: 28)
                    .background(Color.cpuBrand.opacity(0.11), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.body.weight(.medium))
                    Text(detail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            .padding(.vertical, 3)
        }
    }
}

@available(iOS 17.0, *)
private struct NativeWidgetSettingsPage: View {
    @ObservedObject var session: HybridWebViewStore

    var body: some View {
        WidgetSettingsSection(session: session)
            .navigationTitle("iPhone 小组件")
            .navigationBarTitleDisplayMode(.inline)
    }
}

@available(iOS 17.0, *)
private struct NativeWatchSettingsPage: View {
    @ObservedObject var store: PhoneWatchScheduleStore

    var body: some View {
        Form { WatchSyncStatusSection(store: store) }
            .navigationTitle("Apple Watch")
            .navigationBarTitleDisplayMode(.inline)
    }
}

@available(iOS 17.0, *)
private struct NativeLiveActivitySettingsPage: View {
    var body: some View {
        Form { LiveActivitySettingsSection() }
            .contentMargins(.top, 12, for: .scrollContent)
            .navigationTitle("实时活动")
            .navigationBarTitleDisplayMode(.inline)
    }
}

@available(iOS 17.0, *)
private struct NativeCalendarSettingsPage: View {
    @ObservedObject var store: NativeScheduleStore

    var body: some View {
        NativeScheduleCalendarView(store: store)
            .navigationTitle("Apple 日历")
            .navigationBarTitleDisplayMode(.inline)
    }
}

/// The week view's display settings: how tall and how large its cards are,
/// what they show, and which days appear.
@available(iOS 17.0, *)
private struct ScheduleWeekDisplaySettings: View {
    @ObservedObject var preferences: NativeSchedulePreferences

    @ViewBuilder
    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("格子高度")
                    Spacer()
                    Text("\(Int(preferences.rowHeight))%")
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                }
                Slider(value: $preferences.rowHeight,
                       in: NativeSchedulePreferences.rowHeightRange,
                       step: NativeSchedulePreferences.rowHeightStep)
                    .accessibilityLabel("格子高度")
            }
            Picker("文字大小", selection: $preferences.textSize) {
                Text("小").tag("small")
                Text("标准").tag("standard")
                Text("大").tag("large")
            }
            .pickerStyle(.segmented)
            .controlSize(.large)
            ScheduleTextSizePreview(scale: preferences.weekTextScale)
            Toggle("显示老师", isOn: $preferences.showTeacherInWeek)
            Toggle("显示非本周课程", isOn: $preferences.showOffWeek)
        } header: {
            Label("周课表的课程格子", systemImage: "square.grid.3x3")
        } footer: {
            Text("非本周的课程淡显在本周空着的节次里。紧凑排版在上面的“排版密度”里。")
        }

        Section {
            Toggle("显示节次时间", isOn: $preferences.showSlotTime)
            Toggle(isOn: $preferences.showNowIndicator) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("标出当前时间")
                    Text("在日、周课表中，用一条线标出当前时间。")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            Toggle("显示回到本周按钮", isOn: $preferences.showBackToWeek)
            Toggle("显示周六", isOn: $preferences.showSaturday)
            Toggle("显示周日", isOn: $preferences.showSunday)
            Toggle("周日排在首列", isOn: $preferences.sundayFirst)
                .disabled(!preferences.showSunday)
        } header: {
            Label("周课表的网格", systemImage: "calendar")
        } footer: {
            Text("关闭的周六、周日有课或调休时仍会显示。周日排在首列时，第一列是周一前一天的那个周日。")
        }
    }
}

@available(iOS 17.0, *)
private struct ScheduleSettingsSection: View {
    @ObservedObject private var preferences = NativeSchedulePreferences.shared
    @ObservedObject private var styleSettings = NativeScheduleStyleSettings.shared

    @ViewBuilder
    var body: some View {
        Section {
            Toggle("显示教室", isOn: $preferences.showLocation)
            Toggle("显示教师", isOn: $preferences.showTeacher)
            Toggle("显示节次", isOn: $preferences.showPeriod)
            Toggle("显示周次", isOn: $preferences.showWeeks)
        } header: {
            Label("课表显示内容", systemImage: "text.badge.checkmark")
        } footer: {
            Text("课程卡片会按屏幕宽度自动排版，关闭不需要的信息可以保留更多空间。")
        }

        Section {
            Picker("默认视图", selection: $preferences.defaultView) {
                Text("周课表").tag("week")
                Text("日课表").tag("day")
                Text("月历").tag("month")
            }
            Picker("排版密度", selection: $preferences.density) {
                Text("舒适").tag("comfortable")
                Text("紧凑").tag("compact")
            }
            Toggle("显示日期栏", isOn: $preferences.showDateHeader)
        } header: {
            Label("视图与排版", systemImage: "rectangle.grid.1x2")
        }

        ScheduleWeekDisplaySettings(preferences: preferences)
        ScheduleCoupleWeekLayoutSetting()

        Section {
            NavigationLink {
                ScheduleStylePicker(palette: preferences.palette)
            } label: {
                Label("课表风格", systemImage: "square.grid.3x3")
                Spacer(minLength: 8)
                Text(styleSettings.style.title)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        } header: {
            Label("课表风格", systemImage: "rectangle.3.group")
        } footer: {
            Text("风格决定课表的排版，课程配色和背景可以单独选择。")
        }

        Section {
            NavigationLink {
                NativeScheduleSettingsView(preferences: preferences)
            } label: {
                Label("配色与背景", systemImage: "paintpalette")
                Spacer(minLength: 8)
                Text(preferences.palette == "color-glass" ? "彩色玻璃" : "已设置")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        } header: {
            Label("配色与背景", systemImage: "photo.on.rectangle")
        }
    }
}

/// 调休安排: every holiday and make-up day of the term, by date, with the same
/// 休/班 badge as the month view. Read-only; the dates come with the timetable.
@available(iOS 17.0, *)
private struct ScheduleCalendarAdjustmentsList: View {
    let adjustments: [NativeScheduleAdjustment]

    var body: some View {
        Form {
            Section {
                ForEach(Self.byDate(adjustments), id: \.date) { item in
                    HStack(spacing: 12) {
                        Text(item.kind == "off" ? "休" : "班")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.white)
                            .frame(width: 22, height: 22)
                            .background(item.kind == "off" ? ScheduleAdjustmentBadge.offColor : ScheduleAdjustmentBadge.swapColor,
                                        in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                        Text("\(Self.monthDay(item.date)) \(ChineseCalendarInfo.weekdayLabel(item.date) ?? "")")
                            .monospacedDigit()
                        Spacer(minLength: 8)
                        Text(Self.detail(item))
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.trailing)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .navigationTitle("调休安排")
        .navigationBarTitleDisplayMode(.inline)
    }

    /// One row a date: the last entry for a date wins, as in the timetable.
    private static func byDate(_ list: [NativeScheduleAdjustment]) -> [NativeScheduleAdjustment] {
        Dictionary(list.map { ($0.date, $0) }, uniquingKeysWith: { _, latest in latest })
            .values.sorted { $0.date < $1.date }
    }

    private static func monthDay(_ value: String) -> String {
        let pieces = value.split(separator: "-").compactMap { Int($0) }
        guard pieces.count >= 3 else { return value }
        return "\(pieces[pieces.count - 2]).\(pieces[pieces.count - 1])"
    }

    /// The day view's wording, with the weekday of the day whose classes move.
    private static func detail(_ item: NativeScheduleAdjustment) -> String {
        if item.kind == "swap", item.source?.isEmpty != false { return "补班，课程待确认" }
        if let note = item.note?.trimmingCharacters(in: .whitespacesAndNewlines), !note.isEmpty { return note }
        if item.kind == "off" { return "放假，不上课" }
        guard let source = item.source else { return "调课" }
        return "上 \(monthDay(source)) \(ChineseCalendarInfo.weekdayLabel(source) ?? "")的课"
    }
}

@available(iOS 17.0, *)
private struct NativeScheduleSettingsView: View {
    @ObservedObject var preferences: NativeSchedulePreferences
    var scheduleStore: NativeScheduleStore? = nil
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.colorScheme) private var colorScheme
    @State private var backgroundError = ""
    @State private var confirmingReset = false
    @State private var showsPalettes = false
    /// The last colour picked, kept for when 自定义 is chosen again.
    @AppStorage("nativeSchedule.customPaletteColor") private var customColor = Int(NativeSchedulePalette.defaultCustomColor)

    /// The Web key "indigo" has always been Web's pink theme (#DB2777), so it is
    /// named for the colour it shows.
    private let palettes = [
        ("color-glass", "彩色玻璃"), ("green", "绿意"), ("blue", "晴蓝"),
        ("teal", "青绿"), ("indigo", "粉色"), ("violet", "紫罗兰"),
        ("orange", "暖橙"), ("rose", "玫瑰"), ("slate", "石墨")
    ]
    private static let customTitle = "自定义"

    var body: some View {
        Form {
            // The page opens on NapTable's heading card, which carries the
            // view the timetable opens on.
            Section {
                // The same 日/周/月 order as the timetable's own switch.
                SettingsInfoCard("打开课表时先看", systemImage: defaultViewSymbol,
                                 detail: defaultViewDetail, iconFill: SettingsIconFill.blue) {
                    Picker("默认视图", selection: $preferences.defaultView) {
                        Text("日").tag("day")
                        Text("周").tag("week")
                        Text("月").tag("month")
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                }
            }

            Section {
                Toggle("显示教室", isOn: $preferences.showLocation)
                Toggle("显示教师", isOn: $preferences.showTeacher)
                Toggle("显示节次", isOn: $preferences.showPeriod)
                Toggle("显示周次", isOn: $preferences.showWeeks)
            } header: {
                Text("课程卡片")
            } footer: {
                Text("关闭不需要的信息后，课程卡片会自动重新排版。")
            }

            ScheduleWeekDisplaySettings(preferences: preferences)
            ScheduleCoupleWeekLayoutSetting()

            Section {
                Picker("排版密度", selection: $preferences.density) {
                    Text("舒适").tag("comfortable")
                    Text("紧凑").tag("compact")
                }
                Toggle("显示日期栏", isOn: $preferences.showDateHeader)
                Toggle(isOn: $preferences.showFreeTimeEntry) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("显示自由时间入口")
                        Text("有未安排节次的课程时，在课表顶部显示时钟入口。")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
            } header: {
                Text("课表外观")
            }

            Section {
                DisclosureGroup(isExpanded: $showsPalettes.animation(reduceMotion ? nil : .smooth)) {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 64), spacing: 10)], spacing: 8) {
                        ForEach(palettes, id: \.0) { value, label in
                            paletteSwatch(value: value, label: label)
                        }
                        paletteSwatch(value: NativeSchedulePalette.customPalette(UInt32(truncatingIfNeeded: customColor)),
                                      label: Self.customTitle)
                    }
                    .padding(.vertical, 8)

                    if NativeSchedulePalette.isCustom(preferences.palette) {
                        ColorPicker("自定义颜色", selection: customColorBinding, supportsOpacity: false)
                    }
                } label: {
                    HStack(spacing: 10) {
                        Circle()
                            .fill(swatchFill(preferences.palette))
                            .frame(width: 18, height: 18)
                            .overlay { Circle().strokeBorder(.primary.opacity(0.15), lineWidth: 0.5) }
                            .accessibilityHidden(true)
                        Text("课程配色")
                        Spacer(minLength: 8)
                        Text(paletteTitle(preferences.palette))
                            .foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .transaction { transaction in
                    if reduceMotion { transaction.disablesAnimations = true }
                }
            } header: {
                Text("配色")
            } footer: {
                Text("自定义颜色只保存在本机。")
            }

            // The term's holidays and make-up days in one list. The timetable
            // only shows them one day at a time.
            if let adjustments = scheduleStore?.calendar?.adjustments, !adjustments.isEmpty {
                Section {
                    NavigationLink {
                        ScheduleCalendarAdjustmentsList(adjustments: adjustments)
                    } label: {
                        LabeledContent {
                            Text("\(Set(adjustments.map(\.date)).count) 天")
                        } label: {
                            Label("查看生效安排", systemImage: "calendar")
                        }
                    }
                } header: {
                    Text("假期与调休")
                } footer: {
                    Text("本学期课表采用的放假和调休安排，只能查看。")
                }
            }

            Section {
                NavigationLink {
                    NativeScheduleBackgroundEditor(preferences: preferences, scheduleStore: scheduleStore)
                } label: {
                    HStack(spacing: 12) {
                        NativeScheduleBackground(image: preferences.backgroundImage(dark: colorScheme == .dark),
                                                 visibility: preferences.backgroundVisibility(dark: colorScheme == .dark),
                                                 blur: preferences.backgroundBlur)
                            .frame(width: 52, height: 52)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("背景")
                            Text(!preferences.hasBackground ? "课表和小组件的背景图，浅色深色可分开"
                                 : preferences.backgroundEnabled ? "已设置 · 点按预览和调整" : "已设置 · 未显示")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer(minLength: 0)
                    }
                }
            } header: {
                Text("课表背景")
            } footer: {
                Text("背景只保存在本机，不会上传。")
            }

            Section {
                Button("恢复默认设置", role: .destructive) {
                    confirmingReset = true
                }
                // Anchored on the button, as NapTable anchors its destructive confirmations.
                .confirmationDialog("恢复默认设置？", isPresented: $confirmingReset, titleVisibility: .visible) {
                    Button("恢复默认设置", role: .destructive) {
                        do { try preferences.reset() }
                        catch { backgroundError = "恢复默认设置失败，请重试。" }
                    }
                    Button("取消", role: .cancel) {}
                } message: {
                    Text(preferences.hasBackground
                         ? "显示选项和课程配色将恢复默认，课表背景图片与调整记录也会一并删除。"
                         : "显示选项和课程配色将恢复默认。")
                }
            }
        }
        .navigationTitle("课表设置")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("完成") { dismiss() }
            }
        }
        .alert("课表背景", isPresented: Binding(
            get: { !backgroundError.isEmpty },
            set: { if !$0 { backgroundError = "" } }
        )) {
            Button("知道了", role: .cancel) { backgroundError = "" }
        } message: {
            Text(backgroundError)
        }
    }

    private var defaultViewSymbol: String {
        switch preferences.defaultView {
        case "day": "rectangle.split.1x2"
        case "month": "calendar"
        default: "rectangle.split.3x3"
        }
    }

    private var defaultViewDetail: String {
        switch preferences.defaultView {
        case "day": "按时间查看一天的课程和日程。"
        case "month": "按月查看安排，再点进某一天。"
        default: "并排查看一周课程，方便找空档。"
        }
    }

    private func paletteTitle(_ value: String) -> String {
        if NativeSchedulePalette.isCustom(value) { return Self.customTitle }
        return palettes.first { $0.0 == value }?.1 ?? "彩色玻璃"
    }

    /// The colour a palette really gives the timetable: its theme colour, or
    /// for 彩色玻璃 a sweep of course colours.
    private func swatchFill(_ value: String) -> AnyShapeStyle {
        if let brand = NativeSchedulePalette.brand(for: value) { return AnyShapeStyle(brand.color) }
        return AnyShapeStyle(AngularGradient(
            colors: [Color(red: 0.47, green: 0.79, blue: 0.69), Color(red: 0.46, green: 0.65, blue: 0.95),
                     Color(red: 0.72, green: 0.59, blue: 0.87), Color(red: 0.95, green: 0.62, blue: 0.55),
                     Color(red: 0.47, green: 0.79, blue: 0.69)],
            center: .center))
    }

    /// NapTable's theme swatch: a 32pt disc with a ring and a check when chosen.
    private func paletteSwatch(value: String, label: String) -> some View {
        let custom = NativeSchedulePalette.isCustom(value)
        let selected = custom ? NativeSchedulePalette.isCustom(preferences.palette) : preferences.palette == value
        return Button {
            preferences.palette = value
        } label: {
            VStack(spacing: 6) {
                Circle()
                    .fill(swatchFill(value))
                    .frame(width: 32, height: 32)
                    .overlay {
                        if custom {
                            Image(systemName: "eyedropper")
                                .font(.caption)
                                .foregroundStyle(.primary)
                                .padding(4)
                                .background(.background, in: Circle())
                        }
                    }
                    .padding(5)
                    .overlay {
                        Circle().strokeBorder(.primary, lineWidth: 2)
                            .animation(reduceMotion ? nil : .themeColorChange) { ring in
                                ring.opacity(selected ? 1 : 0)
                            }
                    }
                    .overlay(alignment: .bottomTrailing) {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(.primary)
                            .background(.background, in: Circle())
                            .animation(reduceMotion ? nil : .themeColorChange) { checkmark in
                                checkmark.opacity(selected ? 1 : 0)
                            }
                    }
                    .accessibilityHidden(true)
                Text(label)
                    .font(.caption)
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(label)配色")
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }

    private var customColorBinding: Binding<Color> {
        Binding(
            get: { NativeSchedulePalette.RGBA(UInt32(truncatingIfNeeded: customColor)).color },
            set: { color in
                var red = CGFloat.zero, green = CGFloat.zero, blue = CGFloat.zero, alpha = CGFloat.zero
                let resolved = UIColor(color)
                if !resolved.getRed(&red, green: &green, blue: &blue, alpha: &alpha) {
                    var white = CGFloat.zero
                    guard resolved.getWhite(&white, alpha: &alpha) else { return }
                    (red, green, blue) = (white, white, white)
                }
                func byte(_ value: CGFloat) -> UInt32 { UInt32((min(max(value, 0), 1) * 255).rounded()) }
                let hex = byte(red) << 16 | byte(green) << 8 | byte(blue)
                customColor = Int(hex)
                preferences.palette = NativeSchedulePalette.customPalette(hex)
            }
        )
    }

}

@available(iOS 17.0, *)
private struct LiveActivitySettingsSection: View {
    @ObservedObject private var controller = NativeLiveActivityController.shared
    @State private var enabled: Bool

    init() {
        let defaults = UserDefaults(suiteName: NextWidgetConfiguration.appGroup)
        _enabled = State(initialValue: defaults?.object(forKey: NativeLiveActivityController.enabledKey) as? Bool ?? true)
    }

    var body: some View {
        // A drawing of what the switch below does. It never starts an activity.
        LiveActivityDemo()
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))

        // Switched off in the system, nothing below takes effect: said before anything else.
        if !ActivityAuthorizationInfo().areActivitiesEnabled {
            Section {
                HStack {
                    Label("系统已关闭实时活动", systemImage: "exclamationmark.triangle")
                        .foregroundStyle(.orange)
                    Spacer(minLength: 8)
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        Link("打开设置", destination: url)
                            .fontWeight(.semibold)
                    }
                }
            }
        }

        Section {
            Toggle("显示实时活动", isOn: Binding(
                get: { enabled },
                set: { value in
                    enabled = value
                    NativeLiveActivityController.shared.setEnabled(value)
                }
            ))
            if let message = controller.recoveryMessage {
                Text(message).font(.footnote).foregroundStyle(.secondary)
            }
        }

        // Always listed, so what can be adjusted is known before the switch is on.
        Section {
            Picker("提前显示", selection: Binding(get: { controller.leadMinutes }, set: { controller.setLeadMinutes($0) })) {
                Text("15 分钟").tag(15)
                Text("30 分钟").tag(30)
                Text("1 小时").tag(60)
            }
            if NativeCoupleService.shared.isActive || NativeScheduleSharingService.shared.library.cared != nil {
                Picker("TA 和关心的课表提前", selection: Binding(get: { controller.sharedLeadMinutes },
                                                          set: { controller.setSharedLeadMinutes($0) })) {
                    Text("15 分钟").tag(15)
                    Text("30 分钟").tag(30)
                    Text("1 小时").tag(60)
                }
            }
            if controller.supportsBeforeClassOnly {
                Toggle("上课时收起", isOn: Binding(get: { controller.beforeClassOnly },
                                               set: { controller.setBeforeClassOnly($0) }))
            }
            // Off: a run of periods counts down to its last bell. On: each period and each break has its own countdown.
            Toggle("每节课单独计时", isOn: Binding(get: { controller.timingMode == .segmented },
                                             set: { controller.setTimingMode($0 ? .segmented : .whole) }))
            if controller.supportsAgenda {
                Toggle("日程也显示实时活动", isOn: Binding(get: { controller.showsAgenda },
                                                   set: { controller.setShowsAgenda($0) }))
            }
            if #available(iOS 26.0, *) {
                Toggle("锁屏玻璃背景", isOn: Binding(get: { controller.glassBackground },
                                                 set: { controller.setGlassBackground($0) }))
            }
        } header: {
            Text("显示方式")
        } footer: {
            if !enabled { Text("开启实时活动后，可调整显示方式。") }
        }
        .disabled(!enabled)

        Section {
            if enabled {
                if #available(iOS 26.0, *) { Text(controller.coverageStatus).font(.footnote).foregroundStyle(.secondary) }
                ForEach(controller.conflicts) { conflict in
                    Picker("\(conflict.dateKey) 第 \(conflict.period) 节", selection: Binding(
                        get: { conflict.selectedSource ?? "" }, set: { controller.selectCourse($0, for: conflict) })) {
                        Text("请选择课程").tag("")
                        ForEach(conflict.options) { option in Text(option.name).tag(option.id) }
                    }
                }
            }
            if enabled, ActivityAuthorizationInfo().areActivitiesEnabled {
                Button {
                    if controller.isPreviewActive {
                        controller.endPreview()
                    } else {
                        controller.startPreview()
                    }
                } label: {
                    Label(
                        controller.isPreviewActive ? "结束实时活动测试" : "查看实时活动测试",
                        systemImage: controller.isPreviewActive ? "stop.circle" : "play.circle"
                    )
                }
            }
            if enabled {
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: statusSymbol)
                        .foregroundStyle(statusColor)
                        .frame(width: 20)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(controller.status.title)
                            .font(.subheadline.weight(.medium))
                        if let detail = controller.status.detail {
                            Text(detail)
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        } else if controller.isPreviewActive {
                            Text("正在显示演示课程，锁定屏幕后可查看完整布局。")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        } else if controller.status == .active {
                            Text("退出 App 或锁定屏幕后，在支持的 iPhone 上查看。")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        } footer: {
            Text("iOS 26 及以上每次打开 App 安排未来 7 天课程；iOS 18–25 使用远程启动。每次课程独立计时，在最后一节下课时收起。手动移除后，下次打开 App 时会询问是否继续提醒这节课。")
            if controller.supportsAgenda {
                Text("日程也显示实时活动：有具体时间、还没勾掉的日程，和课程一样提前显示倒计时，到结束时间收起；没有结束时间的到开始时收起。结束时间按 \(controller.timing?.clock?.stepMinutes ?? 5) 分钟取整。")
            }
            if controller.supportsBeforeClassOnly {
                Text("上课时收起：只从提前显示的时间到上课这一段显示，上课那一刻收起；自己的课每到课间再出现，倒计时到下一节上课，下课后等下一节课提前显示的时间。紧接着上一节、中间没有课间的课，课前没有可显示的时间，不显示。")
            }
            Text(controller.broadcastStatus)
        }
    }

    private var statusSymbol: String {
        switch controller.status {
        case .active: return "checkmark.circle.fill"
        case .failed: return "exclamationmark.triangle.fill"
        case .unavailable: return "minus.circle"
        case .limited: return "hourglass"
        case .disabled: return "pause.circle"
        case .waiting: return "clock"
        }
    }

    private var statusColor: Color {
        switch controller.status {
        case .active: return .cpuBrand
        case .failed, .unavailable, .limited: return .orange
        case .disabled, .waiting: return .secondary
        }
    }
}

/// Kept as a small compatibility wrapper for any older route that still opens
/// the widget-only sheet.
@available(iOS 17.0, *)
struct NativeWidgetSetupView: View {
    @ObservedObject var session: HybridWebViewStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            WidgetSettingsSection(session: session)
            .navigationTitle("iPhone 小组件")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭", systemImage: "xmark") { dismiss() }
                        .scheduleDismissButtonStyle()
                }
            }
        }
        .tint(.cpuBrand)
        .preferredColorScheme(session.pageColorScheme)
    }
}

@available(iOS 17.0, *)
private struct WidgetSettingsSection: View {
    @ObservedObject var session: HybridWebViewStore
    @State private var theme: String
    @State private var widgetStyle: String
    @State private var options: WidgetDisplayOptions
    @State private var previewSize = NativeWidgetPreview.Size.medium

    private let themes = [
        ("color-glass", "彩色玻璃"), ("green", "绿"), ("blue", "蓝"),
        ("teal", "青"), ("indigo", "粉"), ("violet", "紫"),
        ("orange", "橙"), ("rose", "玫瑰"), ("slate", "灰")
    ]

    init(session: HybridWebViewStore) {
        self.session = session
        let defaults = UserDefaults(suiteName: NextWidgetConfiguration.appGroup)
        _theme = State(initialValue: defaults?.string(forKey: NextWidgetConfiguration.widgetThemeKey) ?? "color-glass")
        _widgetStyle = State(initialValue: defaults?.string(forKey: NextWidgetConfiguration.widgetStyleKey) ?? "follow")
        _options = State(initialValue: WidgetDisplayOptions.load(defaults: defaults))
    }

    /// The form, under a preview that stays in view while the switches below it are flipped.
    var body: some View {
        Form { sections }
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 10) {
                    NativeWidgetPreview(size: previewSize, options: options, theme: theme, widgetStyle: widgetStyle)
                    Picker("预览尺寸", selection: $previewSize) {
                        ForEach(NativeWidgetPreview.Size.allCases, id: \.self) { size in
                            Text(size.title).tag(size)
                        }
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 12)
                .frame(maxWidth: .infinity)
                .background(.bar)
            }
    }

    private func guideStep(_ number: Int, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text("\(number)")
                .font(.subheadline.weight(.semibold).monospacedDigit())
                .foregroundStyle(.white)
                .frame(width: 22, height: 22)
                .background(Color.cpuBrand, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.subheadline.weight(.semibold))
                Text(detail).font(.footnote).foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("第 \(number) 步，\(title)。\(detail)")
    }

    /// How the widget list is reached from a jiggling Home Screen: iOS 18 moved
    /// it behind 编辑, earlier systems have a ＋ in the corner.
    private static var addInstructions: String {
        if #available(iOS 18.0, *) {
            return "轻点屏幕顶部的“编辑”，再选“添加小组件”。"
        } else {
            return "轻点屏幕顶部的“＋”，打开小组件列表。"
        }
    }

    @ViewBuilder
    private var sections: some View {
        Section {
            LabeledContent("状态", value: session.widgetSettings.isConfigured ? "课表已同步" : "等待课表同步")
        } footer: {
            Text(session.widgetSettings.isConfigured
                 ? "上面是按现在的设置和你的课表画的。小组件直接用 App 里的课表，打开 App 同步后自动更新。"
                 : "上面是按现在的设置画的示例课表；同步课表后换成你自己的。")
        }

        Section {
            guideStep(1, "长按主屏幕空白处", "回到主屏幕，长按空白处，直到 App 图标开始抖动。")
            guideStep(2, "找到药大拾间", Self.addInstructions + "搜索“药大拾间”。")
            guideStep(3, "选好尺寸，添加到桌面", "左右滑动，选择“临近课程”“今日课表”“两日课表”“本周课表”“今日概览”或“日程”及尺寸，轻点“添加小组件”，再轻点“完成”。")
        } header: {
            Label("如何添加小组件", systemImage: "plus.square.on.square")
        } footer: {
            Text("锁屏小组件在锁屏上长按，轻点“自定”后添加。")
        }

        Section {
            Toggle("课程名称", isOn: optionBinding(\.showCourseName))
            Toggle("教室", isOn: optionBinding(\.showRoom))
            Toggle("老师", isOn: optionBinding(\.showTeacher))
            Toggle("上课时间", isOn: optionBinding(\.showTime))
        } header: {
            Label("课程信息", systemImage: "text.badge.checkmark")
        } footer: {
            Text("关掉的信息让出位置，剩下的内容自动重新排版。")
        }

        Section {
            VStack(alignment: .leading, spacing: 8) {
                Text("文字大小")
                Picker("文字大小", selection: Binding(
                    get: { options.textSize },
                    set: { value in
                        options.textSize = value
                        session.widgetSettings.setScheduleWidgetDisplayOptions(options)
                    }
                )) {
                    ForEach(WidgetDisplayOptions.textSizes, id: \.value) { size in
                        Text(size.title).tag(size.value)
                    }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
            }
            Toggle("上课倒计时与进度", isOn: optionBinding(\.showProgress))
            Toggle("隐藏已上完的课", isOn: optionBinding(\.hideCompleted))
            Toggle("时间线标出课间休息", isOn: optionBinding(\.showBreaks))
        } header: {
            Label("文字与排版", systemImage: "textformat.size")
        } footer: {
            Text("文字和间距一起缩放，放不下的课收进“后面还有几门”。“自适应”在课少、放得下时自动放大，课多时回到标准大小。倒计时在上课前一小时出现，正在上的课带一条实时进度。单个小组件想用别的大小，长按它选“编辑小组件”。")
        }

        Section {
            Toggle("周次", isOn: optionBinding(\.showWeek))
            Toggle("农历日期", isOn: optionBinding(\.showLunarDate))
            Toggle("节假日提示", isOn: optionBinding(\.showHoliday))
            Toggle("最近节假日常驻", isOn: optionBinding(\.holidayAlwaysVisible))
                .disabled(!options.showHoliday)
        } header: {
            Label("日期栏", systemImage: "calendar")
        } footer: {
            Text("节假日只标法定假日和传统节日，没课时显示最近假期的倒计时；开启“最近节假日常驻”后，有课时日期栏也会显示。")
        }

        Section {
            Picker("颜色主题", selection: $theme) {
                ForEach(themes, id: \.0) { value in
                    Text(value.1).tag(value.0)
                }
            }
            .onChange(of: theme) { _, value in
                session.widgetSettings.setScheduleWidgetTheme(value)
            }

            Picker("小组件风格", selection: $widgetStyle) {
                ForEach(NextWidgetConfiguration.widgetStyles, id: \.value) { value in
                    Text(value.title).tag(value.value)
                }
            }
            .onChange(of: widgetStyle) { _, value in
                session.widgetSettings.setScheduleWidgetStyle(value)
            }
        } header: {
            Label("外观", systemImage: "paintpalette")
        } footer: {
            Text("风格默认跟着课表风格走（经典、格子与简约同一个样子）。背景图在“课表 › 背景”里设置。")
        }

        Section {
            LabeledContent("长按小组件", value: "编辑小组件")
        } header: {
            Label("每个小组件单独设置", systemImage: "hand.tap")
        } footer: {
            Text("今天的课上完后显示什么、小号显示几节课、两日课表显示哪两天、本周课表要不要周末、大号用时间线还是列表，以及这一个小组件的文字大小。")
        }

        Section {
            LabeledContent("日程小组件", value: NativeAgendaWidgetBridge.statusText)
        } header: {
            Label("日程", systemImage: "checklist")
        } footer: {
            Text("“日程”小组件列出待办和接下来两周的日程，点圆圈直接勾选完成。勾选先记在手机上，下次打开 App 时同步到网站和其他设备；只写标题、时间和地点，不带备注。")
        }
    }

    private func optionBinding(_ keyPath: WritableKeyPath<WidgetDisplayOptions, Bool>) -> Binding<Bool> {
        Binding(
            get: { options[keyPath: keyPath] },
            set: { value in
                options[keyPath: keyPath] = value
                session.widgetSettings.setScheduleWidgetDisplayOptions(options)
            }
        )
    }
}

/// The widget as it will look with the settings on this page, drawn by the
/// extension's own views from the timetable the widgets have, as it stands
/// now. Until one has been synced it is a sample day (Wednesday-like: one
/// class over, one on, two to come). The countdown and progress stand still at
/// that moment; on the home screen they run.
@available(iOS 17.0, *)
struct NativeWidgetPreview: View {
    enum Size: String, CaseIterable {
        case small, medium, large, week

        var title: String {
            switch self {
            case .small: "小号"
            case .medium: "中号"
            case .large: "大号"
            case .week: "本周"
            }
        }

        var family: WidgetFamily {
            switch self {
            case .small: .systemSmall
            case .medium: .systemMedium
            case .large, .week: .systemLarge
            }
        }

        var kind: ScheduleWidgetKind {
            switch self {
            case .small, .medium: .upcoming
            case .large: .today
            case .week: .week
            }
        }

        /// iPhone 17 Pro points.
        var points: CGSize {
            switch self {
            case .small: CGSize(width: 170, height: 170)
            case .medium: CGSize(width: 364, height: 170)
            case .large, .week: CGSize(width: 364, height: 382)
            }
        }
    }

    let size: Size
    let options: WidgetDisplayOptions
    let theme: String
    let widgetStyle: String
    /// Which widget is drawn, with its own background: a timetable widget, or
    /// the 日程 widget for the 小组件背景 page.
    var background = WidgetBackgroundKind.courses
    /// Read once: the page's switches redraw the preview many times.
    @State private var entry = NativeWidgetPreview.entry
    @State private var agendaEntry = NativeWidgetPreview.agendaEntry

    /// The widgets' settings as they are saved, for pages that do not edit them.
    init(size: Size, background: WidgetBackgroundKind = .courses) {
        let defaults = UserDefaults(suiteName: NextWidgetConfiguration.appGroup)
        self.init(size: size, options: WidgetDisplayOptions.load(defaults: defaults),
                  theme: defaults?.string(forKey: NextWidgetConfiguration.widgetThemeKey) ?? "color-glass",
                  widgetStyle: defaults?.string(forKey: NextWidgetConfiguration.widgetStyleKey) ?? "follow")
        self.background = background
    }

    init(size: Size, options: WidgetDisplayOptions, theme: String, widgetStyle: String) {
        self.size = size
        self.options = options
        self.theme = theme
        self.widgetStyle = widgetStyle
    }

    /// The pinned preview never takes more of the screen than this.
    private static let maxHeight: CGFloat = 196

    var body: some View {
        let points = size.points
        let style = widgetStyle == "follow"
            ? WidgetStyle.load(from: UserDefaults(suiteName: NextWidgetConfiguration.appGroup))
            : WidgetStyle(timetableStyle: widgetStyle)
        let overrides = ScheduleWidgetOverrides(
            family: size.family,
            style: style,
            theme: ScheduleWidgetTheme(rawValue: theme) ?? .colorGlass,
            options: Self.extensionOptions(options),
            staticClock: true
        )
        // Sized by the space there is, then the widget is scaled into it.
        Color.clear
            .aspectRatio(points.width / points.height, contentMode: .fit)
            .frame(maxWidth: points.width, maxHeight: Self.maxHeight)
            .overlay {
                GeometryReader { proxy in
                    let scale = min(proxy.size.width / points.width, proxy.size.height / points.height)
                    Group {
                        if background == .agenda {
                            AgendaWidgetView(entry: agendaEntry, overrides: overrides)
                        } else {
                            ScheduleWidgetView(kind: size.kind, entry: entry, overrides: overrides)
                        }
                    }
                        // The widgets do not follow the app's text size.
                        .dynamicTypeSize(.large)
                        .padding(16)
                        .frame(width: points.width, height: points.height)
                        .background(ScheduleWidgetBackground(style: style, kind: background))
                        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                        .shadow(color: .black.opacity(0.08), radius: 8, y: 3)
                        .scaleEffect(scale)
                        .frame(width: proxy.size.width, height: proxy.size.height)
                }
            }
            .frame(height: min(Self.maxHeight, points.height))
            .frame(maxWidth: .infinity)
            .allowsHitTesting(false)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(size.title)\(background == .agenda ? "日程" : "")小组件预览")
    }

    /// The extension reads the same JSON the app writes, so go through it.
    private static func extensionOptions(_ options: WidgetDisplayOptions) -> ScheduleWidgetDisplayOptions {
        guard let data = try? JSONEncoder().encode(options),
              let value = try? JSONDecoder().decode(ScheduleWidgetDisplayOptions.self, from: data) else { return .default }
        return value
    }

    /// What the 日程 widget would show now; a sample fortnight until the app has written its 日程.
    private static var agendaEntry: AgendaWidgetEntry {
        let now = Date()
        guard let entry = AgendaWidgetProvider.entries(at: now, filter: AgendaWidgetFilter()).first,
              case .loaded = entry.state else { return .sample(at: now) }
        return entry
    }

    /// What the widgets would show now from the timetable the app has written for them.
    private static var entry: ScheduleEntry {
        guard let record = ScheduleLocalDays.record() else { return sample }
        let now = Date()
        return ScheduleEntry(date: now, state: .loaded(ScheduleLocalDays.payload(record: record, now: now)))
    }

    /// This week with a sample timetable, at 10:20 on its Wednesday: the second class is on,
    /// with days before and after it, whatever day it really is.
    private static var sample: ScheduleEntry {
        let calendar = ChineseCalendarInfo.gregorian
        let realToday = calendar.startOfDay(for: Date())
        let today = calendar.date(byAdding: .day, value: 2 - (calendar.component(.weekday, from: realToday) + 5) % 7,
                                  to: realToday) ?? realToday
        func course(_ name: String, _ start: String, _ end: String, _ room: String, _ teacher: String) -> ScheduleCourse {
            ScheduleCourse(name: name, teacher: teacher, location: room, note: nil, slotNote: nil,
                           startTime: start, endTime: end, startSlot: nil, endSlot: nil)
        }
        let full = [
            course("药物化学", "08:00", "09:40", "A201", "王老师"),
            course("药理学", "10:00", "11:40", "B305", "李老师"),
            course("药物分析实验", "14:00", "17:20", "实验楼 B402", "陈老师"),
            course("形势与政策", "19:00", "20:40", "A102", "孙老师"),
        ]
        let light = [
            course("物理化学", "08:00", "09:40", "C101", "周老师"),
            course("体育（羽毛球）", "14:00", "15:40", "体育馆", "赵老师"),
        ]
        let sinceMonday = (calendar.component(.weekday, from: today) + 5) % 7
        // Today and every other weekday are full days, the days between are light, weekends are free.
        let days = (-sinceMonday..<(14 - sinceMonday)).map { offset -> ScheduleDay in
            let date = calendar.date(byAdding: .day, value: offset, to: today) ?? today
            let empty = ScheduleDay.empty(date: ChineseCalendarInfo.dateString(date), offset: offset)
            let weekday = empty.day ?? 1
            let courses = offset == 0 ? full : (weekday > 5 ? [] : (abs(offset) % 2 == 0 ? full : light))
            return ScheduleDay(day: empty.day, label: empty.label, date: empty.date, week: 10 + (offset + sinceMonday) / 7,
                               isToday: offset == 0, courses: courses)
        }
        let payload = SchedulePayload(
            title: nil, generatedAt: nil, cachedAt: nil, semester: nil, week: 10, currentWeek: 10, displayWeek: 10,
            strictDate: true, stale: false, today: days.first { $0.isToday == true }, days: nil, weekDays: days
        )
        return ScheduleEntry(date: today.addingTimeInterval((10 * 60 + 20) * 60), state: .loaded(payload))
    }
}

/// A sample week-view card at the chosen text size, so the setting shows what
/// it changes. NapTable's sample course, with its 3pt theme-coloured bar.
@available(iOS 17.0, *)
private struct ScheduleTextSizePreview: View {
    let scale: Double

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Capsule()
                .fill(Color.cpuBrand.opacity(0.35))
                .frame(width: 3)
            VStack(alignment: .leading, spacing: 3) {
                Text("08:30–09:15")
                    .font(.system(size: 11 * scale).monospacedDigit())
                    .foregroundStyle(.secondary)
                Text("高等数学")
                    .font(.system(size: 14 * scale, weight: .semibold))
                Text("微积分基础与习题讲解")
                    .font(.system(size: 12 * scale))
                    .foregroundStyle(.secondary)
                Text("教学楼 302")
                    .font(.system(size: 12 * scale))
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.vertical, 4)
        .animation(.smooth, value: scale)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("预览")
    }
}
