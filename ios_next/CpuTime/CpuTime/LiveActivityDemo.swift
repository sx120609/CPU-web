import SwiftUI
import UIKit

/// What a class's Live Activity looks like, played at the top of its settings: the compact
/// island, the island held open, then the lock screen before and during class. A drawing
/// made here; opening the settings never starts an ActivityKit activity.
@available(iOS 17.0, *)
struct LiveActivityDemo: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    /// 锁屏玻璃背景 is drawn as it is set.
    @ObservedObject private var controller = NativeLiveActivityController.shared
    @State private var isVisible = false
    @State private var isPaused = false
    @State private var replayID = 0
    @State private var startedAt = Date()
    @State private var frozenElapsed: TimeInterval = 0
    @State private var frameDates: [Date] = []

    private let isPad = UIDevice.current.userInterfaceIdiom == .pad
    private var stages: [LiveActivityDemoScene.Stage] { LiveActivityDemoScene.stages(isPad: isPad) }
    private var canPlay: Bool { isVisible && scenePhase == .active && !reduceMotion && !isPaused }
    private var playbackID: String { "\(canPlay)-\(replayID)" }

    var body: some View {
        TimelineView(.explicit(frameDates)) { context in
            let elapsed = canPlay && !frameDates.isEmpty
                ? min(max(context.date.timeIntervalSince(startedAt), frozenElapsed), LiveActivityDemoScene.duration)
                : frozenElapsed
            content(elapsed: elapsed)
        }
        .fixedSize(horizontal: false, vertical: true)
        .task(id: playbackID) {
            guard canPlay else { return }
            do {
                while !Task.isCancelled {
                    startedAt = Date().addingTimeInterval(-frozenElapsed)
                    // Only the transitions need frequent frames. A still scene is drawn
                    // once a second, and the hold at the end not at all.
                    frameDates = LiveActivityDemoScene.frameTimes
                        .filter { $0 >= frozenElapsed }
                        .map { startedAt.addingTimeInterval($0) }
                    try await Task.sleep(for: .seconds(
                        LiveActivityDemoScene.duration + LiveActivityDemoScene.replayPause - frozenElapsed))
                    guard !Task.isCancelled else { return }
                    frozenElapsed = 0
                }
            } catch { /* Leaving the page, pausing or replaying cancels this playback. */ }
        }
        .onAppear { isVisible = true }
        .onDisappear {
            freeze()
            isVisible = false
        }
        .onChange(of: scenePhase) { old, new in
            if old == .active, new != .active { freeze() }
        }
        .onChange(of: reduceMotion) { _, reduced in
            if reduced { freeze() }
        }
    }

    private func content(elapsed: TimeInterval) -> some View {
        VStack(spacing: 8) {
            LiveActivityDemoScene(elapsed: elapsed, artworkHeight: 300, isPad: isPad, glass: controller.glassBackground)
            HStack(spacing: 0) {
                // One dot a stage. Tapping one stops the playback on that stage.
                ForEach(stages.indices, id: \.self) { index in
                    let selected = LiveActivityDemoScene.stageIndex(at: elapsed, isPad: isPad) == index
                    Button {
                        isPaused = true
                        frameDates = []
                        frozenElapsed = stages[index].time
                    } label: {
                        Capsule()
                            .fill(selected ? Color.primary : Color.secondary.opacity(0.35))
                            .frame(width: selected ? 18 : 5, height: 5)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(stages[index].title)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
                // With Reduce Motion nothing plays: the dots alone step through the stages.
                if !reduceMotion {
                    Spacer(minLength: 12)
                    Button {
                        if canPlay { freeze() }
                        isPaused.toggle()
                    } label: {
                        controlIcon(isPaused ? "play.fill" : "pause.fill")
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(isPaused ? "播放演示" : "暂停演示")
                    Button {
                        frozenElapsed = 0
                        frameDates = []
                        isPaused = false
                        replayID += 1
                    } label: {
                        controlIcon("arrow.counterclockwise")
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("重播演示")
                }
            }
            .frame(maxWidth: reduceMotion ? 44 * CGFloat(stages.count) : 300)
        }
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity)
    }

    private func controlIcon(_ name: String) -> some View {
        Image(systemName: name)
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(.secondary)
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
    }

    /// Stop where the playback is, so that it carries on from there.
    private func freeze() {
        if !frameDates.isEmpty, !isPaused {
            frozenElapsed = min(max(Date().timeIntervalSince(startedAt), 0), LiveActivityDemoScene.duration)
        }
        frameDates = []
    }
}

/// The drawing itself, a function of the seconds played. Coordinates are those of a
/// 402-point iPhone screen, scaled down as a whole, and the island and the card are laid
/// out as the widget extension lays out the real ones (`ScheduleWidgets.swift`), whose
/// views the app does not compile. An iPad has no Dynamic Island: it plays the lock screen
/// half only, on a landscape 1180-point screen.
@available(iOS 17.0, *)
struct LiveActivityDemoScene: View {
    static let duration: TimeInterval = 15
    static let replayPause: TimeInterval = 2
    typealias Stage = (time: TimeInterval, title: String)
    private static let phoneStages: [Stage] = [
        (0, "主屏幕 · 紧凑灵动岛"), (3.6, "长按展开灵动岛"),
        (7.6, "锁屏 · 即将上课"), (12.4, "锁屏 · 上课中")
    ]
    private static let padStages: [Stage] = [(0, "锁屏 · 即将上课"), (12.4, "锁屏 · 上课中")]

    static func stages(isPad: Bool) -> [Stage] { isPad ? padStages : phoneStages }
    /// When the finger comes down, the island opens, and the phone locks.
    private static let transitions = [2.0, 2.8, 6.8]
    static let frameTimes: [TimeInterval] = {
        let seconds = (0...Int(duration)).map { $0 * 25 }
        let motion = transitions.flatMap { start in (0...20).map { Int((start * 25).rounded()) + $0 } }
        return Array(Set(seconds + motion)).sorted().map { Double($0) / 25 }
    }()

    static func stageIndex(at elapsed: TimeInterval, isPad: Bool = false) -> Int {
        if isPad { return elapsed >= 12 ? 1 : 0 }
        if elapsed >= 12 { return 3 }
        if elapsed >= 7.2 { return 2 }
        if elapsed >= 3.2 { return 1 }
        return 0
    }

    let elapsed: TimeInterval
    var artworkHeight: CGFloat = 426
    var isPad = false
    /// 锁屏玻璃背景, which only iOS 26 and later can draw.
    var glass = true
    @Environment(\.colorScheme) private var colorScheme

    private let screenWidth: CGFloat = 402
    private let screenHeight: CGFloat = 874
    private let padSize = CGSize(width: 1180, height: 820)
    private let padBezel: CGFloat = 24
    private var stageTitle: String { Self.stages(isPad: isPad)[Self.stageIndex(at: elapsed, isPad: isPad)].title }
    private var scale: CGFloat { (artworkHeight - 12) / screenHeight }
    // The activity's own colours (`ScheduleLiveActivityPalette`).
    private let brand = Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255)
    private let accent = Color(red: 70 / 255, green: 216 / 255, blue: 187 / 255)
    private let secondaryInk = Color(white: 0.83)
    private let surface = Color(red: 18 / 255, green: 23 / 255, blue: 24 / 255)
    private var expanded: Double { progress(2.8) * (1 - progress(6.8)) }
    private var locked: Double { progress(6.8) }
    private var inClass: Bool { elapsed >= 12 }
    private var usesGlass: Bool {
        if #available(iOS 26.0, *) { return glass }
        return false
    }
    /// Twelve seconds to the bell, then the 45 minutes of the class.
    private var countdown: String {
        let seconds = inClass ? 45 * 60 - Int(elapsed - 12) : max(0, 12 - Int(elapsed))
        return String(format: "%02d:%02d", seconds / 60, seconds % 60)
    }

    var body: some View {
        VStack(spacing: 14) {
            Group {
                if isPad { pad } else { phone }
            }
            .frame(maxWidth: .infinity)
            .frame(height: artworkHeight)
            .clipped()
            .accessibilityHidden(true)
            Text(stageTitle)
                .font(.subheadline.weight(.medium))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 8)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("实时活动效果示意。\(stageTitle)。药理学，药学楼 302，08:00 至 08:45，\(inClass ? "距下课" : "距上课") \(countdown)。")
    }

    /// 0 to 1 over `duration` from `start`, eased at both ends.
    private func progress(_ start: Double, duration: Double = 0.8) -> Double {
        let value = min(max((elapsed - start) / duration, 0), 1)
        return value * value * (3 - 2 * value)
    }

    private var phone: some View {
        let shape = RoundedRectangle(cornerRadius: 65.6 * scale, style: .continuous)
        return shape.fill(.black)
            .frame(width: (screenWidth + 21.2) * scale, height: (screenHeight + 21.2) * scale)
            .overlay {
                // As an overlay the full-size drawing stays out of the Form row's
                // measuring: only the small phone's outline takes part in layout.
                screen
                    .frame(width: screenWidth, height: screenHeight)
                    .clipShape(RoundedRectangle(cornerRadius: 54, style: .continuous))
                    .scaleEffect(scale)
            }
            .clipShape(shape)
            .overlay {
                shape.strokeBorder(Color.white.opacity(colorScheme == .dark ? 0.25 : 0.12), lineWidth: 1)
            }
    }

    /// Fitted to the row's width as well: a landscape iPad is wider than it is tall.
    private var pad: some View {
        GeometryReader { geometry in
            let outer = CGSize(width: padSize.width + padBezel * 2, height: padSize.height + padBezel * 2)
            let scale = min((artworkHeight - 12) / outer.height, max(0, geometry.size.width - 24) / outer.width)
            let shape = RoundedRectangle(cornerRadius: (18 + padBezel) * scale, style: .continuous)
            shape.fill(.black)
                .frame(width: outer.width * scale, height: outer.height * scale)
                .overlay {
                    padLockScreen
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .scaleEffect(scale)
                }
                .clipShape(shape)
                .overlay {
                    shape.strokeBorder(Color.white.opacity(colorScheme == .dark ? 0.25 : 0.12), lineWidth: 1)
                }
                .frame(width: geometry.size.width, height: geometry.size.height)
        }
    }

    private var padLockScreen: some View {
        ZStack(alignment: .top) {
            wallpaper(padSize)
            VStack(spacing: 0) {
                Image(systemName: "lock.fill").font(.system(size: 19))
                    .padding(.top, 34)
                Text("4 月 7 日 星期三").font(.system(size: 22, weight: .medium))
                    .padding(.top, 22)
                Text(inClass ? "8:00" : "7:59")
                    .font(.system(size: 118, weight: .semibold, design: .rounded))
                Spacer()
                lockActivity
                    .frame(width: 440)
                    .padding(.bottom, 56)
            }
            .foregroundStyle(.white)
            Capsule().fill(.white.opacity(0.8))
                .frame(width: 200, height: 5)
                .frame(maxHeight: .infinity, alignment: .bottom)
                .padding(.bottom, 9)
        }
        .frame(width: padSize.width, height: padSize.height)
        .clipped()
    }

    private var screen: some View {
        ZStack(alignment: .top) {
            wallpaper(CGSize(width: screenWidth, height: screenHeight))
            homeScreen
                .opacity(1 - locked)
                .blur(radius: 5 * expanded)
            Color.black.opacity(0.12 * expanded)
            lockScreen.opacity(locked)
            statusBar.opacity((1 - locked) * (1 - expanded))
            island.padding(.top, 12)
            Capsule().fill(.white.opacity(0.8))
                .frame(width: 134, height: 5)
                .frame(maxHeight: .infinity, alignment: .bottom)
                .padding(.bottom, 9)
        }
        .frame(width: screenWidth, height: screenHeight)
        .clipped()
    }

    private func wallpaper(_ size: CGSize) -> some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.16, green: 0.17, blue: 0.24),
                                    Color(red: 0.34, green: 0.32, blue: 0.38),
                                    Color(red: 0.61, green: 0.52, blue: 0.49)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
            Ellipse()
                .fill(LinearGradient(colors: [.white.opacity(0.17), .clear],
                                     startPoint: .topTrailing, endPoint: .bottomLeading))
                .frame(width: 520, height: 1000)
                .rotationEffect(.degrees(32))
                .offset(x: 210, y: 190)
            Ellipse()
                .fill(.black.opacity(0.15))
                .frame(width: 440, height: 960)
                .rotationEffect(.degrees(32))
                .offset(x: -180, y: 180)
        }
        .frame(width: size.width, height: size.height)
        .clipped()
    }

    private var statusBar: some View {
        HStack(spacing: 6) {
            Text("7:59").font(.system(size: 15, weight: .semibold))
            Spacer()
            Image(systemName: "wifi").font(.system(size: 12, weight: .semibold))
            Image(systemName: "battery.100percent").font(.system(size: 17))
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 28)
        .padding(.top, 24)
    }

    private var homeScreen: some View {
        VStack(spacing: 30) {
            HStack(spacing: 27) {
                homeIcon("药大拾间", symbol: nil, color: .white)
                homeIcon("日历", symbol: "calendar", color: .white)
                homeIcon("照片", symbol: "photo", color: Color(red: 0.7, green: 0.48, blue: 0.43))
                homeIcon("时钟", symbol: "clock.fill", color: Color(white: 0.1))
            }
            HStack(spacing: 27) {
                homeIcon("天气", symbol: "cloud.sun.fill", color: Color(red: 0.32, green: 0.56, blue: 0.7))
                homeIcon("备忘录", symbol: "note.text", color: Color(red: 0.75, green: 0.63, blue: 0.3))
                homeIcon("地图", symbol: "map.fill", color: Color(red: 0.4, green: 0.6, blue: 0.48))
                homeIcon("设置", symbol: "gearshape.fill", color: Color(white: 0.43))
            }
            Spacer()
            HStack(spacing: 5) {
                Circle().fill(.white).frame(width: 5, height: 5)
                Circle().fill(.white.opacity(0.35)).frame(width: 5, height: 5)
            }
            HStack(spacing: 30) {
                dockIcon("phone.fill", color: Color(red: 0.29, green: 0.62, blue: 0.4))
                dockIcon("safari.fill", color: Color(red: 0.3, green: 0.56, blue: 0.74))
                dockIcon("message.fill", color: Color(red: 0.29, green: 0.62, blue: 0.4))
            }
            .padding(20)
            .frame(maxWidth: .infinity)
            .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 38))
            .overlay { RoundedRectangle(cornerRadius: 38).strokeBorder(.white.opacity(0.15), lineWidth: 0.5) }
        }
        .padding(.horizontal, 26)
        .padding(.top, 102)
        .padding(.bottom, 27)
        .frame(width: screenWidth, height: screenHeight)
    }

    private func homeIcon(_ title: String, symbol: String?, color: Color) -> some View {
        VStack(spacing: 8) {
            if let symbol {
                dockIcon(symbol, color: color)
            } else {
                activityLogo(size: 60)
            }
            Text(title).font(.system(size: 11)).foregroundStyle(.white)
                .fixedSize()
        }
        .frame(width: 60)
    }

    private func dockIcon(_ symbol: String, color: Color) -> some View {
        Image(systemName: symbol)
            .font(.system(size: 34))
            .foregroundStyle(color == .white ? Color(white: 0.2) : .white)
            .frame(width: 60, height: 60)
            .background(color, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    /// The island: compact, growing into the expanded one while held, and back to the bare
    /// cut-out once the phone is locked.
    private var island: some View {
        let width = 222 + 154 * expanded - 96 * locked
        let height = 37 + 119 * expanded
        let shape = RoundedRectangle(cornerRadius: 18.5 + 29.5 * expanded, style: .continuous)
        return shape.fill(.black)
            .frame(width: width, height: height)
            .overlay {
                shape.strokeBorder(.white.opacity(0.07), lineWidth: 0.5)
            }
            .overlay(alignment: .top) {
                // Before class the left of the compact island is the room to walk to.
                HStack {
                    Text("药学楼 302")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(accent)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .frame(maxWidth: 62, alignment: .leading)
                    Spacer()
                    Text(countdown)
                        .font(.system(size: 15, weight: .semibold, design: .rounded).monospacedDigit())
                        .foregroundStyle(accent)
                }
                .padding(.horizontal, 10)
                .frame(height: 37)
                .opacity((1 - progress(2.8, duration: 0.18)) * (1 - locked))
            }
            .overlay(alignment: .top) {
                expandedActivity
                    .opacity(progress(3.05, duration: 0.25) * (1 - progress(6.8, duration: 0.18)))
            }
            .clipShape(shape)
            .overlay(alignment: .trailing) {
                // The finger that holds the island open.
                Circle()
                    .fill(.white.opacity(0.12))
                    .overlay { Circle().strokeBorder(.white.opacity(0.6), lineWidth: 1) }
                    .frame(width: 34, height: 34)
                    .offset(x: 9, y: 13)
                    .opacity(progress(2.0) * (1 - progress(2.8)))
            }
    }

    private var expandedActivity: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                HStack(spacing: 6) {
                    activityLogo(size: 22)
                    Text("即将上课")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(accent)
                }
                Spacer()
                countdownLabel(size: 21, spacing: 0)
            }
            .frame(height: 38)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("药理学").font(.system(size: 19, weight: .bold))
                Spacer(minLength: 8)
                Text("08:00–08:45").font(.system(size: 11, weight: .medium, design: .rounded).monospacedDigit())
                    .foregroundStyle(secondaryInk)
            }
            .padding(.top, 13)
            courseDetails()
                .padding(.top, 6)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 23)
        // The empty middle of this top row is the camera's.
        .padding(.top, 28)
        .frame(width: 376, height: 156, alignment: .top)
    }

    /// The room, then the teacher and the period. On glass the room steps back to their grey.
    private func courseDetails(onGlass: Bool = false) -> some View {
        HStack(spacing: 10) {
            Text("药学楼 302").font(.system(size: 13, weight: .medium))
                .foregroundStyle(onGlass ? secondaryInk : .white)
                .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 6) {
                Text("李老师")
                Text("第 1 节")
            }
            .font(.system(size: 12, weight: .regular))
            .foregroundStyle(secondaryInk)
        }
    }

    private func countdownLabel(size: CGFloat, spacing: CGFloat) -> some View {
        VStack(alignment: .trailing, spacing: spacing) {
            Text(inClass ? "距下课" : "距上课").font(.system(size: 11, weight: .medium))
                .foregroundStyle(secondaryInk)
            Text(countdown)
                .font(.system(size: size, weight: .medium, design: .rounded).monospacedDigit())
                .foregroundStyle(accent)
        }
        .fixedSize()
    }

    private var lockScreen: some View {
        VStack(spacing: 0) {
            Image(systemName: "lock.fill").font(.system(size: 19))
                .padding(.top, 87)
            Text("4 月 7 日 星期三").font(.system(size: 20, weight: .medium))
                .padding(.top, 18)
            Text(inClass ? "8:00" : "7:59")
                .font(.system(size: 96, weight: .semibold, design: .rounded))
                .padding(.top, 1)
            Spacer()
            lockActivity
                .padding(.horizontal, 16)
                .padding(.bottom, 62)
            HStack {
                lockControl("flashlight.off.fill")
                Spacer()
                lockControl("camera.fill")
            }
            .padding(.horizontal, 44)
            .padding(.bottom, 49)
        }
        .foregroundStyle(.white)
        .frame(width: screenWidth, height: screenHeight)
    }

    /// The lock screen card of one class: the progress line is there only in class.
    private var lockActivity: some View {
        let shape = RoundedRectangle(cornerRadius: 28, style: .continuous)
        return VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .center, spacing: 10) {
                activityLogo(size: 34)
                VStack(alignment: .leading, spacing: 4) {
                    Text("药理学").font(.system(size: 19, weight: .bold))
                    Text("08:00–08:45").font(.system(size: 12, weight: .medium, design: .rounded).monospacedDigit())
                        .foregroundStyle(secondaryInk)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                countdownLabel(size: 25, spacing: 3)
            }
            courseDetails(onGlass: usesGlass)
            if inClass {
                GeometryReader { geometry in
                    Capsule().fill(.white.opacity(0.16))
                        .overlay(alignment: .leading) {
                            Capsule().fill(accent).frame(width: max(3, geometry.size.width * 0.015))
                        }
                }
                .frame(height: 4)
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 21)
        .padding(.vertical, 14)
        .background {
            if #available(iOS 26.0, *), usesGlass {
                // Dark glass over a black tint, as the widget asks the system for.
                shape.fill(.clear)
                    .glassEffect(.regular.tint(.black.opacity(0.6)), in: shape)
                    .environment(\.colorScheme, .dark)
            } else {
                // The solid surface, with the brand's wash from its top corner.
                shape.fill(surface)
                    .overlay {
                        shape.fill(LinearGradient(colors: [brand.opacity(0.2), .clear],
                                                  startPoint: .topLeading, endPoint: .bottomTrailing))
                    }
            }
        }
        .overlay {
            shape.strokeBorder(.white.opacity(0.14), lineWidth: 0.7)
        }
    }

    private func activityLogo(size: CGFloat) -> some View {
        Image("CPULogo").resizable().scaledToFit()
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 18 / 84, style: .continuous))
    }

    private func lockControl(_ symbol: String) -> some View {
        Image(systemName: symbol).font(.system(size: 20))
            .frame(width: 48, height: 48)
            .background(.black.opacity(0.22), in: Circle())
    }
}
