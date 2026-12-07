import ActivityKit
import Foundation

/// Shared wire model for the iPhone Live Activity and its WidgetKit view.
/// This file is compiled into both the app and the widget extension.
@available(iOS 16.1, *)
public struct ScheduleLiveActivityAttributes: ActivityAttributes, Equatable {
    public static let broadcastCoursesKey = "cpu.liveActivity.broadcastCourses"

    public enum TimingMode: String, Codable { case whole, segmented }
    public struct Segment: Codable, Hashable {
        public let period: Int
        public let startAt: Date
        public let endAt: Date
    }
    public struct Timeline: Equatable {
        public enum Phase { case upcoming, inClass, intermission, finished }
        public let phase: Phase
        public let index: Int
        public let start: Date
        public let target: Date
        /// End of the segment represented by the current state. During a
        /// segmented break this is the upcoming segment's end, while target
        /// remains its start for the countdown.
        public let courseEnd: Date
        public let finalEnd: Date
    }
    public static func resolveTimeline(_ segments: [Segment], mode: TimingMode, now: Date) -> Timeline? {
        guard let first = segments.first, let last = segments.last else { return nil }
        if now >= last.endAt { return Timeline(phase: .finished, index: segments.count - 1, start: last.endAt, target: last.endAt, courseEnd: last.endAt, finalEnd: last.endAt) }
        if now < first.startAt { return Timeline(phase: .upcoming, index: 0, start: now, target: first.startAt, courseEnd: last.endAt, finalEnd: last.endAt) }
        guard let index = segments.firstIndex(where: { now < $0.endAt }) else { return nil }
        let segment = segments[index]
        let inBreak = now < segment.startAt
        return Timeline(phase: mode == .segmented && inBreak ? .intermission : .inClass, index: index,
            start: mode == .whole ? first.startAt : inBreak ? segments[index - 1].endAt : segment.startAt,
            target: mode == .whole ? last.endAt : inBreak ? segment.startAt : segment.endAt,
            courseEnd: mode == .whole ? last.endAt : segment.endAt, finalEnd: last.endAt)
    }

    /// A course of the partner's (情侣课表) that runs around one of the
    /// user's: the activity shows both, one row each.
    public struct Companion: Codable, Hashable {
        /// The partner's name, the tag on their row.
        public let label: String
        public let name: String
        public let teacher: String
        public let location: String
        public let periodLabel: String?
        public let segments: [Segment]
        /// The same class in the same periods as the user's: shown once.
        public let together: Bool
        /// The hues the two picked for the couple timetable, the partner's
        /// and the user's. Optional: older snapshots have none.
        public var hue: Int?
        public var ownHue: Int?

        public init(label: String, name: String, teacher: String, location: String, periodLabel: String?,
                    segments: [Segment], together: Bool, hue: Int? = nil, ownHue: Int? = nil) {
            self.hue = hue
            self.ownHue = ownHue
            self.label = label
            self.name = name
            self.teacher = teacher
            self.location = location
            self.periodLabel = periodLabel
            self.segments = segments
            self.together = together
        }
    }

    /// The partner's course to show at `now`: the one in class first, else
    /// the next to start. Nil once all of them are over.
    public static func resolveCompanion(_ companions: [Companion]?, mode: TimingMode, now: Date) -> ContentState.Companion? {
        var upcoming: ContentState.Companion?
        for companion in companions ?? [] {
            guard let timeline = resolveTimeline(companion.segments, mode: mode, now: now), timeline.phase != .finished else { continue }
            if timeline.phase == .inClass {
                return ContentState.Companion(label: companion.label, phase: .inProgress, courseName: companion.name,
                    teacher: companion.teacher, location: companion.location, periodLabel: companion.periodLabel,
                    startDate: timeline.start, endDate: timeline.courseEnd, together: companion.together,
                    hue: companion.hue, ownHue: companion.ownHue, updatedAt: now)
            }
            // Before the course, or between two of its periods: count down to the start.
            let next = ContentState.Companion(label: companion.label, phase: .upcoming, courseName: companion.name,
                teacher: companion.teacher, location: companion.location, periodLabel: companion.periodLabel,
                startDate: timeline.target, endDate: timeline.finalEnd, together: companion.together,
                hue: companion.hue, ownHue: companion.ownHue, updatedAt: now)
            if upcoming == nil || next.startDate < upcoming!.startDate { upcoming = next }
        }
        return upcoming
    }

