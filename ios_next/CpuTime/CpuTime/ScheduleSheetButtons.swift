import SwiftUI

/// The toolbar buttons of the timetable's sheets: an xmark to close or cancel
/// and a prominent checkmark to save, the same in every sheet so the two
/// never swap places or looks from one screen to the next.
extension View {
    /// Cancel and close: an icon in the primary colour rather than the tint,
    /// so it never competes with the save button beside it.
    func scheduleDismissButtonStyle() -> some View {
        tint(.primary)
    }

    /// Save: glass prominent on iOS 26, filled on earlier systems.
    @ViewBuilder
    func scheduleSaveButtonStyle() -> some View {
        if #available(iOS 26.0, *) {
            buttonStyle(.glassProminent)
        } else {
            buttonStyle(.borderedProminent)
        }
    }
}
