package cn.lizmt.cpuweb.schedule

import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone

/** 找共同空闲, the import page and the share picture as iOS 4.22 has them. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class Ios422ShareParityTest {
    @Test
    fun partsOfTheDayCombineAndTheLastOneStays() {
        val all = FreePeriod.entries.toSet()
        assertEquals(listOf(480..1350), FreePeriod.spans(all))
        assertEquals("每天 08:00–22:30", FreePeriod.caption(all))
        val morningAndEvening = setOf(FreePeriod.Morning, FreePeriod.Evening)
        assertEquals("每天 08:00–12:00、18:00–22:30", FreePeriod.caption(morningAndEvening))
        assertEquals(setOf(FreePeriod.Evening), FreePeriod.toggle(morningAndEvening, FreePeriod.Morning))
        assertEquals(setOf(FreePeriod.Evening), FreePeriod.toggle(setOf(FreePeriod.Evening), FreePeriod.Evening))
        assertEquals(all, FreePeriod.toggle(morningAndEvening, FreePeriod.Afternoon))
    }

    @Test
    fun theShortestWindowMovesInHalfHours() {
        assertEquals(90, FreeMinimum.step(60, 1))
        assertEquals(30, FreeMinimum.step(30, -1))
        assertEquals(480, FreeMinimum.step(480, 1))
        assertEquals("1 小时 30 分钟", ScheduleCommonFree.durationText(90))
        assertEquals("8 小时", ScheduleCommonFree.durationText(480))
    }

    @Test
    fun theCodeFieldKeepsEightLettersAndDigitsAndTakesALink() {
        assertEquals("AB12CD", ShareCodeInput.normalized("ab-12 cd"))
        assertEquals("ABCDEFGH", ShareCodeInput.normalized("abcdefghij"))
        // Typing: upper-cased, the caret stays after what was typed.
        assertEquals(TextFieldValue("ABC", TextRange(2)), ShareCodeInput.edit("AC", TextFieldValue("AbC", TextRange(2))))
        // A pasted link or a dashed code becomes the code, the caret at its end.
        assertEquals(TextFieldValue("FRKEND23", TextRange(8)),
            ShareCodeInput.edit("", TextFieldValue("https://example.cn/schedule/share/frkend23?x=1", TextRange(46))))
        assertEquals(TextFieldValue("FRKEND23", TextRange(8)), ShareCodeInput.edit("", TextFieldValue("FRKE-ND23", TextRange(9))))
        // A paste that is no code is cut down like typing.
        assertEquals("HELLOWOR", ShareCodeInput.edit("", TextFieldValue("hello world", TextRange(11))).text)
    }

    private fun share(fetchedAt: Long = 0L, weeks: List<CalendarWeek> = listOf(CalendarWeek(1, (7..13).map { "2026-09-%02d".format(it) }, "2026-09-07", "2026-09-13"))) =
        SharedSchedule(
            meta = ShareMeta("ABCD2345", owner = "阿青", courseCount = 3),
            cells = listOf(
                ScheduleCell(1, 1, listOf(ScheduleCourse(name = "高数"), ScheduleCourse(name = "英语"))),
                ScheduleCell(3, 1, listOf(ScheduleCourse(name = " 高数 "))),
            ),
            weeks = weeks,
            fetchedAt = fetchedAt,
        )

    @Test
    fun coursesAreCountedByNameAndTheTimeIsWhenThisDeviceGotIt() {
        assertEquals(2, share().courseCount)
        assertNull(share().receivedText())
        val beijing = TimeZone.getTimeZone("Asia/Shanghai")
        fun at(year: Int) = GregorianCalendar(beijing).apply { clear(); set(year, Calendar.DECEMBER, 8, 14, 30) }.timeInMillis
        assertEquals("更新于 12月8日 14:30", share(at(2026)).receivedText(now = at(2026)))
        assertEquals("更新于 2025年12月8日 14:30", share(at(2025)).receivedText(now = at(2026)))
    }

    @Test
    fun onlyAShareOfTheSameTermIsLaidOver() {
        val shared = share()
        assertEquals("2026-09-07" to "2026-09-13", SharedSchedule.termDates(shared.weeks))
        assertTrue(shared.overlaps("2026-09-01" to "2027-01-20"))
        assertTrue(shared.overlaps(null))
        assertFalse(shared.overlaps("2030-02-01" to "2030-06-30"))
        assertFalse(share(weeks = emptyList()).overlaps("2026-09-01" to "2027-01-20"))
        val library = SharedScheduleLibrary(schedules = listOf(shared))
        assertTrue(library.contains("ABCD2345"))
        assertFalse(library.remove("ABCD2345").contains("ABCD2345"))
    }

    @Test
    fun theWeekPictureIsPhoneShaped() {
        assertEquals(936f, WeekPictureLayout.HEIGHT, 0.01f)
        // 796 under the title, 40 of it the date row: twelve rows of 63.
        assertEquals(63f, WeekPictureLayout.classicStride(12), 0.01f)
        // Never shorter than 46, however many periods.
        assertEquals(46f, WeekPictureLayout.classicStride(20), 0.01f)
        assertTrue(WeekPictureLayout.styledRow(ScheduleVisualStyle.Minimal, 12) >= 46f)
        assertEquals("09.07 - 09.13", WeekPictureLayout.range("2026-09-07", "2026-09-13"))
        assertNull(WeekPictureLayout.range("", "2026-09-13"))
    }

    @Test
    fun eachPictureHasAFolderOfItsOwnAndOldOnesGo() {
        val context = RuntimeEnvironment.getApplication()
        val bitmap = android.graphics.Bitmap.createBitmap(4, 4, android.graphics.Bitmap.Config.ARGB_8888)
        val first = ShareFiles.write(context, bitmap, "课表.png")
        val second = ShareFiles.write(context, bitmap, "课表.png")
        assertTrue(first.exists() && second.exists())
        assertFalse(first.parentFile == second.parentFile)
        // A loose file of the old single folder, and an export more than an hour old, are swept.
        val loose = File(ShareFiles.root(context), "课表-2026-12-08.png").apply { writeText("old") }
        ShareFiles.sweep(context, now = System.currentTimeMillis() + 2 * 60 * 60 * 1000L)
        assertFalse(loose.exists() || first.exists() || second.exists())
        val kept = ShareFiles.write(context, bitmap, "课表.png")
        ShareFiles.remove(context, kept)
        assertFalse(kept.parentFile!!.exists())
    }
}
