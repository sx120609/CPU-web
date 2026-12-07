import SwiftUI
import UIKit

/// Files handed to the share sheet: a timetable picture or a calendar file.
/// Each export gets a folder of its own under `tmp/cputime-share-v1`, so two
/// exports with the same name never overwrite each other, and the folder is
/// deleted as soon as the share sheet closes. Whatever an interrupted session
/// left behind is swept at the next launch.
nonisolated enum NativeShareFiles {
    static var root: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("cputime-share-v1", isDirectory: true)
    }

    /// Writes `data` as `fileName` into a new folder and returns the file.
    static func write(_ data: Data, fileName: String) throws -> URL {
        let folder = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let url = folder.appendingPathComponent(fileName)
        do {
            try data.write(to: url, options: .atomic)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            throw error
        }
        return url
    }

    /// Deletes the folders `files` were written into. Anything outside the
    /// share folder is left alone.
    static func remove(_ files: [URL]) {
        let prefix = root.path + "/"
        for file in files where file.isFileURL && file.path.hasPrefix(prefix) {
            try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
        }
    }

    /// Clears every export at launch, when no share sheet can still be open.
    static func removeAbandonedFiles() {
        try? FileManager.default.removeItem(at: root)
    }
}

/// The system share sheet for exported files. When it closes, whether
/// something was shared or not, the files' folders go.
struct NativeShareFileSheet: UIViewControllerRepresentable {
    let items: [Any]

    final class Coordinator {
        let files: [URL]
        init(files: [URL]) { self.files = files }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(files: items.compactMap { $0 as? URL })
    }

    func makeUIViewController(context: Context) -> UIActivityViewController {
        let controller = UIActivityViewController(activityItems: items, applicationActivities: nil)
        let files = context.coordinator.files
        controller.completionWithItemsHandler = { _, _, _, _ in NativeShareFiles.remove(files) }
        return controller
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}

    /// A sheet that goes away without the handler running still cleans up.
    static func dismantleUIViewController(_ controller: UIActivityViewController, coordinator: Coordinator) {
        controller.completionWithItemsHandler = nil
        NativeShareFiles.remove(coordinator.files)
    }
}
