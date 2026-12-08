package cn.lizmt.cpuweb.schedule

import cn.lizmt.cpuweb.schedule.agenda.AgendaItem
import cn.lizmt.cpuweb.schedule.agenda.AgendaKind
import cn.lizmt.cpuweb.schedule.agenda.AgendaOccurrence
import cn.lizmt.cpuweb.schedule.agenda.AgendaRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime

/** The rules iOS 4.22 brought (NapTable's 日程 placement, overdue to-dos, homework) and 考试安排. */
class Ios422ParityTest {
    private val day = LocalDate.of(2026, 12, 8)
    private fun item(id: String, start: String, end: String = "", kind: AgendaKind = AgendaKind.Event, date: String = day.toString()) =
        AgendaItem(id, kind, id, date, start, end)
    private fun on(vararg items: AgendaItem) = items.map { AgendaOccurrence(it, day) }

    /** Four periods of 45 minutes, 08:00–09:40 and 10:00–11:40, 50 dp rows 4 dp apart. */
    private val rows = listOf(AgendaRules.Row(480, 525), AgendaRules.Row(535, 580), AgendaRules.Row(600, 645), AgendaRules.Row(655, 700))

    @Test
    fun anItemStartingDuringAClassIsACountOnIt() {
        val chips = AgendaRules.chips(on(item("quiz", "08:20", "08:40")), rows, 50f, 4f, listOf(1..2))
        assertEquals(1, chips.size)
        assertTrue(chips[0].beside)
        assertEquals(mapOf(0 to listOf("quiz")), AgendaRules.attached(chips).mapValues { (_, list) -> list.map { it.item.id } })
    }

    @Test
    fun aCardInFreeTimeStopsAtTheNextClass() {
        // 09:45 is in the break before period 3, which holds a class: the card is lifted to fit above it.
        val chips = AgendaRules.chips(on(item("talk", "10:00")), rows, 50f, 4f, listOf(3..4))
        assertTrue(chips[0].beside)
        val free = AgendaRules.chips(on(item("talk", "08:00", "08:30")), rows, 50f, 4f, listOf(3..4))
        assertFalse(free[0].beside)
        assertEquals(0f, free[0].y, 0.01f)
        // At least a period tall, and stopped above period 3 (y = 108).
        assertTrue(free[0].height >= 50f)
        assertTrue(free[0].y + free[0].height <= 108f)
    }

    @Test
    fun cardsThatCoverEachOtherShareACell() {
        val chips = AgendaRules.chips(on(item("a", "08:00"), item("b", "08:10")), rows, 50f, 4f, emptyList())
        assertEquals(1, chips.size)
        assertEquals(listOf("a", "b"), chips[0].entries.map { it.item.id })
        assertEquals(2, chips[0].marks.size)
    }

    @Test
    fun finishedItemsLeaveTheGrid() {
        val done = item("done", "08:00").copy(done = true)
        assertTrue(AgendaRules.chips(on(done), rows, 50f, 4f, emptyList()).isEmpty())
    }

    @Test
    fun overdueReadsAsNapTableSaysIt() {
        val todo = item("hw", "14:00", kind = AgendaKind.Todo)
        assertEquals("逾期不足 1 小时", AgendaRules.overdueText(todo, day.toString(), LocalDateTime.of(2026, 12, 8, 14, 30)))
        assertEquals("逾期 3 小时", AgendaRules.overdueText(todo, day.toString(), LocalDateTime.of(2026, 12, 8, 17, 5)))
        assertEquals("逾期 2 天", AgendaRules.overdueText(todo, day.toString(), LocalDateTime.of(2026, 12, 10, 15, 0)))
        assertNull(AgendaRules.overdueText(item("event", "14:00"), day.toString(), LocalDateTime.of(2026, 12, 9, 0, 0)))
        assertEquals("12 月 10 日 周四 14:00", AgendaRules.deadlineText("2026-12-10", "14:00", day))
        assertEquals("明天", AgendaRules.deadlineText("2026-12-09", "", day))
    }

    @Test
    fun homeworkIsATodoTitledWithTheCourse() {
        val draft = AgendaRules.homeworkDraft("", " 药理学 ", "2026-12-10", "08:00")
        assertEquals("药理学：", draft.title)
        assertEquals(AgendaKind.Todo, draft.kind)
        assertEquals(1440, draft.remind)
        val items = listOf(draft.copy(id = "hw0001", title = "药理学：第三章习题"), item("other", "", kind = AgendaKind.Todo).copy(title = "药剂学：报告"))
        assertEquals(listOf("hw0001"), AgendaRules.homework(items, "药理学").map { it.id })
        assertEquals("", AgendaRules.homeworkDraft("", "药理学", "", "").date)
    }

