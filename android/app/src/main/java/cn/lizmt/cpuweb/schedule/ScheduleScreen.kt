package cn.lizmt.cpuweb.schedule

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.CompositionLocalProvider
import android.os.Build
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.NearMe
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.lifecycleScope
import kotlin.math.max
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

/** Sheets presented over the timetable. */
sealed interface ScheduleSheet {
    data class QuickLook(val block: CourseBlock, val offWeek: Boolean = false, val partner: Boolean = false) : ScheduleSheet
    data class Overlap(val blocks: List<CourseBlock>) : ScheduleSheet
    data object WeekPicker : ScheduleSheet
    data object Settings : ScheduleSheet
    data object Widgets : ScheduleSheet
    data object Editor : ScheduleSheet
    data object Sharing : ScheduleSheet
    data object Couple : ScheduleSheet
    data class Dorm(val code: String = "") : ScheduleSheet
    /** One 日程 in the editor; an empty id is a new one. */
    data class AgendaEdit(val draft: cn.lizmt.cpuweb.schedule.agenda.AgendaItem, val source: AgendaSource? = null) : ScheduleSheet
    /** 日程与待办. */
    data object AgendaList : ScheduleSheet
    /** An empty period tapped: add a 日程 at its start (on [date]) or a course in it. */
    data class AddChoice(val day: Int, val slot: Int, val date: String) : ScheduleSheet
    /** 调整这一次 for one meeting. */
    data class Occurrence(val context: OccurrenceEditorContext) : ScheduleSheet
    /** 叠加到我的课表. */
    data object Overlay : ScheduleSheet
    /** 找共同空闲. */
    data object CommonFree : ScheduleSheet
    /** 更多. */
    data object Tools : ScheduleSheet
    /** 分享: this day as a card or the week as text. */
    data object Share : ScheduleSheet
    /** 上课闹钟. */
    data object Alarms : ScheduleSheet
    data object Deleted : ScheduleSheet
    /** 考试安排, with one exam (its `exam:` id) picked out. */
    data class Exams(val focus: String? = null) : ScheduleSheet
    /** The whole of one day, from 「共 N 项」 under the month. */
    data class MonthDay(val date: String) : ScheduleSheet
    /** 课表怎么用. */
    data object Guide : ScheduleSheet
}

/** What the timetable bodies need besides the store: how to draw and where taps go. */
private class ScheduleBodyContext(
    val palette: String,
    val translucent: Boolean,
    /** Minutes since midnight while "now" is marked, else null. */
    val now: Int?,
    val showSaturday: Boolean,
    val showSunday: Boolean,
    val sundayFirst: Boolean,
    val showOffWeek: Boolean,
    /** Week-view row height relative to "twelve periods fit the screen". */
    val rowScale: Float,
    val display: ScheduleDisplayOptions,
    /** The partner's timetable while the couple timetable is drawn. */
    val couple: CoupleLayer?,
    /** How the week view draws [couple]: the two-column day strip or the one week grid. */
    val coupleLayout: CoupleWeekLayout,
    /** The day strip still owes its one-time hint. */
    val stripHint: Boolean,
    val onMergeLayout: () -> Unit,
    val onCloseStripHint: () -> Unit,
    val onLogin: () -> Unit,
    val onCourse: (PlacedBlock, String) -> Unit,
    val onOffWeek: (PlacedBlock) -> Unit,
    val onAddSlot: (Int, Int) -> Unit,
)

/** The user's own timetable, with a shared one opened over it when asked. */
@Composable
fun NativeScheduleScreen(activity: MainActivity) {
    val store = activity.schedule
    // The background follows the appearance: the dark photo in dark mode when there is one.
    val dark = LocalScheduleColors.current.dark
    androidx.compose.runtime.SideEffect { activity.style.appearanceDark = dark }
    // The user's own 日程 show in their own timetable, not in a shared one, and are edited right there.
    val agendaLayer = remember(activity) {
        ScheduleAgendaLayer(
            { day -> agendaWithExams(activity, day) }, onOpen = { activity.openAgenda(it.id, null) },
            // An exam is 教务's, not something to tick off.
            onToggle = { if (!ExamRules.isExam(it.item.id)) activity.agenda.toggle(it) },
        )
    }
    LaunchedEffect(Unit) {
        activity.agenda.refresh()
        activity.exams.refresh()
    }
    var shared by rememberSaveable { mutableStateOf(DebugScheduleFixture.openSharedCode) }
    // A widget or link opening the timetable lands on the user's own grid.
    val openRequests = store.openRequests
    val handledOpen = remember { intArrayOf(openRequests) }
    LaunchedEffect(openRequests) {
        if (openRequests != handledOpen[0]) {
            handledOpen[0] = openRequests
            shared = null
        }
    }
    Box(Modifier.fillMaxSize()) {
        CompositionLocalProvider(LocalScheduleAgenda provides agendaLayer) {
            ScheduleSurface(activity, store, onOpenShared = { shared = it })
        }
        shared?.let { code -> SharedScheduleScreen(activity, code) { shared = null } }
    }
}