    public struct LocalCourse: Codable, Hashable {
        public var occurrenceId: String?
        public var accountScope: String?
        public var segments: [Segment]?
        public var mode: TimingMode?
        public var contentVersion: String?
        /// The partner's courses around this one. Optional: older snapshots have none.
        public var companions: [Companion]?
        /// A 日程, not a class: the activity counts to its start and its end in those words. Nil for a class.
        public var agenda: Bool?
        /// The partner's name when this is a class of theirs alone (情侣课表). Nil for the user's own.
        public var person: String?
        public let dateKey: String
        public let period: Int
        public let name: String
        public let teacher: String
        public let location: String
        public let periodLabel: String?
        public let startDate: Date
        public let endDate: Date
        public let weekRangeLabel: String?
        /// 这一天的调休说明。可选，旧快照解出来就是 nil。
        public let adjustmentNote: String?

        public init(dateKey: String, period: Int, name: String, teacher: String, location: String,
                    periodLabel: String?, startDate: Date, endDate: Date, weekRangeLabel: String?,
                    adjustmentNote: String? = nil) {
            self.dateKey = dateKey
            self.period = period
            self.name = name
            self.teacher = teacher
            self.location = location
            self.periodLabel = periodLabel
            self.startDate = startDate
            self.endDate = endDate
            self.weekRangeLabel = weekRangeLabel
            self.adjustmentNote = adjustmentNote
        }
    }

    public struct ContentState: Codable, Hashable {
        public enum Phase: String, Codable, Hashable {
            case idle
            case upcoming
            case inProgress
            case intermission
        }

        /// The partner's course beside the user's (情侣课表). `.inProgress`
        /// counts down to `endDate`, `.upcoming` to `startDate`.
        public struct Companion: Codable, Hashable {
            public let label: String
            public let phase: Phase
            public let courseName: String
            public let teacher: String
            public let location: String
            public let periodLabel: String?
            public let startDate: Date
            public let endDate: Date
            public let together: Bool
            /// The partner's and the user's colour of the couple timetable, as hues.
            public var hue: Int?
            public var ownHue: Int?
            /// When this state began, the origin of its countdown.
            public let updatedAt: Date

            public init(label: String, phase: Phase, courseName: String, teacher: String = "", location: String = "",
                        periodLabel: String? = nil, startDate: Date, endDate: Date, together: Bool = false,
                        hue: Int? = nil, ownHue: Int? = nil, updatedAt: Date = .now) {
                self.hue = hue
                self.ownHue = ownHue
                self.label = label
                self.phase = phase
                self.courseName = courseName
                self.teacher = teacher
                self.location = location
                self.periodLabel = periodLabel
                self.startDate = startDate
                self.endDate = endDate
                self.together = together
                self.updatedAt = updatedAt
            }
        }

        /// Optional and never sent by the server: the widget fills it from the
        /// timetable saved on the device, like the course text itself.
        public var companion: Companion? = nil
        /// A 日程, not a class. Optional and filled on the device, like `companion`.
        public var agenda: Bool? = nil
        public var isAgenda: Bool { agenda == true }
        /// Whose class this is when it is the partner's alone (情侣课表): the
        /// island names them on its left. Optional and filled on the device,
        /// like `companion`; nil for the user's own class.
        public var person: String? = nil
        /// The person's name, nil when blank.
        public var personLabel: String? {
            guard let value = person?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else { return nil }
            return value
        }
        /// When the countdown to `startDate` began: the reminder instant
        /// before a class, the end of the period before during a break. A
        /// stored instant, so the ring on the island drains from the same
        /// point at every render. Optional and filled on the device, like
        /// `companion`; nil while a class is on.
        public var countdownOrigin: Date? = nil

        // Missing only when enumerating retired activities for cleanup. New content always encodes 2.
        public let protocolVersion: Int?
        public var scheduleId: String?
        public var scheduleVersion: String?
        public var eventType: String?
        public var eventTime: Date?
        public let phase: Phase
        public let courseName: String
        public let teacher: String
        public let location: String
        /// Optional fields keep activities created by an older app version
        /// decodable while giving the Watch mirrored activity more context.
        public let periodLabel: String?
        public let dateLabel: String?
        /// The course's published week range (for example, "1-16周").
        /// Optional so activities created before this field was introduced
        /// remain decodable.
        public let weekRangeLabel: String?
        public let startDate: Date
        public let endDate: Date
        public let nextCourseName: String?
        public let nextCoursePeriod: String?
        public let nextCourseDateLabel: String?
        public let nextCourseWeekRangeLabel: String?
        public let nextCourseTeacher: String?
        public let nextCourseLocation: String?
        public let nextCourseStart: Date?
        public let nextCourseEnd: Date?
        /// 调休说明，例如「国庆节放假」或「上 9.16 周三的课」。空表示照常上课。
        /// Optional so an activity started before this field existed still
        /// decodes.
        public let adjustmentNote: String?
        public let updatedAt: Date
        /// Compact school-channel boundary marker. The widget resolves the
        /// student's actual course from the App Group snapshot instead of
        /// receiving personal course data in a broadcast payload.
        public let broadcastDateKey: String?
        public let broadcastPeriod: Int?
        public let broadcastPhase: String?
        public let broadcastTimestamp: Date?

