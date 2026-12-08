import SwiftUI

/// The colours of the Watch app: white ink on black, as the complications
/// are, with the brand colour they use for what a screen is about.
enum WatchInk {
    static let canvas = Color.black
    /// The brand colour, light enough for the watch's black.
    static let accent = Color(red: 70 / 255, green: 216 / 255, blue: 187 / 255)
    static let muted = Color.white.opacity(0.68)
    static let rule = Color.white.opacity(0.12)
    static let surface = Color(white: 0.075)
    static let radius: CGFloat = 22
}

private struct WatchFontDesignKey: EnvironmentKey {
    static let defaultValue = Font.Design.default
}

private struct WatchCardRuleKey: EnvironmentKey {
    static let defaultValue = true
}

extension EnvironmentValues {
    /// The typeface of the screens' titles, times and captions, from the
    /// phone's timetable style. The status line and the symbols keep the
    /// system face, as on NapTable's watch.
    var watchFontDesign: Font.Design {
        get { self[WatchFontDesignKey.self] }
        set { self[WatchFontDesignKey.self] = newValue }
    }

    /// Whether a raised card has a hairline round it. 简约 and 格子 have none,
    /// as on NapTable's watch; 经典 and the others keep it.
    var watchCardRule: Bool {
        get { self[WatchCardRuleKey.self] }
        set { self[WatchCardRuleKey.self] = newValue }
    }
}

extension ScheduleWatchAppearance {
    /// After NapTable's watch theme: rounded in 简约 and 格子, serif in 素笺.
    /// 经典, 表格 and 站牌 keep the system face (the board's monospaced face
    /// is for its tickets' times only), as does a phone that sends no style.
    var fontDesign: Font.Design {
        switch style {
        case "minimal", "grid": .rounded
        case "paper": .serif
        default: .default
        }
    }

    var cardRule: Bool { style != "minimal" && style != "grid" }
}

struct WatchCalendarPager: View {
    @ObservedObject var store: WatchScheduleStore
    let snapshot: ScheduleEnvelope
    let now: Date
    let state: ScheduleDisplayState
    @Binding var selectedDayID: Int
    @Environment(\.resetFocus) private var resetFocus
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var navigationFocus
    /// The clock ticks every minute; the pages change with the timetable or the day.
    @State private var pageCache = WatchSchedulePageCache()
    @State private var selectedCourse: WatchCourse?
    @State private var showsDateList = false

    var body: some View {
        let pages = pageCache.pages(for: snapshot, now: now)
        let selected = pages.selection(selectedDayID)
        Group {
            if let selected {
                // The size of the screen under the title sets how large the first screen is drawn.
                GeometryReader { geometry in
                    TabView(selection: Binding(get: { selected.id }, set: { selectedDayID = $0 })) {
                        ForEach(pages.days) { day in
                            WatchDayPage(
                                snapshot: snapshot,
                                pages: pages,
                                day: day.date,
                                now: now,
                                state: state,
                                selection: selected.id,
                                isSelected: day.id == selected.id,
                                viewportSize: geometry.size,
                                openCourse: { selectedCourse = $0 },
                                selectDate: { date in
                                    if let page = pages.page(on: date) { select(page.id) }
                                }
                            )
                            .tag(day.id)
                        }
                    }
                    .tabViewStyle(.page(indexDisplayMode: .never))
                }
                .navigationTitle(WatchCalendarText.title(
                    selected.date, isToday: selected.id == pages.todayID, calendar: snapshot.calendar
                ))
            } else {
                WatchCalendarNotice(symbol: "calendar.badge.exclamationmark", text: "课表日期无效")
                    .navigationTitle("课表")
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // The first screen of a day fills the display, so the way to the
            // other dates, and through them to the settings, sits in the bar.
            ToolbarItem(placement: .topBarLeading) {
                Button { showsDateList = true } label: {
                    Label("选择日期", systemImage: "calendar").labelStyle(.iconOnly)
                }
                .watchNavigationButton()
                .accessibilityLabel(selected.map {
                    "选择日期，当前" + WatchCalendarText.title($0.date, isToday: false, calendar: snapshot.calendar)
                } ?? "选择日期")
            }
            // 日程 straight from the day, not two screens down in 手表设置.
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink {
                    WatchAgendaListView()
                } label: {
                    Label("日程", systemImage: "checklist").labelStyle(.iconOnly)
                }
                .watchNavigationButton()
                .accessibilityLabel("日程")
            }
        }
        .watchPageBackground()
        .focusScope(navigationFocus)
        // A sheet that closes hands the Digital Crown back to the day under it.
        .sheet(item: $selectedCourse, onDismiss: { resetFocus(in: navigationFocus) }) { course in
            NavigationStack {
                WatchCourseDetail(course: course)
            }
        }
        .sheet(isPresented: $showsDateList, onDismiss: { resetFocus(in: navigationFocus) }) {
            WatchDateList(store: store, snapshot: snapshot, pages: pages, selection: selected?.id ?? pages.todayID) { picked in
                showsDateList = false
                select(picked)
            }
        }
        .accessibilityAction(named: "前一天") { moveDay(by: -1, in: pages) }
        .accessibilityAction(named: "后一天") { moveDay(by: 1, in: pages) }
        #if DEBUG
        .navigationDestination(isPresented: $debugPushes) {
            switch WatchDebugLaunch.screen {
            case "sync": WatchSyncDetail(store: store)
            case "agenda": WatchAgendaListView()
            default: WatchDisplaySettings(store: store)
            }
        }
        .onAppear { openDebugScreen(in: pages) }
        #endif
        .onAppear { normalizeSelection(in: pages) }
        .onChange(of: pages.days) { _, _ in normalizeSelection(in: pages) }
        .onChange(of: pages.todayID) { previous, current in
            // Left on today over midnight, the app is on today the next morning.
            if selectedDayID == previous { selectedDayID = current }
        }
    }