/**
 * One timetable: toolbar, week or month navigation and the pages. A read-only
 * store (a shared timetable) gets the same views without editing, widgets or
 * sharing of its own.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScheduleSurface(activity: MainActivity, store: ScheduleStore, onOpenShared: ((String) -> Unit)?) {
    val style = activity.style
    val colors = LocalScheduleColors.current
    var sheet by remember { mutableStateOf<ScheduleSheet?>(if (store.readOnly) null else DebugScheduleFixture.initialSheet()) }
    // A launcher shortcut asks for a sheet.
    LaunchedEffect(activity.shortcutSheet, store.readOnly) {
        if (store.readOnly || activity.shortcutSheet == null) return@LaunchedEffect
        if (activity.shortcutSheet == ScheduleShortcuts.FREE) sheet = ScheduleSheet.CommonFree
        activity.shortcutSheet = null
    }
    // A dorm link or the shell asks for 宿舍课表 over the timetable.
    LaunchedEffect(activity.dormRequest, store.readOnly) {
        val code = activity.dormRequest ?: return@LaunchedEffect
        if (store.readOnly) return@LaunchedEffect
        activity.dormRequest = null
        sheet = ScheduleSheet.Dorm(code)
    }
    val editor = remember(store) {
        CourseEditorModel({ activity.web.editCourse(it) }, activity.lifecycleScope) { semester, priorities ->
            priorities?.let { store.setPriorities(semester, it) }
            store.load(true)
        }
    }
    // 已删除的课程 keeps an edit session of its own, apart from the course editor's.
    val deletedEditor = remember(store) {
        CourseEditorModel({ if (activity.debugFixture) DebugScheduleFixture.editCourse(it) else activity.web.editCourse(it) },
            activity.lifecycleScope) { semester, priorities ->
            priorities?.let { store.setPriorities(semester, it) }
            store.load(true)
        }
    }
    // A widget or link opening the timetable lands on the grid, not on a sheet left open.
    val openRequests = store.openRequests
    val handledOpen = remember { intArrayOf(openRequests) }
    LaunchedEffect(openRequests) {
        if (openRequests != handledOpen[0]) {
            handledOpen[0] = openRequests
            if (sheet != ScheduleSheet.Editor || !editor.busy) sheet = null
        }
    }

    // The month on screen and the day picked in it; empty until the month view is first shown.
    var monthAnchor by rememberSaveable { mutableStateOf("") }
    var monthSelected by rememberSaveable { mutableStateOf("") }
    val today = ScheduleStore.todayKey()
    val browsingDate = store.calendarWeek()?.days?.getOrNull(store.selectedDay - 1)?.takeIf { it.length == 10 } ?: today
    LaunchedEffect(store.viewMode, store.selectedSemester) {
        if (store.viewMode == "month") {
            monthSelected = browsingDate
            monthAnchor = browsingDate
        }
    }
    val selectedDate = monthSelected.ifEmpty { browsingDate }
    val anchor = monthAnchor.ifEmpty { selectedDate }

    val minute by produceState(ScheduleStyleTime.minutesNow()) {
        while (true) {
            delay(60_000 - System.currentTimeMillis() % 60_000 + 50)
            value = ScheduleStyleTime.minutesNow()
        }
    }
    val now = if (style.showNowIndicator) DebugScheduleFixture.pinnedNow ?: minute else null

    // Two of the user's own courses in the same periods: say so once, see [OverlapNotice].
    var overlap by remember { mutableStateOf<OverlapNotice?>(null) }
    if (!store.readOnly) {
        val found = remember(store.selectedSemester, store.selectedWeek, store.dataRevision, store.result, store.displayPriorities) {
            if (store.result == null) null else OverlapNotice.find((1..7).flatMap { store.noticeBlocksForDay(it) })
        }
        LaunchedEffect(found) {
            val notice = found ?: return@LaunchedEffect
            if (DebugScheduleFixture.suppressesOverlapNotice || sheet != null) return@LaunchedEffect
            val seen = activity.getSharedPreferences("native_schedule_notices", android.content.Context.MODE_PRIVATE)
            val key = notice.key(store.selectedSemester)
            val known = seen.getStringSet("overlap", emptySet()).orEmpty()
            if (key in known) return@LaunchedEffect
            seen.edit().putStringSet("overlap", (known + key).toList().takeLast(40).toSet()).apply()
            overlap = notice
        }
    }
    overlap?.let { notice ->
        CpuAlertDialog(
            onDismissRequest = { overlap = null },
            title = { Text("同一时间排了两门课") },
            text = { Text(notice.text) },
            confirmButton = { TextButton(onClick = { overlap = null }) { Text("知道了") } },
        )
    }
    // 桌面小组件到点没被重画（系统拦了后台）：已经重画好，提醒去开自启动和后台运行。
    val widgetMiss = activity.widgetMissNotice
    if (!store.readOnly && widgetMiss != null && overlap == null) {
        fun close(openSettings: Boolean) {
            WidgetRefreshWatch.snooze(activity)
            activity.widgetMissNotice = null
            if (openSettings) sheet = ScheduleSheet.Widgets
        }
        CpuAlertDialog(
            onDismissRequest = { close(false) },
            title = { Text("桌面小组件没能按时刷新") },
            text = {
                Text("${WidgetRefreshWatch.describe(widgetMiss)}，倒计时因此数成了负数，现在已重新画好。" +
                    "这是系统停掉了后台的${VendorSettings.appLabel(activity)}：在“保持小组件准时”里打开自启动和后台运行即可。")
            },
            confirmButton = { TextButton(onClick = { close(true) }) { Text("去设置") } },
            dismissButton = { TextButton(onClick = { close(false) }) { Text("知道了") } },
        )
    }

    // The couple timetable belongs to the user's own grid; a shared timetable shows one person only.
    // 日程 asked for elsewhere (a Web link, the list) open over the user's own grid.
    if (!store.readOnly) {
        val request = activity.agendaRequest
        LaunchedEffect(request) {
            val asked = request ?: return@LaunchedEffect
            activity.agendaRequest = null
            sheet = when {
                asked.exam != null -> ScheduleSheet.Exams(asked.exam)
                asked.list -> ScheduleSheet.AgendaList
                asked.id.isNotEmpty() -> activity.agenda.items.firstOrNull { it.id == asked.id }?.let { ScheduleSheet.AgendaEdit(it) }
                    ?: ScheduleSheet.AgendaList
                else -> ScheduleSheet.AgendaEdit(newAgendaDraft(asked.date, asked.start), asked.source)
            }
        }
    }

    val couple = activity.couple.takeIf { !store.readOnly }
    val partnerStore = couple?.partnerStore
    // A saved shared timetable laid on top takes the place of the partner's while it is on.
    // A share whose term has no date in common with the user's draws nothing, as on iOS.
    val ownTerm = SharedSchedule.termDates(store.calendar?.weeks.orEmpty())
    val overlayShared = if (store.readOnly) null else activity.sharing.library.schedules
        .firstOrNull { it.meta.code == activity.overlay.code }?.takeIf { it.overlaps(ownTerm) }
    val composeScope = androidx.compose.runtime.rememberCoroutineScope()
    val overlayStore = remember(overlayShared?.meta?.code, overlayShared?.meta?.updatedAt) {
        overlayShared?.let { shared ->
            ScheduleStore(composeScope, readOnly = true).apply {
                loader = { shared.snapshot() }
                markBridgeReady()
            }
        }
    }
    val mySchool = store.calendar?.school.orEmpty()
    val layer = remember(couple?.status, couple?.visible, partnerStore, partnerStore?.result, overlayStore, overlayStore?.result, store.periods, mySchool) {
        val shared = overlayShared
        val sharedData = overlayStore?.result
        if (shared != null && overlayStore != null && sharedData != null) {
            val mine = couple?.active?.me?.color ?: "blue"
            CoupleLayer(overlayStore, sharedData, mine, if (mine == "teal") "amber" else "teal", shared.name, store.periods,
                CoupleLayer.Kind.Shared, OverlayTiming.otherSchool(shared.school, mySchool))
        } else couple?.layer(store.periods, mySchool)
    }
    if (couple != null) {
        // The partner's timetable changes while this one is open.
        LaunchedEffect(couple) {
            while (true) {
                delay(5 * 60_000L)
                couple.refresh()
            }
        }
    }

    fun openEditor(block: CourseBlock?, day: Int? = null, slot: Int? = null) {
        if (store.result == null || !store.canEdit) {
            activity.toast(if (store.readOnly) "共享课表只能查看" else "请先加载本科课表，研究生课表暂不支持个人修改")
            return
        }
        editor.open(store, block)
        if (day != null && slot != null) editor.prefill(day, slot)
        sheet = ScheduleSheet.Editor
    }

    fun openCourse(placed: PlacedBlock, week: String) {
        // A cancelled meeting opens its quick look too: it says so and offers 恢复这节课.
        if (placed.block.cancelled != null) {
            sheet = ScheduleSheet.QuickLook(placed.block)
            return
        }
        if (placed.owner == CoupleOwner.Partner) {
            sheet = ScheduleSheet.QuickLook(placed.block, partner = true)
            return
        }
        // Side-by-side courses are narrow in the week grid, so they are listed first.
        val matches = if (store.viewMode == "week" && placed.lanes > 1) store.overlapping(placed.block, week) else emptyList()
        sheet = if (matches.size > 1) ScheduleSheet.Overlap(matches) else ScheduleSheet.QuickLook(placed.block)
    }

    /** Saves the changes of one meeting and reloads; null on success, else why not. */
    suspend fun saveOccurrence(keys: List<String>, date: String, change: ((String) -> OccurrenceChange)?): String? {
        val semester = store.selectedSemester.ifEmpty { store.result?.currentSemester.orEmpty() }
        val error = activity.saveOccurrence(semester, keys, date, change?.let { keys.distinct().sorted().map(it) }.orEmpty())
        if (error == null) store.load(true)
        return error
    }

    fun changeOccurrence(keys: List<String>, date: String, change: ((String) -> OccurrenceChange)?) {
        activity.lifecycleScope.launch { saveOccurrence(keys, date, change)?.let { activity.toast(it) } }
    }

    fun weekOf(date: String): String =
        store.calendar?.weeks?.firstOrNull { date in it.days }?.week?.toString() ?: store.selectedWeek

    /**
     * What can be done with one of the user's own courses, at the foot of its quick look (there is
     * no long press). The first is the main action. Somebody else's course, or one not on this week,
     * has none; 日程 for the meeting are added in the quick look's own 日程 section.
     */
    fun courseActions(block: CourseBlock, partner: Boolean, offWeek: Boolean): List<CourseMenuAction> {
        if (partner || offWeek || store.readOnly || !store.canEdit) return emptyList()
        block.cancelled?.let { change ->
            return listOf(CourseMenuAction("恢复这节课", CourseMenuIcons.restore) {
                changeOccurrence(OccurrenceRules.cancelledKeys(block), change.date, null)
            })
        }
        val course = block.course
        val date = block.date
        val actions = mutableListOf<CourseMenuAction>()
        if (!course.isMovedOccurrence) actions += CourseMenuAction("编辑整门课", CourseMenuIcons.edit) { openEditor(block) }
        // 记作业 (iOS 4.22): a to-do titled 「课程名：」, due when the course next meets.
        if (activity.agenda.available) actions += CourseMenuAction("记作业", CourseMenuIcons.homework) {
            sheet = ScheduleSheet.AgendaEdit(homeworkDraft(store, course.name, date.ifEmpty { today }))
        }
        val changes = store.occurrenceChanges
        if (changes != null && OccurrenceRules.canChange(changes, store.calendar, date)) {
            val from = course.occurrenceFrom
            val key = course.occurrenceKey
            if (from != null && key != null) {
                val keys = OccurrenceRules.movedKeys(changes, key, from)
                actions += CourseMenuAction("再调整这一次", CourseMenuIcons.once) {
                    sheet = ScheduleSheet.Occurrence(OccurrenceEditorContext(
                        course, keys, from, block.startSlot, block.endSlot, OccurrenceRules.existing(changes, course),
                        OccurrenceRules.originalSlots(store.result?.cells.orEmpty(), keys),
                    ))
                }
                actions += CourseMenuAction("恢复原安排", CourseMenuIcons.restore) { changeOccurrence(keys, from, null) }
            } else {
                val keys = OccurrenceRules.keys(block)
                actions += CourseMenuAction("调整这一次", CourseMenuIcons.once) {
                    sheet = ScheduleSheet.Occurrence(OccurrenceEditorContext(
                        course, keys, date, block.startSlot, block.endSlot, null, block.startSlot to block.endSlot,
                    ))
                }
                actions += CourseMenuAction(
                    "这次停课", CourseMenuIcons.cancel, destructive = true,
                    confirm = "这次停课？" to "${OccurrenceRules.dateText(date)}的「${course.name}」只停这一节，其余周次照常上课；之后点这节课可以恢复。",
                ) { changeOccurrence(keys, date) { OccurrenceChange(it, date, cancelled = true) } }
            }
        }
        return actions
    }

    // 课表怎么用 opens by itself once, over the user's own timetable with nothing else in the way.
    // The sample timetable of a debug launch keeps quiet unless it asks for the first run.
    val guided = !activity.debugFixture || DebugScheduleFixture.firstRun
    val together = ScheduleGuideRules.showsTogether(couple?.active != null, overlayShared != null)
    if (!store.readOnly && guided) {
        val hasData = store.result != null
        val busy = sheet != null || overlap != null || activity.updateSheetOpen || activity.updates.justUpdated != null ||
            activity.shell.requiresLogin || !activity.welcomeSeen
        LaunchedEffect(hasData, busy, style.guideSeen) {
            if (!ScheduleGuideRules.opensGuide(style.guideSeen, store.readOnly, hasData, busy)) return@LaunchedEffect
            style.markGuideSeen()
            sheet = ScheduleSheet.Guide
        }
    }

    val context = ScheduleBodyContext(
        palette = style.palette,
        translucent = style.background != null,
        now = now,
        showSaturday = style.showSaturday,
        showSunday = style.showSunday,
        sundayFirst = style.sundayFirst,
        showOffWeek = style.showOffWeek,
        rowScale = style.rowHeight / 100f,
        display = style.displayOptions,
        couple = layer,
        coupleLayout = style.coupleWeekLayout,
        stripHint = (!activity.debugFixture || DebugScheduleFixture.stripHint) && !style.stripHintSeen,
        onMergeLayout = {
            style.selectCoupleWeekLayout(CoupleWeekLayout.Merged)
            style.markStripHintSeen()
        },
        onCloseStripHint = { style.markStripHintSeen() },
        onLogin = { activity.openAcademicAuthorization() },
        onCourse = ::openCourse,
        onOffWeek = { sheet = ScheduleSheet.QuickLook(it.block, offWeek = true) },
        onAddSlot = { day, slot ->
            // A 日程 can go into any day with a date; a course only into the user's own undergraduate timetable.
            val date = store.calendarWeek(store.selectedWeek)?.days?.getOrNull(day - 1)?.takeIf { it.length == 10 }
            if (!store.readOnly && activity.agenda.available && date != null) sheet = ScheduleSheet.AddChoice(day, slot, date)
            else if (store.canEdit) openEditor(null, day, slot)
        },
    )
    val styleScope = ScheduleStyleScope(
        style = style.visualStyle, dark = colors.dark, palette = style.palette, primary = colors.text, secondary = colors.secondary,
        hasBackground = style.background != null, backgroundVisibility = style.visibility,
    )

    // Over a background photo, header text sits on frosted plates like the iOS glass.
    val glass = if (style.background != null) colors.surface.copy(alpha = if (colors.dark) 0.7f else 0.78f) else null
    // 分享图片: the week being drawn for its picture, and the export being written; a newer one or
    // leaving the timetable cancels it.
    var weekPicture by remember { mutableStateOf<String?>(null) }
    val shareExport = remember { arrayOfNulls<kotlinx.coroutines.Job>(1) }
    androidx.compose.runtime.DisposableEffect(Unit) { onDispose { shareExport[0]?.cancel() } }
    fun exportPicture(work: suspend () -> Unit) {
        shareExport[0]?.cancel()
        shareExport[0] = activity.lifecycleScope.launch { work() }
    }
    if (!store.readOnly && DebugScheduleFixture.sharePicture != null) {
        LaunchedEffect(store.result != null) {
            if (store.result == null) return@LaunchedEffect
            delay(800)
            val target = shareDayTarget(store)
            if (DebugScheduleFixture.sharePicture == "day" && target != null) exportPicture { shareDayCard(activity, store, target.first, target.second) }
            else weekPicture = store.selectedWeek
        }
    }
    Box(Modifier.fillMaxSize().consumesTouches().background(colors.page)) {
        weekPicture?.let { week ->
            OffscreenPicture(WeekPictureLayout.WIDTH.dp, onReady = { image ->
                weekPicture = null
                val name = activity.getString(R.string.app_name)
                exportPicture {
                    if (!ShareFiles.share(activity, image.toShareBitmap(), "$name-第${week}周-周课表.png", "分享这一周")) {
                        activity.toast("分享面板暂时不可用")
                    }
                }
            }) {
                WeekSharePicture(store, week, context, style.visualStyle, style.palette, activity.getString(R.string.app_name))
            }
        }
        ScheduleBackground(style)
        CompositionLocalProvider(
            LocalScheduleGlass provides glass, LocalScheduleStyle provides styleScope, LocalScheduleCouple provides layer,
        ) {
        // The user's own timetable is drawn under the status bar, its controls below it;
        // a shared one sits under its own header.
        Column(Modifier.fillMaxSize().then(if (onOpenShared != null) Modifier.statusBarsPadding() else Modifier)
            .padding(start = 10.dp, end = 10.dp, top = 4.dp)) {
            // A term that failed to load has no weeks, but its picker must stay
            // reachable so another term can be chosen.
            if (store.weekOptions().isNotEmpty() || store.semesterOptions().isNotEmpty()) {
                ScheduleToolbar(
                    store = store,
                    onToday = if (style.showBackToWeek) ({
                        monthSelected = today
                        monthAnchor = today
                        store.returnToCurrentWeek()
                    }) else null,
                    onMore = { sheet = ScheduleSheet.Tools },
                )
                if (store.viewMode == "month") {
                    MonthSwitcher(anchor) { monthAnchor = ScheduleMonth.shift(anchor, it) }
                } else if (store.weekOptions().isNotEmpty()) {
                    WeekSwitcher(
                        store, couple, DebugScheduleFixture.pinnedNow ?: minute, onCouple = { sheet = ScheduleSheet.Couple },
                        overlay = overlayShared?.takeIf { layer?.kind == CoupleLayer.Kind.Shared }, overlaySchool = layer?.otherSchool,
                        onOverlay = { sheet = ScheduleSheet.Overlay }, onClearOverlay = { activity.overlay.select("") },
                    ) {
                        sheet = ScheduleSheet.WeekPicker
                    }
                }
            }
            // The failure state card already carries the message.
            if (store.errorMessage.isNotEmpty() && !(store.result == null && store.status == ScheduleStatus.Failed)) {
                Banner(
                    message = store.errorMessage,
                    action = if (store.authorizationExpired) "去授权" else if (store.result == null) "" else "重试",
                    onAction = {
                        if (store.authorizationExpired) activity.openAcademicAuthorization() else store.load(true)
                    },
                )
                Spacer(Modifier.height(8.dp))
            }
            PullToRefreshBox(
                isRefreshing = store.status == ScheduleStatus.Loading && store.result != null || store.refreshing,
                onRefresh = { store.load(true) },
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                if (store.viewMode == "month" && store.result != null) {
                    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 6.dp)) {
                        ScheduleMonthView(
                            store = store, anchor = anchor, selectedDate = selectedDate,
                            onSelect = { date ->
                                monthSelected = date
                                if (!ScheduleMonth.sameMonth(date, anchor)) monthAnchor = date
                                store.selectDate(date)
                            },
                            onOpenDay = { date ->
                                if (store.selectDate(date)) store.selectViewMode("day")
                            },
                            onMove = { monthAnchor = ScheduleMonth.shift(anchor, it) },
                            couple = layer,
                        )
                        Spacer(Modifier.height(12.dp))
                        // The day picked in this month, else today when it is in this month, else the month's first day.
                        val panelDate = when {
                            ScheduleMonth.sameMonth(selectedDate, anchor) -> selectedDate
                            ScheduleMonth.sameMonth(today, anchor) -> today
                            else -> anchor.take(7) + "-01"
                        }
                        MonthDayPanel(
                            store, panelDate, layer, canAddAgenda = !store.readOnly && activity.agenda.available,
                            onCourse = ::openCourse,
                            onOpenDay = { date -> if (store.selectDate(date)) store.selectViewMode("day") },
                            onAddAgenda = { date -> sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(date)) },
                            onWholeDay = { date -> sheet = ScheduleSheet.MonthDay(date) },
                            nowMinute = DebugScheduleFixture.pinnedNow ?: minute,
                        )
                    }
                } else {
                    SchedulePages(store, context)
                }
            }
        }
        }
    }

    when (val current = sheet) {
        null -> Unit
        is ScheduleSheet.QuickLook -> {
            val block = current.block
            val meetingDate = block.date.ifEmpty { store.calendarWeek()?.days?.getOrNull(block.day - 1).orEmpty() }
            val agendaDay = cn.lizmt.cpuweb.schedule.agenda.AgendaItem.parseDate(meetingDate)
            val related = if (store.readOnly || current.partner || current.offWeek || agendaDay == null) null
            else AgendaCourseRules.related(
                agendaWithExams(activity, agendaDay), block.course.name,
                ScheduleStyleTime.clockMinutes(store.startTime(block)), ScheduleStyleTime.clockMinutes(store.endTime(block)),
            )
            CourseQuickLookSheet(
            // The partner's course reads its times from the partner's own periods.
            if (current.partner) layer?.partnerStore ?: store else store,
            current.block, style.palette, onDismiss = { if (sheet == current) sheet = null },
            actions = courseActions(current.block, current.partner, current.offWeek),
            note = when {
                current.partner -> layer?.ownerTitle ?: "TA 的课"
                current.offWeek -> "这门课本周不上"
                current.block.cancelled != null -> "${OccurrenceRules.dateText(current.block.cancelled.date)} 这次停课"
                current.block.course.occurrenceFrom != null ->
                    "调课 · 原定 ${OccurrenceRules.dateText(current.block.course.occurrenceFrom)}，只改这一次"
                else -> null
            },
            related = related,
            homework = if (related == null) null else cn.lizmt.cpuweb.schedule.agenda.AgendaRules.homework(activity.agenda.items, block.course.name),
            onOpenHomework = { sheet = ScheduleSheet.AgendaEdit(it) },
            onToggleHomework = { item ->
                cn.lizmt.cpuweb.schedule.agenda.AgendaItem.parseDate(item.date.ifEmpty { today })?.let {
                    activity.agenda.toggle(cn.lizmt.cpuweb.schedule.agenda.AgendaOccurrence(item, it))
                }
            },
            onOpenAgenda = { sheet = ScheduleSheet.AgendaEdit(it.item) },
            onToggleAgenda = { activity.agenda.toggle(it) },
            onAddAgenda = if (related != null && activity.agenda.available) ({
                sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(meetingDate, store.startTime(block)))
            }) else null,
        )
        }
        is ScheduleSheet.Occurrence -> {
            val target = current.context
            OccurrenceEditorSheet(
                context = target, calendar = store.calendar, periods = (1..store.slotCount).map(store::periodTime), palette = style.palette,
                clashes = { date, start, end ->
                    val week = store.calendar?.weeks?.firstOrNull { date in it.days }
                    val day = week?.days?.indexOf(date)?.plus(1) ?: 0
                    if (week == null || day < 1) emptyList() else store.placedBlocksForDay(day, week.week.toString()).filter { block ->
                        block.block.cancelled == null && block.startSlot <= end && start <= block.endSlot &&
                            OccurrenceRules.keys(block.block).none { it in target.keys } &&
                            !(block.course.occurrenceFrom == target.date && block.course.occurrenceKey in target.keys)
                    }.map { it.course.name }.distinct()
                },
                save = { change -> saveOccurrence(target.keys, target.date, change) },
                restore = if (target.existing == null) null else ({ saveOccurrence(target.keys, target.date, null) }),
                onDismiss = { sheet = null },
            )
        }
        is ScheduleSheet.Overlap -> OverlapSheet(current.blocks, style.palette, onDismiss = { sheet = null }) {
            sheet = ScheduleSheet.QuickLook(it)
        }
        ScheduleSheet.WeekPicker -> WeekPickerSheet(store, onDismiss = { sheet = null })
        ScheduleSheet.Settings -> ScheduleSettingsSheet(activity, store.readOnly, together = together,
            onWidgets = { sheet = ScheduleSheet.Widgets }, onDismiss = { sheet = null })
        ScheduleSheet.Widgets -> WidgetSettingsSheet(activity, onDismiss = { sheet = null })
        ScheduleSheet.Editor -> CourseEditorSheet(editor, onDismiss = {
            // The sheet may already be hidden (Back), so it always goes away; a
            // save in flight finishes on its own and reloads the timetable.
            if (!editor.busy) editor.cancel()
            sheet = null
        })
        ScheduleSheet.Sharing -> ScheduleSharingSheet(activity, store, onDismiss = { sheet = null }) { code -> onOpenShared?.invoke(code) }
        is ScheduleSheet.Dorm -> ScheduleDormSheet(activity, current.code, DebugScheduleFixture.pinnedNow ?: minute, onDismiss = { sheet = null })
        ScheduleSheet.Couple -> ScheduleCoupleSheet(activity, DebugScheduleFixture.pinnedNow ?: minute, onDismiss = { sheet = null })
        ScheduleSheet.Tools -> {
            val own = !store.readOnly
            fun tool(style: Pair<androidx.compose.ui.graphics.vector.ImageVector, Color>, title: String, detail: String? = null, enabled: Boolean = true,
                     action: (() -> Unit)?) = ScheduleTool(title, style.first, style.second, detail, enabled, action)
            val shownDate = store.calendarWeek(store.selectedWeek)?.days?.getOrNull(store.selectedDay - 1)?.takeIf { it.length == 10 }.orEmpty()
            ScheduleToolsSheet(
                tiles = listOf(
                    tool(ScheduleToolStyle.refresh, "刷新", enabled = store.status != ScheduleStatus.Loading, action = { store.load(true) }.takeIf { own }),
                    tool(ScheduleToolStyle.addCourse, "添加课程", action = { openEditor(null) }.takeIf { store.canEdit }),
                    // A new 日程 starts on the day shown.
                    tool(ScheduleToolStyle.addAgenda, "添加日程", action = {
                        sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(shownDate))
                    }.takeIf { own && activity.agenda.available }),
                    tool(ScheduleToolStyle.share, "分享图片", action = { sheet = ScheduleSheet.Share }),
                ),
                sections = listOf(
                    "日历与日程" to listOf(
                        tool(ScheduleToolStyle.calendar, "导出整学期日历文件", "按停课、调课和调休，导入手机日历", action = { exportSemesterSchedule(activity, store) }),
                        tool(ScheduleToolStyle.calendar, "导出所选周日历", action = { exportSchedule(activity, store) }),
                        tool(ScheduleToolStyle.agenda, "日程与待办", "作业、考试和自己的安排", action = { sheet = ScheduleSheet.AgendaList }.takeIf { own }),
                        tool(ScheduleToolStyle.exam, "考试安排", activity.exams.upcoming().firstOrNull()?.let { "${it.courseName} · ${it.countdown}" }
                            ?: "期末、重修考试的时间和考场", action = { sheet = ScheduleSheet.Exams() }.takeIf { own && activity.exams.supported }),
                        tool(ScheduleToolStyle.alarm, "上课闹钟", "早课和午休后的第一节课前响铃", action = { sheet = ScheduleSheet.Alarms }.takeIf { own }),
                    ),
                    "一起看" to listOf(
                        tool(ScheduleToolStyle.sharing, "共享课表", "发分享码，或导入同学的课表", action = { sheet = ScheduleSheet.Sharing }.takeIf { own }),
                        tool(ScheduleToolStyle.overlay, "叠加到我的课表",
                            overlayShared?.let { "正在叠加 ${it.name}" } ?: "把同学的课并排放进你的课表",
                            action = { sheet = ScheduleSheet.Overlay }.takeIf { own }),
                        tool(ScheduleToolStyle.free, "找共同空闲", "和同学、TA 比一比哪天都有空", action = { sheet = ScheduleSheet.CommonFree }.takeIf { own }),
                        tool(ScheduleToolStyle.couple, "情侣课表", "绑定后两人的课并排显示", action = { sheet = ScheduleSheet.Couple }.takeIf { own }),
                        tool(ScheduleToolStyle.dorm, "宿舍课表", "一周谁有空、空闲时段和早八", action = { sheet = ScheduleSheet.Dorm() }.takeIf { own }),
                    ),
                    "外观与设置" to listOf(
                        tool(ScheduleToolStyle.settings, "课表设置", "风格、配色、背景和显示", action = { sheet = ScheduleSheet.Settings }),
                        tool(ScheduleToolStyle.deleted, "已删除的课程", "删除的教务课程，可随时恢复", action = { sheet = ScheduleSheet.Deleted }.takeIf { store.canEdit }),
                        tool(ScheduleToolStyle.widgets, "桌面课表小组件", action = { sheet = ScheduleSheet.Widgets }.takeIf { own }),
                        tool(ScheduleToolStyle.guide, "使用指引", action = { sheet = ScheduleSheet.Guide }.takeIf { own }),
                    ),
                ),
                onDismiss = { if (sheet == ScheduleSheet.Tools) sheet = null },
            )
        }
        ScheduleSheet.Share -> {
            val target = shareDayTarget(store)
            val dayView = store.viewMode == "day"
            CpuAlertDialog(
                onDismissRequest = { sheet = null },
                title = { Text("分享课表图片") },
                text = {
                    Column {
                        @Composable
                        fun dayChoice(target: Pair<Int, String>) = ShareChoice("这一天（${OccurrenceRules.dateText(target.second)}）") {
                            sheet = null
                            exportPicture { shareDayCard(activity, store, target.first, target.second) }
                        }
                        // The view on screen comes first: the day in the day view, the week otherwise.
                        if (dayView && target != null) dayChoice(target)
                        ShareChoice("这一周") {
                            sheet = null
                            weekPicture = store.selectedWeek.takeIf { it.isNotEmpty() && store.result != null }
                        }
                        if (!dayView && target != null) dayChoice(target)
                    }
                },
                confirmButton = {},
                dismissButton = { TextButton(onClick = { sheet = null }) { Text("取消") } },
            )
        }
        is ScheduleSheet.MonthDay -> CompositionLocalProvider(LocalScheduleStyle provides styleScope) {
            MonthDaySheet(
                store, current.date, layer, canAddAgenda = !store.readOnly && activity.agenda.available,
                onCourse = ::openCourse,
                onOpenDay = { date -> if (store.selectDate(date)) store.selectViewMode("day") },
                onAddAgenda = { date -> sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(date)) },
                onDismiss = { if (sheet == current) sheet = null },
            )
        }
        ScheduleSheet.Alarms -> RoutineAlarmSheet(activity, onDismiss = { sheet = null })
        ScheduleSheet.Deleted -> DeletedCoursesSheet(store, deletedEditor, onDismiss = { sheet = null })
        is ScheduleSheet.Exams -> ExamListSheet(activity, current.focus, onDismiss = { if (sheet == current) sheet = null })
        ScheduleSheet.Guide -> ScheduleGuideSheet(style, together, onDismiss = { if (sheet == ScheduleSheet.Guide) sheet = null })
        ScheduleSheet.CommonFree -> CommonFreeSheet(
            activity, store,
            // A free window becomes a 日程 from its start to its end.
            onAgenda = if (activity.agenda.available) ({ date, start, end -> sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(date, start, end)) }) else null,
            onDismiss = { if (sheet == ScheduleSheet.CommonFree) sheet = null },
        )
        ScheduleSheet.Overlay -> OverlayPickerSheet(
            activity, onSharing = { sheet = ScheduleSheet.Sharing }, onCouple = { sheet = ScheduleSheet.Couple }, onDismiss = { sheet = null },
        )
        is ScheduleSheet.AgendaEdit -> AgendaEditorSheet(activity.agenda, current.draft, current.source, onDismiss = { sheet = null })
        ScheduleSheet.AgendaList -> AgendaListSheet(
            activity.agenda,
            onEdit = { sheet = ScheduleSheet.AgendaEdit(it) },
            onNew = { sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(it)) },
            onExtract = { sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(""), it) },
            onDismiss = { sheet = null },
        )
        is ScheduleSheet.AddChoice -> {
            val period = store.periodTime(current.slot)
            val day = cn.lizmt.cpuweb.schedule.agenda.AgendaItem.parseDate(current.date)
            AddSlotChoiceDialog(
                label = (day?.let { agendaDayLabel(it, weekday = true) } ?: "") + " · 第${current.slot}节",
                canAddCourse = store.canEdit,
                onAgenda = { sheet = ScheduleSheet.AgendaEdit(newAgendaDraft(current.date, period.startTime)) },
                onCourse = { openEditor(null, current.day, current.slot) },
                onDismiss = { sheet = null },
            )
        }
    }
    if (sheet == ScheduleSheet.Editor && !editor.visible) {
        LaunchedEffect(Unit) { sheet = null }
    }
}

