import SwiftUI

/// Fireworks over a holiday's empty day: a few bursts from a point, sparks
/// flying out under gravity and fading. Drawn in one Canvas from a fixed seed,
/// so every play looks the same and costs little; nothing is shown with
/// Reduce Motion.
@available(iOS 17.0, *)
struct ScheduleFireworks: View {
    /// When the show began; it lasts `duration`.
    let startedAt: Date
    var duration: Double = ScheduleFireworks.showDuration
    /// The party popper, in this view's coordinates. The burst that opens the
    /// show goes up from it; nil keeps that burst over the middle.
    var origin: CGPoint? = nil

    /// From the first burst to the last spark gone.
    static let showDuration: Double = 3.2

    private struct Spark {
        let burst: Int
        let angle: Double
        let speed: Double
        let size: Double
        let hue: Double
    }

    private struct Burst {
        let x: Double
        let y: Double
        let delay: Double
        let hue: Double
    }

    private static let bursts: [Burst] = [
        Burst(x: 0.5, y: 0.34, delay: 0.0, hue: 0.98),
        Burst(x: 0.24, y: 0.22, delay: 0.35, hue: 0.12),
        Burst(x: 0.77, y: 0.26, delay: 0.6, hue: 0.55),
        Burst(x: 0.38, y: 0.12, delay: 1.0, hue: 0.82),
        Burst(x: 0.66, y: 0.42, delay: 1.25, hue: 0.32),
    ]

