import SwiftUI
import UIKit

/// NapTable's heading for a settings page: a coloured icon, a title and one
/// line on what the page does, with room for the page's main control under
/// it. It sits in the first section of a grouped form.
@available(iOS 17.0, *)
struct SettingsInfoCard<Content: View>: View {
    let title: String
    let systemImage: String
    let detail: String
    let iconFill: Color?
    @ViewBuilder var content: () -> Content
    @ScaledMetric(relativeTo: .title2) private var iconSize = 48.0

    init(_ title: String, systemImage: String, detail: String, iconFill: Color? = nil,
         @ViewBuilder content: @escaping () -> Content) {
        self.title = title
        self.systemImage = systemImage
        self.detail = detail
        self.iconFill = iconFill
        self.content = content
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // The symbol scales with the square and stays centred in it, so a
            // wide symbol never pokes out and none sits on a text baseline.
            Image(systemName: systemImage)
                .resizable()
                .scaledToFit()
                .frame(width: iconSize * 0.62, height: iconSize * 0.56)
                .frame(width: iconSize, height: iconSize)
                .fontWeight(.semibold)
                .foregroundStyle(iconFill == nil ? AnyShapeStyle(.tint) : AnyShapeStyle(Color.white))
                .background(iconFill.map { AnyShapeStyle($0) } ?? AnyShapeStyle(.tint.opacity(0.15)),
                            in: RoundedRectangle(cornerRadius: iconSize / 4))
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(.primary)
                    .accessibilityAddTraits(.isHeader)
                Text(detail)
                    .font(.subheadline)
                    .foregroundStyle(.scheduleMeta)
            }
            .fixedSize(horizontal: false, vertical: true)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 8)
    }
}

@available(iOS 17.0, *)
extension SettingsInfoCard where Content == EmptyView {
    init(_ title: String, systemImage: String, detail: String, iconFill: Color? = nil) {
        self.init(title, systemImage: systemImage, detail: detail, iconFill: iconFill) { EmptyView() }
    }
}

/// NapTable's settings icon colours: the course palette's hues, deepened so a
/// white symbol reads on them.
enum SettingsIconFill {
    static let blue = dynamic(light: 0x3DA5DE, dark: 0x3797CF)
    static let green = dynamic(light: 0x4DBB74, dark: 0x43AB68)

    private static func dynamic(light: UInt32, dark: UInt32) -> Color {
        Color(uiColor: UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                           blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
        })
    }
}