@Composable
private fun ScheduleBackground(style: ScheduleStyleSettings) {
    val colors = LocalScheduleColors.current
    val image = style.background ?: return
    Box(Modifier.fillMaxSize()) {
        Image(
            bitmap = image,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize().let {
                if (style.blur > 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) it.blur(style.blur.dp) else it
            },
        )
        val overlay = 1 - style.visibility
        Box(
            Modifier.fillMaxSize().background(
                (if (colors.dark) Color(0xFF0E1012) else Color(0xFFF8FBFF))
                    .copy(alpha = if (colors.dark) max(0.22f, overlay * 0.58f) else overlay),
            ),
        )
    }
}


@Composable
private fun ScheduleToolbar(store: ScheduleStore, onToday: (() -> Unit)?, onMore: () -> Unit) {
    val colors = LocalScheduleColors.current
    var semesterMenu by remember { mutableStateOf(false) }
    val canChooseSemester = !store.readOnly && store.semesterOptions().size > 1
    Row(Modifier.fillMaxWidth().height(40.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f).height(40.dp).clickable(enabled = canChooseSemester) { semesterMenu = true }) {
            Row(
                Modifier.fillMaxWidth().height(32.dp).align(Alignment.Center).clip(RoundedCornerShape(16.dp)).background(colors.surface)
                    .padding(start = 12.dp, end = 6.dp)
                    .semantics {
                        contentDescription = if (store.readOnly) "共享课表：${semesterLabel(store)}" else "选择学期，当前 ${semesterLabel(store)}"
                    },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // One shared timetable, nothing to switch to.
                if (store.readOnly) {
                    Icon(Icons.Rounded.Group, contentDescription = null, tint = colors.secondary, modifier = Modifier.padding(end = 6.dp).size(15.dp))
                }
                Text(
                    compactSemesterLabel(store), color = colors.text, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
                )
                if (canChooseSemester) Icon(Icons.Rounded.ArrowDropDown, contentDescription = null, tint = colors.secondary)
            }
            CpuDropdownMenu(expanded = semesterMenu, onDismissRequest = { semesterMenu = false }) {
                store.semesterOptions().forEach { option ->
                    DropdownMenuItem(
                        text = { Text(option.label, fontWeight = if (option.value == store.selectedSemester) FontWeight.Bold else FontWeight.Normal) },
                        onClick = {
                            semesterMenu = false
                            store.selectSemester(option.value)
                        },
                    )
                }
            }
        }
        Spacer(Modifier.width(6.dp))
        Row(
            Modifier.width(108.dp).height(32.dp).clip(RoundedCornerShape(16.dp)).background(colors.softSurface).padding(2.dp),
        ) {
            // The day/week order of the Web; month follows them, as on iOS.
            listOf("日" to "day", "周" to "week", "月" to "month").forEach { (label, mode) ->
                ModeButton(label, store.viewMode == mode, Modifier.weight(1f)) { store.selectViewMode(mode) }
            }
        }
        Spacer(Modifier.width(6.dp))
        if (onToday != null) Box(
            Modifier.size(32.dp).clip(CircleShape).background(colors.surface).clickable(onClick = onToday)
                .semantics { contentDescription = if (store.viewMode == "month") "回到本月" else "回到本周今日" },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Outlined.NearMe, contentDescription = null, tint = colors.text, modifier = Modifier.size(18.dp))
        }
        IconButton(onClick = onMore, modifier = Modifier.size(width = 34.dp, height = 40.dp)) {
            if (store.status == ScheduleStatus.Loading || store.refreshing) {
                CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = colors.accent)
            } else {
                Icon(Icons.Rounded.MoreHoriz, contentDescription = "更多课表操作", tint = colors.text)
            }
        }
    }
    Spacer(Modifier.height(2.dp))
}

