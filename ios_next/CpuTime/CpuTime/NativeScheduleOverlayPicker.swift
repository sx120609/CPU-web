import SwiftUI

/// 叠加到我的课表: whose courses are drawn beside the user's own. The partner's
/// (情侣课表), one of the saved shared timetables, or nobody's. Somebody at
/// another school is placed by clock time, so their bells may differ.
@available(iOS 17.0, *)
struct NativeScheduleOverlayPicker: View {
    /// The share code laid on top; empty for the partner or nobody.
    @Binding var selection: String
    /// The first and last dates of the user's own term, to tell which shares can be laid on it.
    var ownTerm: ClosedRange<String>? = nil
    var openSharing: () -> Void
    var openCouple: () -> Void

    @ObservedObject private var couple = NativeCoupleService.shared
    @ObservedObject private var sharing = NativeScheduleSharingService.shared
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var showsCaring = false

    private enum Choice: Equatable { case nobody, couple, shared(String) }

    private var current: Choice {
        if !selection.isEmpty, unavailableReason(selection) == nil { return .shared(selection) }
        return couple.isActive && couple.visible ? .couple : .nobody
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    explanation
                }

                Section("情侣") {
                    if couple.isActive {
                        choiceRow(
                            title: couple.partnerMember?.nickname.trimmedNonEmpty ?? "TA",
                            detail: coupleDetail,
                            avatar: avatar(systemImage: "heart.fill", tint: .pink),
                            selected: current == .couple
                        ) { choose(.couple) }
                    } else {
                        actionRow("绑定情侣课表", systemImage: "heart", tint: .pink, action: openCouple)
                    }
                }

                Section {
                    ForEach(sharing.library.schedules) { schedule in
                        let reason = unavailableReason(schedule.meta.code)
                        choiceRow(
                            title: schedule.name,
                            detail: reason ?? detail(for: schedule),
                            avatar: avatar(initial: schedule.name, tint: .teal),
                            selected: current == .shared(schedule.meta.code)
                        ) { choose(.shared(schedule.meta.code)) }
                        .disabled(reason != nil)
                    }
                    actionRow(
                        sharing.library.schedules.isEmpty ? "输入同学的分享码" : "再添加一份",
                        systemImage: "plus", tint: .teal, action: openSharing
                    )
                } header: {
                    Text("同学的分享课表")
                } footer: {
                    Text("分享码保存在这台设备上；对方更新课表后，这里也会跟着更新。")
                }

                if !sharing.library.schedules.isEmpty { caringSection }

