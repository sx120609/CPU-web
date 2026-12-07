import SwiftUI

/// Picks the part of a photo the timetable shows, at the screen's shape: drag
/// to move it, pinch to zoom. Like setting a wallpaper. The result is a
/// rectangle in fractions of the image; nil means the default (the whole
/// photo filling the screen, centred).
///
/// For the timetable's photo the frame also shows an outline of the timetable
/// over the photo at the chosen strength, so it is plain whether the courses
/// will still read; framing and strength are kept only when confirmed.
@available(iOS 17.0, *)
struct NativeBackgroundCropEditor: View {
    /// How much of the photo shows, in light and in dark appearance.
    struct Visibility: Equatable {
        var light: Double
        var dark: Double
    }

    let image: UIImage
    /// Width over height of the area the background fills.
    let aspect: CGFloat
    let initial: CGRect?
    /// The timetable photo's strengths; nil for a widget photo, which sets its
    /// own on the background page.
    let visibility: Visibility?
    /// The appearance shown first.
    let initialDark: Bool
    /// The other appearance has its own photo, so this one belongs to one
    /// appearance only: the preview stays on it and sets only its strength.
    let locksAppearance: Bool
    let onDone: (CGRect?, Visibility?) -> Void

    init(image: UIImage, aspect: CGFloat, initial: CGRect?, visibility: Visibility? = nil,
         initialDark: Bool = false, locksAppearance: Bool = false,
         onDone: @escaping (CGRect?, Visibility?) -> Void) {
        self.image = image
        self.aspect = aspect
        self.initial = initial
        self.visibility = visibility
        self.initialDark = initialDark
        self.locksAppearance = locksAppearance
        self.onDone = onDone
    }

    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @State private var scale: CGFloat = 1
    @State private var offset: CGSize = .zero
    @State private var pinch: CGFloat = 1
    @State private var drag: CGSize = .zero
    @State private var frame: CGRect = .zero
    @State private var placed = false
    /// While the photo is moved or sized, the frame shows it plainly to line it up.
    @State private var adjusting = false
    @State private var previewDark = false
    @State private var draft: Visibility?

    static let maximumScale: CGFloat = 4

