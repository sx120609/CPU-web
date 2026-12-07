import SwiftUI
import UIKit

/// How the text of a week card is set, after NapTable: the type grows with the
/// card, a course name breaks at brackets and dashes instead of mid-word, and a
/// room that does not fit loses its campus and then its building before it is cut.
nonisolated enum ScheduleCourseTypography {
    typealias PlatformFont = UIFont

    /// Long course blocks alone must not enlarge text in a narrow day column.
    static func scale(in size: CGSize) -> CGFloat {
        max(1, min(1.4, size.width / 68, size.height / 72))
    }

    struct WeekRows {
        let titleLines: Int
        let room: String?
        let roomLines: Int
    }

    /// One line is kept for the name, then the room gets as much as it needs. A narrow card
    /// keeps what tells the room apart: the building and the door number.
    static func weekRows(location: String?, width: CGFloat, height: CGFloat, spacing: CGFloat,
                         titleFont: PlatformFont, roomFont: PlatformFont, titleLimit: Int) -> WeekRows {
        let titleLine = lineHeight(titleFont)
        let roomLine = lineHeight(roomFont)
        let limit = Int(max(0, height - titleLine - spacing) / roomLine)
        guard let location, width > 0, limit > 0 else {
            return WeekRows(titleLines: max(1, min(titleLimit, Int(height / titleLine))), room: nil, roomLines: 0)
        }

        let room = weekRoom(location, font: roomFont, width: width, limit: limit)
        let titleSpace = height - CGFloat(room.lines) * roomLine - spacing
        return WeekRows(titleLines: max(1, min(titleLimit, Int(titleSpace / titleLine))),
                        room: room.text, roomLines: room.lines)
    }

    private static func weekRoom(_ location: String, font: PlatformFont, width: CGFloat,
                                 limit: Int) -> (text: String, lines: Int) {
        // Shortened only when the text really ends in a door number. Any other place, and an
        // online address, stays as written and is truncated by the label.
        if let roomRange = roomNumberRange(in: location) {
            let building = location[..<roomRange.lowerBound]
            let room = String(location[roomRange])
            let withoutCampus = building.range(of: "校区", options: .backwards).map { String(building[$0.upperBound...]) }
            for prefix in [String(building), withoutCampus, ""].compactMap({ $0 }) {
                let lines = fill([prefix, room], font: font, width: width)
                    .map { $0.trimmingCharacters(in: .whitespaces) }
                if lines.count <= limit, lines.allSatisfy({ measure($0, font) <= width }),
                   lines.last?.hasSuffix(room) == true {
                    return (lines.joined(separator: "\n"), lines.count)
                }
            }
        }
        let lines = fill([location], font: font, width: width)
        return (location, min(lines.count, limit))
    }

    private static func roomNumberRange(in location: String) -> Range<String.Index>? {
        guard !location.contains("://"),
              let range = location.range(of: #"[A-Za-z0-9]+(?:[-‐‑–－][A-Za-z0-9]+)*(?:教室|室)?$"#,
                                         options: .regularExpression),
              location[range].contains(where: \.isNumber) else { return nil }
        if let previous = location[..<range.lowerBound].last,
           !previous.isWhitespace, !(previous.isLetter && !previous.isASCII) { return nil }
        return range
    }

    private static func lineHeight(_ font: PlatformFont) -> CGFloat {
        ceil(font.lineHeight)
    }

    private static let openBrackets = Set("(（[［【〔《〈「『{｛")
    private static let closeBrackets = Set(")）]］】〕》〉」』}｝")
    private static let dashes = Set("-－‐‑–—~～")
    private static let separators = Set("·・/／")

    /// Chinese text breaks after any character by default, which splits 「高等数学（上）」 into
    /// 「高等数」 and 「学（上）」. The name is cut into chunks before a bracket, after a dash,
    /// a middle dot, a slash or a closing bracket, and the chunks are set line by line at
    /// their real widths; only a chunk wider than a line is broken inside. The result
    /// carries the line breaks; VoiceOver is given the original text.
    @MainActor static func wrapped(_ text: String, font: PlatformFont, width: CGFloat, maxLines: Int, minScale: CGFloat,
                        isRoom: Bool = false) -> String {
        fittingWrap(text, font: font, width: width, maxLines: maxLines, minScale: minScale, isRoom: isRoom)?.text ?? text
    }

    private struct WrapInput: Hashable {
        let text: String
        let font: PlatformFont
        let width: CGFloat
        let maxLines: Int
        let minScale: CGFloat
        let isRoom: Bool
    }
    private typealias Wrap = (text: String, font: PlatformFont)
    // Neighbouring weeks repeat the same names and rooms; a nil result (left to the system) is cached too.
    @MainActor private static var measured: [WrapInput: Wrap?] = [:]

    /// The wrapped text together with the font it was fitted at.
    @MainActor static func fittingWrap(_ text: String, font: PlatformFont, width: CGFloat, maxLines: Int, minScale: CGFloat,
                            isRoom: Bool = false) -> (text: String, font: PlatformFont)? {
        guard width > 0, maxLines > 1 else { return nil }
        let input = WrapInput(text: text, font: font, width: width, maxLines: maxLines, minScale: minScale, isRoom: isRoom)
        if let cached = measured[input] { return cached }
        let result = measureWrap(input)
        if measured.count >= 512 { measured.removeAll(keepingCapacity: true) }
        measured.updateValue(result, forKey: input)
        return result
    }

    private static func measureWrap(_ input: WrapInput) -> Wrap? {
        let text = input.text, font = input.font, width = input.width
        guard measure(text, font) > width else { return nil }
        var scale: CGFloat = 1
        while scale >= input.minScale - 0.001 {
            let scaled = font.withSize(font.pointSize * scale)
            let plain = fill([text], font: scaled, width: width)
            if plain.count <= input.maxLines {
                let parts = chunks(of: text, isRoom: input.isRoom)
                let preferred = parts.count == 1 ? plain : fill(parts, font: scaled, width: width)
                // Breaking at chunks must not take more lines than plain wrapping would:
                // that would waste the room on the right, so the system wraps it instead.
                guard preferred.count <= plain.count, preferred.allSatisfy({ measure($0, scaled) <= width }) else {
                    return nil
                }
                return (preferred.joined(separator: "\n"), scaled)
            }
            scale -= 0.05
        }
        return nil
    }

    /// Sets the chunks into lines by width; a chunk wider than a line is broken by character.
    private static func fill(_ chunks: [String], font: PlatformFont, width: CGFloat) -> [String] {
        var lines: [String] = []
        var line = ""
        for chunk in chunks {
            if measure(line + chunk, font) <= width { line += chunk; continue }
            if !line.isEmpty { lines.append(trimmed(line)); line = "" }
            if measure(chunk, font) <= width { line = chunk; continue }
            for character in chunk {
                if !line.isEmpty, measure(line + String(character), font) > width {
                    lines.append(trimmed(line)); line = ""
                }
                line.append(character)
            }
        }
        if !line.isEmpty { lines.append(trimmed(line)) }
        // A last line of one character takes another from the line above.
        if lines.count > 1, lines[lines.count - 1].count == 1, lines[lines.count - 2].count > 2 {
            let moved = lines[lines.count - 2].removeLast()
            lines[lines.count - 1] = String(moved) + lines[lines.count - 1]
        }
        return lines
    }

    static func lineHeightOf(_ font: PlatformFont) -> CGFloat { lineHeight(font) }

    /// The system font in a SwiftUI design, for measuring text the way it will be drawn.
    static func font(size: CGFloat, weight: UIFont.Weight, design: Font.Design = .default) -> UIFont {
        let base = UIFont.systemFont(ofSize: size, weight: weight)
        let systemDesign: UIFontDescriptor.SystemDesign = switch design {
        case .rounded: .rounded
        case .serif: .serif
        case .monospaced: .monospaced
        default: .default
        }
        guard systemDesign != .default,
              let descriptor = base.fontDescriptor.withDesign(systemDesign) else { return base }
        return UIFont(descriptor: descriptor, size: size)
    }

    private static func measure(_ text: String, _ font: PlatformFont) -> CGFloat {
        ceil((text as NSString).size(withAttributes: [.font: font]).width)
    }

    private static func trimmed(_ line: String) -> String {
        String(line.reversed().drop(while: \.isWhitespace).reversed())
    }

    private static func chunks(of text: String, isRoom: Bool) -> [String] {
        let characters = Array(text)
        var result: [String] = []
        var current = ""
        for (index, character) in characters.enumerated() {
            if index > 0, startsChunk(characters, index, isRoom: isRoom) {
                result.append(current)
                current = ""
            }
            current.append(character)
        }
        if !current.isEmpty { result.append(current) }
        return result
    }

    /// Whether characters[index] starts a new chunk.
    private static func startsChunk(_ characters: [Character], _ index: Int, isRoom: Bool) -> Bool {
        let before = characters[index - 1], character = characters[index]
        if before.isWhitespace { return true }
        if character.isWhitespace || openBrackets.contains(before) { return false }
        // A dash stays with what precedes it and never starts a line. In a room such as
        // 「馆3-101」 the part before the dash belongs to the building and the door number
        // starts a chunk; in a course name, 「1-2节」 or 「A-1」 is kept whole.
        if dashes.contains(character) { return false }
        if dashes.contains(before) {
            func alphanumeric(_ value: Character) -> Bool { value.isASCII && (value.isLetter || value.isNumber) }
            let joined = !isRoom && index >= 2 && alphanumeric(characters[index - 2]) && alphanumeric(character)
            return !joined
        }
        if separators.contains(before) { return true }
        if separators.contains(character) { return false }
        return openBrackets.contains(character) || closeBrackets.contains(before)
    }
}

