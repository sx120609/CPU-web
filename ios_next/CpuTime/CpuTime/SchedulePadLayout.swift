import CoreGraphics
import Foundation

/// How the timetable uses a window larger than a phone's: an iPad, full screen
/// or in a wide enough split. Everything here follows the space the view is
/// given, not the device, so a narrow split falls back to the phone layout.
enum SchedulePadLayout {
    /// The narrowest content that keeps a side column next to the day or month.
    static let sideColumnThreshold: CGFloat = 760
    /// Room between the main column and the side column.
    static let sideColumnGap: CGFloat = 16
    /// A stretched row never grows past this many times its chosen height.
    static let largestStretch: CGFloat = 2.4
    /// Nor past this many points, unless the chosen height is already taller:
    /// a few classes pulled over a whole screen read worse than rows left at
    /// a comfortable height with room under them.
    static let tallestStretchedRow: CGFloat = 96

    /// The width of the side column beside the day view, or nil when the
    /// content is too narrow for one. It takes about a third, within limits
    /// that keep a seven-column month readable and the day column the wider.
    static func sideColumnWidth(contentWidth: CGFloat) -> CGFloat? {
        guard contentWidth >= sideColumnThreshold else { return nil }
        return min(380, max(300, (contentWidth * 0.34).rounded()))
    }

    /// The month view puts 当天安排 beside the calendar once the calendar
    /// itself keeps at least a phone's width of day cells.
    static func monthSideColumnWidth(contentWidth: CGFloat) -> CGFloat? {
        guard contentWidth >= 960 else { return nil }
        return min(400, max(320, (contentWidth * 0.32).rounded()))
    }

    /// The row height that makes a grid of `rows` rows fill `available`.
    /// `fixed` is the grid's height with rows of zero height (header, gaps,
    /// padding) and `perRow` how much one point of row height adds to it.
    /// Never less than `base`, the height the user chose: a grid that is
    /// already taller than the window scrolls as before. Never more than
    /// `tallestStretchedRow` either, unless `base` is.
    static func stretchedRowHeight(base: CGFloat, available: CGFloat, fixed: CGFloat, perRow: CGFloat) -> CGFloat {
        guard base > 0, perRow > 0, available > fixed else { return base }
        let fitted = ((available - fixed) / perRow).rounded(.down)
        return min(max(base, fitted), (base * largestStretch).rounded(.down), max(base, tallestStretchedRow))
    }

    /// The month's row height when its `weeks` rows share `available`.
    /// `chrome` is the weekday header and padding around the rows and
    /// `spacing` the gap added to every row.
    static func monthRowHeight(base: CGFloat, available: CGFloat, chrome: CGFloat, spacing: CGFloat, weeks: Int) -> CGFloat {
        guard weeks > 0, available > chrome else { return base }
        let fitted = ((available - chrome) / CGFloat(weeks) - spacing).rounded(.down)
        return min(max(base, fitted), (base * largestStretch).rounded(.down))
    }

    /// How many course names a month cell lists before the rest become 「+N」:
    /// what fits under the date once `reserved` points are taken by the date,
    /// its lunar line and the partner's count, and never fewer than a phone's three.
    static func monthLineLimit(rowHeight: CGFloat, reserved: CGFloat, lineHeight: CGFloat) -> Int {
        guard lineHeight > 0 else { return 3 }
        return max(3, Int(((rowHeight - reserved) / lineHeight).rounded(.down)))
    }
}

/// The type of the month calendar. As in NapTable the date, the lunar line
/// under it and the week column grow with the calendar's width and with the
/// text size, so a wide window or a larger text setting gets larger dates.
enum ScheduleMonthLayout {
    /// Room above the date's disc: the 休/班 badge stands 5 points proud of it.
    static let topInset: CGFloat = 6
    /// From the disc down to the lunar line.
    static let dateSpacing: CGFloat = 3

    /// 1 on a phone at the default text size, up to 1.4 in a wide window,
    /// times the Dynamic Type scale, and never so large that the seven date
    /// columns stop fitting side by side.
    static func textScale(width: CGFloat, dynamicTypeScale: CGFloat = 1) -> CGFloat {
        let columnLimit = max(1, (width - 44) / 7 / 32)
        return min(min(1.4, max(1, width / 350)) * dynamicTypeScale, columnLimit)
    }

    static func numberSize(_ scale: CGFloat) -> CGFloat { 18 * scale }
    /// The disc behind the number: filled on the selected day, ringed on today.
    static func discSize(_ scale: CGFloat) -> CGFloat { 30 * scale }
    static func subtitleSize(_ scale: CGFloat) -> CGFloat { 10 * scale }
    static func weekColumnWidth(_ scale: CGFloat) -> CGFloat { 18 * scale }

