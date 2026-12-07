import UIKit
import WidgetKit

/// 小组件背景: a photo behind the home-screen widgets, one for light and
/// optionally one for dark appearance (either stands in for the other), drawn
/// at an opacity of its own per appearance over the widget's page colour so
/// the text stays readable. Kept in the App Group, small enough for a widget
/// to load, and read by `WidgetBackgroundImage` in the extension.
///
/// The timetable widgets and the 日程 widget each have their own
/// (`WidgetBackgroundKind`). There used to be one for all of them: the 日程
/// widget goes on showing that one until either is next changed, when it gets
/// a copy to keep (`separate`).
///
/// Each appearance keeps the photo as it was picked beside the file the
/// widgets draw, so its framing can be changed later without picking again.
enum NativeWidgetBackground {
    typealias Kind = WidgetBackgroundKind

    /// Widgets have little memory; the longest side of what they draw is kept to this.
    private static let maximumPixels: CGFloat = 900
    /// The photo kept for reframing.
    private static let sourcePixels: CGFloat = 1800
    static let opacityRange: ClosedRange<Double> = 0.1...1

    private static var defaults: UserDefaults? { UserDefaults(suiteName: NextWidgetConfiguration.appGroup) }

    private static var directory: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: NextWidgetConfiguration.appGroup)
    }

    /// Where a kind's own file is, whether or not it has been set apart yet.
    private static func ownURL(_ kind: Kind, dark: Bool, source: Bool = false) -> URL? {
        directory?.appendingPathComponent(WidgetBackgroundImage.fileName(kind, dark: dark, source: source))
    }

    /// The file a kind shows now: the timetable widgets' for a 日程 widget not yet set apart.
    private static func fileURL(_ kind: Kind, dark: Bool, source: Bool = false) -> URL? {
        ownURL(WidgetBackgroundImage.stored(kind), dark: dark, source: source)
    }

    private static func cropKey(_ kind: Kind, dark: Bool) -> String {
        WidgetBackgroundImage.cropKey(WidgetBackgroundImage.stored(kind), dark: dark)
    }

    /// Off keeps the photos but shows the plain widget.
    static func enabled(_ kind: Kind) -> Bool { WidgetBackgroundImage.enabled(kind) }

    static func setEnabled(_ value: Bool, kind: Kind) throws {
        try separate()
        defaults?.set(value, forKey: WidgetBackgroundImage.enabledKey(kind))
        reload(kind)
    }

    /// How much of the photo shows in one appearance, 10% to 100%.
    static func opacity(_ kind: Kind, dark: Bool) -> Double { WidgetBackgroundImage.opacity(kind, dark: dark) }

    static func setOpacity(_ value: Double, kind: Kind, dark: Bool) throws {
        try separate()
        defaults?.set(min(opacityRange.upperBound, max(opacityRange.lowerBound, value)),
                      forKey: WidgetBackgroundImage.opacityKey(kind, dark: dark))
        reload(kind)
    }

    /// The photo the widgets draw in one appearance, framed.
    static func image(_ kind: Kind, dark: Bool) -> UIImage? {
        guard let url = fileURL(kind, dark: dark), let data = try? Data(contentsOf: url) else { return nil }
        return UIImage(data: data)
    }

    /// The whole photo as picked, for the framing editor. A photo saved by an
    /// older version has only its drawn file, which then stands in.
    static func source(_ kind: Kind, dark: Bool) -> UIImage? {
        for candidate in [fileURL(kind, dark: dark, source: true), fileURL(kind, dark: dark)] {
            if let candidate, let data = try? Data(contentsOf: candidate), let image = UIImage(data: data) { return image }
        }
        return nil
    }

    /// The part of the photo shown, in unit coordinates; nil is all of it.
    static func crop(_ kind: Kind, dark: Bool) -> CGRect? {
        guard let parts = defaults?.array(forKey: cropKey(kind, dark: dark)) as? [Double], parts.count == 4 else { return nil }
        return CGRect(x: parts[0], y: parts[1], width: parts[2], height: parts[3])
    }

    /// Saves a photo for one appearance, scaled down and unframed; nil removes it.
    static func set(_ data: Data?, kind: Kind, dark: Bool) throws {
        try separate()
        guard let url = fileURL(kind, dark: dark), let sourceURL = fileURL(kind, dark: dark, source: true) else {
            throw CocoaError(.fileNoSuchFile)
        }
        if let data {
            guard let jpeg = scaled(data, to: sourcePixels)?.jpegData(compressionQuality: 0.85) else {
                throw CocoaError(.fileReadCorruptFile)
            }
            // The opacities in use so far are written down before the first photo of a new
            // install changes what "nothing stored" means.
            for appearance in [false, true] where defaults?.object(forKey: WidgetBackgroundImage.opacityKey(kind, dark: appearance)) == nil {
                defaults?.set(opacity(kind, dark: appearance), forKey: WidgetBackgroundImage.opacityKey(kind, dark: appearance))
            }
            try jpeg.write(to: sourceURL, options: .atomic)
            defaults?.removeObject(forKey: cropKey(kind, dark: dark))
            try render(kind, dark: dark)
        } else {
            for file in [url, sourceURL] where FileManager.default.fileExists(atPath: file.path) {
                try FileManager.default.removeItem(at: file)
            }
            defaults?.removeObject(forKey: cropKey(kind, dark: dark))
        }
        reload(kind)
    }

    /// Changes which part of the photo the widgets show.
    static func setCrop(_ crop: CGRect?, kind: Kind, dark: Bool) throws {
        try separate()
        guard let url = fileURL(kind, dark: dark), let sourceURL = fileURL(kind, dark: dark, source: true) else {
            throw CocoaError(.fileNoSuchFile)
        }
        if !FileManager.default.fileExists(atPath: sourceURL.path) {
            // A photo from an older version: what the widgets draw becomes the photo to frame.
            try FileManager.default.copyItem(at: url, to: sourceURL)
        }
        if let crop = crop?.intersection(CGRect(x: 0, y: 0, width: 1, height: 1)), crop.width > 0.01, crop.height > 0.01 {
            defaults?.set([crop.minX, crop.minY, crop.width, crop.height].map(Double.init), forKey: cropKey(kind, dark: dark))
        } else {
            defaults?.removeObject(forKey: cropKey(kind, dark: dark))
        }
        try render(kind, dark: dark)
        reload(kind)
    }

    /// Before the first change to either background: the 日程 widget gets its
    /// own copy of what all the widgets shared (photos, framing, opacity and
    /// the switch), so that changing one no longer changes the other. The
    /// marker is written last: if a copy fails, the 日程 widget still reads the
    /// shared background and the next change tries again.
    private static func separate() throws {
        guard let defaults else { throw CocoaError(.fileWriteUnknown) }
        guard !defaults.bool(forKey: WidgetBackgroundImage.agendaSeparateKey) else { return }
        let files = FileManager.default
        for dark in [false, true] {
            for source in [false, true] {
                guard let shared = ownURL(.courses, dark: dark, source: source),
                      let own = ownURL(.agenda, dark: dark, source: source) else { throw CocoaError(.fileNoSuchFile) }
                if files.fileExists(atPath: own.path) { try files.removeItem(at: own) }
                if files.fileExists(atPath: shared.path) { try files.copyItem(at: shared, to: own) }
            }
            if let crop = defaults.array(forKey: WidgetBackgroundImage.cropKey(.courses, dark: dark)) {
                defaults.set(crop, forKey: WidgetBackgroundImage.cropKey(.agenda, dark: dark))
            } else {
                defaults.removeObject(forKey: WidgetBackgroundImage.cropKey(.agenda, dark: dark))
            }
            defaults.set(WidgetBackgroundImage.opacity(.courses, dark: dark), forKey: WidgetBackgroundImage.opacityKey(.agenda, dark: dark))
        }
        defaults.set(WidgetBackgroundImage.enabled(.courses), forKey: WidgetBackgroundImage.enabledKey(.agenda))
        defaults.set(true, forKey: WidgetBackgroundImage.agendaSeparateKey)
    }

    /// Writes the file the widgets draw from the kept photo and its framing.
    private static func render(_ kind: Kind, dark: Bool) throws {
        guard let url = fileURL(kind, dark: dark), let sourceURL = fileURL(kind, dark: dark, source: true),
              let data = try? Data(contentsOf: sourceURL), var image = scaled(data, to: sourcePixels)?.cgImage else {
            throw CocoaError(.fileReadCorruptFile)
        }
        if let crop = crop(kind, dark: dark) {
            let width = CGFloat(image.width), height = CGFloat(image.height)
            let rect = CGRect(x: crop.minX * width, y: crop.minY * height, width: crop.width * width, height: crop.height * height).integral
            image = image.cropping(to: rect) ?? image
        }
        let longest = CGFloat(max(image.width, image.height))
        let scale = min(1, maximumPixels / max(1, longest))
        let size = CGSize(width: (CGFloat(image.width) * scale).rounded(), height: (CGFloat(image.height) * scale).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let jpeg = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.82) { _ in
            UIImage(cgImage: image).draw(in: CGRect(origin: .zero, size: size))
        }
        try jpeg.write(to: url, options: .atomic)
    }

    private static func scaled(_ data: Data, to pixels: CGFloat) -> UIImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: pixels,
              ] as CFDictionary) else { return nil }
        return UIImage(cgImage: image)
    }

    /// Only the widgets whose background changed are drawn again.
    private static func reload(_ kind: Kind) {
        let kinds = kind == .agenda ? [AgendaWidgetSnapshot.widgetKind] : AppWidgetConfiguration.scheduleKinds
        for kind in kinds { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
    }
}
