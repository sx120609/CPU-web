import RelevanceKit
import SwiftUI
import WidgetKit

@main
struct CPUWatchWidgetBundle: WidgetBundle {
    var body: some Widget {
        NextCourseWatchWidget()
        CourseProgressCornerWidget()
    }
}

/// 「课程进度」 in a corner of the watch face: the minutes left with the
/// class's progress along the edge while one is on, between classes when
/// today's next one starts and its name, and a greeting once today has none
/// left.
private struct CourseProgressCornerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(
            kind: WatchScheduleWidgetConfiguration.cornerKind,
            provider: NextCourseTimelineProvider()
        ) { entry in
            CourseProgressCornerView(entry: entry)
                .containerBackground(for: .widget) { Color.black }
        }
        .configurationDisplayName("课程进度")
        .description("上课时显示离下课还有几分钟和课程进度，课间显示当天下一节课，今天没有后续课程时显示问候。")
        .supportedFamilies([.accessoryCorner])
    }
}

private struct NextCourseWatchWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(
            kind: WatchScheduleWidgetConfiguration.kind,
            provider: NextCourseTimelineProvider()
        ) { entry in
            NextCourseWidgetView(entry: entry)
                .containerBackground(for: .widget) {
                    // The watch's own black. A face takes the background
                    // away; the Smart Stack shows it as the card. A gradient
                    // here made the text look muddy.
                    Color.black
                }
        }
        .configurationDisplayName("下一节课")
        .description("在表盘或智能叠放中查看下一节课、教室和时间，上课时显示离下课还有几分钟。显示内容可在 iPhone 的设备与小组件中调整。")
        .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

private enum NextCourseWidgetState {
    /// The next class to attend.
    case course(ScheduleCourseOccurrence)
    /// A class is on, from and until when.
    case inClass(ScheduleCourseOccurrence, ClosedRange<Date>)
    /// No class is left in what the watch holds; the entry's `rest` says
    /// whether today had any.
    case empty
    /// Inside the term, on a week the phone has not sent.
    case stale
    /// Outside the term.
    case vacation(WatchVacationKind)
    case awaitingSync
}

private struct NextCourseWidgetEntry: TimelineEntry {
    let date: Date
    let state: NextCourseWidgetState
    let timezone: String
    let displayOptions: WatchWidgetDisplayOptions
    /// Why today has no class left, for the states that show none.
    var rest: WatchRestState = .freeDay
    /// The colours the phone's timetable gives the courses, when it sent them.
    var appearance: ScheduleWatchAppearance? = nil
    /// The Smart Stack window the entry falls in, if any.
    var relevanceWindow: WatchCourseRelevanceWindow? = nil

    /// A class that is on outranks a break, and a break the wait before the
    /// first class.
    var relevance: TimelineEntryRelevance? {
        relevanceWindow.map {
            TimelineEntryRelevance(score: $0.phase.score, duration: $0.end.timeIntervalSince(date))
        }
    }

    /// What the wait for the next class is, when the Smart Stack has a
    /// reason to show it.
    var contextualStatus: String? {
        guard case .course = state else { return nil }
        switch relevanceWindow?.phase {
        case .beforeClass: return "准备上课"
        case .betweenClasses: return "课间 · 下一节"
        case .inClass, nil: return nil
        }
    }
}

