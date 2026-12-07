import PhotosUI
import SwiftUI

private struct ScheduleHasBackgroundKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var scheduleHasBackground: Bool {
        get { self[ScheduleHasBackgroundKey.self] }
        set { self[ScheduleHasBackgroundKey.self] = newValue }
    }
}

/// What the week view's cards and period labels read from the display
/// settings. The defaults are the standard look, so the day view, the share
/// picture and the style thumbnails are unchanged.
struct ScheduleWeekDisplay: Equatable {
    var textScale: CGFloat = 1
    var showTeacher = false
    var showSlotTime = true
}

private struct ScheduleWeekDisplayKey: EnvironmentKey {
    static let defaultValue = ScheduleWeekDisplay()
}

extension EnvironmentValues {
    var scheduleWeekDisplay: ScheduleWeekDisplay {
        get { self[ScheduleWeekDisplayKey.self] }
        set { self[ScheduleWeekDisplayKey.self] = newValue }
    }
}

/// The small outlined label on a course that does not run this week.
struct ScheduleOffWeekTag: View {
    var body: some View {
        Text("非本周")
            .font(.system(size: 8, weight: .semibold))
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 3)
            .padding(.vertical, 1)
            .overlay { RoundedRectangle(cornerRadius: 3).strokeBorder(lineWidth: 0.5) }
            .foregroundStyle(.secondary)
            .padding(.bottom, 2)
            .accessibilityHidden(true)
    }
}

/// The page and the editor share this renderer. The photo uses Web's centered
/// `cover` layout with one overlay, rather than multiplying two opacities.
/// Classic keeps its blue-grey gradient; the other styles sit on the system
/// grouped background, which `ThemePalette` measures its tiers against.
@available(iOS 17.0, *)
struct NativeScheduleBackground: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scheduleStyle) private var style
    let image: UIImage?
    var visibility: Double = 0.76
    var blur: Double = 0

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                if style == .classic {
                    LinearGradient(
                        colors: colorScheme == .dark
                            // Neutral, ending on the site's dark page colour (`--cpu-bg`).
                            ? [NativeSchedulePalette.RGBA(0x15181c).color, NativeSchedulePalette.RGBA(0x0e1012).color]
                            : [NativeSchedulePalette.RGBA(0xedf4ff).color, NativeSchedulePalette.RGBA(0xf7fbff).color,
                               NativeSchedulePalette.RGBA(0xf8fafc).color],
                        startPoint: .top, endPoint: .bottom
                    )
                } else {
                    Color(uiColor: .systemGroupedBackground)
                }
                if let image {
                    let radius = NativeSchedulePreferences.normalizedBlur(blur)
                    // Overscan prevents blurred edges from revealing an empty
                    // strip when using a portrait, square, or landscape photo.
                    let extra = max(8, radius * 2)
                    ZStack {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFill()
                            .frame(width: proxy.size.width + extra * 2, height: proxy.size.height + extra * 2)
                            .clipped()
                            .blur(radius: radius)
                            .position(x: proxy.size.width / 2, y: proxy.size.height / 2)
                        Self.overlayColor(dark: colorScheme == .dark, visibility: visibility,
                                          reduceTransparency: reduceTransparency)
                    }
                    // Another photo (or the other appearance's) cross-fades in as a
                    // new layer; turning the photo on or off fades it the same way.
                    .id(ObjectIdentifier(image))
                    .transition(.opacity)
                }
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
            .clipped()
            .animation(reduceMotion ? nil : .smooth, value: image.map(ObjectIdentifier.init))
            .animation(reduceMotion ? nil : .smooth, value: visibility)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// The wash laid over the photo; the crop editor lays the same one inside its frame.
    static func overlayColor(dark: Bool, visibility: Double, reduceTransparency: Bool) -> Color {
        let color = dark
            ? Color(red: 11 / 255, green: 27 / 255, blue: 24 / 255)
            : Color(red: 248 / 255, green: 251 / 255, blue: 255 / 255)
        let opacity = 1 - NativeSchedulePreferences.normalizedVisibility(visibility)
        if reduceTransparency { return color.opacity(dark ? 0.82 : 0.88) }
        return color.opacity(dark ? max(0.22, opacity * 0.58) : opacity)
    }
}

