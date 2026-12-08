import SwiftUI
import WidgetKit

/// The look of the schedule widgets, after NapTable's `ScheduleWidgetStyle`.
///
/// It follows the timetable style chosen in the app (`scheduleVisualStyle`,
/// written by `NativeScheduleStyleSettings`) unless 小组件风格 in the widget
/// settings picks one. Classic, minimal and grid share one widget look,
/// `minimal`, which is the look the widgets always had: a grid of cells makes
/// no sense in a widget, and NapTable draws its grid widgets the same way.
/// Table, paper and board bring their own type, colours and decorations.
@available(iOS 17.0, *)
enum WidgetStyle: String, CaseIterable, Sendable {
    case minimal, table, paper, board

    /// The widget look for a stored timetable style (`classic`, `minimal`,
    /// `grid`, `table`, `paper`, `board`); unknown values fall back to minimal.
    init(timetableStyle raw: String?) {
        switch raw {
        case "table": self = .table
        case "paper": self = .paper
        case "board": self = .board
        default: self = .minimal
        }
    }

    /// The look to draw: 小组件风格 when it names one, else the timetable's style.
    static func load(from defaults: UserDefaults?) -> Self {
        let own = defaults?.string(forKey: AppWidgetConfiguration.widgetStyleKey)
        if let own, own != "follow", !own.isEmpty { return Self(timetableStyle: own) }
        return Self(timetableStyle: defaults?.string(forKey: AppWidgetConfiguration.timetableStyleKey))
    }

    var title: String {
        switch self {
        case .minimal: "简约"
        case .table: "表格"
        case .paper: "素笺"
        case .board: "站牌"
        }
    }

    enum Course: Equatable, Sendable { case card, stripe, ink, departure }
    enum Rule: Equatable, Sendable { case none, table, sessions, paper }

    var course: Course {
        switch self {
        case .minimal: .card
        case .table: .stripe
        case .paper: .ink
        case .board: .departure
        }
    }

    /// The hairline under each course on the large widgets.
    var rule: Rule {
        switch self {
        case .minimal: .none
        case .table: .table
        case .paper: .paper
        case .board: .sessions
        }
    }

    var cornerRadius: CGFloat {
        switch self {
        case .minimal: 9
        case .table: 0
        case .paper, .board: 2
        }
    }

    var courseShape: RoundedRectangle { RoundedRectangle(cornerRadius: cornerRadius, style: .continuous) }

    /// The typeface of running text. The board keeps its monospaced face for
    /// times and dates (`timeFont`); set in it, the space between a character
    /// and a digit is a full digit wide and a course name falls apart.
    var fontDesign: Font.Design {
        switch self {
        case .minimal, .table, .board: .default
        case .paper: .serif
        }
    }

    /// A root `fontDesign` cannot replace explicit designs on Text: minimal
    /// keeps every original font, the others apply theirs at the leaf.
    func widgetFont(size: CGFloat, weight: Font.Weight = .regular, design: Font.Design = .default) -> Font {
        .system(size: size, weight: weight, design: self == .minimal ? design : fontDesign)
    }

    /// Numbers: rounded with digits of one width in the minimal style, so a
    /// time, a room number and a countdown line up and do not shift as they
    /// change. The other styles keep their own face and only fix the widths.
    func digitFont(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        self == .minimal
            ? .system(size: size, weight: weight, design: .rounded).monospacedDigit()
            : timeFont(size: size, weight: weight).monospacedDigit()
    }

    /// Times and dates: monospaced on the board.
    func timeFont(size: CGFloat, weight: Font.Weight = .regular, design: Font.Design = .default) -> Font {
        self == .board ? .system(size: size, weight: weight, design: .monospaced) : widgetFont(size: size, weight: weight, design: design)
    }