    #if DEBUG
    @State private var debugPushes = false

    /// DEBUG ONLY: `CPU_WATCH_DEBUG_SCREEN` opens a screen the simulator cannot be tapped to.
    private func openDebugScreen(in pages: WatchSchedulePages) {
        switch WatchDebugLaunch.screen {
        case "dates": showsDateList = true
        case "course": selectedCourse = snapshot.courses.first { $0.id == WatchDebugLaunch.longCourseID }
        case "tomorrow": if let next = pages.adjacent(to: pages.todayID, offset: 1) { selectedDayID = next.id }
        case "settings", "sync", "agenda": debugPushes = true
        default: break
        }
    }
    #endif

    /// A jump made in code turns the page as a swipe does, unless Reduce Motion asks for none.
    private func select(_ id: Int) {
        withAnimation(reduceMotion ? nil : .default) { selectedDayID = id }
    }

    private func moveDay(by offset: Int, in pages: WatchSchedulePages) {
        guard let selected = pages.selection(selectedDayID),
              let destination = pages.adjacent(to: selected.id, offset: offset) else { return }
        select(destination.id)
    }

    private func normalizeSelection(in pages: WatchSchedulePages) {
        guard pages.index(of: selectedDayID) == nil, let selected = pages.selection(selectedDayID) else { return }
        selectedDayID = selected.id
    }
}

/// 「选择日期」: every date that has a page, a teaching week to a section.
private struct WatchDateList: View {
    @ObservedObject var store: WatchScheduleStore
    let snapshot: ScheduleEnvelope
    let pages: WatchSchedulePages
    let selection: Int
    let pick: (Int) -> Void
    /// The size of the bar's button, which 「回到今天」 is drawn to match.
    @State private var navigationControlSize: CGSize = .zero

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                List {
                    ForEach(pages.groups) { group in
                        Section {
                            ForEach(group.pages) { day in
                                Button { pick(day.id) } label: { row(day) }
                                    .listItemTint(day.id == selection ? WatchInk.accent.opacity(0.35) : nil)
                            }
                        } header: {
                            if group.week > 0 { Text("第\(group.week)周") }
                        } footer: {
                            // Room for the last row to scroll clear of 「回到今天」.
                            if selection != pages.todayID, group == pages.groups.last {
                                Color.clear
                                    .frame(height: WatchTodayButton.clearance)
                                    .allowsHitTesting(false)
                                    .accessibilityHidden(true)
                            }
                        }
                    }
                }
                .watchScrollEdge()
                .onAppear { proxy.scrollTo(selection, anchor: .center) }
            }
            .watchTodayOverlay(isVisible: selection != pages.todayID, size: navigationControlSize) {
                pick(pages.todayID)
            }
            .navigationTitle("选择日期")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink {
                        WatchDisplaySettings(store: store)
                    } label: {
                        Label("手表设置", systemImage: "slider.horizontal.3").labelStyle(.iconOnly)
                    }
                    .watchNavigationButton()
                    .onGeometryChange(for: CGSize.self) { $0.size } action: { navigationControlSize = $0 }
                    .foregroundStyle(WatchInk.muted)
                    .accessibilityLabel("手表设置")
                }
            }
        }
    }

    private func row(_ day: WatchSchedulePage) -> some View {
        let isToday = day.id == pages.todayID
        return HStack {
            Text(WatchCalendarText.title(day.date, isToday: isToday, calendar: snapshot.calendar))
                .font(.body)
                .foregroundStyle(isToday ? WatchInk.accent : .white)
            Spacer(minLength: 4)
            Text(snapshot.daySummary(on: day.date)).font(.caption2).foregroundStyle(WatchInk.muted).lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(day.id == selection ? .isSelected : [])
    }
}

/// 「手表设置」: 日程, and the way to the sync page.
private struct WatchDisplaySettings: View {
    @ObservedObject var store: WatchScheduleStore
    @ObservedObject private var agenda = WatchAgendaStore.shared

    var body: some View {
        List {
            NavigationLink {
                WatchAgendaListView()
            } label: {
                let open = agenda.openToday(WatchAgendaStore.days().today)
                Label(open > 0 ? "日程 · 今天 \(open) 项" : "日程与待办", systemImage: "checklist")
            }
            Section {
                NavigationLink {
                    WatchSyncDetail(store: store)
                } label: {
                    Label("同步与连接", systemImage: store.coordinator.transport.connection.reachable ? "iphone" : "checkmark.icloud")
                }
            } footer: {
                Text("课程和配色跟随 iPhone 同步，已同步的课表可以离线查看。")
            }
        }
        .watchScrollEdge()
        .navigationTitle("手表设置")
        .watchPageBackground()
    }
}

/// 「回到今天」 over the bottom corner of the date list, while another day is chosen.
private struct WatchTodayOverlay: View {
    let isVisible: Bool
    let size: CGSize
    let action: () -> Void