/// Match Web's translucent empty cells and readable header/axis surfaces.
@available(iOS 17.0, *)
struct NativeScheduleBackgroundSurface: View {
    enum Strength { case cell, soft }
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleHasBackground) private var hasBackground
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    var strength: Strength = .soft

    var body: some View {
        if reduceTransparency {
            NativeSchedulePalette.RGBA(colorScheme == .dark ? 0x23272c : 0xf8fafc).color
        } else {
            NativeSchedulePalette.RGBA(
                colorScheme == .dark ? (strength == .cell ? 0x1e2226 : 0x2a2f35) : 0xffffff,
                alpha: strength == .cell ? (colorScheme == .dark ? 0.52 : 0.36)
                    : (hasBackground ? 0.72 : (colorScheme == .dark ? 0.68 : 0.56))
            ).color
        }
    }
}

@available(iOS 17.0, *)
struct NativeScheduleBackgroundEditor: View {
    @ObservedObject var preferences: NativeSchedulePreferences
    var scheduleStore: NativeScheduleStore? = nil
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var systemScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appearance: Appearance = .light
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var widgetPhoto: PhotosPickerItem?
    @State private var widgetDark = false
    /// Whose background the section edits: the timetable widgets' or the 日程 widget's.
    @State private var widgetKind = WidgetBackgroundKind.courses
    @State private var widgetImages: [Bool: UIImage] = [:]
    @State private var widgetOpacity = [false: NativeWidgetBackground.opacity(.courses, dark: false),
                                        true: NativeWidgetBackground.opacity(.courses, dark: true)]
    @State private var widgetEnabled = NativeWidgetBackground.enabled(.courses)
    @State private var widgetPreviewSize = NativeWidgetPreview.Size.small
    /// Bumped when what the widgets draw has changed on disk: the preview reads it from there.
    @State private var widgetRevision = 0
    @State private var widgetCropping: CropTarget?
    @State private var confirmingWidgetRemoval = false
    @State private var confirmingRemoval = false
    @State private var cropping: CropTarget?
    @State private var isSaving = false
    @State private var errorMessage = ""

    enum Appearance: String, CaseIterable, Identifiable {
        case light = "浅色模式", dark = "深色模式"
        var id: String { rawValue }
        var isDark: Bool { self == .dark }
        var other: Appearance { self == .dark ? .light : .dark }
    }

    struct CropTarget: Identifiable {
        let image: UIImage
        /// Whose photo it is.
        let dark: Bool
        /// For a widget background: whose it is.
        var kind = WidgetBackgroundKind.courses
        /// For the timetable's photo: the appearance previewed first.
        var previewDark: Bool? = nil
        var id: Bool { dark }
    }

    /// This appearance's own image, not the one it borrows from the other.
    private var ownImage: UIImage? {
        preferences.ownBackgroundImage(dark: appearance.isDark)
    }

    /// The other appearance's own photo, which this one shows when it has none.
    private var followsOther: Bool {
        ownImage == nil && preferences.ownBackgroundImage(dark: !appearance.isDark) != nil
    }

    /// What this appearance shows, as NapTable's background slots put it.
    private var status: String {
        if ownImage != nil { return preferences.backgroundEnabled ? "已设置" : "已设置 · 未显示" }
        if followsOther { return appearance.isDark ? "跟随浅色" : "跟随深色" }
        return "未设置"
    }

    /// Opens the framing of what this appearance shows: its own photo, or
    /// the one it follows, whose framing is shared.
    private func adjustCurrentBackground() {
        let sourceDark = ownImage != nil ? appearance.isDark : !appearance.isDark
        if let image = preferences.originalBackground(dark: sourceDark) {
            cropping = CropTarget(image: image, dark: sourceDark, previewDark: appearance.isDark)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                // NapTable's heading card says what the page is for; the
                // how-to stays under the controls it explains.
                SettingsInfoCard("课表背景", systemImage: "photo",
                                 detail: "浅色插画或照片更容易看清课程。背景只保存在本机，不会上传。",
                                 iconFill: SettingsIconFill.green)
                    .padding(.horizontal, 4)

                // Off hides the photos and keeps them, framing and all.
                Toggle("显示背景图片", isOn: Binding(
                    get: { preferences.hasBackground && preferences.backgroundEnabled },
                    set: { value in
                        withAnimation(reduceMotion ? nil : .smooth) { preferences.backgroundEnabled = value }
                    }
                ))
                .font(.subheadline.weight(.medium))
                .disabled(!preferences.hasBackground)
                .padding(.horizontal, 18)
                .padding(.vertical, 12)
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20))