    /// Paper and board bring their own page colour; the others keep the widget's.
    func canvasColor(dark: Bool) -> Color? {
        switch self {
        case .paper: Self.color(dark ? 0x201E1B : 0xF1ECE2)
        case .board: Self.color(dark ? 0x171A1C : 0xF4F5F4)
        default: nil
        }
    }

    /// Text on paper is ink; the board's tickets share a neutral ink.
    func inkColor(dark: Bool) -> Color? {
        switch self {
        case .paper: Self.color(dark ? 0xEDE6D8 : 0x2A251F)
        case .board: Color(white: dark ? 0.92 : 0.12)
        default: nil
        }
    }

    func styleAccent(dark: Bool, fallback: Color) -> Color {
        switch self {
        case .paper: Self.color(dark ? 0xF39B85 : 0xA63F29)
        case .board: inkColor(dark: dark) ?? fallback
        default: fallback
        }
    }

    /// The pale wash behind a course card, as a share of the course colour.
    func courseFillOpacity(dark: Bool) -> Double {
        switch course {
        case .card: dark ? 0.10 : 0.045
        case .stripe: dark ? 0.10 : 0.06
        case .ink: 0
        case .departure: dark ? 0.10 : 0.06
        }
    }

    private static func color(_ hex: UInt32) -> Color {
        Color(.sRGB, red: Double((hex >> 16) & 255) / 255,
              green: Double((hex >> 8) & 255) / 255,
              blue: Double(hex & 255) / 255, opacity: 1)
    }
}

@available(iOS 17.0, *)
private struct ScheduleWidgetStyleKey: EnvironmentKey {
    static let defaultValue = WidgetStyle.minimal
}

@available(iOS 17.0, *)
extension EnvironmentValues {
    var scheduleWidgetStyle: WidgetStyle {
        get { self[ScheduleWidgetStyleKey.self] }
        set { self[ScheduleWidgetStyleKey.self] = newValue }
    }
}