private struct NextCourseTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> NextCourseWidgetEntry {
        .preview
    }

    func getSnapshot(in context: Context, completion: @escaping (NextCourseWidgetEntry) -> Void) {
        completion(context.isPreview ? .preview : entry(at: .now, snapshot: loadSnapshot()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NextCourseWidgetEntry>) -> Void) {
        let now = Date.now
        let snapshot = loadSnapshot()
        let plan = WatchScheduleWidgetConfiguration.timelinePlan(for: snapshot, startingAt: now)
        let relevance = WatchCourseRelevanceProjection(snapshot: snapshot, dates: plan.dates)
        let entries = plan.dates.map { entry(at: $0, snapshot: snapshot, relevance: relevance) }
        completion(Timeline(entries: entries, policy: .after(plan.reload)))
    }

    private func entry(
        at date: Date,
        snapshot: ScheduleEnvelope?,
        relevance: WatchCourseRelevanceProjection? = nil
    ) -> NextCourseWidgetEntry {
        NextCourseWidgetEntry(
            date: date,
            state: state(at: date, snapshot: snapshot),
            timezone: snapshot?.timezone ?? TimeZone.current.identifier,
            displayOptions: snapshot?.appearance?.display ?? .default,
            rest: snapshot.map { WatchScheduleWidgetConfiguration.restState(in: $0, at: date) } ?? .freeDay,
            appearance: snapshot?.appearance,
            relevanceWindow: (relevance ?? WatchCourseRelevanceProjection(snapshot: snapshot, dates: [date]))
                .current(at: date)
        )
    }

    private func state(at date: Date, snapshot: ScheduleEnvelope?) -> NextCourseWidgetState {
        guard let snapshot else { return .awaitingSync }
        switch WatchScheduleWidgetConfiguration.notice(in: snapshot, at: date) {
        case .stale: return .stale
        case .vacation(let kind): return .vacation(kind)
        case nil: break
        }
        let calendar = snapshot.calendar
        if let current = WatchScheduleWidgetConfiguration.currentOccurrence(in: snapshot, at: date),
           let start = WatchScheduleWidgetConfiguration.courseStartDate(for: current, calendar: calendar),
           let end = WatchScheduleWidgetConfiguration.courseEndDate(for: current, calendar: calendar),
           start < end {
            return .inClass(current, start...end)
        }
        guard let occurrence = snapshot.nextCourseOccurrence(at: date) else { return .empty }
        return .course(occurrence)
    }

    /// The Smart Stack brings the widget forward around class times.
    @available(watchOS 11.0, *)
    func relevance() async -> WidgetRelevance<Void> {
        let windows = loadSnapshot().map { WatchScheduleWidgetConfiguration.relevanceWindows(for: $0, at: .now) } ?? []
        return WidgetRelevance(windows.map { window in
            // watchOS 26 tells a class, which is on the timetable, from a
            // break, which is only worth a look.
            if #available(watchOS 26.0, *) {
                return WidgetRelevanceAttribute(context: .date(
                    interval: DateInterval(start: window.start, end: window.end),
                    kind: window.phase == .betweenClasses ? .informational : .scheduled
                ))
            }
            return WidgetRelevanceAttribute(context: .date(from: window.start, to: window.end))
        })
    }

    private func loadSnapshot() -> ScheduleEnvelope? {
        guard let url = WatchScheduleWidgetConfiguration.sharedCacheURL(),
              let values = try? url.resourceValues(forKeys: [.fileSizeKey]),
              let size = values.fileSize, size <= ScheduleEnvelope.maximumBytes,
              let data = try? Data(contentsOf: url) else { return nil }
        return try? ScheduleEnvelope.decode(data)
    }
}

private extension NextCourseWidgetEntry {
    static let preview = NextCourseWidgetEntry(
        date: .now,
        state: .course(
            ScheduleCourseOccurrence(
                course: WatchCourse(
                    id: "preview-course",
                    name: "药物化学",
                    teacher: "王老师",
                    room: "教学楼 101",
                    campus: "江宁校区",
                    weekday: 3,
                    startPeriod: 3,
                    endPeriod: 4,
                    startTime: "09:55",
                    endTime: "11:35",
                    weeks: [1]
                ),
                date: .now
            )
        ),
        timezone: "Asia/Shanghai",
        displayOptions: .default
    )
}

private struct NextCourseWidgetView: View {
    let entry: NextCourseWidgetEntry
    @Environment(\.widgetFamily) private var family