private fun semesterLabel(store: ScheduleStore): String =
    store.semesterOptions().firstOrNull { it.value == store.selectedSemester }?.label ?: store.selectedSemester.ifEmpty { "选择学期" }

private fun compactSemesterLabel(store: ScheduleStore): String {
    val parts = store.selectedSemester.split('-')
    return if (parts.size == 3 && parts[0].length == 4 && parts[1].length == 4) {
        "${parts[0]}–${parts[1].takeLast(2)} · ${when (parts[2]) { "1" -> "秋"; "2" -> "春"; else -> "夏" }}"
    } else semesterLabel(store)
}

@Composable
private fun ModeButton(label: String, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val colors = LocalScheduleColors.current
    Box(
        modifier.fillMaxSize().clip(RoundedCornerShape(19.dp)).background(if (selected) colors.surface else Color.Transparent)
            .clickable(onClick = onClick).semantics {
                contentDescription = "${label}视图"
                this.selected = selected
            },
        contentAlignment = Alignment.Center,
    ) {
        Text(label, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = if (selected) colors.text else colors.secondary)
    }
}

@Composable
private fun WeekSwitcher(
    store: ScheduleStore, couple: ScheduleCouple?, minute: Int, onCouple: () -> Unit,
    overlay: SharedSchedule? = null, overlaySchool: String? = null, onOverlay: () -> Unit = {}, onClearOverlay: () -> Unit = {},
    onPick: () -> Unit,
) {
    val colors = LocalScheduleColors.current
    val label = store.selectedWeek.takeIf { it.isNotEmpty() }?.let { "第${it}周" } ?: "选择周次"
    val start = store.dayDate(1)
    val end = store.dayDate(7)
    val range = if (start.isNotEmpty() && end.isNotEmpty()) "${start.replace('-', '.')} - ${end.replace('-', '.')}" else "校历暂无日期"
    val current = store.isCurrentWeek()
    val bound = couple?.active
    if (overlay != null || (couple != null && bound != null)) {
        // Bound: the week and its dates share the first line, and the partner's
        // status takes the second, so the couple timetable needs no row of its own.
        SwitcherRow(
            previous = "上一周", next = "下一周",
            canPrevious = store.canMoveWeek(-1), canNext = store.canMoveWeek(1),
            onPrevious = { store.moveWeek(-1) }, onNext = { store.moveWeek(1) },
            description = "", onPick = null,
        ) {
            Row(
                Modifier.clip(RoundedCornerShape(10.dp)).clickable(onClick = onPick).padding(horizontal = 6.dp)
                    .semantics(mergeDescendants = true) { contentDescription = "选择周次，$label，$range" },
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(label, fontSize = 14.sp, lineHeight = 18.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = colors.text,
                    fontFamily = navigatorTitleFamily(), maxLines = 1)
                if (current) {
                    Text("本周", fontSize = 10.sp, color = colors.accent, fontWeight = FontWeight.Bold,
                        modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(colors.accent.copy(alpha = 0.12f))
                            .padding(horizontal = 5.dp, vertical = 1.dp))
                }
                Text(range, fontSize = 10.sp, lineHeight = 14.sp, letterSpacing = 0.sp, color = colors.secondary, maxLines = 1,
                    fontFamily = navigatorDateFamily(), overflow = TextOverflow.Ellipsis)
            }
            if (overlay != null) SharedOverlayLine(overlay, overlaySchool, onOverlay, onClearOverlay)
            else if (couple != null && bound != null) CoupleStatusLine(couple, bound, minute, onCouple)
        }
        return
    }
    SwitcherRow(
        previous = "上一周", next = "下一周",
        canPrevious = store.canMoveWeek(-1), canNext = store.canMoveWeek(1),
        onPrevious = { store.moveWeek(-1) }, onNext = { store.moveWeek(1) },
        description = "选择周次，$label，$range", onPick = onPick,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, fontSize = 14.sp, lineHeight = 18.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = colors.text,
                fontFamily = navigatorTitleFamily())
            if (current) {
                Spacer(Modifier.width(6.dp))
                Text("本周", fontSize = 10.sp, color = colors.accent, fontWeight = FontWeight.Bold,
                    modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(colors.accent.copy(alpha = 0.12f))
                        .padding(horizontal = 5.dp, vertical = 1.dp))
            }
        }
        // The date range is all digits, so the board may keep its monospaced face there.
        Text(range, fontSize = 10.sp, lineHeight = 14.sp, letterSpacing = 0.sp, color = colors.secondary, maxLines = 1,
            fontFamily = navigatorDateFamily())
    }
}