    var body: some View {
        let visible = isVisible && size.width > 0 && size.height > 0
        let hitPadding = WatchTodayButton.hitPadding(for: size)
        ZStack(alignment: .bottomTrailing) {
            if visible {
                WatchTodayButton(size: size, action: action)
                    .transition(.identity)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
        .padding(.trailing, 8 - hitPadding)
        .padding(.bottom, 12 - hitPadding)
        .ignoresSafeArea(.container, edges: .bottom)
        .transaction { transaction in transaction.animation = nil }
        .allowsHitTesting(visible)
        .accessibilityHidden(!visible)
    }
}

private struct WatchTodayButton: View {
    static let minimumHitSize: CGFloat = 44
    static let clearance: CGFloat = minimumHitSize + 12
    let size: CGSize
    let action: () -> Void

    /// What the circle lacks of a full-sized target, taken back from the margins around it.
    static func hitPadding(for size: CGSize) -> CGFloat {
        max(0, (minimumHitSize - min(size.width, size.height)) / 2)
    }

    var body: some View {
        let diameter = min(size.width, size.height)
        if #available(watchOS 26.0, *) {
            Button(action: action) {
                Label("回到今天", systemImage: "arrow.uturn.backward")
                    .labelStyle(.iconOnly)
                    .foregroundStyle(.primary)
                    .frame(width: diameter, height: diameter)
                    .glassEffect(.regular, in: Circle())
                    .padding(Self.hitPadding(for: size))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            Button(action: action) {
                Label("回到今天", systemImage: "arrow.uturn.backward")
                    .labelStyle(.iconOnly)
                    .foregroundStyle(.primary)
                    .frame(width: diameter, height: diameter)
                    .background(.thinMaterial, in: Circle())
                    .padding(Self.hitPadding(for: size))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }
}

/// One date. A day gone by is a single list of its classes. Today and the
/// days ahead open on one screen about the class that matters, with the rest
/// of the day a page below it.
private struct WatchDayPage: View {
    let snapshot: ScheduleEnvelope
    let pages: WatchSchedulePages
    let day: Date
    let now: Date
    let state: ScheduleDisplayState
    /// The id of the day the pager is on.
    let selection: Int
    let isSelected: Bool
    let viewportSize: CGSize
    let openCourse: (WatchCourse) -> Void
    let selectDate: (Date) -> Void
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private struct Content {
        let week: Int
        let isToday: Bool
        let isPast: Bool
        /// Outside the term.
        let vacation: WatchVacation?
        /// Inside the term, on a week the phone has sent.
        let isCovered: Bool
        let courses: [WatchCourse]
        let sections: WatchDayCourses
        /// What the school calendar says about the day: 放假, or whose classes a make-up day holds.
        let note: String?

        var isFreeDay: Bool { isCovered && courses.isEmpty }
        /// Whether the first screen is drawn edge to edge, not as a card.
        var isPlain: Bool { vacation != nil || isFreeDay || sections.featured != nil }
        var hasRemaining: Bool { isCovered && (note != nil || !sections.remaining.isEmpty) }
    }

    private var content: Content {
        let calendar = snapshot.calendar
        let week = snapshot.week(on: day)
        let isCovered = snapshot.coveredWeeks.contains(week)
        let courses = isCovered ? snapshot.courses(on: day) : []
        let note = isCovered ? snapshot.day(on: day)?.note?.trimmingCharacters(in: .whitespacesAndNewlines) : nil
        return Content(
            week: week,
            isToday: calendar.isDate(day, inSameDayAs: now),
            isPast: calendar.startOfDay(for: day) < calendar.startOfDay(for: now),
            vacation: snapshot.vacation(on: day),
            isCovered: isCovered,
            courses: courses,
            sections: WatchDayCourses(courses: courses, on: day, now: now, calendar: calendar),
            note: note?.isEmpty == false ? note : nil
        )
    }

    private var badges: [WatchSyncBadge] {
        WatchSyncBadge.all(for: state)
    }

    var body: some View {
        let content = content
        if content.isPast {
            if content.sections.remaining.isEmpty {
                scrollingFirstScreen(content, scale: WatchCourseViewport.scale(in: viewportSize))
            } else {
                cardList(content, showsStatus: true)
            }
        } else {
            WatchDayPager(selection: selection, hasRemaining: content.hasRemaining) {
                firstPage(content)
            } remaining: {
                // Coming back to the day starts its list from the top.
                cardList(content, showsStatus: false).id(isSelected)
            }
        }
    }

    @ViewBuilder
    private func firstPage(_ content: Content) -> some View {
        if !content.isToday, let featured = content.sections.featured {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    WatchDayStatus(week: nil, badges: badges)
                        .padding(.horizontal, 10)
                    Button { openCourse(featured) } label: {
                        WatchScheduledCourse(
                            course: featured,
                            week: content.week,
                            tint: WatchCourseColor.color(for: featured, in: snapshot)
                        )
                    }
                    .buttonStyle(WatchFeaturedCourseButtonStyle(isToday: false))
                }
                .containerRelativeFrame(.vertical)
            }
            .scrollBounceBehavior(.basedOnSize, axes: .vertical)
        } else {
            let preferred = WatchCourseViewport.scale(in: viewportSize)
            // The largest drawing that fits the display without scrolling;
            // text sizes past the default scroll instead of shrinking.
            ViewThatFits(in: .vertical) {
                firstScreen(content, scale: preferred)
                // The bigger watches start at xLarge: that is their default, not a choice to scroll.
                if dynamicTypeSize <= .xLarge {
                    firstScreen(content, scale: min(preferred, 1.125))
                    firstScreen(content, scale: min(preferred, 1))
                    firstScreen(content, scale: min(preferred, 0.9))
                    firstScreen(content, scale: min(preferred, 0.8))
                }
                scrollingFirstScreen(content, scale: preferred)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        }
    }

    private func scrollingFirstScreen(_ content: Content, scale: CGFloat) -> some View {
        ScrollView { firstScreen(content, scale: scale) }
            .scrollBounceBehavior(content.isFreeDay ? .basedOnSize : .automatic, axes: .vertical)
            .watchScrollEdge()
    }

    private func firstScreen(_ content: Content, scale: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            WatchDayStatus(week: content.week > 0 ? content.week : nil, badges: badges)
                .padding(.horizontal, content.isPlain ? 10 : 2)
            schedule(content, scale: scale)
            if content.isPast, let note = content.note {
                WatchDayNote(note: note)
            }
        }
        .padding(.horizontal, content.isPlain ? 0 : 8)
        .padding(.bottom, content.isPlain ? 0 : 16)
    }

    @ViewBuilder
    private func schedule(_ content: Content, scale: CGFloat) -> some View {
        if let vacation = content.vacation {
            WatchRestDayState(snapshot: snapshot, pages: pages, day: day, now: now, vacation: vacation, scale: scale, selectDate: selectDate)
        } else if !content.isCovered {
            WatchEmptyState(symbol: "calendar.badge.exclamationmark", title: "这天尚未同步",
                            message: "从 iPhone 更新课表后，就能在这里查看。")
        } else if let featured = content.sections.featured {
            Button { openCourse(featured) } label: {
                WatchFeaturedCourse(
                    course: featured,
                    clock: WatchCourseClock(course: featured, on: day, now: now, calendar: snapshot.calendar),
                    tint: WatchCourseColor.color(for: featured, in: snapshot),
                    scale: scale
                )
            }
            .buttonStyle(WatchFeaturedCourseButtonStyle(isToday: true))
        } else if content.courses.isEmpty {
            WatchRestDayState(snapshot: snapshot, pages: pages, day: day, now: now, vacation: nil, scale: scale, selectDate: selectDate)
        } else {
            WatchCompletedDayCard(courseCount: content.courses.count)
        }
    }

    private func cardList(_ content: Content, showsStatus: Bool) -> some View {
        WatchCourseCardList(
            snapshot: snapshot,
            day: day,
            now: now,
            week: showsStatus && content.week > 0 ? content.week : nil,
            badges: showsStatus ? badges : [],
            courses: content.sections.remaining,
            note: content.note,
            open: openCourse
        )
    }
}

/// Today's class is a plain button. A later day's fills the whole page, and
/// takes a tap there instead, which leaves the page's own scrolling alone.
private struct WatchFeaturedCourseButtonStyle: PrimitiveButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    let isToday: Bool

    @ViewBuilder
    func makeBody(configuration: Configuration) -> some View {
        if isToday {
            Button(configuration)
                .buttonStyle(.plain)
        } else {
            configuration.label
                .onTapGesture {
                    if isEnabled { configuration.trigger() }
                }
                .accessibilityAddTraits(.isButton)
                .accessibilityAction {
                    if isEnabled { configuration.trigger() }
                }
        }
    }
}

/// The first screen of a day, and under it the rest of the day when there is one.
private struct WatchDayPager<Featured: View, Remaining: View>: View {
    let selection: Int
    let hasRemaining: Bool
    @ViewBuilder var featured: () -> Featured
    @ViewBuilder var remaining: () -> Remaining
    @State private var selectedSection = 0