                Section {
                    choiceRow(
                        title: "不叠加",
                        detail: "只看自己的课",
                        avatar: avatar(systemImage: "person.fill", tint: .gray),
                        selected: current == .nobody
                    ) { choose(.nobody) }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("叠加到我的课表")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
        }
        .tint(.cpuBrand)
    }

    private var explanation: some View {
        ScheduleOverlayInfoCard(
            artwork: .timetable,
            title: "两人的课并排看",
            detail: "选一个人的课表，切到「日」或「周」查看。别的学校的同学也可以，课会按实际上课时间对齐。打开 App 会同步对方的改动。"
        )
    }

    /// 关心与提醒: which shared timetable also drives the Live Activity. One at
    /// most, as in the 共享课表 list; turning one on turns the other off.
    private var caringSection: some View {
        Section {
            DisclosureGroup(isExpanded: $showsCaring.animation(reduceMotion ? nil : .smooth)) {
                ForEach(sharing.library.schedules) { schedule in
                    caringToggle(schedule)
                }
            } label: {
                ScheduleOverlayInfoCard(
                    artwork: .activity,
                    title: "关心与提醒",
                    detail: "在实时活动里看对方的课，一次只能关心 1 张课表。"
                )
                .contentShape(Rectangle())
            }
            .transaction { if reduceMotion { $0.disablesAnimations = true } }
        }
    }

    private func caringToggle(_ schedule: NativeSharedSchedule) -> some View {
        let code = schedule.meta.code
        let isOn = Binding(
            get: { sharing.library.caredCode == code && !schedule.revoked },
            // Off only ever comes from the share that is on.
            set: { sharing.care($0 ? code : nil) }
        )
        return Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 4) {
                Text(schedule.name)
                    .accessibilityLabel("关心 \(schedule.name)")
                Text(schedule.revoked ? "对方已停止分享" : "实时活动显示对方课程")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .frame(minHeight: 44)
        }
        .tint(.cpuBrand)
        .disabled(schedule.revoked)
    }

    /// Why a saved share cannot be laid over the user's timetable now; nil when it can.
    /// A withdrawn share still can: its saved copy stays readable, it only stops changing.
    private func unavailableReason(_ code: String) -> String? {
        guard let schedule = sharing.library.schedules.first(where: { $0.meta.code == code }) else { return nil }
        return schedule.overlaps(term: ownTerm) ? nil : "学期日期没有重合"
    }

    private var coupleDetail: String {
        let school = couple.partner?.calendar.school.trimmedNonEmpty
        return [school, couple.partner == nil ? "还没有同步课表" : "情侣课表"].compactMap { $0 }.joined(separator: " · ")
    }

    private func detail(for schedule: NativeSharedSchedule) -> String {
        var parts: [String] = []
        if let school = schedule.calendar.school.trimmedNonEmpty { parts.append(school) }
        parts.append("\(schedule.courseCount) 门课")
        if schedule.revoked {
            parts.append("对方已停止分享")
        } else if let updated = schedule.updatedText {
            parts.append(updated)
        }
        return parts.joined(separator: " · ")
    }

    private func choose(_ choice: Choice) {
        withAnimation(.snappy(duration: 0.2)) {
            switch choice {
            case .nobody:
                selection = ""
                if couple.isActive { couple.setVisible(false) }
            case .couple:
                selection = ""
                couple.setVisible(true)
            case .shared(let code):
                selection = code
            }
        }
    }

    // MARK: Rows

    private func choiceRow(title: String, detail: String, avatar: some View, selected: Bool,
                           action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                avatar
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.body.weight(.medium))
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Text(detail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
                Spacer(minLength: 8)
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(selected ? Color.cpuBrand : Color(uiColor: .tertiaryLabel))
                    .contentTransition(.symbolEffect(.replace))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func actionRow(_ title: String, systemImage: String, tint: Color,
                           action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: systemImage)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(tint)
                    .frame(width: 36, height: 36)
                    .background(tint.opacity(0.14), in: Circle())
                Text(title)
                    .font(.body)
                    .foregroundStyle(tint)
                Spacer()
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func avatar(systemImage: String, tint: Color) -> some View {
        Image(systemName: systemImage)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 36, height: 36)
            .background(tint.gradient, in: Circle())
    }

    private func avatar(initial name: String, tint: Color) -> some View {
        Text(String(name.prefix(1)))
            .font(.system(size: 16, weight: .semibold, design: .rounded))
            .foregroundStyle(.white)
            .frame(width: 36, height: 36)
            .background(tint.gradient, in: Circle())
    }
}

/// A titled explanation with a small picture: what the picker's two parts do.
@available(iOS 17.0, *)
private struct ScheduleOverlayInfoCard: View {
    enum Artwork { case timetable, activity }

    let artwork: Artwork
    let title: String
    let detail: String

    var body: some View {
        HStack(spacing: 14) {
            illustration
                .frame(width: 68, height: 56)
                .background(.themeTint(0.13), in: RoundedRectangle(cornerRadius: 12))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                Text(detail).font(.footnote).foregroundStyle(.secondary)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var illustration: some View {
        switch artwork {
        case .timetable:
            // Two people's columns: solid cards for the user, outlined ones for the other person.
            HStack(alignment: .top, spacing: 5) {
                VStack(alignment: .leading, spacing: 4) {
                    Image(systemName: "person.fill")
                    RoundedRectangle(cornerRadius: 3).fill(.themeText).frame(height: 9)
                    RoundedRectangle(cornerRadius: 3).fill(.themeTint(0.32)).frame(height: 7)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Image(systemName: "person")
                    RoundedRectangle(cornerRadius: 3).strokeBorder(.themeText, lineWidth: 1).frame(height: 7)
                    RoundedRectangle(cornerRadius: 3).strokeBorder(.themeText, lineWidth: 1).frame(height: 9)
                }
            }
            .font(.system(size: 9, weight: .semibold))
            .foregroundStyle(.themeText)
            .frame(width: 42)
        case .activity:
            // A lock screen with a Live Activity at its foot.
            RoundedRectangle(cornerRadius: 9)
                .strokeBorder(.themeText, lineWidth: 1.3)
                .frame(width: 31, height: 41)
                .overlay(alignment: .top) {
                    Capsule().fill(.themeText).frame(width: 10, height: 2.5).padding(.top, 5)
                }
                .overlay(alignment: .bottom) {
                    HStack(spacing: 4) {
                        Image(systemName: "bell.fill").font(.system(size: 8, weight: .semibold))
                        VStack(alignment: .leading, spacing: 2) {
                            Capsule().frame(width: 15, height: 2)
                            Capsule().frame(width: 9, height: 2).opacity(0.6)
                        }
                    }
                    .foregroundStyle(.white)
                    .frame(width: 42, height: 16)
                    .background(.themeFill, in: Capsule())
                    .padding(.bottom, 6)
                }
        }
    }
}