/** The second line while a shared timetable is laid on top: whose it is, and a button to take it off. */
@Composable
private fun SharedOverlayLine(shared: SharedSchedule, school: String?, onOpen: () -> Unit, onClear: () -> Unit) {
    val colors = LocalScheduleColors.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
        Row(
            Modifier.weight(1f, fill = false).clip(RoundedCornerShape(10.dp)).clickable(onClick = onOpen).padding(horizontal = 6.dp, vertical = 2.dp)
                .semantics(mergeDescendants = true) { contentDescription = "叠加了 ${shared.name} 的课，选择叠加的课表" },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(6.dp).clip(CircleShape).background(OverlayTeal))
            Spacer(Modifier.width(5.dp))
            Text("叠加了 ${shared.name} 的课", fontSize = 11.sp, lineHeight = 15.sp, letterSpacing = 0.sp, color = colors.secondary, maxLines = 1,
                overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (school != null) {
                Spacer(Modifier.width(5.dp))
                Text(school, fontSize = 10.sp, lineHeight = 13.sp, fontWeight = FontWeight.Medium, color = OverlayTeal, maxLines = 1,
                    modifier = Modifier.clip(CircleShape).background(OverlayTeal.copy(alpha = 0.14f)).padding(horizontal = 5.dp, vertical = 1.dp))
            }
        }
        Box(
            Modifier.size(28.dp).clip(CircleShape).clickable(onClick = onClear).semantics { contentDescription = "不再叠加 ${shared.name} 的课表" },
            contentAlignment = Alignment.Center,
        ) {
            Icon(androidx.compose.material.icons.Icons.Rounded.Close, contentDescription = null, tint = colors.secondary, modifier = Modifier.size(15.dp))
        }
    }
}

/** The partner's status under the week title: what they are doing now, the days together, and the switch for their courses. */
@Composable
private fun CoupleStatusLine(couple: ScheduleCouple, bound: CoupleStatus.Active, minute: Int, onOpen: () -> Unit) {
    val colors = LocalScheduleColors.current
    val today = ScheduleStore.todayKey()
    val text = couple.statusText(today, minute).orEmpty()
    val days = CoupleRules.daysTogether(bound.anniversary, today)
    val dot = Color(CoupleRules.personTone(bound.partner.color, colors.dark).border)
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Row(
            Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).clickable(onClick = onOpen).padding(horizontal = 6.dp, vertical = 2.dp)
                .semantics(mergeDescendants = true) {
                    contentDescription = "情侣课表，$text" + (days?.let { "，在一起第 $it 天" } ?: "")
                },
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
        ) {
            Box(Modifier.size(6.dp).clip(CircleShape).background(dot))
            Spacer(Modifier.width(5.dp))
            Text(text, fontSize = 11.sp, lineHeight = 15.sp, letterSpacing = 0.sp, color = colors.secondary, maxLines = 1,
                overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (days != null) {
                Spacer(Modifier.width(7.dp))
                Icon(Icons.Rounded.Favorite, contentDescription = null, tint = CoupleAccent, modifier = Modifier.size(10.dp))
                Spacer(Modifier.width(2.dp))
                Text(days.toString(), fontSize = 11.sp, lineHeight = 15.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold,
                    color = CoupleAccent, maxLines = 1)
            }
        }
        // A small switch: the partner's courses on or off without opening the sheet.
        Box(
            Modifier.clip(CircleShape).toggleable(couple.visible, role = Role.Switch) { couple.updateVisible(it) }
                .padding(horizontal = 4.dp, vertical = 4.dp).semantics { contentDescription = "在课表里显示 TA 的课" },
        ) {
            Box(
                Modifier.size(width = 26.dp, height = 14.dp).clip(CircleShape)
                    .background(if (couple.visible) CoupleAccent else colors.secondary.copy(alpha = 0.3f)).padding(2.dp),
                contentAlignment = if (couple.visible) Alignment.CenterEnd else Alignment.CenterStart,
            ) { Box(Modifier.size(10.dp).clip(CircleShape).background(Color.White)) }
        }
    }
}

/** The week and month titles follow the style's typeface. Classic and minimal stay on the system face. */
@Composable
private fun navigatorTitleFamily(): FontFamily = LocalScheduleStyle.current.let { scope ->
    if (scope.style == ScheduleVisualStyle.Classic || scope.style == ScheduleVisualStyle.Minimal) FontFamily.Default else scope.textFamily
}

@Composable
private fun navigatorDateFamily(): FontFamily = LocalScheduleStyle.current.let { scope ->
    if (scope.style == ScheduleVisualStyle.Classic || scope.style == ScheduleVisualStyle.Minimal) FontFamily.Default else scope.fontFamily
}


@Composable
private fun MonthSwitcher(anchor: String, onMove: (Int) -> Unit) {
    val colors = LocalScheduleColors.current
    val title = ScheduleMonth.title(anchor)
    SwitcherRow(
        previous = "上一月", next = "下一月", canPrevious = true, canNext = true,
        onPrevious = { onMove(-1) }, onNext = { onMove(1) }, description = title, onPick = null,
    ) {
        Text(title, fontSize = 14.sp, lineHeight = 18.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = colors.text,
            fontFamily = navigatorTitleFamily())
        Text(if (ScheduleMonth.sameMonth(anchor, ScheduleStore.todayKey())) "本月" else "月历", fontSize = 10.sp, lineHeight = 14.sp,
            letterSpacing = 0.sp, color = colors.secondary, maxLines = 1, fontFamily = navigatorTitleFamily())
    }
}

@Composable
private fun SwitcherRow(
    previous: String,
    next: String,
    canPrevious: Boolean,
    canNext: Boolean,
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    description: String,
    onPick: (() -> Unit)?,
    content: @Composable () -> Unit,
) {
    val colors = LocalScheduleColors.current
    val glass = LocalScheduleGlass.current
    Row(
        // A minimum, not a fixed height: with larger system text the two lines
        // need more room, and a fixed row cut the date range off.
        Modifier.fillMaxWidth().heightIn(min = 42.dp)
            .then(if (glass != null) Modifier.clip(RoundedCornerShape(18.dp)).background(glass) else Modifier),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onPrevious, enabled = canPrevious) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = previous, tint = colors.text)
        }
        Column(
            Modifier.weight(1f).clip(RoundedCornerShape(16.dp))
                .then(if (onPick != null) Modifier.clickable(onClick = onPick) else Modifier).padding(vertical = 2.dp)
                .semantics { contentDescription = description },
            horizontalAlignment = Alignment.CenterHorizontally,
        ) { content() }
        IconButton(onClick = onNext, enabled = canNext) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = next, tint = colors.text)
        }
    }
    Spacer(Modifier.height(2.dp))
}

@Composable
private fun Banner(message: String, action: String, onAction: () -> Unit) {
    val colors = LocalScheduleColors.current
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(colors.surface).padding(horizontal = 11.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.Info, contentDescription = null, tint = colors.accent, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(message, fontSize = 12.sp, color = colors.text, maxLines = 3, modifier = Modifier.weight(1f))
        if (action.isNotEmpty()) TextButton(onClick = onAction) { Text(action, fontSize = 12.sp) }
    }
}

@Composable
private fun SchedulePages(store: ScheduleStore, context: ScheduleBodyContext) {
    val weeks = store.weekOptions()
    if (weeks.isEmpty()) {
        ScheduleBody(store, store.selectedWeek, store.result, context)
        return
    }
    val layer = context.couple
    if (ScheduleGuideRules.usesStrip(store.viewMode, layer != null, context.coupleLayout) && layer != null &&
        store.result != null && store.calendar?.weeks?.isNotEmpty() == true) {
        // Somebody else's courses beside the user's: days side by side, two columns each.
        // With 合并 chosen the week grid below draws both people's courses, as it did before the strip.
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val height = maxHeight
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 6.dp)) {
                if (ScheduleGuideRules.showsStripHint(stripShown = true, hintSeen = !context.stripHint)) {
                    StripHintBar(onMerge = context.onMergeLayout, onClose = context.onCloseStripHint)
                }
                OverlayStrip(
                    store, layer, height, context.rowScale, context.now,
                    onCourse = { block, week -> context.onCourse(block, week) },
                    onOpenDay = { page ->
                        if (page.week.toString() != store.selectedWeek) store.selectWeek(page.week.toString())
                        store.selectDay(page.day)
                        store.selectViewMode("day")
                    },
                )
            }
        }
        return
    }
    if (store.viewMode == "day") {
        // Weekends can be hidden; a weekend day with classes or a make-up day still shows.
        val days = store.visibleDays(store.selectedWeek, context.showSaturday, context.showSunday)
        // Keep the page model keyed by semester and week so a new one rebuilds the pager.
        key(store.selectedSemester, store.selectedWeek, days) {
            val initial = days.indexOf(store.selectedDay).let { if (it < 0) days.lastIndex else it }.coerceAtLeast(0)
            val pager = rememberPagerState(initialPage = initial) { days.size }
            LaunchedEffect(store.selectedDay) {
                val target = days.indexOf(store.selectedDay)
                if (target >= 0 && pager.currentPage != target) pager.animateScrollToPage(target)
            }
            LaunchedEffect(pager) {
                snapshotFlow { pager.settledPage }.collect { page -> days.getOrNull(page)?.let(store::selectDay) }
            }
            Column(Modifier.fillMaxSize()) {
                val shown = days.getOrNull(pager.currentPage) ?: store.selectedDay
                if (LocalScheduleStyle.current.style == ScheduleVisualStyle.Classic) {
                    DayStrip(store, store.selectedWeek, days, shown) { store.selectDay(it) }
                } else {
                    StyledDayStripRow(store, store.selectedWeek, days, shown) { store.selectDay(it) }
                }
                HorizontalPager(state = pager, modifier = Modifier.weight(1f).fillMaxWidth(), beyondViewportPageCount = 1) { page ->
                    val data = store.resultFor(store.selectedWeek)
                    ScheduleBody(store, store.selectedWeek, data, context, day = days[page])
                }
            }
        }
    } else {
        // Keep the page model keyed by semester so a new term rebuilds the pager.
        key(store.selectedSemester, weeks.size) {
            val index = store.selectedWeekIndex()
            val pager = rememberPagerState(initialPage = index) { weeks.size }
            LaunchedEffect(index) {
                if (pager.currentPage != index) pager.animateScrollToPage(index)
            }
            LaunchedEffect(pager) {
                // The first emission is the initial page; when the selected week is
                // not in the list (a vacation week) it would wrongly select week 1.
                snapshotFlow { pager.settledPage }.drop(1).collect { page -> weeks.getOrNull(page)?.let { store.selectWeek(it.value) } }
            }
            HorizontalPager(state = pager, modifier = Modifier.fillMaxSize(), beyondViewportPageCount = 1) { page ->
                val week = weeks[page].value
                // Reading the revision lets an adjacent page pick up a prefetched week.
                val revision = store.dataRevision
                val data = remember(week, revision, store.result) { store.resultFor(week) }
                ScheduleBody(store, week, data, context)
            }
        }
    }
}