    var body: some View {
        // A day with one section is paged as well: the page gives the first
        // screen the same room to fit in on every day.
        TabView(selection: $selectedSection) {
            featured()
                .tag(0)
            if hasRemaining {
                remaining()
                    .tag(1)
            }
        }
        .tabViewStyle(.verticalPage)
        #if DEBUG
        .onAppear { if WatchDebugLaunch.screen == "rest", hasRemaining { selectedSection = 1 } }
        #endif
        .onChange(of: hasRemaining) { _, available in
            if !available { selectedSection = 0 }
        }
        .onChange(of: selection) { _, _ in selectedSection = 0 }
    }
}

/// The teaching week, and what the sync has to say, over a day.
private struct WatchDayStatus: View {
    let week: Int?
    let badges: [WatchSyncBadge]

    var body: some View {
        if week != nil || !badges.isEmpty {
            // One line when it fits: a second would push today's class off a 40 mm screen.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { parts }
                VStack(alignment: .leading, spacing: 4) { parts }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder
    private var parts: some View {
        if let week {
            Text("第\(week)周")
                .font(.system(size: 11))
                .foregroundStyle(WatchInk.muted)
                .fixedSize()
        }
        ForEach(badges, id: \.label) { $0.fixedSize() }
    }
}

private struct WatchCourseCardList: View {
    let snapshot: ScheduleEnvelope
    let day: Date
    let now: Date
    let week: Int?
    let badges: [WatchSyncBadge]
    let courses: [WatchCourse]
    let note: String?
    let open: (WatchCourse) -> Void

    var body: some View {
        List {
            if week != nil || !badges.isEmpty {
                WatchDayStatus(week: week, badges: badges)
                    .padding(.horizontal, 10)
                    .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
                    .listRowBackground(Color.clear)
            }
            ForEach(Array(courses.enumerated()), id: \.element.id) { index, course in
                Button { open(course) } label: {
                    WatchCourseCard(
                        course: course,
                        clock: WatchCourseClock(course: course, on: day, now: now, calendar: snapshot.calendar),
                        tint: WatchCourseColor.color(for: course, in: snapshot),
                        index: index,
                        count: courses.count
                    )
                }
                .buttonStyle(.plain)
                .listRowInsets(EdgeInsets(top: 3, leading: 0, bottom: 3, trailing: 0))
                .listRowBackground(Color.clear)
            }
            if let note {
                WatchDayNote(note: note)
                    .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                    .listRowBackground(Color.clear)
            }
        }
        .listStyle(.carousel)
        .contentMargins(.bottom, 8, for: .scrollContent)
        .watchScrollEdge()
    }
}

private struct WatchCourseCard: View {
    @Environment(\.watchFontDesign) private var design
    let course: WatchCourse
    let clock: WatchCourseClock
    let tint: Color
    let index: Int
    let count: Int

    private var location: String { course.room?.isEmpty == false ? course.room! : "地点待确认" }
    private var teacher: String? { course.teacher?.isEmpty == false ? course.teacher : nil }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        let ended = clock.hasEnded
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text([clock.status, course.periodLabel].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.6))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    HStack(alignment: .firstTextBaseline, spacing: 3) {
                        Text(course.startTime)
                            .font(.system(.title3, design: design, weight: .semibold))
                            .lineLimit(1).minimumScaleFactor(0.8).layoutPriority(1)
                        Text("– \(course.endTime)")
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.65))
                            .lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .monospacedDigit()
                }
                Spacer(minLength: 0)
                Image(systemName: "info")
                    .font(.caption.weight(.semibold))
                    .frame(width: 26, height: 26)
                    .background(.white.opacity(0.18), in: Circle())
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(course.name)
                    .font(.system(.headline, design: design, weight: .semibold))
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text([location, teacher].compactMap { $0 }.joined(separator: " · "))
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(.white.opacity(0.65))
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
        }
        .foregroundStyle(.white)
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            shape.fill(WatchInk.surface)
            shape.fill(LinearGradient(
                colors: [tint.opacity(ended ? 0.08 : 0.28), tint.opacity(ended ? 0.03 : 0.08)],
                startPoint: .topLeading, endPoint: .bottomTrailing
            ))
        }
        .overlay { shape.strokeBorder(.white.opacity(ended ? 0.06 : 0.12), lineWidth: 0.5) }
        .overlay(alignment: .bottom) {
            if let progress = clock.progress {
                ProgressView(value: progress)
                    .progressViewStyle(.linear)
                    .tint(.white)
                    .padding(.horizontal, 10)
                    .padding(.bottom, 4)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .contentShape(shape)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([
            clock.status, "第\(index + 1)门，共\(count)门", course.name,
            "第\(course.startPeriod)到\(course.endPeriod)节", "\(course.startTime)到\(course.endTime)", location, teacher,
        ].compactMap { $0 }.joined(separator: "，"))
        .accessibilityHint("打开完整课程详情")
    }
}

