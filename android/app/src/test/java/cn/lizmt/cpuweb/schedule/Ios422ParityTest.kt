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
}