@Composable
private fun ScheduleBody(store: ScheduleStore, week: String, data: ScheduleResult?, context: ScheduleBodyContext, day: Int? = null) {
    val selected = week == store.selectedWeek
    val scope = LocalScheduleStyle.current
    val classic = scope.style == ScheduleVisualStyle.Classic
    val periods = (1..store.slotCount).map(store::periodTime)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val height = maxHeight
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 6.dp)) {
            when {
                data == null && selected && store.status == ScheduleStatus.Unauthorized -> StateCard(
                    "教务授权已失效", "请重新登录并完成教务授权后读取课表", "去授权", context.onLogin,
                )
                data == null && selected && store.status == ScheduleStatus.Failed -> StateCard(
                    "课表暂时无法加载", store.errorMessage.ifEmpty { "请检查网络连接后重试" }, "重新加载",
                ) { store.load(true) }
                data == null -> LoadingCard(store.bridgeReady)
                day != null -> {
                    val date = store.calendarWeek(week)?.days?.getOrNull(day - 1).orEmpty()
                    val own = store.placedBlocksForDay(day, week, data)
                    val blocks = context.couple?.merge(own, date) ?: own
                    val adjustment = store.adjustment(day, week)
                    val canAdd = store.canEdit
                    if (adjustment != null && blocks.isNotEmpty()) AdjustmentNotice(store, adjustment, day, week)
                    AgendaDayStrip(date)
                    if (context.couple != null && blocks.isNotEmpty()) {
                        // Two timetables in one day: the time axis in the middle, one person on each side.
                        CoupleDayView(
                            blocks = blocks, periods = periods, layer = context.couple, palette = context.palette,
                            now = if (store.isToday(day, week)) context.now else null, canAdd = canAdd,
                            onCourse = { context.onCourse(it, week) }, onAddSlot = { context.onAddSlot(day, it) },
                        )
                    } else if (!classic) {
                        val isToday = store.isToday(day, week)
                        val status = DayStatus(
                            store::periodTime,
                            now = if (isToday && !scope.static) context.now else null,
                            // A past day: everything on it is finished.
                            completedBefore = if (date.length == 10 && date < ScheduleStore.todayKey()) 24 * 60 else null,
                        )
                        StyledDayView(
                            day = day, blocks = blocks, periods = periods, status = status,
                            emptyNote = adjustment?.let { store.adjustmentDetail(it) }, emptyHeight = height - 12.dp, canAdd = canAdd,
                            greeting = DebugScheduleFixture.holidayGreeting ?: ChineseCalendarInfo.restGreeting(date),
                            onCourse = { context.onCourse(it, week) }, onAddSlot = { context.onAddSlot(day, it) },
                        )
                    } else if (blocks.isEmpty() && FireworkShow.festive(DebugScheduleFixture.holidayGreeting ?: ChineseCalendarInfo.restGreeting(date))) {
                        // A holiday with nothing on: its greeting, and fireworks.
                        HolidayRest(adjustment?.let { store.adjustmentDetail(it) },
                            DebugScheduleFixture.holidayGreeting ?: ChineseCalendarInfo.restGreeting(date), height - 12.dp)
                    } else if (blocks.isEmpty() && adjustment?.kind == "off") StateCard(
                        "这一天放假，不上课", store.adjustmentDetail(adjustment), if (canAdd) "添加课程" else "",
                    ) { context.onAddSlot(day, 1) }
                    else if (blocks.isEmpty()) StateCard(
                        "这一天没有课程",
                        adjustment?.let { store.adjustmentDetail(it) } ?: if (canAdd) "可以切换日期，或添加个人课程" else "可以切换日期查看其他课程",
                        if (canAdd) "添加课程" else "",
                    ) { context.onAddSlot(day, 1) }
                    else DayTimeline(store, day, week, blocks, context, height)
                }
                else -> {
                    val revision = store.dataRevision
                    val priorities = store.displayPriorities
                    val calendar = store.calendar
                    // Today is a key too: the column marked as today moves at midnight.
                    val days = remember(
                        week, data, revision, priorities, calendar, context.showSaturday, context.showSunday, context.sundayFirst,
                        context.showOffWeek, ScheduleStore.todayKey(), context.couple,
                    ) { weekColumns(store, week, data, context) }
                    val openDay: (Int) -> Unit = { weekday ->
                        days.firstOrNull { it.day == weekday }?.week?.takeIf { it.isNotEmpty() }?.let { target ->
                            if (target != store.selectedWeek) store.selectWeek(target)
                            store.selectDay(weekday)
                            store.selectViewMode("day")
                        }
                    }
                    CompositionLocalProvider(LocalScheduleDisplay provides context.display) {
                        if (classic) {
                            WeekGrid(store, days, context, height, openDay)
                        } else {
                            StyledWeekGrid(
                                days = days, periods = periods,
                                rowHeight = (styledWeekRowHeight((height - agendaAllDayHeight(days.map { it.date })).value, scope.style, periods.size) * context.rowScale).dp,
                                now = context.now, canAdd = store.canEdit,
                                onCourse = { day, block -> context.onCourse(block, day.week) }, onAddSlot = context.onAddSlot,
                                onDay = openDay, onOffWeek = context.onOffWeek,
                            )
                        }
                    }
                }
            }
        }
    }
}

/** The day view's note for a holiday or make-up day that still has classes. */
/**
 * The columns of one week as the week view draws them: hidden weekends left
 * out unless something is on, Sunday first from the week before, and the
 * partner's or a shared timetable's courses merged in with [context]'s layer.
 */
private fun weekColumns(store: ScheduleStore, week: String, data: ScheduleResult?, context: ScheduleBodyContext): List<StyledWeekDay> {
    // With Sunday first, the Sunday column is the day before this
    // Monday: it belongs to the previous teaching week.
    val previous = if (context.sundayFirst) store.previousWeek(week) else null
    fun weekOf(day: Int): String? = if (context.sundayFirst && day == 7) previous else week
    fun sourceOf(target: String) = if (target == week) data else store.resultFor(target)
    fun dateOf(day: Int, target: String) = store.calendarWeek(target)?.days?.getOrNull(day - 1).orEmpty()
    return ScheduleDisplayRules.weekColumns(context.showSaturday, context.showSunday, context.sundayFirst) { day ->
        val target = weekOf(day) ?: return@weekColumns false
        store.adjustment(day, target)?.kind == "swap" || store.blocksForDay(day, target, sourceOf(target)).isNotEmpty() ||
            // A weekend the user has free still shows when the partner has a class on it.
            context.couple?.blocksOn(dateOf(day, target)).orEmpty().isNotEmpty()
    }.map { weekday ->
        val target = weekOf(weekday)
        if (target == null) {
            val date = ScheduleDisplayRules.shiftDate(store.calendarWeek(week)?.days?.firstOrNull().orEmpty(), -1)
            StyledWeekDay(weekday, date, date.isNotEmpty() && date == ScheduleStore.todayKey(), null, emptyList(), canAdd = false)
        } else {
            val source = sourceOf(target)
            val date = dateOf(weekday, target)
            val own = store.placedBlocksForDay(weekday, target, source)
            val blocks = context.couple?.merge(own, date) ?: own
            StyledWeekDay(
                day = weekday,
                date = date,
                today = store.isToday(weekday, target),
                adjustmentKind = store.adjustment(weekday, target)?.kind,
                blocks = blocks,
                week = target,
                // A course that does not run this week only fills periods both people have free.
                offWeek = if (!context.showOffWeek) emptyList() else
                    store.offWeekBlocksForDay(weekday, target, own.map { it.block }, source)
                        .filter { ghost -> blocks.none { it.owner == CoupleOwner.Partner && it.startSlot <= ghost.endSlot && ghost.startSlot <= it.endSlot } }
                        .map { PlacedBlock(it, it.startSlot, it.endSlot) },
                canAdd = target == week,
            )
        }
    }
}

/** One choice of 分享课表图片: a full-width row, as an action sheet lists them. */
@Composable
private fun ShareChoice(label: String, onClick: () -> Unit) {
    TextButton(onClick = onClick, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(label, fontSize = 15.sp) }
}

/**
 * 这一周 as a picture (iOS 4.22): the user's own courses in the week view's
 * columns (a hidden weekend stays hidden) on a phone-shaped canvas, titled
 * with the app, the term and the week. Drawn static: no today, no "now", no
 * 日程 and nobody else's courses, so it reads the same whenever it is opened.
 * The classic look is always light; the other styles follow the appearance.
 */