private enum WatchCourseViewport {
    /// The first screen grows with the display from the smallest watch's
    /// width, apart from Dynamic Type, which scrolls when it no longer fits.
    static func scale(in size: CGSize) -> CGFloat {
        max(1, min(1.25, (size.width - 20) / 142))
    }
}

/// Today's class that is on, or the next one, with the minutes left to it.
private struct WatchFeaturedCourse: View {
    @Environment(\.watchFontDesign) private var design
    @ScaledMetric(relativeTo: .largeTitle) private var countdownSize = 32
    @ScaledMetric(relativeTo: .headline) private var titleSize = 16
    @ScaledMetric(relativeTo: .caption2) private var captionSize = 14
    @ScaledMetric(relativeTo: .callout) private var unitSize = 16
    let course: WatchCourse
    let clock: WatchCourseClock
    let tint: Color
    let scale: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: 6 * scale) {
            VStack(alignment: .leading, spacing: 4 * scale) {
                Text(course.name)
                    .font(.system(size: titleSize * scale, weight: .semibold, design: design))
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .allowsTightening(true)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(course.room?.isEmpty == false ? course.room! : "地点待确认")
                    .font(.system(size: captionSize * scale, design: design))
                    .foregroundStyle(WatchInk.muted)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let remaining = clock.remainingMinutes, let label = clock.countdownLabel {
                // The label beside the figures, not over them: a line less keeps the screen whole on 40 mm.
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(label)
                        .font(.system(size: captionSize * scale, design: design))
                        .foregroundStyle(WatchInk.muted)
                        .lineLimit(1)
                        .fixedSize()
                    Spacer(minLength: 0)
                    countdownDuration(remaining)
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .foregroundStyle(tint)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .combine)
            }
            VStack(spacing: 6 * scale) {
                if let progress = clock.progress {
                    ProgressView(value: progress)
                        .progressViewStyle(WatchThinCourseProgressStyle(tint: tint, track: WatchInk.rule))
                        .accessibilityLabel("课程进度")
                        .accessibilityValue(clock.remainingMinutes.map { "剩余\($0)分钟" } ?? "即将下课")
                } else {
                    Capsule().fill(WatchInk.rule).frame(height: 3)
                        .accessibilityHidden(true)
                }
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(course.startTime).foregroundStyle(tint)
                    Spacer(minLength: 0)
                    Text(course.endTime).foregroundStyle(WatchInk.muted)
                }
                .font(.system(size: captionSize * scale, weight: .medium, design: design))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("打开完整课程详情")
    }

    /// 「35 分钟」 under an hour, 「1 小时 20 分」 from there, the units set smaller than the figures.
    private func countdownDuration(_ remaining: Int) -> Text {
        let numberFont = Font.system(size: countdownSize * scale, weight: .semibold, design: design)
        let unitFont = Font.system(size: unitSize * scale, weight: .medium, design: design)
        if remaining >= 60 {
            let hours = Text(verbatim: "\(remaining / 60)").font(numberFont)
            let hourUnit = Text(verbatim: " 小时").font(unitFont)
            if remaining % 60 == 0 { return Text("\(hours)\(hourUnit)") }
            let minutes = Text(verbatim: "\(remaining % 60)").font(numberFont)
            let minuteUnit = Text(verbatim: " 分").font(unitFont)
            return Text("\(hours)\(hourUnit) \(minutes)\(minuteUnit)")
        }
        let minutes = Text(verbatim: "\(remaining)").font(numberFont)
        let unit = Text(verbatim: " 分钟").font(unitFont)
        return Text("\(minutes)\(unit)")
    }
}