        public init(
            phase: Phase,
            courseName: String,
            teacher: String = "",
            location: String = "",
            periodLabel: String? = nil,
            dateLabel: String? = nil,
            weekRangeLabel: String? = nil,
            startDate: Date,
            endDate: Date,
            nextCourseName: String? = nil,
            nextCoursePeriod: String? = nil,
            nextCourseDateLabel: String? = nil,
            nextCourseWeekRangeLabel: String? = nil,
            nextCourseTeacher: String? = nil,
            nextCourseLocation: String? = nil,
            nextCourseStart: Date? = nil,
            nextCourseEnd: Date? = nil,
            adjustmentNote: String? = nil,
            updatedAt: Date = .now,
            broadcastDateKey: String? = nil,
            broadcastPeriod: Int? = nil,
            broadcastPhase: String? = nil,
            broadcastTimestamp: Date? = nil
        ) {
            self.protocolVersion = 2
            self.phase = phase
            self.courseName = courseName
            self.teacher = teacher
            self.location = location
            self.periodLabel = periodLabel
            self.dateLabel = dateLabel
            self.weekRangeLabel = weekRangeLabel
            self.startDate = startDate
            self.endDate = endDate
            self.nextCourseName = nextCourseName
            self.nextCoursePeriod = nextCoursePeriod
            self.nextCourseDateLabel = nextCourseDateLabel
            self.nextCourseWeekRangeLabel = nextCourseWeekRangeLabel
            self.nextCourseTeacher = nextCourseTeacher
            self.nextCourseLocation = nextCourseLocation
            self.nextCourseStart = nextCourseStart
            self.nextCourseEnd = nextCourseEnd
            self.adjustmentNote = adjustmentNote?.trimmingCharacters(in: .whitespacesAndNewlines)
            self.updatedAt = updatedAt
            self.broadcastDateKey = broadcastDateKey
            self.broadcastPeriod = broadcastPeriod
            self.broadcastPhase = broadcastPhase
            self.broadcastTimestamp = broadcastTimestamp
        }

        /// 调休说明，去掉空白后为空就当没有。
        public var normalizedAdjustmentNote: String? {
            guard let value = adjustmentNote?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !value.isEmpty else { return nil }
            return value
        }