/// Colours that follow the style and leave accented and vibrant rendering to
/// WidgetKit. In particular, never paint dark paper ink into a tinted widget,
/// or onto StandBy's black when the system drops the paper.
@available(iOS 17.0, *)
@propertyWrapper
struct WidgetStyleColors: DynamicProperty {
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetRenderingMode) private var renderingMode
    @Environment(\.showsWidgetContainerBackground) private var showsBackground
    var wrappedValue: Self { self }

    private var fullColor: Bool { renderingMode == .fullColor }
    private var styled: Bool { style != .minimal && fullColor && showsBackground }
    private var dark: Bool { scheme == .dark }

    /// On the neutral dark widget the system greys read cold and uneven, so the
    /// minimal style sets its three tiers of text itself.
    private var neutralDark: Bool { style == .minimal && dark && fullColor }

    var primary: Color {
        if neutralDark { return Color(white: 0.94) }
        return styled ? (style.inkColor(dark: dark) ?? WidgetPalette.primary) : WidgetPalette.primary
    }
    var secondary: Color {
        if neutralDark { return Color(red: 0xAE / 255, green: 0xAE / 255, blue: 0xB2 / 255) }
        // NapTable's tiers on a styled page: three-quarter and two-thirds ink.
        return styled && style.inkColor(dark: dark) != nil ? primary.opacity(0.75) : WidgetPalette.secondary
    }
    var muted: Color {
        if neutralDark { return Color(red: 0x98 / 255, green: 0x98 / 255, blue: 0x9D / 255) }
        return styled && style.inkColor(dark: dark) != nil ? primary.opacity(0.65) : WidgetPalette.muted
    }

    /// The course-colour bars are decoration: held back a little in full colour
    /// so they do not outweigh the text beside them.
    var decorationOpacity: Double { fullColor ? (dark ? 0.85 : 0.65) : 1 }

    func accent(for theme: ScheduleWidgetTheme) -> Color {
        let base = WidgetPalette.accent(for: theme, dark: dark)
        guard style != .minimal else { return base }
        guard fullColor else { return .primary }
        return style.styleAccent(dark: dark, fallback: base)
    }

    /// A solid accent fill and the text on it. Paper and board put their page
    /// colour on the accent, so the text holds in dark mode where their accent
    /// turns light; the others keep white on the theme colour.
    func solidAccent(for theme: ScheduleWidgetTheme) -> (fill: Color, text: Color) {
        guard fullColor else { return (accent(for: theme), .white) }
        if styled, let canvas = style.canvasColor(dark: dark) { return (accent(for: theme), canvas) }
        // The light-mode tier: the lifted dark-mode accent is too pale under white text.
        return (WidgetPalette.accent(for: theme, dark: false), .white)
    }

    func accent(for course: ScheduleCourse, theme: ScheduleWidgetTheme, colorScheme: ColorScheme) -> Color {
        guard style == .minimal || fullColor else { return .primary }
        // A single-colour theme on paper or the board takes the style's own
        // ink, as its header does (NapTable); 彩色玻璃 keeps each course's hue.
        if style != .minimal, theme != .colorGlass {
            return style.styleAccent(dark: colorScheme == .dark, fallback: WidgetPalette.accent(for: theme, dark: colorScheme == .dark))
        }
        return WidgetPalette.accent(for: course, theme: theme, dark: colorScheme == .dark)
    }

    func tint(for course: ScheduleCourse, colorScheme: ColorScheme, theme: ScheduleWidgetTheme) -> Color {
        WidgetPalette.tint(for: course, colorScheme: colorScheme, theme: theme,
                           hasBackground: showsBackground && WidgetBackgroundImage.load(.courses, dark: colorScheme == .dark) != nil)
    }

    /// The fill behind a course card: minimal keeps its pale course tint, the
    /// others a faint wash of the course colour. Accented and vibrant modes
    /// remap opaque colours to solid white, so they get a translucent white.
    func cardFill(for course: ScheduleCourse, theme: ScheduleWidgetTheme) -> Color {
        guard fullColor else { return Color.white.opacity(0.14) }
        if style == .minimal { return tint(for: course, colorScheme: scheme, theme: theme) }
        return accent(for: course, theme: theme, colorScheme: scheme).opacity(style.courseFillOpacity(dark: dark))
    }
}

/// Decorations never take layout space, so small widgets keep their content
/// budget. Only the large and extra-large widgets draw them.
@available(iOS 17.0, *)
struct WidgetCourseRule: View {
    @Environment(\.scheduleWidgetStyle) private var style
    @Environment(\.scheduleWidgetFamily) private var family
    let color: Color

    var body: some View {
        if family == .systemLarge || family == .systemExtraLarge {
            switch style.rule {
            case .none:
                EmptyView()
            case .table:
                VStack { Spacer(minLength: 0); Rectangle().fill(color.opacity(0.3)).frame(height: 0.5) }
            case .sessions:
                VStack { Spacer(minLength: 0); Rectangle().fill(color.opacity(0.25)).frame(height: 0.5) }
            case .paper:
                VStack { Spacer(minLength: 0); Rectangle().fill(color.opacity(0.3)).frame(height: 0.5) }
            }
        }
    }
}

/// The widget palette: the nine themes of 颜色主题 and the colour-glass course
/// colours. Dark mode lifts the accents a step so text in them stays readable
/// on the dark canvas.
enum WidgetPalette {
    static let primary = Color.primary
    static let secondary = Color.secondary
    static let muted = Color.secondary.opacity(0.72)

    /// A course's own colour, by the rule of the app's timetable
    /// (`ScheduleStyleCourseColor`): the hue comes from the UTF-16 hash of the
    /// name that Web and Android share, so a course is the same colour in the
    /// app and on the home screen.
    private struct Swatch {
        let hue: Double
        let saturation: Double
        let backgroundLightness: Double