    /// How far the 休/班 badge stands out past the date's disc: NapTable's 5
    /// points, less where the cell is too narrow for that (a 320-point phone),
    /// so the badge never reaches into the next day's cell. `slack` is the
    /// cell's own padding either side of the label. A cell not yet measured
    /// (width 0) gets the 5 points.
    static func badgeReach(cellWidth: CGFloat, scale: CGFloat, slack: CGFloat = 0) -> CGFloat {
        guard cellWidth > 0 else { return 5 }
        return min(5, max(0, (cellWidth - discSize(scale)) / 2 + slack))
    }

    /// The day a month marks as selected: the one a 今 is on its way to, else
    /// the user's own choice when it is in this month, else today, else the
    /// 1st. Every page of the month pager knows its day before it slides in.
    /// `month` is `yyyy-MM` or any date of the month.
    static func selection(in month: String, selected: String?, returning: String? = nil, today: String?) -> String? {
        let month = String(month.prefix(7))
        guard month.count == 7 else { return nil }
        if let returning, returning.hasPrefix(month) { return returning }
        if let selected, selected.hasPrefix(month) { return selected }
        if let today, today.hasPrefix(month) { return today }
        return month + "-01"
    }

    /// 当天安排 under the calendar lists this many lines at most; the count in
    /// its heading opens the whole day.
    static let previewRows = 4
    /// Between two lines of 当天安排.
    static let previewSpacing: CGFloat = 8

    /// The height 当天安排 keeps for its lines whatever the day holds, so the
    /// page under the calendar does not move as one day after another is picked.
    static func previewHeight(rowHeight: CGFloat, rows: Int = previewRows) -> CGFloat {
        CGFloat(max(1, rows)) * rowHeight + CGFloat(max(0, rows - 1)) * previewSpacing
    }

    /// What the date takes from the top of its cell before the course names
    /// start: the inset, the disc, the lunar line and the gaps around them.
    static func dateHeight(scale: CGFloat) -> CGFloat {
        topInset + discSize(scale) + dateSpacing + (12 * scale).rounded(.up) + 2
    }
}

/// The dates of one month laid out in whole weeks, Monday first. Kept apart
/// from the view so the arithmetic can be checked on its own.
enum ScheduleMiniMonthGrid {
    struct Day: Equatable {
        /// `yyyy-MM-dd`.
        let date: String
        let number: Int
        let inMonth: Bool
    }

    private static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Shanghai") ?? .current
        calendar.firstWeekday = 2
        return calendar
    }

    private static func text(year: Int, month: Int, day: Int) -> String {
        String(format: "%04d-%02d-%02d", year, month, day)
    }

    /// The year and month of a `yyyy-MM` or `yyyy-MM-dd` text.
    static func parts(_ month: String) -> (year: Int, month: Int)? {
        let pieces = month.split(separator: "-")
        guard pieces.count >= 2, let year = Int(pieces[0]), let value = Int(pieces[1]),
              (1...12).contains(value) else { return nil }
        return (year, value)
    }

    /// `month` moved by `offset` months, as `yyyy-MM`.
    static func month(_ month: String, offset: Int) -> String? {
        guard let parts = parts(month) else { return nil }
        let index = parts.year * 12 + (parts.month - 1) + offset
        return String(format: "%04d-%02d", index / 12, index % 12 + 1)
    }

    /// The month's weeks, each seven days from Monday, with the days of the
    /// neighbouring months that complete the first and last week.
    static func weeks(month: String) -> [[Day]] {
        guard let parts = parts(month),
              let first = calendar.date(from: DateComponents(year: parts.year, month: parts.month, day: 1)),
              let count = calendar.range(of: .day, in: .month, for: first)?.count else { return [] }
        // Sunday is 1: Monday leads, so Sunday trails by six.
        let leading = (calendar.component(.weekday, from: first) + 5) % 7
        let cells = Int((Double(leading + count) / 7).rounded(.up)) * 7
        let days: [Day] = (0..<cells).compactMap { index in
            guard let date = calendar.date(byAdding: .day, value: index - leading, to: first) else { return nil }
            let value = calendar.dateComponents([.year, .month, .day], from: date)
            guard let year = value.year, let month = value.month, let day = value.day else { return nil }
            return Day(date: text(year: year, month: month, day: day), number: day, inMonth: month == parts.month)
        }
        return stride(from: 0, to: days.count, by: 7).map { Array(days[$0..<min($0 + 7, days.count)]) }
    }
}
