package cn.lizmt.cpuweb.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.AddCircle
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import cn.lizmt.cpuweb.schedule.agenda.AgendaOccurrence

/** One line of a day's 当天安排: a class or a 日程. */
internal sealed interface MonthDayEntry {
    data class Course(val block: PlacedBlock, val start: String, val end: String) : MonthDayEntry
    data class Agenda(val entry: AgendaOccurrence) : MonthDayEntry
}

/** The courses of [date] (the partner's merged in) in the order they run. */
private fun monthDayCourses(store: ScheduleStore, date: String, couple: CoupleLayer?): Pair<List<PlacedBlock>, String?> {
    val week = store.calendar?.weeks?.firstOrNull { date in it.days }
    val day = week?.days?.indexOf(date)?.plus(1)
    val weekValue = week?.week?.toString()
    val own = if (weekValue != null && day != null) store.placedBlocksForDay(day, weekValue) else emptyList()
    return (couple?.merge(own, date) ?: own).sortedWith(compareBy({ it.startSlot }, { it.lane })) to weekValue
}

/**
 * The day in the order it runs, as iOS 4.22 (NapTable) lists it: classes and timed 日程
 * by when they start (a class first at the same minute), then 日程 without a time.
 */
internal fun monthDayEntries(store: ScheduleStore, date: String, couple: CoupleLayer?, agenda: List<AgendaOccurrence>): List<MonthDayEntry> {
    val (courses, _) = monthDayCourses(store, date, couple)
    val timed = mutableListOf<Triple<Int, Int, MonthDayEntry>>()
    courses.forEach { block ->
        val partner = block.owner == CoupleOwner.Partner
        val source = if (partner) couple?.partnerStore ?: store else store
        val start = block.course.customTime?.first ?: source.periodTime(block.startSlot).startTime
        val end = block.course.customTime?.second ?: source.periodTime(block.endSlot).endTime
        timed += Triple(ScheduleStyleTime.clockMinutes(start) ?: 0, 0, MonthDayEntry.Course(block, start, end))
    }
    val untimed = mutableListOf<MonthDayEntry>()
    agenda.forEach { entry ->
        val minute = ScheduleStyleTime.clockMinutes(entry.item.start)
        if (minute != null) timed += Triple(minute, 1, MonthDayEntry.Agenda(entry)) else untimed += MonthDayEntry.Agenda(entry)
    }
    return timed.withIndex().sortedWith(compareBy({ it.value.first }, { it.value.second }, { it.index })).map { it.value.third } + untimed
}

/** Lines the month's 当天安排 shows before 「共 N 项」 opens the whole day. */
internal const val MONTH_DAY_ROWS = 4
private val MonthDayRowHeight = 58.dp
private val MonthDayRowGap = 8.dp

/**
 * 当天安排 under the month (iOS 4.22): the first four lines of the chosen day in the
 * order it runs (today only what has not ended yet), at a fixed height so the month
 * does not jump from day to day; 「共 N 项」 opens the whole day.
 */