    private static let sparks: [Spark] = {
        var result: [Spark] = []
        var seed: UInt64 = 0x9E3779B97F4A7C15
        func next() -> Double {
            seed = seed &* 6364136223846793005 &+ 1442695040888963407
            return Double(seed >> 11) / Double(1 << 53)
        }
        for (index, burst) in bursts.enumerated() {
            let count = 36
            for spark in 0..<count {
                let angle = Double(spark) / Double(count) * 2 * .pi + next() * 0.2
                result.append(Spark(burst: index, angle: angle, speed: 0.55 + next() * 0.45,
                                    size: 3 + next() * 2.8, hue: burst.hue + (next() - 0.5) * 0.08))
            }
        }
        return result
    }()

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 60)) { context in
            let elapsed = context.date.timeIntervalSince(startedAt)
            Canvas { graphics, size in
                let side = min(size.width, size.height)
                let reach = side * 0.32
                // As in NapTable, the first burst stands a quarter of the
                // short side above the popper, as if it had been shot up.
                let centres = Self.bursts.enumerated().map { index, burst -> CGPoint in
                    if index == 0, let origin {
                        return CGPoint(x: origin.x, y: max(reach * 0.5, origin.y - side * 0.25))
                    }
                    return CGPoint(x: burst.x * size.width, y: burst.y * size.height)
                }
                for spark in Self.sparks {
                    let burst = Self.bursts[spark.burst]
                    let centre = centres[spark.burst]
                    let t = elapsed - burst.delay
                    guard t > 0, t < 1.8 else { continue }
                    let progress = 1 - pow(1 - min(t / 1.1, 1), 3)
                    let distance = reach * spark.speed * progress
                    let x = centre.x + cos(spark.angle) * distance
                    let y = centre.y + sin(spark.angle) * distance + 40 * t * t
                    let fade = max(0, 1 - t / 1.8)
                    let color = Color(hue: spark.hue.truncatingRemainder(dividingBy: 1), saturation: 0.85, brightness: 1)
                    let radius = spark.size * (0.6 + 0.4 * fade)
                    graphics.opacity = fade
                    graphics.fill(Path(ellipseIn: CGRect(x: x - radius, y: y - radius, width: radius * 2, height: radius * 2)),
                                  with: .color(color))
                    // A short trail back towards the centre.
                    var trail = Path()
                    trail.move(to: CGPoint(x: x, y: y))
                    trail.addLine(to: CGPoint(x: x - cos(spark.angle) * 18 * fade, y: y - sin(spark.angle) * 18 * fade))
                    graphics.stroke(trail, with: .color(color.opacity(0.5)), lineWidth: radius * 0.8)
                }
                // The flash of each burst.
                for (index, burst) in Self.bursts.enumerated() {
                    let t = elapsed - burst.delay
                    guard t > 0, t < 0.35 else { continue }
                    let radius = 26 * (t / 0.35)
                    graphics.opacity = 1 - t / 0.35
                    graphics.fill(Path(ellipseIn: CGRect(x: centres[index].x - radius, y: centres[index].y - radius,
                                                         width: radius * 2, height: radius * 2)),
                                  with: .color(.white.opacity(0.7)))
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Where a holiday's party popper stands and when it was last set off, handed
/// up to whichever view plays the fireworks over itself.
@available(iOS 17.0, *)
private struct ScheduleCelebrationOrigin {
    let anchor: Anchor<CGPoint>
    let startedAt: Date
}

@available(iOS 17.0, *)
private struct ScheduleCelebrationOriginKey: PreferenceKey {
    static let defaultValue: ScheduleCelebrationOrigin? = nil

    static func reduce(value: inout ScheduleCelebrationOrigin?, nextValue: () -> ScheduleCelebrationOrigin?) {
        value = nextValue() ?? value
    }
}

/// Plays the fireworks over the view it is put on, starting from the party
/// popper inside it (`ScheduleHolidayCelebrationButton`).
@available(iOS 17.0, *)
struct ScheduleHolidayFireworks: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content.overlayPreferenceValue(ScheduleCelebrationOriginKey.self) { celebration in
            if let celebration, !reduceMotion {
                GeometryReader { proxy in
                    ScheduleFireworks(startedAt: celebration.startedAt, origin: proxy[celebration.anchor])
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        }
    }
}

/// The party popper of a holiday's rest state. A tap tilts it, gives a light
/// tap back and sets the fireworks off from where it stands. 清明 gets a leaf
/// instead, with nothing to tap and no fireworks.
@available(iOS 17.0, *)
struct ScheduleHolidayCelebrationButton: View {
    let greeting: String
    /// The smaller popper of the row under the month.
    var compact = false
    /// The first time a holiday is opened the fireworks go off by themselves.
    var playsOnFirstAppearance = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scheduleStaticRendering) private var staticRendering
    @State private var startedAt: Date?
    @State private var feedback = 0
    @AppStorage("cpu.schedule.fireworksShown") private var fireworksShown = ""

    private var isSolemn: Bool { greeting.hasPrefix("清明") }

    var body: some View {
        Group {
            if isSolemn || staticRendering {
                icon.accessibilityHidden(true)
            } else {
                Button {
                    startedAt = .now
                    feedback += 1
                } label: {
                    icon
                        .rotationEffect(.degrees(startedAt != nil && !reduceMotion ? -14 : 0))
                        .scaleEffect(startedAt != nil && !reduceMotion ? 1.18 : 1)
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .animation(reduceMotion ? nil : .spring(response: 0.4, dampingFraction: 0.6), value: startedAt != nil)
                .accessibilityLabel("\(greeting)，放烟花")
                .anchorPreference(key: ScheduleCelebrationOriginKey.self, value: .center) { anchor in
                    startedAt.map { ScheduleCelebrationOrigin(anchor: anchor, startedAt: $0) }
                }
                .sensoryFeedback(.impact(weight: .light), trigger: feedback)
            }
        }
        // A second tap starts the show over; nothing keeps running once the
        // popper has left the screen.
        .task(id: startedAt) {
            guard startedAt != nil else { return }
            do {
                try await Task.sleep(for: .seconds(ScheduleFireworks.showDuration + 0.2))
                startedAt = nil
            } catch { }
        }
        .onChange(of: greeting) { _, _ in startedAt = nil }
        .onDisappear { startedAt = nil }
        .onAppear {
            let key = "\(greeting)@\(Calendar.current.component(.year, from: .now))"
            guard playsOnFirstAppearance, !isSolemn, !staticRendering, fireworksShown != key else { return }
            fireworksShown = key
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { startedAt = .now }
        }
    }

    private var icon: some View {
        Image(systemName: isSolemn ? "leaf.fill" : "party.popper.fill")
            .font(.system(size: compact ? 30 : 40, weight: .semibold))
            .symbolRenderingMode(.hierarchical)
            .foregroundStyle(Color.pink)
    }
}