        init(_ name: String) {
            let seed = name.replacingOccurrences(
                of: "[\\u0009-\\u000D\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+",
                with: " ", options: .regularExpression
            ).trimmingCharacters(in: CharacterSet(charactersIn: " "))
            let hash = seed.utf16.reduce(UInt32(0)) { ($0 &* 31) &+ UInt32($1) }
            // Kept clear of the app teal (hue 172.5°) by the app's own rule,
            // `ScheduleStyleCourseColor.hueAvoidingTheme`: 0.07 of the circle each side.
            hue = (172.5 + 25.2 + Double(hash % 360) * 0.86).truncatingRemainder(dividingBy: 360)
            saturation = Double(58 + ((hash >> 8) % 18))
            backgroundLightness = Double(89 + ((hash >> 16) % 5))
        }

        func accent(dark: Bool) -> Color {
            dark ? WidgetPalette.hsl(hue, min(82, saturation + 8), 80)
                : WidgetPalette.hsl(hue, min(76, saturation + 4), 24)
        }

        /// The fill behind a course card; thicker over a photo, which would
        /// otherwise show through a pale or translucent tint.
        func fill(dark: Bool, hasBackground: Bool) -> Color {
            let saturation = min(45, saturation)
            if dark {
                return hasBackground ? WidgetPalette.hsl(hue, saturation, 15, 0.8)
                    : WidgetPalette.hsl(hue, saturation, 50, 0.22)
            }
            return WidgetPalette.hsl(hue, saturation, max(93, backgroundLightness), hasBackground ? 0.92 : 1)
        }
    }

    private static func hsl(_ hue: Double, _ saturation: Double, _ lightness: Double, _ alpha: Double = 1) -> Color {
        let s = saturation / 100, l = lightness / 100
        let chroma = (1 - abs(2 * l - 1)) * s
        let scaled = hue / 60
        let x = chroma * (1 - abs(scaled.truncatingRemainder(dividingBy: 2) - 1))
        let rgb: (Double, Double, Double)
        switch scaled {
        case 0..<1: rgb = (chroma, x, 0)
        case 1..<2: rgb = (x, chroma, 0)
        case 2..<3: rgb = (0, chroma, x)
        case 3..<4: rgb = (0, x, chroma)
        case 4..<5: rgb = (x, 0, chroma)
        default: rgb = (chroma, 0, x)
        }
        let match = l - chroma / 2
        return Color(.sRGB, red: rgb.0 + match, green: rgb.1 + match, blue: rgb.2 + match, opacity: alpha)
    }

    static func accent(for theme: ScheduleWidgetTheme, dark: Bool = false) -> Color {
        let rgb: (Double, Double, Double)
        switch theme {
        case .green: rgb = dark ? (52, 196, 172) : (22, 135, 118)
        case .blue: rgb = dark ? (110, 156, 255) : (37, 99, 235)
        case .teal: rgb = dark ? (56, 196, 226) : (8, 145, 178)
        case .indigo: rgb = dark ? (244, 114, 182) : (219, 39, 119)
        case .violet: rgb = dark ? (167, 139, 250) : (124, 58, 237)
        case .orange: rgb = dark ? (251, 146, 60) : (234, 88, 12)
        case .rose: rgb = dark ? (251, 113, 133) : (225, 29, 72)
        case .slate: rgb = dark ? (148, 163, 184) : (71, 85, 105)
        case .colorGlass: rgb = dark ? (52, 196, 172) : (15, 143, 127)
        }
        return Color(red: rgb.0 / 255, green: rgb.1 / 255, blue: rgb.2 / 255)
    }

    static func accent(for course: ScheduleCourse, theme: ScheduleWidgetTheme, dark: Bool = false) -> Color {
        guard theme == .colorGlass else { return accent(for: theme, dark: dark) }
        return Swatch(course.displayName).accent(dark: dark)
    }

