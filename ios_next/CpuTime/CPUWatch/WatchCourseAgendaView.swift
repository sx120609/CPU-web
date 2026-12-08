import SwiftUI

/// 「关联日程」 in a course's detail: the 作业 and other 日程 written for the
/// class, and its exam, out of the list the iPhone already sent. Rows of the
/// detail's own list; a tap ticks one off as the 日程 list does.
struct WatchCourseAgendaView: View {
    let courseName: String
    @ObservedObject private var store = WatchAgendaStore.shared
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.watchFontDesign) private var design
    @ScaledMetric(relativeTo: .body) private var iconWidth: CGFloat = 22
    @State private var showsCompleted = false

    var body: some View {
        let days = WatchAgendaStore.days()
        let items = store.shown?.items(forCourse: courseName, today: days.today) ?? []
        let active = items.filter { !$0.done }
        let completed = items.filter(\.done)
        if !items.isEmpty {
            Section {
                rows(active, days: days)
                if !completed.isEmpty {
                    Button {
                        withAnimation(reduceMotion ? nil : .smooth) { showsCompleted.toggle() }
                    } label: {
                        HStack {
                            Label("已完成 · \(completed.count)", systemImage: "checkmark.circle")
                            Spacer(minLength: 4)
                            Image(systemName: showsCompleted ? "chevron.up" : "chevron.down")
                                .font(.caption2.weight(.semibold))
                        }
                        .font(.caption)
                        .foregroundStyle(WatchInk.muted)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .listRowBackground(rowBackground)
                    .accessibilityValue(showsCompleted ? "已展开" : "已折叠")
                    if showsCompleted { rows(completed, days: days) }
                }
            } header: {
                HStack(alignment: .firstTextBaseline) {
                    Text("关联日程")
                    Spacer(minLength: 4)
                    if !active.isEmpty { Text("\(active.count)").monospacedDigit() }
                }
                .font(.caption)
                .foregroundStyle(WatchInk.muted)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(active.isEmpty ? "关联日程" : "关联日程，\(active.count) 项待办")
            } footer: {
                // A tick waits on the Watch until the iPhone's app is next open.
                if items.contains(where: { store.ticks[$0.id] != nil }) {
                    Text("勾选会在 iPhone 上的药大拾间下次打开时保存")
                }
            }
        }
    }

    private var rowBackground: some View {
        RoundedRectangle(cornerRadius: WatchInk.radius, style: .continuous).fill(WatchInk.surface)
    }

    private func rows(_ items: [WatchAgenda.Item], days: (today: String, tomorrow: String)) -> some View {
        ForEach(items) { item in
            Button { store.toggle(item) } label: {
                HStack(alignment: .top, spacing: 9) {
                    Image(systemName: item.done ? "checkmark.circle" : item.tickable ? "circle" : "pencil.and.list.clipboard")
                        .font(.body)
                        .foregroundStyle(item.done ? WatchInk.muted : WatchInk.accent)
                        .frame(width: iconWidth)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 5) {
                        Text(item.title(inCourse: courseName))
                            .font(.system(.body, design: design, weight: .medium))
                            .foregroundStyle(item.done ? WatchInk.muted : .white)
                            .lineLimit(2)
                            .strikethrough(item.done)
                        let day = item.date == days.today ? "今天" : item.date == days.tomorrow ? "明天" : item.dayText
                        let detail = [day, item.timeText, item.location].filter { !$0.isEmpty }.joined(separator: " · ")
                        if !detail.isEmpty {
                            Text(detail)
                                .font(.caption2).foregroundStyle(WatchInk.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .padding(.vertical, 4)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!item.tickable)
            .listRowBackground(rowBackground)
            .accessibilityLabel("\(item.title(inCourse: courseName))，\(item.done ? "已完成" : "未完成")")
        }
    }
}
