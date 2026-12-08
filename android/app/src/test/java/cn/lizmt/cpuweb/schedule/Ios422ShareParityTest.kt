package cn.lizmt.cpuweb.schedule

import org.junit.Assert.assertEquals
import org.junit.Test

/** 找共同空闲, the import page and the share picture as iOS 4.22 has them. */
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
}