        /// Rehydrate a broadcast boundary with this user's private local
        /// timetable. Broadcast payloads intentionally carry no course text.
        public func resolvedForBroadcast(attributes: ScheduleLiveActivityAttributes? = nil, now: Date = .now, cachedCourses: [ScheduleLiveActivityAttributes.LocalCourse]? = nil) -> Self {
            guard let attributes, attributes.semester != "__preview__" else { return self }
            // A boundary push can be drawn a moment before this device's clock
            // reaches the boundary. Resolved at the clock's time it would keep
            // the period that just ended, its timer at zero, until the next
            // render: the boundary the push names counts as reached.
            var now = now
            if broadcastDateKey == attributes.dateKey, let boundary = broadcastTimestamp, boundary > now { now = boundary }
            let group = ((Bundle.main.object(forInfoDictionaryKey: "CPUAppGroupIdentifier") as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? "group.cn.cputime.mobile"
            let defaults = UserDefaults(suiteName: group)
            let courses = cachedCourses ?? defaults?.data(forKey: ScheduleLiveActivityAttributes.broadcastCoursesKey)
                .flatMap { try? JSONDecoder().decode([LocalCourse].self, from: $0) } ?? []
            let finalEnd = attributes.reservationEnd ?? now
            guard let identity = attributes.occurrenceId, let account = attributes.accountScope,
                  (cachedCourses != nil || defaults?.string(forKey: "cpu.liveActivity.account") == account),
                  let course = courses.first(where: { $0.occurrenceId == identity && $0.accountScope == account }),
                  let segments = course.segments,
                  let timeline = ScheduleLiveActivityAttributes.resolveTimeline(segments, mode: course.mode ?? .whole, now: now) else {
                return Self(phase: .idle, courseName: now >= finalEnd ? "课程已结束" : "课程信息暂不可用", startDate: now, endDate: finalEnd, updatedAt: now)
            }
            if timeline.phase == .finished {
                var ended = Self(phase: .idle, courseName: course.agenda == true ? "日程已结束" : "课程已结束", startDate: finalEnd, endDate: finalEnd, updatedAt: now)
                ended.agenda = course.agenda
                return ended
            }
            let phase: Phase = timeline.phase == .upcoming ? .upcoming : timeline.phase == .intermission ? .intermission : .inProgress
            var resolved = Self(phase: phase, courseName: course.name, teacher: course.teacher, location: course.location,
                periodLabel: course.periodLabel, dateLabel: attributes.dateKey, weekRangeLabel: course.weekRangeLabel,
                startDate: phase == .inProgress ? timeline.start : timeline.target,
                endDate: phase == .upcoming ? timeline.finalEnd : timeline.courseEnd,
                adjustmentNote: course.adjustmentNote, updatedAt: now)
            resolved.companion = ScheduleLiveActivityAttributes.resolveCompanion(course.companions, mode: course.mode ?? .whole, now: now)
            resolved.agenda = course.agenda
            resolved.person = course.person
            if phase == .intermission {
                resolved.countdownOrigin = timeline.start
            } else if phase == .upcoming, let reminder = attributes.reminderDate, reminder < timeline.target {
                resolved.countdownOrigin = reminder
            }
            return resolved

        }
    }

    public var occurrenceId: String?
    public var accountScope: String?
    public var scheduleId: String?
    public var scheduleVersion: String?
    public let semester: String
    public let dateKey: String
    public let week: Int
    public let broadcastWindow: String?
    public let broadcastChannel: String?
    public let reservationStart: Date?
    public let reservationEnd: Date?
    public let reminderDate: Date?

    public init(semester: String, dateKey: String, week: Int = 0, broadcastWindow: String? = nil, broadcastChannel: String? = nil, reservationStart: Date? = nil, reservationEnd: Date? = nil, reminderDate: Date? = nil) {
        self.semester = semester
        self.dateKey = dateKey
        self.week = week
        self.broadcastWindow = broadcastWindow
        self.broadcastChannel = broadcastChannel
        self.reservationStart = reservationStart
        self.reservationEnd = reservationEnd
        self.reminderDate = reminderDate
    }

    /// The activity should open the exact timetable context represented by the
    /// island. Keeping the query in the shared model means the app and widget
    /// extension cannot drift apart when a user taps the activity.
    public var deepLinkURL: URL {
        var components = URLComponents()
        components.scheme = "cputime-next"
        components.host = "schedule"
        components.queryItems = [
            URLQueryItem(name: "source", value: "live-activity"),
            URLQueryItem(name: "semester", value: semester.isEmpty ? nil : semester),
            URLQueryItem(name: "week", value: week > 0 ? String(week) : nil),
        ].filter { $0.value != nil }
        return components.url ?? URL(string: "cputime-next://schedule")!
    }
}

@available(iOS 16.1, *)
extension ScheduleLiveActivityAttributes {
    /// The longest text a countdown over `interval` shows, in zeros: "00:00"
    /// below 100 minutes, "000:00" from there (a two-period class starts at
    /// "100:00"). With an hours field, "0:00:00" from an hour up. The widgets
    /// lay the timer over this text: a timer takes all the width it is
    /// offered, and the fixed widths it had cut the longer values short.
    public static func countdownTemplate(_ interval: ClosedRange<Date>, showsHours: Bool = false) -> String {
        let seconds = max(0, interval.upperBound.timeIntervalSince(interval.lowerBound))
        if showsHours, seconds >= 3600 {
            return String(repeating: "0", count: String(Int(seconds / 3600)).count) + ":00:00"
        }
        return String(repeating: "0", count: max(2, String(Int(seconds / 60)).count)) + ":00"
    }

    /// A countdown of an hour or more reads with an hours field: three
    /// periods timed as one class are "2:15:00", not "135:00". The compact
    /// island has no room for the field and stays in minutes.
    public static func countdownShowsHours(_ interval: ClosedRange<Date>) -> Bool {
        interval.upperBound.timeIntervalSince(interval.lowerBound) >= 3600
    }

    /// When what an activity shows next changes after `now`: the class
    /// starting, a period or a break ending, and the same for the partner's
    /// courses beside it. Nil once nothing is left to change. Timed as one
    /// class, the periods in between change nothing.
    public static func nextChange(_ segments: [Segment], companions: [Companion]? = nil, mode: TimingMode, after now: Date) -> Date? {
        func boundaries(_ segments: [Segment]) -> [Date] {
            guard let first = segments.first, let last = segments.last else { return [] }
            return mode == .whole ? [first.startAt, last.endAt] : segments.flatMap { [$0.startAt, $0.endAt] }
        }
        return (boundaries(segments) + (companions ?? []).flatMap { boundaries($0.segments) }).filter { $0 > now }.min()
    }
}