/// The first class of a day ahead, drawn to fill the screen.
private struct WatchScheduledCourse: View {
    @Environment(\.watchFontDesign) private var design
    @ScaledMetric(relativeTo: .title2) private var startTimeSize = 32
    @ScaledMetric(relativeTo: .headline) private var titleSize = 16
    @ScaledMetric(relativeTo: .caption2) private var captionSize = 11
    let course: WatchCourse
    let week: Int
    let tint: Color

    private var location: String? { course.room?.isEmpty == false ? course.room : nil }

    var body: some View {
        GeometryReader { geometry in
            let width = max(1, geometry.size.width - 20)
            let height = max(1, geometry.size.height - 16)
            let idealHeight = startTimeSize * 1.3 + titleSize * 1.4
                + captionSize * (location == nil ? 1.4 : 2.8) + 16
            let idealWidth = startTimeSize * 3.1 + captionSize * 4.5 + 6
            let scale = min(WatchCourseViewport.scale(in: geometry.size), height / idealHeight, width / idealWidth)
            VStack(alignment: .leading, spacing: 0) {
                VStack(alignment: .leading, spacing: 4 * scale) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("首节课")
                        Spacer(minLength: 0)
                        if week > 0 { Text("第\(week)周") }
                    }
                    .font(.system(size: captionSize * scale, design: design))
                    .foregroundStyle(WatchInk.muted)
                    .lineLimit(1)
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(course.startTime)
                            .font(.system(size: startTimeSize * scale, weight: .semibold, design: design))
                            .foregroundStyle(tint)
                            .minimumScaleFactor(0.7)
                        Text("– \(course.endTime)")
                            .font(.system(size: captionSize * scale, weight: .medium, design: design))
                            .foregroundStyle(WatchInk.muted)
                            .minimumScaleFactor(0.7)
                    }
                    .monospacedDigit()
                    .lineLimit(1)
                }
                Spacer(minLength: 8 * scale)
                VStack(alignment: .leading, spacing: 4 * scale) {
                    Text(course.name)
                        .font(.system(size: titleSize * scale, weight: .semibold, design: design))
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .allowsTightening(true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if let location {
                        Text(location)
                            .font(.system(size: captionSize * scale, design: design))
                            .foregroundStyle(WatchInk.muted)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                }
            }
            .foregroundStyle(.white)
            .frame(width: width, height: height, alignment: .topLeading)
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .contentShape(Rectangle())
            .accessibilityElement(children: .combine)
            .accessibilityHint("打开完整课程详情")
        }
    }
}

private struct WatchThinCourseProgressStyle: ProgressViewStyle {
    let tint: Color
    let track: Color

    func makeBody(configuration: Configuration) -> some View {
        let fraction = min(1, max(0, configuration.fractionCompleted ?? 0))
        GeometryReader { geometry in
            Capsule().fill(track)
                .overlay(alignment: .leading) {
                    Capsule().fill(tint)
                        .frame(width: geometry.size.width * fraction)
                }
        }
        .frame(height: 3)
    }
}

private struct WatchDayNote: View {
    @Environment(\.watchFontDesign) private var design
    let note: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Capsule()
                .fill(WatchInk.accent)
                .frame(width: 18, height: 3)
                .accessibilityHidden(true)
            Text(note)
                .font(.system(.body, design: design, weight: .medium))
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 10)
        .padding(.vertical, 10)
    }
}

/// A raised card, tinted for the one a screen is about.
struct WatchCardSurface: ViewModifier {
    @Environment(\.watchCardRule) private var rule
    var featured = false

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: WatchInk.radius, style: .continuous)
        content
            .background {
                shape.fill(WatchInk.surface)
                if featured { shape.fill(WatchInk.accent.opacity(0.18)) }
            }
            .overlay {
                if rule { shape.strokeBorder(WatchInk.rule, lineWidth: 0.5).allowsHitTesting(false) }
            }
            .contentShape(shape)
    }
}