                Picker("外观", selection: $appearance) {
                    ForEach(Appearance.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)

                preview

                photoButtons

                if followsOther {
                    Label(appearance.isDark ? "深色模式沿用浅色的背景图；可以另选一张更暗的。"
                          : "浅色模式沿用深色的背景图；可以另选一张更亮的。",
                          systemImage: appearance.isDark ? "moon" : "sun.max")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }

                let visibilityTitle = appearance.isDark ? "深色不透明度" : "浅色不透明度"
                let visibility = preferences.backgroundVisibility(dark: appearance.isDark)
                VStack(spacing: 22) {
                    adjustment(visibilityTitle, value: Binding(
                                   get: { preferences.backgroundVisibility(dark: appearance.isDark) },
                                   set: { preferences.setBackgroundVisibility($0, dark: appearance.isDark) }),
                               range: NativeSchedulePreferences.visibilityRange, step: 0.01,
                               display: "\(Int((visibility * 100).rounded()))%")
                    adjustment("柔化程度", value: $preferences.backgroundBlur,
                               range: 0...18, step: 1,
                               display: "\(Int(preferences.backgroundBlur))")
                }
                .disabled(preferences.backgroundImage(dark: appearance.isDark) == nil || isSaving)
                .padding(18)
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20))

                Text("可以为浅色和深色模式各选一张，只设一张时两种模式共用；不透明度分别调整。用「调整背景」决定显示照片的哪一部分。")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)

                widgetSection
            }
            .padding(20)
            .frame(maxWidth: 560)
            .frame(maxWidth: .infinity)
        }
        .background(Color(uiColor: .systemGroupedBackground))
        .navigationTitle("背景")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("完成") { dismiss() }
            }
        }
        .tint(.cpuBrand)
        .animation(reduceMotion ? nil : .smooth, value: preferences.backgroundEnabled)
        .onAppear {
            appearance = systemScheme == .dark ? .dark : .light
#if DEBUG
            // `CPU_DEBUG_BACKGROUND_IMAGE=/path.jpg` sets that photo; with
            // `CPU_DEBUG_BACKGROUND_EDITOR=crop` its framing opens at once.
            let environment = ProcessInfo.processInfo.environment
            if let path = environment["CPU_DEBUG_BACKGROUND_IMAGE"], let data = FileManager.default.contents(atPath: path) {
                try? preferences.setBackgroundData(data)
                if environment["CPU_DEBUG_WIDGET_BACKGROUND"] == "1" { try? NativeWidgetBackground.set(data, kind: .courses, dark: false) }
                if environment["CPU_DEBUG_BACKGROUND_EDITOR"] == "crop", let image = preferences.originalBackground(dark: false) {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { cropping = CropTarget(image: image, dark: false) }
                }
            }
#endif
            refreshWidgetBackground()
            widgetDark = systemScheme == .dark
        }
        .onChange(of: selectedPhoto) { _, item in
            guard let item else { return }
            let dark = appearance.isDark
            load(item) { data in
                if dark { try preferences.setDarkBackgroundData(data) } else { try preferences.setBackgroundData(data) }
                // Straight on to the framing of the new photo.
                if let image = preferences.originalBackground(dark: dark) {
                    cropping = CropTarget(image: image, dark: dark, previewDark: dark)
                }
            }
            selectedPhoto = nil
        }
        .onChange(of: widgetKind) { _, _ in refreshWidgetBackground() }
        .onChange(of: widgetPhoto) { _, item in
            guard let item else { return }
            let dark = widgetDark, kind = widgetKind
            load(item) { data in
                try NativeWidgetBackground.set(data, kind: kind, dark: dark)
                refreshWidgetBackground()
                // Straight on to the framing of the new photo.
                if let image = NativeWidgetBackground.source(kind, dark: dark) {
                    widgetCropping = CropTarget(image: image, dark: dark, kind: kind)
                }
            }
            widgetPhoto = nil
        }
        .fullScreenCover(item: $widgetCropping) { target in
            // Small and large widgets are close to square; the medium one shows the middle band.
            NativeBackgroundCropEditor(image: target.image, aspect: 1,
                                       initial: NativeWidgetBackground.crop(target.kind, dark: target.dark)) { rect, _ in
                do {
                    try NativeWidgetBackground.setCrop(rect, kind: target.kind, dark: target.dark)
                    refreshWidgetBackground()
                } catch { errorMessage = "背景设置未能保存，请重试。" }
            }
        }
        .confirmationDialog("移除\(widgetDark ? "深色" : "浅色")模式的\(Self.title(widgetKind))小组件背景？",
                            isPresented: $confirmingWidgetRemoval, titleVisibility: .visible) {
            Button("移除", role: .destructive) {
                do {
                    try NativeWidgetBackground.set(nil, kind: widgetKind, dark: widgetDark)
                    refreshWidgetBackground()
                } catch { errorMessage = "图片未能移除，请重试。" }
            }
            Button("取消", role: .cancel) {}
        }
        .fullScreenCover(item: $cropping) { target in
            // A photo both appearances share can be previewed in either, each
            // with its own strength; one that belongs to a single appearance stays on it.
            let locks = preferences.ownBackgroundImage(dark: !target.dark) != nil
            NativeBackgroundCropEditor(
                image: target.image,
                aspect: WindowGeometry.size.width / max(1, WindowGeometry.size.height),
                initial: target.dark ? preferences.darkBackgroundCrop : preferences.backgroundCrop,
                visibility: .init(light: preferences.backgroundVisibility(dark: false),
                                  dark: preferences.backgroundVisibility(dark: true)),
                initialDark: locks ? target.dark : (target.previewDark ?? target.dark),
                locksAppearance: locks
            ) { rect, visibility in
                preferences.setBackgroundCrop(rect, dark: target.dark)
                guard let visibility else { return }
                if locks {
                    preferences.setBackgroundVisibility(target.dark ? visibility.dark : visibility.light, dark: target.dark)
                } else {
                    preferences.setBackgroundVisibility(visibility.light, dark: false)
                    preferences.setBackgroundVisibility(visibility.dark, dark: true)
                }
            }
        }
        .alert("背景", isPresented: Binding(
            get: { !errorMessage.isEmpty },
            set: { if !$0 { errorMessage = "" } }
        )) {
            Button("知道了", role: .cancel) { errorMessage = "" }
        } message: {
            Text(errorMessage)
        }
    }

    private func load(_ item: PhotosPickerItem, apply: @escaping (Data) throws -> Void) {
        isSaving = true
        Task {
            do {
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    throw CocoaError(.fileReadCorruptFile)
                }
                try apply(data)
            } catch {
                errorMessage = "无法读取该图片，请更换后重试。"
            }
            isSaving = false
        }
    }

    private var photoButtons: some View {
        HStack(spacing: 10) {
            PhotosPicker(selection: $selectedPhoto, matching: .images) {
                Label(isSaving ? "正在读取…" : ownImage != nil ? "更换图片" : (followsOther ? "单独设置图片" : "选择图片"),
                      systemImage: "photo.on.rectangle")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity, minHeight: 36)
            }
            .buttonStyle(.borderedProminent)
            .disabled(isSaving)

            Button {
                adjustCurrentBackground()
            } label: {
                Label("调整背景", systemImage: "crop")
                    .frame(minHeight: 36)
            }
            .buttonStyle(.bordered)
            .disabled(isSaving || (ownImage == nil && !followsOther))

            Button(role: .destructive) {
                confirmingRemoval = true
            } label: {
                Image(systemName: "trash")
                    .frame(minHeight: 36)
            }
            .buttonStyle(.bordered)
            .disabled(isSaving || ownImage == nil)
            .accessibilityLabel("移除\(appearance.rawValue)背景图片")
            .confirmationDialog("移除\(appearance.rawValue)的背景图片？", isPresented: $confirmingRemoval,
                                titleVisibility: .visible) {
                Button("移除", role: .destructive) {
                    let dark = appearance.isDark
                    do {
                        try withAnimation(reduceMotion ? nil : .smooth) {
                            if dark { try preferences.setDarkBackgroundData(nil) } else { try preferences.setBackgroundData(nil) }
                        }
                    } catch { errorMessage = "图片未能移除，请重试。" }
                }
                Button("取消", role: .cancel) {}
            } message: {
                Text(preferences.ownBackgroundImage(dark: !appearance.isDark) != nil
                     ? "移除后，\(appearance.rawValue)将改用\(appearance.other.rawValue)的图片，原图与调整记录将一并删除。"
                     : "原图与调整记录将一并删除。如仅需暂时隐藏，请关闭「显示背景图片」。")
            }
        }
    }

    /// What the two kinds of widget are called on this page.
    private static func title(_ kind: WidgetBackgroundKind) -> String {
        kind == .courses ? "课程" : "日程"
    }

    /// Reads what the widgets of the chosen kind will draw back from the App Group.
    private func refreshWidgetBackground() {
        let kind = widgetKind
        widgetImages = [false: NativeWidgetBackground.image(kind, dark: false), true: NativeWidgetBackground.image(kind, dark: true)]
            .compactMapValues { $0 }
        widgetOpacity = [false: NativeWidgetBackground.opacity(kind, dark: false), true: NativeWidgetBackground.opacity(kind, dark: true)]
        widgetEnabled = NativeWidgetBackground.enabled(kind)
        widgetRevision += 1
    }

    /// One line on what this appearance's widgets show.
    private var widgetStatus: String {
        if widgetImages.isEmpty { return "未设置图片" }
        if !widgetEnabled { return "已关闭显示" }
        if widgetImages[widgetDark] == nil { return "共用\(widgetDark ? "浅色" : "深色")图片" }
        return "不透明度 \(Int(((widgetOpacity[widgetDark] ?? 0) * 100).rounded()))%"
    }

    private var widgetSection: some View {
        let own = widgetImages[widgetDark]
        return VStack(alignment: .leading, spacing: 14) {
            HStack {
                Label("小组件背景", systemImage: "square.grid.2x2")
                    .font(.headline)
                Spacer()
                Picker("外观", selection: $widgetDark) {
                    Text("浅色").tag(false)
                    Text("深色").tag(true)
                }
                .pickerStyle(.segmented)
                .frame(width: 120)
            }
            Picker("小组件类型", selection: $widgetKind) {
                ForEach(WidgetBackgroundKind.allCases, id: \.self) { kind in
                    Text(Self.title(kind)).tag(kind)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            // The widget itself, drawn by the extension's views from the real timetable or 日程.
            NativeWidgetPreview(size: widgetPreviewSize, background: widgetKind)
                .id("\(widgetRevision)-\(widgetDark)-\(widgetKind.rawValue)")
                .environment(\.colorScheme, widgetDark ? .dark : .light)
            Picker("预览尺寸", selection: $widgetPreviewSize) {
                ForEach([NativeWidgetPreview.Size.small, .medium, .large], id: \.self) { size in
                    Text(size.title).tag(size)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            HStack {
                Text(widgetDark ? "深色模式" : "浅色模式").font(.subheadline.weight(.medium))
                Spacer()
                Text(widgetStatus).font(.subheadline).foregroundStyle(.secondary)
            }
            Toggle("显示背景图片", isOn: Binding(get: { widgetEnabled }, set: { value in
                do {
                    try NativeWidgetBackground.setEnabled(value, kind: widgetKind)
                } catch { errorMessage = "背景设置未能保存，请重试。" }
                refreshWidgetBackground()
            }))
            .font(.subheadline.weight(.medium))
            .disabled(widgetImages.isEmpty)
            HStack(spacing: 10) {
                PhotosPicker(selection: $widgetPhoto, matching: .images) {
                    Label(own != nil ? "更换图片" : (widgetImages.isEmpty ? "选择图片" : "单独设置图片"), systemImage: "photo")
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, minHeight: 36)
                }
                .buttonStyle(.borderedProminent)
                .disabled(isSaving)
                Button {
                    if let image = NativeWidgetBackground.source(widgetKind, dark: widgetDark) {
                        widgetCropping = CropTarget(image: image, dark: widgetDark, kind: widgetKind)
                    }
                } label: {
                    Label("调整背景", systemImage: "crop")
                        .frame(minHeight: 36)
                }
                .buttonStyle(.bordered)
                .disabled(isSaving || own == nil)
                Button(role: .destructive) {
                    confirmingWidgetRemoval = true
                } label: {
                    Image(systemName: "trash")
                        .frame(minHeight: 36)
                }
                .buttonStyle(.bordered)
                .disabled(isSaving || own == nil)
                .accessibilityLabel("移除\(widgetDark ? "深色" : "浅色")\(Self.title(widgetKind))小组件背景")
            }
            let opacity = widgetOpacity[widgetDark] ?? NativeWidgetBackground.opacity(widgetKind, dark: widgetDark)
            VStack(spacing: 10) {
                HStack {
                    Text("不透明度").font(.subheadline.weight(.medium))
                    Spacer()
                    Text("\(Int((opacity * 100).rounded()))%").font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
                }
                // Saved when the slider is let go: every save reloads the widgets.
                Slider(value: Binding(get: { opacity }, set: { widgetOpacity[widgetDark] = $0 }),
                       in: NativeWidgetBackground.opacityRange, step: 0.01) { editing in
                    guard !editing else { return }
                    do {
                        try NativeWidgetBackground.setOpacity(widgetOpacity[widgetDark] ?? opacity, kind: widgetKind, dark: widgetDark)
                    } catch { errorMessage = "背景设置未能保存，请重试。" }
                    refreshWidgetBackground()
                }
                .accessibilityLabel("不透明度")
                .accessibilityValue("\(Int((opacity * 100).rounded()))%")
            }
            .disabled(widgetImages.isEmpty || !widgetEnabled)
            Text("课程小组件和日程小组件的背景分开设置，浅色、深色可以各设一张；只设一张时，浅色与深色共用。图片越淡，文字越清楚。")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(18)
        .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20))
    }

    private var preview: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("效果预览").font(.subheadline.weight(.semibold))
                Spacer()
                Text(status)
                    .font(.caption).foregroundStyle(.secondary)
                    .contentTransition(.opacity)
            }
            GeometryReader { proxy in
                if let scheduleStore {
                    // Render the actual timetable, including the same crop and
                    // surfaces, at the window's aspect ratio. No sample courses.
                    let size = WindowGeometry.size
                    NativeScheduleView(store: scheduleStore, isBackgroundPreview: true)
                        .frame(width: size.width, height: size.height - 100)
                        .scaleEffect(proxy.size.width / size.width, anchor: .topLeading)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                } else {
                    NativeScheduleBackground(image: preferences.backgroundImage(dark: appearance.isDark),
                                             visibility: preferences.backgroundVisibility(dark: appearance.isDark),
                                             blur: preferences.backgroundBlur)
                    if preferences.backgroundImage(dark: appearance.isDark) == nil {
                        ContentUnavailableView("还没有设置背景图", systemImage: "photo")
                    }
                }
            }
            .environment(\.colorScheme, appearance.isDark ? .dark : .light)
            .frame(height: scheduleStore == nil ? 220 : 300)
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .strokeBorder(Color(uiColor: .separator).opacity(0.25), lineWidth: 0.7)
            }
        }
    }

    private func adjustment(_ title: String, value: Binding<Double>, range: ClosedRange<Double>, step: Double, display: String) -> some View {
        VStack(spacing: 10) {
            HStack {
                Text(title).font(.subheadline.weight(.medium))
                Spacer()
                Text(display).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            }
            Slider(value: value, in: range, step: step)
                .accessibilityLabel(title)
                .accessibilityValue(display)
        }
    }
}
