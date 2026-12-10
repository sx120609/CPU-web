package cn.lizmt.cpuweb.schedule

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], manifest = Config.NONE)
class CourseIslandTimelineTest {
    private fun at(date: String, time: String, extraSeconds: Long = 0L): Long {
        val base = CourseIslandTimeline.dateTimeMillis(date, time)
        assertNotNull("Expected valid Beijing timestamp for $date $time", base)
        return base!! + extraSeconds * 1_000L
    }

    private fun entry(
        name: String,
        room: String,
        date: String,
        start: String,
        end: String,
    ): CourseIslandEntry = CourseIslandEntry(
        id = CourseIslandTimeline.entryId(date, start, end, name),
        courseName = name,
        location = room,
        startText = start,
        endText = end,
        startMillis = at(date, start),
        endMillis = at(date, end),
    )

    @Test
    fun beforeLeadWindowReturnsNoActiveAndSchedulesWindowStart() {
        val math = entry("高等数学", "A101", "2026-10-12", "08:00", "09:40")
        val now = at("2026-10-12", "07:30")

        val decision = CourseIslandTimeline.resolve(listOf(math), now, leadMinutes = 15)

        assertNull(decision.active)
        assertEquals(at("2026-10-12", "07:45"), decision.nextWakeMillis)
        assertNull(CourseIslandTimeline.phaseOf(math, now, leadMinutes = 15))
    }

    @Test
    fun insideLeadWindowReturnsUpcomingAndFormatsCountdown() {
        val math = entry("高等数学", "A101", "2026-10-12", "08:00", "09:40")
        val noRoom = entry("大学英语", "", "2026-10-12", "08:00", "09:40")

        val at15Min = CourseIslandTimeline.resolve(listOf(math), at("2026-10-12", "07:45"), leadMinutes = 15)
        assertNotNull(at15Min.active)
        assertEquals(CourseIslandPhase.UPCOMING, at15Min.active!!.phase)
        assertEquals(15 * 60_000L, at15Min.active!!.remainingToStartMillis)
        assertEquals(0L, at15Min.active!!.elapsedMillis)
        assertEquals("15分后", CourseIslandTimeline.shortChipText(at15Min.active!!))
        assertEquals("15分", CourseIslandTimeline.formatHeroTimer(at15Min.active!!))
        assertEquals("A101 · 08:00 上课", CourseIslandTimeline.formatArtist(at15Min.active!!))
        assertEquals("还有 15 分钟上课 · A101", CourseIslandTimeline.formatLegacyArtist(at15Min.active!!))

        val at30Sec = CourseIslandTimeline.resolve(listOf(math), at("2026-10-12", "07:59", 30), leadMinutes = 15)
        assertEquals(CourseIslandPhase.UPCOMING, at30Sec.active!!.phase)
        assertEquals("00:30", CourseIslandTimeline.shortChipText(at30Sec.active!!))
        assertEquals("00:30", CourseIslandTimeline.formatHeroTimer(at30Sec.active!!))
        assertEquals("A101 · 08:00 上课", CourseIslandTimeline.formatArtist(at30Sec.active!!))
        assertEquals("即将上课 · A101", CourseIslandTimeline.formatLegacyArtist(at30Sec.active!!))

        val noRoomActive = CourseIslandTimeline.resolve(listOf(noRoom), at("2026-10-12", "07:45"), leadMinutes = 15).active!!
        assertEquals("08:00–09:40 上课", CourseIslandTimeline.formatArtist(noRoomActive))
        assertEquals("15分", CourseIslandTimeline.formatHeroTimer(noRoomActive))
        assertEquals("还有 15 分钟上课 · 08:00", CourseIslandTimeline.formatLegacyArtist(noRoomActive))
    }