/// Today, once its last class is over.
private struct WatchCompletedDayCard: View {
    @Environment(\.watchFontDesign) private var design
    let courseCount: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("今日课程已结束")
                .font(.system(.headline, design: design, weight: .semibold))
                .fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 2) {
                Text("已完成 \(courseCount) 节课").foregroundStyle(WatchInk.accent).fixedSize()
                Text("好好休息").foregroundStyle(WatchInk.muted).fixedSize()
            }
            .font(.caption2)
        }
        .foregroundStyle(.white)
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .modifier(WatchCardSurface(featured: true))
        .accessibilityElement(children: .combine)
    }
}

/// A day without classes, in or out of the term, over the week it belongs to.
private struct WatchRestDayState: View {
    @Environment(\.watchFontDesign) private var design
    let snapshot: ScheduleEnvelope
    let pages: WatchSchedulePages
    let day: Date
    let now: Date
    let vacation: WatchVacation?
    let scale: CGFloat
    let selectDate: (Date) -> Void

    private var status: String {
        if let vacation { return vacation.kind.name }
        return snapshot.calendar.isDate(day, inSameDayAs: now) ? "今日无课" : "这天无课"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8 * scale) {
            VStack(alignment: .leading, spacing: 3) {
                Text(status)
                    .font(.system(.title3, design: design, weight: .semibold))
                    .fixedSize(horizontal: false, vertical: true)
                // A public holiday gets its greeting: 「中秋快乐」.
                if let greeting = ChineseCalendarInfo.restGreeting(forDate: WatchCalendarText.key(day, calendar: snapshot.calendar)) {
                    Text(greeting)
                        .font(.caption2)
                        .foregroundStyle(WatchInk.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let countdown = vacation?.countdown {
                    Text(countdown)
                        .font(.caption2)
                        .foregroundStyle(WatchInk.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .combine)
            WatchWeekCourseChart(
                days: pages.week(containing: day),
                selection: snapshot.calendar.startOfDay(for: day),
                calendar: snapshot.calendar,
                scale: scale,
                // Outside the term only today has a page to go to.
                hasPage: { pages.page(on: $0) != nil },
                selectDate: selectDate
            )
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 10)
        .padding(.top, 2)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// 「本周课数」: a bar a day, and a tap on one goes to that day.
private struct WatchWeekCourseChart: View {
    @Environment(\.watchFontDesign) private var design
    @ScaledMetric(relativeTo: .caption2) private var plotHeight = 42
    @ScaledMetric(relativeTo: .caption2) private var labelSize = 11
    let days: [WatchWeekDay]
    let selection: Date
    let calendar: Calendar
    let scale: CGFloat
    let hasPage: (Date) -> Bool
    let selectDate: (Date) -> Void

    private var chartHeight: CGFloat { plotHeight * scale * scale }

    var body: some View {
        let maximum = max(1, days.compactMap(\.courseCount).max() ?? 0)
        VStack(alignment: .leading, spacing: 4) {
            Text("本周课数")
                .font(.system(size: labelSize, design: design))
                .foregroundStyle(WatchInk.muted)
            HStack(alignment: .bottom, spacing: 2) {
                ForEach(days) { day in
                    Button { selectDate(day.date) } label: {
                        column(day, maximum: maximum)
                    }
                    .buttonStyle(.plain)
                    .disabled(day.courseCount == nil || !hasPage(day.date))
                    .accessibilityLabel("\(WatchCalendarText.monthDay(day.date, calendar: calendar))，周\(day.weekday)")
                    .accessibilityValue(day.courseCount.map { "\($0) 节课" } ?? "未同步")
                    .accessibilityAddTraits(day.date == selection ? .isSelected : [])
                }
            }
        }
    }

    private func column(_ day: WatchWeekDay, maximum: Int) -> some View {
        let selected = day.date == selection
        let count = day.courseCount ?? 0
        let barHeight = count > 0 ? max(3, (chartHeight - 18) * CGFloat(count) / CGFloat(maximum)) : 3
        return VStack(spacing: 3) {
            VStack(spacing: 3) {
                Spacer(minLength: 0)
                Text(day.courseCount.map(String.init) ?? "–")
                    .foregroundStyle(selected ? WatchInk.accent : WatchInk.muted)
                if day.courseCount != nil {
                    RoundedRectangle(cornerRadius: 3)
                        .fill(selected ? WatchInk.accent : Color.white.opacity(0.5))
                        .frame(width: 10, height: barHeight)
                } else {
                    Color.clear.frame(height: 3)
                }
            }
            .frame(height: chartHeight)
            Text(day.weekday)
                .fontWeight(selected ? .semibold : .regular)
                .foregroundStyle(selected ? WatchInk.accent : .white)
            Text("\(day.dayNumber)")
                .foregroundStyle(selected ? WatchInk.accent : WatchInk.muted)
        }
        .font(.system(size: labelSize, design: design))
        .monospacedDigit()
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 3)
        .background(selected ? WatchInk.accent.opacity(0.12) : .clear,
                    in: RoundedRectangle(cornerRadius: 7))
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
    }
}

private struct WatchSyncBadge: View {
    let label: String
    let symbol: String
    let tint: Color

    var body: some View {
        Label(label, systemImage: symbol)
            .font(.system(size: 9, weight: .semibold))
            .foregroundStyle(tint)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(tint.opacity(0.13), in: Capsule())
    }

    /// What a day's page says about the sync: only what the wearer can act
    /// on. The rest is on the 「同步与连接」 page.
    static func all(for state: ScheduleDisplayState) -> [WatchSyncBadge] {
        switch state {
        case .stale: return [WatchSyncBadge(label: "数据待更新", symbol: "clock.badge.exclamationmark", tint: .orange)]
        case .loginRequired: return [WatchSyncBadge(label: "需在 iPhone 登录", symbol: "iphone", tint: .orange)]
        case .failed(.unsupportedVersion): return [WatchSyncBadge(label: "请更新两端 App", symbol: "arrow.down.app", tint: .orange)]
        default: return []
        }
    }
}

private struct WatchCalendarNotice: View {
    let symbol: String
    let text: String

    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: symbol).font(.title3).foregroundStyle(.secondary)
            Text(text).font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
    }
}

/// A card for a screen with nothing to list: why, and what to do about it.
struct WatchEmptyState: View {
    let symbol: String
    let title: String
    let message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: symbol)
                .font(.system(size: 24, weight: .light))
                .foregroundStyle(WatchInk.accent)
                .frame(height: 30)
                .accessibilityHidden(true)
            Text(title).font(.headline)
                .fixedSize(horizontal: false, vertical: true)
            Text(message).font(.caption2).foregroundStyle(WatchInk.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(.white)
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .modifier(WatchCardSurface(featured: true))
        .accessibilityElement(children: .combine)
    }
}

/// 「课程详情」, a sheet over the day: the class, what is written for it in 日程, where and with whom.
struct WatchCourseDetail: View {
    @Environment(\.watchFontDesign) private var design
    let course: WatchCourse