    /// A course colour for any name: 日程 items share the course palette.
    static func accent(forName name: String, theme: ScheduleWidgetTheme, dark: Bool = false) -> Color {
        guard theme == .colorGlass else { return accent(for: theme, dark: dark) }
        return Swatch(name).accent(dark: dark)
    }

    static func background(for colorScheme: ColorScheme) -> Color {
        // Neutral greys: a course's own colour is the only colour on the widget.
        colorScheme == .dark
            ? Color(red: 0x1C / 255, green: 0x1C / 255, blue: 0x1E / 255)
            : Color(white: 0xF6 / 255)
    }

    static func tint(
        for course: ScheduleCourse,
        colorScheme: ColorScheme,
        theme: ScheduleWidgetTheme,
        hasBackground: Bool = false
    ) -> Color {
        guard theme != .colorGlass else {
            return Swatch(course.displayName).fill(dark: colorScheme == .dark, hasBackground: hasBackground)
        }
        if colorScheme == .dark { return accent(for: course, theme: theme, dark: true).opacity(0.18) }
        switch theme {
        case .green: return Color(red: 244 / 255, green: 251 / 255, blue: 248 / 255)
        case .blue: return Color(red: 243 / 255, green: 248 / 255, blue: 1)
        case .teal: return Color(red: 240 / 255, green: 251 / 255, blue: 1)
        case .indigo: return Color(red: 1, green: 245 / 255, blue: 250 / 255)
        case .violet: return Color(red: 250 / 255, green: 247 / 255, blue: 1)
        case .orange: return Color(red: 1, green: 247 / 255, blue: 241 / 255)
        case .rose: return Color(red: 1, green: 245 / 255, blue: 247 / 255)
        case .slate: return Color(red: 248 / 255, green: 250 / 255, blue: 252 / 255)
        case .colorGlass: return Swatch(course.displayName).fill(dark: false, hasBackground: hasBackground)
        }
    }
}

/// Which widgets a 小组件背景 is behind: the timetable widgets share one, the
/// 日程 widget has its own.
enum WidgetBackgroundKind: String, CaseIterable, Sendable {
    case courses, agenda
}

/// The photo set in the app's 小组件背景 (`NativeWidgetBackground`): each
/// appearance has its own, and one stands in for the other when only one is set.
enum WidgetBackgroundImage {
    /// Written by the app the first time either background is changed after
    /// the two were set apart. Until then the 日程 widget shows the timetable
    /// widgets' background, as it did when there was only one.
    static let agendaSeparateKey = "widgetBackgroundAgendaSeparate"
    private static var cache: [String: (modified: Date, image: UIImage)] = [:]

    /// The timetable widgets keep the names from when there was one background.
    private static func prefix(_ kind: WidgetBackgroundKind) -> String {
        kind == .courses ? "widgetBackground" : "widgetBackgroundAgenda"
    }

    static func enabledKey(_ kind: WidgetBackgroundKind) -> String { prefix(kind) + "Enabled" }

    static func opacityKey(_ kind: WidgetBackgroundKind, dark: Bool) -> String {
        prefix(kind) + (dark ? "DarkOpacity" : "LightOpacity")
    }

    static func cropKey(_ kind: WidgetBackgroundKind, dark: Bool) -> String {
        prefix(kind) + (dark ? "DarkCrop" : "LightCrop")
    }

    /// The file the widgets draw, or with `source` the photo as it was picked.
    static func fileName(_ kind: WidgetBackgroundKind, dark: Bool, source: Bool = false) -> String {
        "widget-background-\(kind == .courses ? "" : "agenda-")\(dark ? "dark" : "light")\(source ? "-source" : "").jpg"
    }

    private static var defaults: UserDefaults? { UserDefaults(suiteName: AppWidgetConfiguration.appGroup) }

