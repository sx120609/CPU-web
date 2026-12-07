import SwiftUI

/// 已删除的课程: academic courses the user deleted this term, each with 恢复.
///
/// The timetable the app receives has already left a deleted course out, so
/// the list is read from the saved keys themselves. A course that was edited
/// also hides its original, but its edited copy stands in for it and is put
/// back with 使用教务安排 in its own editor, so it is not listed here.
@available(iOS 17.0, *)
struct ScheduleDeletedCoursesView: View {
    @ObservedObject var store: NativeScheduleStore
    @State private var courses: [NativeHiddenCourseKey] = []
    @State private var loaded = false
    @State private var restoring: String?
    @State private var errorMessage: String?

    /// The hidden keys no edited copy stands in for, in the order they were deleted.
    static func deletedKeys(in edits: NativeScheduleEditState) -> [NativeHiddenCourseKey] {
        let replaced = Set(edits.custom.compactMap(\.sourceKey))
        var seen = Set<String>()
        return edits.hidden
            .filter { !$0.isEmpty && !replaced.contains($0) && seen.insert($0).inserted }
            .map(NativeHiddenCourseKey.init)
    }

    var body: some View {
        List {
            Section {
                if loaded && courses.isEmpty {
                    ContentUnavailableView("没有删除的课程", systemImage: "eye.slash",
                                           description: Text("删除的教务课程会收在这里，可随时恢复。"))
                }
                ForEach(courses) { course in
                    HStack(alignment: .top, spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(course.name)
                            let slot = course.slotText
                            if !slot.isEmpty {
                                Text(slot)
                                    .font(.caption)
                                    .monospacedDigit()
                                    .foregroundStyle(.secondary)
                            }
                            let details = [course.weeks, course.teacher, course.location].filter { !$0.isEmpty }
                            if !details.isEmpty {
                                Text(details.joined(separator: " · "))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .accessibilityElement(children: .combine)
                        Spacer(minLength: 8)
                        Button {
                            restore(course)
                        } label: {
                            Label("恢复", systemImage: "arrow.uturn.backward")
                                .opacity(restoring == course.key ? 0 : 1)
                                .overlay { if restoring == course.key { ProgressView().controlSize(.small) } }
                        }
                        .font(.caption.weight(.semibold))
                        .buttonStyle(.borderless)
                        .tint(.cpuBrand)
                        .disabled(restoring != nil)
                        .accessibilityLabel("恢复\(course.name)")
                    }
                }
            } footer: {
                if !courses.isEmpty {
                    Text("恢复后，课程回到原时段；和别的课同时上时，轻点课程可选择优先显示哪门。")
                }
            }
        }
        .overlay { if !loaded { ProgressView() } }
        .navigationTitle("已删除的课程")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .alert("未能恢复", isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })) {
            Button("知道了", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private func load() async {
        do {
            courses = Self.deletedKeys(in: try await store.loadScheduleEdits())
        } catch {
            errorMessage = error.localizedDescription
        }
        loaded = true
    }

    private func restore(_ course: NativeHiddenCourseKey) {
        guard restoring == nil else { return }
        restoring = course.key
        Task { @MainActor in
            do {
                var edits = try await store.loadScheduleEdits()
                edits.hidden.removeAll { $0 == course.key }
                // An edited copy left behind would sit beside the restored original.
                edits.custom.removeAll { $0.sourceKey == course.key }
                try await store.saveScheduleEdits(edits)
                withAnimation(.snappy(duration: 0.2)) {
                    courses.removeAll { $0.key == course.key }
                }
            } catch {
                errorMessage = error.localizedDescription
            }
            restoring = nil
        }
    }
}
