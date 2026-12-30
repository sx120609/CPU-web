import SwiftUI
import Foundation
import UIKit

/// The native timetable surface. Data loading and authentication stay in
/// NativeScheduleStore so the SwiftUI surface can also be embedded beside the
/// existing web routes.
/// The timetable's controls over its scrolling content. From iOS 26 they are
/// a bar on the scroll view's top edge: the timetable slides behind them and
/// the status bar, fading out softly instead of being cut off at a line.
/// Earlier systems keep the controls above the scroll view.
@available(iOS 17.0, *)
private struct ScheduleImmersiveChrome<Header: View, Content: View>: View {
    @ViewBuilder var header: (_ immersive: Bool) -> Header
    @ViewBuilder var content: () -> Content

    var body: some View {
        if #available(iOS 26.0, *) {
            content()
                .scrollEdgeEffectStyle(.soft, for: .top)
                .safeAreaBar(edge: .top, spacing: 0) { header(true) }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                header(false)
                content()
            }
        }
    }
}

/// How far the timetable is scrolled down. Kept out of the view's own state:
/// only the day pages beside the one on screen read it, so scrolling redraws
/// nothing else.
@available(iOS 17.0, *)
@Observable
final class ScheduleScrollOffset {
    var y: CGFloat = 0
}

/// The month the navigator names while a page of the month view is on its
/// way: the title follows the page under the finger, and `monthAnchor` only
/// changes once it has landed. Kept out of the view's own state, so a page
/// passing the middle redraws the title and nothing else.
@available(iOS 17.0, *)
@Observable
final class ScheduleMonthTitleState {
    /// `yyyy-MM`; nil while the calendar rests on `monthAnchor`.
    var month: String?
}

/// The month view's title: the year and month, their digits rolling as the
/// month turns, and the lunar year beside them. It reads the title state
/// itself, so only this row is redrawn while a page is on its way.
@available(iOS 17.0, *)
private struct ScheduleMonthNavigatorTitle: View {
    let state: ScheduleMonthTitleState
    /// A day of the month the calendar rests on.
    let anchor: String
    let design: Font.Design?
    let accent: Color
    let secondary: AnyShapeStyle

    var body: some View {
        let shown = state.month ?? String(anchor.prefix(7))
        let parts = ScheduleMiniMonthGrid.parts(shown)
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(parts.map { "\($0.year) 年 \($0.month) 月" } ?? shown)
                .font(.headline)
                .fontDesign(design)
                .foregroundStyle(accent)
                // Up for a later month, down for an earlier one.
                .scheduleRollingNumber(Double(parts.map { $0.year * 12 + $0.month } ?? 0))
                .accessibilityAddTraits(.isHeader)
            if let lunar = ChineseCalendarInfo.info(forDate: shown + "-01")?.lunar.yearLabel {
                Text("农历\(lunar)")
                    .font(.subheadline)
                    .fontDesign(design)
                    .foregroundStyle(secondary)
            }
        }
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.75)
    }
}

/// 当天安排 as a card of its own: its surface, and a holiday's fireworks over
/// it from its party popper. Where it shares the calendar's panel (简约 on a
/// phone) that panel draws both.
@available(iOS 17.0, *)
private struct ScheduleMonthDayPanelSurface: ViewModifier {
    @Environment(\.scheduleStyle) private var style
    let standalone: Bool

    func body(content: Content) -> some View {
        if standalone {
            content
                // The ruled styles set it in their own face on their own surface.
                .fontDesign(style.isRuled ? style.rowTextDesign : nil)
                .background {
                    if style.isRuled {
                        ScheduleRuledCardSurface()
                    } else {
                        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
                        NativeScheduleBackgroundSurface()
                            .clipShape(shape)
                            .overlay { shape.strokeBorder(Color.primary.opacity(0.08), lineWidth: 1) }
                    }
                }
                .modifier(ScheduleHolidayFireworks())
        } else {
            content
        }
    }
}

/// Follows the timetable's scroll offset, and scrolls it back to the top when
/// `resetToken` changes. Before iOS 18 neither is available, and a day page
/// simply arrives wherever the last one was left.
@available(iOS 17.0, *)
private struct ScheduleScrollTracking: ViewModifier {
    let offset: ScheduleScrollOffset
    let resetToken: Int

    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.modifier(Tracked(offset: offset, resetToken: resetToken))
        } else {
            content
        }
    }

    @available(iOS 18.0, *)
    private struct Tracked: ViewModifier {
        let offset: ScheduleScrollOffset
        let resetToken: Int
        @State private var position = ScrollPosition()

        func body(content: Content) -> some View {
            content
                .scrollPosition($position)
                .onScrollGeometryChange(for: CGFloat.self) {
                    ($0.contentOffset.y + $0.contentInsets.top).rounded()
                } action: { _, y in
                    offset.y = max(0, y)
                }
                .onChange(of: resetToken) { _, _ in
                    var transaction = Transaction()
                    transaction.disablesAnimations = true
                    withTransaction(transaction) { position.scrollTo(edge: .top) }
                    offset.y = 0
                }
        }
    }
}

/// A day page beside the one on screen, held at the top of what is visible.
/// The day view scrolls as one page; a neighbour that scrolled along with it
/// would arrive part-way down, or blank where the day on screen is the longer.
/// A modifier, so that scrolling moves the page without evaluating it again.
@available(iOS 17.0, *)
private struct ScheduleDayPageLift: ViewModifier {
    let offset: ScheduleScrollOffset
    let lifted: Bool

    func body(content: Content) -> some View {
        content.offset(y: lifted ? offset.y : 0)
    }
}

/// The courses of each day as the timetable lays them out, kept while the
/// store's `layoutRevision` stays the same. A class held in state, so filling
/// it in during a redraw does not ask for another.
@available(iOS 17.0, *)
final class ScheduleDayBlocksCache {
    struct Key: Hashable {
        let day: Int
        let week: Int?
        let semester: String
        let cells: Int
    }

    private var revision = -1
    private var entries: [Key: [NativeScheduleCourseBlock]] = [:]

    func blocks(_ key: Key, revision: Int, make: () -> [NativeScheduleCourseBlock]) -> [NativeScheduleCourseBlock] {
        if revision != self.revision {
            self.revision = revision
            entries.removeAll(keepingCapacity: true)
        }
        if let cached = entries[key] { return cached }
        let value = make()
        entries[key] = value
        return value
    }
}

@available(iOS 17.0, *)
struct NativeScheduleView: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.displayScale) private var displayScale
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// A day card at the standard text size; it grows with Dynamic Type so a
    /// three-line card is not clipped at the larger sizes.
    @ScaledMetric(relativeTo: .headline) private var timelineCardHeight: CGFloat = ScheduleStyledDayView.standardCardHeight
    @ObservedObject private var store: NativeScheduleStore
    @ObservedObject private var preferences = NativeSchedulePreferences.shared
    @ObservedObject private var couple = NativeCoupleService.shared
    @ObservedObject private var sharing = NativeScheduleSharingService.shared
    @ObservedObject private var dormService = NativeDormService.shared
    /// The share code of a saved timetable laid over the user's; empty for none.
    @AppStorage("cpu.schedule.overlay.v1") private var overlayCode = ""
    @ObservedObject private var agendaService = NativeAgendaService.shared
    @ObservedObject private var examService = NativeExamService.shared
    @ObservedObject private var styleSettings = NativeScheduleStyleSettings.shared
    private let onDeviceSettings: () -> Void
    private let onLogin: () -> Void
    private let isBackgroundPreview: Bool

    /// The date the page was last told is today, see `scheduleDayBoundary`.
    @State private var dayStamp = ""
    /// A refresh that failed with a timetable already on screen, shown as an
    /// alert so the grid stays where it is (NapTable's 「课表未能更新」).
    @State private var refreshFailure: String?
    /// Fades the old page out when the view or the term changes (NapTable's
    /// source transition).
    @State private var crossfade = ScheduleSourceCrossfade()
    @State private var selectedDay = 1
    @State private var didInitializeDay = false
    @State private var viewMode: ScheduleViewMode = .week
    // Keep editing and adding in one presentation state. Two independent
    // `.sheet(item:)` modifiers can race when a course card overlaps the slot
    // grid, causing SwiftUI to show the add form for a real course.
    @State private var courseEditorPresentation: CourseEditorPresentation?
    @State private var weekPickerPresented = false
    /// The narrowest week in the week picker's adaptive grid (NapTable's 54pt).
    @ScaledMetric(relativeTo: .subheadline) private var weekChoiceWidth: CGFloat = 54
    @State private var scheduleToolsPresented = false
    @State private var backgroundEditorPresented = false
    @State private var stylePickerPresented = false
    @State private var unscheduledPresented = false
    @State private var occurrenceHistoryPresented = false
    /// 已删除的课程, from 更多.
    @State private var deletedCoursesPresented = false
    /// Bumped when the last sheet or alert has gone, to look again for a guide or notice held back.
    @State private var presentationQuietToken = 0
    /// 课表怎么用: shown once per device (`ScheduleGuideSheet.version`), and from 更多.
    @State private var guidePresented = false
    @AppStorage(ScheduleGuideSheet.seenKey) private var guideSeen = 0
    /// The line over the two-column strip, until it has been seen once.
    @AppStorage("nativeSchedule.coupleSplitHintSeen") private var coupleSplitHintSeen = false
    @State private var coupleSplitHintShownAt: Date?
    /// The split hint's measured height while it is up; 0 otherwise.
    @State private var coupleSplitHintHeight: CGFloat = 0
    /// What the overlay strip (情侣课表, a shared timetable on top) was last built from, and its days.
    @State private var overlayStripMemo = ScheduleOverlayStripMemo()
    @State private var sharingPresented = false
    @State private var couplePresented = false
    @State private var calendarPresented = false
    @State private var overlayPickerPresented = false
    @State private var commonFreePresented = false
    @State private var shareChoicePresented = false
    /// 调整这一次: the meeting being moved, while its sheet is up.
    @State private var occurrenceEditor: NativeOccurrenceEditorContext?
    @State private var occurrenceError: String?
    /// Why a course asked for from search or Shortcuts could not be opened.
    @State private var pendingCourseNotice: String?
#if DEBUG
    /// `course-preview`: the long-press card, which a script cannot open.
    @State private var debugPreviewBlock: NativeScheduleCourseBlock?
#endif
    /// An empty period tapped on the user's own timetable: a 日程 at its start, or a course in it.
    @State private var addChoice: ScheduleAddChoice?
    /// Two of the user's own courses in one period, to be pointed out once.
    @State private var overlapNotice: ScheduleOverlapNotice?
    /// The minute the partner's status line was last worked out for.
    @State private var coupleClock = Date()
    @State private var viewedShare: NativeSharedSchedule?
    @State private var sharePayload: NativeScheduleSharePayload?
    /// The picture being encoded for 分享课表图片; a newer export cancels it.
    @State private var shareExport: Task<Void, Never>?
    // Native pagers own the horizontal pan and keep the current page under the
    // finger. The center page is restored after a transition commits the new
    // week/day to the store, so vertical scrolling never competes with a
    // hand-written DragGesture.
    @State private var weekPageSelection = 1
    @State private var dayPageSelection = 1
    @State private var weekPaging = false
    @State private var dayPaging = false
    @State private var weekTransitionToken = 0
    @State private var weekJump: NativeScheduleWeekJump?
    @State private var dayTransitionToken = 0
    @State private var dayJump: NativeScheduleDayJump?
    @State private var monthAnchor = ""
    /// The day picked in the month view, and the one it opens on: the single
    /// selection of the calendar and of 当天安排 (see `monthPanelDate`).
    @State private var selectedMonthDate = ""
    @State private var pendingMonthDay: String?
    /// 今 from another month: the day its month selects before it is reached.
    @State private var pendingMonthReturnDate: String?
    /// A turn of the month the arrows or 今 asked the pager for.
    @State private var monthTurn: ScheduleMonthTurn?
    @State private var monthTurnID = 0
    @State private var monthTitleState = ScheduleMonthTitleState()
    /// 当天安排: a class row and the heading, growing with the text size as in NapTable.
    @ScaledMetric(relativeTo: .body) private var monthPanelRowHeight: CGFloat = 54
    @ScaledMetric(relativeTo: .headline) private var monthPanelHeaderHeight: CGFloat = 50
    /// The day whose whole 当天安排 is open in a sheet, from the count in its heading.
    @State private var monthDayDetails: ScheduleMonthDaySelection?
    /// What a row of that sheet asked for, run once the sheet has closed: a
    /// course's quick look and the 日程 editor are sheets of this page too.
    @State private var pendingMonthDayAction: (() -> Void)?
    /// The scrolling area's size: on an iPad the grids stretch to fill it and
    /// the day and month views gain a side column (`SchedulePadLayout`).
    @State private var viewport: CGSize = .zero
    /// What the tab bar takes from the bottom of `viewport`.
    @State private var viewportBottomInset: CGFloat = 0
    /// Where the day pager starts in the scrolling content.
    @State private var dayPagerTop: CGFloat = 0
    @State private var scrollOffset = ScheduleScrollOffset()
    @State private var dayBlocksCache = ScheduleDayBlocksCache()
    /// Changed when a day page lands: the timetable scrolls back to its top.
    @State private var scrollResetToken = 0
    /// The month the day view's side calendar shows, while it is paged away
    /// from the selected day's own month.
    @State private var sideMonthAnchor: String?

    init(
        store: NativeScheduleStore,
        onLogin: @escaping () -> Void = {},
        onDeviceSettings: @escaping () -> Void = {},
        isBackgroundPreview: Bool = false
    ) {
        _store = ObservedObject(wrappedValue: store)
        // The rows follow this timetable's own periods (15 at NJMU).
        if !store.isReadOnly { ScheduleSlot.timetable = store }
        self.onDeviceSettings = onDeviceSettings
        self.onLogin = onLogin
        self.isBackgroundPreview = isBackgroundPreview
    }

    /// The timetable is a dense grid and its sheets are laid out around it:
    /// text grows with the system setting up to the largest standard size and
    /// stops there, so accessibility sizes do not break the layout apart.
    static let largestTextSize = DynamicTypeSize.xxxLarge

    var body: some View {
        // Read here so the page is drawn again when the day changes: today's
        // column and header are worked out from the clock as it is drawn.
        let _ = dayStamp
        withExtraPresentations(mainBody)
            .dynamicTypeSize(...Self.largestTextSize)
    }

    /// Sheets added for single meetings, layering and the calendar, kept out
    /// of `mainBody` so its long modifier chain still type-checks.
    private func withExtraPresentations<Content: View>(_ content: Content) -> some View {
        content
        .background { ScheduleSourceCrossfadeAnchor(crossfade: crossfade).ignoresSafeArea() }
        // A picture of the old page must never outlive a change of look.
        .onChange(of: colorScheme) { _, _ in crossfade.cancel() }
        .onChange(of: reduceMotion) { _, reduced in if reduced { crossfade.cancel() } }
        .onDisappear { crossfade.cancel() }
        // Midnight with the page left open, or the app back after it: today
        // moves on whether or not the "now" line is being tracked.
        .scheduleDayBoundary(calendar: Self.chinaCalendar) {
            let today = Self.todayDate ?? ""
            if dayStamp != today { dayStamp = today }
        }
        // Without a timetable the state card says it and offers 重试; with
        // one, the timetable stays and an alert reports the failed refresh.
        .onChange(of: errorMessage) { _, message in
            guard let message, store.result != nil, !isUnauthorized, !isBackgroundPreview else { return }
            refreshFailure = message
        }
        .alert("课表未能更新", isPresented: Binding(
            get: { refreshFailure != nil }, set: { if !$0 { refreshFailure = nil } }
        )) {
            Button("重试") { refresh() }
            Button("好", role: .cancel) {}
        } message: {
            Text(refreshFailure ?? "")
        }
        // A course picked in system search or 打开课程: held by the router
        // until the timetable has its data, then opened at its next meeting.
        .onReceive(ScheduleShortcutRouter.shared.$pendingCourse) { _ in takePendingCourse() }
        .onChange(of: store.result != nil) { _, _ in takePendingCourse() }
        .onReceive(ScheduleShortcutRouter.shared.$pendingCourseFailure) { message in
            guard let message, !isBackgroundPreview, !isReadOnly else { return }
            ScheduleShortcutRouter.shared.pendingCourseFailure = nil
            pendingCourseNotice = message
        }
        .alert(pendingCourseNotice ?? "", isPresented: Binding(
            get: { pendingCourseNotice != nil }, set: { if !$0 { pendingCourseNotice = nil } })) {
            Button("好", role: .cancel) {}
        }
#if DEBUG
        .sheet(item: $debugPreviewBlock) { block in
            VStack(spacing: 16) {
                coursePreview(block)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .shadow(color: .black.opacity(0.15), radius: 20, y: 8)
                if let result = store.result {
                    VStack(spacing: 0) {
                        ForEach(Array(courseMenuSections(block, result: result).filter { !$0.isEmpty }.flatMap { $0 }.enumerated()),
                                id: \.offset) { _, action in
                            Label(action.title, systemImage: action.systemImage)
                                .foregroundStyle(action.role == .destructive ? Color.red : Color.primary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 16).padding(.vertical, 11)
                            Divider()
                        }
                    }
                    .frame(width: 250)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.black.opacity(0.25))
            .presentationDetents([.large])
        }
#endif
        .confirmationDialog("分享课表图片", isPresented: $shareChoicePresented, titleVisibility: .visible) {
            if let result = store.result {
                // The view on screen comes first: the day in the day view, the week otherwise.
                let target = shareDayTarget(result)
                if viewMode == .day, let target {
                    Button("这一天（\(occurrenceDateText(target.date))）") {
                        exportDayImage(result, day: target.day, week: target.week, date: target.date)
                    }
                }
                Button("这一周") { exportScheduleImage(result) }
                if viewMode != .day, let target {
                    Button("这一天（\(occurrenceDateText(target.date))）") {
                        exportDayImage(result, day: target.day, week: target.week, date: target.date)
                    }
                }
            }
            Button("取消", role: .cancel) {}
        }
        .sheet(item: $monthDayDetails, onDismiss: {
            let action = pendingMonthDayAction
            pendingMonthDayAction = nil
            action?()
        }) { selection in
            monthDayDetailsSheet(selection.date)
        }
        .sheet(isPresented: $commonFreePresented) {
            NativeCommonFreeView(
                store: store,
                // A free window becomes a 日程 from its start to its end: the
                // editor takes a draft carrying both.
                createAgenda: agendaService.available ? { date, start, end in
                    agendaService.presentation = .draft(NativeAgendaItem(id: "", title: "", date: date, start: start, end: end))
                } : nil
            )
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
            .padPageSheet()
        }
        .sheet(item: $occurrenceEditor) { context in
            NativeOccurrenceEditorSheet(
                context: context,
                calendar: store.calendar,
                slots: ScheduleSlot.all,
                coursesOn: { date in occurrenceNeighbours(on: date, excluding: context) },
                save: { change in
                    try await store.changeOccurrence(keys: context.keys, date: context.date, to: change)
                },
                restore: context.existing == nil ? nil : {
                    try await store.changeOccurrence(keys: context.keys, date: context.date, to: nil)
                }
            )
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
            .padPageSheet()
        }
        .alert("未能保存", isPresented: Binding(get: { occurrenceError != nil }, set: { if !$0 { occurrenceError = nil } })) {
            Button("好", role: .cancel) {}
        } message: {
            Text(occurrenceError ?? "")
        }
        .sheet(isPresented: $overlayPickerPresented) {
            NativeScheduleOverlayPicker(
                selection: $overlayCode,
                ownTerm: ownTermDates,
                openSharing: {
                    overlayPickerPresented = false
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { sharingPresented = true }
                },
                openCouple: {
                    overlayPickerPresented = false
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { couplePresented = true }
                }
            )
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $calendarPresented) {
            NavigationStack {
                NativeScheduleCalendarView(store: store)
                    .navigationTitle("Apple 日历")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("关闭", systemImage: "xmark") { calendarPresented = false }
                                .scheduleDismissButtonStyle()
                        }
                    }
            }
            .tint(.cpuBrand)
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
            .padPageSheet()
        }
    }

    private var mainBody: some View {
        ScheduleImmersiveChrome { immersive in
            // Keep the controls pinned while the timetable is being swiped.
            // The Web version treats this region as chrome outside its pager.
            if let result = store.result {
                scheduleHeader(result)
                    .padding(.horizontal, Self.contentInset)
                    .padding(.top, 8)
                    .padding(.bottom, 8)
                    .background {
                        // Immersive, the page runs on behind the controls and
                        // the status bar; otherwise they get a surface of their own.
                        if immersive {
                            EmptyView()
                        } else if preferences.backgroundImage(dark: colorScheme == .dark) != nil {
                            NativeScheduleBackgroundSurface().ignoresSafeArea(edges: .top)
                        } else if let canvas = styleCanvas {
                            canvas.ignoresSafeArea(edges: .top)
                        } else {
                            Color(uiColor: .systemGroupedBackground)
                        }
                    }
                    .overlay(alignment: .bottom) { if !immersive { Divider() } }
            }
        } content: {
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 16) {
                    // A timetable already on screen is never replaced by a
                    // state card. Lapsed authorization is a lasting state and
                    // gets a banner above it; a failed refresh is an alert.
                    if let result = store.result {
                        if isUnauthorized {
                            authorizationBanner
                        }

                        if viewMode == .day,
                           let adjustment = adjustment(day: selectedDay, week: weekNumber(store.selectedWeek), result: result) {
                            HStack(alignment: .top, spacing: 8) {
                                Image(systemName: "calendar.badge.exclamationmark")
                                    .foregroundStyle(Color.orange)
                                Text("\(shortDate(adjustment.date)) \(ChineseCalendarInfo.weekdayLabel(adjustment.date) ?? "") · \(adjustmentDetail(adjustment))")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 0)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 9)
                            .background(Color.orange.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                        }

                        if viewMode == .week, !mergesOverlay, let layer = coupleLayer {
                            if !coupleSplitHintSeen, !isBackgroundPreview {
                                // Once: what the two columns are, and the way back.
                                ScheduleCoupleSplitHint(
                                    onMerge: {
                                        coupleSplitHintSeen = true
                                        preferences.coupleWeekLayout = "merged"
                                    },
                                    onClose: { withAnimation(.snappy(duration: 0.2)) { coupleSplitHintSeen = true } }
                                )
                                .onAppear { coupleSplitHintShownAt = Date() }
                                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { coupleSplitHintHeight = $0 }
                                .onDisappear {
                                    coupleSplitHintHeight = 0
                                    // Seen for a moment counts as seen: it does not come back.
                                    if let shown = coupleSplitHintShownAt, Date().timeIntervalSince(shown) > 3 { coupleSplitHintSeen = true }
                                }
                            }
                            // Somebody else's timetable on top: two columns a day instead of the week grid.
                            overlayStrip(result, layer: layer)
                        } else if viewMode == .week {
                            // With 一起看的周视图 on 合并, both people's courses share this grid.
                            weekGrid(result)
                                .padding(.horizontal, -Self.contentInset)
                                .environment(\.scheduleCoupleMerged, mergesOverlay && coupleLayer != nil)
                        } else if viewMode == .day, let side = sideColumnWidth {
                            // A wide window: the day keeps the leading column, and a
                            // small month with the day's 日程 stands beside it.
                            HStack(alignment: .top, spacing: SchedulePadLayout.sideColumnGap) {
                                dayGrid(result)
                                    .frame(maxWidth: .infinity)
                                // Its own height: the row would otherwise stretch it to the day's.
                                daySideColumn(result)
                                    .frame(width: side)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .padding(.top, Self.dayGridTopInset)
                            }
                        } else if viewMode == .day {
                            if !isReadOnly {
                                let date = rawDayDate(selectedDay, week: weekNumber(store.selectedWeek), result: result)
                                // The timeline lists the ones with a time itself, among the classes.
                                let inTimeline = Set(timelineAgenda(
                                    NativeScheduleDayPage(week: store.selectedWeek.nilIfEmpty, day: selectedDay),
                                    result: result).map(\.id))
                                let entries = agendaService.on(date).filter { !inTimeline.contains($0.id) }
                                if !entries.isEmpty {
                                    ScheduleAgendaDayList(
                                        entries: entries,
                                        onToggle: { agendaService.toggle($0) },
                                        onOpen: { agendaService.open($0) },
                                        onAdd: { agendaService.openNew(date: date) }
                                    )
                                }
                            }
                            dayGrid(result)
                        } else if let side = monthSideColumnWidth {
                            // A wide window: 当天安排 beside the calendar, not under it.
                            HStack(alignment: .top, spacing: SchedulePadLayout.sideColumnGap) {
                                monthCalendar(result, beside: true)
                                    .frame(maxWidth: .infinity)
                                    .environment(\.scheduleMonthAvailableHeight, monthAvailableHeight(beside: true))
                                monthDayPanel(result, beside: true)
                                    .frame(width: side)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        } else if style == .minimal {
                            // 简约, as in NapTable: the calendar and 当天安排 are one
                            // panel with a hairline between them. The months slide
                            // inside it.
                            VStack(spacing: 0) {
                                monthCalendar(result, sharesPanel: true)
                                    .environment(\.scheduleMonthAvailableHeight, monthAvailableHeight(beside: false))
                                Rectangle()
                                    .fill(Color.primary.opacity(colorScheme == .dark ? 0.10 : 0.06))
                                    .frame(height: 0.5)
                                    .padding(.horizontal, 16)
                                monthDayPanel(result, sharesPanel: true)
                            }
                            // A holiday's fireworks play over the calendar as well.
                            .modifier(ScheduleHolidayFireworks())
                            .background { ScheduleSurface(cornerRadius: 20, isPanel: true) }
                            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                        } else {
                            monthCalendar(result)
                                .environment(\.scheduleMonthAvailableHeight, monthAvailableHeight(beside: false))
                            monthDayPanel(result)
                        }
                    } else if isUnauthorized {
                        authorizationState
                    } else if isLoading {
                        loadingState
                    } else if let message = errorMessage {
                        errorState(message)
                    } else {
                        loadingState
                    }
                }
                .padding(.horizontal, Self.contentInset)
                .padding(.top, 8)
                .padding(.bottom, 8 + weekBottomSpacing)
                .frame(maxWidth: .infinity, alignment: .topLeading)
                .coordinateSpace(.named(Self.contentSpace))
            }
            .scrollIndicators(.hidden)
            .scrollBounceBehavior(.basedOnSize, axes: .vertical)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // What is left under the controls: immersive, the scroll view's own
            // frame runs up behind them.
            .onGeometryChange(for: CGSize.self) {
                CGSize(width: $0.size.width, height: $0.size.height - $0.safeAreaInsets.top)
            } action: { viewport = $0 }
            .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.bottom } action: { viewportBottomInset = $0 }
            .modifier(ScheduleScrollTracking(offset: scrollOffset, resetToken: scrollResetToken))
        }
        .background {
            // Paper and board bring their own page colour; a photo still wins.
            if preferences.backgroundImage(dark: colorScheme == .dark) == nil, let canvas = styleCanvas {
                canvas.ignoresSafeArea()
            } else {
                NativeScheduleBackground(image: preferences.backgroundImage(dark: colorScheme == .dark),
                                         visibility: preferences.backgroundVisibility(dark: colorScheme == .dark),
                                         blur: preferences.backgroundBlur)
                    .ignoresSafeArea()
            }
        }
        .environment(\.scheduleHasBackground, preferences.backgroundImage(dark: colorScheme == .dark) != nil)
        .environment(\.scheduleBackgroundVisibility, preferences.backgroundVisibility(dark: colorScheme == .dark))
        .environment(\.scheduleStyle, style)
        .environment(\.scheduleCouple, coupleLayer)
        .environment(\.scheduleCourseMenu, courseMenuProvider)
        .environment(\.scheduleAgenda, agendaContext)
        .environment(\.schedulePalette, preferences.palette)
        .scheduleThemeColors(palette: preferences.palette)
        .task {
            viewMode = ScheduleViewMode(rawValue: preferences.defaultView) ?? .week
#if DEBUG
            // `CPU_DEBUG_SCHEDULE_VIEW=day` or `month` opens that view for one launch.
            if let mode = ProcessInfo.processInfo.environment["CPU_DEBUG_SCHEDULE_VIEW"].flatMap(ScheduleViewMode.init) {
                viewMode = mode
            }
            // `CPU_DEBUG_DAY=7` opens the day view on that weekday.
            if let day = ProcessInfo.processInfo.environment["CPU_DEBUG_DAY"].flatMap(Int.init), (1...7).contains(day) {
                selectedDay = day
                didInitializeDay = true
            }
#endif
            adoptSelectionIfNeeded()
            if viewMode == .month { seedMonthSelection(store.result) }
#if DEBUG
            if !isBackgroundPreview,
               ["1", "crop"].contains(ProcessInfo.processInfo.environment["CPU_DEBUG_BACKGROUND_EDITOR"]) {
                backgroundEditorPresented = true
            }
            // `CPU_DEBUG_SCHEDULE_ACTION` runs one action once the timetable has
            // loaded, so its result can be checked without tapping through:
            // `share-image`, `calendar`, `tools`, `course-sheet`, `course-editor`, `style-picker`, `live-activity`,
            // `sharing` (the share-code page with sample state), `shared-view`
            // (a sample shared timetable, read-only), or against a real server
            // (see `connectDebugShareAPI`) `share-open`, `share-publish`, and
            // `share-import` or `share-import-view` with `CPU_DEBUG_SHARE_CODE`.
            // `CPU_DEBUG_COUPLE=active` binds the sample timetable to a sample
            // partner (`pending` shows an invite); the `couple` action opens the sheet.
            // `CPU_DEBUG_COUPLE_LAYOUT=merged|split` sets 一起看的周视图 for this launch.
            if !isBackgroundPreview, let layout = ProcessInfo.processInfo.environment["CPU_DEBUG_COUPLE_LAYOUT"] {
                preferences.coupleWeekLayout = NativeSchedulePreferences.normalizedCoupleWeekLayout(layout)
            }
            if !isBackgroundPreview, !isReadOnly,
               let state = ProcessInfo.processInfo.environment["CPU_DEBUG_COUPLE"] {
                for _ in 0..<40 where store.result == nil || store.calendar == nil {
                    try? await Task.sleep(for: .milliseconds(100))
                }
                if state == "pending" {
                    NativeCoupleService.shared.installDebugState(status: .pending(code: "K7M2QX", expired: false), partner: nil)
                } else if let result = store.result {
                    NativeCoupleService.shared.installDebugState(
                        status: .active(anniversary: "2025-05-20",
                                        me: CoupleMember(nickname: "阿青", color: "blue", syncedAt: "2026-10-08T01:30:00.000Z"),
                                        partner: CoupleMember(nickname: "小鹿", color: "pink", syncedAt: "2026-10-08T03:10:00.000Z")),
                        partner: debugPartnerSchedule(result)
                    )
                }
            }
            // `CPU_DEBUG_WEEK=2` moves to that teaching week once the timetable is on
            // screen; with `CPU_DEBUG_DAY` the overlay strip then scrolls to that day of it.
            if !isBackgroundPreview, let week = ProcessInfo.processInfo.environment["CPU_DEBUG_WEEK"] {
                for _ in 0..<40 where store.result == nil {
                    try? await Task.sleep(for: .milliseconds(100))
                }
                try? await Task.sleep(for: .milliseconds(600))
                if store.result?.weeks.contains(where: { $0.value == week }) == true {
                    store.commitWeekSelection(week)
                }
            }
            // `CPU_DEBUG_DORM=active` (`member`, `empty`, `none`, `loading`, `error`) puts the
            // sample timetable in a sample dorm; the `dorm`, `dorm-week`, `dorm-free`,
            // `dorm-morning`, `dorm-room`, `dorm-cell` and `dorm-join` actions open its sheet.
            if !isBackgroundPreview, !isReadOnly,
               let state = ProcessInfo.processInfo.environment["CPU_DEBUG_DORM"] {
                for _ in 0..<40 where store.result == nil || store.calendar == nil {
                    try? await Task.sleep(for: .milliseconds(100))
                }
                NativeDormService.shared.installDebugSample(state, store: store)
            }
            // `CPU_DEBUG_AGENDA=1` draws a week of sample 日程 without a site session.
            if !isBackgroundPreview, !isReadOnly, ProcessInfo.processInfo.environment["CPU_DEBUG_AGENDA"] == "1" {
                NativeAgendaService.shared.installDebugSample()
            }
            // `CPU_DEBUG_EXAMS=1` adds sample exams the same way.
            if !isBackgroundPreview, !isReadOnly, ProcessInfo.processInfo.environment["CPU_DEBUG_EXAMS"] == "1" {
                NativeExamService.shared.installDebugSample()
            }
            if !isBackgroundPreview, !isReadOnly,
               let action = ProcessInfo.processInfo.environment["CPU_DEBUG_SCHEDULE_ACTION"] {
                for _ in 0..<40 where store.result == nil {
                    try? await Task.sleep(for: .milliseconds(100))
                }
                // `CPU_DEBUG_SCHEDULE_PRIORITY` names the courses to show first, in order.
                if let names = ProcessInfo.processInfo.environment["CPU_DEBUG_SCHEDULE_PRIORITY"] {
                    let ordered = names.split(separator: ",").map { NativeSchedulePriority.key(String($0)) }
                    store.installDebugPriorities(Dictionary(
                        uniqueKeysWithValues: ordered.reversed().enumerated().map { ($1, $0 + 1) }
                    ))
                }
                if let result = store.result {
                    switch action {
                    case "couple": couplePresented = true
                    case "dorm", "dorm-week": dormService.open(page: .week)
                    case "dorm-free": dormService.open(page: .free)
                    case "dorm-morning": dormService.open(page: .morning)
                    case "dorm-room": dormService.open(page: .room)
                    case "dorm-cell": dormService.presentation = DormPresentation(page: .week, showsCellDetail: true)
                    case "dorm-join": dormService.open(code: "K7M2QX")
                    case "share-image": exportScheduleImage(result)
                    case "share-day":
                        if let target = shareDayTarget(result) {
                            exportDayImage(result, day: target.day, week: target.week, date: target.date)
                        }
                    case "calendar", "calendar-file": calendarPresented = true
                    case "tools": scheduleToolsPresented = true
                    case "background": backgroundEditorPresented = true
                    case "course-sheet", "course-editor":
                        let week = weekNumber(store.selectedWeek)
                        if let (day, block) = (1...7).lazy.compactMap({ day in
                            blocks(for: day, week: week, result: result).first.map { (day, $0) }
                        }).first {
                            selectCourse(block, day: day, week: week, result: result)
                            if action == "course-editor", case .preview(let selection) = courseEditorPresentation {
                                courseEditorPresentation = .edit(selection)
                            }
                        }
                    case "sharing", "shared-view":
                        guard let sample = debugSharedSchedule(result) else { break }
                        NativeScheduleSharingService.shared.installDebugState(
                            library: NativeSharedScheduleLibrary(account: "debug", schedules: [sample], caredCode: sample.meta.code),
                            mine: [NativeScheduleShareMeta(
                                code: "K7QM4WPX", owner: "阿青", semester: result.currentSemester,
                                courseCount: result.cells.reduce(0) { $0 + $1.courses.count },
                                updatedAt: "2026-10-07T02:00:00.000Z"
                            )]
                        )
                        if action == "sharing" { sharingPresented = true } else { viewedShare = sample }
                    // With `CPU_DEBUG_OCCURRENCES=1`: `occurrence-editor` runs 调整这一次 on
                    // Wednesday's first course, `occurrence-cancelled` taps the cancelled one.
                    case "course-preview", "course-preview-moved":
                        let week = weekNumber(store.selectedWeek)
                        let day = action == "course-preview" ? 3 : 4
                        let shown = blocks(for: day, week: week, result: result)
                        debugPreviewBlock = action == "course-preview" ? shown.first : shown.first { $0.isMovedOccurrence }
                    case "occurrence-editor", "occurrence-cancelled":
                        let week = weekNumber(store.selectedWeek)
                        let day = action == "occurrence-editor" ? 3 : 1
                        let shown = blocks(for: day, week: week, result: result)
                        if action == "occurrence-cancelled", let ghost = shown.first(where: { $0.cancelledOccurrence != nil }) {
                            selectCourse(ghost, day: day, week: week, result: result)
                        } else if let block = shown.first {
                            courseMenuSections(block, result: result).flatMap { $0 }
                                .first { $0.title == "调整这一次" }?.perform()
                        }
                    case "overlay", "overlay-picker":
                        // A classmate at NJMU, whose bells differ from CPU's, laid on top.
                        guard var sample = debugSharedSchedule(result) else { break }
                        let bells: [(String, String)] = [
                            ("08:00", "08:40"), ("08:50", "09:30"), ("09:40", "10:20"), ("10:30", "11:10"), ("11:20", "12:00"),
                            ("12:10", "12:50"), ("14:00", "14:40"), ("14:50", "15:30"), ("15:40", "16:20"), ("16:30", "17:10"),
                            ("17:20", "18:00"), ("18:10", "18:50"), ("19:00", "19:40"), ("19:50", "20:30"), ("20:40", "21:20"),
                        ]
                        let calendar = sample.calendar
                        sample.calendar = NativeScheduleCalendar(
                            source: calendar.source, semesters: calendar.semesters, currentSemester: calendar.currentSemester,
                            currentWeek: calendar.currentWeek, semesterStart: calendar.semesterStart, semesterEnd: calendar.semesterEnd,
                            weeks: calendar.weeks,
                            periods: bells.enumerated().map { NativeSchedulePeriod(number: $0.offset + 1, startTime: $0.element.0, endTime: $0.element.1) },
                            adjustments: calendar.adjustments, school: "南京医科大学"
                        )
                        sample.remark = "小林"
                        NativeScheduleSharingService.shared.installDebugState(
                            library: NativeSharedScheduleLibrary(account: "debug", schedules: [sample]), mine: []
                        )
                        overlayCode = sample.meta.code
                        if action == "overlay-picker" { overlayPickerPresented = true }
                    case "common-free":
                        // A saved classmate at NJMU to compare with.
                        guard var sample = debugSharedSchedule(result) else { break }
                        sample.remark = "小林"
                        NativeScheduleSharingService.shared.installDebugState(
                            library: NativeSharedScheduleLibrary(account: "debug", schedules: [sample]), mine: []
                        )
                        commonFreePresented = true
                    case "style-picker":
                        stylePickerPresented = true
                    // With `CPU_DEBUG_UNSCHEDULED=1`: the courses without a fixed time.
                    case "exams":
                        agendaService.presentation = .exams
                    case "unscheduled":
                        unscheduledPresented = true
                    case "occurrence-history":
                        occurrenceHistoryPresented = true
                    // 课表怎么用, as it is shown the first time.
                    case "guide":
                        guidePresented = true
                    // With `CPU_DEBUG_AGENDA=1`: `agenda-edit` opens a sample 日程 in its editor,
                    // `agenda-add` taps the first empty period of the week, `agenda-new` picks
                    // 添加日程 there, and `agenda-list` opens 日程与待办.
                    case "agenda-edit":
                        if let item = agendaService.items.first(where: { !$0.start.isEmpty && !$0.repeats }) ?? agendaService.items.first {
                            agendaService.presentation = .edit(item)
                        }
                    case "agenda-add", "agenda-new":
                        let week = weekNumber(store.selectedWeek)
                        if let (day, slot) = (1...5).lazy.compactMap({ day -> (Int, Int)? in
                            let taken = blocks(for: day, week: week, result: result)
                            return (1...ScheduleSlot.all.count).first { slot in
                                !taken.contains { $0.startSlot <= slot && slot <= $0.endSlot }
                            }.map { (day, $0) }
                        }).first, let date = rawDayDate(day, week: week, result: result) {
                            if action == "agenda-add" {
                                presentAddCourse(day: day, week: week, startSlot: slot, date: date)
                            } else {
                                agendaService.openNew(date: date, start: ScheduleSlot.all.first { $0.number == slot }?.start)
                            }
                        }
                    case "agenda-list":
                        agendaService.openList()
                    case "live-activity":
                        // The demo class from the device settings, for a lock screen or Dynamic Island shot.
                        NativeLiveActivityController.shared.startPreview()
                    case "share-open":
                        sharingPresented = true
                    case "share-publish":
                        // The real thing, against whatever `CPU_DEBUG_API_ORIGIN` names.
                        do { try await NativeScheduleSharingService.shared.publish() } catch { print("share-publish failed: \(error.localizedDescription)") }
                        sharingPresented = true
                    case "share-import", "share-import-view":
                        let service = NativeScheduleSharingService.shared
                        do {
                            let code = ProcessInfo.processInfo.environment["CPU_DEBUG_SHARE_CODE"] ?? ""
                            let schedule = try await service.preview(code)
                            service.save(schedule, remark: ProcessInfo.processInfo.environment["CPU_DEBUG_SHARE_REMARK"] ?? "")
                            service.care(schedule.meta.code)
                            try? await service.loadMine()
                            if action == "share-import" { sharingPresented = true } else { viewedShare = service.library.schedules.first { $0.meta.code == schedule.meta.code } }
                        } catch {
                            print("share-import failed: \(error.localizedDescription)")
                            sharingPresented = true
                        }
                    default: break
                    }
                }
            }
#endif
        }
        .task(id: store.selectedSemester) {
            await store.refreshDisplayPriorities()
        }
        .task(id: overlapCheckID) {
            // Once the week has settled on screen.
            do { try await Task.sleep(for: .milliseconds(900)) } catch { return }
            checkOverlapNotice()
            presentGuideIfNeeded()
        }
        .onChange(of: isPresentingAnything) { _, presenting in
            if !presenting { presentationQuietToken += 1 }
        }
        .task(id: presentationQuietToken) {
            // A guide or notice held back while something was up comes once
            // the last one has finished sliding away.
            guard presentationQuietToken > 0 else { return }
            do { try await Task.sleep(for: .milliseconds(700)) } catch { return }
            // A course from search or 打开课程 that came while a sheet was up goes first.
            takePendingCourse()
            checkOverlapNotice()
            presentGuideIfNeeded()
        }
        .sheet(isPresented: $guidePresented) {
            ScheduleGuideSheet(overlayIsOn: overlayIsOn)
        }
        .alert(ScheduleOverlapNotice.title, isPresented: Binding(
            get: { overlapNotice != nil }, set: { if !$0 { overlapNotice = nil } }
        ), presenting: overlapNotice) { _ in
            Button("知道了", role: .cancel) {}
        } message: { notice in
            Text(notice.text)
        }
        .onChange(of: store.result?.currentSemester) { _, _ in
            adoptSelectionIfNeeded()
        }
        .onChange(of: store.result?.currentWeek) { _, _ in
            adoptSelectionIfNeeded()
        }
        .onChange(of: store.selectedWeek) { _, _ in
            guard !weekPaging, !dayPaging else { return }
            finishMonthDaySelectionIfReady()
            if pendingMonthDay == nil, !visibleDays.contains(selectedDay) { selectedDay = visibleDays.last ?? 1 }
            resetPagerSelections()
        }
        .onChange(of: store.calendar) { _, _ in
            finishMonthDaySelectionIfReady()
        }
        .onChange(of: preferences.showSaturday) { _, _ in
            if !visibleDays.contains(selectedDay) { selectedDay = visibleDays.last ?? 1 }
            resetPagerSelections()
        }
        .onChange(of: preferences.showSunday) { _, _ in
            if !visibleDays.contains(selectedDay) { selectedDay = visibleDays.last ?? 1 }
            resetPagerSelections()
        }
        .onChange(of: viewMode) { _, mode in
            resetPagerSelections()
            // The switch has already seeded the month, before the mode changed;
            // this is for a month view opened any other way and changes nothing then.
            if mode == .month { seedMonthSelection(store.result, reset: true) }
        }
        .onDisappear {
            weekTransitionToken &+= 1
            dayTransitionToken &+= 1
            weekPaging = false
            dayPaging = false
            dayJump = nil
        }
        .sheet(item: $courseEditorPresentation) { presentation in
            Group {
                switch presentation {
                case .preview(let selection):
                    NativeCourseQuickLookSheet(selection: selection, store: store)
                        .environment(\.schedulePalette, preferences.palette)
                        .environment(\.scheduleThemeBrand, ScheduleStyle.themeBrand(palette: preferences.palette))
                case .edit(let selection):
                    NativeCourseEditorSheet(selection: selection, store: store)
                        .presentationDetents([.large])
                        .padPageSheet()
                case .add(let context):
                    NativeCourseEditorSheet(
                        selection: nil,
                        store: store,
                        defaultDay: context.day,
                        defaultWeek: context.week,
                        defaultStartSlot: context.startSlot
                    )
                    .presentationDetents([.large])
                    .padPageSheet()
                }
            }
            .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $weekPickerPresented) {
            weekPicker
                .presentationDetents([.medium, .large])
        }
        .sheet(isPresented: $backgroundEditorPresented) {
            NavigationStack {
                NativeScheduleBackgroundEditor(preferences: preferences, scheduleStore: store)
            }
            .presentationDragIndicator(.visible)
            .padPageSheet()
        }
        .sheet(isPresented: $occurrenceHistoryPresented) {
            NavigationStack {
                ScheduleOccurrenceHistory(store: store) { key in
                    // The timetable on screen names the course when it holds it.
                    for cell in store.result?.cells ?? [] {
                        if let course = cell.courses.first(where: { $0.editKeys.contains(key) }) { return course.name }
                    }
                    return nil
                }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("关闭", systemImage: "xmark") { occurrenceHistoryPresented = false }
                            .scheduleDismissButtonStyle()
                    }
                }
            }
            .tint(.cpuBrand)
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $deletedCoursesPresented) {
            NavigationStack {
                ScheduleDeletedCoursesView(store: store)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("关闭", systemImage: "xmark") { deletedCoursesPresented = false }
                                .scheduleDismissButtonStyle()
                        }
                    }
            }
            .tint(.cpuBrand)
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $unscheduledPresented) {
            NavigationStack {
                NativeUnscheduledCoursesView(courses: store.result?.unscheduled ?? [])
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("关闭", systemImage: "xmark") { unscheduledPresented = false }
                                .scheduleDismissButtonStyle()
                        }
                    }
            }
            .tint(.cpuBrand)
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $stylePickerPresented) {
            NavigationStack {
                ScheduleStylePicker(palette: preferences.palette)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("关闭", systemImage: "xmark") { stylePickerPresented = false }
                                .scheduleDismissButtonStyle()
                        }
                    }
            }
            .tint(.cpuBrand)
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
            .padPageSheet()
        }
        .sheet(isPresented: $scheduleToolsPresented) {
            Group {
                if let result = store.result {
                    scheduleToolsSheet(result)
                }
            }
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(28)
            .presentationBackground(.regularMaterial)
            .padPageSheet()
        }
        .sheet(item: scheduleChangeNoticeBinding) { notice in
            NativeScheduleChangeNoticeSheet(notice: notice) {
                store.dismissScheduleChangeNotice()
            }
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .sheet(item: $sharePayload) { payload in
            NativeShareFileSheet(items: payload.items)
                .ignoresSafeArea()
        }
        .onDisappear { shareExport?.cancel() }
        .sheet(isPresented: $sharingPresented) {
            NativeScheduleSharingView(store: store) { schedule in
                // Let the sheet finish closing before the cover goes up.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { viewedShare = schedule }
            }
            .presentationDragIndicator(.visible)
            .padPageSheet()
        }
        .fullScreenCover(item: $viewedShare) { schedule in
            NativeSharedScheduleScreen(schedule: schedule)
        }
        .sheet(isPresented: $couplePresented) {
            NativeCoupleSheet(partnerNow: { coupleNowText(now: $0, short: false) ?? "" })
                .presentationDragIndicator(.visible)
                .padPageSheet()
        }
        .sheet(item: isReadOnly || isBackgroundPreview ? .constant(nil) : $dormService.presentation) { presentation in
            NativeDormSheet(presentation: presentation)
                .presentationDragIndicator(.visible)
                .padPageSheet()
        }
        .sheet(item: isReadOnly ? .constant(nil) : $agendaService.presentation) { presentation in
            NativeAgendaSheet(presentation: presentation)
                .presentationDragIndicator(.visible)
                .padPageSheet()
        }
        .confirmationDialog(addChoice?.title ?? "",
                            isPresented: Binding(get: { addChoice != nil }, set: { if !$0 { addChoice = nil } }),
                            titleVisibility: .visible, presenting: addChoice) { choice in
            Button("添加日程") { agendaService.openNew(date: choice.date, start: choice.start) }
            Button("添加课程") { courseEditorPresentation = .add(choice.course) }
            Button("取消", role: .cancel) {}
        }
    }

    /// Somebody else's shared timetable: everything that would change it is off.
    private var isReadOnly: Bool { store.isReadOnly }

    /// When `course` next meets after `date`: the day homework set today is due.
    private func homeworkDue(course: String, after date: String) -> (date: String, start: String)? {
        guard let snapshot = store.latestSnapshot else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = NativeScheduleOccurrences.timeZone
        formatter.dateFormat = "HH:mm"
        let name = course.filter { !$0.isWhitespace }
        return NativeAgendaRules.nextMeeting(
            NativeScheduleOccurrences.make(snapshot)
                .filter { $0.course.name.filter { !$0.isWhitespace } == name }
                .map { (date: $0.date, start: formatter.string(from: $0.start)) },
            after: date)
    }

    /// The nearest exam, for the 考试安排 row.
    private var examToolDetail: String {
        let today = NativeAgendaRules.today()
        guard let next = NativeExamRules.ordered(examService.exams, today: today).first,
              let when = next.when, when.date >= today else { return "教务排出的考试时间和地点" }
        return "\(next.courseName) · \(NativeExamRules.countdown(when.date, today: today))"
    }

    /// Lets the tools sheet finish closing before a 日程 sheet opens over the timetable.
    private func presentAgendaAfterTools(_ present: @escaping () -> Void) {
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(350))
            present()
        }
    }

    /// The user's 日程 on their own timetable; somebody else's shared timetable draws none.
    private var agendaContext: ScheduleAgendaContext? {
        guard !isReadOnly, !agendaService.items.isEmpty else { return nil }
        let service = agendaService
        return ScheduleAgendaContext(items: service.items, open: { service.open($0) }, toggle: { service.toggle($0) })
    }

#if DEBUG
    /// The timetable on screen dressed up as one a roommate shared.
    private func debugSharedSchedule(_ result: NativeScheduleResult) -> NativeSharedSchedule? {
        guard let calendar = store.calendar else { return nil }
        return NativeSharedSchedule(
            meta: NativeScheduleShareMeta(
                code: "R8TN3HVC", owner: "小王", semester: result.currentSemester,
                courseCount: result.cells.reduce(0) { $0 + $1.courses.count },
                updatedAt: "2026-10-06T08:00:00.000Z"
            ),
            schedule: result, calendar: calendar, remark: "室友小王"
        )
    }

    /// A partner for the sample timetable: every third course is taken
    /// together, another third sits one period later so the two overlap, and
    /// the rest moves into periods the user has free.
    private func debugPartnerSchedule(_ result: NativeScheduleResult) -> NativeSharedSchedule? {
        guard let calendar = store.calendar else { return nil }
        let names = ["物理化学", "天然药物化学", "生药学", "药用植物学", "临床药理学", "药物毒理学"]
        var index = 0
        let cells = result.cells.map { cell in
            NativeScheduleCell(day: cell.day, bigSlot: cell.bigSlot, courses: cell.courses.map { course in
                defer { index += 1 }
                let start = course.startSlot ?? cell.bigSlot * 2 - 1, end = course.endSlot ?? cell.bigSlot * 2
                func copy(_ name: String, _ start: Int, _ end: Int) -> NativeScheduleCourse {
                    NativeScheduleCourse(name: name, teacher: "陈老师", weeks: course.weeks, weekList: course.weekList,
                                         location: "实验楼 \(301 + index)", startSlot: min(ScheduleSlot.all.count, start), endSlot: min(ScheduleSlot.all.count, end))
                }
                switch index % 3 {
                case 0: return copy(course.name, start, end)
                case 1: return copy(names[index % names.count], start + 1, end + 1)
                default: return copy(names[index % names.count], start <= 2 ? 7 : 3, start <= 2 ? 8 : 4)
                }
            })
        }
        // A partner's timetable carries only what the grid draws.
        let schedule = NativeScheduleResult(source: result.source, semesters: result.semesters, weeks: result.weeks,
                                            currentSemester: result.currentSemester, currentWeek: result.currentWeek, cells: cells)
        return NativeSharedSchedule(
            meta: NativeScheduleShareMeta(code: "COUPLE", owner: "小鹿", semester: result.currentSemester),
            schedule: schedule, calendar: calendar, remark: ""
        )
    }
#endif

    /// 更多's line under 宿舍课表: the dorm when the user is in one.
    private var dormToolDetail: String {
        guard let room = dormService.room else { return "室友谁有空、谁要早八" }
        return "\(room.name.isEmpty ? "我的宿舍" : room.name) · \(room.members.count) 人"
    }

    /// `CPU_DEBUG_HOLIDAY_GREETING=国庆快乐`: every empty day reads as that holiday, fireworks and all.
    private var debugHolidayGreeting: String? {
#if DEBUG
        ProcessInfo.processInfo.environment["CPU_DEBUG_HOLIDAY_GREETING"]
#else
        nil
#endif
    }

    private var isLoading: Bool {
        store.state == .loading
    }

    private var isUnauthorized: Bool {
        store.state == .unauthorized
    }

    private var errorMessage: String? {
        let value = store.errorMessage?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return value.isEmpty ? nil : value
    }

    private var style: ScheduleStyle { styleSettings.style }

    /// The page colour a style brings with it, if any.
    private var styleCanvas: Color? { style.canvasColor(dark: colorScheme == .dark) }

    private var scheduleChangeNoticeBinding: Binding<NativeScheduleChangeNotice?> {
        Binding(
            get: { store.scheduleChangeNotice },
            set: { if $0 == nil { store.dismissScheduleChangeNotice() } }
        )
    }

    /// In a window wide enough (an iPad held sideways) the term, the week
    /// navigator and the view controls share one row: height is what such a
    /// window is short of, and the grid below gets the row back.
    private var usesWideHeader: Bool {
        horizontalSizeClass == .regular && viewport.width - 2 * Self.contentInset >= 960
    }

    private func scheduleHeader(_ result: NativeScheduleResult) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if usesWideHeader {
                HStack(alignment: .center, spacing: 12) {
                    semesterMenu(result)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    headerNavigator(result)
                        .frame(width: 360)
                    HStack(alignment: .center, spacing: 10) {
                        headerControls(result)
                    }
                    .frame(maxWidth: .infinity, alignment: .trailing)
                }
            } else {
                HStack(alignment: .center, spacing: 10) {
                    semesterMenu(result)

                    Spacer(minLength: 8)

                    headerControls(result)
                }

                headerNavigator(result)
            }

            // Web's day view keeps the week navigator and the seven-day strip
            // as separate controls. The strip is the compact day selector;
            // the grid below can therefore start directly at the first slot.
            if viewMode == .day {
                dayPicker(result)
            }

        }
    }

    /// The refresh spinner, the day/week/month switch and 更多.
    @ViewBuilder
    private func headerControls(_ result: NativeScheduleResult) -> some View {
        if isLoading {
            ProgressView()
                .controlSize(.small)
                .accessibilityLabel("正在更新课表")
        }

        Picker("课表视图", selection: Binding(
            get: { viewMode },
            set: { mode in
                guard mode != viewMode else { return }
                let covered = beginSourceTransition()
                // The month's day is chosen before its first layout, or the
                // calendar would show the month it was left on for a frame.
                // Leaving it, the day picked there becomes the one browsed.
                if mode == .month {
                    seedMonthSelection(store.result, reset: true)
                } else if viewMode == .month {
                    commitMonthSelection()
                }
                viewMode = mode
                Task { await finishSourceTransition(covered) }
            }
        )) {
            // Keep the day/week order from Web; month follows them.
            Text("日").tag(ScheduleViewMode.day)
            Text("周").tag(ScheduleViewMode.week)
            Text("月").tag(ScheduleViewMode.month)
        }
        .pickerStyle(.segmented)
        .controlSize(.small)
        .labelsHidden()
        .frame(width: 112)
        .accessibilityLabel("切换课表视图")

        // The icon buttons share one glass capsule, the way a toolbar groups
        // its items. 更多 stays at the trailing edge, matching the Web header.
        HStack(spacing: 0) {
            if preferences.showFreeTimeEntry, !result.unscheduled.isEmpty {
                freeTimeEntry(count: result.unscheduled.count)
            }
            scheduleToolsMenu()
        }
        .padding(.horizontal, 2)
        .modifier(ScheduleGlassControl(cornerRadius: 18))
    }

    /// NapTable's clock for the courses with no set day and period, with
    /// their number on it. 更多 still lists them when this is switched off.
    private func freeTimeEntry(count: Int) -> some View {
        Button {
            unscheduledPresented = true
        } label: {
            Image(systemName: "clock.badge.questionmark")
                .font(.system(size: 16, weight: .medium))
                .frame(width: 36, height: 36)
                .contentShape(Rectangle())
                .overlay(alignment: .topTrailing) {
                    Text(count > 99 ? "99+" : String(count))
                        .font(.system(size: 9, weight: .semibold).monospacedDigit())
                        .foregroundStyle(.white)
                        .padding(.horizontal, 3)
                        .frame(minWidth: 14, minHeight: 14)
                        .background(navigatorAccent, in: Capsule())
                        // NapTable's placement: tucked just inside the 36pt
                        // icon, so the shared glass capsule never clips it.
                        .offset(x: -1, y: 1)
                }
        }
        .buttonStyle(.plain)
        .foregroundStyle(.primary)
        .accessibilityLabel("自由时间课程")
        .accessibilityValue("\(count) 门，点击查看")
        .transaction { $0.animation = nil }
    }

    /// The week (or month) title at the leading edge, its two arrows at the
    /// trailing one. The grid itself swipes from week to week, so the arrows
    /// are small and the title takes the width.
    @ViewBuilder
    private func headerNavigator(_ result: NativeScheduleResult) -> some View {
        if viewMode == .month {
            monthNavigator()
        } else {
            HStack(alignment: .center, spacing: 0) {
                VStack(alignment: .leading, spacing: 3) {
                    // The week and its dates share a baseline; the row opens
                    // the week picker. The accent colour says it can be tapped.
                    Button {
                        weekPickerPresented = true
                    } label: {
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Text(weekTitle(result))
                                .font(.headline)
                                .fontDesign(navigatorTitleDesign)
                                .foregroundStyle(navigatorAccent)
                            if let range = weekRange(result), !range.isEmpty {
                                Text(range)
                                    .font(.subheadline)
                                    .fontDesign(navigatorDateDesign)
                                    .foregroundStyle(navigatorSecondary)
                            }
                        }
                        // Another term brings another week with it: that one is
                        // swapped at once, only a turned week rolls.
                        .transaction(value: store.selectedSemester) { $0.animation = nil }
                        .scheduleRollingNumber(Double(weekNumber(store.selectedWeek) ?? 0))
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                        .frame(maxWidth: .infinity, minHeight: showsOverlayLine ? nil : Self.navigatorHeight, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("选择周次")
                    .accessibilityValue([weekTitle(result), weekRange(result)].compactMap { $0 }.joined(separator: "，"))
                    // The page turn's own animation stops here, or the row
                    // would slide with the grid; the digits roll on theirs.
                    .transaction { $0.animation = nil }

                    // Bound to a partner, or with a shared timetable laid on
                    // top: their line sits under the week, in the same column.
                    if let shared = overlayShared {
                        sharedOverlayLine(shared)
                    } else if isCoupleBound {
                        coupleStatusLine
                    }
                }
                .padding(.leading, Self.navigatorTitleInset)
                .frame(maxWidth: .infinity, minHeight: Self.navigatorHeight, alignment: .leading)

                jumpToNowButton(result)

                weekStepButton(
                    systemName: "chevron.left",
                    label: "上一周",
                    enabled: canMoveWeek(-1, result: result)
                ) {
                    moveWeek(-1, result: result)
                }

                weekStepButton(
                    systemName: "chevron.right",
                    label: "下一周",
                    enabled: canMoveWeek(1, result: result)
                ) {
                    moveWeek(1, result: result)
                }
            }
        }
    }

    /// 今: back to this week, today or this month. It sits with the arrows,
    /// which leaves the row above to the term's name.
    @ViewBuilder
    private func jumpToNowButton(_ result: NativeScheduleResult) -> some View {
        if preferences.showBackToWeek {
            let atNow = isViewingCurrentPosition(result)
            Button {
                switch viewMode {
                case .day: jumpToCurrentDay(result)
                case .week: jumpToCurrentWeek(result)
                case .month: jumpToCurrentMonth()
                }
            } label: {
                Text("今")
                    .font(.system(size: 15, weight: .semibold))
                    .frame(width: 40, height: Self.navigatorHeight)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .foregroundStyle(atNow ? AnyShapeStyle(.tertiary) : AnyShapeStyle(navigatorAccent))
            .hoverEffect(.highlight)
            .accessibilityLabel(viewMode == .month ? "回到本月" : (viewMode == .day ? "跳转到今日" : "回到本周"))
            .keyboardShortcut("t", modifiers: .command)
            // A background refresh keeps the cached timetable usable, so
            // only the meaningless jump is disabled.
            .disabled(atNow)
        }
    }

    private func monthNavigator() -> some View {
        HStack(alignment: .center, spacing: 0) {
            ScheduleMonthNavigatorTitle(
                state: monthTitleState, anchor: monthAnchor.isEmpty ? (Self.todayDate ?? "") : monthAnchor,
                design: navigatorTitleDesign, accent: navigatorAccent, secondary: navigatorSecondary
            )
            .padding(.leading, Self.navigatorTitleInset)
            .frame(maxWidth: .infinity, minHeight: Self.navigatorHeight, alignment: .leading)

            if let result = store.result { jumpToNowButton(result) }
            weekStepButton(systemName: "chevron.left", label: "上个月", enabled: true) { moveMonth(-1) }
            weekStepButton(systemName: "chevron.right", label: "下个月", enabled: true) { moveMonth(1) }
        }
    }

    /// `sharesPanel` is 简约 on a phone, where the calendar and 当天安排 are one panel.
    private func monthCalendar(_ result: NativeScheduleResult, beside: Bool = false,
                               sharesPanel: Bool = false) -> some View {
        NativeScheduleMonthView(
            monthAnchor: monthAnchor.isEmpty ? (Self.todayDate ?? "") : monthAnchor,
            todayDate: Self.todayDate,
            dateIndex: monthDateIndex,
            blocks: { day, week in blocks(for: day, week: week, result: result) },
            adjustments: Dictionary((store.calendar?.adjustments ?? []).map { ($0.date, $0) }, uniquingKeysWith: { _, latest in latest }),
            palette: preferences.palette,
            partnerCourses: { date in
                guard let layer = coupleLayer else { return 0 }
                return NativeScheduleMonthView.courseNames(Self.partnerBlocks(on: date, layer: layer) ?? []).count
            },
            // A tap shows the day below; 日视图 there opens it.
            canOpenDay: { _ in true },
            onOpenDay: { date in
                withAnimation(reduceMotion ? nil : .snappy(duration: 0.22)) {
                    pendingMonthReturnDate = nil
                    selectedMonthDate = date
                }
            },
            onMoveMonth: { moveMonth($0) },
            onOpenDetails: { openMonthDayDetails($0) },
            selectedDate: selectedMonthDate.nilIfEmpty,
            returnDate: pendingMonthReturnDate,
            turn: monthTurn,
            onVisibleMonth: { monthTitleState.month = $0 },
            onSettle: { settleMonth($0) },
            sharesPanel: sharesPanel,
            // On a phone a page slides out over the page margin; beside
            // 当天安排 it stays inside its own column.
            pageOutset: beside ? 0 : Self.contentInset,
            // The user's own 日程 are not marked on somebody else's timetable,
            // where 当天安排 does not list them either.
            agendaCount: { date in isReadOnly ? 0 : agendaService.on(date).filter { !$0.done }.count }
        )
    }

    /// The day the month marks and 当天安排 shows: the one picked, when it is in
    /// the month on screen, else today when that is, else the month's first day.
    private var monthPanelDate: String? {
        let anchor = monthAnchor.isEmpty ? (Self.todayDate ?? "") : monthAnchor
        return ScheduleMonthLayout.selection(in: anchor, selected: selectedMonthDate.nilIfEmpty,
                                             returning: pendingMonthReturnDate, today: Self.todayDate)
    }

    /// 当天安排: the chosen day's classes and 日程 under the month, each class
    /// with the same tap and long press as on the grid.
    /// `beside` is the wide layout: the panel stands next to what it describes
    /// instead of under it. `forDayView` is the panel beside the day view, where
    /// the classes are already on screen and only their summary is repeated.
    /// `sharesPanel` is 简约 on a phone: the calendar above draws the surface.
    ///
    /// Under the calendar the list is a preview, as in NapTable: the first
    /// lines of the day in a height that is kept whatever the day holds, and
    /// the count in the heading opens the whole day in a sheet. Beside the
    /// calendar the panel has the window's height to itself and lists it all.
    @ViewBuilder
    private func monthDayPanel(_ result: NativeScheduleResult, date chosen: String? = nil,
                               beside: Bool = false, forDayView: Bool = false,
                               sharesPanel: Bool = false) -> some View {
        if let date = chosen ?? monthPanelDate {
            let slot = monthDateIndex[date]
            let courses = monthDayCourses(date, result: result)
            let showsAgenda = agendaService.available && !isReadOnly
            let entries = showsAgenda ? agendaService.on(date) : []
            let adjustment = store.calendar?.adjustments.first { $0.date == date }
            VStack(alignment: .leading, spacing: 12) {
                if forDayView {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(occurrenceDateText(date))
                            .font(.headline)
                        if let slot { Text("第 \(slot.week) 周").font(.subheadline).foregroundStyle(.secondary) }
                        if let adjustment {
                            Text(adjustment.kind == "off" ? "休" : "班")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 5)
                                .background(adjustment.kind == "off" ? Color.pink : Color.orange, in: RoundedRectangle(cornerRadius: 4))
                        }
                        Spacer()
                    }
                    if !courses.isEmpty {
                        Label(daySummary(courses), systemImage: "book.closed")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    if courses.isEmpty && entries.isEmpty {
                        // The day beside this panel already shows its rest card.
                        HStack(spacing: 10) {
                            Image(systemName: adjustment?.kind == "off" ? "sun.max" : "cup.and.saucer")
                                .font(.title3)
                                .foregroundStyle(.secondary)
                            Text(adjustment?.kind == "off" ? "放假，没有课" : slot == nil ? "不在本学期内" : "这天没有课")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 4)
                    }
                    if !entries.isEmpty {
                        if !courses.isEmpty { Divider() }
                        ForEach(entries) { entry in monthPanelAgenda(entry) }
                    }
                } else {
                    let limit = beside ? nil : ScheduleMonthLayout.previewRows
                    monthPanelHeader(date: date, slot: slot, adjustment: adjustment,
                                     count: monthPanelCount(courses: courses, entries: entries),
                                     opensDetails: !beside)
                    Group {
                        // Today lists what is still to come, so it follows the clock.
                        if date == Self.todayDate, !courses.isEmpty {
                            ScheduleMinuteTimeline { context in
                                monthPanelLines(courses, now: ScheduleStyleTime.minutes(context.date), date: date,
                                                slot: slot, entries: entries, adjustment: adjustment,
                                                limit: limit, result: result)
                            }
                        } else {
                            monthPanelLines(courses, now: nil, date: date, slot: slot, entries: entries,
                                            adjustment: adjustment, limit: limit, result: result)
                        }
                    }
                    .frame(height: limit.map { ScheduleMonthLayout.previewHeight(rowHeight: monthPanelRowHeight, rows: $0) },
                           alignment: .top)
                }
                if showsAgenda {
                    Button {
                        agendaService.openNew(date: date)
                    } label: {
                        Label("添加日程", systemImage: "plus.circle.fill")
                            .font(.subheadline.weight(.semibold))
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(Color.cpuBrand)
                    .padding(.top, 2)
                }
            }
            .padding(16)
            .modifier(ScheduleMonthDayPanelSurface(standalone: !sharesPanel))
            .padding(.top, beside || sharesPanel ? 0 : 12)
            .animation(reduceMotion ? nil : .snappy(duration: 0.22), value: date)
        }
    }

    /// The classes of `date` in the order they are held; none outside the term.
    private func monthDayCourses(_ date: String, result: NativeScheduleResult) -> [NativeScheduleCourseBlock] {
        (monthDateIndex[date].map { blocks(for: $0.day, week: $0.week, result: result) } ?? [])
            .sorted { ($0.courseStartSlot, $0.lane) < ($1.courseStartSlot, $1.lane) }
    }

    /// The colour of the panel's own marks: 今天, and the way into the day view.
    private var monthPanelAccent: Color {
        guard style != .classic else { return .cpuBrand }
        let dark = colorScheme == .dark
        return style.styleAccent(
            dark: dark, fallback: ThemePalette.of(ScheduleStyle.themeBrand(palette: preferences.palette)).text(dark: dark))
    }

    /// 「共 3 门」, or 「共 5 项」 when the day has 日程 as well; nil for an empty day.
    /// A cancelled meeting and the partner's classes are not counted.
    private func monthPanelCount(courses: [NativeScheduleCourseBlock], entries: [NativeAgendaOccurrence]) -> String? {
        let held = courses.filter { $0.cancelledOccurrence == nil && $0.owner != .partner }.count
        if held + entries.count == 0 { return nil }
        return entries.isEmpty ? "共 \(held) 门" : "共 \(held + entries.count) 项"
    }

    /// The panel's heading, as in NapTable: 「12月7日 · 周一」 with 今天 beside it
    /// on today, under it the teaching week, the lunar date and what the day
    /// is, and at the trailing edge the count that opens the day view.
    /// `opensDetails` is the panel under the calendar: its count opens the
    /// whole day in a sheet, which has 日视图 in it. Beside the calendar the
    /// panel lists the whole day itself and the button goes to the day view.
    private func monthPanelHeader(date: String, slot: NativeScheduleMonthView.DaySlot?,
                                  adjustment: NativeScheduleAdjustment?, count: String?,
                                  opensDetails: Bool) -> some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(monthPanelTitle(date))
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    if date == Self.todayDate {
                        Text("今天")
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundStyle(monthPanelAccent)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 3)
                            .background(monthPanelAccent.opacity(0.10), in: Capsule())
                    }
                }
                Text(monthPanelSubtitle(date, slot: slot, adjustment: adjustment))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            // A day with something on it and the list cut short: the count
            // opens all of it. Otherwise the button is the way into the day view.
            let details = opensDetails ? count : nil
            if details != nil || slot != nil {
                Button {
                    if details != nil { monthDayDetails = ScheduleMonthDaySelection(date: date) } else { openDayView(date) }
                } label: {
                    HStack(spacing: 4) {
                        Text(details ?? [count, "日视图"].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption.weight(.medium))
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 9, weight: .semibold))
                    }
                    .foregroundStyle(monthPanelAccent)
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("查看当天安排")
                .accessibilityValue(count ?? "")
                .accessibilityHint(details != nil ? "打开这一天的全部安排" : "打开这一天的日视图")
            }
        }
        .frame(minHeight: monthPanelHeaderHeight)
    }

    /// 「12月7日 · 周一」; the sheet of the whole day writes 「12月7日 周一」.
    private func monthPanelTitle(_ date: String, separator: String = " · ") -> String {
        let parts = date.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, let day = ChineseCalendarInfo.date(fromDate: date) else { return date }
        let labels = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
        let weekday = labels[(ChineseCalendarInfo.gregorian.component(.weekday, from: day) + 6) % 7]
        return "\(parts[1])月\(parts[2])日\(separator)\(weekday)"
    }

    /// 「第 14 周 · 十月廿九 · 大雪」: the teaching week, the lunar date, then the
    /// holiday or solar term, or on a make-up day whose classes are held.
    private func monthPanelSubtitle(_ date: String, slot: NativeScheduleMonthView.DaySlot?,
                                    adjustment: NativeScheduleAdjustment?) -> String {
        var parts: [String] = []
        if let slot { parts.append("第 \(slot.week) 周") }
        let info = ChineseCalendarInfo.info(forDate: date)
        if let info { parts.append(info.lunar.fullLabel) }
        if let adjustment, adjustment.kind != "off" {
            parts.append(adjustmentDetail(adjustment))
        } else if let badge = info?.badge {
            parts.append(badge)
        } else if adjustment != nil {
            parts.append("放假")
        }
        return parts.joined(separator: " · ")
    }

    /// The day's lines in the panel: its classes and 日程 in the order the
    /// day runs, the 日程 without a time last, and no more than `limit` of
    /// them. With `now` (today) only the classes not yet over are listed;
    /// once all are over, and there is no 日程 either, a closing word takes
    /// their place. The whole day stays one tap away, behind the count.
    @ViewBuilder
    private func monthPanelLines(_ all: [NativeScheduleCourseBlock], now: Int?, date: String,
                                 slot: NativeScheduleMonthView.DaySlot?, entries: [NativeAgendaOccurrence],
                                 adjustment: NativeScheduleAdjustment?, limit: Int?,
                                 result: NativeScheduleResult) -> some View {
        let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        let courses = now.map { now in
            all.filter { block in scheduleClockMinutes(status.end(block)).map { $0 > now } ?? true }
        } ?? all
        if courses.isEmpty && entries.isEmpty {
            ScheduleEmptyDayView(
                note: adjustment.map(adjustmentDetail),
                holidayGreeting: debugHolidayGreeting ?? ChineseCalendarInfo.restGreeting(forDate: date),
                outsideTerm: slot == nil,
                finished: !all.isEmpty,
                compact: true
            )
            // In the middle of the room the list would have had.
            .frame(maxHeight: limit == nil ? nil : .infinity)
        } else {
            let lines = ScheduleMonthDayEntry.entries(courses: courses, agenda: entries, start: status.start)
            VStack(spacing: ScheduleMonthLayout.previewSpacing) {
                ForEach(limit.map { Array(lines.prefix($0)) } ?? lines) { line in
                    switch line.content {
                    case .course(let block):
                        monthPanelCourse(block)
                            .frame(height: monthPanelRowHeight)
                            .scheduleCourseInteractions(block)
                            .onTapGesture {
                                guard let slot else { return }
                                // As when the month view is left: the day whose class
                                // is opened is the one browsed from here on.
                                selectMonthDate(date, result: result)
                                selectCourse(block, day: slot.day, week: slot.week, result: result)
                            }
                    case .agenda(let entry):
                        ScheduleMonthDayAgendaRow(entry: entry, accent: monthPanelAccent,
                                                  onOpen: { agendaService.open(entry) },
                                                  onToggle: { agendaService.toggle(entry) })
                            .frame(height: monthPanelRowHeight)
                    }
                }
            }
            .environment(\.scheduleCourseMenu, monthPanelMenu(date: date, result: result))
        }
    }

    /// The long-press menu of a class listed in 当天安排. What is chosen from
    /// it acts on the day the class is listed under, so that day becomes the
    /// one browsed first, as when the class is tapped. In the sheet of the
    /// whole day (`deferred`) the sheet closes before the command runs, since
    /// what the command opens is a sheet of this page as well.
    private func monthPanelMenu(date: String, result: NativeScheduleResult,
                                deferred: Bool = false) -> ScheduleCourseMenuProvider? {
        guard let base = courseMenuProvider else { return nil }
        let inTerm = monthDateIndex[date] != nil
        return ScheduleCourseMenuProvider(
            sections: { block in
                base.sections(block).map { section in
                    section.map { action in
                        ScheduleCourseMenuAction(action.title, systemImage: action.systemImage, role: action.role, tint: action.tint) {
                            let run = {
                                if inTerm { selectMonthDate(date, result: result) }
                                action.perform()
                            }
                            if deferred { afterMonthDayDetails(run) } else { run() }
                        }
                    }
                }
            },
            preview: base.preview,
            editsCourses: base.editsCourses
        )
    }

    /// The whole day of `date`, opened from the count in 当天安排: every class,
    /// those already over included, and every 日程.
    @ViewBuilder
    private func monthDayDetailsSheet(_ date: String) -> some View {
        if let result = store.result {
            let slot = monthDateIndex[date]
            let showsAgenda = agendaService.available && !isReadOnly
            let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
            ScheduleMonthDayDetails(
                title: monthPanelTitle(date, separator: " "),
                subtitle: monthPanelSubtitle(date, slot: slot,
                                             adjustment: store.calendar?.adjustments.first { $0.date == date }),
                entries: ScheduleMonthDayEntry.entries(courses: monthDayCourses(date, result: result),
                                                       agenda: showsAgenda ? agendaService.on(date) : [],
                                                       start: status.start),
                accent: monthPanelAccent,
                partnerName: coupleLayer.map { $0.partnerName.isEmpty ? "TA" : $0.partnerName },
                onOpenDay: slot == nil ? nil : { afterMonthDayDetails { openDayView(date) } },
                onCourse: { block in
                    guard let slot else { return }
                    afterMonthDayDetails {
                        selectMonthDate(date, result: result)
                        selectCourse(block, day: slot.day, week: slot.week, result: result)
                    }
                },
                onAgenda: { entry in afterMonthDayDetails { agendaService.open(entry) } },
                onToggleAgenda: { agendaService.toggle($0) },
                onAddAgenda: showsAgenda ? { afterMonthDayDetails { agendaService.openNew(date: date) } } : nil
            )
            // A sheet does not inherit what the page sets for its own content.
            .environment(\.scheduleStyle, style)
            .environment(\.schedulePalette, preferences.palette)
            .environment(\.scheduleThemeBrand, ScheduleStyle.themeBrand(palette: preferences.palette))
            .environment(\.scheduleCourseMenu, monthPanelMenu(date: date, result: result, deferred: true))
        }
    }

    /// Closes the sheet of the whole day, then runs `action`.
    private func afterMonthDayDetails(_ action: @escaping () -> Void) {
        pendingMonthDayAction = action
        monthDayDetails = nil
    }

    /// VoiceOver's 查看当天安排 on a day of the month: the day is picked and
    /// its whole day opens. Beside the calendar, where the panel already lists
    /// the whole day, that is the day view.
    private func openMonthDayDetails(_ date: String) {
        pendingMonthReturnDate = nil
        selectedMonthDate = date
        if monthSideColumnWidth != nil {
            openDayView(date)
        } else {
            monthDayDetails = ScheduleMonthDaySelection(date: date)
        }
    }

    /// 「3 门课 · 08:00–20:10」 for the panel beside the day view.
    private func daySummary(_ courses: [NativeScheduleCourseBlock]) -> String {
        let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        let held = courses.filter { $0.cancelledOccurrence == nil }
        let count = NativeScheduleMonthView.courseNames(held).count
        guard let first = held.first, let last = held.max(by: { $0.courseEndSlot < $1.courseEndSlot }) else {
            return "这天的课都停了"
        }
        return "\(count) 门课 · \(status.start(first))–\(status.end(last))"
    }

    // MARK: Side column (iPad)

    /// Beside the day view in a wide window: a small month that opens any day
    /// of the term, and under it the selected day's summary and 日程.
    @ViewBuilder
    private func daySideColumn(_ result: NativeScheduleResult) -> some View {
        let selected = rawDayDate(selectedDay, week: weekNumber(store.selectedWeek), result: result)
        let index = monthDateIndex
        let month = sideMonthAnchor ?? selected.map { String($0.prefix(7)) } ?? Self.todayDate.map { String($0.prefix(7)) } ?? ""
        let adjustments = Dictionary((store.calendar?.adjustments ?? []).map { ($0.date, $0.kind) },
                                     uniquingKeysWith: { _, latest in latest })
        VStack(spacing: 12) {
            ScheduleMiniMonth(
                month: month,
                selectedDate: selected,
                todayDate: Self.todayDate,
                mark: { date in
                    guard let slot = index[date] else { return .init(adjustmentKind: adjustments[date]) }
                    return .init(
                        week: slot.week,
                        hasCourses: blocks(for: slot.day, week: slot.week, result: result)
                            .contains { $0.cancelledOccurrence == nil },
                        hasAgenda: !isReadOnly && agendaService.on(date).contains { !$0.done },
                        adjustmentKind: adjustments[date]
                    )
                },
                onSelect: { date in
                    sideMonthAnchor = nil
                    selectMonthDate(date, result: result)
                },
                onMove: { offset in
                    sideMonthAnchor = ScheduleMiniMonthGrid.month(month, offset: offset)
                }
            )
            monthDayPanel(result, date: selected, beside: true, forDayView: true)
        }
        // Paging the day or the week brings the calendar back to that day's month.
        .onChange(of: selected) { _, _ in sideMonthAnchor = nil }
    }

    /// A class in 当天安排, laid out as in NapTable: the times in a column of
    /// their own, then a card with the course colour as a short bar, the name,
    /// and under it the room, the teacher and the periods.
    private func monthPanelCourse(_ block: NativeScheduleCourseBlock) -> some View {
        let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        let dark = colorScheme == .dark
        // Classic keeps the Web palette; the other styles use their own course colours.
        let styled = ScheduleStyleCourseColor(name: block.course.name, palette: preferences.palette)
        let classic = NativeScheduleThemeColor.accent(for: block.course.name, palette: preferences.palette, scheme: colorScheme)
        let accent = style == .classic ? classic : styled.accent(dark: dark)
        let fill = style == .classic
            ? classic.opacity(dark ? 0.14 : 0.07)
            : styled.fill(dark: dark, hasBackground: preferences.backgroundImage(dark: dark) != nil)
        let partner = block.owner == .partner
        let slots = block.courseStartSlot == block.courseEndSlot
            ? "第 \(block.courseStartSlot) 节" : "第 \(block.courseStartSlot)–\(block.courseEndSlot) 节"
        let details = [preferences.showLocation ? ScheduleStyleTime.location(block.course.location) : nil,
                       preferences.showTeacher ? block.course.teacher?.trimmedNonEmpty : nil,
                       slots].compactMap { $0 }.joined(separator: " · ")
        // The ruled styles draw the course colour on the row's edge instead of a capsule beside the name.
        let ruled = style.isRuled
        let radius = style.rowCornerRadius(14)
        return HStack(spacing: 10) {
            VStack(alignment: .trailing, spacing: 3) {
                Text(status.start(block))
                    .font(.system(size: 14, weight: .semibold, design: style.timeDesign))
                Text(status.end(block))
                    .font(.system(size: 11, weight: .medium, design: style.timeDesign))
                    .foregroundStyle(.secondary)
            }
            .monospacedDigit()
            .lineLimit(1)
            .frame(width: 46, alignment: .trailing)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(status.start(block)) 至 \(status.end(block))")

            HStack(spacing: 10) {
                if !ruled {
                    Capsule()
                        .fill(accent.opacity(0.55))
                        .frame(width: 3, height: 24)
                }
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 6) {
                        Text(block.course.name)
                            .font(.system(.subheadline, design: style.rowTextDesign).weight(.semibold))
                            .strikethrough(block.cancelledOccurrence != nil)
                            .lineLimit(1)
                        if partner, let layer = coupleLayer {
                            Text(layer.partnerName.isEmpty ? "TA" : layer.partnerName)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(.teal)
                        }
                    }
                    Text(details)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 12)
            .padding(.leading, ruled ? 4 : 0)
            .frame(maxHeight: .infinity)
            .background { ScheduleStyledRowBackground(fill: fill, accent: accent, cornerRadius: 14) }
        }
        .contentShape(Rectangle())
        // The long press lifts the row with the card's corners.
        .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: radius, style: .continuous))
    }

    /// A 日程 in the panel beside the day view, which lists no classes to set it among.
    private func monthPanelAgenda(_ entry: NativeAgendaOccurrence) -> some View {
        HStack(spacing: 10) {
            Button { agendaService.toggle(entry) } label: {
                Image(systemName: entry.done ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 19))
                    .foregroundStyle(entry.done ? Color.cpuBrand : Color.secondary)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(entry.done ? "\(entry.item.title)，已完成" : "完成\(entry.item.title)")
            Button { agendaService.open(entry) } label: {
                HStack {
                    Text(entry.item.title)
                        .font(.subheadline.weight(.medium))
                        .strikethrough(entry.done)
                        .foregroundStyle(entry.done ? Color.secondary : Color.primary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    Text(entry.timeText).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .modifier(ScheduleAgendaMenu(entry: entry, open: { agendaService.open(entry) }, toggle: { agendaService.toggle(entry) }))
    }

    private var monthDateIndex: [String: NativeScheduleMonthView.DaySlot] {
        guard let calendar = store.calendar else { return [:] }
        var index: [String: NativeScheduleMonthView.DaySlot] = [:]
        for week in calendar.weeks {
            for (offset, date) in week.days.enumerated() where !date.isEmpty {
                index[date] = .init(week: week.week, day: offset + 1)
            }
        }
        return index
    }

    /// An arrow: the next or the previous month slides in. Counted from the
    /// month the title names, so a second tap while a page is still on its
    /// way goes one month further.
    private func moveMonth(_ offset: Int) {
        let anchor = monthAnchor.isEmpty ? (Self.todayDate ?? "") : monthAnchor
        let shown = monthTitleState.month ?? String(anchor.prefix(7))
        guard let target = ScheduleMiniMonthGrid.month(shown, offset: offset) else { return }
        turnMonth(to: target, direction: offset < 0 ? -1 : 1)
    }

    /// Asks the pager to slide to `month` (`yyyy-MM`); the title names it at
    /// once and `monthAnchor` follows when the page has landed. With Reduce
    /// Motion the month is simply changed.
    private func turnMonth(to month: String, direction: Int) {
        guard viewMode == .month, !reduceMotion else {
            settleMonth(month)
            return
        }
        monthTitleState.month = month
        monthTurnID &+= 1
        monthTurn = ScheduleMonthTurn(id: monthTurnID, month: month, direction: direction)
    }

    /// The pager has landed on `month` (`yyyy-MM`), by a swipe or a turn.
    private func settleMonth(_ month: String) {
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            monthAnchor = month + "-01"
            // A turn asked for while this page was still on its way stays for the pager.
            if monthTurn?.month == month { monthTurn = nil }
            monthTitleState.month = monthTurn?.month
            if let returning = pendingMonthReturnDate, monthTurn == nil {
                if returning.hasPrefix(month) { selectedMonthDate = returning }
                pendingMonthReturnDate = nil
            }
        }
    }

    private func openDayView(_ date: String) {
        guard let result = store.result, monthDateIndex[date] != nil else { return }
        selectMonthDate(date, result: result)
        viewMode = .day
    }

    /// Leaving the month view by the switch: the day picked there becomes the
    /// one the day and week views browse, when it is a day of the term.
    private func commitMonthSelection() {
        guard let result = store.result, let date = monthPanelDate, monthDateIndex[date] != nil else { return }
        selectMonthDate(date, result: result)
    }

    private func selectMonthDate(_ date: String, result: NativeScheduleResult) {
        pendingMonthReturnDate = nil
        selectedMonthDate = date
        browseMonthDate(date, result: result)
    }

    /// Moves the week and day the other views browse to `date`.
    private func browseMonthDate(_ date: String, result: NativeScheduleResult) {
        pendingMonthDay = nil
        guard let slot = monthDateIndex[date],
              visibleDays(week: slot.week, result: result).contains(slot.day) else { return }
        didInitializeDay = true
        if store.selectedWeek == String(slot.week) {
            selectedDay = slot.day
            resetPagerSelections()
        } else {
            pendingMonthDay = date
            selectedDay = slot.day
            store.commitWeekSelection(String(slot.week))
        }
    }

    private func finishMonthDaySelectionIfReady() {
        guard let date = pendingMonthDay,
              let slot = monthDateIndex[date], String(slot.week) == store.selectedWeek,
              let week = store.calendar?.weeks.first(where: { $0.week == slot.week }),
              week.days.indices.contains(slot.day - 1), week.days[slot.day - 1] == date else { return }
        selectedDay = slot.day
        pendingMonthDay = nil
    }

    /// 今 in the month view. In today's month today is picked, whatever day
    /// was; from another month the page slides back, the month left keeps its
    /// own day, and today's month has today picked before it comes in.
    private func jumpToCurrentMonth() {
        guard let today = Self.todayDate else { return }
        let anchor = monthAnchor.isEmpty ? today : monthAnchor
        let shown = monthTitleState.month ?? String(anchor.prefix(7))
        let month = String(today.prefix(7))
        if shown == month {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.22)) {
                pendingMonthReturnDate = nil
                selectedMonthDate = today
            }
        } else {
            pendingMonthReturnDate = today
            turnMonth(to: month, direction: month > shown ? 1 : -1)
        }
        if let result = store.result { browseMonthDate(today, result: result) }
    }

    /// Entering the month view: it opens on the day the day or week view was
    /// browsing, and that day is the one selected.
    private func seedMonthSelection(_ result: NativeScheduleResult?, reset: Bool = false) {
        let browsing = result.flatMap { rawDayDate(selectedDay, week: weekNumber(store.selectedWeek), result: $0) }
        let fallback = browsing ?? Self.todayDate ?? ChineseCalendarInfo.dateString(.now)
        if reset || selectedMonthDate.isEmpty { selectedMonthDate = fallback }
        if reset || monthAnchor.isEmpty { monthAnchor = selectedMonthDate }
        if reset {
            // Nothing of the last visit is still on its way.
            pendingMonthReturnDate = nil
            monthTurn = nil
            monthTitleState.month = nil
        }
    }

    private func isViewingCurrentPosition(_ result: NativeScheduleResult) -> Bool {
        switch viewMode {
        case .day: return isViewingCurrentDay(result)
        case .week: return isViewingCurrentWeek(result) && isSelectionToday
        case .month:
            guard let today = Self.todayDate else { return true }
            // The day marked in the calendar: with another day of this month
            // picked there is still a way back to today.
            return monthPanelDate == today
        }
    }

    private var isSelectionToday: Bool {
        guard let today = Self.todayDate else { return true }
        return selectedMonthDate == today && monthAnchor.prefix(7) == today.prefix(7)
            && selectedDay == Self.chinaWeekday
    }

    @ViewBuilder
    private func semesterMenu(_ result: NativeScheduleResult) -> some View {
        if isReadOnly {
            // One timetable, nothing to switch to.
            semesterHeading(result, symbol: "person.2.fill", disclosure: false)
                .accessibilityElement(children: .combine)
                .accessibilityLabel("共享课表：\(semesterTitle(result))")
                .accessibilityAddTraits(.isHeader)
        } else {
            ownSemesterMenu(result)
        }
    }

    /// The term as the page's heading: title-sized, with no pill of its own.
    /// The small chevron in a tinted circle says it opens the list of terms.
    private func semesterHeading(_ result: NativeScheduleResult, symbol: String? = nil, disclosure: Bool) -> some View {
        HStack(spacing: 6) {
            if let symbol {
                Image(systemName: symbol)
                    .font(.subheadline)
                    .foregroundStyle(navigatorAccent)
            }
            Text(semesterHeadingTitle(result))
                .font(.title3.weight(.bold))
                .fontDesign(navigatorHeadingDesign)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .truncationMode(.tail)
            if disclosure {
                Image(systemName: "chevron.down")
                    .font(.system(size: 9, weight: .heavy))
                    .foregroundStyle(navigatorAccent)
                    .frame(width: 18, height: 18)
                    .background(navigatorAccent.opacity(0.12), in: Circle())
            }
        }
        .foregroundStyle(style.inkColor(dark: colorScheme == .dark))
        .padding(.leading, Self.navigatorTitleInset)
        .frame(minHeight: Self.navigatorHeight, alignment: .leading)
        .contentShape(Rectangle())
    }

    /// Covers the old page with a snapshot; false with Reduce Motion or no
    /// snapshot, and the switch is then immediate.
    private func beginSourceTransition() -> Bool {
        guard !reduceMotion, !isBackgroundPreview else { return false }
        return crossfade.cover()
    }

    /// The new content is in place under the snapshot: give the main queue
    /// one turn, then fade the old page out over 0.25s.
    private func finishSourceTransition(_ covered: Bool) async {
        guard covered else { return }
        await Task.yield()
        crossfade.reveal()
    }

    private func ownSemesterMenu(_ result: NativeScheduleResult) -> some View {
        Menu {
            ForEach(result.semesters, id: \.value) { semester in
                Button {
                    Task {
                        let covered = semester.value != store.selectedSemester && beginSourceTransition()
                        guard covered else {
                            await store.selectSemester(semester.value)
                            return
                        }
                        // A term saved on the phone is in place almost at once;
                        // one still coming from 教务 must not hold the old
                        // picture up, so the fade starts within 0.3s either way.
                        Task {
                            try? await Task.sleep(for: .milliseconds(300))
                            await finishSourceTransition(covered)
                        }
                        await store.selectSemester(semester.value)
                        await finishSourceTransition(covered)
                    }
                } label: {
                    if semester.value == store.selectedSemester {
                        Label(semester.label, systemImage: "checkmark")
                    } else {
                        Text(semester.label)
                    }
                }
            }
        } label: {
            semesterHeading(result, disclosure: true)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("选择学期")
        .accessibilityValue(semesterTitle(result))
    }

    /// Keep this as a single icon in the header, but present the actions in a
    /// bottom sheet. SwiftUI's `Menu` is allowed to flip to a left popover near
    /// the trailing edge, which made the same control appear in two places.
    private func scheduleToolsMenu() -> some View {
        Button {
            scheduleToolsPresented = true
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 16, weight: .medium))
                .frame(width: 36, height: 36)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(.primary)
        .accessibilityLabel("更多课表操作")
    }

    private func scheduleToolsSheet(_ result: NativeScheduleResult) -> some View {
        NavigationStack {
            // A scroll view keeps every row reachable on a small screen or at a
            // large text size, and lays the content out below the title bar.
            ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 10) {
                    scheduleToolTile("刷新", systemImage: "arrow.clockwise", tint: .cpuBrand, disabled: isLoading) {
                        scheduleToolsPresented = false
                        refresh()
                    }
                    if result.source != .graduate, !isReadOnly {
                        scheduleToolTile("添加课程", systemImage: "plus", tint: .blue) {
                            scheduleToolsPresented = false
                            presentAddCourse(day: selectedDay, week: Int(store.selectedWeek), startSlot: 1)
                        }
                    }
                    if !isReadOnly {
                        scheduleToolTile("添加日程", systemImage: "calendar.badge.plus", tint: .orange) {
                            scheduleToolsPresented = false
                            let date = viewMode == .day
                                ? rawDayDate(selectedDay, week: weekNumber(store.selectedWeek), result: result) : nil
                            presentAgendaAfterTools { agendaService.openNew(date: date ?? NativeAgendaRules.today()) }
                        }
                    }
                    // NapTable's symbols for these entries: a picture for the image, the
                    // share arrow for the code, two people for the overlay and common free time.
                    scheduleToolTile("分享图片", systemImage: "photo", tint: .indigo) {
                        scheduleToolsPresented = false
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { shareChoicePresented = true }
                    }
                }

                scheduleToolsSection("日历与日程") {
                    scheduleToolRow(
                        "同步到 Apple 日历", detail: "整学期写进系统日历，也能导出文件",
                        systemImage: "calendar", tint: .red
                    ) {
                        scheduleToolsPresented = false
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { calendarPresented = true }
                    }
                    // 教务里没排具体星期和节次的课（实践课、网课）：进不了格子，有才显示这一行。
                    if !result.unscheduled.isEmpty {
                        scheduleToolDivider
                        scheduleToolRow("自由时间课程", detail: "\(result.unscheduled.count) 门没有固定上课时间的课",
                                        systemImage: "clock.badge.questionmark", tint: .teal) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { unscheduledPresented = true }
                        }
                    }
                    // 停课、调课过的那几次课：有才显示这一行。
                    if !isReadOnly, let changes = store.occurrenceChanges, !changes.isEmpty {
                        scheduleToolDivider
                        scheduleToolRow("临时安排", detail: "停课、调课的记录，可以逐条恢复",
                                        systemImage: "calendar.badge.clock", tint: .orange) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { occurrenceHistoryPresented = true }
                        }
                    }
                    // Academic courses deleted in the editor: the timetable no longer shows them anywhere else.
                    if !isReadOnly, result.source != .graduate {
                        scheduleToolDivider
                        scheduleToolRow("已删除的课程", detail: "删除过的教务课程，可以逐门恢复",
                                        systemImage: "arrow.uturn.backward.circle.fill", tint: .gray) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { deletedCoursesPresented = true }
                        }
                    }
                    if !isReadOnly {
                        scheduleToolDivider
                        scheduleToolRow("日程与待办", detail: "作业、考试和自己的安排", systemImage: "checklist", tint: .orange) {
                            scheduleToolsPresented = false
                            presentAgendaAfterTools { agendaService.openList() }
                        }
                        if examService.supported {
                            scheduleToolDivider
                            scheduleToolRow("考试安排", detail: examToolDetail, systemImage: "pencil.and.list.clipboard", tint: .red) {
                                scheduleToolsPresented = false
                                presentAgendaAfterTools { agendaService.presentation = .exams }
                            }
                        }
                    }
                }

                if !isReadOnly {
                    scheduleToolsSection("一起看") {
                        scheduleToolRow("共享课表", detail: "发分享码，或关心同学的课表", systemImage: "square.and.arrow.up.fill", tint: .blue) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { sharingPresented = true }
                        }
                        scheduleToolDivider
                        scheduleToolRow(
                            "叠加到我的课表",
                            detail: overlayShared.map { "正在叠加 \($0.name)" } ?? "把同学的课并排放进你的课表",
                            systemImage: "person.2.fill", tint: .teal
                        ) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { overlayPickerPresented = true }
                        }
                        scheduleToolDivider
                        scheduleToolRow("找共同空闲", detail: "和同学、TA 比一比哪天都有空", systemImage: "person.2.badge.gearshape.fill", tint: .indigo) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { commonFreePresented = true }
                        }
                        scheduleToolDivider
                        scheduleToolRow("情侣课表", detail: "绑定后两人的课并排显示", systemImage: "heart.fill", tint: .pink) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { couplePresented = true }
                        }
                        scheduleToolDivider
                        scheduleToolRow("宿舍课表", detail: dormToolDetail, systemImage: "bed.double.fill", tint: .cyan) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { dormService.open() }
                        }
                    }
                }

                scheduleToolsSection("外观与设置") {
                    // The style in use, as NapTable's entry row names it.
                    scheduleToolRow("课表风格", detail: style.title, systemImage: "paintpalette.fill", tint: .purple) {
                        scheduleToolsPresented = false
                        DispatchQueue.main.async { stylePickerPresented = true }
                    }
                    if !isReadOnly {
                        scheduleToolDivider
                        scheduleToolRow("背景", systemImage: "photo.fill", tint: .mint) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.async { backgroundEditorPresented = true }
                        }
                        scheduleToolDivider
                        scheduleToolRow("课表、设备与小组件", systemImage: "gearshape.fill", tint: .gray) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.async { onDeviceSettings() }
                        }
                        scheduleToolDivider
                        scheduleToolRow("使用指引", detail: "课表怎么用", systemImage: "questionmark.circle.fill", tint: .indigo) {
                            scheduleToolsPresented = false
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { guidePresented = true }
                        }
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 18)
            .frame(maxWidth: .infinity, alignment: .topLeading)
            }
            .scrollBounceBehavior(.basedOnSize)
            .navigationTitle("更多")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭", systemImage: "xmark") { scheduleToolsPresented = false }
                        .scheduleDismissButtonStyle()
                }
            }
        }
        .tint(.cpuBrand)
    }

    private func scheduleToolsSection<Content: View>(
        _ title: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(title)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.secondary)
                .padding(.leading, 6)
            VStack(spacing: 0, content: content)
                .background(Color(uiColor: .secondarySystemGroupedBackground).opacity(0.92),
                            in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
    }

    private var scheduleToolDivider: some View {
        Divider().padding(.leading, 58)
    }

    /// One of the quick actions across the top of 更多.
    private func scheduleToolTile(
        _ title: String,
        systemImage: String,
        tint: Color,
        disabled: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(spacing: 8) {
                Image(systemName: systemImage)
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundStyle(disabled ? Color(uiColor: .tertiaryLabel) : tint)
                    .frame(width: 46, height: 46)
                    .background((disabled ? Color.gray : tint).opacity(0.14), in: Circle())
                Text(title)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(disabled ? Color(uiColor: .tertiaryLabel) : Color.primary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .background(Color(uiColor: .secondarySystemGroupedBackground).opacity(0.92),
                        in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(NativeScheduleToolPressStyle())
        .disabled(disabled)
        .accessibilityLabel(title)
    }

    private func scheduleToolRow(
        _ title: String,
        detail: String? = nil,
        systemImage: String,
        tint: Color,
        disabled: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                Image(systemName: systemImage)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 30, height: 30)
                    .background((disabled ? Color.gray : tint).gradient,
                                in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.body.weight(.medium))
                        .foregroundStyle(disabled ? Color(uiColor: .tertiaryLabel) : Color.primary)
                    if let detail {
                        Text(detail)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.right")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.tertiary)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: detail == nil ? 50 : 60)
            .contentShape(Rectangle())
        }
        .buttonStyle(NativeScheduleToolPressStyle(highlight: true))
        .disabled(disabled)
    }

    private func weekStepButton(
        systemName: String,
        label: String,
        enabled: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 15, weight: .semibold))
                .frame(width: 40, height: Self.navigatorHeight)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(enabled ? AnyShapeStyle(style.inkColor(dark: colorScheme == .dark)) : AnyShapeStyle(.tertiary))
        .disabled(!enabled)
        .hoverEffect(.highlight)
        // With a keyboard attached (an iPad's): ⌘← and ⌘→ turn the week or month.
        .keyboardShortcut(systemName == "chevron.right" ? .rightArrow : .leftArrow, modifiers: .command)
        .accessibilityLabel(label)
    }

    /// The week and month titles follow the style's typeface: minimal sets
    /// their digits in its rounded face, like its date header (Chinese has
    /// no rounded face and stays as it is). Classic stays on the system face.
    private var navigatorTitleDesign: Font.Design? {
        style == .classic ? nil : style.textDesign
    }
    /// The date range under the week title is all digits, so the board may
    /// keep its monospaced face there.
    private var navigatorDateDesign: Font.Design? {
        style == .classic ? nil : style.fontDesign
    }
    /// The term's name above them. Classic and minimal keep the system face there.
    private var navigatorHeadingDesign: Font.Design? {
        style == .classic || style == .minimal ? nil : style.textDesign
    }
    /// The title that opens the week picker: the brand colour, or the
    /// style's own accent where it has one.
    private var navigatorAccent: Color {
        style.styleAccent(dark: colorScheme == .dark, fallback: .cpuBrand)
    }
    /// Paper and board have a page colour of their own; the second line is
    /// their ink, thinned, in place of the system grey.
    private var navigatorSecondary: AnyShapeStyle {
        style == .paper || style == .board
            ? AnyShapeStyle(style.inkColor(dark: colorScheme == .dark).opacity(0.62)) : AnyShapeStyle(.secondary)
    }

    /// The day view's seven-day strip. Classic keeps its own; every other
    /// style draws it its own way, see `ScheduleDayStrip`.
    @ViewBuilder
    private func dayPicker(_ result: NativeScheduleResult) -> some View {
        if style == .classic {
            classicDayPicker(result)
        } else {
            let week = weekNumber(store.selectedWeek)
            ScheduleDayStrip(
                days: visibleDays.map { day in
                    let dayAdjustment = adjustment(day: day, week: week, result: result)
                    return .init(day: day, number: dayNumber(day, week: week, result: result),
                                 date: dayDate(day, week: week, result: result),
                                 isToday: dayIsToday(day, week: week, result: result),
                                 adjustmentKind: dayAdjustment?.kind,
                                 adjustmentDetail: dayAdjustment.map(adjustmentDetail),
                                 courseCount: blocks(for: day, week: week, result: result).count)
                },
                week: week,
                selectedDay: stripDay
            ) { day in
                selectDay(day, week: week, result: result)
            }
            .padding(.top, 2)
        }
    }

    /// The day the strip marks: the one a slide is heading for, from the
    /// moment it starts, so a tapped date answers at once.
    private var stripDay: Int {
        guard let page = dayJump?.page, page.week == store.selectedWeek.nilIfEmpty else { return selectedDay }
        return page.day
    }

    private func selectDay(_ day: Int, week: Int?, result: NativeScheduleResult) {
        // A page on its way lands first: a tap in that third of a second is
        // dropped, as a swipe is.
        guard !dayPaging, dayJump == nil else { return }
        if slideToDay(NativeScheduleDayPage(week: store.selectedWeek.nilIfEmpty, day: day), result: result) { return }
        withAnimation(reduceMotion ? nil : .snappy(duration: 0.2)) {
            selectedDay = day
            if let date = rawDayDate(day, week: week, result: result) {
                selectedMonthDate = date
                monthAnchor = date
            }
        }
    }

    private func classicDayPicker(_ result: NativeScheduleResult) -> some View {
        let week = weekNumber(store.selectedWeek)
        return HStack(spacing: 2) {
            ForEach(visibleDays, id: \.self) { day in
                let isSelected = stripDay == day
                let isToday = dayIsToday(day, week: week, result: result)
                let hasCourses = !blocks(for: day, week: week, result: result).isEmpty
                Button {
                    selectDay(day, week: week, result: result)
                } label: {
                    VStack(spacing: 5) {
                        Text(dayShortLabel(day))
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(isSelected ? Color.cpuBrand : (day >= 6 ? Color.pink.opacity(0.75) : Color.secondary))
                            .lineLimit(1)

                        ZStack {
                            Circle().fill(isSelected ? Color.cpuBrand : Color.clear)
                            if isToday && !isSelected {
                                Circle().strokeBorder(Color.cpuBrand.opacity(0.55), lineWidth: 1)
                            }
                            Text(dayNumber(day, week: week, result: result) ?? "-")
                                .font(.system(size: 15, weight: isSelected || isToday ? .semibold : .regular, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(isSelected ? Color.white : (isToday ? Color.cpuBrand : Color.primary))
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                        .frame(width: 32, height: 32)

                        Circle()
                            .fill(isSelected ? Color.cpuBrand : Color.cpuBrand.opacity(0.4))
                            .frame(width: 4, height: 4)
                            .opacity(hasCourses ? 1 : 0)
                    }
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(dayLabel(day)) \(dayDate(day, result: result) ?? "")\(adjustment(day: day, week: week, result: result).map { "，\(adjustmentDetail($0))" } ?? "")")
                .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : [.isButton])
            }
        }
        .padding(.top, 2)
    }

    private func weekGrid(_ result: NativeScheduleResult) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            GeometryReader { proxy in
                let contentWidth = proxy.size.width - 2 * Self.contentInset
                let fold = proxy.verticalFold.map {
                    ($0.lowerBound - Self.contentInset)...($0.upperBound - Self.contentInset)
                }
                weekPager(result: result, width: proxy.size.width) { week in
                    let days = weekColumns(week: week, result: result)
                    Group {
                        if style == .classic {
                            foldPages(dayCount: days.count, contentWidth: contentWidth, fold: fold, columnWidth: { width, count in
                                max(24, (width - Self.slotAxisWidth - CGFloat(count) * Self.columnGap) / CGFloat(count))
                            }) { columns, columnWidth in
                                scheduleRows(
                                    result: result,
                                    week: week,
                                    days: days,
                                    columns: columns,
                                    columnWidth: columnWidth,
                                    compactCards: preferences.density == "compact",
                                    rowHeight: weekRowHeight,
                                    showsDateHeader: preferences.showDateHeader
                                )
                            }
                        } else {
                            foldPages(dayCount: days.count, contentWidth: contentWidth, fold: fold, columnWidth: { width, count in
                                ScheduleStyledWeekRows.columnWidth(contentWidth: width, dayCount: count, style: style)
                            }) { columns, columnWidth in
                                styledWeekRows(result: result, week: week, days: days, columns: columns, columnWidth: columnWidth)
                            }
                        }
                    }
                    // Keep the date headers' top border clear of the
                    // pager's clipping edge.
                    .padding(.top, Self.weekGridTopInset)
                    .padding(.horizontal, Self.contentInset)
                    .frame(width: proxy.size.width, alignment: .leading)
                }
            }
            .frame(height: weekGridHeight)
        }
        .environment(\.scheduleWeekDisplay, ScheduleWeekDisplay(
            textScale: CGFloat(preferences.weekTextScale),
            showTeacher: preferences.showTeacherInWeek,
            showSlotTime: preferences.showSlotTime
        ))
    }

    /// The week's columns as one grid or, when the fold of a partly folded
    /// iPhone Duo runs down it, as two grids that meet at the fold. `grid`
    /// draws the given columns at the given width.
    @ViewBuilder
    private func foldPages<Grid: View>(
        dayCount: Int,
        contentWidth: CGFloat,
        fold: ClosedRange<CGFloat>?,
        columnWidth: (CGFloat, Int) -> CGFloat,
        @ViewBuilder grid: (Range<Int>, CGFloat) -> Grid
    ) -> some View {
        if let fold, let split = ScheduleFoldSplit(contentWidth: contentWidth, fold: fold,
                                                   dayCount: dayCount, columnWidth: columnWidth) {
            HStack(alignment: .top, spacing: split.foldWidth) {
                grid(0..<split.leadingCount, columnWidth(split.leadingWidth, split.leadingCount))
                    .frame(width: split.leadingWidth, alignment: .leading)
                grid(split.leadingCount..<dayCount, columnWidth(split.trailingWidth, dayCount - split.leadingCount))
                    .frame(width: split.trailingWidth, alignment: .leading)
            }
        } else {
            grid(0..<dayCount, columnWidth(contentWidth, dayCount))
        }
    }

    /// The pager's fixed cross axis for the week view in the current style.
    private var weekGridHeight: CGFloat { weekGridHeight(rowHeight: weekRowHeight) }

    private func weekGridHeight(rowHeight: CGFloat) -> CGFloat {
        style == .classic
            // The rows end with 4pt of padding. Left out of the pager's height,
            // the taller page was centred and lost its top 2pt.
            // The date header is left out with 日期 turned off, as the styled weeks do.
            ? Self.scheduleGridHeight(rowHeight: rowHeight, includesDateHeader: preferences.showDateHeader,
                                      topInset: Self.weekGridTopInset) + 4
            : ScheduleStyledWeekRows.height(rowHeight: rowHeight, slotCount: ScheduleSlot.all.count,
                                            showsDateHeader: preferences.showDateHeader, style: style)
                + Self.weekGridTopInset + 2
    }

    /// Minimal and grid set their week cards in the small type whatever the
    /// density, as NapTable does: on a wide column (an iPad's) the card's own
    /// scale is what enlarges it. The other styles follow the density setting.
    private var styledWeekCompactCards: Bool {
        preferences.density == "compact" || style == .minimal || style == .grid
    }

    /// The week grid of every style except classic. Calendar resolution, lanes
    /// and editing are the same as the classic grid; only the drawing differs.
    /// `columns` picks which of the week's `days` to draw (all by default).
    private func styledWeekRows(
        result: NativeScheduleResult,
        week: Int?,
        days: [Int],
        columns: Range<Int>? = nil,
        columnWidth: CGFloat,
        isStatic: Bool = false,
        staticRowHeight: CGFloat? = nil
    ) -> some View {
        ScheduleStyledWeekRows(
            days: (columns.map { Array(days[$0]) } ?? days).map { day in
                // With Sunday first, the Sunday column belongs to the week before.
                let dayWeek = columnWeek(day, week: week, days: days)
                let shown = columnBlocks(for: day, week: week, days: days, result: result, couple: !isStatic)
                let clashes = isStatic ? [] : coupleClashes(for: day, week: week, days: days, result: result)
                return ScheduleStyledDay(
                    day: day,
                    dateText: dayDate(day, week: dayWeek, result: result),
                    rawDate: rawDayDate(day, week: dayWeek, result: result),
                    isToday: dayIsToday(day, week: dayWeek, result: result),
                    adjustmentKind: adjustment(day: day, week: dayWeek, result: result)?.kind,
                    blocks: shown,
                    offWeekBlocks: isStatic ? [] : offWeekBlocks(for: day, week: dayWeek, result: result, taken: shown + clashes),
                    coupleClashes: clashes
                )
            },
            columnWidth: columnWidth,
            // A share image keeps the chosen height whatever the window is.
            rowHeight: isStatic ? (staticRowHeight ?? baseWeekRowHeight) : weekRowHeight,
            compactCards: !isStatic && styledWeekCompactCards,
            showsDateHeader: isStatic || preferences.showDateHeader,
            showLocation: preferences.showLocation,
            showsNow: !isStatic && preferences.showNowIndicator,
            // Split at a fold, each half is told whether the other one holds today.
            todayInWeek: columns != nil
                && days.contains { dayIsToday($0, week: columnWeek($0, week: week, days: days), result: result) },
            onCourseSelected: { day, block in
                selectCourse(block, day: day.day, week: columnWeek(day.day, week: week, days: days), result: result)
            },
            onEmptySlot: { day, slot in
                let dayWeek = columnWeek(day.day, week: week, days: days)
                guard dayWeek == week || hasCalendarWeek(dayWeek) else { return }
                let effective = effectiveSlot(day: day.day, week: dayWeek, result: result)
                presentAddCourse(day: effective.day, week: effective.week, startSlot: slot,
                                 date: rawDayDate(day.day, week: dayWeek, result: result))
            }
        )
    }

    // MARK: Display settings

    /// The week view's columns, left to right. A hidden Saturday or Sunday
    /// stays when it has a class, a 日程 still open, or is a make-up or holiday date.
    private func weekColumns(week: Int?, result: NativeScheduleResult) -> [Int] {
        let sundayWeek = preferences.sundayFirst ? week.map { $0 - 1 } : week
        var kept = Set<Int>()
        if adjustment(day: 6, week: week, result: result) != nil
            || !blocks(for: 6, week: week, result: result).isEmpty
            || hasOpenAgenda(day: 6, week: week, result: result)
            || (mergesOverlay && partnerHasCourse(day: 6, week: week, result: result)) { kept.insert(6) }
        if adjustment(day: 7, week: sundayWeek, result: result) != nil
            || ((sundayWeek == week || hasCalendarWeek(sundayWeek))
                && (!blocks(for: 7, week: sundayWeek, result: result).isEmpty
                    || hasOpenAgenda(day: 7, week: sundayWeek, result: result)
                    || (mergesOverlay && partnerHasCourse(day: 7, week: sundayWeek, result: result)))) { kept.insert(7) }
        return preferences.weekColumns(adjustedDays: kept)
    }

    /// The teaching week a column of `days` belongs to. When Sunday leads a
    /// week's columns it is the day before that Monday: the week before.
    private func columnWeek(_ day: Int, week: Int?, days: [Int]) -> Int? {
        guard day == 7, days.count > 1, days.first == 7, let week else { return week }
        return week - 1
    }

    private func hasCalendarWeek(_ week: Int?) -> Bool {
        guard let week else { return false }
        return store.calendar?.weeks.contains(where: { $0.week == week }) == true
    }

    /// The courses a week-view column shows. The Sunday before the term's
    /// first week has none.
    private func columnBlocks(for day: Int, week: Int?, days: [Int],
                              result: NativeScheduleResult, couple: Bool = true) -> [NativeScheduleCourseBlock] {
        let dayWeek = columnWeek(day, week: week, days: days)
        if dayWeek != week, !hasCalendarWeek(dayWeek) { return [] }
        let mine = blocks(for: day, week: dayWeek, result: result)
        return couple ? coupleBlocks(mine, date: rawDayDate(day, week: dayWeek, result: result)) : mine
    }

    // MARK: Couple timetable

    /// The partner's timetable while it is drawn here. Somebody else's shared
    /// timetable is shown on its own.
    private var coupleLayer: NativeCoupleLayer? {
        guard !isReadOnly else { return nil }
        let school = store.calendar?.school ?? ""
        if let shared = overlayShared {
            let mine = couple.me?.color ?? "blue"
            return NativeCoupleLayer(partner: shared, myColor: mine, partnerColor: mine == "teal" ? "amber" : "teal",
                                     partnerName: shared.name, kind: .shared).comparing(school: school)
        }
        return couple.layer?.comparing(school: school)
    }

    /// The saved shared timetable laid over the user's, chosen in 叠加到我的课表.
    /// It takes the place of the partner's while it is on.
    /// A share whose term has no date in common with the user's draws nothing,
    /// so it is not on while another term is shown; back in its term it is again.
    private var overlayShared: NativeSharedSchedule? {
        guard !isReadOnly, !overlayCode.isEmpty,
              let shared = sharing.library.schedules.first(where: { $0.meta.code == overlayCode }),
              shared.overlaps(term: ownTermDates) else { return nil }
        return shared
    }

    /// The first and last dates of the user's own term on screen.
    private var ownTermDates: ClosedRange<String>? {
        store.calendar.flatMap { NativeSharedSchedule.termDates($0.weeks) }
    }

    /// The partner's courses on `date`, laid out with their own calendar, so
    /// a make-up day or a different week numbering on their side still lands
    /// on the right column. Nil when the date is outside their term.
    /// At another school their periods run to other bells: each course is
    /// moved onto the user's periods by clock time (`ScheduleOverlayTiming`).
    private static func partnerBlocks(on date: String?, layer: NativeCoupleLayer) -> [NativeScheduleCourseBlock]? {
        guard let date, date.count == 10,
              let week = layer.partner.calendar.weeks.first(where: { $0.days.contains(date) }),
              let index = week.days.firstIndex(of: date) else { return nil }
        let theirPeriods = layer.partner.calendar.periods.isEmpty
            ? NativeSchedulePeriod.bundledTimetable : layer.partner.calendar.periods
        let theirs = ScheduleOverlayTiming.periods(theirPeriods)
        let blocks = dayBlocks(day: index + 1, week: week.week, result: layer.partner.schedule,
                               calendar: layer.partner.calendar, priorities: [:], idPrefix: "ta:",
                               slotCount: theirPeriods.map(\.number).max() ?? ScheduleSlot.all.count)
        let mine = ScheduleSlot.all.compactMap { slot -> ScheduleOverlayTiming.Period? in
            guard let start = ScheduleOverlayTiming.minutes(slot.start),
                  let end = ScheduleOverlayTiming.minutes(slot.end) else { return nil }
            return .init(number: slot.number, start: start, end: end)
        }
        return ScheduleOverlayTiming.settle(blocks.map { ScheduleOverlayTiming.remap($0, theirs: theirs, mine: mine) },
                                            slotCount: ScheduleSlot.all.count)
    }

    /// 一起看的周视图 on 合并: the other timetable's courses are drawn in the week grid
    /// itself instead of the two-columns-a-day strip.
    private var mergesOverlay: Bool { preferences.mergesCoupleWeek }

    /// The user's courses of `date` as the merged week view draws them beside the
    /// partner's: `tiles` are whole cells (the user's courses, and the partner's
    /// that meet none of them), `clashes` are the partner's courses that do meet
    /// one, named in a line at the foot of that course. Outside the merged view
    /// the user's courses come back as they are.
    private func coupleColumn(_ mine: [NativeScheduleCourseBlock], date: String?)
        -> (tiles: [NativeScheduleCourseBlock], clashes: [NativeScheduleCourseBlock]) {
        guard mergesOverlay, let layer = coupleLayer else { return (mine, []) }
        let theirs = Self.partnerBlocks(on: date, layer: layer) ?? []
        func piece(_ block: NativeScheduleCourseBlock) -> CoupleRules.Piece {
            .init(startSlot: block.courseStartSlot, endSlot: block.courseEndSlot, name: block.course.name)
        }
        var tiles: [NativeScheduleCourseBlock] = [], clashes: [NativeScheduleCourseBlock] = []
        for placed in CoupleRules.merge(mine: mine.map(piece), theirs: theirs.map(piece)) {
            var block = (placed.fromPartner ? theirs : mine)[placed.index]
            block.owner = placed.owner
            block.coupleMeets = placed.meets
            if placed.fromPartner {
                // The grid draws the day of its column, whatever their calendar calls it.
                block.date = date
                // Shared cells keep to whole periods, clear of the user's cards.
                block.clockShift = 0
            }
            if placed.fromPartner && placed.meets { clashes.append(block) } else { tiles.append(block) }
        }
        return (tiles, clashes)
    }

    private func coupleBlocks(_ mine: [NativeScheduleCourseBlock], date: String?) -> [NativeScheduleCourseBlock] {
        coupleColumn(mine, date: date).tiles
    }

    /// The partner's courses of a week-view column that meet one of the user's.
    private func coupleClashes(for day: Int, week: Int?, days: [Int], result: NativeScheduleResult) -> [NativeScheduleCourseBlock] {
        guard mergesOverlay, coupleLayer != nil else { return [] }
        let dayWeek = columnWeek(day, week: week, days: days)
        if dayWeek != week, !hasCalendarWeek(dayWeek) { return [] }
        return coupleColumn(blocks(for: day, week: dayWeek, result: result),
                            date: rawDayDate(day, week: dayWeek, result: result)).clashes
    }

    /// Whether the partner has a course on that column's date: a hidden
    /// weekend day still shows then.
    private func partnerHasCourse(day: Int, week: Int?, result: NativeScheduleResult) -> Bool {
        guard let layer = coupleLayer else { return false }
        return Self.partnerBlocks(on: rawDayDate(day, week: week, result: result), layer: layer)?.isEmpty == false
    }

    /// Whether the user has a 日程 still open on that column's date: a hidden
    /// weekend day still shows then, as NapTable keeps a day with a note.
    private func hasOpenAgenda(day: Int, week: Int?, result: NativeScheduleResult) -> Bool {
        guard !isReadOnly else { return false }
        return agendaService.on(rawDayDate(day, week: week, result: result)).contains { !$0.done }
    }

    // MARK: Overlay strip

    /// The week view while somebody else's timetable is laid on top: the days
    /// of the term side by side, the user's courses and theirs in two columns
    /// a day, sliding one day at a time (`ScheduleOverlayStrip`). The leftmost
    /// day is the selected week and day, so the title, arrows and 回到今天
    /// work on it as they do on the week.
    private func overlayStrip(_ result: NativeScheduleResult, layer: NativeCoupleLayer) -> some View {
        let metrics = overlayStripMetrics
        let today = Self.todayDate
        // This body runs on every selection, scroll offset and sheet state of the page.
        // The strip's days depend on none of those: they are built once per change of
        // what they are made from, and so is the list of dates.
        let memo = overlayStripMemo
        memo.sync(.init(result: result, calendar: store.calendar, layer: layer,
                        occurrenceChanges: isReadOnly ? nil : store.occurrenceChanges,
                        restoring: isReadOnly ? [] : store.restoringOccurrences,
                        priorities: store.displayPriorities, today: today,
                        weekend: [preferences.showSaturday, preferences.showSunday, preferences.sundayFirst]))
        let pages = memo.pages { overlayStripPages(result) }
        let revision = ScheduleOverlayStripRevision(
            data: memo.revision, palette: preferences.palette, showLocation: preferences.showLocation,
            showTeacher: preferences.showTeacher, showPeriod: preferences.showPeriod, showWeeks: preferences.showWeeks,
            density: preferences.density, rowHeight: weekRowHeight)
        let selection = rawDayDate(selectedDay, week: weekNumber(store.selectedWeek), result: result)
        return GeometryReader { proxy in
            ScheduleOverlayStrip(
                pages: pages,
                selection: selection,
                width: proxy.size.width,
                metrics: metrics,
                otherName: layer.partnerName,
                today: today,
                showsNow: preferences.showNowIndicator,
                revision: AnyHashable(revision),
                day: { page in memo.day(page) { overlayStripDay(page, layer: layer, today: today, result: result) } },
                axis: { overlayStripAxis(leading: $0) },
                column: { value, side, width in overlayStripColumn(value, side: side, width: width, result: result) },
                onSelect: { selectOverlayStripPage($0, result: result) },
                onOpenDay: { page in
                    selectOverlayStripPage(page, result: result)
                    viewMode = .day
                }
            )
        }
        .frame(height: metrics.height)
        .environment(\.scheduleWeekDisplay, ScheduleWeekDisplay(
            textScale: CGFloat(preferences.weekTextScale),
            showTeacher: preferences.showTeacherInWeek,
            showSlotTime: preferences.showSlotTime
        ))
    }

    private var overlayStripMetrics: ScheduleOverlayStripMetrics { overlayStripMetrics(rowHeight: weekRowHeight) }

    private func overlayStripMetrics(rowHeight: CGFloat) -> ScheduleOverlayStripMetrics {
        let classic = style == .classic
        let ruled = style == .table
        let inked = style == .paper || style == .board
        return .init(
            axisWidth: classic ? Self.slotAxisWidth : ScheduleStyledWeekRows.axisWidth,
            headerHeight: classic ? NativeScheduleDayColumn.dateHeaderHeight : NativeScheduleStyledDayColumn.dateHeaderHeight,
            rowHeight: rowHeight,
            rowGap: NativeScheduleDayColumn.slotGap,
            slotCount: ScheduleSlot.all.count,
            dayGap: ruled ? 0 : (inked ? 4 : 6),
            columnGap: ruled ? 0 : (inked ? 2 : 3),
            panelPadding: classic ? 0 : ScheduleStyledWeekRows.panelPadding(for: style)
        )
    }

    /// Every date of the term the strip pages through, in order. A hidden
    /// weekend day is there when it carries a class of either person's or is
    /// a holiday or make-up date, as in the week grid.
    private func overlayStripPages(_ result: NativeScheduleResult) -> [ScheduleOverlayStripPage] {
        var seen = Set<String>()
        return result.weeks.compactMap { weekNumber($0.value) }.flatMap { week in
            visibleDays(week: week, result: result).compactMap { day -> ScheduleOverlayStripPage? in
                guard let date = rawDayDate(day, week: week, result: result), seen.insert(date).inserted else { return nil }
                return ScheduleOverlayStripPage(week: week, day: day, date: date)
            }
        }
        .sorted { $0.date < $1.date }
    }

    private func overlayStripDay(_ page: ScheduleOverlayStripPage, layer: NativeCoupleLayer, today: String?,
                                 result: NativeScheduleResult) -> ScheduleOverlayStripDay {
        let mine = blocks(for: page.day, week: page.week, result: result)
        func piece(_ block: NativeScheduleCourseBlock) -> CoupleRules.Piece {
            .init(startSlot: block.courseStartSlot, endSlot: block.courseEndSlot, name: block.course.name)
        }
        let partner = Self.partnerBlocks(on: page.date, layer: layer) ?? []
        // A class the couple attend together carries a small heart on the partner's side.
        let together = layer.kind == .couple
            ? CoupleRules.sharedKeys(mine: mine.map(piece), theirs: partner.map(piece)) : []
        let theirs = partner.map { block in
            var block = block
            block.owner = .partner
            block.together = together.contains(CoupleRules.key(piece(block)))
            block.date = page.date
            block.day = page.day
            return block
        }
        return ScheduleOverlayStripDay(page: page, isToday: page.date == today,
                                       adjustmentKind: adjustment(day: page.day, week: page.week, result: result)?.kind,
                                       mine: NativeScheduleCourseBlock.collapsingOverlaps(mine),
                                       theirs: NativeScheduleCourseBlock.collapsingOverlaps(theirs))
    }

    /// The fixed period axis; its corner names the month of the leftmost day.
    @ViewBuilder
    private func overlayStripAxis(leading: ScheduleOverlayStripPage?) -> some View {
        let month = leading.flatMap { ScheduleOverlayStripDate.month($0.date) }
        if style == .classic {
            slotAxis(rowHeight: weekRowHeight, header: month ?? "节次", showsTime: preferences.showSlotTime)
        } else {
            let rows = ScheduleSlot.all
            VStack(spacing: 0) {
                Group {
                    if style == .minimal || style == .grid {
                        // The same corner as the week grid's axis.
                        ScheduleMonthCornerHeader(month: leading.flatMap { ScheduleMonthCornerHeader.month(of: $0.date) })
                    } else {
                        Text(month ?? "节次")
                            .font(.system(size: 11, weight: .bold, design: style.fontDesign))
                            .foregroundStyle(.scheduleMeta)
                    }
                }
                .contentTransition(.numericText())
                .animation(.smooth, value: month)
                .frame(width: ScheduleStyledWeekRows.axisWidth, height: NativeScheduleStyledDayColumn.dateHeaderHeight)
                VStack(spacing: NativeScheduleStyledDayColumn.slotGap) {
                    ForEach(rows, id: \.number) { slot in
                        ScheduleStyledSlotLabel(
                            slot: slot,
                            startsSession: rows.first(where: { $0.number == slot.number - 1 }).map {
                                ScheduleStyleTime.session($0.start) != ScheduleStyleTime.session(slot.start)
                            } ?? true
                        )
                        .frame(width: ScheduleStyledWeekRows.axisWidth, height: weekRowHeight)
                    }
                }
            }
            .background(alignment: .topLeading) {
                if style == .table {
                    ScheduleTableRules(headerHeight: NativeScheduleStyledDayColumn.dateHeaderHeight,
                                       rowHeight: weekRowHeight, slotCount: rows.count, axisWidth: 0,
                                       columnWidth: ScheduleStyledWeekRows.axisWidth, dayCount: 1)
                }
            }
        }
    }

    /// One person's column of a day in the strip: the week grid's own column
    /// for the user, and for the other person the same column holding their
    /// courses, which it draws hollow and read-only.
    @ViewBuilder
    private func overlayStripColumn(_ value: ScheduleOverlayStripDay, side: ScheduleOverlayStripSide, width: CGFloat,
                                    result: NativeScheduleResult) -> some View {
        let page = value.page
        let partner = side == .theirs
        let select: (NativeScheduleCourseBlock) -> Void = { selectCourse($0, day: page.day, week: page.week, result: result) }
        let add: (Int) -> Void = { slot in
            // Only the user's own column adds a course.
            guard !partner else { return }
            let effective = effectiveSlot(day: page.day, week: page.week, result: result)
            presentAddCourse(day: effective.day, week: effective.week, startSlot: slot, date: page.date)
        }
        if style == .classic {
            NativeScheduleDayColumn(
                day: page.day, dateText: nil, isToday: value.isToday,
                adjustment: adjustment(day: page.day, week: page.week, result: result),
                columnWidth: width, rowHeight: weekRowHeight, compactCards: true, showsDateHeader: false,
                blocks: partner ? value.theirs : value.mine, palette: preferences.palette,
                showLocation: preferences.showLocation, showTeacher: preferences.showTeacher,
                showPeriod: preferences.showPeriod, showWeeks: preferences.showWeeks,
                onCourseSelected: select, onEmptySlot: add,
                agendaDate: partner ? nil : page.date, cellCornerRadius: 8
            )
        } else {
            NativeScheduleStyledDayColumn(
                day: page.day, dateText: nil, isToday: value.isToday && style != .table,
                adjustmentKind: value.adjustmentKind, columnWidth: width, rowHeight: weekRowHeight,
                compactCards: styledWeekCompactCards, showsDateHeader: false,
                blocks: partner ? value.theirs : value.mine, showLocation: preferences.showLocation,
                onCourseSelected: select, onEmptySlot: add,
                agendaDate: partner ? nil : page.date, drawsTodayBackground: false
            )
        }
    }

    /// The strip was slid to `page`: it becomes the selected week and day.
    private func selectOverlayStripPage(_ page: ScheduleOverlayStripPage, result: NativeScheduleResult) {
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            selectedDay = page.day
            selectedMonthDate = page.date
            monthAnchor = page.date
        }
        if let week = result.weeks.first(where: { weekNumber($0.value) == page.week })?.value {
            store.commitWeekSelection(week)
        }
    }

    /// What the partner is doing now, for the line under the week title; nil
    /// when the user is not bound.
    private func coupleNowText(now: Date, short: Bool = true) -> String? {
        guard !isReadOnly, let other = couple.partnerMember else { return nil }
        guard let partner = couple.partner, let me = couple.me else {
            return short ? CoupleRules.nowText(name: other.nickname, hasData: false, courses: nil, minutes: 0) : "还没有同步课表"
        }
        let layer = NativeCoupleLayer(partner: partner, myColor: me.color, partnerColor: other.color, partnerName: other.nickname)
        let periods = partner.calendar.periods.isEmpty ? NativeSchedulePeriod.bundledTimetable : partner.calendar.periods
        func time(_ slot: Int, end: Bool) -> String {
            let period = periods.first { $0.number == slot }
            return (end ? period?.endTime : period?.startTime) ?? ""
        }
        let courses = Self.partnerBlocks(on: Self.todayDate, layer: layer)?.map { block in
            CoupleRules.TimedCourse(
                name: block.course.name,
                start: block.course.customStartTime?.trimmedNonEmpty ?? time(block.courseStartSlot, end: false),
                end: block.course.customEndTime?.trimmedNonEmpty ?? time(block.courseEndSlot, end: true)
            )
        }
        let text = CoupleRules.nowText(name: other.nickname, hasData: true, courses: courses,
                                       minutes: ScheduleStyleTime.minutes(now), short: short)
        // The long form sits beside 「TA 此刻」, so it does not repeat the name.
        let who = (other.nickname.isEmpty ? "TA" : other.nickname) + " "
        return !short && text.hasPrefix(who) ? String(text.dropFirst(who.count)) : text
    }

    /// Bound to a partner, and this is the user's own timetable.
    private var isCoupleBound: Bool { !isReadOnly && couple.isActive }

    /// The week title has a second line: the partner's status, or the shared
    /// timetable laid on top.
    private var showsOverlayLine: Bool { isCoupleBound || overlayShared != nil }

    /// The second line while a shared timetable is laid on top: whose it is,
    /// and a button to take it off. Tapping the name opens the choice.
    private func sharedOverlayLine(_ shared: NativeSharedSchedule) -> some View {
        HStack(spacing: 6) {
            Button {
                overlayPickerPresented = true
            } label: {
                HStack(spacing: 5) {
                    Circle().fill(Color.teal).frame(width: 6, height: 6).accessibilityHidden(true)
                    Text("叠加了 \(shared.name) 的课")
                        .font(.caption)
                        .foregroundStyle(navigatorSecondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    if let school = coupleLayer?.otherSchool, !dynamicTypeSize.isAccessibilitySize {
                        Text(school)
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(.teal)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1)
                            .background(Color.teal.opacity(0.14), in: Capsule())
                            .lineLimit(1)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("选择叠加的课表")
            Button {
                withAnimation(.snappy(duration: 0.2)) { overlayCode = "" }
            } label: {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 14))
                    .foregroundStyle(.secondary)
                    .frame(width: 28, height: 28)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("不再叠加 \(shared.name) 的课表")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// The second line of the week title: what the partner is doing, the days
    /// together, and the switch for their courses in the grid. Tapping the
    /// text opens the manage sheet.
    private var coupleStatusLine: some View {
        // A clock of its own rather than a `TimelineView`: one in this header
        // kept the whole page re-laying itself out without end.
        coupleStatusLine(now: coupleClock)
            .task {
                while !Task.isCancelled {
                    let seconds = 60 - Date().timeIntervalSince1970.truncatingRemainder(dividingBy: 60)
                    do { try await Task.sleep(for: .seconds(seconds + 0.2)) } catch { return }
                    coupleClock = Date()
                }
            }
    }

    private func coupleStatusLine(now: Date) -> some View {
        HStack(spacing: 6) {
            Button {
                couplePresented = true
            } label: {
                HStack(spacing: 5) {
                    Circle().fill(Color.pink).frame(width: 6, height: 6).accessibilityHidden(true)
                    Text(coupleNowText(now: now) ?? "")
                        .font(.caption)
                        .foregroundStyle(navigatorSecondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .truncationMode(.tail)
                        .layoutPriority(1)
                    if let days = CoupleRules.daysTogether(couple.anniversary, today: Self.todayDate ?? "") {
                        HStack(spacing: 2) {
                            Image(systemName: "heart.fill").font(.system(size: 9)).foregroundStyle(.pink)
                            Text("\(days) 天").font(.caption2.weight(.semibold)).monospacedDigit()
                                .foregroundStyle(navigatorSecondary)
                        }
                        .fixedSize()
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("在一起第 \(days) 天")
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("打开情侣课表")
            Button {
                withAnimation(.snappy(duration: 0.18)) { couple.setVisible(!couple.visible) }
            } label: {
                // A small switch: a 28×16 track, with a larger area to tap.
                Capsule()
                    .fill(couple.visible ? AnyShapeStyle(CoupleRGB.heart.color) : AnyShapeStyle(Color.secondary.opacity(0.35)))
                    .frame(width: 28, height: 16)
                    .overlay(alignment: couple.visible ? .trailing : .leading) {
                        Circle().fill(.white).frame(width: 12, height: 12).padding(2)
                            .shadow(color: .black.opacity(0.15), radius: 1, y: 0.5)
                    }
                    .frame(width: 40, height: 28)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("在课表里显示 TA 的课")
            .accessibilityValue(couple.visible ? "开" : "关")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// The courses of a weekday that do not run in `week`, for the periods
    /// `taken` leaves free. Where several share a period the one that runs
    /// soonest stays. Holidays and make-up days follow their own date and get none.
    private func offWeekBlocks(for day: Int, week: Int?, result: NativeScheduleResult,
                               taken: [NativeScheduleCourseBlock]) -> [NativeScheduleCourseBlock] {
        guard preferences.showOffWeek, let week, store.calendar == nil || hasCalendarWeek(week),
              adjustment(day: day, week: week, result: result) == nil else { return [] }
        var candidates: [(block: NativeScheduleCourseBlock, distance: Int)] = []
        for cell in result.cells where cell.day == day {
            for (index, course) in cell.courses.enumerated() {
                let weeks = Self.nativeCourseWeekList(course)
                guard !weeks.isEmpty, !weeks.contains(week) else { continue }
                let upcoming = weeks.filter { $0 > week }.min()
                let past = weeks.filter { $0 < week }.max()
                let distance: Int
                if let upcoming {
                    distance = upcoming - week
                } else if let past {
                    distance = 1000 + week - past
                } else {
                    continue
                }
                let start = min(max(course.startSlot ?? cell.bigSlot * 2 - 1, 1), ScheduleSlot.all.count)
                let end = min(max(course.endSlot ?? cell.bigSlot * 2, start), ScheduleSlot.all.count)
                if taken.contains(where: { $0.startSlot <= end && start <= $0.endSlot }) { continue }
                candidates.append((
                    block: NativeScheduleCourseBlock(
                        id: "off-\(week)-\(day)-\(cell.bigSlot)-\(index)-\(course.name)",
                        course: course, bigSlot: cell.bigSlot, startSlot: start, endSlot: end
                    ),
                    distance: distance
                ))
            }
        }
        candidates.sort { lhs, rhs in
            if lhs.distance != rhs.distance { return lhs.distance < rhs.distance }
            return lhs.block.startSlot < rhs.block.startSlot
        }
        var chosen: [NativeScheduleCourseBlock] = []
        for candidate in candidates {
            let block = candidate.block
            if !chosen.contains(where: { $0.startSlot <= block.endSlot && block.startSlot <= $0.endSlot }) {
                chosen.append(block)
            }
        }
        return chosen
    }

    /// "yyyy-MM-dd" moved by whole days.
    private static func shiftedDate(_ value: String, by days: Int) -> String? {
        let formatter = utcDayFormatter
        guard let date = formatter.date(from: value) else { return nil }
        return formatter.string(from: date.addingTimeInterval(TimeInterval(days) * 86_400))
    }

    private static let utcDayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private func styledDay(_ day: Int, week: Int?, result: NativeScheduleResult) -> ScheduleStyledDay {
        ScheduleStyledDay(
            day: day,
            dateText: dayDate(day, week: week, result: result),
            rawDate: rawDayDate(day, week: week, result: result),
            isToday: dayIsToday(day, week: week, result: result),
            adjustmentKind: adjustment(day: day, week: week, result: result)?.kind,
            blocks: blocks(for: day, week: week, result: result)
        )
    }

    /// Takes the course the router holds: shows the week of the meeting it
    /// names, then opens that meeting's quick look.
    private func takePendingCourse() {
        let router = ScheduleShortcutRouter.shared
        guard !isBackgroundPreview, !isReadOnly, let target = router.pendingCourse, let result = store.result else { return }
        // A quick look raised over another sheet would be dropped by SwiftUI: the request
        // waits until nothing is up (see `presentationQuietToken`).
        guard !isPresentingAnything else { return }
        // The search index is the current term's; while another term is shown, week N
        // would be that term's week N. Switch back first and take the request once it is in.
        let shownSemester = store.selectedSemester.trimmedNonEmpty ?? result.currentSemester
        if let semester = target.semester.trimmedNonEmpty, semester != shownSemester {
            Task {
                await store.selectSemester(semester)
                takePendingCourse()
            }
            return
        }
        router.pendingCourse = nil
        if weekNumber(store.selectedWeek) != target.week,
           let week = result.weeks.first(where: { weekNumber($0.value) == target.week })?.value {
            selectedDay = target.day
            store.commitWeekSelection(week)
        }
        let matches = blocks(for: target.day, week: target.week, result: result)
            .filter { $0.owner != .partner && $0.course.name == target.name && $0.cancelledOccurrence == nil }
        let room = { (block: NativeScheduleCourseBlock) in
            block.course.location?.trimmedNonEmpty.map(ScheduleClassroom.only) == target.location
        }
        let slot = { (block: NativeScheduleCourseBlock) in target.startSlot == nil || block.courseStartSlot == target.startSlot }
        guard let block = matches.first(where: { slot($0) && room($0) }) ?? matches.first(where: slot) ?? matches.first else {
            pendingCourseNotice = NativeScheduleSpotlight.notFoundMessage
            return
        }
        selectCourse(block, day: target.day, week: target.week, result: result)
    }

    /// Opens the quick look for a course shown on `day`. The quick look names
    /// the weekday it is shown on; editing from it uses the weekday the course
    /// actually belongs to, which differs on a make-up day.
    private func selectCourse(_ shown: NativeScheduleCourseBlock, day: Int, week: Int?, result: NativeScheduleResult) {
        let effective = effectiveSlot(day: day, week: week, result: result)
        // A piece left visible beside a course in front still opens the whole course.
        let block = shown.whole
        let clocks = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        // What a course set to show first is covering: the day laid out without any
        // priority, less the course itself and anything it does not outrank.
        let priorities = store.displayPriorities
        let rank = NativeSchedulePriority.value(of: block.course.name, in: priorities)
        let partner = block.owner == .partner
        func describe(_ others: [NativeScheduleCourseBlock]) -> [ScheduleHiddenCourse] {
            var seen = Set<String>()
            return others.map { other in
                let slots = other.startSlot == other.endSlot
                    ? "第 \(other.startSlot) 节" : "第 \(other.startSlot)–\(other.endSlot) 节"
                return ScheduleHiddenCourse(name: other.course.name,
                                            time: "\(slots) · \(clocks.start(other))–\(clocks.end(other))",
                                            location: ScheduleStyleTime.location(other.course.location))
            }
            .filter { seen.insert($0.id).inserted }
        }
        func others(in blocks: [NativeScheduleCourseBlock], from start: Int, to end: Int) -> [NativeScheduleCourseBlock] {
            blocks.filter { other in
                NativeSchedulePriority.key(other.course.name) != NativeSchedulePriority.key(block.course.name)
                    && other.startSlot <= end && start <= other.endSlot
            }
        }
        // 同一时间还有 lists what a card stands in front of, on every timetable:
        // a card of the overlay strip covers the rest of its run of periods
        // (its +N), the partner's included; on the user's own grid, a course set
        // to show first covers those it outranks. Courses of equal priority sit
        // side by side and cover nothing.
        let covered: [ScheduleHiddenCourse]
        var covering: String?
        if shown.hiddenOverlaps > 0 {
            let all = partner
                ? coupleLayer.flatMap { Self.partnerBlocks(on: shown.date, layer: $0) } ?? []
                : Self.dayBlocks(day: day, week: week, result: result, calendar: store.calendar,
                                 priorities: [:], cancelled: [])
            covered = describe(others(in: all, from: shown.startSlot, to: shown.endSlot))
        } else if partner || rank == 0 {
            covered = []
        } else {
            covered = describe(others(in: Self.dayBlocks(day: day, week: week, result: result, calendar: store.calendar,
                                                         priorities: [:], cancelled: []),
                                      from: block.startSlot, to: block.endSlot)
                .filter { NativeSchedulePriority.value(of: $0.course.name, in: priorities) < rank })
            covering = covered.isEmpty || isReadOnly ? nil : block.course.name
        }
        // A cancelled meeting is drawn behind the course held at its time, which
        // lists it here with 恢复原安排.
        var listed = covered
        if !partner, !isReadOnly, shown.hiddenOverlaps == 0, block.cancelledOccurrence == nil, let date = shown.date {
            let cancelled = (store.occurrenceChanges ?? []).filter { $0.isCancelled && $0.date == date }
            if !cancelled.isEmpty {
                let ghosts = Self.dayBlocks(day: day, week: week, result: result, calendar: store.calendar,
                                            priorities: [:], cancelled: cancelled, cancelledBehind: false)
                    .filter { $0.cancelledOccurrence != nil && $0.startSlot <= block.endSlot && block.startSlot <= $0.endSlot }
                for var ghost in ghosts {
                    guard let change = ghost.cancelledOccurrence else { continue }
                    ghost.day = day
                    let slots = ghost.startSlot == ghost.endSlot
                        ? "第 \(ghost.startSlot) 节" : "第 \(ghost.startSlot)–\(ghost.endSlot) 节"
                    listed.append(ScheduleHiddenCourse(
                        name: ghost.course.name,
                        time: "\(slots) · 本次停课",
                        location: ScheduleStyleTime.location(ghost.course.location),
                        restoreKeys: cancelledKeys(ghost),
                        restoreDate: change.date
                    ))
                }
            }
        }
        courseEditorPresentation = .preview(SelectedCourse(
            id: block.id,
            course: block.course,
            day: effective.day,
            bigSlot: block.bigSlot,
            startSlot: block.startSlot,
            endSlot: block.endSlot,
            schedule: scheduleText(block, day: day),
            // The partner's course can be looked at, not edited. A single
            // moved meeting edits the course it was moved from.
            ownerTitle: block.owner == .partner ? coupleLayer?.ownerTitle : nil,
            date: block.owner == .partner ? nil : shown.date,
            startTime: clocks.start(block),
            endTime: clocks.end(block),
            occurrenceNote: Self.occurrenceRow(block),
            // A cancelled meeting opens the same quick look, which offers to put it back.
            cancelled: block.owner == .partner ? nil : block.cancelledOccurrence.map {
                .init(keys: cancelledKeys(block), date: $0.date)
            },
            partner: block.owner == .partner,
            hidden: listed,
            covering: covering,
            meetingInTerm: covering == nil ? nil : { [calendar = store.calendar] name in
                Self.coursesMeeting(name, result: result, calendar: calendar)
            },
            partnerSnapshot: partner ? coupleLayer?.partner.snapshot() : nil,
            readOnlyNotice: isReadOnly || (partner && coupleLayer?.kind == .shared) ? "共享课表只读"
                : partner ? "TA 的课表，只能查看" : nil,
            wholeCourse: block.owner == .partner ? []
                : block.course.occurrenceKey.flatMap { key in
                    block.course.occurrenceFrom.flatMap { originalCourse(keys: movedKeys(key: key, from: $0)) }
                }.map { [$0] } ?? []
        ))
    }

    /// The courses that meet the one called `name` on some day of the term,
    /// by priority-free layout, so 优先显示 can tell whether bringing it
    /// forward at one time turns round an order set at another.
    private static func coursesMeeting(_ name: String, result: NativeScheduleResult,
                                       calendar: NativeScheduleCalendar?) -> Set<String> {
        let key = NativeSchedulePriority.key(name)
        let weeks: [Int?] = calendar.map { $0.weeks.map(\.week) } ?? [nil]
        var names = Set<String>()
        for week in weeks {
            for day in 1...7 {
                let blocks = dayBlocks(day: day, week: week, result: result, calendar: calendar, priorities: [:])
                let own = blocks.filter { NativeSchedulePriority.key($0.course.name) == key }
                guard !own.isEmpty else { continue }
                for other in blocks where NativeSchedulePriority.key(other.course.name) != key
                    && own.contains(where: { $0.startSlot <= other.endSlot && other.startSlot <= $0.endSlot }) {
                    names.insert(other.course.name)
                }
            }
        }
        return names
    }

    // MARK: Long press and single meetings

    /// The long-press menu of the courses on this page. On somebody else's
    /// timetable it is the larger card with only 查看详情.
    private var courseMenuProvider: ScheduleCourseMenuProvider? {
        guard let result = store.result else { return nil }
        return ScheduleCourseMenuProvider(
            sections: { block in courseMenuSections(block, result: result) },
            preview: { block in AnyView(coursePreview(block)) },
            editsCourses: !isReadOnly && result.source != .graduate
        )
    }

    private func calendarWeek(of date: String?) -> Int? {
        guard let date else { return nil }
        return store.calendar?.weeks.first { $0.days.contains(date) }?.week
    }

    /// The long-press menu: the course's own commands and those of this one
    /// meeting in one run, then the extras after a divider. As in NapTable a
    /// course the user can edit starts at 编辑整门课, since a tap already opens
    /// its details; 查看详情 stays on read-only cards and uneditable courses.
    private func courseMenuSections(_ block: NativeScheduleCourseBlock,
                                    result: NativeScheduleResult) -> [[ScheduleCourseMenuAction]] {
        let day = block.day ?? selectedDay
        let week = calendarWeek(of: block.date) ?? weekNumber(store.selectedWeek)
        let open = ScheduleCourseMenuAction("查看详情", systemImage: "info.circle") {
            selectCourse(block, day: day, week: week, result: result)
        }
        if block.owner == .partner || isReadOnly { return [[open]] }
        var first: [ScheduleCourseMenuAction] = []
        if result.source != .graduate {
            // A meeting moved here edits the course it was moved from.
            let whole: SelectedCourse?
            if block.isMovedOccurrence, let from = block.course.occurrenceFrom, let key = block.course.occurrenceKey {
                whole = originalCourse(keys: movedKeys(key: key, from: from))
            } else {
                let effective = effectiveSlot(day: day, week: week, result: result)
                let course = block.whole
                whole = SelectedCourse(
                    id: course.id, course: course.course, day: effective.day, bigSlot: course.bigSlot,
                    startSlot: course.startSlot, endSlot: course.endSlot, schedule: scheduleText(course, day: day)
                )
            }
            if let whole {
                first.append(ScheduleCourseMenuAction("编辑整门课", systemImage: "slider.horizontal.3") {
                    courseEditorPresentation = .edit(whole)
                })
            }
        }
        if first.isEmpty { first.append(open) }
        // 记作业 right after 编辑整门课, where NapTable puts its note, ahead of the one-off changes.
        if agendaService.available, let date = block.date {
            let name = block.course.name
            first.append(ScheduleCourseMenuAction("记作业", systemImage: "square.and.pencil") {
                // Due when the course next meets; found only now, since it reads the whole term.
                let due = homeworkDue(course: name, after: date)
                agendaService.openHomework(course: name, due: due?.date ?? "", start: due?.start ?? "")
            })
        }
        let restoreTint = UIColor.systemGreen
        if store.occurrenceChanges != nil, result.source != .graduate,
           let date = block.cancelledOccurrence?.date ?? block.date,
           store.calendar?.adjustments.contains(where: { $0.date == date }) != true {
            if let change = block.cancelledOccurrence {
                // A cancelled meeting can be made up straight away: what is
                // saved replaces the cancellation.
                let keys = cancelledKeys(block)
                first.append(ScheduleCourseMenuAction("调整这一次", systemImage: "calendar.badge.clock") {
                    occurrenceEditor = NativeOccurrenceEditorContext(
                        course: block.course, keys: keys, date: change.date,
                        startSlot: block.courseStartSlot, endSlot: block.courseEndSlot, existing: change,
                        original: (block.courseStartSlot, block.courseEndSlot)
                    )
                })
                first.append(ScheduleCourseMenuAction("恢复原安排", systemImage: "arrow.uturn.backward", tint: restoreTint) {
                    restoreOccurrence(keys: keys, date: change.date)
                })
            } else if block.isMovedOccurrence, let from = block.course.occurrenceFrom, let key = block.course.occurrenceKey {
                let keys = movedKeys(key: key, from: from)
                let existing = store.occurrenceChanges?.first { $0.key == key && $0.date == from }
                first.append(ScheduleCourseMenuAction("调整这一次", systemImage: "calendar.badge.clock") {
                    occurrenceEditor = NativeOccurrenceEditorContext(
                        course: block.course, keys: keys, date: from,
                        startSlot: block.courseStartSlot, endSlot: block.courseEndSlot, existing: existing, original: originalSlots(keys: keys, date: from)
                    )
                })
                // Stopping a moved meeting cancels it on the date it was planned for.
                first.append(ScheduleCourseMenuAction("这次停课", systemImage: "calendar.badge.minus", role: .destructive) {
                    changeOccurrence(keys: keys, date: from) { NativeScheduleOccurrenceChange(key: $0, date: from, cancelled: true) }
                })
                first.append(ScheduleCourseMenuAction("恢复原安排", systemImage: "arrow.uturn.backward", tint: restoreTint) {
                    restoreOccurrence(keys: keys, date: from)
                })
            } else {
                let keys = occurrenceKeys(block)
                first.append(ScheduleCourseMenuAction("调整这一次", systemImage: "calendar.badge.clock") {
                    occurrenceEditor = NativeOccurrenceEditorContext(
                        course: block.course, keys: keys, date: date,
                        startSlot: block.courseStartSlot, endSlot: block.courseEndSlot, existing: nil,
                        original: (block.courseStartSlot, block.courseEndSlot)
                    )
                })
                first.append(ScheduleCourseMenuAction("这次停课", systemImage: "calendar.badge.minus", role: .destructive) {
                    changeOccurrence(keys: keys, date: date) { NativeScheduleOccurrenceChange(key: $0, date: date, cancelled: true) }
                })
            }
        } else if let change = block.cancelledOccurrence {
            // Without the edits loaded the cancellation can still be undone.
            first.append(ScheduleCourseMenuAction("恢复原安排", systemImage: "arrow.uturn.backward", tint: restoreTint) {
                restoreOccurrence(keys: cancelledKeys(block), date: change.date)
            })
        }
        var more: [ScheduleCourseMenuAction] = []
        // 这次不显示实时活动, for a meeting still ahead while activities are on.
        if NativeLiveActivityController.shared.isEnabled, let date = block.date, date >= (Self.todayDate ?? ""),
           block.cancelledOccurrence == nil {
            let key = NativeLiveActivityController.skipKey(date: date, course: block.course)
            let skipped = NativeLiveActivityController.shared.skipped.contains(key)
            more.append(ScheduleCourseMenuAction(skipped ? "恢复这次的实时活动" : "这次不显示实时活动",
                                                 systemImage: skipped ? "bell" : "bell.slash") {
                NativeLiveActivityController.shared.setSkipped(key, !skipped)
            })
        }
        if agendaService.available, let date = block.date {
            let start = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil).start(block)
            more.append(ScheduleCourseMenuAction("在这节课加日程", systemImage: "calendar.badge.plus") {
                agendaService.openNew(date: date, start: start)
            })
            let name = block.course.name
            let open = NativeAgendaRules.homework(agendaService.items, course: name).count
            if open > 0 {
                // The course's sheet lists them under 这门课的作业.
                more.append(ScheduleCourseMenuAction("这门课的作业（\(open) 项没交）", systemImage: "checklist") {
                    selectCourse(block, day: day, week: week, result: result)
                })
            }
        }
        return [first, more]
    }

    /// The edit keys a meeting of `block` is saved under: one per row of the
    /// timetable the site merged into it.
    private func occurrenceKeys(_ block: NativeScheduleCourseBlock) -> [String] {
        if !block.course.editKeys.isEmpty { return block.course.editKeys }
        return [nativeCourseEditKey(day: block.day ?? 0, bigSlot: block.bigSlot, course: block.course)]
    }

    private func cancelledKeys(_ block: NativeScheduleCourseBlock) -> [String] {
        Array(Set(occurrenceKeys(block) + [block.cancelledOccurrence?.key].compactMap { $0 }))
    }

    /// The keys of every row moved together with `key` on `from`.
    private func movedKeys(key: String, from: String) -> [String] {
        let changes = store.occurrenceChanges ?? []
        guard let base = changes.first(where: { $0.key == key && $0.date == from }) else { return [key] }
        return changes.filter {
            $0.date == from && ($0.key == key || ($0.toDate == base.toDate && $0.startSlot == base.startSlot
                && $0.endSlot == base.endSlot && $0.location == base.location))
        }.map(\.key)
    }

    /// The course a moved meeting belongs to, as the timetable holds it,
    /// for 编辑整门课 on the meeting.
    private func originalCourse(keys: [String]) -> SelectedCourse? {
        guard let result = store.result else { return nil }
        for cell in result.cells {
            for (index, course) in cell.courses.enumerated() where !Set(course.editKeys).isDisjoint(with: keys)
                || keys.contains(nativeCourseEditKey(day: cell.day, bigSlot: cell.bigSlot, course: course)) {
                let start = course.startSlot ?? cell.bigSlot * 2 - 1
                let block = NativeScheduleCourseBlock(
                    id: "original-\(cell.day)-\(cell.bigSlot)-\(index)-\(course.name)", course: course,
                    bigSlot: cell.bigSlot, startSlot: start, endSlot: course.endSlot ?? max(start, cell.bigSlot * 2), lane: 0
                )
                return SelectedCourse(
                    id: block.id, course: course, day: cell.day, bigSlot: cell.bigSlot,
                    startSlot: block.startSlot, endSlot: block.endSlot, schedule: scheduleText(block, day: cell.day)
                )
            }
        }
        return nil
    }

    /// Where the meeting sat before it was moved, from the course's other weeks.
    private func originalSlots(keys: [String], date: String) -> (Int, Int)? {
        guard let result = store.result else { return nil }
        for cell in result.cells {
            for course in cell.courses where !Set(course.editKeys).isDisjoint(with: keys)
                || keys.contains(nativeCourseEditKey(day: cell.day, bigSlot: cell.bigSlot, course: course)) {
                let start = course.startSlot ?? cell.bigSlot * 2 - 1
                return (start, course.endSlot ?? max(start, cell.bigSlot * 2))
            }
        }
        return nil
    }

    /// The other courses on `date`, for the clash line of 调整这一次.
    private func occurrenceNeighbours(on date: String, excluding context: NativeOccurrenceEditorContext) -> [NativeScheduleCourseBlock] {
        guard let result = store.result, let calendar = store.calendar,
              let week = calendar.weeks.first(where: { $0.days.contains(date) }),
              let index = week.days.firstIndex(of: date) else { return [] }
        return blocks(for: index + 1, week: week.week, result: result).filter { block in
            block.cancelledOccurrence == nil
                && Set(occurrenceKeys(block)).isDisjoint(with: context.keys)
                && !(block.course.occurrenceFrom == context.date && context.keys.contains(block.course.occurrenceKey ?? ""))
        }
    }

    private func changeOccurrence(keys: [String], date: String,
                                  _ change: @escaping (String) -> NativeScheduleOccurrenceChange) {
        Task { @MainActor in
            do { try await store.changeOccurrence(keys: keys, date: date, to: change) }
            catch { occurrenceError = error.localizedDescription }
        }
    }

    private func restoreOccurrence(keys: [String], date: String) {
        guard !date.isEmpty else { return }
        Task { @MainActor in
            do { try await store.changeOccurrence(keys: keys, date: date, to: nil) }
            catch { occurrenceError = error.localizedDescription }
        }
    }

    /// "11月12日 周四".
    private func occurrenceDateText(_ date: String) -> String {
        NativeOccurrenceText.date(date)
    }

    /// The 本次 line of the preview and the quick look: 「11月12日 周四 停课」 for
    /// a cancelled meeting, 「原定 11月12日 周四，仅本次调整」 for a moved one.
    private static func occurrenceRow(_ block: NativeScheduleCourseBlock) -> String? {
        guard block.owner != .partner else { return nil }
        if let date = block.cancelledOccurrence?.date { return "\(NativeOccurrenceText.date(date)) 停课" }
        return block.course.occurrenceFrom.map { "原定 \(NativeOccurrenceText.date($0))，仅本次调整" }
    }

    private func coursePreview(_ block: NativeScheduleCourseBlock) -> some View {
        let course = block.course
        let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        let slots = block.courseStartSlot == block.courseEndSlot
            ? "第 \(block.courseStartSlot) 节" : "第 \(block.courseStartSlot)–\(block.courseEndSlot) 节"
        let when = [block.date.map(occurrenceDateText), slots, "\(status.start(block))–\(status.end(block))"]
            .compactMap { $0 }.joined(separator: " · ")
        // The quick look's rows in the quick look's order, so the two list the same facts.
        var rows: [(symbol: String, label: String, text: String)] = []
        if let note = Self.occurrenceRow(block) { rows.append(("calendar.badge.clock", "本次", note)) }
        if let location = ScheduleStyleTime.location(course.location) { rows.append(("mappin.and.ellipse", "教室", location)) }
        if let teacher = course.teacher?.trimmedNonEmpty { rows.append(("person", "老师", teacher)) }
        if !course.weeks.isEmpty, !block.isMovedOccurrence { rows.append(("calendar", "周次", course.weeks)) }
        if let note = course.editableNote { rows.append(("text.alignleft", "备注", note)) }
        return ScheduleCoursePreviewCard(
            title: course.name,
            tint: NativeScheduleThemeColor.accent(for: course.name, palette: preferences.palette, scheme: colorScheme),
            palette: preferences.palette,
            time: when,
            owner: block.owner == .partner ? coupleLayer?.ownerTitle : nil,
            cancelled: block.cancelledOccurrence != nil,
            rows: rows
        )
    }

    /// "周三 · 第 5–6 节 · 13:30–15:10"
    private func scheduleText(_ block: NativeScheduleCourseBlock, day: Int) -> String {
        let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        let slots = block.startSlot == block.endSlot
            ? "第 \(block.startSlot) 节" : "第 \(block.startSlot)–\(block.endSlot) 节"
        // A course on its own time shows that time, not the periods it is drawn on.
        let ownTime = NativeCourseTime(start: block.course.customStartTime, end: block.course.customEndTime) != nil
        return [ScheduleStyleTime.weekday(day), ownTime ? nil : slots, "\(status.start(block))–\(status.end(block))"]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    private func dayGrid(_ result: NativeScheduleResult) -> some View {
        // The pager runs to the edges of the window and each page keeps the
        // content inset itself, as the week grid does: a card and its shadow
        // slide from edge to edge instead of being cut 16pt short of it.
        // Beside the side column the pager stays inside its own column.
        let pageInset = sideColumnWidth == nil ? Self.contentInset : 0
        return VStack(alignment: .leading, spacing: 8) {
            GeometryReader { proxy in
                let columnWidth = max(220, proxy.size.width - 2 * pageInset - Self.slotAxisWidth - Self.columnGap)
                dayPager(result: result, width: proxy.size.width) { page in
                    if let pair = coupleDay(page, result: result) {
                        // Bound to a partner, every style shows the day as two columns.
                        coupleDayPage(pair, page: page, result: result)
                            .padding(.vertical, styledDayInset)
                            .padding(.bottom, Self.styledDayBottomInset)
                            .padding(.horizontal, Self.contentInset + pageInset)
                            .frame(width: proxy.size.width, height: dayGridHeight(result), alignment: .top)
                    } else if style == .classic {
                        scheduleRows(
                            result: result,
                            week: page.week.flatMap(Int.init),
                            days: [page.day],
                            columnWidth: columnWidth,
                            compactCards: preferences.density == "compact",
                            rowHeight: dayRowHeight,
                            showsDateHeader: false
                        )
                        // TabView's page container can clip content that starts
                        // exactly on its top edge during the native page
                        // transition. Keep a small, day-only breathing room so
                        // the first course card is never cut by that edge.
                        .padding(.top, Self.dayGridTopInset)
                        .padding(.horizontal, pageInset)
                        .frame(width: proxy.size.width, alignment: .leading)
                    } else {
                        styledDay(result: result, week: page.week.flatMap(Int.init), day: page.day)
                            .padding(.vertical, styledDayInset)
                            .padding(.bottom, Self.styledDayBottomInset)
                            .padding(.horizontal, pageInset)
                            .frame(width: proxy.size.width, height: dayGridHeight(result), alignment: .top)
                    }
                }
            }
            .frame(height: dayGridHeight(result))
            .onGeometryChange(for: CGFloat.self) {
                $0.frame(in: .named(Self.contentSpace)).minY.rounded()
            } action: { dayPagerTop = $0 }
        }
        .padding(.horizontal, -pageInset)
    }

    /// The day pager has a fixed cross axis. It takes the height of the day on
    /// screen, and at least what is left of the window: a longer day swiped in
    /// is then cut off no higher than the bottom of the screen, and a shorter
    /// one leaves nothing blank to scroll into. Its neighbours are held at the
    /// top meanwhile (`ScheduleDayPageLift`).
    private func dayGridHeight(_ result: NativeScheduleResult) -> CGFloat {
        guard let fill = dayPagerFill else { return tallestDayGridHeight(result) }
        return max(dayPageHeight(NativeScheduleDayPage(week: store.selectedWeek.nilIfEmpty, day: selectedDay), result: result), fill)
    }

    /// What is left of the window under the top of the day pager; nil where
    /// the pager does not lead the page (beside a side column, in a preview)
    /// or before the window is measured.
    private var dayPagerFill: CGFloat? {
        guard sideColumnWidth == nil, !isBackgroundPreview, viewport.height > 0, dayPagerTop > 0 else { return nil }
        let fill = viewport.height - viewportBottomInset - dayPagerTop - 8
        return fill > 120 ? fill.rounded(.down) : nil
    }

    /// The tallest of the pages the pager can show: the day on screen, the
    /// one on either side, and the day a slide is heading for.
    private func tallestDayGridHeight(_ result: NativeScheduleResult) -> CGFloat {
        [
            adjacentDayPage(-1, result: result),
            NativeScheduleDayPage(week: store.selectedWeek.nilIfEmpty, day: selectedDay),
            adjacentDayPage(1, result: result),
            dayJump?.page,
        ].compactMap { $0 }.map { dayPageHeight($0, result: result) }.max() ?? 0
    }

    /// One day's own height in the pager.
    private func dayPageHeight(_ page: NativeScheduleDayPage, result: NativeScheduleResult) -> CGFloat {
        if coupleDay(page, result: result) != nil {
            return ScheduleCoupleDayView.height() + 2 * styledDayInset + Self.styledDayBottomInset
        }
        guard style != .classic else {
            return Self.scheduleGridHeight(
                rowHeight: dayRowHeight,
                includesDateHeader: false,
                topInset: Self.dayGridTopInset
            )
        }
        return ScheduleStyledDayView.height(
            style: style,
            blocks: blocks(for: page.day, week: page.week.flatMap(Int.init), result: result),
            clocks: ScheduleSlot.all,
            slotCount: ScheduleSlot.all.count,
            cardHeight: styledDayCardHeight,
            agendaCount: timelineAgenda(page, result: result).count
        ) + 2 * styledDayInset + Self.styledDayBottomInset
    }

    /// The 日程 with a time that a day page lists among its classes, in clock
    /// order: the minimal timeline does, on the user's own timetable. Not
    /// beside the side column of a wide window, which lists the day's 日程
    /// already, and not on the two-column couple day. Everything else stays
    /// in the list above the day, finished ones too: they leave the
    /// timeline, as NapTable's completed notes do, but stay where the tick
    /// can be undone.
    private func timelineAgenda(_ page: NativeScheduleDayPage, result: NativeScheduleResult) -> [NativeAgendaOccurrence] {
        guard style == .minimal, !isReadOnly, sideColumnWidth == nil, coupleDay(page, result: result) == nil else { return [] }
        let date = rawDayDate(page.day, week: page.week.flatMap(Int.init), result: result)
        return agendaService.on(date).filter { !$0.done && NativeAgendaRules.minutes($0.item.start) != nil }
    }

    /// The user's and the partner's courses of a day page; nil while the
    /// couple timetable is off, or when neither has a class that day, which
    /// keeps the style's own empty day.
    private func coupleDay(_ page: NativeScheduleDayPage, result: NativeScheduleResult)
        -> (layer: NativeCoupleLayer, mine: [NativeScheduleCourseBlock], theirs: [NativeScheduleCourseBlock])? {
        guard let layer = coupleLayer else { return nil }
        let week = page.week.flatMap(Int.init)
        let mine = blocks(for: page.day, week: week, result: result)
        let theirs = (Self.partnerBlocks(on: rawDayDate(page.day, week: week, result: result), layer: layer) ?? []).map {
            var block = $0
            block.owner = .partner
            return block
        }
        return mine.isEmpty && theirs.isEmpty ? nil : (layer, mine, theirs)
    }

    private func coupleDayPage(
        _ pair: (layer: NativeCoupleLayer, mine: [NativeScheduleCourseBlock], theirs: [NativeScheduleCourseBlock]),
        page: NativeScheduleDayPage, result: NativeScheduleResult
    ) -> some View {
        let week = page.week.flatMap(Int.init)
        let isToday = dayIsToday(page.day, week: week, result: result)
        let source = ScheduleDayPageSource(storeID: ObjectIdentifier(store), result: result, week: week,
                                           date: rawDayDate(page.day, week: week, result: result))
        // Equatable: sliding to another day does not lay these columns out again.
        func view(_ now: Date?) -> some View {
            ScheduleCoupleDayContent(source: source, view: ScheduleCoupleDayView(
                layer: pair.layer, mine: pair.mine, theirs: pair.theirs,
                nowMinutes: preferences.showNowIndicator ? now.map { ScheduleStyleTime.minutes($0) } : nil,
                showLocation: preferences.showLocation,
                onCourseSelected: { block in selectCourse(block, day: page.day, week: week, result: result) },
                onEmptySlot: { slot in
                    let effective = effectiveSlot(day: page.day, week: week, result: result)
                    presentAddCourse(day: effective.day, week: effective.week, startSlot: slot,
                                     date: rawDayDate(page.day, week: week, result: result))
                }
            ))
            .equatable()
        }
        return Group {
            if isToday {
                ScheduleMinuteTimeline { context in view(context.date) }
            } else {
                view(nil)
            }
        }
    }

    /// The minimal timeline's cards are a touch taller than the rows of the
    /// other styles, as in NapTable; the compact density scales any of them down.
    private var styledDayCardHeight: CGFloat {
        timelineCardHeight * (style == .minimal ? 1.05 : 1) * (preferences.density == "compact" ? 0.9 : 1)
    }

    /// Room above and below a styled day page, so the pager does not clip a
    /// pressed card, its shadow or the first row's rule: NapTable's 16pt,
    /// and a little more once the cards have grown with the text size.
    private var styledDayInset: CGFloat {
        max(16, styledDayCardHeight * 0.02 + 8)
    }

    /// The height a rest card is centred in: what is left of the window under
    /// the day strip, less the page's own insets. 0 where the pager does not
    /// lead the page, and the card keeps its own height.
    private var styledDayEmptyHeight: CGFloat {
        guard let fill = dayPagerFill else { return 0 }
        return max(0, fill - 2 * styledDayInset - Self.styledDayBottomInset)
    }

    /// The day view of every style except classic. Today refreshes each minute
    /// so the in-class and next-up states stay current.
    private func styledDay(result: NativeScheduleResult, week: Int?, day: Int) -> some View {
        let date = rawDayDate(day, week: week, result: result)
        let isToday = dayIsToday(day, week: week, result: result)
        let adjustment = adjustment(day: day, week: week, result: result)
        let agenda = timelineAgenda(NativeScheduleDayPage(week: week.map(String.init), day: day), result: result)
        let source = ScheduleDayPageSource(storeID: ObjectIdentifier(store), result: result, week: week, date: date)
        // The Sunday shown ahead of the first week belongs to no teaching week.
        let outsideTerm = date.map { date in
            !(store.calendar?.weeks.contains { $0.days.contains(date) } ?? true)
        } ?? false
        // Equatable: a day's cards are not built again while the strip's mark
        // moves, a page slides or another day's minute passes.
        func view(_ now: Date?) -> some View {
            ScheduleStyledDayContent(source: source, view: ScheduleStyledDayView(
                day: day,
                blocks: blocks(for: day, week: week, result: result),
                nowMinutes: preferences.showNowIndicator ? now.map { ScheduleStyleTime.minutes($0) } : nil,
                completedBeforeMinutes: date.flatMap { date in
                    guard let today = Self.todayDate else { return nil }
                    if date < today { return 24 * 60 }
                    return date == today ? ScheduleStyleTime.minutes(now ?? .now) : nil
                },
                cardHeight: styledDayCardHeight,
                emptyNote: adjustment.map(adjustmentDetail),
                holidayGreeting: debugHolidayGreeting ?? date.flatMap { ChineseCalendarInfo.restGreeting(forDate: $0) },
                outsideTerm: outsideTerm,
                emptyHeight: styledDayEmptyHeight,
                showLocation: preferences.showLocation,
                showTeacher: preferences.showTeacher,
                agenda: agenda,
                onAgendaOpen: { agendaService.open($0) },
                onAgendaToggle: { agendaService.toggle($0) },
                onCourseSelected: { block in selectCourse(block, day: day, week: week, result: result) },
                onEmptySlot: { slot in
                    let effective = effectiveSlot(day: day, week: week, result: result)
                    presentAddCourse(day: effective.day, week: effective.week, startSlot: slot,
                                     date: rawDayDate(day, week: week, result: result))
                }
            ))
            .equatable()
        }
        return Group {
            if isToday {
                ScheduleMinuteTimeline { context in view(context.date) }
            } else {
                view(nil)
            }
        }
    }

    /// The week row height the user chose in the display settings.
    private var baseWeekRowHeight: CGFloat {
        (preferences.density == "compact" ? 40 : NativeScheduleDayColumn.slotHeight)
            * CGFloat(NativeSchedulePreferences.normalizedRowHeight(preferences.rowHeight) / 100)
    }

    /// In a window tall enough to leave room under the last period, the rows
    /// share that room so the week fills the screen, as NapTable's do on every
    /// device. Never shorter than the chosen height (密度 and 行高 still set
    /// the floor): a grid already taller than the window scrolls as before.
    private var weekRowHeight: CGFloat {
        let base = baseWeekRowHeight
        guard viewport.height > 0, !isBackgroundPreview else { return base }
        // A phone keeps its tab bar and the clear space under the panel; an
        // iPad's stretched grid runs down to the scroll padding.
        let available = fillsViewport
            ? viewport.height - Self.scrollPadding - bannerAllowance
            : viewport.height - viewportBottomInset - Self.scrollPadding - weekBottomSpacing - bannerAllowance
        let zero = weekSurfaceHeight(rowHeight: 0) + coupleSplitHintAllowance
        return SchedulePadLayout.stretchedRowHeight(
            base: base, available: available,
            fixed: zero, perRow: weekSurfaceHeight(rowHeight: 1) - zero
        )
    }

    private var baseDayRowHeight: CGFloat {
        preferences.density == "compact" ? 37 : NativeScheduleDayColumn.daySlotHeight
    }

    /// The classic day view's rows fill the window the same way, once the
    /// day's 日程 have moved to the side column and no longer sit above it.
    private var dayRowHeight: CGFloat {
        let base = baseDayRowHeight
        guard fillsViewport, sideColumnWidth != nil else { return base }
        let zero = Self.scheduleGridHeight(rowHeight: 0, includesDateHeader: false, topInset: Self.dayGridTopInset)
        let one = Self.scheduleGridHeight(rowHeight: 1, includesDateHeader: false, topInset: Self.dayGridTopInset)
        return SchedulePadLayout.stretchedRowHeight(
            base: base, available: viewport.height - Self.scrollPadding - bannerAllowance - dayNoticeAllowance,
            fixed: zero, perRow: one - zero
        )
    }

    /// Clear space under the week panel, above the tab bar. NapTable keeps
    /// 24pt there; the pager's frame already ends 2pt below the panel. A window
    /// whose rows stretch to fill it (an iPad) keeps only the scroll padding,
    /// which `weekRowHeight` has taken out of what the rows share.
    private var weekBottomSpacing: CGFloat {
        viewMode == .week && store.result != nil && !fillsViewport ? 22 : 0
    }

    /// The iPad layout: windows regular both ways and measured. Their grids
    /// run down to the scroll padding, and the day and month stretch too.
    private var fillsViewport: Bool {
        horizontalSizeClass == .regular && verticalSizeClass == .regular && viewport.height > 0 && !isBackgroundPreview
    }

    /// The width of the column beside the day view; nil on a phone-sized window.
    private var sideColumnWidth: CGFloat? {
        guard horizontalSizeClass == .regular, !isBackgroundPreview else { return nil }
        return SchedulePadLayout.sideColumnWidth(contentWidth: viewport.width - 2 * Self.contentInset)
    }

    /// The width of 当天安排 beside the month; nil when it stays underneath.
    private var monthSideColumnWidth: CGFloat? {
        guard horizontalSizeClass == .regular, !isBackgroundPreview else { return nil }
        return SchedulePadLayout.monthSideColumnWidth(contentWidth: viewport.width - 2 * Self.contentInset)
    }

    /// What the month's rows share on an iPad: the window, less 当天安排 when
    /// that sits underneath (its title and about three classes). Nil on a phone.
    private func monthAvailableHeight(beside: Bool) -> CGFloat? {
        guard fillsViewport else { return nil }
        return viewport.height - Self.scrollPadding - bannerAllowance - (beside ? 0 : 272)
    }

    /// The one-time split hint above the 情侣/叠加 strip, and the stack's 16pt under it.
    private var coupleSplitHintAllowance: CGFloat {
        coupleSplitHintHeight > 0 && viewMode == .week && overlayIsOn && !mergesOverlay ? coupleSplitHintHeight + 16 : 0
    }

    /// The sign-in-again banner above the grid takes its room first.
    private var bannerAllowance: CGFloat {
        guard store.result != nil else { return 0 }
        return isUnauthorized ? 76 : 0
    }

    /// The make-up or holiday note above the day view.
    private var dayNoticeAllowance: CGFloat {
        guard viewMode == .day, let result = store.result,
              adjustment(day: selectedDay, week: weekNumber(store.selectedWeek), result: result) != nil else { return 0 }
        return 52
    }

    /// The week view's height at a given row height: the grid, or the
    /// two-columns-a-day strip while somebody's timetable is laid on top.
    private func weekSurfaceHeight(rowHeight: CGFloat) -> CGFloat {
        overlayIsOn && !mergesOverlay ? overlayStripMetrics(rowHeight: rowHeight).height : weekGridHeight(rowHeight: rowHeight)
    }

    /// Whether the week view is drawn as the overlay strip (`coupleLayer`).
    private var overlayIsOn: Bool {
        !isReadOnly && (overlayShared != nil || couple.layer != nil)
    }

    private var visibleDays: [Int] {
        guard let result = store.result else { return preferences.visibleDays(adjustedDays: []) }
        return visibleDays(week: weekNumber(store.selectedWeek), result: result)
    }

    private func visibleDays(week: Int?, result: NativeScheduleResult) -> [Int] {
        // With weekends hidden, a weekend day still shows when it is a make-up
        // or holiday date, or when it has a course or a 日程 still open: hiding
        // it would hide them.
        let adjustedDays = Set((6...7).filter {
            adjustment(day: $0, week: week, result: result) != nil
                || !blocks(for: $0, week: week, result: result).isEmpty
                || hasOpenAgenda(day: $0, week: week, result: result)
                || partnerHasCourse(day: $0, week: week, result: result)
        })
        return preferences.visibleDays(adjustedDays: adjustedDays)
    }

    /// Daily mode uses the same native page controller as the weekly pager. A
    /// page is one day; crossing Sunday/Monday commits the adjacent week after
    /// the system animation has carried the page off screen.
    private func dayPager<Page: View>(
        result: NativeScheduleResult,
        width: CGFloat,
        @ViewBuilder page: @escaping (NativeScheduleDayPage) -> Page
    ) -> some View {
        // While a jump slides, the page on that side is its destination.
        let previous = dayJump?.direction == -1 ? dayJump?.page : adjacentDayPage(-1, result: result)
        let current = NativeScheduleDayPage(week: store.selectedWeek.nilIfEmpty, day: selectedDay)
        let next = dayJump?.direction == 1 ? dayJump?.page : adjacentDayPage(1, result: result)
        return TabView(selection: $dayPageSelection) {
            dayPagerPage(id: 0, value: previous, width: width, page: page)
            dayPagerPage(id: 1, value: current, width: width, page: page)
            dayPagerPage(id: 2, value: next, width: width, page: page)
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .frame(width: width, alignment: .leading)
        .clipped()
        // The destination takes its place off screen as it is, whatever
        // animation the strip's mark moves with.
        .transaction(value: dayJump) { $0.animation = nil }
        .onAppear { dayPageSelection = 1 }
        .onChange(of: dayPageSelection) { _, selection in
            handleDayPageSelection(selection, result: result)
        }
    }

    @ViewBuilder
    private func dayPagerPage<Page: View>(
        id: Int,
        value: NativeScheduleDayPage?,
        width: CGFloat,
        @ViewBuilder page: @escaping (NativeScheduleDayPage) -> Page
    ) -> some View {
        Group {
            if let value {
                page(value)
                    .frame(width: width, alignment: .leading)
                    .frame(maxHeight: .infinity, alignment: .top)
                    .modifier(ScheduleDayPageLift(offset: scrollOffset, lifted: id != 1))
            } else {
                Color.clear
                    .frame(
                        width: width,
                        height: Self.scheduleGridHeight(
                            rowHeight: dayRowHeight,
                            includesDateHeader: false,
                            topInset: Self.dayGridTopInset
                        )
                    )
            }
        }
        .tag(id)
        .accessibilityHidden(id != 1)
    }

    /// The system page style owns the horizontal pan, rubber-banding and
    /// velocity curve. Only the semantic selection is committed here, after a
    /// short delay that lets the native page finish its visible transition.
    private func weekPager<Page: View>(
        result: NativeScheduleResult,
        width: CGFloat,
        @ViewBuilder page: @escaping (Int?) -> Page
    ) -> some View {
        // While a jump slides, the page on that side is its destination.
        let previous = (weekJump?.direction == -1 ? weekJump?.value : adjacentWeekValue(-1, result: result)).flatMap(weekNumber)
        let current = weekNumber(store.selectedWeek)
        let next = (weekJump?.direction == 1 ? weekJump?.value : adjacentWeekValue(1, result: result)).flatMap(weekNumber)
        return TabView(selection: $weekPageSelection) {
            weekPagerPage(id: 0, value: previous, width: width, page: page)
            weekPagerPage(id: 1, value: current, width: width, page: page)
            weekPagerPage(id: 2, value: next, width: width, page: page)
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .frame(width: width, alignment: .leading)
        .clipped()
        .onAppear { weekPageSelection = 1 }
        .onChange(of: weekPageSelection) { _, selection in
            handleWeekPageSelection(selection, result: result)
        }
    }

    @ViewBuilder
    private func weekPagerPage<Page: View>(
        id: Int,
        value: Int?,
        width: CGFloat,
        @ViewBuilder page: @escaping (Int?) -> Page
    ) -> some View {
        Group {
            if let value {
                page(value)
                    .frame(width: width, alignment: .leading)
            } else {
                Color.clear
                    .frame(width: width, height: Self.scheduleGridHeight(rowHeight: weekRowHeight))
            }
        }
        .tag(id)
        .accessibilityHidden(id != 1)
    }

    private func handleWeekPageSelection(_ selection: Int, result: NativeScheduleResult) {
        guard selection != 1, !weekPaging, courseEditorPresentation == nil else { return }
        let direction = selection == 2 ? 1 : -1
        let jump = weekJump?.direction == direction ? weekJump : nil
        guard let target = jump?.value ?? adjacentWeekValue(direction, result: result) else {
            resetPagerSelections()
            return
        }
        weekPaging = true
        weekTransitionToken &+= 1
        let token = weekTransitionToken
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: jump == nil ? 300_000_000 : 360_000_000)
            guard !Task.isCancelled, token == weekTransitionToken else { return }
            store.commitWeekSelection(target)
            var transaction = Transaction()
            transaction.disablesAnimations = true
            withTransaction(transaction) {
                weekPageSelection = 1
                weekPaging = false
                weekJump = nil
            }
        }
    }

    /// A jump over several weeks (回到本周, the week picker) slides like a page
    /// turn, 0.35 s, from the side the week lies on: the page beside the one
    /// on screen becomes the destination for the length of the slide. The
    /// vertical position is the page's own and stays. False where there is no
    /// week grid to slide, and the caller loads the week as before.
    private func slideToWeek(_ target: String, result: NativeScheduleResult, after delay: Duration = .milliseconds(30)) -> Bool {
        guard viewMode == .week, coupleLayer == nil || mergesOverlay, !reduceMotion, !weekPaging, weekJump == nil,
              target != store.selectedWeek, weekNumber(target) != nil,
              let currentIndex = result.weeks.firstIndex(where: { $0.value == store.selectedWeek }),
              let targetIndex = result.weeks.firstIndex(where: { $0.value == target }) else { return false }
        let jump = NativeScheduleWeekJump(value: target, direction: targetIndex > currentIndex ? 1 : -1)
        weekJump = jump
        Task { @MainActor in
            // The destination has to be in the pager before it starts to move.
            try? await Task.sleep(for: delay)
            guard weekJump == jump, !weekPaging, viewMode == .week else {
                if weekJump == jump { weekJump = nil }
                return
            }
            withAnimation(.easeInOut(duration: 0.35)) {
                weekPageSelection = jump.direction > 0 ? 2 : 0
            }
        }
        return true
    }

    private func handleDayPageSelection(_ selection: Int, result: NativeScheduleResult) {
        guard selection != 1, !dayPaging, courseEditorPresentation == nil else { return }
        let direction = selection == 2 ? 1 : -1
        let jump = dayJump?.direction == direction ? dayJump : nil
        guard let target = jump?.page ?? adjacentDayPage(direction, result: result) else {
            resetPagerSelections()
            return
        }
        dayPaging = true
        dayTransitionToken &+= 1
        let token = dayTransitionToken
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: jump?.isAdjacent == false ? 360_000_000 : 300_000_000)
            guard !Task.isCancelled, token == dayTransitionToken else { return }
            if let week = target.week, week != store.selectedWeek {
                store.commitWeekSelection(week)
            }
            var transaction = Transaction()
            transaction.disablesAnimations = true
            withTransaction(transaction) {
                selectedDay = target.day
                if let date = rawDayDate(target.day, week: target.week.flatMap(Int.init), result: result) {
                    selectedMonthDate = date
                    monthAnchor = date
                }
                dayPageSelection = 1
                dayPaging = false
                dayJump = nil
                // The day that came in was shown from its top; it stays there.
                scrollResetToken &+= 1
            }
        }
    }

    /// A day picked without a swipe (a date in the strip, 今) slides in like
    /// a page turn, from the side it lies on: the page beside the one on
    /// screen becomes the destination for the length of the slide, so a jump
    /// over several days does not pass through the ones between. 0.3 s to
    /// the next day and 0.35 s for a jump, as in NapTable. False where there
    /// is no slide (another view, Reduce Motion, a page already moving), and
    /// the caller changes the day at once.
    private func slideToDay(_ target: NativeScheduleDayPage, result: NativeScheduleResult) -> Bool {
        guard viewMode == .day, !reduceMotion, !dayPaging, dayJump == nil, dayPageSelection == 1,
              courseEditorPresentation == nil,
              let currentIndex = result.weeks.firstIndex(where: { $0.value == store.selectedWeek }),
              let targetIndex = result.weeks.firstIndex(where: { $0.value == target.week ?? store.selectedWeek })
        else { return false }
        let direction = targetIndex != currentIndex
            ? (targetIndex > currentIndex ? 1 : -1)
            : (target.day - selectedDay).signum()
        guard direction != 0 else { return false }
        let page = NativeScheduleDayPage(week: result.weeks[targetIndex].value, day: target.day)
        let jump = NativeScheduleDayJump(page: page, direction: direction,
                                         isAdjacent: adjacentDayPage(direction, result: result) == page)
        // The strip marks the day now; the page follows.
        withAnimation(.snappy(duration: 0.2)) { dayJump = jump }
        Task { @MainActor in
            // The destination has to be in the pager before it starts to move.
            try? await Task.sleep(for: .milliseconds(30))
            guard dayJump == jump, !dayPaging, dayPageSelection == 1, viewMode == .day,
                  courseEditorPresentation == nil else {
                if dayJump == jump { dayJump = nil }
                return
            }
            withAnimation(.easeInOut(duration: jump.isAdjacent ? 0.3 : 0.35)) {
                dayPageSelection = direction > 0 ? 2 : 0
            }
        }
        return true
    }

    private func resetPagerSelections() {
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            weekPageSelection = 1
            dayPageSelection = 1
            weekJump = nil
            dayJump = nil
        }
    }

    /// `columns` picks which of the week's `days` to draw (all by default).
    private func scheduleRows(
        result: NativeScheduleResult,
        week: Int?,
        days: [Int],
        columns: Range<Int>? = nil,
        columnWidth: CGFloat,
        compactCards: Bool,
        rowHeight: CGFloat = NativeScheduleDayColumn.slotHeight,
        showsDateHeader: Bool = true,
        showsNow: Bool = true
    ) -> some View {
        let shownDays = columns.map { Array(days[$0]) } ?? days
        let todayIndex = showsNow && preferences.showNowIndicator
            ? shownDays.firstIndex { dayIsToday($0, week: columnWeek($0, week: week, days: days), result: result) } : nil
        // The period times can be hidden in the week view; the day view keeps them.
        let showsSlotTime = days.count == 1 || !showsNow || preferences.showSlotTime
        return HStack(alignment: .top, spacing: Self.columnGap) {
            slotAxis(rowHeight: rowHeight, showsHeader: showsDateHeader, showsTime: showsSlotTime)

            ForEach(shownDays, id: \.self) { day in
                // With Sunday first, the Sunday column belongs to the week before.
                let dayWeek = columnWeek(day, week: week, days: days)
                let effective = effectiveSlot(day: day, week: dayWeek, result: result)
                let shown = columnBlocks(for: day, week: week, days: days, result: result, couple: days.count > 1)
                let clashes = days.count > 1 ? coupleClashes(for: day, week: week, days: days, result: result) : []
                NativeScheduleDayColumn(
                    day: day,
                    dateText: dayDate(day, week: dayWeek, result: result),
                    isToday: dayIsToday(day, week: dayWeek, result: result),
                    adjustment: adjustment(day: day, week: dayWeek, result: result),
                    columnWidth: columnWidth,
                    rowHeight: rowHeight,
                    compactCards: compactCards,
                    showsDateHeader: showsDateHeader,
                    blocks: shown,
                    palette: preferences.palette,
                    showLocation: preferences.showLocation,
                    showTeacher: preferences.showTeacher,
                    showPeriod: preferences.showPeriod,
                    showWeeks: preferences.showWeeks,
                    onCourseSelected: { block in
                        // A cell tap can arrive in the same run loop as a
                        // neighbouring empty-slot gesture. Selecting a real
                        // course always presents that course.
                        selectCourse(block, day: day, week: dayWeek, result: result)
                    },
                    onEmptySlot: { slot in
                        guard dayWeek == week || hasCalendarWeek(dayWeek) else { return }
                        presentAddCourse(day: effective.day, week: effective.week, startSlot: slot,
                                         date: rawDayDate(day, week: dayWeek, result: result))
                    },
                    offWeekBlocks: days.count > 1 && showsNow
                        ? offWeekBlocks(for: day, week: dayWeek, result: result, taken: shown + clashes) : [],
                    coupleClashes: clashes,
                    // The day view lists its 日程 above the grid instead.
                    agendaDate: days.count > 1 && showsNow ? rawDayDate(day, week: dayWeek, result: result) : nil
                )
            }
        }
        .overlay(alignment: .topLeading) {
            if let todayIndex {
                // The current time, refreshed each minute: a line across today's
                // column. The axis keeps to the periods' own times.
                ScheduleMinuteTimeline { context in
                    let minutes = ScheduleStyleTime.minutes(context.date)
                    let headerHeight = showsDateHeader ? NativeScheduleDayColumn.dateHeaderHeight : 0
                    if let y = ScheduleStyledWeekRows.nowOffset(minutes, rows: ScheduleSlot.all, rowHeight: rowHeight) {
                        ZStack(alignment: .topLeading) {
                            // The day view's single wide card carries its title
                            // where the line would run, so only the week draws it.
                            if days.count > 1 {
                                ScheduleNowLine(width: columnWidth)
                                    .offset(x: Self.slotAxisWidth + Self.columnGap
                                                + CGFloat(todayIndex) * (columnWidth + Self.columnGap),
                                            y: headerHeight + y)
                            } else {
                                ScheduleNowBadge(minutes: minutes)
                                    .frame(width: Self.slotAxisWidth)
                                    .offset(y: headerHeight + y - ScheduleNowBadge.height / 2)
                            }
                        }
                    }
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        }
        .padding(.bottom, 4)
    }

    private func slotAxis(
        rowHeight: CGFloat = NativeScheduleDayColumn.slotHeight,
        showsHeader: Bool = true,
        header: String = "节次",
        showsTime: Bool = true
    ) -> some View {
        VStack(spacing: 0) {
            if showsHeader {
                Text(header)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(NativeScheduleThemeColor.secondary(colorScheme))
                    .frame(width: Self.slotAxisWidth, height: NativeScheduleDayColumn.dateHeaderHeight)
            }

            VStack(spacing: NativeScheduleDayColumn.slotGap) {
                ForEach(ScheduleSlot.all, id: \.number) { slot in
                    VStack(spacing: 2) {
                        Text("\(slot.number)")
                            .font(.system(size: 13, weight: .bold).monospacedDigit())
                            .foregroundStyle(NativeScheduleThemeColor.primary(colorScheme))
                        // The number and both times need about 42pt. A row
                        // set shorter than that keeps the start time, and a
                        // very short one the number alone, rather than
                        // letting the labels run into each other.
                        if showsTime, rowHeight >= 27 {
                            Text(slot.start)
                                .font(.system(size: 9).monospacedDigit())
                                .foregroundStyle(NativeScheduleThemeColor.secondary(colorScheme))
                            if rowHeight >= 42 {
                                Text(slot.end)
                                    .font(.system(size: 9).monospacedDigit())
                                    .foregroundStyle(NativeScheduleThemeColor.secondary(colorScheme))
                            }
                        }
                    }
                    .frame(width: Self.slotAxisWidth, height: rowHeight)

                }
            }
        }
        .background {
            if preferences.backgroundImage(dark: colorScheme == .dark) != nil {
                NativeScheduleBackgroundSurface()
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private var loadingState: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("课表").font(.title2.bold())
                Spacer()
                ProgressView().controlSize(.small)
                Text("正在同步课表").font(.caption).foregroundStyle(.secondary)
            }
            .frame(minHeight: 34)

            Text("课程安排加载后会显示在这里")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, minHeight: 42)

            GeometryReader { proxy in
                HStack(alignment: .top, spacing: 0) {
                    slotAxis()
                    ForEach(1...7, id: \.self) { day in
                        NativeScheduleDayColumn(
                            day: day,
                            dateText: nil,
                            isToday: day == Self.chinaWeekday,
                            columnWidth: max(1, (proxy.size.width - Self.slotAxisWidth) / 7),
                            rowHeight: NativeScheduleDayColumn.slotHeight,
                            compactCards: true,
                            showsDateHeader: true,
                            blocks: [],
                            onCourseSelected: { _ in },
                            onEmptySlot: { _ in }
                        )
                    }
                }
            }
            .frame(height: Self.scheduleGridHeight())
            .accessibilityHidden(true)
        }
    }

    private var authorizationBanner: some View {
        HStack(alignment: .center, spacing: 8) {
            Image(systemName: "lock")
                .foregroundStyle(.orange)
            Text(errorMessage ?? "教务授权已失效，课表可能不是最新的")
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(2)
            Spacer(minLength: 8)
            Button("去登录", action: onLogin)
                .font(.caption.weight(.semibold))
                .buttonStyle(.plain)
                .foregroundStyle(Color.cpuBrand)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(Color.orange.opacity(0.1))
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private var authorizationState: some View {
        StateCard(
            systemImage: "lock",
            title: "需要教务授权",
            message: "登录教务后，原生课表才能读取课程安排",
            actionTitle: "去登录",
            action: onLogin,
            showsProgress: false
        )
    }

    private func errorState(_ message: String) -> some View {
        StateCard(
            systemImage: "exclamationmark.triangle",
            title: "课表读取失败",
            message: message,
            actionTitle: "重试",
            action: refresh,
            showsProgress: false
        )
    }

    private var weekPicker: some View {
        NavigationStack {
            ScrollView {
                if let result = store.result, !result.weeks.isEmpty {
                    // NapTable's adaptive columns: as many 54pt weeks as fit.
                    LazyVGrid(
                        columns: [GridItem(.adaptive(minimum: weekChoiceWidth), spacing: 8)],
                        spacing: 8
                    ) {
                        ForEach(result.weeks, id: \.value) { week in
                            let isSelected = week.value == store.selectedWeek
                            let isCurrent = Int(week.value) == store.calendar?.currentWeek
                            Button {
                                weekPickerPresented = false
                                // The sheet leaves first, then the week slides in.
                                if !slideToWeek(week.value, result: result, after: .milliseconds(260)) {
                                    Task { await store.selectWeek(week.value) }
                                }
                            } label: {
                                // The palette's theme colour marks the picked and
                                // the current week, as in NapTable.
                                Text(week.value)
                                    .font(.subheadline.weight(.medium))
                                    .padding(.vertical, 6)
                                    .frame(maxWidth: .infinity, minHeight: 44)
                                    .foregroundStyle(isSelected ? AnyShapeStyle(.themeOnFill)
                                                     : (isCurrent ? AnyShapeStyle(.themeText) : AnyShapeStyle(.primary)))
                                    .background {
                                        if isSelected {
                                            RoundedRectangle(cornerRadius: 10, style: .continuous).fill(.themeFill)
                                        } else {
                                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                                .fill(Color(uiColor: .secondarySystemGroupedBackground))
                                        }
                                    }
                                    .overlay {
                                        if isCurrent && !isSelected {
                                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                                .strokeBorder(.themeText, lineWidth: 1)
                                                .opacity(0.6)
                                        }
                                    }
                                    .contentShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }
                            .buttonStyle(.plain)
                            .disabled(isLoading)
                            .accessibilityLabel("第 \(week.value) 周")
                            .accessibilityAddTraits(isSelected ? .isSelected : [])
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                } else {
                    Text("暂无可选周次")
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, minHeight: 160)
                }
            }
            .scrollIndicators(.hidden)
            .environment(\.scheduleThemeBrand, ScheduleStyle.themeBrand(palette: preferences.palette))
            .navigationTitle("选择周次")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if let result = store.result, !isViewingCurrentPosition(result) {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            weekPickerPresented = false
                            jumpToCurrentWeek(result)
                        } label: {
                            Label {
                                Text("回到本周")
                            } icon: {
                                Text("今")
                                    .font(.system(size: 16, weight: .semibold))
                            }
                        }
                        .tint(ThemePalette.of(ScheduleStyle.themeBrand(palette: preferences.palette))
                            .text(dark: colorScheme == .dark))
                    }
                }
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭", systemImage: "xmark") {
                        weekPickerPresented = false
                    }
                    .scheduleDismissButtonStyle()
                }
            }
        }
    }

    private func adoptSelectionIfNeeded() {
        guard let result = store.result else { return }
        if store.selectedSemester.isEmpty {
            store.selectedSemester = store.calendar?.currentSemester.nilIfEmpty ?? result.currentSemester
        }
        let availableWeeks = Set(result.weeks.map(\.value))
        if store.selectedWeek.isEmpty || (!availableWeeks.isEmpty && !availableWeeks.contains(store.selectedWeek)) {
            // Legacy payloads can carry the calendar's real current week even
            // when their data only advertises an older range. Prefer a week
            // that is actually present, which makes old schedules open on the
            // first week without an extra manual picker tap.
            let currentWeek = store.calendar
                .map { $0.currentWeek }
                .flatMap { value in
                    let candidate = value > 0 ? String(value) : ""
                    return availableWeeks.isEmpty || availableWeeks.contains(candidate) ? candidate.nilIfEmpty : nil
                }
            store.selectedWeek = currentWeek
                ?? result.currentWeek.trimmedNonEmpty.flatMap { value in
                    availableWeeks.isEmpty || availableWeeks.contains(value) ? value : nil
                }
                ?? result.weeks.first(where: { $0.current })?.value
                ?? result.weeks.first?.value
                ?? ""
        }
        if !didInitializeDay {
            selectedDay = visibleDays.first(where: { dayIsToday($0, result: result) }) ?? visibleDays.first ?? 1
            didInitializeDay = true
        }
    }

    private func requestLoad(force: Bool = false) {
        let semester = store.selectedSemester.isEmpty ? nil : store.selectedSemester
        let week = store.selectedWeek.isEmpty ? nil : store.selectedWeek
        Task { @MainActor in
            await store.load(semester: semester, week: week, force: force)
        }
    }

    private func loadAsync(force: Bool = false) async {
        let semester = store.selectedSemester.isEmpty ? nil : store.selectedSemester
        let week = store.selectedWeek.isEmpty ? nil : store.selectedWeek
        await store.load(semester: semester, week: week, force: force)
    }

    private func refresh() {
        guard !isReadOnly else {
            // A shared timetable is refreshed from its share, not from 教务.
            Task {
                await NativeScheduleSharingService.shared.refresh()
                await store.load(force: true)
            }
            return
        }
        requestLoad(force: true)
    }

    @MainActor
    private func exportScheduleImage(_ result: NativeScheduleResult) {
        let week = Int(store.selectedWeek) ?? Int(result.currentWeek) ?? 1
        let isDayView = false
        // The days the week view shows (a hidden weekend stays hidden), on a
        // phone-shaped canvas as NapTable draws it: 520pt wide with a 32pt
        // inset, the rows stretched until the picture is about 5:9, never
        // shorter than 46pt.
        let days = weekColumns(week: week, result: result)
        let canvasWidth: CGFloat = 520
        let inset: CGFloat = 32
        // The title block and the space under it.
        let headerHeight: CGFloat = 76
        let canvasHeight = canvasWidth * 9 / 5
        let gridWidth = canvasWidth - 2 * inset
        func gridHeight(_ row: CGFloat) -> CGFloat {
            style == .classic
                ? Self.scheduleGridHeight(rowHeight: row, includesDateHeader: preferences.showDateHeader) + 4
                : ScheduleStyledWeekRows.height(rowHeight: row, slotCount: ScheduleSlot.all.count,
                                                showsDateHeader: true, style: style)
        }
        let fixed = gridHeight(0)
        let rowHeight = max(46, ((canvasHeight - 2 * inset - headerHeight - fixed) / max(1, gridHeight(1) - fixed)).rounded(.down))
        let columnWidth = max(36, (gridWidth - Self.slotAxisWidth - CGFloat(max(0, days.count - 1)) * Self.columnGap)
            / CGFloat(max(1, days.count)))
        let grid = style == .classic
            ? AnyView(
                scheduleRows(
                    result: result,
                    week: week,
                    days: days,
                    columnWidth: columnWidth,
                    compactCards: false,
                    rowHeight: rowHeight,
                    showsDateHeader: preferences.showDateHeader,
                    showsNow: false
                )
            )
            // The styled grid follows the chosen style, palette and appearance,
            // and is drawn static: no today, no "now", so the picture reads the
            // same whenever it is opened.
            : AnyView(
                styledWeekRows(result: result, week: week, days: days,
                               columnWidth: ScheduleStyledWeekRows.columnWidth(contentWidth: gridWidth, dayCount: days.count, style: style),
                               isStatic: true, staticRowHeight: rowHeight)
            )

        let content = VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("药大拾间")
                        .font(.system(size: 28, weight: .bold, design: .rounded))
                        .foregroundStyle(Color.cpuBrand)
                    Text("\(semesterTitle(result)) · 第 \(week) 周")
                        .font(.system(size: 16, weight: .medium))
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if isDayView {
                    Text("\(dayLabel(selectedDay)) · \(dayDate(selectedDay, week: week, result: result) ?? "")")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.secondary)
                } else if let range = weekRange(result), !range.isEmpty {
                    Text(range)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.secondary)
                }
            }
            grid
        }
        .padding(inset)
        .frame(width: canvasWidth, alignment: .leading)
        .frame(minHeight: canvasHeight, alignment: .top)
        .background(styleCanvas ?? Color(uiColor: .systemGroupedBackground))
        // The picture looks the same whatever text size the phone uses.
        .dynamicTypeSize(.medium)
        // ImageRenderer starts from a fresh environment.
        .environment(\.scheduleStyle, style)
        .environment(\.schedulePalette, preferences.palette)
        .environment(\.scheduleThemeBrand, ScheduleStyle.themeBrand(palette: preferences.palette))
        .environment(\.scheduleStaticRendering, true)
        .environment(\.colorScheme, style == .classic ? .light : colorScheme)

        let renderer = ImageRenderer(content: content)
        renderer.scale = displayScale
        guard let image = renderer.uiImage else { return }
        shareImage(image, fileName: "药大拾间-第\(week)周-周课表.png")
    }

    /// Encodes and writes a rendered picture off the main thread, then opens
    /// the share sheet. Only the drawing needs the main actor; a newer export
    /// or leaving the timetable cancels this one.
    private func shareImage(_ image: UIImage, fileName: String) {
        shareExport?.cancel()
        shareExport = Task { @MainActor in
            let worker = Task.detached(priority: .userInitiated) { () throws -> URL in
                guard let data = image.pngData() else { throw CocoaError(.fileWriteUnknown) }
                try Task.checkCancellation()
                return try NativeShareFiles.write(data, fileName: fileName)
            }
            // Let the More sheet finish its dismissal before asking SwiftUI
            // to present the system share controller.
            try? await Task.sleep(for: .milliseconds(350))
            guard let url = try? await withTaskCancellationHandler(operation: { try await worker.value },
                                                                   onCancel: { worker.cancel() }) else { return }
            guard !Task.isCancelled else {
                NativeShareFiles.remove([url])
                return
            }
            sharePayload = NativeScheduleSharePayload(items: [url])
        }
    }

    /// The day 分享这一天 shares: the one shown in the day view, else today in
    /// the shown week, else the shown week's first day with classes.
    private func shareDayTarget(_ result: NativeScheduleResult) -> (day: Int, week: Int, date: String)? {
        guard let week = weekNumber(store.selectedWeek) else { return nil }
        var day = selectedDay
        if viewMode != .day {
            let today = (1...7).first { rawDayDate($0, week: week, result: result) == Self.todayDate }
            day = today ?? (1...7).first { !blocks(for: $0, week: week, result: result).isEmpty } ?? 1
        }
        guard let date = rawDayDate(day, week: week, result: result) else { return nil }
        return (day, week, date)
    }

    private func exportDayImage(_ result: NativeScheduleResult, day: Int, week: Int, date: String) {
        let status = ScheduleStyledDayStatus(clocks: ScheduleSlot.all, now: nil, completedBefore: nil)
        let items = blocks(for: day, week: week, result: result)
            .filter { $0.owner != .partner }
            .sorted { ($0.courseStartSlot, $0.lane) < ($1.courseStartSlot, $1.lane) }
            .map { block in
                ScheduleDayShareCard.Item(
                    id: block.id, start: status.start(block), end: status.end(block), name: block.course.name,
                    detail: [ScheduleStyleTime.location(block.course.location), block.course.teacher?.trimmedNonEmpty]
                        .compactMap { $0 }.joined(separator: " · "),
                    tint: NativeScheduleThemeColor.accent(for: block.course.name, palette: preferences.palette, scheme: .light),
                    cancelled: block.cancelledOccurrence != nil, moved: block.isMovedOccurrence
                )
            }
        let lunar = ChineseCalendarInfo.info(forDate: date)?.displayLabel
        let off = store.calendar?.adjustments.first { $0.date == date }?.kind == "off"
        let card = ScheduleDayShareCard(
            brand: "药大拾间",
            title: occurrenceDateText(date),
            subtitle: ["第 \(week) 周", lunar.map { "农历\($0)" }].compactMap { $0 }.joined(separator: " · "),
            items: items,
            emptyText: off ? "放假啦" : "这天没有课"
        )
        .environment(\.colorScheme, .light)
        let renderer = ImageRenderer(content: card)
        renderer.scale = displayScale
        guard let image = renderer.uiImage else { return }
        shareImage(image, fileName: "药大拾间-\(date)-日课表.png")
    }

    /// An empty period tapped (or 添加课程). With the day's `date` on the user's own timetable it asks
    /// whether to add a 日程 there or a course.
    private func presentAddCourse(day: Int, week: Int?, startSlot: Int, date: String? = nil) {
        // A course card and the slot grid are siblings in the same ZStack. On
        // older SwiftUI releases a delayed empty-slot callback can arrive
        // after the course callback; never let it replace an editor that is
        // already being presented.
        guard courseEditorPresentation == nil, !isReadOnly else { return }
        let context = AddCourseContext(
            day: min(max(day, 1), 7),
            week: week ?? Int(store.selectedWeek) ?? 1,
            startSlot: min(max(startSlot, 1), ScheduleSlot.all.count)
        )
        // Give a real course tap in the same touch cycle a chance to win
        // before committing the lower-priority add request.
        Task { @MainActor in
            await Task.yield()
            guard courseEditorPresentation == nil else { return }
            if let date, agendaService.available, NativeAgendaRules.dayNumber(date) != nil {
                let slot = ScheduleSlot.all.first { $0.number == context.startSlot }
                addChoice = ScheduleAddChoice(course: context, date: date, start: slot?.start ?? "")
            } else {
                courseEditorPresentation = .add(context)
            }
        }
    }

    private func moveWeek(_ offset: Int, result: NativeScheduleResult) {
        guard !weekPaging, let target = adjacentWeekValue(offset, result: result) else { return }
        // The overlay strip scrolls itself to the same weekday of that week.
        guard viewMode == .week, coupleLayer == nil || mergesOverlay else {
            Task { await store.selectWeek(target) }
            return
        }
        guard let currentIndex = result.weeks.firstIndex(where: { $0.value == store.selectedWeek }),
              let targetIndex = result.weeks.firstIndex(where: { $0.value == target }) else { return }
        let selection = targetIndex > currentIndex ? 2 : 0
        withAnimation(.easeInOut(duration: 0.3)) {
            weekPageSelection = selection
        }
    }

    private func moveDay(_ offset: Int, result: NativeScheduleResult) {
        guard offset != 0, adjacentDayPage(offset, result: result) != nil, !dayPaging else { return }
        withAnimation(.easeInOut(duration: 0.3)) {
            dayPageSelection = offset > 0 ? 2 : 0
        }
    }

    private func adjacentDayPage(_ offset: Int, result: NativeScheduleResult) -> NativeScheduleDayPage? {
        guard offset != 0 else { return nil }
        let days = visibleDays
        let currentIndex = days.firstIndex(of: selectedDay) ?? 0
        let targetIndex = currentIndex + offset
        if days.indices.contains(targetIndex) {
            return NativeScheduleDayPage(week: store.selectedWeek.nilIfEmpty, day: days[targetIndex])
        }
        let weekOffset = offset > 0 ? 1 : -1
        guard let targetWeek = adjacentWeekValue(weekOffset, result: result) else { return nil }
        let targetDays = visibleDays(week: weekNumber(targetWeek), result: result)
        return NativeScheduleDayPage(week: targetWeek, day: offset > 0 ? (targetDays.first ?? 1) : (targetDays.last ?? 5))
    }

    private func adjacentWeekValue(_ offset: Int, result: NativeScheduleResult) -> String? {
        guard let currentIndex = result.weeks.firstIndex(where: { $0.value == store.selectedWeek }) else {
            return nil
        }
        let targetIndex = currentIndex + offset
        guard result.weeks.indices.contains(targetIndex) else { return nil }
        return result.weeks[targetIndex].value
    }

    private func jumpToCurrentWeek(_ result: NativeScheduleResult) {
        if let today = Self.todayDate {
            selectedMonthDate = today
            monthAnchor = today
        }
        pendingMonthDay = nil
        selectedDay = store.calendar?.weeks.first(where: { $0.week == store.calendar?.currentWeek })
            .flatMap { week in Self.todayDate.flatMap(week.days.firstIndex(of:)).map { $0 + 1 } }
            ?? Self.chinaWeekday
        didInitializeDay = true
        resetPagerSelections()
        guard !isViewingCurrentWeek(result) else { return }
        guard let calendar = store.calendar,
              calendar.currentWeek > 0,
              let semester = calendar.currentSemester.nilIfEmpty,
              let week = calendar.weeks.first(where: { $0.week == calendar.currentWeek }),
              let today = Self.todayDate,
              week.days.contains(today) else {
            store.selectedSemester = ""
            store.selectedWeek = ""
            selectedDay = Self.chinaWeekday
            didInitializeDay = true
            Task {
                await store.load(semester: nil, week: nil, force: true)
            }
            return
        }
        if store.selectedSemester == semester, slideToWeek(String(calendar.currentWeek), result: result) { return }
        Task {
            await store.load(semester: semester, week: String(calendar.currentWeek), force: false)
        }
    }

    /// Daily mode has two independent selections: the teaching week and the
    /// weekday page. Returning to the current week alone left the selected
    /// weekday untouched, so the button became a no-op whenever another day
    /// in the same week was open.
    private func jumpToCurrentDay(_ result: NativeScheduleResult) {
        pendingMonthDay = nil
        if let today = Self.todayDate {
            selectedMonthDate = today
            monthAnchor = today
        }
        guard let calendar = store.calendar,
              calendar.currentWeek > 0,
              let semester = calendar.currentSemester.nilIfEmpty,
              let week = calendar.weeks.first(where: { $0.week == calendar.currentWeek }),
              let today = Self.todayDate else {
            selectedDay = Self.chinaWeekday
            didInitializeDay = true
            store.selectedSemester = ""
            store.selectedWeek = ""
            Task { await store.load(semester: nil, week: nil, force: true) }
            return
        }

        let targetDay = week.days.firstIndex(of: today).map { $0 + 1 } ?? Self.chinaWeekday
        let targetWeek = String(calendar.currentWeek)
        let sameWeek = store.selectedSemester == semester && store.selectedWeek == targetWeek

        // Today slides in from the side it lies on, from another week of the
        // term as well: the week and the day land together when it arrives.
        if store.selectedSemester == semester,
           slideToDay(NativeScheduleDayPage(week: targetWeek, day: targetDay), result: result) {
            didInitializeDay = true
            return
        }

        guard sameWeek else {
            selectedDay = targetDay
            didInitializeDay = true
            Task { await store.load(semester: semester, week: targetWeek, force: false) }
            return
        }

        guard selectedDay != targetDay else { return }
        didInitializeDay = true
        // Without a slide (Reduce Motion, a page already moving) this is a
        // position reset: animating the pager's selection here would pass
        // through the neighbouring day, in the wrong direction as often as
        // not. Commit every related state in one animation-free transaction.
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) {
            selectedDay = targetDay
            dayPageSelection = 1
        }
    }

    private func canMoveWeek(_ offset: Int, result: NativeScheduleResult) -> Bool {
        guard let currentIndex = result.weeks.firstIndex(where: { $0.value == store.selectedWeek }) else {
            return false
        }
        return result.weeks.indices.contains(currentIndex + offset)
    }

    private func isViewingCurrentWeek(_ result: NativeScheduleResult) -> Bool {
        guard let calendar = store.calendar,
              calendar.currentWeek > 0,
              let currentSemester = calendar.currentSemester.nilIfEmpty,
              let week = calendar.weeks.first(where: { $0.week == calendar.currentWeek }),
              let today = Self.todayDate,
              week.days.contains(today) else {
            return false
        }
        return store.selectedSemester == currentSemester && store.selectedWeek == String(calendar.currentWeek)
    }

    private func isViewingCurrentDay(_ result: NativeScheduleResult) -> Bool {
        guard isViewingCurrentWeek(result), dayIsToday(selectedDay, result: result) else { return false }
        return true
    }

    private func semesterTitle(_ result: NativeScheduleResult) -> String {
        result.semesters.first(where: { $0.value == store.selectedSemester })?.label
            ?? store.selectedSemester
            .nilIfEmpty
            ?? "选择学期"
    }

    /// The term as the heading shows it. "2026-2027 学年第一学期" does not fit
    /// a title beside the view switch, so the years close up: "2026–27 第一学期".
    /// The menu and VoiceOver keep the full name.
    private func semesterHeadingTitle(_ result: NativeScheduleResult) -> String {
        let full = semesterTitle(result)
        if let match = full.wholeMatch(of: #/\s*(\d{4})\s*(?:[-–—－至]|\s)\s*(\d{4})\s*学年\s*(.+?)\s*/#) {
            return "\(match.1)–\(match.2.suffix(2)) \(match.3)"
        }
        if let match = full.wholeMatch(of: #/\s*(\d{4})-(\d{4})-([1-3])\s*/#) {
            let term = ["1": "第一学期", "2": "第二学期", "3": "第三学期"][String(match.3)] ?? ""
            return "\(match.1)–\(match.2.suffix(2)) \(term)"
        }
        return full
    }

    private func weekTitle(_ result: NativeScheduleResult) -> String {
        if let label = result.weeks.first(where: { $0.value == store.selectedWeek })?.label, !label.isEmpty {
            return label
        }
        return store.selectedWeek.isEmpty ? "选择周次" : "第 \(store.selectedWeek) 周"
    }

    private func weekRange(_ result: NativeScheduleResult) -> String? {
        guard let weekNumber = Int(store.selectedWeek), let calendar = store.calendar,
              let item = calendar.weeks.first(where: { $0.week == weekNumber }) else {
            return nil
        }
        if !item.monday.isEmpty && !item.sunday.isEmpty {
            return "\(shortDate(item.monday)) - \(shortDate(item.sunday))"
        }
        return nil
    }

    private func dayDate(_ day: Int, result: NativeScheduleResult) -> String? {
        dayDate(day, week: weekNumber(store.selectedWeek), result: result)
    }

    private func dayDate(_ day: Int, week: Int?, result: NativeScheduleResult) -> String? {
        guard let value = rawDayDate(day, week: week, result: result) else { return nil }
        return shortDate(value)
    }

    private func dayIsToday(_ day: Int, result: NativeScheduleResult) -> Bool {
        dayIsToday(day, week: weekNumber(store.selectedWeek), result: result)
    }

    private func dayIsToday(_ day: Int, week: Int?, result: NativeScheduleResult) -> Bool {
        guard let value = rawDayDate(day, week: week, result: result), let today = Self.todayDate else {
            return false
        }
        return value == today
    }

    private func rawDayDate(_ day: Int, week: Int?, result: NativeScheduleResult) -> String? {
        guard let weekNumber = week, let calendar = store.calendar else { return nil }
        if let item = calendar.weeks.first(where: { $0.week == weekNumber }) {
            return item.days.indices.contains(day - 1) ? item.days[day - 1] : nil
        }
        // The Sunday before the term's first week: shown as the leading column
        // when the week starts on Sunday.
        if day == 7, let next = calendar.weeks.first(where: { $0.week == weekNumber + 1 }),
           let monday = next.days.first {
            return Self.shiftedDate(monday, by: -1)
        }
        return nil
    }

    private func adjustment(day: Int, week: Int?, result: NativeScheduleResult) -> NativeScheduleAdjustment? {
        guard let date = rawDayDate(day, week: week, result: result) else { return nil }
        return store.calendar?.adjustments.last(where: { $0.date == date && ($0.kind == "off" || $0.kind == "swap") })
    }

    private func adjustmentDetail(_ adjustment: NativeScheduleAdjustment) -> String {
        if adjustment.kind == "swap", adjustment.source?.isEmpty != false {
            return "补班，课程待确认"
        }
        if let note = adjustment.note?.trimmingCharacters(in: .whitespacesAndNewlines), !note.isEmpty {
            return note
        }
        if adjustment.kind == "off" { return "放假，不上课" }
        guard let source = adjustment.source, !source.isEmpty else { return "调课" }
        return "上 \(shortDate(source)) 的课"
    }

    private func effectiveSlot(day: Int, week: Int?, result: NativeScheduleResult) -> (day: Int, week: Int?) {
        guard let adjustment = adjustment(day: day, week: week, result: result),
              adjustment.kind == "swap", let source = adjustment.source,
              let sourceWeek = store.calendar?.weeks.first(where: { $0.days.contains(source) }),
              let sourceIndex = sourceWeek.days.firstIndex(of: source) else { return (day, week) }
        return (sourceIndex + 1, sourceWeek.week)
    }

    private func dayShortLabel(_ day: Int) -> String {
        let labels = ["一", "二", "三", "四", "五", "六", "日"]
        return labels.indices.contains(day - 1) ? labels[day - 1] : String(day)
    }

    private func dayNumber(_ day: Int, week: Int?, result: NativeScheduleResult) -> String? {
        guard let date = rawDayDate(day, week: week, result: result),
              let last = date.split(separator: "-").last, let number = Int(last) else { return nil }
        return String(number)
    }

    private func weekNumber(_ value: String) -> Int? {
        Int(value.trimmingCharacters(in: .whitespaces))
    }

    // MARK: Two courses in one period

    /// Changes whenever the week on screen or what is in it does.
    private var overlapCheckID: String {
        "\(store.selectedSemester)|\(store.selectedWeek)|\(store.result?.cells.reduce(0) { $0 + $1.courses.count } ?? -1)|\(store.displayPriorities.count)"
    }

    /// Points out, once per place, two different courses of the user's own
    /// that the shown week draws side by side. Somebody else's timetable and
    /// the partner's courses are left out, and nothing is raised over another sheet.
    /// 课表怎么用, once per device: when the user's own timetable first has something
    /// to show and nothing else is up. A read-only shared timetable never raises it.
    private func presentGuideIfNeeded() {

        guard guideSeen < ScheduleGuideSheet.version, !isBackgroundPreview, !isReadOnly, store.result != nil,
              !isPresentingAnything else { return }
#if DEBUG
        // The sample timetable is for screenshots: the guide comes only when asked for
        // (`CPU_DEBUG_SCHEDULE_ACTION=guide`).
        if ProcessInfo.processInfo.environment["CPU_DEBUG_MOCK_SCHEDULE"] == "1" { return }
#endif
        guideSeen = ScheduleGuideSheet.version
        guidePresented = true
    }

    /// Any sheet, cover, dialog or alert of the timetable, up or on its way.
    /// The guide and the overlap notice wait for all of them: SwiftUI drops or
    /// queues a second presentation raised over one already showing.
    private var isPresentingAnything: Bool {
#if DEBUG
        // The preview sheet the debug actions raise exists in Debug builds only.
        if debugPreviewBlock != nil { return true }
#endif
        return courseEditorPresentation != nil || occurrenceEditor != nil || occurrenceError != nil || addChoice != nil
            || overlapNotice != nil || guidePresented || pendingCourseNotice != nil
            || weekPickerPresented || scheduleToolsPresented || backgroundEditorPresented || stylePickerPresented
            || unscheduledPresented || occurrenceHistoryPresented || deletedCoursesPresented
            || sharingPresented || couplePresented || calendarPresented || overlayPickerPresented
            || commonFreePresented || shareChoicePresented || monthDayDetails != nil
            || sharePayload != nil || viewedShare != nil || store.scheduleChangeNotice != nil
            || dormService.presentation != nil || agendaService.presentation != nil
    }

    private func checkOverlapNotice() {
        guard !isBackgroundPreview, !isReadOnly, let result = store.result,
              let week = weekNumber(store.selectedWeek),
              !isPresentingAnything else { return }
        // A meeting the user moved or cancelled is their own doing, not the academic system's.
        let pieces = (1...7).flatMap { day in
            blocks(for: day, week: week, result: result)
                .filter { $0.cancelledOccurrence == nil && !$0.isMovedOccurrence }
                .map {
                    ScheduleOverlapNotice.Piece(day: day, startSlot: $0.startSlot, endSlot: $0.endSlot, lane: $0.lane, name: $0.course.name)
                }
        }
        guard let notice = ScheduleOverlapNotice.find(pieces) else { return }
        let key = notice.key(semester: store.selectedSemester)
        guard !ScheduleOverlapNotice.seen(key) else { return }
        ScheduleOverlapNotice.remember(key)
        overlapNotice = notice
    }

    private func shortDate(_ value: String) -> String {
        let pieces = value.split(separator: "-")
        guard pieces.count >= 3 else { return value }
        return "\(pieces[pieces.count - 2]).\(pieces[pieces.count - 1])"
    }

    private func dayLabel(_ day: Int) -> String {
        ["周一", "周二", "周三", "周四", "周五", "周六", "周日"].indices.contains(day - 1)
            ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][day - 1]
            : "周\(day)"
    }

    private func blocks(for day: Int, week: Int?, result: NativeScheduleResult) -> [NativeScheduleCourseBlock] {
        // Each redraw asks for the same days many times over (the three pages,
        // the weekend columns, clashes, off-week cards); they are laid out once
        // for as long as nothing they come from changes.
        let key = ScheduleDayBlocksCache.Key(day: day, week: week, semester: result.currentSemester,
                                             cells: result.cells.count)
        return dayBlocksCache.blocks(key, revision: store.layoutRevision) {
            uncachedBlocks(for: day, week: week, result: result)
        }
    }

    private func uncachedBlocks(for day: Int, week: Int?, result: NativeScheduleResult) -> [NativeScheduleCourseBlock] {
        let date = rawDayDate(day, week: week, result: result)
        let cancelled = isReadOnly ? [] : (store.occurrenceChanges ?? []).filter { $0.isCancelled && $0.date == date }
        return Self.dayBlocks(day: day, week: week, result: result, calendar: store.calendar,
                              priorities: store.displayPriorities, cancelled: cancelled,
                              restoring: isReadOnly ? [] : store.restoringOccurrences)
            .map { block in
                var dated = block
                dated.date = date
                dated.day = day
                return dated
            }
    }

    /// The courses of one weekday of a timetable, placed in lanes. `calendar`
    /// resolves days off and make-up days. Also used for the partner's
    /// timetable of the couple view, with their own calendar.
    /// `slotCount` is the number of periods the timetable's own bells have;
    /// somebody else's timetable may have more than the user's.
    private static func dayBlocks(day: Int, week: Int?, result: NativeScheduleResult, calendar: NativeScheduleCalendar?,
                                  priorities: [String: Int], idPrefix: String = "",
                                  slotCount: Int? = nil,
                                  cancelled: [NativeScheduleOccurrenceChange] = [],
                                  restoring: Set<String> = [],
                                  cancelledBehind: Bool = true) -> [NativeScheduleCourseBlock] {
        let slotCount = slotCount ?? ScheduleSlot.all.count
        var sourceDay = day
        var sourceWeek = week
        if let week,
           let calendar,
           let targetWeek = calendar.weeks.first(where: { $0.week == week }),
           targetWeek.days.indices.contains(day - 1),
           let adjustment = calendar.adjustments.first(where: { $0.date == targetWeek.days[day - 1] }) {
            if adjustment.kind == "off" { return [] }
            if adjustment.kind == "swap" {
                guard let source = adjustment.source,
                      let sourceWeekInfo = calendar.weeks.first(where: { $0.days.contains(source) }),
                      let sourceIndex = sourceWeekInfo.days.firstIndex(of: source) else { return [] }
                sourceWeek = sourceWeekInfo.week
                sourceDay = sourceIndex + 1
            }
        }
        let rawBlocks = result.cells
            .filter { $0.day == sourceDay }
            .flatMap { cell in
                cell.courses.enumerated().compactMap { index, course -> NativeScheduleCourseBlockRecord? in
                    let courseWeeks = nativeCourseWeekList(course)
                    if let sourceWeek, !courseWeeks.isEmpty, !courseWeeks.contains(sourceWeek) {
                        return nil
                    }
                    // A meeting just cancelled, before the reloaded timetable
                    // takes its week out: only the grey ghost below is drawn.
                    if course.occurrenceFrom == nil, cancelled.contains(where: { change in
                        course.editKeys.contains(change.key)
                            || nativeCourseEditKey(day: cell.day, bigSlot: cell.bigSlot, course: course) == change.key
                    }) {
                        return nil
                    }
                    let fallbackStart = cell.bigSlot * 2 - 1
                    let fallbackEnd = cell.bigSlot * 2
                    var start = min(max(course.startSlot ?? fallbackStart, 1), slotCount)
                    var end = min(max(course.endSlot ?? fallbackEnd, start), slotCount)
                    // The parser's explicit range comes from the course detail
                    // and remains authoritative even when JWXT repeats the
                    // same course under a neighbouring physical big-slot row.
                    // Falling back to that row here splits one occurrence into
                    // two adjacent cards and makes it look duplicated.
                    return NativeScheduleCourseBlockRecord(
                        id: "\(idPrefix)\(week.map(String.init) ?? "-")-\(day)-\(cell.bigSlot)-\(index)-\(course.name)",
                        course: course,
                        bigSlot: cell.bigSlot,
                        startSlot: start,
                        endSlot: end
                    )
                }
            }
            .sorted { lhs, rhs in
                if lhs.startSlot != rhs.startSlot { return lhs.startSlot < rhs.startSlot }
                return lhs.endSlot < rhs.endSlot
            }

        // A cancelled meeting stays where it would have been, greyed out. The
        // site took its week out of the course, which still runs other weeks.
        var ghosts: [String: NativeScheduleOccurrenceChange] = [:]
        var ghostRecords: [NativeScheduleCourseBlockRecord] = []
        for change in cancelled {
            for cell in result.cells where cell.day == sourceDay {
                guard let course = cell.courses.first(where: {
                    $0.editKeys.contains(change.key)
                        || nativeCourseEditKey(day: cell.day, bigSlot: cell.bigSlot, course: $0) == change.key
                }) else { continue }
                let start = min(max(course.startSlot ?? cell.bigSlot * 2 - 1, 1), slotCount)
                let end = min(max(course.endSlot ?? cell.bigSlot * 2, start), slotCount)
                let id = "cancelled:\(course.editKeys.first ?? change.key)@\(change.date)"
                guard ghosts[id] == nil else { break }
                ghosts[id] = change
                ghostRecords.append(NativeScheduleCourseBlockRecord(id: id, course: course, bigSlot: cell.bigSlot,
                                                                    startSlot: start, endSlot: end))
                break
            }
        }

        // A course set to show first covers the periods it shares with the
        // others; without any priority this is the plain side-by-side layout.
        // A cancelled meeting is behind every course held at that time.
        return NativeSchedulePriority.place(
            NativeScheduleCourseBlockMerger.merge(rawBlocks) + ghostRecords,
            priorities: priorities,
            behind: cancelledBehind ? Set(ghostRecords.map(\.id)) : []
        ).map { placed in
            var block = NativeScheduleCourseBlock(
                id: placed.id,
                course: placed.block.course,
                bigSlot: placed.block.bigSlot,
                startSlot: placed.startSlot,
                endSlot: placed.endSlot,
                lane: placed.lane,
                courseStartSlot: placed.block.startSlot,
                courseEndSlot: placed.block.endSlot
            )
            // One being put back is drawn as held while that is saved.
            block.cancelledOccurrence = ghosts[placed.id].flatMap { restoring.contains("\($0.key)@\($0.date)") ? nil : $0 }
            return block
        }
    }

    /// The bridge normally sends `weekList`, but an older Web bundle may only
    /// send the human-readable `weeks` field. Keep the native filter aligned
    /// with Web's `courseMatchesWeek` so a course never disappears from (or
    /// reappears in) a selected week just because the bridge was deployed
    /// before the normalized list was added.
    private static func nativeCourseWeekList(_ course: NativeScheduleCourse) -> [Int] {
        // Asked for every course of every column on each redraw; the text of a
        // course's weeks rarely changes, so each is read once.
        let key = WeekListKey(weeks: course.weeks, weekList: course.weekList)
        if let cached = weekListCache[key] { return cached }
        let value = parseCourseWeekList(course)
        if weekListCache.count > 2_000 { weekListCache.removeAll(keepingCapacity: true) }
        weekListCache[key] = value
        return value
    }

    private struct WeekListKey: Hashable {
        let weeks: String
        let weekList: [Int]
    }

    private static var weekListCache: [WeekListKey: [Int]] = [:]

    private static let weekNumberExpression = try? NSRegularExpression(pattern: #"(\d{1,2})\s*(?:[-至到]\s*(\d{1,2}))?"#)

    private static func parseCourseWeekList(_ course: NativeScheduleCourse) -> [Int] {
        let text = course.weeks
            .unicodeScalars
            .map { scalar -> String in
                if (0xFF10...0xFF19).contains(scalar.value) {
                    return String(scalar.value - 0xFF10)
                }
                return String(scalar)
            }
            .joined()
            .replacingOccurrences(of: "（", with: "(")
            .replacingOccurrences(of: "）", with: ")")
            .replacingOccurrences(of: "［", with: "(")
            .replacingOccurrences(of: "］", with: ")")
            .replacingOccurrences(of: "【", with: "(")
            .replacingOccurrences(of: "】", with: ")")
            .replacingOccurrences(of: "－", with: "-")
            .replacingOccurrences(of: "–", with: "-")
            .replacingOccurrences(of: "—", with: "-")
            .replacingOccurrences(of: "～", with: "-")
            .replacingOccurrences(of: "~", with: "-")
            .replacingOccurrences(of: "第", with: "")
            .replacingOccurrences(of: " ", with: "")
        let clauses = text
            .split(whereSeparator: { ",，、;；".contains($0) })
            .map(String.init)
            .filter { !$0.isEmpty }
        let sourceClauses = clauses.isEmpty ? [text] : clauses
        let expression = weekNumberExpression
        var values = Set<Int>()
        for clause in sourceClauses {
            guard let expression else { continue }
            let nsClause = clause as NSString
            let range = NSRange(location: 0, length: nsClause.length)
            let kind: WeekParity
            if clause.contains("单双") {
                kind = .all
            } else if clause.contains("单周") || clause.contains("单数周") || clause.contains("(单)") || clause.contains("单") {
                kind = .odd
            } else if clause.contains("双周") || clause.contains("双数周") || clause.contains("(双)") || clause.contains("双") {
                kind = .even
            } else {
                kind = .all
            }
            expression.enumerateMatches(in: clause, range: range) { match, _, _ in
                guard let match else { return }
                guard let start = Int(nsClause.substring(with: match.range(at: 1))) else { return }
                let end = match.range(at: 2).location == NSNotFound
                    ? start
                    : (Int(nsClause.substring(with: match.range(at: 2))) ?? start)
                let lower = max(1, min(start, end))
                let upper = min(64, max(start, end))
                guard lower <= upper else { return }
                for value in lower...upper {
                    if kind == .odd && value % 2 == 0 { continue }
                    if kind == .even && value % 2 == 1 { continue }
                    values.insert(value)
                }
            }
        }
        return values.isEmpty
            ? Array(Set(course.weekList.filter { $0 > 0 })).sorted()
            : values.sorted()
    }

    /// Horizontal page margin of the scrolling content.
    private static let contentInset: CGFloat = 16
    /// The scrolling content's coordinate space.
    private static let contentSpace = "schedule-content"
    /// The week title's row, and the inset that lines its text up with the
    /// term title above it.
    private static let navigatorHeight: CGFloat = 36
    private static let navigatorTitleInset: CGFloat = 8
    /// The scrolling content's padding above and below.
    private static let scrollPadding: CGFloat = 16
    private static let slotAxisWidth: CGFloat = 38
    private static let columnGap: CGFloat = 4

    /// Eleven teaching slots plus the date header, sized to keep a complete
    /// day visible above the native tab bar on an iPhone-sized surface.
    private static let dayGridTopInset: CGFloat = 6
    /// Room above the week grid inside the pager, so a date header's border is
    /// not drawn on the page's clipping edge.
    private static let weekGridTopInset: CGFloat = 2
    /// Under the last card of a styled day page, on top of `styledDayInset`.
    private static let styledDayBottomInset: CGFloat = 8

    private static func scheduleGridHeight(
        rowHeight: CGFloat = NativeScheduleDayColumn.slotHeight,
        includesDateHeader: Bool = true,
        topInset: CGFloat = 0
    ) -> CGFloat {
        topInset
            + (includesDateHeader ? NativeScheduleDayColumn.dateHeaderHeight : 0)
            + CGFloat(ScheduleSlot.all.count) * rowHeight
            + CGFloat(max(0, ScheduleSlot.all.count - 1)) * NativeScheduleDayColumn.slotGap
    }

    /// Today in China, "yyyy-MM-dd". Every column, card and menu of a page
    /// asks, hundreds of times a redraw: the answer is kept for the minute.
    private static var todayDate: String? {
        let minute = Int(Date.now.timeIntervalSince1970 / 60)
        if let cached = todayCache, cached.minute == minute { return cached.date }
        let date = todayFormatter.string(from: .now)
        todayCache = (minute, date)
        return date
    }

    private static var todayCache: (minute: Int, date: String)?

    private static let todayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.timeZone = TimeZone(identifier: "Asia/Shanghai")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private static let chinaCalendar: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai") ?? .current
        return calendar
    }()

    private static var chinaWeekday: Int {
        let weekday = chinaCalendar.component(.weekday, from: .now)
        return weekday == 1 ? 7 : weekday - 1
    }
}

private enum WeekParity {
    case all
    case odd
    case even
}

private enum ScheduleViewMode: String, Hashable {
    case week
    case day
    case month
}

struct NativeScheduleCourseBlock: Identifiable, Equatable {
    let id: String
    let course: NativeScheduleCourse
    let bigSlot: Int
    let startSlot: Int
    let endSlot: Int
    let lane: Int
    /// The periods the course really covers. They differ from `startSlot` and
    /// `endSlot` only when a course shown in front hides part of this one.
    let courseStartSlot: Int
    let courseEndSlot: Int
    /// `.partner` for a course of somebody else's timetable laid over the
    /// user's: drawn hollow and read-only.
    var owner: CoupleOwner? = nil
    /// A course from another school's bells, in rows (a row and its gap): how
    /// far its card sits off the user's period by its real start time, at most
    /// a third of a row either way, so a 10:10 class reads apart from a 10:00 one.
    var clockShift: CGFloat = 0
    /// The couple timetable: a class of the partner's the user attends too.
    var together = false
    /// The merged week view: this course of the user's meets one of the
    /// partner's and names it in a line at its foot.
    var coupleMeets = false
    /// The date (yyyy-MM-dd) and weekday of the column or page it is drawn
    /// on; nil where a block is not tied to a date.
    var date: String? = nil
    var day: Int? = nil
    /// This meeting was cancelled (这次停课): drawn grey and struck through,
    /// in the place it would have been.
    var cancelledOccurrence: NativeScheduleOccurrenceChange? = nil
    /// The overlay strip's half-width columns draw one card per overlap: how
    /// many other courses this card stands for (a 「+N」 on its corner).
    var hiddenOverlaps = 0

    /// Shown in place of a single meeting moved here (调整这一次).
    var isMovedOccurrence: Bool { course.occurrenceFrom != nil }

    init(
        id: String, course: NativeScheduleCourse, bigSlot: Int, startSlot: Int, endSlot: Int, lane: Int = 0,
        courseStartSlot: Int? = nil, courseEndSlot: Int? = nil
    ) {
        self.id = id
        self.course = course
        self.bigSlot = bigSlot
        self.startSlot = startSlot
        self.endSlot = endSlot
        self.lane = lane
        self.courseStartSlot = courseStartSlot ?? startSlot
        self.courseEndSlot = courseEndSlot ?? endSlot
    }

    func withLane(_ lane: Int) -> NativeScheduleCourseBlock {
        var copy = NativeScheduleCourseBlock(id: id, course: course, bigSlot: bigSlot, startSlot: startSlot, endSlot: endSlot,
                                             lane: lane, courseStartSlot: courseStartSlot, courseEndSlot: courseEndSlot)
        copy.owner = owner
        copy.together = together
        copy.coupleMeets = coupleMeets
        copy.date = date
        copy.day = day
        copy.cancelledOccurrence = cancelledOccurrence
        copy.hiddenOverlaps = hiddenOverlaps
        return copy
    }

    /// One card for each run of overlapping courses, spanning all of them:
    /// the front course (lane 0, earliest) is shown and counts the rest. The
    /// overlay strip's columns are half a day wide, too narrow to set
    /// overlapping courses side by side.
    static func collapsingOverlaps(_ blocks: [NativeScheduleCourseBlock]) -> [NativeScheduleCourseBlock] {
        var result: [NativeScheduleCourseBlock] = []
        var cluster: [NativeScheduleCourseBlock] = []
        var clusterEnd = Int.min
        func flush() {
            defer { cluster.removeAll() }
            guard let front = cluster.min(by: { ($0.lane, $0.startSlot, -$0.endSlot) < ($1.lane, $1.startSlot, -$1.endSlot) })
            else { return }
            guard cluster.count > 1 else { result.append(front); return }
            var merged = NativeScheduleCourseBlock(
                id: front.id, course: front.course, bigSlot: front.bigSlot,
                startSlot: cluster.map(\.startSlot).min() ?? front.startSlot,
                endSlot: cluster.map(\.endSlot).max() ?? front.endSlot,
                lane: 0, courseStartSlot: front.courseStartSlot, courseEndSlot: front.courseEndSlot
            )
            merged.owner = front.owner
            merged.together = front.together
            merged.date = front.date
            merged.day = front.day
            merged.cancelledOccurrence = front.cancelledOccurrence
            merged.hiddenOverlaps = cluster.count - 1
            result.append(merged)
        }
        for block in blocks.sorted(by: { ($0.startSlot, $0.endSlot) < ($1.startSlot, $1.endSlot) }) {
            if !cluster.isEmpty && block.startSlot > clusterEnd { flush() }
            cluster.append(block)
            clusterEnd = cluster.count == 1 ? block.endSlot : max(clusterEnd, block.endSlot)
        }
        flush()
        return result
    }

    /// The whole course, for the quick look and the editor.
    var whole: NativeScheduleCourseBlock {
        var copy = NativeScheduleCourseBlock(id: id, course: course, bigSlot: bigSlot,
                                             startSlot: courseStartSlot, endSlot: courseEndSlot, lane: lane)
        copy.owner = owner
        copy.together = together
        copy.coupleMeets = coupleMeets
        copy.date = date
        copy.day = day
        copy.cancelledOccurrence = cancelledOccurrence
        return copy
    }
}

/// Keep the native editor's identity byte-for-byte compatible with Web's
/// `courseEditKey`. The bridge does not have to send a source key for every
/// untouched official course, so deriving the key here is what makes hiding or
/// editing one of those courses replace the original instead of duplicating it.
private func nativeCourseEditKey(day: Int, bigSlot: Int, course: NativeScheduleCourse) -> String {
    if let sourceKey = course.sourceKey?.trimmingCharacters(in: .whitespacesAndNewlines), !sourceKey.isEmpty {
        return sourceKey
    }
    func part(_ value: String?) -> String {
        (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
    }
    return [
        "jwxt", String(day), String(bigSlot),
        course.startSlot.map(String.init) ?? "",
        course.endSlot.map(String.init) ?? "",
        // A cancelled or moved meeting rewrote `weeks`; the key keeps the original.
        part(course.name), part(course.teacher), part(course.location), part(course.sourceWeeks ?? course.weeks),
    ].joined(separator: "|")
}

private struct SelectedCourse: Identifiable {
    let id: String
    let course: NativeScheduleCourse
    let day: Int
    let bigSlot: Int
    let startSlot: Int
    let endSlot: Int
    /// "周三 · 第 5–6 节 · 13:30–15:10", shown in the quick look.
    var schedule: String? = nil
    /// 「小鹿的课」 for a course of the partner's, which cannot be edited here.
    var ownerTitle: String? = nil
    /// The meeting's date and clock times, for the 日程 that belong to it.
    var date: String? = nil
    var startTime: String? = nil
    var endTime: String? = nil
    /// 「原定 …，仅本次调整」 for a single meeting moved here, which is not edited
    /// as a whole course; 「… 停课」 for a cancelled one.
    var occurrenceNote: String? = nil
    /// A cancelled meeting: what 恢复原安排 puts back.
    var cancelled: CancelledMeeting? = nil
    /// A course of the partner's: nothing of the user's own term is counted for it.
    var partner = false
    /// The courses this one is shown in front of, or that share its card in
    /// the overlay strip (+N).
    var hidden: [ScheduleHiddenCourse] = []
    /// Set when `hidden` are covered by priority on the user's own timetable:
    /// the course drawn in front, which 优先显示 puts one of them above.
    var covering: String? = nil
    /// The courses meeting a given course at any time of the term, read when
    /// 优先显示 is tapped (see `NativeScheduleStore.preferCourse`).
    var meetingInTerm: ((String) -> Set<String>)? = nil
    /// The partner's whole term, for 本学期课时 of a course of theirs.
    var partnerSnapshot: NativeScheduleSnapshot? = nil
    /// 「共享课表只读」 at the foot of a course of a timetable that is not the user's.
    var readOnlyNotice: String? = nil
    /// For a single meeting moved here, the course it was moved from, which
    /// 编辑 opens. An array only because a struct cannot hold one of itself.
    var wholeCourse: [SelectedCourse] = []

    struct CancelledMeeting {
        let keys: [String]
        let date: String
    }
}

private struct AddCourseContext: Identifiable {
    let id = UUID()
    let day: Int
    let week: Int
    let startSlot: Int
}

/// An empty period tapped: add a 日程 at its start on `date`, or a course in it.
private struct ScheduleAddChoice {
    let course: AddCourseContext
    let date: String
    let start: String

    /// 「周三 · 第3节」.
    var title: String {
        let names = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
        let weekday = NativeAgendaRules.weekday(date).map { names[$0 - 1] } ?? ""
        return "\(weekday) · 第\(course.startSlot)节"
    }
}

private enum CourseEditorPresentation: Identifiable {
    /// The quick look; its edit button swaps the same sheet to the editor.
    case preview(SelectedCourse)
    case edit(SelectedCourse)
    case add(AddCourseContext)

    var id: String {
        switch self {
        case .preview(let selection): return "preview:\(selection.id)"
        case .edit(let selection): return selection.id
        case .add(let context): return "add:\(context.id.uuidString)"
        }
    }
}

/// A jump over several weeks, while it slides: the week it lands on and the
/// side it comes in from (1 from the trailing edge, -1 from the leading one).
private struct NativeScheduleWeekJump: Equatable {
    let value: String
    let direction: Int
}

private struct NativeScheduleDayPage: Equatable {
    let week: String?
    let day: Int
}

/// A day reached without a swipe (a date tapped in the strip, 今), while it
/// slides in: the page it lands on, the side it comes in from (1 from the
/// trailing edge, -1 from the leading one), and whether it is simply the
/// next page on that side.
private struct NativeScheduleDayJump: Equatable {
    let page: NativeScheduleDayPage
    let direction: Int
    let isAdjacent: Bool
}

struct ScheduleSlot: Equatable {
    let number: Int
    let start: String
    let end: String

    /// The periods of the signed-in user's timetable, in order from 1. Schools
    /// differ (NJMU has 15, CPU 12), so grids, editors and exports read this
    /// instead of a fixed table. It is read from the timetable's latest
    /// snapshot on every access, so a grid drawn for a new snapshot already has
    /// that school's rows; a snapshot without periods keeps the built-in twelve.
    static var all: [ScheduleSlot] {
        let periods = timetable?.latestSnapshot?.periods ?? []
        if let cached, cached.periods == periods { return cached.slots }
        let next = slots(from: periods)
        let value = next.isEmpty ? builtIn : next
        cached = (periods, value)
        return value
    }

    /// The user's own timetable (not a read-only shared one); set by the
    /// timetable page that shows it.
    static weak var timetable: NativeScheduleStore?
    private static let builtIn = slots(from: NativeSchedulePeriod.bundledTimetable)
    private static var cached: (periods: [NativeSchedulePeriod], slots: [ScheduleSlot])?

    /// Periods numbered 1, 2, 3… without gaps: the grid code indexes by number.
    static func slots(from periods: [NativeSchedulePeriod]) -> [ScheduleSlot] {
        var byNumber: [Int: NativeSchedulePeriod] = [:]
        for period in periods where (1...48).contains(period.number) && byNumber[period.number] == nil {
            byNumber[period.number] = period
        }
        var result: [ScheduleSlot] = []
        while let period = byNumber[result.count + 1] {
            result.append(ScheduleSlot(number: period.number, start: period.startTime, end: period.endTime))
        }
        return result
    }

}

@available(iOS 17.0, *)
private struct NativeAdjustmentBadge: View {
    let kind: String

    var body: some View {
        Text(kind == "off" ? "休" : "班")
            .font(.system(size: 8, weight: .semibold))
            .foregroundStyle(.white)
            .fixedSize()
            .frame(width: 11, height: 11)
            .background(
                (kind == "off" ? Color.pink : Color.orange).opacity(0.85),
                in: RoundedRectangle(cornerRadius: 3, style: .continuous)
            )
    }
}

@available(iOS 17.0, *)
private struct NativeScheduleDayColumn: View {
    @Environment(\.scheduleCouple) private var couple
    @Environment(\.scheduleCoupleMerged) private var coupleMerged
    @Environment(\.scheduleAgenda) private var agenda
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleWeekDisplay) private var weekDisplay
    // Web's compact mobile grid uses 44px rows. Keeping that rhythm here
    // gives the week view enough breathing room while all eleven rows still
    // fit above the native tab bar.
    static let slotHeight: CGFloat = 44
    // The day layout has an extra seven-day picker above the grid. A slightly
    // shorter row keeps its eleventh slot clear of the native tab bar while
    // preserving the room needed for the teacher line in course cards.
    static let daySlotHeight: CGFloat = 41
    // The Web grid uses a 3px row gap on mobile. Keep the native cells on the
    // same rhythm so empty rows do not look stretched apart.
    static let slotGap: CGFloat = 3
    static let dateHeaderHeight: CGFloat = 54

    let day: Int
    let dateText: String?
    let isToday: Bool
    let adjustment: NativeScheduleAdjustment?
    let columnWidth: CGFloat
    let rowHeight: CGFloat
    let compactCards: Bool
    let showsDateHeader: Bool
    let blocks: [NativeScheduleCourseBlock]
    let palette: String
    let showLocation: Bool
    let showTeacher: Bool
    let showPeriod: Bool
    let showWeeks: Bool
    let onCourseSelected: (NativeScheduleCourseBlock) -> Void
    let onEmptySlot: (Int) -> Void
    /// Courses that do not run this week, faded under the others.
    let offWeekBlocks: [NativeScheduleCourseBlock]
    /// The merged week view: the partner's courses that meet one of the user's, named at the foot of that course.
    var coupleClashes: [NativeScheduleCourseBlock] = []
    /// "yyyy-MM-dd" when the column draws the user's 日程; nil for none.
    var agendaDate: String? = nil
    /// The corner of an empty period; nil for the grid's own (8 with a date header, 12 without).
    var cellCornerRadius: CGFloat? = nil

    init(
        day: Int,
        dateText: String?,
        isToday: Bool,
        adjustment: NativeScheduleAdjustment? = nil,
        columnWidth: CGFloat,
        rowHeight: CGFloat,
        compactCards: Bool,
        showsDateHeader: Bool,
        blocks: [NativeScheduleCourseBlock],
        palette: String = "color-glass",
        showLocation: Bool = true,
        showTeacher: Bool = true,
        showPeriod: Bool = true,
        showWeeks: Bool = true,
        onCourseSelected: @escaping (NativeScheduleCourseBlock) -> Void,
        onEmptySlot: @escaping (Int) -> Void,
        offWeekBlocks: [NativeScheduleCourseBlock] = [],
        coupleClashes: [NativeScheduleCourseBlock] = [],
        agendaDate: String? = nil,
        cellCornerRadius: CGFloat? = nil
    ) {
        self.offWeekBlocks = offWeekBlocks
        self.coupleClashes = coupleClashes
        self.agendaDate = agendaDate
        self.cellCornerRadius = cellCornerRadius
        self.day = day
        self.dateText = dateText
        self.isToday = isToday
        self.adjustment = adjustment
        self.columnWidth = columnWidth
        self.rowHeight = rowHeight
        self.compactCards = compactCards
        self.showsDateHeader = showsDateHeader
        self.blocks = blocks
        self.palette = palette
        self.showLocation = showLocation
        self.showTeacher = showTeacher
        self.showPeriod = showPeriod
        self.showWeeks = showWeeks
        self.onCourseSelected = onCourseSelected
        self.onEmptySlot = onEmptySlot
    }

    /// A lane is only needed while course intervals overlap. The old grid
    /// used the maximum lane count for the entire day, which made every
    /// unrelated row render as a half-width empty column when one slot had a
    /// parallel class.
    private func laneCount(for block: NativeScheduleCourseBlock) -> Int {
        let overlapping = blocks.filter {
            $0.startSlot <= block.endSlot && block.startSlot <= $0.endSlot
        }
        return max(1, (overlapping.map(\.lane).max() ?? 0) + 1)
    }

    private func laneCount(forSlot slot: Int) -> Int {
        let active = blocks.filter { ($0.startSlot...$0.endSlot).contains(slot) }
        guard !active.isEmpty else { return 1 }
        return max(1, active.map { laneCount(for: $0) }.max() ?? 1)
    }

    /// The 日程 cell whose several items are listed in a popover.
    @State private var agendaExpanded: String?

    private var agendaChips: [NativeAgendaChip] {
        agenda?.chips(date: agendaDate, rowHeight: rowHeight, gap: Self.slotGap, blocks: blocks) ?? []
    }

    var body: some View {
        let chips = agendaChips
        VStack(spacing: 0) {
            if showsDateHeader {
                VStack(spacing: 3) {
                    Text(dayLabel).font(.system(size: 13, weight: .bold))
                    HStack(spacing: 1) {
                        Text(dateText ?? "--")
                            .font(.system(size: 11, weight: .semibold).monospacedDigit())
                            .lineLimit(1).minimumScaleFactor(0.6)
                        if let adjustment { NativeAdjustmentBadge(kind: adjustment.kind) }
                    }
                    .frame(maxWidth: max(0, columnWidth - 6))
                }
                .foregroundStyle(isToday
                    ? (colorScheme == .dark ? NativeSchedulePalette.RGBA(0x9fd9cf).color : Color.cpuBrand)
                    : NativeScheduleThemeColor.secondary(colorScheme))
                .frame(width: columnWidth, height: Self.dateHeaderHeight - 8)
                .overlay(alignment: .bottom) {
                    if agenda?.headerDot(date: agendaDate) == true { ScheduleAgendaHeaderDot().padding(.bottom, 3) }
                }
                .background {
                    let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
                    NativeScheduleBackgroundSurface()
                        .overlay {
                            if isToday { Color.cpuBrand.opacity(colorScheme == .dark ? 0.18 : 0.10) }
                        }
                        .clipShape(shape)
                        .overlay { shape.strokeBorder(isToday ? Color.cpuBrand : NativeScheduleThemeColor.cellBorder(colorScheme), lineWidth: 1) }
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel("\(dayLabel) \(dateText ?? "")\(adjustment.map { $0.kind == "off" ? "，休息" : "，补班" } ?? "")")
                .padding(.bottom, 8)
            }

            ZStack(alignment: .topLeading) {
                VStack(spacing: Self.slotGap) {
                    ForEach(ScheduleSlot.all, id: \.number) { slot in
                        // The grid-level spatial tap below owns the empty-cell
                        // action. Keeping these cells visual-only means a
                        // long course card can never lose its tap to a
                        // transparent button from an occupied row.
                        slotRow(slot)
                    }
                }
                // A course that does not run this week takes no taps, so the
                // free period under it still adds a course.
                ForEach(offWeekBlocks) { block in
                    let cardHeight = max(
                        34,
                        CGFloat(block.endSlot - block.startSlot + 1) * rowHeight
                            + CGFloat(block.endSlot - block.startSlot) * Self.slotGap
                            - 2
                    )
                    NativeScheduleCourseCard(
                        course: block.course,
                        palette: palette,
                        showLocation: showLocation,
                        showTeacher: showTeacher,
                        showPeriod: showPeriod,
                        showWeeks: showWeeks,
                        compact: compactCards || !NativeScheduleCourseCard.fitsFullLayout(columnWidth: columnWidth, textScale: weekDisplay.textScale)
                    )
                    .overlay(alignment: .bottom) { ScheduleOffWeekTag() }
                    .frame(width: max(12, columnWidth - 2), height: cardHeight)
                    .opacity(0.5)
                    .allowsHitTesting(false)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("非本周，\(block.course.name)")
                    .offset(x: 1, y: CGFloat(block.startSlot - 1) * (rowHeight + Self.slotGap) + 1)
                }
                ForEach(blocks) { block in
                    let blockLaneCount = laneCount(for: block)
                    let laneWidth = columnWidth / CGFloat(blockLaneCount)
                    let cardWidth = max(12, laneWidth - 2)
                    let cardHeight = max(
                        34,
                        CGFloat(block.endSlot - block.startSlot + 1) * rowHeight
                            + CGFloat(block.endSlot - block.startSlot) * Self.slotGap
                            - 2
                    )
                    Button {
                        onCourseSelected(block)
                    } label: {
                        if coupleMerged, let owner = block.owner, let couple {
                            // The merged week: one colour per person, and what the other does meanwhile.
                            ScheduleCouplePersonTile(
                                course: block.course, layer: couple, partner: owner == .partner,
                                compact: compactCards || laneWidth < 70, showLocation: showLocation,
                                note: ScheduleCoupleNote.kind(for: block, clashes: coupleClashes), tiny: blockLaneCount > 2
                            )
                            .frame(width: cardWidth, height: cardHeight)
                        } else if block.owner == .partner {
                            // Somebody else's course in the overlay strip.
                            ScheduleOverlayHollowTile(
                                course: block.course, ownerTitle: couple?.ownerTitle ?? "TA 的课",
                                showLocation: showLocation, together: block.together, tiny: blockLaneCount > 2
                            )
                            .frame(width: cardWidth, height: cardHeight)
                        } else {
                            // Three or more side by side: a card two characters wide keeps the name only.
                            let tiny = blockLaneCount > 2
                            NativeScheduleCourseCard(
                                course: block.course,
                                palette: palette,
                                showLocation: showLocation && !tiny,
                                showTeacher: showTeacher && !tiny,
                                showPeriod: showPeriod && !tiny,
                                showWeeks: showWeeks && !tiny,
                                compact: compactCards || !NativeScheduleCourseCard.fitsFullLayout(columnWidth: columnWidth, textScale: weekDisplay.textScale)
                            )
                            .frame(width: cardWidth, height: cardHeight)
                        }
                    }
                    .buttonStyle(ScheduleCoursePressStyle())
                    // Fix the button's layout and hit rectangle at the same
                    // size as the visible card. This matters for long
                    // rowspan courses whose GeometryReader otherwise leaves
                    // the Button with an undersized intrinsic label.
                    .frame(width: cardWidth, height: cardHeight)
                    .overlay(alignment: .bottomTrailing) { ScheduleOverlapBadge(count: block.hiddenOverlaps) }
                    .contentShape(Rectangle())
                    .scheduleCourseInteractions(block)
                    .scheduleCourseHint(block)
                    .zIndex(10)
                    .offset(
                        x: 1 + CGFloat(block.lane) * laneWidth,
                        y: (CGFloat(block.startSlot - 1) + block.clockShift) * (rowHeight + Self.slotGap) + 1
                    )
                }
                ScheduleAgendaChipLayer(chips: chips, columnWidth: columnWidth, expanded: $agendaExpanded)
                    .zIndex(20)
            }
            // The 日程 during a class are counted on its card.
            .environment(\.scheduleAgendaAttached, agenda?.attached(date: agendaDate, rowHeight: rowHeight, gap: Self.slotGap, blocks: blocks) ?? [:])
            .frame(
                width: columnWidth,
                height: CGFloat(ScheduleSlot.all.count) * rowHeight
                    + CGFloat(max(0, ScheduleSlot.all.count - 1)) * Self.slotGap
            )
            // SwiftUI can deliver a tap to the underlying grid when a card is
            // offset across several rows. Resolve the actual point here first
            // so a course always wins; only a point outside every card creates
            // a new course. A 日程 drawn on top wins over both.
            .highPriorityGesture(
                SpatialTapGesture().onEnded { value in
                    if let chip = chips.last(where: { $0.frame(columnWidth: columnWidth).contains(value.location) }) {
                        ScheduleAgendaChipLayer.tap(chip, agenda: agenda, expanded: &agendaExpanded)
                    } else if let block = block(at: value.location) {
                        onCourseSelected(block)
                    } else if let slot = slot(at: value.location) {
                        onEmptySlot(slot)
                    }
                }
            )
        }
        .frame(width: columnWidth)
    }

    private func block(at point: CGPoint) -> NativeScheduleCourseBlock? {
        // Iterate from the last rendered block so the hit test follows the
        // same topmost ordering SwiftUI uses for overlapping cards.
        for block in blocks.reversed() {
            let blockLaneCount = laneCount(for: block)
            let laneWidth = columnWidth / CGFloat(blockLaneCount)
            let width = max(12, laneWidth - 2)
            let height = max(
                34,
                CGFloat(block.endSlot - block.startSlot + 1) * rowHeight
                    + CGFloat(block.endSlot - block.startSlot) * Self.slotGap
                    - 2
            )
            let rect = CGRect(
                x: 1 + CGFloat(block.lane) * laneWidth,
                y: (CGFloat(block.startSlot - 1) + block.clockShift) * (rowHeight + Self.slotGap) + 1,
                width: width,
                height: height
            )
            guard rect.contains(point) else { continue }
            // The merged week: the line at the foot of the card opens the partner's course.
            if coupleMerged, couple != nil, blockLaneCount < 3,
               case .partner(let theirs) = ScheduleCoupleNote.kind(for: block, clashes: coupleClashes),
               ScheduleCoupleNote.tapArea(in: rect).contains(point) {
                return theirs[0]
            }
            return block
        }
        return nil
    }

    private func slot(at point: CGPoint) -> Int? {
        guard point.y >= 0 else { return nil }
        let stride = rowHeight + Self.slotGap
        let value = Int(floor(point.y / stride)) + 1
        guard ScheduleSlot.all.indices.contains(value - 1) else { return nil }
        return value
    }

    private func slotRow(_ slot: ScheduleSlot) -> some View {
        let rowLaneCount = laneCount(forSlot: slot.number)
        return HStack(spacing: 0) {
            ForEach(0..<rowLaneCount, id: \.self) { lane in
                let laneOccupied = blocks.contains {
                    $0.lane == lane && ($0.startSlot...$0.endSlot).contains(slot.number)
                }
                Group {
                    if laneOccupied {
                        Color.clear
                    } else {
                        ScheduleGlassBackground(
                            cornerRadius: cellCornerRadius ?? (showsDateHeader ? 8 : 12),
                            colors: isToday ? [Color.cpuBrand.opacity(colorScheme == .dark ? 0.08 : 0.045)] : [.clear]
                        )
                    }
                }
                    .frame(width: max(12, columnWidth / CGFloat(rowLaneCount) - 2), height: rowHeight - 2)
                    .frame(width: columnWidth / CGFloat(rowLaneCount), height: rowHeight)
            }
        }
        .contentShape(Rectangle())
    }

    private var dayLabel: String {
        ["周一", "周二", "周三", "周四", "周五", "周六", "周日"].indices.contains(day - 1)
            ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][day - 1]
            : "周\(day)"
    }
}

/// Native Liquid Glass is confined to controls. Course grids retain lightweight
/// gradients so scrolling does not create dozens of live blur surfaces.
@available(iOS 17.0, *)
private struct ScheduleGlassControl: ViewModifier {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let cornerRadius: CGFloat
    var tint: Color? = nil
    var interactive = true

    @ViewBuilder
    func body(content: Content) -> some View {
        if reduceTransparency {
            content.background {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .fill(Color(uiColor: .secondarySystemGroupedBackground))
                    .overlay {
                        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                            .strokeBorder(Color(uiColor: .separator).opacity(0.22), lineWidth: 0.7)
                    }
            }
        } else {
#if compiler(>=6.2)
            if #available(iOS 26.0, *) {
                content.glassEffect(
                    .regular.tint(tint).interactive(interactive && isEnabled && !reduceMotion),
                    in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                )
            } else {
                legacyMaterial(content)
            }
#else
            legacyMaterial(content)
#endif
        }
    }

    private func legacyMaterial(_ content: Content) -> some View {
        content.background {
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .fill(.thinMaterial)
                .overlay {
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .fill(tint ?? .clear)
                }
                .overlay {
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .strokeBorder(LinearGradient(
                            colors: [.white.opacity(0.35), Color(uiColor: .separator).opacity(0.15)],
                            startPoint: .topLeading, endPoint: .bottomTrailing
                        ), lineWidth: 0.7)
                }
        }
    }
}

@available(iOS 17.0, *)
private struct ScheduleGlassBackground: View {
    @Environment(\.colorScheme) private var colorScheme
    let cornerRadius: CGFloat
    var colors: [Color] = [.clear, .clear]
    var border: Color? = nil
    var lineWidth: CGFloat = 0.7

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        NativeScheduleBackgroundSurface(strength: .cell)
            .clipShape(shape)
            .overlay {
                shape.fill(LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing))
            }
            .overlay {
                shape.fill(LinearGradient(
                    stops: [
                        .init(color: .white.opacity(colorScheme == .dark ? 0.08 : 0.32), location: 0),
                        .init(color: .white.opacity(0.02), location: 0.45),
                        .init(color: .clear, location: 1),
                    ],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                ))
            }
            .overlay { shape.strokeBorder(border ?? NativeScheduleThemeColor.cellBorder(colorScheme), lineWidth: lineWidth) }
            .allowsHitTesting(false)
    }
}

@available(iOS 17.0, *)
private struct NativeScheduleCourseCard: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scheduleWeekDisplay) private var display
    let course: NativeScheduleCourse
    let palette: String
    let showLocation: Bool
    let showTeacher: Bool
    let showPeriod: Bool
    let showWeeks: Bool
    var compact = false

    /// The full card sets the name at 18 points inside 14 points of padding on
    /// each side, so it needs room for a four-character name on one line at its
    /// smallest scale. Narrower columns get the compact card, which keeps the
    /// whole classroom: the iPhone Duo's open display held upright and its
    /// closed display turned give columns of about 80 points, where the full
    /// card cut the classroom down to 「@教…」.
    static func fitsFullLayout(columnWidth: CGFloat, textScale: CGFloat) -> Bool {
        columnWidth - 2 - 2 * 14 >= 4 * 18 * 0.85 * textScale
    }

    var body: some View {
        GeometryReader { geometry in
            let shortCard = geometry.size.height < 64
            let location = showLocation ? ScheduleStyleTime.location(course.location) : nil
            let teacher = showTeacher ? clean(course.teacher) : nil
            let details = [
                showPeriod ? clean(course.slotNote) : nil,
                showWeeks ? clean(course.weeks) : nil,
            ].compactMap { $0 }
            let note = details.isEmpty ? nil : details.joined(separator: " · ")
            // Week cards carry the teacher only when the display setting asks
            // for it, on a line of its own: a column is too narrow for
            // 「@教学楼 201 · 李老师」 and the name was the part cut off.
            let weekTeacher = compact && display.showTeacher && !shortCard ? clean(course.teacher) : nil
            let metadata: String? = {
                let values: [String] = compact
                    ? [
                        location.map { "@\($0.trimmingCharacters(in: CharacterSet(charactersIn: "@＠")))" },
                    ].compactMap { $0 }
                    : [
                        location.map { "@\($0.trimmingCharacters(in: CharacterSet(charactersIn: "@＠")))" },
                        teacher,
                    ].compactMap { $0 }
                return values.isEmpty ? nil : values.joined(separator: " · ")
            }()

            VStack(alignment: compact ? .center : .leading, spacing: compact ? 2 : (shortCard ? 3 : 7)) {
                Text(course.name)
                    .font(.system(size: (compact ? 10 : (shortCard ? 14 : 18)) * display.textScale, weight: .bold))
                    // A week card's name takes every line the room and the teacher leave.
                    .lineLimit(compact ? nil : (shortCard ? 2 : 3))
                    .minimumScaleFactor(0.85)
                    .frame(maxWidth: .infinity, alignment: compact ? .center : .leading)
                    .layoutPriority(1)

                if let metadata {
                    Text(metadata)
                        .font(.system(size: (compact ? 9 : 13) * display.textScale, weight: .semibold))
                        .lineLimit(shortCard ? 1 : 2)
                        .minimumScaleFactor(0.85)
                        .frame(maxWidth: .infinity, alignment: compact ? .center : .leading)
                        .layoutPriority(compact ? 2 : 0)
                }

                if let weekTeacher {
                    Text(weekTeacher)
                        .font(.system(size: 9 * display.textScale, weight: .semibold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                        .frame(maxWidth: .infinity, alignment: .center)
                        .opacity(0.86)
                        .layoutPriority(2)
                }

                if !compact, !shortCard, let note {
                    Text(note)
                        .font(.system(size: 11, weight: .regular))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, alignment: compact ? .center : .leading)
                        .opacity(0.86)
                }
            }
            .multilineTextAlignment(compact ? .center : .leading)
            .foregroundStyle(tone.text.color)
            .padding(.horizontal, compact ? 3 : 14)
            .padding(.vertical, shortCard ? 4 : 7)
            .frame(width: geometry.size.width, height: geometry.size.height, alignment: .center)
        }
        .background {
            let shape = RoundedRectangle(cornerRadius: compact ? 9 : 16, style: .continuous)
            shape.fill(LinearGradient(colors: [tone.top.color, tone.bottom.color],
                                      startPoint: .top, endPoint: .bottom))
                .overlay(alignment: .top) {
                    shape.strokeBorder(.white.opacity(colorScheme == .dark ? 0.20 : 0.32), lineWidth: 0.5)
                }
                .overlay { shape.strokeBorder(tone.border.color, lineWidth: 1.5) }
                .allowsHitTesting(false)
        }
        .clipShape(RoundedRectangle(cornerRadius: compact ? 9 : 16, style: .continuous))
        .shadow(color: .black.opacity(colorScheme == .dark ? 0.22 : 0.06),
                radius: compact ? 4 : 8, y: compact ? 2 : 4)
        .accessibilityElement(children: .combine)
    }

    private var tone: NativeSchedulePalette.Tone {
        NativeSchedulePalette.tone(name: course.name, palette: palette, dark: colorScheme == .dark)
    }

    private func clean(_ value: String?) -> String? {
        guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else {
            return nil
        }
        return value
    }
}

/// The course sheet opened by a tap: the quick look at its content height.
/// "编辑" opens the editor as a sheet of its own over it, and closing the
/// editor closes both.
@available(iOS 17.0, *)
private struct NativeCourseQuickLookSheet: View {
    let selection: SelectedCourse
    @ObservedObject var store: NativeScheduleStore
    @ObservedObject private var agenda = NativeAgendaService.shared
    @Environment(\.dismiss) private var dismiss

    /// The 日程 on this meeting's date that fall in its time or name the course.
    private var relatedAgenda: [NativeAgendaOccurrence] {
        guard let date = selection.date, !store.isReadOnly else { return [] }
        let name = selection.course.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let start = selection.startTime.flatMap(NativeAgendaRules.minutes)
        let end = selection.endTime.flatMap(NativeAgendaRules.minutes)
        return agenda.on(date).filter { entry in
            if name.count >= 2, entry.item.title.contains(name) || entry.item.note.contains(name) { return true }
            guard let start, let end, let begins = NativeAgendaRules.minutes(entry.item.start) else { return false }
            let ends = NativeAgendaRules.minutes(entry.item.end) ?? begins
            return begins < end && ends >= start
        }
    }

    /// Every open homework of this course, on any day; not for the partner's courses.
    private var homework: [NativeAgendaOccurrence] {
        guard !store.isReadOnly, !selection.partner else { return [] }
        return NativeAgendaRules.homework(agenda.items, course: selection.course.name)
            .map { NativeAgendaOccurrence(item: $0, date: $0.date, done: false) }
    }

    /// The homework of this course already ticked off, for the folded 「已完成 · N」.
    private var finishedHomework: [NativeAgendaOccurrence] {
        guard !store.isReadOnly, !selection.partner else { return [] }
        return NativeAgendaRules.finishedHomework(agenda.items, course: selection.course.name)
            .map { NativeAgendaOccurrence(item: $0, date: $0.date, done: true) }
    }

    @State private var editing = false
    @State private var progress: ScheduleCourseTermProgress?

    var body: some View {
        ScheduleCourseQuickLook(
            course: selection.course,
            schedule: selection.schedule,
            ownerTitle: selection.ownerTitle,
            related: relatedAgenda,
            homework: homework,
            finishedHomework: finishedHomework,
            onOpenAgenda: { entry in
                dismiss()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { agenda.open(entry) }
            },
            onToggleAgenda: { agenda.toggle($0) },
            onAddAgenda: agenda.available && selection.date != nil && !store.isReadOnly ? {
                let date = selection.date, start = selection.startTime
                dismiss()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { agenda.openNew(date: date, start: start) }
            } : nil,
            occurrenceNote: selection.occurrenceNote,
            progress: progress,
            hidden: selection.hidden,
            // Only a course covered by priority on the user's own timetable can be
            // brought forward; the partner's and the strip's +N are only listed.
            onPrefer: store.isReadOnly ? nil : selection.covering.map { covering in
                { item in
                    try await store.preferCourse(
                        named: item.name, over: covering,
                        here: Set(selection.hidden.filter { $0.restoreDate == nil }.map(\.name) + [covering]),
                        elsewhere: selection.meetingInTerm?(item.name) ?? []
                    )
                    dismiss()
                }
            },
            cancelled: selection.cancelled != nil,
            onRestore: store.isReadOnly ? nil : selection.cancelled.map { meeting in
                {
                    try await store.changeOccurrence(keys: meeting.keys, date: meeting.date, to: nil)
                    dismiss()
                }
            },
            onRestoreHidden: store.isReadOnly ? nil : { item in
                guard let date = item.restoreDate else { return }
                try await store.changeOccurrence(keys: item.restoreKeys, date: date, to: nil)
                dismiss()
            },
            onEdit: store.isReadOnly || selection.ownerTitle != nil
                || (selection.cancelled == nil && selection.occurrenceNote != nil
                    && selection.wholeCourse.isEmpty) ? nil : { editing = true },
            readOnlyNotice: selection.readOnlyNotice
        )
        .sheet(isPresented: $editing, onDismiss: { dismiss() }) {
            NativeCourseEditorSheet(selection: selection.wholeCourse.first ?? selection, store: store)
                .presentationDetents([.large])
                .presentationDragIndicator(.visible)
                .padPageSheet()
        }
        .task(id: selection.id) {
            // 本学期课时 is counted from the whole term; a snapshot of one week cannot tell.
            // The partner's saved timetable already holds their whole term on the device.
            let source = selection.partner ? selection.partnerSnapshot : store.latestSnapshot
            guard let snapshot = source, snapshot.completeSemester else {
                progress = nil
                return
            }
            progress = .loading
            let name = selection.course.name
            let timeline = await Task.detached(priority: .userInitiated) {
                ScheduleCoursePeriodTimeline(course: name, in: NativeScheduleOccurrences.make(snapshot))
            }.value
            // A period counts from its own bell: the card waits for the next
            // one and counts again for as long as it stays open.
            while !Task.isCancelled {
                let now = Date()
                progress = .of(timeline, at: now)
                guard let next = timeline.nextEnd(after: now) else { return }
                do { try await Task.sleep(for: .seconds(next.timeIntervalSince(now) + 0.1)) } catch { return }
            }
        }
    }
}

@available(iOS 17.0, *)
private struct NativeCourseEditorSheet: View {
    let selection: SelectedCourse?
    @ObservedObject var store: NativeScheduleStore
    let defaultDay: Int
    let defaultWeek: Int
    let defaultStartSlot: Int
    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var teacher: String
    @State private var note: String
    /// The "when it meets" groups. The first is the block being edited; more
    /// can be added, and each may pick periods that are not consecutive.
    @State private var arrangements: [ArrangementDraft]
    /// Show this course in front of the ones it overlaps.
    @State private var preferred: Bool
    /// Stays on while a saved sheet slides away, so 保存 does not light up again under it.
    @State private var saving = false
    /// A save that failed, shown in 课程未能保存.
    @State private var errorMessage: String?
    /// Academic courses deleted this term, listed under 已删除的课程.
    @State private var deletedCount = 0
    @State private var confirmingDelete = false
    @FocusState private var focusedField: EditorField?
    @ScaledMetric(relativeTo: .caption) private var weekChipWidth: CGFloat = 44
    @ScaledMetric(relativeTo: .caption) private var slotChipWidth: CGFloat = 54
    @ScaledMetric(relativeTo: .body) private var noteHeight: CGFloat = 120
    /// The form as it opened. Once it differs, a swipe down no longer closes
    /// the sheet and 取消 asks before the edits are thrown away.
    private let initialForm: FormSnapshot
    /// The arrangement of the block that was opened: the only one whose weeks
    /// can hold a moved meeting.
    private let editedArrangementID: UUID

    private enum EditorField: Hashable { case name, teacher, note }

    private struct FormSnapshot: Equatable {
        let name: String
        let teacher: String
        let note: String
        let preferred: Bool
        let arrangements: [ArrangementDraft]
    }

    init(selection: SelectedCourse?, store: NativeScheduleStore, defaultDay: Int = 1, defaultWeek: Int = 1, defaultStartSlot: Int = 1) {
        self.selection = selection
        self.store = store
        self.defaultDay = defaultDay
        self.defaultWeek = defaultWeek
        self.defaultStartSlot = defaultStartSlot
        let course = selection?.course
        _name = State(initialValue: course?.name ?? "")
        _teacher = State(initialValue: course?.teacher ?? "")
        // The card shows the period label of a merged block; the field holds only what was written.
        _note = State(initialValue: course?.editableNote ?? "")
        _preferred = State(initialValue: course.map {
            NativeSchedulePriority.value(of: $0.name, in: store.displayPriorities) > 0
        } ?? false)
        let start = selection?.startSlot ?? defaultStartSlot
        let end = max(start, selection?.endSlot ?? min(defaultStartSlot + 1, ScheduleSlot.all.count))
        // A course added from an empty period starts on the week on screen only.
        let list = course?.weekList ?? [defaultWeek]
        let ownTime = course.flatMap { NativeCourseTime(start: $0.customStartTime, end: $0.customEndTime) }
        let firstArrangement = ArrangementDraft(
            day: selection?.day ?? defaultDay,
            slots: Set(start...end),
            weeks: NativeCourseWeekPattern.detect(list, weekCount: Self.weekCount(store: store, defaultWeek: defaultWeek, course: course)),
            location: course?.location ?? "",
            timeMode: ownTime != nil,
            startMinutes: ownTime?.startMinutes,
            endMinutes: ownTime?.endMinutes
        )
        _arrangements = State(initialValue: [firstArrangement])
        editedArrangementID = firstArrangement.id
        initialForm = FormSnapshot(
            name: course?.name ?? "", teacher: course?.teacher ?? "",
            note: course?.editableNote ?? "",
            preferred: course.map { NativeSchedulePriority.value(of: $0.name, in: store.displayPriorities) > 0 } ?? false,
            arrangements: [firstArrangement])
    }

    private var hasChanges: Bool {
        FormSnapshot(name: name, teacher: teacher, note: note,
                     preferred: preferred, arrangements: arrangements) != initialForm
    }

    /// 保存 lights up once something changed and the form is complete.
    private var canSave: Bool { hasChanges && problem == nil }

    private struct ArrangementDraft: Identifiable, Equatable {
        let id = UUID()
        var day: Int
        var slots: Set<Int>
        var weeks: NativeCourseWeekPattern
        /// The room of this arrangement; a lecture and its lab meet in different rooms.
        var location: String
        /// Meets at its own time instead of on the periods (a lecture, a lab);
        /// `slots` are then kept only for switching back.
        var timeMode = false
        /// Minutes since midnight.
        var startMinutes: Int?
        var endMinutes: Int?

        /// Same contents; the id only tells rows apart in the list.
        static func == (lhs: Self, rhs: Self) -> Bool {
            lhs.day == rhs.day && lhs.slots == rhs.slots && lhs.weeks == rhs.weeks && lhs.location == rhs.location
                && lhs.timeMode == rhs.timeMode
                && lhs.startMinutes == rhs.startMinutes && lhs.endMinutes == rhs.endMinutes
        }
    }

    /// The bell schedule the editor's period chips show.
    private static var periodClocks: [(number: Int, start: String, end: String)] { ScheduleSlot.all.map { (number: $0.number, start: $0.start, end: $0.end) } }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let selection, selection.course.custom || selection.course.orphaned {
                        editorCard { courseStatusCard(selection.course) }
                    }

                    editorSectionTitle("课程")
                    editorCard { identityFields }

                    ForEach($arrangements) { $arrangement in
                        arrangementCard($arrangement)
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Button {
                            withAnimation(.snappy(duration: 0.2)) {
                                // Ready to save as it is: periods 1–2, and the weeks and room of the one above.
                                let last = arrangements.last
                                arrangements.append(ArrangementDraft(
                                    day: last?.day ?? defaultDay,
                                    slots: Set([1, 2].filter { $0 <= ScheduleSlot.all.count }),
                                    weeks: last?.weeks ?? NativeCourseWeekPattern(),
                                    location: last?.location ?? ""
                                ))
                            }
                        } label: {
                            Label("再加一个上课时间", systemImage: "plus")
                                .font(.body.weight(.medium))
                                .frame(maxWidth: .infinity, minHeight: 48)
                                .background(Color(uiColor: .secondarySystemGroupedBackground),
                                            in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(Color.cpuBrand)
                        .disabled(saving)
                        Text("一周上几次就加几个，教室和周次可分别设置。")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.horizontal, 4)
                    }

                    let overlapping = overlappingNames
                    if !overlapping.isEmpty || preferred {
                        editorCard {
                            Toggle(isOn: $preferred) {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text("优先显示这门课")
                                    Text(overlapping.isEmpty
                                         ? "和别的课重叠时，重叠的节次只显示这门课。"
                                         : "和\(overlapping.map { "「\($0)」" }.joined())重叠的节次只显示这门课，其他课程仍保留在课表里。")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                            .tint(.cpuBrand)
                            .disabled(saving)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 10)
                        }
                    }

                    editorSectionTitle("备注")
                    editorCard { noteField }

                    if deletedCount > 0 {
                        editorCard {
                            NavigationLink {
                                ScheduleDeletedCoursesView(store: store)
                            } label: {
                                HStack(spacing: 12) {
                                    Text("已删除的课程")
                                        .foregroundStyle(.primary)
                                    Spacer(minLength: 8)
                                    Text("\(deletedCount) 门")
                                        .monospacedDigit()
                                        .foregroundStyle(.secondary)
                                    Image(systemName: "chevron.right")
                                        .font(.footnote.weight(.semibold))
                                        .foregroundStyle(.tertiary)
                                }
                                .frame(minHeight: 48)
                                .padding(.horizontal, 14)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .disabled(saving)
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(selection == nil ? "添加课程" : "编辑课程")
            .navigationBarTitleDisplayMode(.inline)
            .task { await loadDeletedCount() }
            .interactiveDismissDisabled(saving || hasChanges)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { cancelButton }
                if let course = selection?.course {
                    ToolbarItem(placement: .primaryAction) { deleteButton(course) }
                }
                ToolbarItem(placement: .confirmationAction) {
                    // The checkmark stays while saving, only disabled, so the
                    // toolbar does not change under the closing sheet.
                    Button { saveCourse() } label: { Label("保存", systemImage: "checkmark") }
                        .scheduleSaveButtonStyle()
                        .disabled(saving || !canSave)
                }
            }
            .alert("课程未能保存", isPresented: Binding(
                get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } }
            )) {
                Button("知道了", role: .cancel) {}
            } message: {
                Text(errorMessage ?? "")
            }
        }
    }

    private func editorSectionTitle(_ title: String) -> some View {
        Text(title)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.secondary)
            .padding(.horizontal, 4)
    }

    /// 课程名称 and 教师, each labelled above its own box; return moves from one to the next.
    private var identityFields: some View {
        VStack(alignment: .leading, spacing: 20) {
            identityInput("课程名称", requirement: "必填", text: $name, field: .name)
            identityInput("教师", requirement: "选填", text: $teacher, field: .teacher)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 16)
    }

    private func identityInput(_ title: String, requirement: String, text: Binding<String>, field: EditorField) -> some View {
        let focused = focusedField == field
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                Text(requirement)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .accessibilityHidden(true)
            TextField(title, text: text, prompt: Text(""))
                .textFieldStyle(.plain)
                .font(.body)
                .foregroundStyle(.primary)
                .focused($focusedField, equals: field)
                .submitLabel(field == .name ? .next : .done)
                .onSubmit { focusedField = field == .name ? .teacher : nil }
                .padding(12)
                .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                .background(Color.primary.opacity(0.035), in: RoundedRectangle(cornerRadius: 12))
                .overlay {
                    RoundedRectangle(cornerRadius: 12)
                        .strokeBorder(focused ? Color.cpuBrand : Color(uiColor: .separator).opacity(0.55),
                                      lineWidth: focused ? 1.5 : 1)
                        .allowsHitTesting(false)
                }
                .disabled(saving)
                .accessibilityLabel("\(title)，\(requirement)")
        }
    }

    /// 备注 over several lines, so a longer note can be read while it is typed.
    private var noteField: some View {
        TextEditor(text: $note)
            .font(.body)
            .frame(height: noteHeight)
            .scrollContentBackground(.hidden)
            .focused($focusedField, equals: .note)
            .overlay(alignment: .topLeading) {
                if note.isEmpty {
                    Text("记录作业、考试安排或课堂提醒…")
                        .font(.body)
                        .foregroundStyle(.tertiary)
                        .padding(.horizontal, 5)
                        .padding(.vertical, 8)
                        .allowsHitTesting(false)
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .disabled(saving)
            .accessibilityLabel("备注（选填）")
    }

    /// An xmark that closes; once something was edited, a menu whose one
    /// item throws the edits away, so they are never lost to a stray tap.
    @ViewBuilder
    private var cancelButton: some View {
        if hasChanges {
            Menu {
                Button(role: .destructive) { dismiss() } label: { Label("放弃修改", systemImage: "trash") }
            } label: {
                Label("取消", systemImage: "xmark")
            }
            .scheduleDismissButtonStyle()
            .disabled(saving)
        } else {
            Button { dismiss() } label: { Label("取消", systemImage: "xmark") }
                .scheduleDismissButtonStyle()
                .disabled(saving)
        }
    }

    /// A red trash that asks first: one tap used to delete the course at once.
    private func deleteButton(_ course: NativeScheduleCourse) -> some View {
        Button(role: .destructive) { confirmingDelete = true } label: { Label("删除", systemImage: "trash") }
            .tint(.red)
            .disabled(saving)
            .confirmationDialog("删除「\(course.name)」？", isPresented: $confirmingDelete, titleVisibility: .visible) {
                Button("删除", role: .destructive) { deleteCourse() }
                Button("取消", role: .cancel) {}
            } message: {
                Text("会删除它在这个时间的全部上课安排。")
            }
    }

    private var canRestoreOriginalCourse: Bool {
        guard let course = selection?.course else { return false }
        return course.customId != nil && course.sourceKey != nil
    }

    @ViewBuilder
    private func editorCard<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 0, content: content)
            .background(Color(uiColor: .secondarySystemGroupedBackground))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    @ViewBuilder
    private func editorFieldRow<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        HStack(spacing: 12) {
            Text(title)
                .font(.body)
                .foregroundStyle(.primary)
            Spacer(minLength: 8)
            content()
                .font(.body)
                .foregroundStyle(.primary)
                .frame(maxWidth: 190, alignment: .trailing)
        }
        .frame(minHeight: 48)
        .padding(.horizontal, 14)
        .overlay(alignment: .bottom) {
            Divider().padding(.horizontal, 14)
        }
    }

    @ViewBuilder
    private func courseStatusCard(_ course: NativeScheduleCourse) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(course.orphaned ? "这门课的安排需要核对" : statusTitle(for: course))
                .font(.subheadline.weight(.semibold))
            Text(statusMessage(for: course))
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if course.orphaned {
                Text("继续用自己的安排，可保留为自定义课程；以教务为准，可选择“使用教务安排”。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Button("保留为自定义课程") { saveCourse(keepAsCustom: true) }
                    .disabled(saving || problem != nil)
            }
        }
        .padding(.vertical, 4)
    }

    private func statusTitle(for course: NativeScheduleCourse) -> String {
        if course.custom { return "自定义课程" }
        if course.sourceKey != nil { return "已编辑课程" }
        return "教务课程"
    }

    private func statusMessage(for course: NativeScheduleCourse) -> String {
        if course.orphaned {
            return "当前教务课表与保存编辑时的信息未能对应，可能是时间、周次、老师或地点变化，不表示课程已取消。这里仍保留着你的编辑。"
        }
        if course.sourceKey != nil {
            return "这是你编辑过的课程，可通过“使用教务安排”移除个人修改。"
        }
        if course.custom {
            return "这是你添加或保留的自定义课程，不属于教务课表。"
        }
        return "这是来自教务系统的课程安排。"
    }

    // MARK: Checking the form

    /// The first thing keeping the form from being saved, nil when it can be.
    private var problem: String? {
        if name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "请填写课程名称" }
        if arrangements.isEmpty { return "请至少添加一组上课安排" }
        for index in arrangements.indices {
            if let problem = arrangementProblem(index) { return problem }
        }
        return nil
    }

    /// What one arrangement still lacks: 「第 2 组安排：请至少选择一节」.
    private func arrangementProblem(_ index: Int) -> String? {
        guard arrangements.indices.contains(index) else { return nil }
        let draft = arrangements[index]
        let prefix = arrangements.count > 1 ? "第 \(index + 1) 组安排：" : ""
        if draft.timeMode, draftTime(draft) == nil { return prefix + "结束时间要晚于开始时间" }
        if drawnSlots(draft).filter({ (1...ScheduleSlot.all.count).contains($0) }).isEmpty { return prefix + "请至少选择一节" }
        if draft.weeks.weeks(weekCount: weekCount).isEmpty { return prefix + "请至少选择一周" }
        return nil
    }

    // MARK: Saving

    private func saveCourse(keepAsCustom: Bool = false) {
        guard problem == nil, !saving else { return }
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let resolved = arrangements.map { draft in
            NativeCourseArrangement(
                day: draft.day,
                slots: drawnSlots(draft).filter { (1...ScheduleSlot.all.count).contains($0) },
                weekList: draft.weeks.weekList(weekCount: weekCount),
                time: draftTime(draft),
                location: draft.location.trimmingCharacters(in: .whitespacesAndNewlines)
            )
        }
        guard let first = resolved.first, let firstRun = first.runs.first else { return }
        let source = selection?.course
        let editingSourceKey: String? = source.flatMap {
            // A pure custom course has no official source to hide or restore.
            if $0.customId != nil, $0.sourceKey == nil { return nil }
            return nativeCourseEditKey(
                day: selection?.day ?? first.day,
                bigSlot: selection?.bigSlot ?? (firstRun.lowerBound + 1) / 2,
                course: $0
            )
        }
        let savedSourceKey = keepAsCustom ? nil : editingSourceKey
        // The first block keeps the identity of the course being edited; every
        // further block is saved as a plain custom item of the same course.
        let items = NativeCourseArrangement.customItems(
            details: .init(name: trimmedName, teacher: teacher, location: first.location ?? "", note: note),
            arrangements: resolved,
            primaryID: source?.customId ?? "custom-\(UUID().uuidString.lowercased())",
            primarySourceKey: savedSourceKey,
            makeID: { "custom-\(UUID().uuidString.lowercased())" }
        )
        focusedField = nil
        saving = true
        Task { @MainActor in
            do {
                try await store.updateScheduleEdits { edits in
                    if let source {
                        if let customId = source.customId {
                            edits.custom.removeAll { $0.id == customId }
                        } else {
                            if !keepAsCustom, let key = editingSourceKey, !key.isEmpty && !edits.hidden.contains(key) {
                                edits.hidden.append(key)
                            }
                            if let editingSourceKey {
                                edits.custom.removeAll { $0.sourceKey == editingSourceKey }
                            }
                        }
                    }
                    let ids = Set(items.map(\.id))
                    edits.custom.removeAll { ids.contains($0.id) }
                    edits.custom.append(contentsOf: items)
                    let priorityKey = NativeSchedulePriority.key(trimmedName)
                    if !preferred {
                        edits.priority[priorityKey] = nil
                    } else if (edits.priority[priorityKey] ?? 0) <= 0
                                || edits.priority.contains(where: { $0.key != priorityKey && $0.value >= edits.priority[priorityKey] ?? 0 }) {
                        // In front of every course that already has a priority.
                        edits.priority[priorityKey] = NativeSchedulePriority.top(in: edits.priority)
                    }
                }
                // `saving` stays on while the sheet goes away.
                dismiss()
            } catch {
                errorMessage = error.localizedDescription
                saving = false
            }
        }
    }

    /// How many academic courses were deleted and not replaced by an edited copy.
    private func loadDeletedCount() async {
        guard !store.isReadOnly else { return }
        do {
            deletedCount = ScheduleDeletedCoursesView.deletedKeys(in: try await store.loadScheduleEdits()).count
        } catch {
            deletedCount = 0
        }
    }

    private func deleteCourse() {
        guard let source = selection?.course else { return }
        saving = true
        Task { @MainActor in
            do {
                let key = nativeCourseEditKey(day: selection?.day ?? 1, bigSlot: selection?.bigSlot ?? 1, course: source)
                try await store.updateScheduleEdits { edits in
                    if let customId = source.customId {
                        edits.custom.removeAll { $0.id == customId }
                    } else {
                        if !key.isEmpty && !edits.hidden.contains(key) { edits.hidden.append(key) }
                        edits.custom.removeAll { $0.sourceKey == key }
                    }
                }
                // `saving` stays on while the sheet goes away.
                dismiss()
            } catch {
                errorMessage = error.localizedDescription
                saving = false
            }
        }
    }

    private func restoreOriginal(sourceKey: String) {
        saving = true
        Task { @MainActor in
            do {
                try await store.updateScheduleEdits { edits in
                    edits.hidden.removeAll { $0 == sourceKey }
                    edits.custom.removeAll { $0.sourceKey == sourceKey }
                }
                // `saving` stays on while the sheet goes away.
                dismiss()
            } catch {
                errorMessage = error.localizedDescription
                saving = false
            }
        }
    }

    private func dayLabel(_ value: Int) -> String {
        ["周一", "周二", "周三", "周四", "周五", "周六", "周日"].indices.contains(value - 1)
            ? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][value - 1] : "周\(value)"
    }

    // MARK: Weeks

    /// The last week of the term, from the weeks the site lists; never before
    /// the last week the course already meets in, so saving keeps that week.
    private static func weekCount(store: NativeScheduleStore, defaultWeek: Int, course: NativeScheduleCourse?) -> Int {
        let values = (store.result?.weeks ?? []).compactMap { Int($0.value) }.filter { $0 > 0 }
        return max(values.max() ?? 20, defaultWeek, course?.weekList.max() ?? 0, 1)
    }

    private var weekCount: Int { Self.weekCount(store: store, defaultWeek: defaultWeek, course: selection?.course) }

    /// The weeks in which a meeting of this course has been moved. The site has
    /// already taken that week out of the course and shows the moved meeting on
    /// its own, so the week is left as it is until the meeting is put back.
    private var lockedWeeks: Set<Int> {
        guard let course = selection?.course, let weeks = store.calendar?.weeks else { return [] }
        let keys = Set(course.editKeys)
        guard !keys.isEmpty else { return [] }
        let moved = (store.occurrenceChanges ?? []).filter { !$0.isCancelled && keys.contains($0.key) }
        return Set(moved.compactMap { change in
            weeks.first { $0.days.contains(change.date) || ($0.monday <= change.date && change.date <= $0.sunday && !$0.monday.isEmpty) }?.week
        })
    }

    /// The locked weeks of an arrangement, and those of them it meets in as it opened.
    private func locks(_ draft: ArrangementDraft) -> (locked: Set<Int>, held: Set<Int>) {
        guard draft.id == editedArrangementID else { return ([], []) }
        let locked = lockedWeeks
        guard !locked.isEmpty, let opened = initialForm.arrangements.first else { return ([], []) }
        return (locked, locked.intersection(opened.weeks.weeks(weekCount: weekCount)))
    }

    private func lockedWeeksText(_ weeks: Set<Int>) -> String {
        "第 " + weeks.sorted().map(String.init).joined(separator: "、") + " 周"
    }

    /// Every change of weeks passes here: a pattern that would add or drop a
    /// locked week becomes 自选 with that week left as it was.
    private func weekBinding(_ arrangement: Binding<ArrangementDraft>) -> Binding<NativeCourseWeekPattern> {
        let (locked, held) = locks(arrangement.wrappedValue)
        let count = weekCount
        return Binding(
            get: { arrangement.wrappedValue.weeks },
            set: { pattern in
                var next = pattern
                if !locked.isEmpty {
                    let selected = Set(next.weeks(weekCount: count))
                    let kept = selected.subtracting(locked).union(held)
                    if kept != selected { next = NativeCourseWeekPattern(kind: .custom, custom: kept) }
                }
                arrangement.wrappedValue.weeks = next
            }
        )
    }

    /// 每周 / 单周 / 双周 / 自选; 自选 starts from the weeks the pattern gave.
    private func weekKindBinding(_ weeks: Binding<NativeCourseWeekPattern>) -> Binding<NativeCourseWeekPattern.Kind> {
        let count = weekCount
        return Binding(
            get: { weeks.wrappedValue.kind },
            set: { kind in
                var pattern = weeks.wrappedValue
                if kind == .custom, pattern.kind != .custom {
                    pattern.custom = Set(pattern.weeks(weekCount: count))
                }
                pattern.kind = kind
                weeks.wrappedValue = pattern
            }
        )
    }

    /// The weeks control of one arrangement: the pattern, then 从 and 到 or the week chips.
    @ViewBuilder
    private func weekFields(_ arrangement: Binding<ArrangementDraft>) -> some View {
        let weeks = weekBinding(arrangement)
        let pattern = weeks.wrappedValue
        let (locked, held) = locks(arrangement.wrappedValue)
        let count = weekCount
        VStack(alignment: .leading, spacing: 10) {
            Text("周次")
                .font(.body)
                .foregroundStyle(.primary)
                .accessibilityHidden(true)
            Picker("周次", selection: weekKindBinding(weeks).animation(.snappy(duration: 0.2))) {
                Text("每周").tag(NativeCourseWeekPattern.Kind.every)
                Text("单周").tag(NativeCourseWeekPattern.Kind.odd)
                Text("双周").tag(NativeCourseWeekPattern.Kind.even)
                Text("自选").tag(NativeCourseWeekPattern.Kind.custom)
            }
            .pickerStyle(.segmented)
            .disabled(saving)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        if pattern.kind == .custom {
            weekChipPicker(weeks, locked: locked, held: held)
                .padding(.horizontal, 14)
                .padding(.bottom, 10)
        } else {
            editorFieldRow("从") {
                Picker("从", selection: Binding(
                    get: { min(max(1, pattern.first), count) },
                    set: { first in
                        var next = weeks.wrappedValue
                        next.first = first
                        if let last = next.last, last < first { next.last = first }
                        weeks.wrappedValue = next
                    }
                )) {
                    ForEach(1...count, id: \.self) { week in
                        // A held week stays inside the range.
                        Text("第 \(week) 周").tag(week).disabled(week > (held.min() ?? count))
                    }
                }
                .labelsHidden()
                .pickerStyle(.menu)
                .disabled(saving)
            }
            editorFieldRow("到") {
                Picker("到", selection: Binding(
                    get: { pattern.resolvedLast(weekCount: count) },
                    set: { last in
                        var next = weeks.wrappedValue
                        // The last week is saved as open-ended, so a longer term still includes it.
                        next.last = last >= count ? nil : last
                        weeks.wrappedValue = next
                    }
                )) {
                    ForEach(min(max(1, pattern.first), count)...count, id: \.self) { week in
                        Text(week == count ? "第 \(week) 周（最后一周）" : "第 \(week) 周").tag(week)
                            .disabled(week < (held.max() ?? 1))
                    }
                }
                .labelsHidden()
                .pickerStyle(.menu)
                .disabled(saving)
            }
        }
        if !locked.isEmpty {
            Text("\(lockedWeeksText(locked))有调课，恢复原安排后可取消勾选。")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 14)
                .padding(.bottom, 10)
        }
    }

    // MARK: One arrangement

    /// One "when it meets" group: weekday, periods or a time, weeks and room.
    private func arrangementCard(_ arrangement: Binding<ArrangementDraft>) -> some View {
        let draft = arrangement.wrappedValue
        let index = arrangements.firstIndex { $0.id == draft.id } ?? 0
        // Times filled in for a new course are only a start: no overlap until it has a name.
        let overlaps = name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? [] : conflictOverlaps(draft)
        let issue = arrangementProblem(index)
        let weeks = draft.weeks.weeks(weekCount: weekCount)
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(arrangements.count > 1 ? "上课安排 \(index + 1)" : "上课安排")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.secondary)
                Spacer(minLength: 8)
                if index == 0, canRestoreOriginalCourse, let sourceKey = selection?.course.sourceKey {
                    Button("使用教务安排") { restoreOriginal(sourceKey: sourceKey) }
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color.cpuBrand)
                        .disabled(saving)
                }
            }
            .padding(.horizontal, 4)
            editorCard {
                editorFieldRow("星期") {
                    Picker("星期", selection: arrangement.day) {
                        ForEach(1...7, id: \.self) { Text(dayLabel($0)).tag($0) }
                    }
                    .labelsHidden()
                    .pickerStyle(.menu)
                    .disabled(saving)
                }
                // Lectures, labs and the like do not follow the periods: they take a start and an end instead.
                editorFieldRow("方式") {
                    Picker("填写方式", selection: Binding(
                        get: { draft.timeMode },
                        set: { setTimeMode(arrangement, $0) }
                    )) {
                        Text("按节次").tag(false)
                        Text("按时间").tag(true)
                    }
                    .labelsHidden()
                    .pickerStyle(.segmented)
                    .disabled(saving)
                }
                if draft.timeMode {
                    editorFieldRow("开始") {
                        timePicker(arrangement.startMinutes, label: "开始时间",
                                   range: CourseClockPicker.selectableRange(
                                       earliest: 0, latest: draft.endMinutes.map { $0 - 1 } ?? CourseClockPicker.lastMinuteOfDay))
                    }
                    editorFieldRow("结束") {
                        timePicker(arrangement.endMinutes, label: "结束时间",
                                   range: CourseClockPicker.selectableRange(
                                       earliest: draft.startMinutes.map { $0 + 1 } ?? 0, latest: CourseClockPicker.lastMinuteOfDay))
                    }
                    Text(timeSummary(draft))
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                } else {
                    slotChipPicker(arrangement.slots)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .overlay(alignment: .bottom) { Divider().padding(.horizontal, 14) }
                }
                weekFields(arrangement)
                editorFieldRow("教室") {
                    TextField("教室", text: arrangement.location, prompt: Text("选填"))
                        .multilineTextAlignment(.trailing)
                        .disabled(saving)
                        .accessibilityLabel("教室，选填")
                }
                if arrangements.count > 1 {
                    ArrangementRemoveButton {
                        withAnimation(.snappy(duration: 0.2)) {
                            guard arrangements.count > 1 else { return }
                            arrangements.removeAll { $0.id == draft.id }
                        }
                    }
                    .disabled(saving)
                }
            }
            Group {
                if let issue {
                    Text(issue)
                        .foregroundStyle(.red)
                } else if !weeks.isEmpty {
                    Text("\(NativeCourseArrangement.weekSummary(weeks))，共 \(weeks.count) 次")
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                }
            }
            .font(.caption)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 4)
            ForEach(overlaps, id: \.name) { overlap in
                // A hint only: overlapping courses can still be saved.
                Label("与「\(overlap.name)」\(overlapText(overlap, day: draft.day))重叠", systemImage: "exclamationmark.triangle")
                    .font(.caption)
                    .foregroundStyle(.orange)
                    .padding(.horizontal, 4)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    /// 「周三 第 3–4 节、第 1-16 周」.
    private func overlapText(_ overlap: NativeCourseArrangement.Overlap, day: Int) -> String {
        let slots = overlap.startSlot == overlap.endSlot
            ? "第 \(overlap.startSlot) 节" : "第 \(overlap.startSlot)–\(overlap.endSlot) 节"
        let weeks = overlap.weeks.isEmpty ? Array(1...weekCount) : overlap.weeks
        return "\(dayLabel(day)) \(slots)、\(NativeCourseArrangement.weekSummary(weeks))"
    }

    /// 移除这组安排 at the foot of a group, which asks first.
    private struct ArrangementRemoveButton: View {
        let onRemove: () -> Void
        @State private var confirming = false

        var body: some View {
            Button("移除这组安排", role: .destructive) { confirming = true }
                .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                .padding(.horizontal, 14)
                .confirmationDialog("移除这组上课安排？", isPresented: $confirming, titleVisibility: .visible) {
                    Button("移除", role: .destructive, action: onRemove)
                    Button("取消", role: .cancel) {}
                } message: {
                    Text("其他安排保留，保存后生效。")
                }
        }
    }

    /// Every course some arrangement of this one sits on top of.
    private var overlappingNames: [String] {
        var names: [String] = []
        let own = name.trimmingCharacters(in: .whitespacesAndNewlines)
        for draft in arrangements {
            // A priority is per course name, so it cannot rank a course against itself.
            for overlap in conflictOverlaps(draft) where !names.contains(overlap.name) && overlap.name != own {
                names.append(overlap.name)
            }
        }
        return names
    }

    /// Courses already on the timetable that this group would overlap, other
    /// than the course being edited.
    private func conflictOverlaps(_ draft: ArrangementDraft) -> [NativeCourseArrangement.Overlap] {
        guard let result = store.result else { return [] }
        return NativeCourseArrangement(day: draft.day, slots: drawnSlots(draft),
                                       weekList: draft.weeks.weekList(weekCount: weekCount), time: draftTime(draft))
            .overlaps(in: result.cells, ignoring: Set([selection?.course.id].compactMap { $0 }), clock: { slot in
                ScheduleSlot.all.first { $0.number == slot }.map { (start: $0.start, end: $0.end) }
            })
    }

    /// The group's own time in time mode, when both ends are picked and in order.
    private func draftTime(_ draft: ArrangementDraft) -> NativeCourseTime? {
        guard draft.timeMode, let start = draft.startMinutes, let end = draft.endMinutes else { return nil }
        return NativeCourseTime(start: NativeCourseTime.text(start), end: NativeCourseTime.text(end))
    }

    /// The periods a group is drawn on: its own in period mode, the ones its time overlaps in time mode.
    private func drawnSlots(_ draft: ArrangementDraft) -> Set<Int> {
        guard draft.timeMode else { return draft.slots }
        guard let range = draftTime(draft)?.slotRange(in: Self.periodClocks) else { return [] }
        return Set(range)
    }

    /// "16:30–18:00 · 课表上排在第 8–9 节"
    private func timeSummary(_ draft: ArrangementDraft) -> String {
        guard let time = draftTime(draft) else { return "结束时间要晚于开始时间" }
        guard let range = time.slotRange(in: Self.periodClocks) else { return "\(time.start)–\(time.end)" }
        let slots = range.lowerBound == range.upperBound ? "\(range.lowerBound)" : "\(range.lowerBound)–\(range.upperBound)"
        return "\(time.start)–\(time.end) · 课表上排在第 \(slots) 节"
    }

    /// Switching keeps what is picked: periods become their bell times, a time becomes the periods it is drawn on.
    private func setTimeMode(_ arrangement: Binding<ArrangementDraft>, _ timeMode: Bool) {
        var draft = arrangement.wrappedValue
        guard draft.timeMode != timeMode else { return }
        draft.timeMode = timeMode
        if timeMode {
            if draft.startMinutes == nil || draft.endMinutes == nil {
                let low = draft.slots.min() ?? 1
                let high = draft.slots.max() ?? low
                draft.startMinutes = NativeCourseTime.minutes(ScheduleSlot.all.first { $0.number == low }?.start) ?? 8 * 60
                draft.endMinutes = NativeCourseTime.minutes(ScheduleSlot.all.first { $0.number == high }?.end) ?? 9 * 60
            }
        } else if let start = draft.startMinutes, let end = draft.endMinutes,
                  let range = NativeCourseTime(start: NativeCourseTime.text(start), end: NativeCourseTime.text(end))?
                    .slotRange(in: Self.periodClocks) {
            draft.slots = Set(range)
        }
        arrangement.wrappedValue = draft
    }

    /// A start or end time on the clock, in NapTable's five-minute steps and
    /// kept on the right side of the other end.
    private func timePicker(_ minutes: Binding<Int?>, label: String, range: ClosedRange<Int>?) -> some View {
        CourseClockPicker(minutes: minutes, range: range, label: label)
            .fixedSize()
            .disabled(saving)
    }

    /// "第 1–2、5 节 · 08:00–09:40、13:30–14:15"
    private func slotSummary(_ slots: Set<Int>) -> String {
        let runs = NativeCourseArrangement(day: 1, slots: slots).runs
        guard !runs.isEmpty else { return "轻点选择上课的节次，可以不连续" }
        let numbers = runs.map { $0.lowerBound == $0.upperBound ? "\($0.lowerBound)" : "\($0.lowerBound)–\($0.upperBound)" }
        let times = runs.compactMap { run -> String? in
            guard let start = ScheduleSlot.all.first(where: { $0.number == run.lowerBound })?.start,
                  let end = ScheduleSlot.all.first(where: { $0.number == run.upperBound })?.end else { return nil }
            return "\(start)–\(end)"
        }
        return "第 \(numbers.joined(separator: "、")) 节 · \(times.joined(separator: "、"))"
    }

    /// One chip per period of the bell schedule, each with its start time.
    private func slotChipPicker(_ slots: Binding<Set<Int>>) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("节次")
                .font(.body)
                .foregroundStyle(.primary)
                .accessibilityHidden(true)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: max(44, slotChipWidth)), spacing: 6)], spacing: 8) {
                ForEach(ScheduleSlot.all, id: \.number) { slot in
                    let selected = slots.wrappedValue.contains(slot.number)
                    Button {
                        if selected { slots.wrappedValue.remove(slot.number) } else { slots.wrappedValue.insert(slot.number) }
                    } label: {
                        editorChip("\(slot.number)", subtitle: slot.start.isEmpty ? nil : slot.start, selected: selected)
                    }
                    .buttonStyle(.plain)
                    .disabled(saving)
                    .accessibilityLabel("第 \(slot.number) 节，\(slot.start) 至 \(slot.end)")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            Text(slotSummary(slots.wrappedValue))
                .font(.caption)
                .monospacedDigit()
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func editorChip(_ title: String, subtitle: String? = nil, selected: Bool) -> some View {
        VStack(spacing: 2) {
            Text(title)
                .font(.caption.weight(.medium).monospacedDigit())
            if let subtitle {
                Text(subtitle)
                    .font(.caption2.monospacedDigit())
                    .opacity(0.8)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, minHeight: 44)
        .foregroundStyle(selected ? Color.cpuBrand : .secondary)
        .background {
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .fill(selected ? Color.cpuBrand.opacity(0.14) : Color(uiColor: .secondarySystemGroupedBackground))
        }
        .overlay {
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .stroke(selected ? Color.cpuBrand : Color(uiColor: .separator).opacity(0.45), lineWidth: 1)
        }
        .contentShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
    }

    /// 自选: every week of the term as a chip, at full height, with shortcuts above.
    private func weekChipPicker(_ weeks: Binding<NativeCourseWeekPattern>, locked: Set<Int>, held: Set<Int>) -> some View {
        let count = weekCount
        let selection = weeks.wrappedValue.custom
        func select(_ value: Set<Int>) {
            var next = weeks.wrappedValue
            next.custom = value
            weeks.wrappedValue = next
        }
        // 本周 is 药大拾间's own: a course added for this week only.
        let shortcuts: [(String, () -> Void)] = [
            ("全选", { select(Set(1...count)) }),
            ("单周", { select(Set((1...count).filter { $0 % 2 == 1 })) }),
            ("双周", { select(Set((1...count).filter { $0 % 2 == 0 })) }),
            ("本周", { select([min(max(1, defaultWeek), count)]) }),
            ("清空", { select([]) }),
        ]
        return VStack(alignment: .leading, spacing: 10) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    ForEach(shortcuts.indices, id: \.self) { weekShortcut(shortcuts[$0].0, action: shortcuts[$0].1) }
                }
                .fixedSize(horizontal: true, vertical: false)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 3), spacing: 8) {
                    ForEach(shortcuts.indices, id: \.self) { weekShortcut(shortcuts[$0].0, action: shortcuts[$0].1) }
                }
            }
            LazyVGrid(columns: [GridItem(.adaptive(minimum: max(44, weekChipWidth)), spacing: 6)], spacing: 6) {
                ForEach(1...count, id: \.self) { week in
                    let selected = selection.contains(week)
                    Button {
                        var value = selection
                        if selected { value.remove(week) } else { value.insert(week) }
                        select(value)
                    } label: {
                        editorChip("\(week)", selected: selected)
                    }
                    .buttonStyle(.plain)
                    // A week with a moved meeting cannot be changed here.
                    .disabled(saving || locked.contains(week))
                    .opacity(locked.contains(week) ? 0.55 : 1)
                    .accessibilityLabel("第 \(week) 周")
                    .accessibilityValue(locked.contains(week) ? "有调课，恢复原安排后可取消勾选" : "")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
        }
    }

    private func weekShortcut(_ title: String, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption.weight(.semibold))
            .buttonStyle(.bordered)
            .controlSize(.small)
            .tint(.cpuBrand)
            .disabled(saving)
    }
}

/// The course editor's clock: a compact UIDatePicker, because SwiftUI's
/// DatePicker has no minute interval. NapTable's class-time picker steps by
/// five minutes and only offers times on the right side of the other end; a
/// time already saved off the five-minute grid stays as it is until changed.
@available(iOS 17.0, *)
private struct CourseClockPicker: UIViewRepresentable {
    static let minuteInterval = 5
    static let lastMinuteOfDay = 23 * 60 + 59

    @Binding var minutes: Int?
    let range: ClosedRange<Int>?
    let label: String

    /// NapTable's `selectableRange`: both ends rounded inwards to the step.
    static func selectableRange(earliest: Int, latest: Int) -> ClosedRange<Int>? {
        guard earliest <= latest else { return nil }
        let lower = (earliest + minuteInterval - 1) / minuteInterval * minuteInterval
        let upper = latest / minuteInterval * minuteInterval
        return lower <= upper ? lower...upper : nil
    }

    private static var midnight: Date { Calendar.current.startOfDay(for: Date()) }

    private static func date(at minutes: Int) -> Date {
        Calendar.current.date(byAdding: .minute, value: minutes, to: midnight) ?? midnight
    }

    func makeUIView(context: Context) -> UIDatePicker {
        let picker = UIDatePicker()
        picker.datePickerMode = .time
        picker.preferredDatePickerStyle = .compact
        picker.minuteInterval = Self.minuteInterval
        picker.accessibilityLabel = label
        picker.setContentHuggingPriority(.required, for: .horizontal)
        picker.setContentCompressionResistancePriority(.required, for: .horizontal)
        picker.addAction(UIAction { [weak picker] _ in
            guard let picker else { return }
            let parts = Calendar.current.dateComponents([.hour, .minute], from: picker.date)
            var chosen = (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
            if let range = context.coordinator.range { chosen = min(max(chosen, range.lowerBound), range.upperBound) }
            context.coordinator.minutes.wrappedValue = chosen
        }, for: .valueChanged)
        return picker
    }

    func updateUIView(_ picker: UIDatePicker, context: Context) {
        context.coordinator.minutes = $minutes
        context.coordinator.range = range
        picker.minimumDate = range.map { Self.date(at: $0.lowerBound) }
        picker.maximumDate = range.map { Self.date(at: $0.upperBound) }
        let date = Self.date(at: minutes ?? 8 * 60)
        if picker.date != date { picker.setDate(date, animated: false) }
    }

    func makeCoordinator() -> Coordinator { Coordinator(minutes: $minutes, range: range) }

    final class Coordinator {
        var minutes: Binding<Int?>
        var range: ClosedRange<Int>?
        init(minutes: Binding<Int?>, range: ClosedRange<Int>?) {
            self.minutes = minutes
            self.range = range
        }
    }
}

@available(iOS 17.0, *)
private struct NativeScheduleChangeNoticeSheet: View {
    let notice: NativeScheduleChangeNotice
    let onDismiss: () -> Void

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Label("检测到教务原始课表有以下变化：", systemImage: "exclamationmark.triangle.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.orange)

                    VStack(alignment: .leading, spacing: 12) {
                        ForEach(Array(notice.details.enumerated()), id: \.offset) { _, detail in
                            HStack(alignment: .top, spacing: 10) {
                                Image(systemName: icon(for: detail))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(color(for: detail))
                                    .frame(width: 20)
                                Text(detail)
                                    .font(.subheadline)
                                    .foregroundStyle(.primary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                    .padding(16)
                    .background(Color(uiColor: .secondarySystemGroupedBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

                    Text("如果你编辑过上述课程，请重新核对自定义内容，必要时恢复原始课程。")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.horizontal, 20)
                .padding(.top, 20)
                .padding(.bottom, 28)
            }
            .navigationTitle("教务课表已更新")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("我知道了", action: onDismiss)
                }
            }
        }
    }

    private func icon(for detail: String) -> String {
        if detail.hasPrefix("新增") { return "plus.circle.fill" }
        if detail.hasPrefix("移除") { return "minus.circle.fill" }
        return "arrow.triangle.2.circlepath.circle.fill"
    }

    private func color(for detail: String) -> Color {
        if detail.hasPrefix("新增") { return .green }
        if detail.hasPrefix("移除") { return .red }
        return .orange
    }
}

@available(iOS 17.0, *)
private struct StateCard: View {
    let systemImage: String
    let title: String
    let message: String
    let actionTitle: String?
    let action: (() -> Void)?
    let showsProgress: Bool

    var body: some View {
        VStack(spacing: 12) {
            if showsProgress {
                ProgressView()
                    .controlSize(.large)
            } else {
                Image(systemName: systemImage)
                    .font(.system(size: 28, weight: .medium))
                    .foregroundStyle(Color.cpuBrand)
            }

            Text(title)
                .font(.headline)

            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)

            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(.borderedProminent)
                    .controlSize(.regular)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 250)
        .padding(24)
        .background(Color(uiColor: .secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

private struct NativeScheduleSharePayload: Identifiable {
    let id = UUID()
    let items: [Any]
}

/// Rows dim while pressed; the top tiles shrink a little.
private struct NativeScheduleToolPressStyle: ButtonStyle {
    var highlight = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(highlight && configuration.isPressed ? Color.primary.opacity(0.06) : Color.clear)
            .scaleEffect(!highlight && configuration.isPressed ? 0.95 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

#Preview {
    Text("NativeScheduleView requires a NativeScheduleStore")
}

/// 自由时间课程：教务列了、却没有排具体星期和节次的课（实践课、网课）。课表格子里没有它们的位置，
/// 在「更多」里单独列出来：课名，下面是教务写的起止周、上课形式和学分。
@available(iOS 17.0, *)
struct NativeUnscheduledCoursesView: View {
    let courses: [NativeScheduleUnscheduledCourse]

    var body: some View {
        List {
            Section {
                ForEach(courses) { course in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(course.name)
                            .font(.body.weight(.medium))
                        let detail = Self.detail(course)
                        if !detail.isEmpty {
                            Text(detail)
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 2)
                    .accessibilityElement(children: .combine)
                }
            } footer: {
                Text("这些课教务没有排具体的星期和节次，不会出现在课表格子、小组件和实时活动里。上课安排以任课老师的通知为准。")
            }
        }
        .overlay {
            if courses.isEmpty {
                ContentUnavailableView("没有自由时间课程", systemImage: "clock.badge.questionmark",
                                       description: Text("这个学期的课都排了具体时间。"))
            }
        }
        .navigationTitle("自由时间课程")
        .navigationBarTitleDisplayMode(.inline)
    }

    /// 「1-16周 · 网络课程 · 2 学分」，教务没写的就不写。
    static func detail(_ course: NativeScheduleUnscheduledCourse) -> String {
        var parts = [course.weeks, course.note]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        if let credits = course.credits, credits > 0 {
            parts.append("\(credits.formatted(.number.precision(.fractionLength(0...1)))) 学分")
        }
        return parts.joined(separator: " · ")
    }
}
