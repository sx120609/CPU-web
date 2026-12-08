import Combine
import SwiftUI
import WatchKit
import WidgetKit

@MainActor
final class WatchScheduleStore: ObservableObject {
    static let shared = WatchScheduleStore()
    let coordinator: ScheduleSyncCoordinator
    private var publication = WatchWidgetPublication()
    init() {
        let transport = WatchSessionTransport()
        // 日程 ride the same session: the phone's list comes in, ticks made here go out.
        transport.onAgenda = { data in WatchAgendaStore.shared.accept(data) }
        WatchAgendaStore.shared.send = { [weak transport] itemID, date, done in
            transport?.sendAgendaTick(itemID: itemID, date: date, done: done)
        }
        coordinator = ScheduleSyncCoordinator(role: .watch,
            repository: CourseRepository(storage: FileScheduleStorage.local()),
            transport: transport)
        coordinator.onChange = { [weak self] in self?.objectWillChange.send() }
        coordinator.onSnapshotChange = { [weak self] in self?.publishToWidgets() }
        #if DEBUG
        WatchDebugLaunch.apply(to: coordinator)
        #endif
        coordinator.start()
    }

    /// Every visit to the app checks the cache and asks for new timelines.
    func foreground() {
        coordinator.foreground()
        publishToWidgets(reloading: true)
    }

    /// Tells WidgetKit when the timetable or the Smart Stack's windows have
    /// changed. `reloading` asks for new timelines even when neither has:
    /// every visit to the app does, so a complication left on an old minute
    /// or an old class recovers.
    func publishToWidgets(reloading: Bool = false) {
        let changed = publication.record(coordinator.repository.snapshot, at: .now)
        guard changed || reloading else { return }
        for kind in WatchScheduleWidgetConfiguration.kinds {
            // The Smart Stack's windows follow the timetable as well.
            if changed, #available(watchOS 11.0, *) { WidgetCenter.shared.invalidateRelevance(ofKind: kind) }
            WidgetCenter.shared.reloadTimelines(ofKind: kind)
        }
    }
}

@main
struct CPUWatchApp: App {
    @WKApplicationDelegateAdaptor(WatchBackgroundDelegate.self) private var delegate
    @StateObject private var store = WatchScheduleStore.shared
    @Environment(\.scenePhase) private var scenePhase
    var body: some Scene {
        WindowGroup {
            WatchScheduleView(store: store)
                // A launch straight into the foreground changes no phase.
                .task { if scenePhase == .active { store.foreground() } }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active { store.foreground() }
                }
        }
    }
}

struct WatchScheduleView: View {
    @ObservedObject var store: WatchScheduleStore
    @State private var selectedDayID = 0

    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { context in
            #if DEBUG
            let now = WatchDebugLaunch.clock(context.date)
            #else
            let now = context.date
            #endif
            NavigationStack {
                Group {
                    if let snapshot = store.coordinator.repository.snapshot {
                        WatchCalendarPager(
                            store: store,
                            snapshot: snapshot,
                            now: now,
                            state: store.coordinator.state(at: now),
                            selectedDayID: $selectedDayID
                        )
                    } else {
                        WatchScheduleUnavailableView(
                            store: store,
                            state: store.coordinator.state(at: now)
                        )
                        .navigationTitle("课表")
                    }
                }
            }
            // The screens are drawn white on black whatever the system would pick.
            .environment(\.colorScheme, .dark)
            .environment(\.watchFontDesign, store.coordinator.repository.snapshot?.appearance?.fontDesign ?? .default)
            .environment(\.watchCardRule, store.coordinator.repository.snapshot?.appearance?.cardRule ?? true)
        }
    }
}