@Composable
internal fun MonthDayPanel(
    store: ScheduleStore,
    date: String,
    couple: CoupleLayer?,
    canAddAgenda: Boolean,
    onCourse: (PlacedBlock, String) -> Unit,
    onOpenDay: (String) -> Unit,
    onAddAgenda: (String) -> Unit,
    /** 「共 N 项」: the whole day in a sheet. */
    onWholeDay: (String) -> Unit = onOpenDay,
    nowMinute: Int = ScheduleStyleTime.minutesNow(),
) {
    val colors = LocalScheduleColors.current
    val scope = LocalScheduleStyle.current
    val week = store.calendar?.weeks?.firstOrNull { date in it.days }
    val weekValue = week?.week?.toString()
    val agenda = LocalScheduleAgenda.current
    val all = monthDayEntries(store, date, couple, if (canAddAgenda) agenda?.on(date).orEmpty() else emptyList())
    // Today lists only what is still to come; the sheet has the whole day.
    val today = date == ScheduleStore.todayKey()
    val shown = if (!today) all else all.filter { entry ->
        when (entry) {
            is MonthDayEntry.Course -> (ScheduleStyleTime.clockMinutes(entry.end) ?: 0) > nowMinute
            is MonthDayEntry.Agenda -> !entry.entry.done
        }
    }
    val adjustment = store.calendar?.adjustments?.firstOrNull { it.date == date }
    val glass = LocalScheduleGlass.current
    val container = if (scope.style == ScheduleVisualStyle.Classic) {
        Modifier.clip(RoundedCornerShape(18.dp)).background(glass ?: colors.surface)
    } else Modifier.scheduleSurface(18.dp, panel = true)
    Column(Modifier.fillMaxWidth().then(container).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(OccurrenceRules.dateText(date), fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = colors.text)
            if (week != null) {
                Spacer(Modifier.width(8.dp))
                Text("第 ${week.week} 周", fontSize = 13.sp, color = colors.secondary)
            }
            if (adjustment != null) {
                Spacer(Modifier.width(6.dp))
                ScheduleAdjustmentMark(adjustment.kind)
            }
            Spacer(Modifier.weight(1f))
            if (all.isNotEmpty() || week != null) {
                Row(
                    Modifier.clip(CircleShape).clickable { if (all.isNotEmpty()) onWholeDay(date) else onOpenDay(date) }
                        .padding(start = 8.dp, top = 2.dp, bottom = 2.dp)
                        .semantics(mergeDescendants = true) {
                            contentDescription = if (all.isNotEmpty()) "共 ${all.size} 项，查看当天完整安排" else "打开这一天的日视图"
                        },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(if (all.isNotEmpty()) "共 ${all.size} 项" else "日视图", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = scope.themeText)
                    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = null, tint = scope.themeText, modifier = Modifier.size(18.dp))
                }
            }
        }
        Column(
            Modifier.fillMaxWidth().height(MonthDayRowHeight * MONTH_DAY_ROWS + MonthDayRowGap * (MONTH_DAY_ROWS - 1)),
            verticalArrangement = Arrangement.spacedBy(MonthDayRowGap),
        ) {
            if (shown.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        when {
                            all.isNotEmpty() -> "今天的课都上完了"
                            adjustment?.kind == "off" -> "放假，没有课"
                            week == null -> "不在本学期内"
                            else -> "这天没有课"
                        },
                        fontSize = 14.sp, color = colors.secondary,
                    )
                }
            }
            shown.take(MONTH_DAY_ROWS).forEach { entry ->
                when (entry) {
                    is MonthDayEntry.Course -> MonthDayCourseRow(entry, couple, false, Modifier.height(MonthDayRowHeight)) {
                        onCourse(entry.block, weekValue ?: store.selectedWeek)
                    }
                    is MonthDayEntry.Agenda -> MonthDayAgendaRow(entry.entry, false, Modifier.height(MonthDayRowHeight))
                }
            }
        }
        if (agenda != null && canAddAgenda) {
            Row(
                Modifier.clip(CircleShape).clickable { onAddAgenda(date) }.padding(vertical = 2.dp, horizontal = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.AddCircle, contentDescription = null, tint = scope.themeText, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("添加日程", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = scope.themeText)
            }
        }
    }
}

/**
 * A class of 当天安排. Under the month its times stand in a column at the leading edge;
 * in the sheet of the whole day ([detailed]) the name leads and the times trail.
 */
