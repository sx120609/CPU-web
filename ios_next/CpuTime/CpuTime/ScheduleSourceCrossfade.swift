import SwiftUI
import UIKit

/// NapTable's crossfade from the old timetable to the new one when the view
/// (日/周/月) or the term changes.
///
/// A system snapshot covers the page first, the new content is swapped in
/// underneath it, and Core Animation fades the snapshot out. The snapshot is
/// made by the render server and the fade runs there too, so the main
/// thread's work on the new content cannot stutter it, and the real content
/// is never hidden, so nothing flashes blank in between.
@MainActor
final class ScheduleSourceCrossfade {
    static let duration: TimeInterval = 0.25

    weak var anchor: UIView?
    private weak var overlay: UIView?

    /// Covers the old page. False when there is nothing to snapshot (not on
    /// screen, no size): the caller then just switches.
    @discardableResult
    func cover() -> Bool {
        cancel()
        guard let anchor, anchor.window != nil,
              anchor.bounds.width > 0, anchor.bounds.height > 0 else { return false }
        // On the root view of the timetable's own controller: a sheet that is
        // still closing belongs to another container, so it is neither caught
        // in the old picture nor hidden under it.
        var root = anchor
        while !(root.next is UIViewController), let parent = root.superview { root = parent }
        let rect = anchor.convert(anchor.bounds, to: root)
        guard let snapshot = root.resizableSnapshotView(from: rect, afterScreenUpdates: false,
                                                        withCapInsets: .zero) else { return false }
        snapshot.frame = rect
        snapshot.isUserInteractionEnabled = false
        snapshot.isAccessibilityElement = false
        snapshot.accessibilityElementsHidden = true
        root.addSubview(snapshot)
        overlay = snapshot
        return true
    }

    /// Once the new content is in place under the snapshot: fade it and remove it.
    /// A second call while it fades changes nothing.
    func reveal() {
        guard let snapshot = overlay, snapshot.alpha > 0 else { return }
        UIView.animate(withDuration: Self.duration, delay: 0,
                       options: [.curveEaseInOut, .allowUserInteraction]) {
            snapshot.alpha = 0
        } completion: { _ in
            snapshot.removeFromSuperview()
        }
    }

    /// The layout or appearance changed, or the page went away: drop the old picture now.
    func cancel() {
        guard let snapshot = overlay else { return }
        snapshot.layer.removeAllAnimations()
        snapshot.removeFromSuperview()
        overlay = nil
    }
}

/// Marks the area that takes part in the crossfade: the whole timetable page.
struct ScheduleSourceCrossfadeAnchor: UIViewRepresentable {
    let crossfade: ScheduleSourceCrossfade

    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.isUserInteractionEnabled = false
        view.backgroundColor = .clear
        crossfade.anchor = view
        return view
    }

    func updateUIView(_ view: UIView, context: Context) { crossfade.anchor = view }
}