@Composable
private fun WeekSharePicture(store: ScheduleStore, week: String, context: ScheduleBodyContext, style: ScheduleVisualStyle, palette: String, brand: String) {
    val classic = style == ScheduleVisualStyle.Classic
    val dark = !classic && LocalScheduleColors.current.dark
    val colors = scheduleColors(dark)
    val scope = ScheduleStyleScope(style, dark, palette, colors.text, colors.secondary, static = true)
    val plain = ScheduleBodyContext(
        palette = context.palette, translucent = false, now = null, showSaturday = context.showSaturday, showSunday = context.showSunday,
        sundayFirst = context.sundayFirst, showOffWeek = context.showOffWeek, rowScale = 1f, display = context.display, couple = null,
        coupleLayout = context.coupleLayout, stripHint = false, onMergeLayout = {}, onCloseStripHint = {}, onLogin = {},
        onCourse = { _, _ -> }, onOffWeek = {}, onAddSlot = { _, _ -> },
    )
    val days = remember(store, week) {
        weekColumns(store, week, store.resultFor(week), plain).map {
            StyledWeekDay(it.day, it.date, false, it.adjustmentKind, it.blocks, it.week, it.offWeek, canAdd = false)
        }
    }
    val periods = (1..store.slotCount).map(store::periodTime)
    val range = store.calendarWeek(week)?.let { WeekPictureLayout.range(it.monday, it.sunday) }
    CompositionLocalProvider(
        LocalScheduleColors provides colors, LocalScheduleStyle provides scope, LocalScheduleGlass provides null,
        LocalScheduleCouple provides null, LocalScheduleAgenda provides null, LocalScheduleDisplay provides context.display,
        androidx.compose.material3.LocalContentColor provides colors.text,
    ) {
        Column(
            Modifier.fillMaxWidth().heightIn(min = WeekPictureLayout.HEIGHT.dp).background(scope.canvas ?: colors.page)
                .padding(WeekPictureLayout.INSET.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            Row(verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f)) {
                    Text(brand, fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.Bold, color = if (dark) Color(0xFF6FD3C1) else CpuBrand)
                    Spacer(Modifier.height(4.dp))
                    Text("${semesterLabel(store)} · 第 $week 周", fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium,
                        color = colors.secondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (range != null) {
                    Text(range, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = colors.secondary,
                        modifier = Modifier.padding(start = 12.dp))
                }
            }
            if (classic) {
                WeekGrid(store, days, plain, 0.dp, onDay = {}, fixedStride = WeekPictureLayout.classicStride(store.slotCount).dp)
            } else {
                StyledWeekGrid(
                    days = days, periods = periods, rowHeight = WeekPictureLayout.styledRow(style, periods.size).dp,
                    now = null, canAdd = false, onCourse = { _, _ -> }, onAddSlot = { _, _ -> }, onDay = null, interactive = false,
                )
            }
        }
    }
}

@Composable
private fun AdjustmentNotice(store: ScheduleStore, adjustment: ScheduleAdjustment, day: Int, week: String) {
    val colors = LocalScheduleColors.current
    Text(
        "${store.dayDate(day, week).replace('-', '.')} ${WEEKDAY_LABELS[day - 1]} · ${store.adjustmentDetail(adjustment)}",
        fontSize = 12.sp, color = colors.accent, fontWeight = FontWeight.Bold,
        modifier = Modifier.fillMaxWidth().padding(start = 4.dp, bottom = 8.dp),
    )
}

@Composable
private fun DayHeaderCell(
    store: ScheduleStore, day: Int, week: String, highlighted: Boolean, modifier: Modifier,
    /** `yyyy-MM-dd` of a column outside the term's weeks (the Sunday before week 1). */
    fallbackDate: String = "",
    /** The day strip marks a day with all-day items; the week grid lists them in its 全天 row instead. */
    agendaDot: Boolean = true,
) {
    val colors = LocalScheduleColors.current
    val date = if (week.isEmpty()) fallbackDate.drop(5) else store.dayDate(day, week)
    val adjustment = if (week.isEmpty()) null else store.adjustment(day, week)
    val fullDate = if (week.isEmpty()) fallbackDate else store.calendarWeek(week)?.days?.getOrNull(day - 1).orEmpty()
    val glass = LocalScheduleGlass.current
    Column(
        modifier.height(36.dp).clip(RoundedCornerShape(10.dp))
            .background(if (highlighted) colors.accent.copy(alpha = 0.10f) else glass ?: Color.Transparent)
            .border(if (highlighted) 0.8.dp else 0.dp, if (highlighted) colors.accent.copy(alpha = 0.28f) else Color.Transparent, RoundedCornerShape(12.dp)),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(WEEKDAY_LABELS[day - 1], fontSize = 11.sp, lineHeight = 14.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = if (highlighted) colors.accent else colors.text)
            if (adjustment != null) {
                // 休 = day off, 班 = make-up day, like the iOS day badges.
                Text(
                    if (adjustment.kind == "off") "休" else "班", fontSize = 9.sp, lineHeight = 10.sp, fontWeight = FontWeight.Bold,
                    color = if (adjustment.kind == "off") colors.secondary else colors.accent,
                    modifier = Modifier.padding(start = 1.dp),
                )
            }
            if (agendaDot) AgendaHeaderDot(fullDate, Modifier.padding(start = 2.dp))
        }
        Text(if (date.isEmpty()) "—" else date.replace('-', '.'), fontSize = 9.sp, lineHeight = 12.sp, letterSpacing = 0.sp, color = colors.secondary)
    }
}

@Composable
private fun DayStrip(store: ScheduleStore, week: String, days: List<Int>, current: Int, onSelect: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        days.forEach { day ->
            DayHeaderCell(
                store, day, week, highlighted = day == current,
                modifier = Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).clickable { onSelect(day) }
                    .semantics {
                        contentDescription = WEEKDAY_LABELS[day - 1] + " " + store.dayDate(day, week) +
                            store.adjustment(day, week)?.let { if (it.kind == "off") "，休息" else "，补班" }.orEmpty()
                        selected = day == current
                    },
            )
        }
    }
}

/** The day strip of every style except classic: each draws it as the header row of its own week view. */
@Composable
private fun StyledDayStripRow(store: ScheduleStore, week: String, days: List<Int>, current: Int, onSelect: (Int) -> Unit) {
    val data = store.resultFor(week)
    val revision = store.dataRevision
    val calendar = store.calendar
    // Today is a key too: the day marked as today moves at midnight.
    val items = remember(week, days, data, revision, calendar, ScheduleStore.todayKey()) {
        days.map { day ->
            val adjustment = store.adjustment(day, week)
            val count = store.blocksForDay(day, week, data).size
            StyledStripDay(
                day = day,
                number = dayOfMonth(store.calendarWeek(week)?.days?.getOrNull(day - 1).orEmpty()),
                today = store.isToday(day, week),
                adjustmentKind = adjustment?.kind,
                description = listOfNotNull(
                    (WEEKDAY_LABELS[day - 1] + " " + store.dayDate(day, week).replace('-', '.')).trim(),
                    adjustment?.let { store.adjustmentDetail(it) },
                    if (count > 0) "$count 门课" else "没有课",
                ).joinToString("，"),
            )
        }
    }
    // The board's strip ends on a hairline and runs straight into the day panel of the same colour.
    val gap = if (LocalScheduleStyle.current.style == ScheduleVisualStyle.Board) 0.dp else 8.dp
    StyledDayStrip(items, current, Modifier.padding(top = 2.dp, bottom = gap), onSelect)
}