    @Test
    fun duringClassReturnsInClassProgressAndRemainingTime() {
        val pharma = entry("药理学", "B203", "2026-10-12", "08:00", "09:40")
        val now = at("2026-10-12", "08:25")

        val decision = CourseIslandTimeline.resolve(listOf(pharma), now, leadMinutes = 15)
        val active = decision.active
        assertNotNull(active)
        assertEquals(CourseIslandPhase.IN_CLASS, active!!.phase)
        assertEquals(25 * 60_000L, active.elapsedMillis)
        assertEquals(100 * 60_000L, active.entry.durationMillis)
        assertEquals(at("2026-10-12", "09:40"), active.nextTransitionMillis)
        // 75 minutes remaining (>= 60m) uses compact h/m format and stays <= 7 chars.
        assertEquals("1h15m", CourseIslandTimeline.shortChipText(active))
        assertEquals("1h15", CourseIslandTimeline.formatHeroTimer(active))
        assertEquals("B203 · 08:00–09:40", CourseIslandTimeline.formatArtist(active))
        assertEquals("上课中 · B203 · 08:00–09:40", CourseIslandTimeline.formatLegacyArtist(active))
        assertNull(decision.nextWakeMillis)

        // Long 100-minute class at start never overflows into 6-char "100:00".
        val atStart = CourseIslandTimeline.resolve(listOf(pharma), at("2026-10-12", "08:00"), leadMinutes = 15).active!!
        assertEquals("1h40m", CourseIslandTimeline.shortChipText(atStart))
        assertEquals("1h40", CourseIslandTimeline.formatHeroTimer(atStart))
        assertEquals(60_050L, CourseIslandTimeline.liveUpdateRefreshDelayMillis(atStart, at("2026-10-12", "08:00")))

        // Final 60 seconds switches cleanly to 1s MM:SS cadence.
        val final45Sec = CourseIslandTimeline.resolve(listOf(pharma), at("2026-10-12", "09:39", 15), leadMinutes = 15).active!!
        assertEquals("00:45", CourseIslandTimeline.shortChipText(final45Sec))
        assertEquals("00:45", CourseIslandTimeline.formatHeroTimer(final45Sec))
        assertEquals("B203 · 08:00–09:40", CourseIslandTimeline.formatArtist(final45Sec))
        assertEquals(1_050L, CourseIslandTimeline.liveUpdateRefreshDelayMillis(final45Sec, at("2026-10-12", "09:39", 15)))
    }

    @Test
    fun afterClassEndedReturnsNoActiveAndSchedulesNextCourseWake() {
        val morning = entry("药理学", "A101", "2026-10-12", "08:00", "09:40")
        val afternoon = entry("药物化学", "C305", "2026-10-12", "14:00", "15:40")
        val endTime = at("2026-10-12", "09:40")

        assertEquals(CourseIslandPhase.ENDED, CourseIslandTimeline.phaseOf(morning, endTime, leadMinutes = 30))

        val decision = CourseIslandTimeline.resolve(listOf(morning, afternoon), endTime, leadMinutes = 30)
        assertNull(decision.active)
        assertEquals(at("2026-10-12", "13:30"), decision.nextWakeMillis)
    }

    @Test
    fun backToBackClassesStayOnCurrentThenHandOffAtEnd() {
        val first = entry("药理学", "A101", "2026-10-12", "08:00", "09:40")
        val second = entry("有机化学", "A202", "2026-10-12", "10:00", "11:40")

        val duringFirst = CourseIslandTimeline.resolve(listOf(first, second), at("2026-10-12", "09:35"), leadMinutes = 30)
        assertEquals(first.id, duringFirst.active!!.entry.id)
        assertEquals(CourseIslandPhase.IN_CLASS, duringFirst.active!!.phase)
        assertEquals(at("2026-10-12", "09:40"), duringFirst.nextWakeMillis)

        val atHandOff = CourseIslandTimeline.resolve(listOf(first, second), at("2026-10-12", "09:40"), leadMinutes = 30)
        assertEquals(second.id, atHandOff.active!!.entry.id)
        assertEquals(CourseIslandPhase.UPCOMING, atHandOff.active!!.phase)
        assertEquals("20分后", CourseIslandTimeline.shortChipText(atHandOff.active!!))
        assertEquals("还有 20 分钟上课 · A202", CourseIslandTimeline.formatArtist(atHandOff.active!!))
    }