    /// Whose files and settings a kind reads: the timetable widgets' for the
    /// 日程 widget until it has been given its own.
    static func stored(_ kind: WidgetBackgroundKind) -> WidgetBackgroundKind {
        kind == .agenda && defaults?.bool(forKey: agendaSeparateKey) != true ? .courses : kind
    }

    /// 「显示背景图片」: off keeps the photos and shows the plain widget.
    static func enabled(_ kind: WidgetBackgroundKind) -> Bool {
        defaults?.object(forKey: enabledKey(stored(kind))) as? Bool ?? true
    }

    /// How much of the photo shows over the widget's page colour: 18% in light
    /// and 28% in dark unless changed. A photo set before the two appearances had
    /// their own value keeps the strength it had (one veil, by default half).
    static func opacity(_ kind: WidgetBackgroundKind, dark: Bool) -> Double {
        func clamped(_ value: Double) -> Double { min(1, max(0.1, value)) }
        let kind = stored(kind)
        if let value = defaults?.object(forKey: opacityKey(kind, dark: dark)) as? Double { return clamped(value) }
        // The 日程 widget's own values are written when it is set apart; only
        // the shared background can date from before each appearance had one.
        if kind == .courses {
            let veil = defaults?.object(forKey: "widgetBackgroundVeil") as? Double
            if veil != nil || exists(fileName(kind, dark: false)) || exists(fileName(kind, dark: true)) {
                return clamped(1 - (veil ?? 0.5))
            }
        }
        return dark ? 0.28 : 0.18
    }

    /// The photo for this appearance, or the other appearance's when only one is set.
    static func load(_ kind: WidgetBackgroundKind, dark: Bool) -> UIImage? {
        guard enabled(kind) else { return nil }
        let kind = stored(kind)
        return image(named: fileName(kind, dark: dark)) ?? image(named: fileName(kind, dark: !dark))
    }

    private static func url(_ name: String) -> URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: AppWidgetConfiguration.appGroup)?
            .appendingPathComponent(name)
    }

    private static func exists(_ name: String) -> Bool {
        url(name).map { FileManager.default.fileExists(atPath: $0.path) } ?? false
    }

    private static func image(named name: String) -> UIImage? {
        guard let url = url(name),
              let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
        else { return nil }
        if let cached = cache[name], cached.modified == modified { return cached.image }
        guard let image = UIImage(contentsOfFile: url.path) else { return nil }
        cache[name] = (modified, image)
        return image
    }
}

/// The home-screen background of every widget: the style's page colour (or
/// the widget colour), with the user's photo for that kind of widget over it
/// at its own opacity. A
/// removable container background lets the system leave it out for StandBy
/// and the tinted and clear home screens.
@available(iOS 17.0, *)
struct ScheduleWidgetBackground: View {
    let style: WidgetStyle
    /// Whose photo: the 日程 widget passes its own.
    var kind = WidgetBackgroundKind.courses
    /// Off in the gallery, which shows the plain page.
    var showsPhoto = true
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let dark = colorScheme == .dark
        let canvas = style.canvasColor(dark: dark) ?? WidgetPalette.background(for: colorScheme)
        if showsPhoto, let photo = WidgetBackgroundImage.load(kind, dark: dark) {
            GeometryReader { geometry in
                ZStack {
                    canvas
                    Image(uiImage: photo).resizable().scaledToFill()
                        .frame(width: geometry.size.width, height: geometry.size.height)
                        .opacity(WidgetBackgroundImage.opacity(kind, dark: dark))
                }
                .frame(width: geometry.size.width, height: geometry.size.height)
                .clipped()
            }
        } else {
            canvas
        }
    }
}

extension Text {
    /// A name or a room with its digits set in `digitFont`; the rest keeps the
    /// font of the surrounding text.
    init(_ value: String, digitFont: Font) {
        var text = AttributedString(value)
        for index in text.characters.indices where text.characters[index].isNumber {
            text[index..<text.characters.index(after: index)].font = digitFont
        }
        self.init(text)
    }
}