/** The classic week grid: glass cells and gradient cards, as this client has always drawn it. */
@Composable
private fun WeekGrid(
    store: ScheduleStore,
    days: List<StyledWeekDay>,
    context: ScheduleBodyContext,
    height: Dp,
    onDay: (Int) -> Unit,
    /** A row height of its own, for the share picture; otherwise the rows fill [height]. */
    fixedStride: Dp? = null,
) {
    val colors = LocalScheduleColors.current
    val display = context.display
    // All-day items and to-dos without a time get a row of their own under the dates.
    val allDay = agendaAllDayHeight(days.map { it.date })
    val allDaySpace = if (allDay > 0.dp) allDay + 4.dp else 0.dp
    val stride = fixedStride ?: (compactWeekRowHeight((height - allDaySpace).value, store.slotCount) * context.rowScale).dp
    val cellColor = if (context.translucent) colors.cell.copy(alpha = if (colors.dark) 0.52f else 0.36f) else colors.cell
    val periods = (1..store.slotCount).map(store::periodTime)
    val nowY = if (days.any { it.today }) context.now?.let { nowPosition(it, periods, stride.value - 4f, 4f)?.first } else null
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            val glass = LocalScheduleGlass.current
            Text("节次", fontSize = 10.sp, lineHeight = 14.sp, letterSpacing = 0.sp, color = colors.secondary, textAlign = TextAlign.Center,
                modifier = Modifier.width(38.dp).height(36.dp)
                    .then(if (glass != null) Modifier.clip(RoundedCornerShape(12.dp)).background(glass) else Modifier)
                    .padding(top = 10.dp))
            days.forEach { day ->
                DayHeaderCell(
                    store, day.day, day.week, highlighted = day.today,
                    modifier = Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).clickable { onDay(day.day) }.semantics {
                        val note = day.adjustmentKind?.let { if (it == "off") "，休息" else "，补班" }.orEmpty()
                        contentDescription = WEEKDAY_LABELS[day.day - 1] + note + "，查看当天课程"
                    },
                    fallbackDate = day.date,
                    agendaDot = false,
                )
            }
        }
        if (allDay > 0.dp) {
            Row(Modifier.fillMaxWidth().height(allDay), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                AgendaAllDayAxis(Modifier.width(38.dp).fillMaxHeight(), colors.secondary)
                days.forEach { day -> AgendaAllDayCell(day.date, Modifier.weight(1f).fillMaxHeight()) { onDay(day.day) } }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Box(Modifier.width(38.dp)) {
                Column { (1..store.slotCount).forEach { SlotAxis(store, it, stride) } }
                if (nowY != null) {
                    Box(Modifier.offset(y = nowY.dp - 8.dp).fillMaxWidth(), contentAlignment = Alignment.Center) { ScheduleNowBadge(context.now ?: 0) }
                }
            }
            days.forEach { day ->
                // Days off are drawn faded so the holiday reads at a glance.
                val dayCell = if (day.adjustmentKind == "off") cellColor.copy(alpha = cellColor.alpha * 0.45f) else cellColor
                BoxWithConstraints(Modifier.weight(1f).height(stride * store.slotCount)) {
                    val columnWidth = maxWidth
                    Column {
                        (1..store.slotCount).forEach { slot ->
                            Box(
                                Modifier.fillMaxWidth().height(stride - 4.dp).clip(RoundedCornerShape(8.dp)).background(dayCell)
                                    .border(0.5.dp, colors.divider.copy(alpha = if (colors.dark) 0.65f else 0.6f), RoundedCornerShape(8.dp))
                                    .then(if (store.canEdit && day.canAdd) Modifier.clickable { context.onAddSlot(day.day, slot) }
                                        .semantics { contentDescription = WEEKDAY_LABELS[day.day - 1] + "第${slot}节，添加课程" } else Modifier),
                            )
                            Spacer(Modifier.height(4.dp))
                        }
                    }
                    val badged = agendaBadgedCourses(day.date, day.blocks, periods, stride.value - 4f, 4f)
                    (day.offWeek.map { it to true } + day.blocks.map { it to false }).forEach { (block, ghost) ->
                        val tone = scheduleCardTone(block.course.name, context.palette, colors.dark)
                        // The couple timetable colours by person instead of by course.
                        val couple = context.couple?.tint(block, colors.dark)
                        val ink = Color(couple?.text ?: tone.text)
                        val theirs = block.owner == CoupleOwner.Partner
                        // What the partner is doing during this course goes on a line at its bottom.
                        val noted = !ghost && block.lanes < 3 && (block.owner == CoupleOwner.Both || block.notes.isNotEmpty())
                        // Courses of equal priority sit side by side and share the column.
                        val laneWidth = columnWidth / block.lanes
                        val narrow = block.lanes > 1
                        Column(
                            Modifier.offset(x = laneWidth * block.lane, y = stride * (block.startSlot - 1))
                                .width(laneWidth).height(stride * block.span - 4.dp)
                                .padding(end = if (narrow && block.lane < block.lanes - 1) 1.dp else 0.dp)
                                .then(if (ghost) Modifier.alpha(0.5f) else Modifier.cancelledFade(block))
                                .clip(RoundedCornerShape(9.dp)).background(colors.surface)
                                .background(Brush.verticalGradient(listOf(Color(couple?.fill ?: tone.highlight), Color(couple?.fill ?: tone.fill))))
                                .border(1.dp, Color(couple?.border ?: tone.border), RoundedCornerShape(9.dp))
                                .then(if (ghost) Modifier.clickable { context.onOffWeek(block) } else Modifier.courseTap(block) { context.onCourse(block, day.week) })
                                .semantics {
                                    contentDescription = (if (ghost) "非本周，" else if (theirs) "TA 的课，" else "") +
                                        (occurrenceTag(block)?.let { "$it，" } ?: "") + courseAccessibility(block.block)
                                }
                                .padding(horizontal = if (narrow) 1.dp else 2.dp, vertical = if (display.compact) 1.dp else 3.dp)
                                // Clear of the partner's line, or of the count of 日程 at the card's foot.
                                .padding(bottom = if (noted) CoupleNoteSpace
                                    else if (!ghost && block.span > 1 && day.blocks.indexOf(block) in badged) AgendaBadgeSpace else 0.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            ScheduleCardText {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    val gap = if (display.compact) 1.dp else 3.dp
                                    val tag = if (ghost) "非本周" else occurrenceTag(block) ?: if (theirs && block.span > 1) "TA" else null
                                    if (tag != null) {
                                        ScheduleCardTag(tag, ink)
                                        Spacer(Modifier.height(gap))
                                    }
                                    Text(
                                        block.course.name, fontSize = if (narrow) 9.sp else 10.sp, lineHeight = if (narrow) 11.sp else 12.sp, letterSpacing = 0.sp,
                                        fontWeight = FontWeight.Medium, color = ink, textAlign = TextAlign.Center,
                                        // As many lines as the card has room for once the place and teacher are set.
                                        overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
                                    )
                                    if (!block.course.location.isNullOrEmpty() && block.span > 1 && !narrow) {
                                        Spacer(Modifier.height(gap))
                                        Text(ScheduleStyleTime.classroomOnly(block.course.location.orEmpty()), fontSize = 9.sp, lineHeight = 11.sp, letterSpacing = 0.sp, fontWeight = FontWeight.Normal,
                                            color = ink.copy(alpha = 0.86f), textAlign = TextAlign.Center,
                                            maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    }
                                    val teacher = block.course.teacher?.trim().orEmpty()
                                    if (display.showTeacher && teacher.isNotEmpty() && block.span > 1 && !narrow) {
                                        Spacer(Modifier.height(gap))
                                        Text(teacher, fontSize = 9.sp, lineHeight = 11.sp, letterSpacing = 0.sp, fontWeight = FontWeight.Normal,
                                            color = ink.copy(alpha = 0.86f), textAlign = TextAlign.Center,
                                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            }
                        }
                    }
                    // Under a course of the user's: 一起 for a class both attend, or the partner's course then.
                    day.blocks.filter { it.lanes < 3 && (it.owner == CoupleOwner.Both || it.notes.isNotEmpty()) }.forEach { block ->
                        val laneWidth = columnWidth / block.lanes
                        val place = Modifier.offset(x = laneWidth * block.lane + 2.dp, y = stride * block.endSlot - 4.dp - CoupleNoteSpace)
                            .width(laneWidth - 4.dp)
                        if (block.owner == CoupleOwner.Both) CoupleNote(place, null, null, null)
                        else CoupleNote(place, CoupleRules.noteLabel(block.notes), context.couple?.tint(block.notes[0], colors.dark)) {
                            context.onCourse(block.notes[0], day.week)
                        }
                    }
                    AgendaColumnChips(day.date, day.blocks, periods, columnWidth, stride.value - 4f, 4f)
                    if (nowY != null && day.today) ScheduleNowLine(Modifier.offset(y = nowY.dp - 3.5.dp).fillMaxWidth())
                }
            }
        }
    }
}

@Composable
private fun SlotAxis(store: ScheduleStore, slot: Int, stride: Dp) {
    val colors = LocalScheduleColors.current
    val period = store.periodTime(slot)
    val glass = LocalScheduleGlass.current
    // With a photo behind, each label gets a plate shaped like the grid cells beside it.
    val plate = if (glass != null) Modifier.padding(bottom = 5.dp).clip(RoundedCornerShape(9.dp)).background(glass) else Modifier
    Column(
        Modifier.fillMaxWidth().height(stride).then(plate),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(slot.toString(), fontSize = 11.sp, lineHeight = 14.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = colors.text)
        if (LocalScheduleDisplay.current.showSlotTime) {
            // Short rows (a small screen fitting every period) keep the start time only:
            // three lines would run into the next row.
            val room = stride - (if (glass != null) 5.dp else 0.dp)
            val threeLines = with(androidx.compose.ui.platform.LocalDensity.current) { 34.sp.toDp() } + 4.dp
            Text(period.startTime, fontSize = 8.sp, lineHeight = 10.sp, letterSpacing = 0.sp, color = colors.secondary)
            if (room >= threeLines) Text(period.endTime, fontSize = 8.sp, lineHeight = 10.sp, letterSpacing = 0.sp, color = colors.secondary)
        }
    }
}

/** The classic day view: the twelve periods as rows, courses over them. */
@Composable
private fun DayTimeline(
    store: ScheduleStore,
    day: Int,
    week: String,
    blocks: List<PlacedBlock>,
    context: ScheduleBodyContext,
    height: Dp,
) {
    val colors = LocalScheduleColors.current
    val stride = max(52f, (height.value - 12f) / store.slotCount).dp
    val cellColor = if (context.translucent) colors.cell.copy(alpha = if (colors.dark) 0.52f else 0.36f) else colors.cell
    val periods = (1..store.slotCount).map(store::periodTime)
    val nowY = if (store.isToday(day, week)) context.now?.let { nowPosition(it, periods, stride.value - 4f, 4f)?.first } else null
    Row(Modifier.fillMaxWidth()) {
        Box(Modifier.width(38.dp)) {
            Column { (1..store.slotCount).forEach { SlotAxis(store, it, stride) } }
            if (nowY != null) {
                Box(Modifier.offset(y = nowY.dp - 8.dp).fillMaxWidth(), contentAlignment = Alignment.Center) { ScheduleNowBadge(context.now ?: 0) }
            }
        }
        Spacer(Modifier.width(10.dp))
        BoxWithConstraints(Modifier.weight(1f).height(stride * store.slotCount)) {
            val columnWidth = maxWidth
            Column {
                (1..store.slotCount).forEach { slot ->
                    Box(
                        Modifier.fillMaxWidth().height(stride - 4.dp).clip(RoundedCornerShape(10.dp)).background(cellColor)
                            .border(0.5.dp, colors.divider, RoundedCornerShape(10.dp))
                            .then(if (store.canEdit) Modifier.clickable { context.onAddSlot(day, slot) }
                                .semantics { contentDescription = "第${slot}节，添加课程" } else Modifier),
                    )
                    Spacer(Modifier.height(4.dp))
                }
            }
            blocks.forEach { block ->
                val tone = scheduleCardTone(block.course.name, context.palette, colors.dark)
                val span = block.span
                val laneWidth = columnWidth / block.lanes
                val narrow = block.lanes > 1
                val meta = listOfNotNull(block.course.location?.let { "@" + ScheduleStyleTime.classroomOnly(it) }, block.course.teacher).joinToString(" · ")
                val couple = context.couple?.tint(block, colors.dark)
                val ink = Color(couple?.text ?: tone.text)
                val theirs = block.owner == CoupleOwner.Partner
                Column(
                    Modifier.offset(x = laneWidth * block.lane, y = stride * (block.startSlot - 1))
                        .width(laneWidth).height(stride * span - 4.dp)
                        .padding(end = if (narrow && block.lane < block.lanes - 1) 4.dp else 0.dp)
                        .cancelledFade(block)
                        .clip(RoundedCornerShape(12.dp)).background(colors.surface)
                        .background(Brush.verticalGradient(listOf(Color(couple?.fill ?: tone.highlight), Color(couple?.fill ?: tone.fill))))
                        .border(1.dp, Color(couple?.border ?: tone.border), RoundedCornerShape(12.dp))
                        .courseTap(block) { context.onCourse(block, week) }
                        .semantics { contentDescription = (if (theirs) "TA 的课，" else "") + (occurrenceTag(block)?.let { "$it，" } ?: "") + courseAccessibility(block.block) }
                        .padding(horizontal = if (narrow) 10.dp else 16.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.Center,
                ) {
                    val tag = occurrenceTag(block) ?: if (theirs && span > 1) "TA" else null
                    if (tag != null) {
                        ScheduleCardTag(tag, ink)
                        Spacer(Modifier.height(4.dp))
                    }
                    Text(block.course.name, fontSize = if (span == 1) 13.sp else 16.sp, fontWeight = FontWeight.Medium,
                        color = ink, maxLines = if (span == 1) 1 else 3, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.height(4.dp))
                    Text(meta.ifEmpty { "地点待确认" }, fontSize = 11.sp, color = ink.copy(alpha = 0.82f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (span > 1) {
                        Text(if (block.course.customTime != null) store.timeRange(block.block)
                            else "${ScheduleStyleTime.slotText(block.startSlot, block.endSlot)} · ${store.timeRange(block.startSlot, block.endSlot)}",
                            fontSize = 11.sp, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            if (nowY != null) ScheduleNowLine(Modifier.offset(y = nowY.dp - 3.5.dp).fillMaxWidth())
        }
    }
}

@Composable
private fun LoadingCard(bridgeReady: Boolean) {
    val colors = LocalScheduleColors.current
    Column(
        Modifier.fillMaxWidth().heightIn(min = 260.dp).clip(RoundedCornerShape(16.dp)).background(colors.surface).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        CircularProgressIndicator(Modifier.size(30.dp), strokeWidth = 3.dp)
        Spacer(Modifier.height(14.dp))
        Text("正在加载课表", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = colors.text)
        Spacer(Modifier.height(6.dp))
        Text(if (bridgeReady) "正在从教务服务读取最新安排" else "正在恢复登录状态与课表服务",
            fontSize = 13.sp, color = colors.secondary, textAlign = TextAlign.Center)
    }
}

@Composable
private fun StateCard(title: String, message: String, action: String, onAction: () -> Unit) {
    val colors = LocalScheduleColors.current
    Column(
        Modifier.fillMaxWidth().heightIn(min = 220.dp).clip(RoundedCornerShape(16.dp)).background(colors.surface).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(title, fontSize = 17.sp, fontWeight = FontWeight.Medium, color = colors.text)
        Spacer(Modifier.height(8.dp))
        Text(message, fontSize = 13.sp, color = colors.secondary, textAlign = TextAlign.Center)
        if (action.isNotEmpty()) {
            Spacer(Modifier.height(14.dp))
            Button(onClick = onAction) { Text(action) }
        }
    }
}

internal fun courseAccessibility(block: CourseBlock): String =
    WEEKDAY_LABELS[block.day - 1] + "，" + block.course.name + "，第" + block.startSlot + "至" + block.endSlot + "节，" +
        ScheduleStyleTime.location(block.course.location).orEmpty()

/** A frosted plate colour while a background photo is shown, else null (see [ScheduleSurface]). */
internal val LocalScheduleGlass = staticCompositionLocalOf<Color?> { null }

/** New homework for [course]: due at the course's next meeting after [after], else undated (iOS `homeworkDraft`). */
internal fun homeworkDraft(store: ScheduleStore, course: String, after: String): cn.lizmt.cpuweb.schedule.agenda.AgendaItem {
    val name = course.trim()
    val next = store.completeSnapshot()?.let(ScheduleMeetings::make).orEmpty()
        .filter { it.course.name.trim() == name && it.date > after }
        .minWithOrNull(compareBy({ it.date }, { it.start }))
    return cn.lizmt.cpuweb.schedule.agenda.AgendaRules.homeworkDraft("", name, next?.date.orEmpty(), next?.start.orEmpty())
}

/**
 * The 日程 of [day] with 教务's exams still ahead merged in as read-only items, unless the
 * user added that exam as a 日程 of their own (from the Web's 考试 tab or 加入日程 here).
 */
internal fun agendaWithExams(activity: MainActivity, day: java.time.LocalDate): List<cn.lizmt.cpuweb.schedule.agenda.AgendaOccurrence> {
    val own = activity.agenda.on(day)
    val exams = activity.exams.agendaItems(activity.agenda.items).filter { it.occursOn(day) }
        .map { cn.lizmt.cpuweb.schedule.agenda.AgendaOccurrence(it, day) }
    if (exams.isEmpty()) return own
    return (own + exams).sortedWith(compareBy({ it.item.timed }, { it.item.start }, { it.item.createdAt }))
}
