import SwiftUI
import UIKit

struct ScheduleMinuteTimelineContext {
    let date: Date
}

/// A minute timeline for whatever follows the clock in the timetable: the
/// "now" line, a class in progress, the day rail. `TimelineView` alone keeps
/// the minute it last drew while the app was suspended and only catches up at
/// the next full minute, so the time is read again when the scene comes back and
/// when the system clock jumps (midnight, a time zone, the user setting the time).
@available(iOS 17.0, *)
struct ScheduleMinuteTimeline<Content: View>: View {
    /// Outside the generic type, so a closure's parameter is known before its body is.
    typealias Context = ScheduleMinuteTimelineContext

    @Environment(\.scenePhase) private var scenePhase
    /// The clock as read outside the timeline's own ticks, until the next tick.
    /// Kept as state rather than a new identity, so nothing inside is rebuilt.
    @State private var refreshed: Date?
    private let content: (Context) -> Content

    init(@ViewBuilder content: @escaping (Context) -> Content) {
        self.content = content
    }

    var body: some View {
        TimelineView(.everyMinute) { context in
            content(Context(date: refreshed ?? context.date))
                .onChange(of: context.date) { refreshed = nil }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { refreshed = Date() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.significantTimeChangeNotification)) { _ in
            refreshed = Date()
        }
    }
}
