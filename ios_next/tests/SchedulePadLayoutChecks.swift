import CoreGraphics

@main
struct SchedulePadLayoutChecks {
    static func main() {
        // The classic week grid: a 2-point inset, a 46-point date header, twelve
        // rows with 4 points between them and 4 points under the last.
        let fixed: CGFloat = 2 + 46 + 11 * 4 + 4
        func row(_ available: CGFloat, base: CGFloat = 44) -> CGFloat {
            SchedulePadLayout.stretchedRowHeight(base: base, available: available, fixed: fixed, perRow: 12)
        }
        // An iPad Pro 11-inch upright leaves about 960 points: the rows grow to fill them.
        precondition(row(960) == 72, "\(row(960))")
        precondition(fixed + 12 * row(960) <= 960)
        // A phone, or the iPad on its side: the grid is already taller, so nothing changes.
        precondition(row(560) == 44)
        precondition(row(0) == 44)
        // Never past 96 points, however tall the window; a compact row stops
        // sooner, at 2.4 times its height, and a taller chosen row stays as chosen.
        precondition(row(4000) == 96, "\(row(4000))")
        precondition(row(4000, base: 30) == 72, "\(row(4000, base: 30))")
        precondition(row(4000, base: 110) == 110, "\(row(4000, base: 110))")
        // The user's own row height is the floor, compact or enlarged.
        precondition(row(700, base: 40) == 50)
        precondition(row(700, base: 66) == 66)
        // Degenerate input keeps the base.
        precondition(SchedulePadLayout.stretchedRowHeight(base: 44, available: 900, fixed: 96, perRow: 0) == 44)

        // The side column beside the day view: from 760 points of content, about a third.
        precondition(SchedulePadLayout.sideColumnWidth(contentWidth: 759) == nil)
        precondition(SchedulePadLayout.sideColumnWidth(contentWidth: 358) == nil)
        precondition(SchedulePadLayout.sideColumnWidth(contentWidth: 802) == 300)
        precondition(SchedulePadLayout.sideColumnWidth(contentWidth: 1000) == 340)
        precondition(SchedulePadLayout.sideColumnWidth(contentWidth: 1344) == 380)
        // 当天安排 moves beside the month only when the calendar keeps a phone's width and more.
        precondition(SchedulePadLayout.monthSideColumnWidth(contentWidth: 802) == nil)
        precondition(SchedulePadLayout.monthSideColumnWidth(contentWidth: 1000) == 320)
        precondition(SchedulePadLayout.monthSideColumnWidth(contentWidth: 1344) == 400)

        // The month's rows share the height; five weeks in 700 points.
        let month = SchedulePadLayout.monthRowHeight(base: 88, available: 700, chrome: 38, spacing: 6, weeks: 5)
        precondition(month == 126, "\(month)")
        precondition(SchedulePadLayout.monthRowHeight(base: 88, available: 400, chrome: 38, spacing: 6, weeks: 6) == 88)
        precondition(SchedulePadLayout.monthRowHeight(base: 88, available: 5000, chrome: 38, spacing: 6, weeks: 5) == 211)
        // A phone's cell lists three names; a taller cell lists what fits.
        precondition(SchedulePadLayout.monthLineLimit(rowHeight: 88, reserved: 42, lineHeight: 15) == 3)
        precondition(SchedulePadLayout.monthLineLimit(rowHeight: 104, reserved: 58, lineHeight: 15) == 3)
        precondition(SchedulePadLayout.monthLineLimit(rowHeight: 126, reserved: 42, lineHeight: 18) == 4)
        precondition(SchedulePadLayout.monthLineLimit(rowHeight: 60, reserved: 42, lineHeight: 18) == 3)

        // The month's type: 1 on a 350-point calendar, growing with the width up to 1.4.
        precondition(ScheduleMonthLayout.textScale(width: 350) == 1)
        precondition(abs(ScheduleMonthLayout.textScale(width: 361) - 361.0 / 350) < 0.0001)
        precondition(ScheduleMonthLayout.textScale(width: 700) == 1.4)
        precondition(ScheduleMonthLayout.textScale(width: 1200) == 1.4)
        // A narrow phone, and a calendar not yet measured, stay at 1.
        precondition(ScheduleMonthLayout.textScale(width: 288) == 1)
        precondition(ScheduleMonthLayout.textScale(width: 0) == 1)
        // A larger text size scales it, as far as seven 32-point columns still fit.
        let largeType = ScheduleMonthLayout.textScale(width: 361, dynamicTypeScale: 1.5)
        precondition(abs(largeType - (361.0 - 44) / 7 / 32) < 0.0001, "\(largeType)")
        precondition(ScheduleMonthLayout.textScale(width: 361, dynamicTypeScale: 0.9) < 1)
        // The date's share of a cell at the default size: 6 + 30 + 3 + 12 + 2.
        precondition(ScheduleMonthLayout.dateHeight(scale: 1) == 53)
        precondition(SchedulePadLayout.monthLineLimit(rowHeight: 50 + ScheduleMonthLayout.dateHeight(scale: 1),
                                                      reserved: ScheduleMonthLayout.dateHeight(scale: 1) + 4,
                                                      lineHeight: 15) == 3)

        // The 休/班 badge stands 5 points proud of the disc where the cell has
        // the room, and is drawn in by what a narrow cell lacks.
        precondition(ScheduleMonthLayout.badgeReach(cellWidth: 44, scale: 1) == 5)
        precondition(ScheduleMonthLayout.badgeReach(cellWidth: 0, scale: 1) == 5)
        // 格子 on a 320-point phone: 26.7 points for the label and 2 of padding each side.
        let narrow = ScheduleMonthLayout.badgeReach(cellWidth: 26.7, scale: 1, slack: 2)
        precondition(abs(narrow - 0.35) < 0.0001, "\(narrow)")
        precondition(ScheduleMonthLayout.badgeReach(cellWidth: 20, scale: 1) == 0)

        // 当天安排 keeps room for four 54-point lines, 8 points apart, whatever the day holds.
        precondition(ScheduleMonthLayout.previewRows == 4)
        precondition(ScheduleMonthLayout.previewHeight(rowHeight: 54) == 240)
        precondition(ScheduleMonthLayout.previewHeight(rowHeight: 54, rows: 1) == 54)

        // The day a month marks: the day 今 is heading for, the day picked, today, the 1st.
        precondition(ScheduleMonthLayout.selection(in: "2026-12", selected: "2026-12-20", today: "2026-12-07") == "2026-12-20")
        precondition(ScheduleMonthLayout.selection(in: "2026-12-01", selected: "2026-11-20", today: "2026-12-07") == "2026-12-07")
        precondition(ScheduleMonthLayout.selection(in: "2027-01", selected: "2026-12-20", today: "2026-12-07") == "2027-01-01")
        precondition(ScheduleMonthLayout.selection(in: "2026-12", selected: "2026-12-20", returning: "2026-12-07",
                                                   today: "2026-12-07") == "2026-12-07")
        // The month 今 is leaving keeps its own day.
        precondition(ScheduleMonthLayout.selection(in: "2027-01", selected: "2027-01-15", returning: "2026-12-07",
                                                   today: "2026-12-07") == "2027-01-15")
        precondition(ScheduleMonthLayout.selection(in: "", selected: nil, today: nil) == nil)

        // The small month: whole weeks from Monday.
        let november = ScheduleMiniMonthGrid.weeks(month: "2026-11")
        precondition(november.count == 6 && november.allSatisfy { $0.count == 7 }, "\(november.count)")
        precondition(november[0].map(\.date).first == "2026-10-26")
        precondition(november[0][6] == .init(date: "2026-11-01", number: 1, inMonth: true))
        precondition(november[5].map(\.date) == ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03",
                                                 "2026-12-04", "2026-12-05", "2026-12-06"])
        // February 2027 starts on a Monday and fills four weeks exactly.
        let february = ScheduleMiniMonthGrid.weeks(month: "2027-02")
        precondition(february.count == 4 && february.allSatisfy { $0.allSatisfy(\.inMonth) })
        precondition(ScheduleMiniMonthGrid.weeks(month: "2028-02").flatMap { $0 }.filter(\.inMonth).count == 29)
        precondition(ScheduleMiniMonthGrid.weeks(month: "nonsense").isEmpty)
        // Turning the month crosses the year both ways.
        precondition(ScheduleMiniMonthGrid.month("2026-12", offset: 1) == "2027-01")
        precondition(ScheduleMiniMonthGrid.month("2027-01", offset: -1) == "2026-12")
        precondition(ScheduleMiniMonthGrid.month("2026-11-12", offset: 0) == "2026-11")
        print("SchedulePadLayout checks passed")
    }
}