    @Test
    fun manualDismissSuppressesCurrentCourseWithoutBlockingNextCourse() {
        val first = entry("药理学", "A101", "2026-10-12", "08:00", "09:40")
        val second = entry("有机化学", "A202", "2026-10-12", "10:00", "11:40")
        val dismissed = setOf(first.id)

        val afterDismiss = CourseIslandTimeline.resolve(listOf(first, second), at("2026-10-12", "08:30"), leadMinutes = 30, dismissedIds = dismissed)
        assertNull(afterDismiss.active)
        assertEquals(at("2026-10-12", "09:30"), afterDismiss.nextWakeMillis)

        val nextWindow = CourseIslandTimeline.resolve(listOf(first, second), at("2026-10-12", "09:30"), leadMinutes = 30, dismissedIds = dismissed)
        assertNotNull(nextWindow.active)
        assertEquals(second.id, nextWindow.active!!.entry.id)
        assertEquals(CourseIslandPhase.UPCOMING, nextWindow.active!!.phase)
    }

    @Test
    fun titleTruncationPreviewEntryAndRefreshDelay() {
        assertEquals("药理学", CourseIslandTimeline.truncateTitle("  药理学  "))
        assertEquals("临床药物代谢动力学与合理用…", CourseIslandTimeline.truncateTitle("临床药物代谢动力学与合理用药实践", maxChars = 14))

        val now = at("2026-10-12", "10:15")
        val preview = CourseIslandTimeline.previewEntry(now)
        assertTrue(preview.isPreview)
        assertEquals(CourseIslandTimeline.PREVIEW_DURATION_MS, preview.durationMillis)
        val previewDecision = CourseIslandTimeline.resolve(listOf(preview), now + 5_000L, leadMinutes = 15)
        assertEquals(CourseIslandPhase.IN_CLASS, previewDecision.active!!.phase)
        assertEquals("00:25", CourseIslandTimeline.shortChipText(previewDecision.active!!))
        assertEquals("00:25", CourseIslandTimeline.formatHeroTimer(previewDecision.active!!))
        assertEquals("A101 · 30秒预览", CourseIslandTimeline.formatArtist(previewDecision.active!!))
        assertEquals("上课中 · A101 · 30秒预览", CourseIslandTimeline.formatLegacyArtist(previewDecision.active!!))
        assertEquals(1_050L, CourseIslandTimeline.liveUpdateRefreshDelayMillis(previewDecision.active!!, now + 5_000L))
        assertEquals(25_050L, CourseIslandTimeline.nextRefreshDelayMillis(previewDecision.active!!, now + 5_000L))

        val math = entry("高等数学", "A101", "2026-10-12", "08:00", "09:40")
        val upcomingAt14m35s = CourseIslandTimeline.resolve(listOf(math), at("2026-10-12", "07:45", 25), leadMinutes = 15).active!!
        assertEquals(35_050L, CourseIslandTimeline.nextRefreshDelayMillis(upcomingAt14m35s, at("2026-10-12", "07:45", 25)))
    }

    @Test
    fun leadOptionsNormalizeAndMeetingStripsBuildingPrefix() {
        assertEquals(15, CourseIslandTimeline.normalizeLeadMinutes(15))
        assertEquals(30, CourseIslandTimeline.normalizeLeadMinutes(30))
        assertEquals(45, CourseIslandTimeline.normalizeLeadMinutes(45))
        assertEquals(60, CourseIslandTimeline.normalizeLeadMinutes(60))
        assertEquals(15, CourseIslandTimeline.normalizeLeadMinutes(99))

        val meeting = ScheduleMeeting(
            semester = "2026-2027-1",
            week = 6,
            day = 1,
            date = "2026-10-12",
            start = "08:00",
            end = "09:40",
            startSlot = 1,
            endSlot = 2,
            course = ScheduleCourse(name = "生物化学", location = "教学楼A101"),
        )
        val converted = CourseIslandTimeline.entryFromMeeting(meeting)
        assertNotNull(converted)
        assertEquals("A101", converted!!.location)
        assertEquals("生物化学", converted.courseName)
    }