    @Test
    fun examTimesAreReadTheWayEachSchoolWritesThem() {
        assertEquals(ExamRules.When("2026-07-08", "09:00", "12:00"), ExamRules.parse("2026-07-08(09:00-12:00)"))
        assertEquals(ExamRules.When("2027-01-05", "09:30", "11:30"), ExamRules.parse("2027-01-05 09:30~11:30"))
        assertEquals(ExamRules.When("2027-01-05", "14:00", ""), ExamRules.parse("2027年1月5日 14:00-13:00"))
        assertNull(ExamRules.parse("2027-02-30 09:00"))
        assertNull(ExamRules.parse("待定"))
    }

    @Test
    fun examIdsMatchIosAndTheWeb() {
        // FNV-1a 64 over UTF-8, as iOS `NativeExamRules.hash`.
        assertEquals("cbf29ce484222325", ExamRules.fnv64(""))
        assertEquals("af63dc4c8601ec8c", ExamRules.fnv64("a"))
        // web/src/components/jwxt/examAgenda.ts examAgendaId: "ex" + two base-36 hashes padded to seven.
        val id = ExamRules.agendaId("2026-2027-1", NativeExam("药理学", courseCode = "YL101", examName = "期末"))
        assertTrue(id.matches(Regex("^ex[0-9a-z]{14}$")))
    }

    @Test
    fun examsComeOnceAndOnlyStillAhead() {
        val exams = listOf(
            NativeExam("药理学", "2026-12-10 09:00-11:00", "E306", "23", "期末考试", semester = "t"),
            NativeExam("药理学", "2026-12-10 09:00-11:00", "E306", "23", "期末考试", semester = "t"),
            NativeExam("有机化学", "2026-12-01 09:00-11:00", semester = "t"),
            NativeExam("物理化学", "", semester = "t"),
        )
        val items = ExamRules.agendaItems(exams, day)
        assertEquals(listOf("考试 · 药理学"), items.map { it.title })
        assertEquals("E306 · 座位 23", items[0].location)
        // Added on the Web's 考试 tab: that 日程 stands for it.
        val own = AgendaItem("exabc1234567", AgendaKind.Event, "考试：药理学 @E306", "2026-12-10", "09:00")
        assertTrue(ExamRules.agendaItems(exams, day, listOf(own)).isEmpty())
        val upcoming = ExamRules.upcoming(exams, day)
        assertEquals(listOf("药理学"), upcoming.map { it.courseName })
        assertEquals(2, upcoming[0].daysLeft)
        assertEquals("后天", upcoming[0].countdown)
        assertEquals("期末考试", upcoming[0].kind)
    }

    // region 上课闹钟：没课和节假日