@Composable
internal fun MonthDayCourseRow(entry: MonthDayEntry.Course, couple: CoupleLayer?, detailed: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val colors = LocalScheduleColors.current
    val scope = LocalScheduleStyle.current
    val block = entry.block
    val accent = Color(StyleCourseColor(block.course.name, scope.palette).accent(colors.dark))
    val partner = block.owner == CoupleOwner.Partner
    val cancelled = block.block.cancelled != null
    Row(
        modifier.fillMaxWidth().then(if (detailed) Modifier else Modifier.height(IntrinsicSize.Min)).cancelledFade(block)
            .clip(RoundedCornerShape(if (detailed) 16.dp else 12.dp))
            .background(accent.copy(alpha = if (colors.dark) 0.14f else 0.07f))
            .courseTap(block, onClick)
            .semantics { contentDescription = (if (partner) "TA 的课，" else "") + (occurrenceTag(block)?.let { "$it，" } ?: "") + courseAccessibility(block.block) }
            .padding(horizontal = if (detailed) 16.dp else 10.dp, vertical = if (detailed) 14.dp else 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (!detailed) {
            Column(Modifier.width(textWidth(46.dp)), horizontalAlignment = Alignment.End) {
                Text(entry.start, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = colors.text, maxLines = 1, softWrap = false)
                Text(entry.end, fontSize = 12.sp, color = colors.secondary, maxLines = 1, softWrap = false)
            }
            Spacer(Modifier.width(10.dp))
            Box(Modifier.width(4.dp).fillMaxHeight().clip(RoundedCornerShape(2.dp)).background(accent))
            Spacer(Modifier.width(10.dp))
        } else {
            Box(Modifier.width(4.dp).height(38.dp).clip(RoundedCornerShape(2.dp)).background(accent))
            Spacer(Modifier.width(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(block.course.name, fontSize = if (detailed) 16.sp else 15.sp, fontWeight = FontWeight.SemiBold, color = colors.text,
                    maxLines = if (detailed) 2 else 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
                    textDecoration = if (cancelled) TextDecoration.LineThrough else null)
                occurrenceTag(block)?.let {
                    Spacer(Modifier.width(6.dp))
                    ScheduleCardTag(it, colors.secondary)
                }
                if (partner) {
                    Spacer(Modifier.width(6.dp))
                    Text(couple?.partnerName?.ifEmpty { "TA" } ?: "TA", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = OverlayTeal)
                }
            }
            Text(
                listOfNotNull(
                    ScheduleStyleTime.location(block.course.location),
                    block.course.teacher?.trim()?.takeIf { detailed && it.isNotEmpty() },
                    OccurrenceRules.slotsText(block.startSlot, block.endSlot),
                ).joinToString(" · "),
                fontSize = 12.sp, color = colors.secondary, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
        if (detailed) {
            Spacer(Modifier.width(12.dp))
            Column(horizontalAlignment = Alignment.End) {
                Text(entry.start, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = colors.text, maxLines = 1, softWrap = false)
                Text(entry.end, fontSize = 12.sp, color = colors.secondary, maxLines = 1, softWrap = false)
            }
        }
    }
}

/**
 * A 日程 among the classes, in a dashed edge that tells it from one: the circle ticks it
 * off, the rest opens it. Under the month its times stand in the classes' time column; in
 * the whole day they trail, with what kind it is over the title.
 */
@Composable
internal fun MonthDayAgendaRow(entry: AgendaOccurrence, detailed: Boolean, modifier: Modifier = Modifier) {
    val agenda = LocalScheduleAgenda.current ?: return
    val colors = LocalScheduleColors.current
    val scope = LocalScheduleStyle.current
    val accent = scope.themeText
    val item = entry.item
    val exam = ExamRules.isExam(item.id)
    // An exam's title says 考试 already: it gives 教务's word for the exam instead.
    val kind = if (exam) item.note.trim().ifEmpty { "考试" } else if (item.kind == cn.lizmt.cpuweb.schedule.agenda.AgendaKind.Todo) "待办" else "日程"
    val shape = RoundedCornerShape(if (detailed) 16.dp else 14.dp)
    @Composable
    fun times(start: Int, end: Int) {
        Column(horizontalAlignment = Alignment.End) {
            Text(if (item.timed) item.start else "全天", fontSize = start.sp, fontWeight = FontWeight.SemiBold, color = colors.text, maxLines = 1, softWrap = false)
            if (item.timed && item.end.isNotEmpty()) Text(item.end, fontSize = end.sp, color = colors.secondary, maxLines = 1, softWrap = false)
        }
    }
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        if (!detailed) {
            Box(Modifier.width(textWidth(46.dp)), contentAlignment = Alignment.CenterEnd) { times(14, 11) }
            Spacer(Modifier.width(10.dp))
        }
        Row(
            Modifier.weight(1f).then(if (detailed) Modifier else Modifier.fillMaxHeight()).alpha(if (entry.done) 0.55f else 1f).clip(shape)
                .background(accent.copy(alpha = if (colors.dark) 0.16f else 0.08f))
                .drawBehind {
                    val stroke = 1.dp.toPx()
                    drawRoundRect(
                        accent.copy(alpha = 0.45f), topLeft = Offset(stroke / 2, stroke / 2), size = Size(size.width - stroke, size.height - stroke),
                        cornerRadius = CornerRadius((if (detailed) 16.dp else 14.dp).toPx()),
                        style = Stroke(stroke, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 2.dp.toPx()))),
                    )
                }
                .padding(horizontal = if (detailed) 12.dp else 8.dp, vertical = if (detailed) 12.dp else 0.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (exam) Icon(
                Icons.AutoMirrored.Outlined.Assignment, contentDescription = null, tint = accent, modifier = Modifier.size(28.dp).padding(4.dp),
            ) else Icon(
                if (entry.done) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                contentDescription = if (entry.done) "${item.title}，已完成" else "完成${item.title}",
                tint = accent,
                modifier = Modifier.size(28.dp).clip(CircleShape).clickable { agenda.onToggle(entry) }.padding(3.dp),
            )
            Spacer(Modifier.width(if (detailed) 8.dp else 4.dp))
            Row(
                Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).clickable { agenda.onOpen(item) }
                    .semantics(mergeDescendants = true) {
                        contentDescription = listOf(kind, if (item.timed) item.start else "全天", item.title, item.location).filter { it.isNotBlank() }.joinToString("，")
                    }
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    if (detailed) Text(kind, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = accent)
                    Text(item.title, fontSize = if (detailed) 16.sp else 14.sp, fontWeight = FontWeight.SemiBold, color = colors.text,
                        maxLines = if (detailed) 2 else 1, overflow = TextOverflow.Ellipsis,
                        textDecoration = if (entry.done) TextDecoration.LineThrough else null)
                    if (!detailed) Text(listOf(kind, item.location.trim()).filter { it.isNotEmpty() }.joinToString(" · "),
                        fontSize = 11.sp, color = colors.secondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (detailed) {
                    Spacer(Modifier.width(12.dp))
                    times(15, 12)
                }
            }
        }
    }
}

/**
 * The whole of one day, opened from 「共 N 项」 under the month (iOS 4.22): the date as a
 * title with 日视图 beside it, then every class and 日程 in the order the day runs.
 */
@Composable
internal fun MonthDaySheet(
    store: ScheduleStore,
    date: String,
    couple: CoupleLayer?,
    canAddAgenda: Boolean,
    onCourse: (PlacedBlock, String) -> Unit,
    onOpenDay: ((String) -> Unit)?,
    onAddAgenda: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LocalScheduleColors.current
    val scope = LocalScheduleStyle.current
    val agenda = LocalScheduleAgenda.current
    val week = store.calendar?.weeks?.firstOrNull { date in it.days }
    val entries = monthDayEntries(store, date, couple, if (canAddAgenda) agenda?.on(date).orEmpty() else emptyList())
    val adjustment = store.calendar?.adjustments?.firstOrNull { it.date == date }
    val subtitle = listOfNotNull(
        week?.let { "第 ${it.week} 周" },
        ChineseCalendarInfo.info(date)?.displayLabel()?.takeIf { it.isNotBlank() },
        adjustment?.let { if (it.kind == "off") "放假" else "调休补班" },
    ).joinToString(" · ")
    ScheduleSheetContainer(onDismiss) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Text(OccurrenceRules.dateText(date), fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, fontFamily = scope.fontFamily,
                    color = colors.text)
                if (subtitle.isNotEmpty()) Text(subtitle, fontSize = 14.sp, color = colors.secondary, modifier = Modifier.padding(top = 2.dp))
            }
            if (onOpenDay != null && week != null) {
                Text(
                    "日视图", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = scope.themeText,
                    modifier = Modifier.clip(CircleShape).background(scope.themeText.copy(alpha = if (colors.dark) 0.2f else 0.1f))
                        .clickable { onDismiss(); onOpenDay(date) }.semantics { contentDescription = "在日视图中打开" }
                        .padding(horizontal = 14.dp, vertical = 7.dp),
                )
            }
        }
        Spacer(Modifier.height(16.dp))
        if (entries.isEmpty()) {
            Text(
                when {
                    adjustment?.kind == "off" -> "放假，没有课"
                    week == null -> "不在本学期内"
                    else -> "这天没有课"
                },
                fontSize = 15.sp, color = colors.secondary, modifier = Modifier.padding(vertical = 12.dp),
            )
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            entries.forEach { entry ->
                when (entry) {
                    is MonthDayEntry.Course -> MonthDayCourseRow(entry, couple, true) {
                        onDismiss()
                        onCourse(entry.block, week?.week?.toString() ?: store.selectedWeek)
                    }
                    is MonthDayEntry.Agenda -> MonthDayAgendaRow(entry.entry, true)
                }
            }
        }
        if (agenda != null && canAddAgenda) {
            Spacer(Modifier.height(12.dp))
            Row(
                Modifier.clip(CircleShape).clickable { onDismiss(); onAddAgenda(date) }.heightIn(min = 36.dp).padding(horizontal = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.AddCircle, contentDescription = null, tint = scope.themeText, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("添加日程", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = scope.themeText)
            }
        }
    }
}