    @Test
    fun parsesLocalRecordJsonIncludingNullLocation() {
        val record = JSONObject()
            .put("semester", "2026-2027-1")
            .put(
                "days",
                JSONArray().put(
                    JSONObject()
                        .put("date", "2026-10-12")
                        .put(
                            "courses",
                            JSONArray()
                                .put(
                                    JSONObject()
                                        .put("name", "药理学")
                                        .put("location", "教学楼A101")
                                        .put("startTime", "08:00")
                                        .put("endTime", "09:40"),
                                )
                                .put(
                                    JSONObject()
                                        .put("name", "大学体育")
                                        .put("location", JSONObject.NULL)
                                        .put("startTime", "14:00")
                                        .put("endTime", "15:40"),
                                ),
                        ),
                ),
            )

        val entries = CourseIslandTimeline.entriesFromLocalRecord(record)
        assertEquals(2, entries.size)
        assertEquals("A101", entries[0].location)
        assertEquals("", entries[1].location)
        assertEquals(at("2026-10-12", "14:00"), entries[1].startMillis)
    }

    @Test
    fun entriesFromStoreIgnoresPastSemesterSoRunningTermIsNotClobbered() = runTest {
        val now = at("2026-10-12", "08:30")
        val pastSnapshot = JSONObject()
            .put("version", 1)
            .put("completeSemester", true)
            .put("fetchedAt", now)
            .put(
                "data",
                JSONObject()
                    .put("currentSemester", "2025-2026-2")
                    .put("currentWeek", "1")
                    .put(
                        "semesters",
                        JSONArray()
                            .put(JSONObject().put("value", "2026-2027-1").put("label", "2026-2027-1").put("current", true))
                            .put(JSONObject().put("value", "2025-2026-2").put("label", "2025-2026-2").put("current", false)),
                    )
                    .put("weeks", JSONArray().put(JSONObject().put("value", "1").put("label", "第1周").put("current", true)))
                    .put(
                        "cells",
                        JSONArray().put(
                            JSONObject()
                                .put("day", 1)
                                .put("bigSlot", 1)
                                .put(
                                    "courses",
                                    JSONArray().put(
                                        JSONObject()
                                            .put("name", "上学期课程")
                                            .put("startSlot", 1)
                                            .put("endSlot", 2)
                                            .put("weeks", "1周")
                                            .put("weekList", JSONArray().put(1)),
                                    ),
                                ),
                        ),
                    ),
            )
            .put(
                "calendar",
                JSONObject()
                    .put("currentSemester", "2025-2026-2")
                    .put("currentWeek", 1)
                    .put(
                        "weeks",
                        JSONArray().put(
                            JSONObject()
                                .put("week", 1)
                                .put("monday", "2026-03-02")
                                .put("sunday", "2026-03-08")
                                .put(
                                    "days",
                                    JSONArray(listOf("2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08")),
                                ),
                        ),
                    ),
            )
            .put("auth", JSONObject().put("authenticated", true).put("account", "acct-a"))
            .toString()

        val store = ScheduleStore(this, clock = { now }).apply {
            loader = { pastSnapshot }
            markBridgeReady()
        }
        advanceUntilIdle()

        assertEquals("2025-2026-2", store.selectedSemester)
        assertEquals("2026-2027-1", store.currentSemesterValue())
        assertTrue(CourseIslandTimeline.entriesFromStore(store).isEmpty())
    }
}