/// The name, room and teacher of a week card, laid out by `ScheduleCourseTypography`.
@available(iOS 17.0, *)
struct ScheduleWeekCardLabels: View {
    let name: String
    /// The room as shown, or nil when the week hides rooms.
    let location: String?
    /// The teacher, or nil when the week hides teachers.
    let teacher: String?
    let size: CGSize
    var compact = false
    /// The grid centres its text in the tile; the minimal card starts at the top leading corner.
    var centered = false
    /// The user's own text size, on top of the size the card earns.
    var textScale: CGFloat = 1
    var design: Font.Design = .default
    @Environment(\.scheduleCourseCancelled) private var cancelled
    @Environment(\.scheduleCourseBadgeReserve) private var badgeReserve

    var body: some View {
        // A card with a 日程 count at its foot sets its text in the room above it, as NapTable does.
        let full = size
        let size = CGSize(width: full.width, height: max(0, full.height - badgeReserve))
        let short = size.height < 64
        let small = compact || short
        let scale = ScheduleCourseTypography.scale(in: size) * textScale
        let horizontal: CGFloat = compact ? 4 : 7
        let vertical: CGFloat = short ? 4 : 6
        let spacing: CGFloat = small ? 2 : 4
        let width = max(0, size.width - horizontal * 2)
        let titleFont = ScheduleCourseTypography.font(size: (small ? 11 : 13) * scale, weight: .semibold, design: design)
        let roomFont = ScheduleCourseTypography.font(size: (small ? 9 : 11) * scale, weight: .medium, design: design)
        let shownTeacher = short ? nil : teacher
        let teacherHeight = shownTeacher == nil ? 0 : ScheduleCourseTypography.lineHeightOf(roomFont) + spacing
        let rows = ScheduleCourseTypography.weekRows(
            location: location, width: width, height: max(0, size.height - vertical * 2 - teacherHeight),
            spacing: spacing, titleFont: titleFont, roomFont: roomFont, titleLimit: short ? 2 : (compact ? 4 : 3))
        let title = ScheduleCourseTypography.fittingWrap(name, font: titleFont, width: width - 1,
                                                         maxLines: rows.titleLines, minScale: 0.85)
        VStack(alignment: centered ? .center : .leading, spacing: spacing) {
            Text(title?.text ?? name)
                .font(.system(size: (title?.font ?? titleFont).pointSize, weight: .semibold, design: design))
                // A cancelled meeting's name is struck through.
                .strikethrough(cancelled)
                .lineLimit(rows.titleLines)
                .minimumScaleFactor(0.85)
                .layoutPriority(1)
            if let room = rows.room {
                Text(room)
                    .font(.system(size: roomFont.pointSize, weight: .medium, design: design))
                    .lineLimit(max(1, rows.roomLines))
            }
            if let shownTeacher {
                Text(shownTeacher)
                    .font(.system(size: roomFont.pointSize, weight: .medium, design: design))
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
        }
        .multilineTextAlignment(centered ? .center : .leading)
        .padding(.horizontal, horizontal)
        .padding(.vertical, vertical)
        .frame(width: size.width, height: size.height, alignment: centered ? .center : .topLeading)
        .frame(width: full.width, height: full.height, alignment: .top)
    }
}
