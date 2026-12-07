import SwiftUI

/// 临时安排: every meeting of this term that was cancelled or moved on its
/// own, each with a way back to how it was planned. Read from the changes the
/// timetable already holds; putting one back saves through the same edits.
@available(iOS 17.0, *)
struct ScheduleOccurrenceHistory: View {
    @ObservedObject var store: NativeScheduleStore
    /// The course behind an edit key, when the timetable on hand has it.
    let courseName: (String) -> String?
    @State private var restoring: Entry?
    @State private var working = false
    @State private var errorMessage: String?

    /// One changed meeting. A course the site merged from several rows has a
    /// change per row; they are shown, and put back, as one.
    struct Entry: Identifiable, Equatable {
        let name: String
        let date: String
        let keys: [String]
        let change: NativeScheduleOccurrenceChange
        var id: String { "\(date)|\(name)|\(change.toDate ?? "")|\(change.startSlot ?? 0)" }

        /// 「改至 11月12日 周四 · 第 1–2 节」 for a moved meeting; nil for a
        /// cancelled one, which says 「这次停课」 instead.
        var destination: String? {
            if change.isCancelled { return nil }
            var parts: [String] = []
            if let to = change.toDate, to != date { parts.append("改至 \(NativeOccurrenceText.date(to))") }
            if let start = change.startSlot { parts.append(NativeOccurrenceText.slots(start, change.endSlot ?? start)) }
            if parts.isEmpty { return change.location == nil ? "已调整" : nil }
            if change.toDate == nil || change.toDate == date { parts[0] = "改至 " + parts[0] }
            return parts.joined(separator: " · ")
        }
    }

    static func entries(_ changes: [NativeScheduleOccurrenceChange], courseName: (String) -> String?) -> [Entry] {
        var order: [String] = []
        var grouped: [String: Entry] = [:]
        for change in changes {
            let name = courseName(change.key) ?? Self.name(inKey: change.key) ?? "课程"
            let id = "\(change.date)|\(name)|\(change.isCancelled)|\(change.toDate ?? "")|\(change.startSlot ?? 0)|\(change.endSlot ?? 0)"
            if let entry = grouped[id] {
                grouped[id] = Entry(name: name, date: change.date, keys: entry.keys + [change.key], change: entry.change)
            } else {
                order.append(id)
                grouped[id] = Entry(name: name, date: change.date, keys: [change.key], change: change)
            }
        }
        return order.compactMap { grouped[$0] }.sorted { ($0.date, $0.name) < ($1.date, $1.name) }
    }

    /// A 教务 course's key carries its name: `jwxt|day|slot|start|end|name|…`.
    private static func name(inKey key: String) -> String? {
        let parts = key.components(separatedBy: "|")
        guard parts.first == "jwxt", parts.count > 5, !parts[5].isEmpty else { return nil }
        return parts[5]
    }

    var body: some View {
        let entries = Self.entries(store.occurrenceChanges ?? [], courseName: courseName)
        List {
            if entries.isEmpty {
                ContentUnavailableView("还没有临时调整", systemImage: "calendar.badge.checkmark",
                                       description: Text("长按日、周或月视图中的课程，即可调整这一次的时间、教室，或设为停课。"))
                    .listRowBackground(Color.clear)
            } else {
                // One card per change; the sentence on what this page is sits
                // above the first one.
                ForEach(entries) { entry in
                    Section {
                        card(entry)
                    } header: {
                        if entry.id == entries.first?.id {
                            Text("这里只记录单次调整。恢复后，课程会回到原本的安排。")
                                .textCase(nil)
                        }
                    }
                }
            }
        }
        .navigationTitle("临时安排")
        .navigationBarTitleDisplayMode(.inline)
        .animation(.default, value: entries)
        .alert("未能恢复", isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })) {
            Button("好", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private func card(_ entry: Entry) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(entry.name)
                        .font(.headline)
                        .strikethrough(entry.change.isCancelled)
                    Text("原定 \(NativeOccurrenceText.date(entry.date))")
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                }
                Spacer(minLength: 8)
                Image(systemName: entry.change.isCancelled ? "calendar.badge.minus" : "calendar.badge.clock")
                    .foregroundStyle(.tint)
                    .accessibilityHidden(true)
            }
            if let destination = entry.destination {
                Text(destination)
                    .font(.subheadline)
                    .monospacedDigit()
            } else if entry.change.isCancelled {
                Text("这次停课")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            if let location = entry.change.location {
                Label(location, systemImage: "mappin")
                    .font(.subheadline)
            }
            if let note = entry.change.note {
                Text(note)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            Button { restoring = entry } label: {
                Label("恢复原安排", systemImage: "arrow.uturn.backward")
                    .font(.body.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.bordered)
            .disabled(working)
            .accessibilityLabel("恢复\(entry.name)的原安排")
            // Anchored on the button that asked, so on iPad it points at the right card.
            .confirmationDialog("恢复这一次的原安排？", isPresented: Binding(
                get: { restoring?.id == entry.id },
                set: { if !$0 && restoring?.id == entry.id { restoring = nil } }
            ), titleVisibility: .visible) {
                Button("恢复原安排") {
                    restoring = nil
                    restore(entry)
                }
                Button("取消", role: .cancel) {}
            } message: {
                Text("\(entry.name) · \(NativeOccurrenceText.date(entry.date))")
            }
        }
        .padding(.vertical, 6)
    }

    private func restore(_ entry: Entry) {
        working = true
        Task {
            do {
                try await store.changeOccurrence(keys: entry.keys, date: entry.date, to: nil)
            } catch {
                errorMessage = error.localizedDescription
            }
            working = false
        }
    }
}