    var body: some View {
        List {
            VStack(alignment: .leading, spacing: 8) {
                Text(course.name)
                    .font(.system(.title3, design: design, weight: .semibold))
                    .fixedSize(horizontal: false, vertical: true)
                Text("\(course.startTime) – \(course.endTime)")
                    .font(.headline).monospacedDigit()
                    .foregroundStyle(WatchInk.accent)
                    .fixedSize(horizontal: false, vertical: true)
                Text(course.periodLabel).font(.caption2).foregroundStyle(WatchInk.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 6)
            .listRowBackground(Color.clear)

            WatchCourseAgendaView(courseName: course.name)

            Section {
                detail("上课地点", value: course.room?.isEmpty == false ? course.room! : "地点待确认", symbol: "mappin")
                if let campus = course.campus, !campus.isEmpty { detail("校区", value: campus, symbol: "building.2") }
                detail("任课教师", value: course.teacher?.isEmpty == false ? course.teacher! : "教师待确认", symbol: "person")
            }
            .listRowBackground(RoundedRectangle(cornerRadius: WatchInk.radius, style: .continuous).fill(WatchInk.surface))
        }
        .listStyle(.carousel)
        .foregroundStyle(.white)
        .watchPageBackground()
        .watchScrollEdge()
        .navigationTitle("课程详情")
    }

    private func detail(_ title: String, value: String, symbol: String) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Label(title, systemImage: symbol).font(.caption2).foregroundStyle(WatchInk.muted)
            Text(value).font(.body)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

extension View {
    fileprivate func watchTodayOverlay(isVisible: Bool, size: CGSize, action: @escaping () -> Void) -> some View {
        overlay {
            WatchTodayOverlay(isVisible: isVisible, size: size, action: action)
        }
    }

    /// A round button of the navigation bar: glass where the system has it.
    @ViewBuilder
    func watchNavigationButton() -> some View {
        if #available(watchOS 26.0, *) {
            self.buttonStyle(.glass).buttonBorderShape(.circle)
        } else {
            self.buttonStyle(.bordered).buttonBorderShape(.circle)
        }
    }

    /// Content fades softly under the bars as it scrolls, where the system has it.
    @ViewBuilder
    func watchScrollEdge() -> some View {
        if #available(watchOS 26.0, *) {
            self.scrollEdgeEffectStyle(.soft, for: .vertical)
        } else {
            self
        }
    }

    func watchPageBackground() -> some View {
        containerBackground(WatchInk.canvas, for: .navigation)
    }
}

private enum WatchCourseColor {
    static let palette: [Color] = [.blue, .green, .orange, .pink, .purple, .cyan, .yellow]

    /// The course's colour in the phone's timetable. A phone app that sends
    /// no colours leaves the Watch to pick one of its own by the course's id.
    static func color(for course: WatchCourse, in snapshot: ScheduleEnvelope) -> Color {
        if let tint = snapshot.appearance?.tint(named: course.name) {
            return Color(red: tint.red, green: tint.green, blue: tint.blue)
        }
        var hash: UInt64 = 5_381
        for scalar in course.id.unicodeScalars {
            hash = ((hash << 5) &+ hash) &+ UInt64(scalar.value)
        }
        return palette[Int(hash % UInt64(palette.count))]
    }
}

enum WatchCalendarText {
    /// The title of a day's page: 「今天」, otherwise 「12.9 周三」.
    static func title(_ date: Date, isToday: Bool, calendar: Calendar) -> String {
        isToday ? "今天" : format(date, pattern: "M.d EEE", calendar: calendar)
    }

    /// 「12月9日」, for VoiceOver.
    static func monthDay(_ date: Date, calendar: Calendar) -> String {
        format(date, pattern: "M月d日", calendar: calendar)
    }

    /// "yyyy-MM-dd", the key the Chinese calendar looks a date up by.
    static func key(_ date: Date, calendar: Calendar) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static func monthDayTime(_ date: Date, calendar: Calendar) -> String {
        format(date, pattern: "M月d日 HH:mm", calendar: calendar)
    }

    private static func format(_ date: Date, pattern: String, calendar: Calendar) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = pattern
        return formatter.string(from: date)
    }
}