    @ViewBuilder
    var body: some View {
        if let label = nextCourseAccessibilityLabel {
            content
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(label)
        } else {
            content
        }
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .accessoryInline:
            inlineContent
        case .accessoryCircular:
            circularContent
        default:
            rectangularContent
        }
    }

    /// The next class as VoiceOver reads it. It opens with what the wait is:
    /// 「准备上课」 in the twenty minutes before a class and 「课间 · 下一节」
    /// in a break, otherwise 「下一节」 or the day.
    private var nextCourseAccessibilityLabel: String? {
        guard case .course(let occurrence) = entry.state else { return nil }
        let course = occurrence.course
        let primary = entry.displayOptions.primaryValue(for: course)
        let time = "\(course.startTime) - \(course.endTime)"
        let detail = entry.displayOptions.metadata(for: course)
        return [
            entry.contextualStatus ?? entry.spokenDayLabel(occurrence.date) ?? "下一节",
            primary,
            entry.displayOptions.showTime && primary != time ? time : nil,
            detail != primary ? detail : nil,
        ]
        .compactMap { $0 }
        .joined(separator: "，")
    }

    @ViewBuilder
    private var inlineContent: some View {
        Group {
            switch entry.state {
            case .course(let occurrence):
                Text(inlineText(occurrence))
            case .inClass(let occurrence, let interval):
                Text(["\(remaining(interval))分下课", entry.displayOptions.primaryValue(for: occurrence.course)]
                    .compactMap { $0 }.joined(separator: " "))
            // Plain text from here on: most faces already put the app's
            // glyph before the inline slot.
            case .empty:
                Text(entry.rest.detail)
            case .stale:
                Text("打开课表更新")
            case .vacation(let kind):
                Text(kind.title)
            case .awaitingSync:
                Text("打开课表同步")
            }
        }
        .lineLimit(1)
        .fontDesign(.rounded)
        .monospacedDigit()
    }

    @ViewBuilder
    private var circularContent: some View {
        if case .inClass(let occurrence, let interval) = entry.state {
            let length = interval.upperBound.timeIntervalSince(interval.lowerBound)
            Gauge(value: min(1, max(0, entry.date.timeIntervalSince(interval.lowerBound) / length))) {
                Text("课程进度")
            } currentValueLabel: {
                VStack(spacing: 0) {
                    Text(remaining(interval), format: .number.grouping(.never))
                        .font(.system(.title3, design: .rounded, weight: .semibold))
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.65)
                    Text("分")
                        .font(.system(.caption2, design: .rounded))
                }
                .foregroundStyle(Color.watchAccent)
            }
            .gaugeStyle(.accessoryCircularCapacity)
            .tint(entry.courseColor(occurrence.course))
            .accessibilityLabel("\(occurrence.course.name)，还有 \(remaining(interval)) 分钟下课")
        } else {
            switch entry.state {
            case .course(let occurrence):
                // What the wait is over when it starts. The course's name
                // is left to the families with room for it.
                VStack(spacing: 2) {
                    Text(entry.dayLabel(occurrence.date) ?? "下一节")
                        .foregroundStyle(Color.watchAccent)
                        .font(.system(.caption2, design: .rounded, weight: .medium))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    Text(circularReading(occurrence.course))
                        .foregroundStyle(entry.courseColor(occurrence.course))
                        .font(.system(.headline, design: .rounded, weight: .semibold))
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(0.65)
                }
            case .inClass:
                EmptyView()
            case .empty:
                circularStatus(entry.rest.title, systemImage: entry.rest == .finished ? "checkmark" : "calendar")
            case .stale:
                circularStatus("待更新", systemImage: "arrow.clockwise")
            case .vacation:
                circularStatus("放假", systemImage: "sun.max")
            case .awaitingSync:
                circularStatus("未同步", systemImage: "iphone.and.arrow.forward")
            }
        }
    }

    /// The start time, or what stands in for it with the time switched off.
    private func circularReading(_ course: WatchCourse) -> String {
        entry.displayOptions.showTime ? course.startTime : entry.displayOptions.primaryValue(for: course) ?? course.startTime
    }

    /// A symbol over a word, for a state that has to say what it is.
    private func circularStatus(_ title: String, systemImage: String) -> some View {
        VStack(spacing: 3) {
            Image(systemName: systemImage)
                .font(.title3)
            Text(title)
                .font(.system(.caption2, design: .rounded, weight: .medium))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .foregroundStyle(Color.watchAccent)
        .widgetAccentable()
    }

    /// The course on the left, taking the room it needs, and one large
    /// reading on the right: the minutes left while it is on, otherwise when
    /// it starts.
    @ViewBuilder
    private var rectangularContent: some View {
        switch entry.state {
        case .course(let occurrence):
            lesson(occurrence, interval: nil)
        case .inClass(let occurrence, let interval):
            lesson(occurrence, interval: interval)
        case .empty:
            message(title: entry.rest.heading, detail: entry.restGreeting)
        case .stale:
            message(title: "课表需要更新", detail: "打开 App 同步")
        case .vacation(let kind):
            message(title: kind.title, detail: entry.restGreeting)
        case .awaitingSync:
            message(title: "课表还没同步", detail: "打开 iPhone 上的药大拾间同步")
        }
    }

    private func lesson(_ occurrence: ScheduleCourseOccurrence, interval: ClosedRange<Date>?) -> some View {
        HStack(spacing: 8) {
            ViewThatFits(in: .vertical) {
                courseColumn(occurrence.course, showsDetail: true, titleLines: 2)
                courseColumn(occurrence.course, showsDetail: true, titleLines: 1)
                courseColumn(occurrence.course, showsDetail: false, titleLines: 1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if entry.displayOptions.showTime {
                timeColumn(occurrence, interval: interval)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func courseColumn(_ course: WatchCourse, showsDetail: Bool, titleLines: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(entry.displayOptions.primaryValue(for: course) ?? "下一节课")
                .font(.system(.headline, design: .rounded, weight: .semibold))
                .lineLimit(titleLines)
            if showsDetail, let detail = entry.displayOptions.metadata(for: course),
               detail != entry.displayOptions.primaryValue(for: course) {
                // Room and teacher where both fit, otherwise the room alone,
                // cut in the middle so the number at its end survives.
                ViewThatFits(in: .horizontal) {
                    detailLine(detail)
                    detailLine(entry.displayOptions.location(for: course) ?? detail)
                }
            }
        }
        .monospacedDigit()
    }

    private func detailLine(_ text: String) -> some View {
        Text(text)
            .font(.system(.caption2, design: .rounded))
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .truncationMode(.middle)
    }

    private func timeColumn(_ occurrence: ScheduleCourseOccurrence, interval: ClosedRange<Date>?) -> some View {
        let day = entry.dayLabel(occurrence.date)
        return VStack(alignment: .trailing, spacing: 1) {
            if let interval {
                Text(remaining(interval), format: .number.grouping(.never))
                    .font(.system(.largeTitle, design: .rounded, weight: .medium))
            } else {
                Text(occurrence.course.startTime)
                    .font(.system(.headline, design: .rounded, weight: .semibold))
            }
            Text(interval != nil ? "分后下课" : day ?? "开课")
                .font(.caption2)
                .foregroundStyle(entry.courseColor(occurrence.course))
                .widgetAccentable()
        }
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.75)
        .fixedSize(horizontal: true, vertical: false)
    }

    private func message(title: String, detail: String?) -> some View {
        ViewThatFits(in: .vertical) {
            VStack(alignment: .leading, spacing: 3) {
                messageTitle(title)
                if let detail {
                    Text(detail)
                        .font(.system(.caption2, design: .rounded))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
            }
            messageTitle(title)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func messageTitle(_ title: String) -> some View {
        Text(title)
            .font(.system(.headline, design: .rounded, weight: .semibold))
            .lineLimit(2)
    }

    private func remaining(_ interval: ClosedRange<Date>) -> Int {
        WatchScheduleWidgetConfiguration.remainingMinutes(until: interval.upperBound, at: entry.date)
    }

    private func inlineText(_ occurrence: ScheduleCourseOccurrence) -> String {
        let course = occurrence.course
        // One line has no room for the rectangular family's date column, but a
        // course on another day must still say so.
        return [
            entry.dayLabel(occurrence.date),
            entry.displayOptions.showTime ? course.startTime : nil,
            entry.displayOptions.primaryValue(for: course),
            entry.displayOptions.metadata(for: course)
        ]
        .compactMap { $0 }
        .joined(separator: " ")
    }
}

private extension Color {
    /// The brand colour, light enough for the watch's black.
    static let watchAccent = Color(red: 70 / 255, green: 216 / 255, blue: 187 / 255)
}

private extension NextCourseWidgetEntry {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: timezone) ?? .current
        return calendar
    }

    /// 「明天」 or 「12.9」 for a class on another day, seen from this entry;
    /// nil for one today.
    func dayLabel(_ day: Date) -> String? {
        WatchScheduleWidgetConfiguration.dayLabel(for: day, relativeTo: date, calendar: calendar)
    }

    /// The same for VoiceOver, which reads 「12.9」 as a decimal.
    func spokenDayLabel(_ day: Date) -> String? {
        guard let label = dayLabel(day) else { return nil }
        guard label != "明天" else { return label }
        let parts = calendar.dateComponents([.month, .day], from: day)
        return "\(parts.month ?? 0)月\(parts.day ?? 0)日"
    }

    /// The course's colour in the phone's timetable, or the brand colour
    /// from a phone app that sends none.
    func courseColor(_ course: WatchCourse) -> Color {
        appearance?.tint(named: course.name).map { Color(red: $0.red, green: $0.green, blue: $0.blue) } ?? .watchAccent
    }

    /// What a day with no class left is wished: 「中秋快乐」 on a public
    /// holiday, otherwise 「好好休息」.
    var restGreeting: String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        let day = String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
        return ChineseCalendarInfo.restGreeting(forDate: day) ?? "好好休息"
    }
}

private struct CourseProgressCornerView: View {
    let entry: NextCourseWidgetEntry

    var body: some View {
        switch entry.state {
        case .inClass(let occurrence, let interval):
            let minutes = WatchScheduleWidgetConfiguration.remainingMinutes(until: interval.upperBound, at: entry.date)
            reading("\(minutes)分")
                .widgetLabel {
                    ProgressView(timerInterval: interval, countsDown: false) {
                        EmptyView()
                    } currentValueLabel: {
                        EmptyView()
                    }
                    .foregroundStyle(Color.watchAccent)
                    .tint(entry.courseColor(occurrence.course))
                }
                .accessibilityLabel("\(occurrence.course.name)，\(occurrence.course.startTime) - \(occurrence.course.endTime)，还有 \(minutes) 分钟下课")
        // A corner is for today: a class on another day is a day at rest.
        case .course(let occurrence) where entry.dayLabel(occurrence.date) == nil:
            let course = occurrence.course
            let color = entry.courseColor(course)
            let name = entry.displayOptions.primaryValue(for: course) ?? "下一节课"
            reading(course.startTime, color: color)
                .widgetLabel {
                    Text(name)
                        .fontDesign(.rounded)
                        .monospacedDigit()
                        .foregroundStyle(color)
                        .lineLimit(1)
                }
                .accessibilityLabel(
                    ["下一节", "今天", course.name, "\(course.startTime) - \(course.endTime)", entry.displayOptions.metadata(for: course)]
                        .compactMap { $0 }
                        .joined(separator: "，")
                )
        case .course, .empty:
            rest(detail: entry.rest.detail)
        case .vacation(let kind):
            rest(detail: kind.title)
        case .stale:
            reading("待更新", size: .title3)
                .widgetLabel { label("打开课表更新") }
        case .awaitingSync:
            reading("未同步", size: .title3)
                .widgetLabel { label("打开课表同步") }
        }
    }

    /// The greeting, with why there is nothing else to show along the edge.
    private func rest(detail: String) -> some View {
        reading(entry.restGreeting, size: .title3)
            .widgetLabel { label(detail) }
            .accessibilityLabel("\(entry.restGreeting)，\(detail)")
    }

    private func label(_ text: String) -> some View {
        Text(text)
            .fontDesign(.rounded)
            .monospacedDigit()
            .foregroundStyle(Color.watchAccent)
    }

    private func reading(_ text: String, size: Font.TextStyle = .title2, color: Color = .watchAccent) -> some View {
        Text(verbatim: text)
            .foregroundStyle(color)
            .font(.system(size, design: .rounded, weight: .medium))
            .monospacedDigit()
            .lineLimit(1)
            .widgetCurvesContent()
    }
}

// MARK: Previews

/// Every state the complications draw, to check them without a paired watch.
private extension NextCourseWidgetEntry {
    enum PreviewState {
        case inClass, nextToday, tomorrow, longName, freeDay, finished, stale, vacation, unsynced
    }

    static func preview(_ state: PreviewState) -> NextCourseWidgetEntry {
        let date = ISO8601DateFormatter().date(from: "2026-10-19T10:02:00+08:00")!
        let long = state == .longName
        let course = WatchCourse(
            id: "preview-course",
            name: long ? "药物分析与药品质量控制综合实验" : "药物化学",
            teacher: "王老师",
            room: long ? "江宁校区第一教学楼 A-302 多媒体教室" : "教学楼 101",
            campus: "江宁校区",
            weekday: 1,
            startPeriod: 3,
            endPeriod: 4,
            startTime: state == .inClass ? "09:55" : "10:20",
            endTime: state == .inClass ? "11:35" : "11:55",
            weeks: [7]
        )
        func entry(_ value: NextCourseWidgetState, rest: WatchRestState = .freeDay) -> NextCourseWidgetEntry {
            NextCourseWidgetEntry(date: date, state: value, timezone: "Asia/Shanghai",
                                  displayOptions: .default, rest: rest)
        }
        switch state {
        case .inClass:
            let start = date.addingTimeInterval(-7 * 60)
            return entry(.inClass(ScheduleCourseOccurrence(course: course, date: date), start...start.addingTimeInterval(100 * 60)))
        case .nextToday, .longName:
            return entry(.course(ScheduleCourseOccurrence(course: course, date: date)))
        case .tomorrow:
            return entry(.course(ScheduleCourseOccurrence(course: course, date: date.addingTimeInterval(24 * 60 * 60))),
                         rest: .finished)
        case .freeDay: return entry(.empty)
        case .finished: return entry(.empty, rest: .finished)
        case .stale: return entry(.stale)
        case .vacation: return entry(.vacation(.winter))
        case .unsynced: return entry(.awaitingSync)
        }
    }
}

#Preview("矩形 · 下一节课", as: .accessoryRectangular) {
    NextCourseWatchWidget()
} timeline: {
    NextCourseWidgetEntry.preview(.inClass)
    NextCourseWidgetEntry.preview(.nextToday)
    NextCourseWidgetEntry.preview(.tomorrow)
    NextCourseWidgetEntry.preview(.longName)
    NextCourseWidgetEntry.preview(.freeDay)
    NextCourseWidgetEntry.preview(.finished)
    NextCourseWidgetEntry.preview(.stale)
    NextCourseWidgetEntry.preview(.vacation)
    NextCourseWidgetEntry.preview(.unsynced)
}

#Preview("圆形 · 下一节课", as: .accessoryCircular) {
    NextCourseWatchWidget()
} timeline: {
    NextCourseWidgetEntry.preview(.inClass)
    NextCourseWidgetEntry.preview(.nextToday)
    NextCourseWidgetEntry.preview(.tomorrow)
    NextCourseWidgetEntry.preview(.longName)
    NextCourseWidgetEntry.preview(.freeDay)
    NextCourseWidgetEntry.preview(.finished)
    NextCourseWidgetEntry.preview(.stale)
    NextCourseWidgetEntry.preview(.vacation)
    NextCourseWidgetEntry.preview(.unsynced)
}

#Preview("行内 · 下一节课", as: .accessoryInline) {
    NextCourseWatchWidget()
} timeline: {
    NextCourseWidgetEntry.preview(.inClass)
    NextCourseWidgetEntry.preview(.nextToday)
    NextCourseWidgetEntry.preview(.tomorrow)
    NextCourseWidgetEntry.preview(.longName)
    NextCourseWidgetEntry.preview(.freeDay)
    NextCourseWidgetEntry.preview(.finished)
    NextCourseWidgetEntry.preview(.stale)
    NextCourseWidgetEntry.preview(.vacation)
    NextCourseWidgetEntry.preview(.unsynced)
}

#Preview("角落 · 课程进度", as: .accessoryCorner) {
    CourseProgressCornerWidget()
} timeline: {
    NextCourseWidgetEntry.preview(.inClass)
    NextCourseWidgetEntry.preview(.nextToday)
    NextCourseWidgetEntry.preview(.tomorrow)
    NextCourseWidgetEntry.preview(.longName)
    NextCourseWidgetEntry.preview(.freeDay)
    NextCourseWidgetEntry.preview(.finished)
    NextCourseWidgetEntry.preview(.stale)
    NextCourseWidgetEntry.preview(.vacation)
    NextCourseWidgetEntry.preview(.unsynced)
}
