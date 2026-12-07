import SwiftUI
import UIKit

/// One entry at each midnight of `calendar`: the day boundary of the
/// timetable's own time zone, not a fixed 24 hours after the last one.
struct ScheduleDayTimelineSchedule: TimelineSchedule {
    let calendar: Calendar

    func entries(from startDate: Date, mode: Mode) -> Entries {
        Entries(calendar: calendar, nextDate: startDate)
    }

    struct Entries: Sequence, IteratorProtocol {
        let calendar: Calendar
        var nextDate: Date?

        mutating func next() -> Date? {
            guard let date = nextDate else { return nil }
            nextDate = calendar.dateInterval(of: .day, for: date)?.end
            return date
        }
    }
}

/// Tells the timetable that the day may have changed: at midnight with the
/// page left open, when the app comes back to the front, and when the system
/// clock jumps. Whatever marks today (the column wash, the header colour) is
/// worked out when the page is drawn, and nothing else draws it again at
/// midnight unless the "now" line happens to be ticking.
@available(iOS 17.0, *)
private struct ScheduleDayBoundary: ViewModifier {
    @Environment(\.scenePhase) private var scenePhase
    let calendar: Calendar
    let action: () -> Void

    func body(content: Content) -> some View {
        content
            .background {
                TimelineView(ScheduleDayTimelineSchedule(calendar: calendar)) { context in
                    Color.clear.onChange(of: context.date) { action() }
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
            // A suspended app keeps the timeline's last entry until the next midnight.
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { action() }
            }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.significantTimeChangeNotification)) { _ in
                action()
            }
    }
}

extension View {
    @available(iOS 17.0, *)
    func scheduleDayBoundary(calendar: Calendar, perform action: @escaping () -> Void) -> some View {
        modifier(ScheduleDayBoundary(calendar: calendar, action: action))
    }
}