    @Test
    fun alarmsRingOnDaysWithoutClassAndFollowTheHolidaySwitch() {
        fun meeting(date: String, start: String, end: String, name: String) =
            ScheduleMeeting("t", 1, 1, date, start, end, 1, 2, ScheduleCourse(name = name))
        val days = ScheduleCommonFree.range("2026-09-07", "2026-09-13")
        val calendar = ScheduleCalendar(
            weeks = listOf(CalendarWeek(1, days, days.first(), days.last())),
            adjustments = listOf(
                ScheduleAdjustment("2026-09-09", "off", null, "放假"),
                ScheduleAdjustment("2026-09-13", "swap", "2026-09-07", "补班"),
            ),
        )
        val meetings = listOf(
            meeting("2026-09-07", "08:00", "09:40", "高数"), meeting("2026-09-07", "13:30", "15:10", "化学"),
            meeting("2026-09-08", "10:00", "11:40", "英语"),
            // Runs over 14:00: the 「下午没课」 time would fall inside it, so it stays quiet.
            meeting("2026-09-10", "11:00", "14:30", "实验"),
            meeting("2026-09-13", "08:00", "09:40", "高数"),
        )
        val morning = RoutineAlarmRules.Rule(lead = 60, freeTime = 8 * 60 + 30)
        val nap = RoutineAlarmRules.Rule(lead = 15, freeTime = 14 * 60)
        fun plan(holidays: Boolean) = RoutineAlarmRules.plan(meetings, "2026-09-07", 0, morning, nap, calendar, holidays, days = 8)
            .map { "${it.date.takeLast(2)} ${it.kind} ${it.clock}${if (it.hasClass) "" else " 没课"}" }
        assertEquals(
            listOf(
                "07 morning 07:00", "07 nap 13:15",
                "08 morning 09:00", "08 nap 14:00 没课",
                "09 morning 08:30 没课", "09 nap 14:00 没课",
                "10 morning 10:00",
                "11 morning 08:30 没课", "11 nap 14:00 没课",
                "12 morning 08:30 没课", "12 nap 14:00 没课",
                "13 morning 07:00", "13 nap 14:00 没课",
                // 2026-09-14 is past the term's last week: nothing.
            ),
            plan(holidays = true),
        )
        // 节假日响铃 off: the day off and the weekend are quiet, the make-up Sunday still rings.
        assertEquals(
            listOf("07 morning 07:00", "07 nap 13:15", "08 morning 09:00", "08 nap 14:00 没课", "10 morning 10:00",
                "11 morning 08:30 没课", "11 nap 14:00 没课", "13 morning 07:00", "13 nap 14:00 没课"),
            plan(holidays = false),
        )
        assertFalse(RoutineAlarmRules.rings("2026-10-03", null, holidays = false))
        assertTrue(RoutineAlarmRules.rings("2026-10-03", null, holidays = true))
        // A case switched off leaves only the other.
        val classOnly = RoutineAlarmRules.plan(meetings, "2026-09-07", 0, RoutineAlarmRules.Rule(lead = 60), null, calendar, true, days = 8)
        assertTrue(classOnly.all { it.hasClass && it.kind == "morning" })
        assertEquals("没课 · 早安", RoutineAlarmRules.label(RoutineAlarmRules.Planned("morning", "2026-09-09", 510, "早安，该起床了", false)))
        assertEquals("早课 · 08:00「高数」", RoutineAlarmRules.label(RoutineAlarmRules.Planned("morning", "2026-09-07", 420, "早课：08:00「高数」")))
        assertEquals("2026–27 第一学期 ", RoutineAlarmRules.termName("2026-2027-1"))
        assertEquals("课前 1 小时", RoutineAlarmRules.valueText(RoutineAlarmRules.Case.MorningClass, 60))
        assertEquals("08:30", RoutineAlarmRules.valueText(RoutineAlarmRules.Case.MorningFree, 510))
        assertEquals("明天 07:00", RoutineAlarmRules.whenText(RoutineAlarmRules.Planned("morning", "2026-09-08", 420, ""), "2026-09-07"))
        assertEquals("周三 08:30", RoutineAlarmRules.whenText(RoutineAlarmRules.Planned("morning", "2026-09-09", 510, ""), "2026-09-07"))
    }

    // endregion

    // region 自定义主题色

    @Test
    fun aCustomThemeColourTravelsInThePaletteKey() {
        assertEquals("custom-D6409F", customPaletteKey(0xD6409F))
        assertEquals(0xD6409F, customPaletteColor("custom-d6409f"))
        assertNull(customPaletteColor("blue"))
        assertNull(customPaletteColor("custom-12345"))
        // Kept, upper-cased, by the store's normaliser; a broken one falls back.
        assertEquals("custom-D6409F", normalizedScheduleTheme("CUSTOM-d6409f"))
        assertEquals("color-glass", normalizedScheduleTheme("custom-zz"))
        val palette = schedulePalette("custom-D6409F")
        assertEquals("#d6409f", palette.courseBorder)
        assertEquals("自定义", scheduleThemeLabel("custom-D6409F"))
        assertEquals(0xD6409F, scheduleThemeBrand("custom-D6409F"))
        // Course text stays readable on the pale fill, light and dark.
        listOf(false, true).forEach { dark ->
            val tone = scheduleCardTone("药理学", "custom-F5D90A", dark)
            assertTrue(contrastRatio(tone.text, tone.fill or (0xFF shl 24)) >= 4.5)
        }
    }

    // endregion

    // region 已删除的课程

    @Test
    fun deletedCoursesListOnlyKeysNoEditedCopyStandsIn() {
        val course = DeletedCourse.parse("jwxt|2|2|3|4|药剂学|王老师|药学楼 305|1-16周")
        assertEquals("药剂学", course.name)
        assertEquals("周二 第3-4节", course.slotText)
        assertEquals("1-16周 · 王老师 · 药学楼 305", course.details)
        assertEquals("custom:abc", DeletedCourse.parse("custom:abc").name)
        val edited = "jwxt|4|4|7|8|形势与政策|李老师|B102|2周"
        val cells = listOf(ScheduleCell(day = 4, bigSlot = 4, courses = listOf(ScheduleCourse(name = "形势与政策", sourceKey = edited))))
        assertEquals(listOf("药剂学"), DeletedCourse.list(listOf(course.key, edited, course.key, ""), cells).map { it.name })
    }

    // endregion
}
