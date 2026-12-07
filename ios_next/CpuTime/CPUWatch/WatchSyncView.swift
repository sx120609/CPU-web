import SwiftUI

/// The first screen before any timetable has reached the Watch.
struct WatchScheduleUnavailableView: View {
    @ObservedObject var store: WatchScheduleStore
    let state: ScheduleDisplayState

    var body: some View {
        let status = state.watchStatus(connectionIssue: store.coordinator.connectionIssue)
        ScrollView {
            VStack(spacing: 10) {
                WatchEmptyState(symbol: "calendar.badge.clock", title: title, message: message)
                WatchRefreshButton(store: store)
                // A failure is already the card's message.
                if status != message {
                    Text(status)
                        .font(.caption2).foregroundStyle(WatchInk.muted)
                        .multilineTextAlignment(.center)
                }
                WatchSyncLink(store: store)
            }
            .padding(.horizontal, 8)
            .padding(.bottom, 12)
        }
        .foregroundStyle(.white)
        .watchPageBackground()
    }

    private var title: String {
        switch state {
        case .loginRequired: return "需要登录教务系统"
        case .failed(.unsupportedVersion): return "需要更新 App"
        case .failed(.invalidData): return "课表格式不受支持"
        case .failed(.storage): return "无法读取课表缓存"
        case .failed: return "暂时无法同步"
        default: return "把课表戴在手腕上"
        }
    }

    private var message: String {
        switch state {
        case .loginRequired: return ScheduleFailure.loginRequired.watchDescription
        case .failed(let failure): return failure.watchDescription
        default: return "在 iPhone 打开药大拾间并登录，课表会自动同步到手表。"
        }
    }
}

/// The row that leads to 「同步与连接」.
struct WatchSyncLink: View {
    @ObservedObject var store: WatchScheduleStore

    var body: some View {
        let reachable = store.coordinator.transport.connection.reachable
        NavigationLink {
            WatchSyncDetail(store: store)
        } label: {
            HStack(spacing: 6) {
                Image(systemName: reachable ? "iphone" : "checkmark.icloud")
                Text(reachable ? "已连接 iPhone" : "同步与离线课表")
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.system(size: 9, weight: .semibold))
            }
            .font(.caption2)
            .foregroundStyle(WatchInk.muted)
            .frame(maxWidth: .infinity, minHeight: 44)
            .padding(.horizontal, 8)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct WatchRefreshButton: View {
    @ObservedObject var store: WatchScheduleStore

    var body: some View {
        let refreshing = store.coordinator.refreshing
        Button { store.coordinator.refresh() } label: {
            Label(refreshing ? "正在同步…" : "从 iPhone 同步", systemImage: "arrow.clockwise")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.black)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(WatchInk.accent, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(refreshing)
        .opacity(refreshing ? 0.6 : 1)
    }
}

/// 「同步与连接」: whether the iPhone is in reach, what the sync last did and when.
struct WatchSyncDetail: View {
    @ObservedObject var store: WatchScheduleStore

    var body: some View {
        let coordinator = store.coordinator
        let reachable = coordinator.transport.connection.reachable
        let snapshot = coordinator.repository.snapshot
        ScrollView {
            VStack(spacing: 10) {
                WatchEmptyState(
                    symbol: reachable ? "iphone.radiowaves.left.and.right" : "iphone",
                    title: reachable ? "iPhone 已连接" : (snapshot != nil ? "离线也能看课表" : "等待连接 iPhone"),
                    message: snapshot != nil ? "课程和配色已保存在手表上。" : "在 iPhone 打开药大拾间，同步你的课程和配色。"
                )
                VStack(alignment: .leading, spacing: 8) {
                    Text(coordinator.state().watchStatus(connectionIssue: coordinator.connectionIssue))
                        .font(.caption2).fixedSize(horizontal: false, vertical: true)
                    if let snapshot {
                        // When the iPhone made the timetable the Watch holds.
                        Text("同步于 \(WatchCalendarText.monthDayTime(snapshot.generatedAt, calendar: snapshot.calendar))")
                            .font(.caption2).foregroundStyle(WatchInk.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(13).frame(maxWidth: .infinity, alignment: .leading)
                .modifier(WatchCardSurface())
                WatchRefreshButton(store: store)
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 8)
            .padding(.bottom, 16)
        }
        .watchPageBackground()
        .navigationTitle("同步与连接")
    }
}