    var body: some View {
        NavigationStack {
            GeometryReader { proxy in
                let crop = cropFrame(in: proxy.size)
                let shown = displayedSize(for: crop, scale: min(Self.maximumScale, max(1, scale * pinch)))
                let center = clamped(offset: CGSize(width: offset.width + drag.width, height: offset.height + drag.height),
                                     crop: crop, shown: shown)
                ZStack {
                    Color.black.ignoresSafeArea()
                    Image(uiImage: image)
                        .resizable()
                        .frame(width: shown.width, height: shown.height)
                        .position(x: crop.midX + center.width, y: crop.midY + center.height)
                    if let draft {
                        // Inside the frame: the photo as the timetable will show it.
                        ZStack {
                            NativeScheduleBackground.overlayColor(
                                dark: previewDark,
                                visibility: previewDark ? draft.dark : draft.light,
                                reduceTransparency: reduceTransparency
                            )
                            NativeBackgroundCropSilhouette()
                        }
                        .environment(\.colorScheme, previewDark ? .dark : .light)
                        .environment(\.scheduleHasBackground, true)
                        .frame(width: crop.width, height: crop.height)
                        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                        .position(x: crop.midX, y: crop.midY)
                        .opacity(adjusting ? 0 : 1)
                        .animation(reduceMotion ? nil : .smooth, value: adjusting)
                        .allowsHitTesting(false)
                    }
                    // Everything outside the frame dimmed, the frame itself outlined.
                    Rectangle()
                        .fill(Color.black.opacity(0.55))
                        .mask {
                            Rectangle()
                                .overlay {
                                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                                        .frame(width: crop.width, height: crop.height)
                                        .position(x: crop.midX, y: crop.midY)
                                        .blendMode(.destinationOut)
                                }
                                .compositingGroup()
                        }
                        .allowsHitTesting(false)
                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .strokeBorder(.white, lineWidth: 2)
                        .frame(width: crop.width, height: crop.height)
                        .shadow(color: .black.opacity(0.35), radius: 3)
                        .position(x: crop.midX, y: crop.midY)
                        .allowsHitTesting(false)
                    if draft == nil || adjusting { thirds(crop) }
                }
                .contentShape(Rectangle())
                .gesture(
                    SimultaneousGesture(
                        DragGesture()
                            .onChanged {
                                drag = $0.translation
                                adjusting = true
                            }
                            .onEnded { value in
                                adjusting = false
                                offset = clamped(offset: CGSize(width: offset.width + value.translation.width,
                                                                height: offset.height + value.translation.height),
                                                 crop: crop, shown: shown)
                                drag = .zero
                            },
                        MagnifyGesture()
                            .onChanged {
                                pinch = $0.magnification
                                adjusting = true
                            }
                            .onEnded { value in
                                adjusting = false
                                scale = min(Self.maximumScale, max(1, scale * value.magnification))
                                pinch = 1
                                offset = clamped(offset: offset, crop: crop, shown: displayedSize(for: crop, scale: scale))
                            }
                    )
                )
                .onTapGesture(count: 2) { restore() }
                .accessibilityElement()
                .accessibilityLabel("背景预览")
                .accessibilityHint("拖动调整位置，双指缩放调整大小，轻点两下还原")
                .onAppear {
                    frame = crop
                    guard !placed else { return }
                    placed = true
                    previewDark = initialDark
                    draft = visibility
                    place(initial, crop: crop)
                }
                .onChange(of: proxy.size) { _, size in frame = cropFrame(in: size) }
                .onChange(of: scale) { _, value in
                    offset = clamped(offset: offset, crop: frame, shown: displayedSize(for: frame, scale: value))
                }
            }
            .navigationTitle(visibility != nil && locksAppearance ? (previewDark ? "调整深色背景" : "调整浅色背景") : "调整背景")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.black, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    // Leaving without confirming keeps the photo as it was.
                    Button("取消", systemImage: "xmark") { dismiss() }
                        .scheduleDismissButtonStyle()
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("确认", systemImage: "checkmark") {
                        onDone(result(), draft)
                        dismiss()
                    }
                    .scheduleSaveButtonStyle()
                    .tint(.cpuBrand)
                }
            }
            .safeAreaInset(edge: .bottom) { controls }
        }
        .tint(.white)
    }

    private var controls: some View {
        VStack(spacing: 10) {
            HStack {
                Text("大小")
                Slider(value: $scale, in: 1...Self.maximumScale) { editing in
                    adjusting = editing
                }
                .accessibilityLabel("背景大小")
                Text("\(Int((scale * 100).rounded()))%")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .frame(width: 44, alignment: .trailing)
            }
            if draft != nil {
                if !locksAppearance {
                    Picker("预览外观", selection: $previewDark) {
                        Text("浅色模式").tag(false)
                        Text("深色模式").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                    Text("共用图片的位置和大小同步，不透明度分别调整。")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                let title = previewDark ? "深色不透明度" : "浅色不透明度"
                HStack {
                    Text(title)
                    Slider(value: currentVisibility, in: NativeSchedulePreferences.visibilityRange, step: 0.01)
                        .accessibilityLabel(title)
                    Text("\(Int((currentVisibility.wrappedValue * 100).rounded()))%")
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                        .frame(width: 44, alignment: .trailing)
                }
            }
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Label("白框外的变暗区域将被裁去", systemImage: "crop")
                        .font(.footnote.weight(.medium))
                    Text("拖动调整位置，双指缩放调整大小")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button("还原", systemImage: "arrow.counterclockwise") { restore() }
                    .font(.footnote)
                    .disabled(scale == 1 && offset == .zero)
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .environment(\.colorScheme, .dark)
    }

    /// The slider follows the appearance being previewed.
    private var currentVisibility: Binding<Double> {
        Binding(
            get: { draft.map { previewDark ? $0.dark : $0.light } ?? 0.76 },
            set: { value in
                guard var next = draft else { return }
                if previewDark { next.dark = value } else { next.light = value }
                draft = next
            }
        )
    }

    private func restore() {
        withAnimation(reduceMotion ? nil : .snappy) { scale = 1; offset = .zero }
    }

    private func thirds(_ crop: CGRect) -> some View {
        Path { path in
            for index in 1...2 {
                let x = crop.minX + crop.width * CGFloat(index) / 3
                let y = crop.minY + crop.height * CGFloat(index) / 3
                path.move(to: CGPoint(x: x, y: crop.minY)); path.addLine(to: CGPoint(x: x, y: crop.maxY))
                path.move(to: CGPoint(x: crop.minX, y: y)); path.addLine(to: CGPoint(x: crop.maxX, y: y))
            }
        }
        .stroke(.white.opacity(0.22), lineWidth: 0.6)
        .allowsHitTesting(false)
    }

    /// The largest rectangle of the screen's shape that fits with a margin.
    private func cropFrame(in size: CGSize) -> CGRect {
        let available = CGSize(width: max(1, size.width - 48), height: max(1, size.height - 70))
        let width = min(available.width, available.height * aspect)
        let height = width / aspect
        return CGRect(x: (size.width - width) / 2, y: (size.height - height) / 2 - 10, width: width, height: height)
    }

    /// The image at `scale` times the size that just fills the frame.
    private func displayedSize(for crop: CGRect, scale: CGFloat) -> CGSize {
        let fill = max(crop.width / image.size.width, crop.height / image.size.height)
        return CGSize(width: image.size.width * fill * scale, height: image.size.height * fill * scale)
    }

    /// An offset of the image's centre from the frame's that keeps the frame covered.
    private func clamped(offset: CGSize, crop: CGRect, shown: CGSize) -> CGSize {
        let maxX = max(0, (shown.width - crop.width) / 2)
        let maxY = max(0, (shown.height - crop.height) / 2)
        return CGSize(width: min(maxX, max(-maxX, offset.width)), height: min(maxY, max(-maxY, offset.height)))
    }

    private func place(_ rect: CGRect?, crop: CGRect) {
        guard let rect, rect.width > 0, rect.height > 0 else { return }
        let fill = max(crop.width / image.size.width, crop.height / image.size.height)
        let target = crop.width / (rect.width * image.size.width * fill)
        scale = min(Self.maximumScale, max(1, target))
        let shown = displayedSize(for: crop, scale: scale)
        let originX = crop.minX - rect.minX * shown.width
        let originY = crop.minY - rect.minY * shown.height
        offset = clamped(offset: CGSize(width: originX + shown.width / 2 - crop.midX,
                                        height: originY + shown.height / 2 - crop.midY),
                         crop: crop, shown: shown)
    }

    private func result() -> CGRect? {
        guard scale > 1.001 || abs(offset.width) > 0.5 || abs(offset.height) > 0.5, frame.width > 0 else { return nil }
        let shown = displayedSize(for: frame, scale: scale)
        let originX = frame.midX + offset.width - shown.width / 2
        let originY = frame.midY + offset.height - shown.height / 2
        return NativeSchedulePreferences.normalizedCrop(CGRect(
            x: (frame.minX - originX) / shown.width, y: (frame.minY - originY) / shown.height,
            width: frame.width / shown.width, height: frame.height / shown.height
        ))
    }
}

/// A timetable outline for the crop frame: the header's controls, the period
/// axis and five days of cells with a few courses, in the timetable's own
/// translucent surfaces, so the photo is judged under what will cover it.
/// Laid out on a phone-sized canvas and scaled to the frame.
@available(iOS 17.0, *)
struct NativeBackgroundCropSilhouette: View {
    @Environment(\.colorScheme) private var colorScheme
    private static let canvas = CGSize(width: 390, height: 660)
    private static let axisWidth: CGFloat = 42
    private static let rowHeight: CGFloat = 56
    private static let gap: CGFloat = 5
    private static let periods = 8
    /// Day, first period and length of the sample courses.
    private static let courses: [(Int, Int, Int)] = [(0, 0, 2), (1, 2, 2), (2, 0, 2), (2, 4, 2), (3, 2, 2), (4, 4, 2), (0, 6, 2)]

    var body: some View {
        GeometryReader { proxy in
            let scale = max(0, min(proxy.size.width / Self.canvas.width, proxy.size.height / Self.canvas.height))
            VStack(spacing: 20) {
                HStack(spacing: 12) {
                    Capsule().fill(surface).frame(width: 164)
                    Spacer(minLength: 0)
                    Capsule().fill(surface).frame(width: 110)
                }
                .frame(height: 32)
                .padding(.top, 44)
                timetable
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .frame(width: Self.canvas.width, height: Self.canvas.height, alignment: .top)
            .scaleEffect(scale, anchor: .topLeading)
            .frame(width: Self.canvas.width * scale, height: Self.canvas.height * scale, alignment: .topLeading)
            .frame(width: proxy.size.width, height: proxy.size.height, alignment: .top)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private var surface: Color {
        colorScheme == .dark ? Color.white.opacity(0.16) : Color.white.opacity(0.78)
    }

    private var columnWidth: CGFloat {
        (Self.canvas.width - 32 - Self.axisWidth - 5 * Self.gap) / 5
    }

    private var timetable: some View {
        HStack(alignment: .top, spacing: Self.gap) {
            VStack(spacing: Self.gap) {
                Color.clear.frame(height: 30)
                ForEach(0..<Self.periods, id: \.self) { _ in
                    RoundedRectangle(cornerRadius: 3)
                        .fill(surface)
                        .frame(width: 22, height: 8)
                        .frame(width: Self.axisWidth, height: Self.rowHeight)
                }
            }
            ForEach(0..<5, id: \.self) { day in
                VStack(spacing: Self.gap) {
                    RoundedRectangle(cornerRadius: 4)
                        .fill(surface)
                        .frame(width: columnWidth * 0.6, height: 12)
                        .frame(height: 30)
                    ZStack(alignment: .top) {
                        VStack(spacing: Self.gap) {
                            ForEach(0..<Self.periods, id: \.self) { _ in
                                NativeScheduleBackgroundSurface(strength: .cell)
                                    .frame(height: Self.rowHeight)
                                    .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                            }
                        }
                        ForEach(Array(Self.courses.enumerated()), id: \.offset) { _, course in
                            if course.0 == day {
                                RoundedRectangle(cornerRadius: 11, style: .continuous)
                                    .fill(Color.cpuBrand.opacity(colorScheme == .dark ? 0.55 : 0.42))
                                    .frame(height: Self.rowHeight * CGFloat(course.2) + Self.gap * CGFloat(course.2 - 1))
                                    .offset(y: (Self.rowHeight + Self.gap) * CGFloat(course.1))
                            }
                        }
                    }
                }
                .frame(width: columnWidth)
            }
        }
    }
}
