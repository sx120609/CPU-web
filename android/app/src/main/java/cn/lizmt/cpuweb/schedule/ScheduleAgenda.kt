package cn.lizmt.cpuweb.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.lizmt.cpuweb.schedule.agenda.AgendaItem
import cn.lizmt.cpuweb.schedule.agenda.AgendaKind
import cn.lizmt.cpuweb.schedule.agenda.AgendaOccurrence
import java.time.LocalDate
import kotlin.math.min

/**
 * The user's own events and to-dos inside the timetable (ported from 药大拾间
 * NEXT). Only the user's own timetable provides it; shared timetables and style
 * thumbnails go without. [occurrences] answers for one day, from [AgendaRemote].
 */
internal class ScheduleAgendaLayer(
    private val occurrences: (LocalDate) -> List<AgendaOccurrence>,
    val onOpen: (AgendaItem) -> Unit,
    val onToggle: (AgendaOccurrence) -> Unit,
) {
    /** Everything on a `yyyy-MM-dd` day, all-day first; nothing for a column without a date. */
    fun on(date: String): List<AgendaOccurrence> = AgendaItem.parseDate(date)?.let(occurrences).orEmpty()
}

internal val LocalScheduleAgenda = staticCompositionLocalOf<ScheduleAgendaLayer?> { null }

/** Items placed at a time, the ones a grid column draws. */
private fun timed(occurrences: List<AgendaOccurrence>) = occurrences.filter { it.item.timed }

/** How long an item without an end takes up on the grid, so it can be read and tapped. */
private const val UNTIMED_SPAN_MINUTES = 45

/**
 * Where a clock time falls down a grid of `rowHeight` periods `gap` apart: inside a
 * period in proportion to it, in a break across the gap, and clamped to the grid
 * before the first and after the last period.
 */
internal fun agendaOffset(minutes: Int, periods: List<SchedulePeriod>, rowHeight: Float, gap: Float): Float {
    val step = rowHeight + gap
    var previousEnd: Int? = null
    periods.forEachIndexed { index, period ->
        val start = ScheduleStyleTime.clockMinutes(period.startTime) ?: return 0f
        val end = ScheduleStyleTime.clockMinutes(period.endTime) ?: return 0f
        if (minutes < start) {
            if (index == 0) return 0f
            val breakStart = previousEnd ?: start
            val length = (start - breakStart).coerceAtLeast(1)
            return index * step - gap + gap * (minutes - breakStart).coerceIn(0, length) / length
        }
        if (minutes <= end) return index * step + rowHeight * (minutes - start) / (end - start).coerceAtLeast(1)
        previousEnd = end
    }
    return (periods.size * step - gap).coerceAtLeast(0f)
}


/**
 * The day's timed items over one week column. An item clear of classes spans
 * the column; one that overlaps a class keeps to the right edge so the class
 * stays readable beside it.
 */
@Composable
internal fun AgendaColumnChips(date: String, blocks: List<PlacedBlock>, periods: List<SchedulePeriod>, columnWidth: Dp, rowHeight: Float, gap: Float) {
    val layer = LocalScheduleAgenda.current ?: return
    val items = timed(layer.on(date))
    if (items.isEmpty()) return
    val scope = LocalScheduleStyle.current
    // Where each course is drawn, as the Web grid decides: an item pinned onto a class
    // (one before the first period, say) keeps beside it too.
    val courses = blocks.map { (it.startSlot - 1) * (rowHeight + gap) to it.endSlot * (rowHeight + gap) - gap }
    val bottom = (periods.size * (rowHeight + gap) - gap).coerceAtLeast(0f)
    items.forEach { occurrence ->
        val item = occurrence.item
        val start = AgendaItem.parseTime(item.start)?.let { it.hour * 60 + it.minute } ?: return@forEach
        val end = AgendaItem.parseTime(item.end)?.let { it.hour * 60 + it.minute }?.takeIf { it > start } ?: (start + UNTIMED_SPAN_MINUTES)
        val top = agendaOffset(start, periods, rowHeight, gap)
        val height = (agendaOffset(end, periods, rowHeight, gap) - top).coerceAtLeast(20f).coerceAtMost((bottom - top).coerceAtLeast(20f))
        val beside = courses.any { (from, to) -> from < top + height && top < to }
        if (beside) {
            // At the same time as a class: a thin bar on the class's right border, so its name is
            // never covered. The class's quick look and the day view list the item.
            val ink = if (scope.style == ScheduleVisualStyle.Paper || scope.style == ScheduleVisualStyle.Board) scope.ink else scope.themeText
            Box(
                Modifier.offset(x = columnWidth - AgendaBarWidth - 0.5.dp, y = top.dp).width(AgendaBarWidth).height(height.dp)
                    .clickable { layer.onOpen(item) }
                    .semantics { contentDescription = "日程，${item.start}，${item.title}" + (if (occurrence.done) "，已完成" else "") }
                    .padding(vertical = 3.dp).clip(CircleShape).background(ink.copy(alpha = if (occurrence.done) 0.3f else 0.75f)),
            )
            return@forEach
        }
        val width = columnWidth - 2.dp
        val x = 1.dp
        // The style's typeface, corners, ink and alignment, as its classes have; the dashed
        // outline tells an item from a class.
        val style = scope.style
        val ink = if (style == ScheduleVisualStyle.Paper || style == ScheduleVisualStyle.Board) scope.ink else scope.themeText
        Box(
            Modifier.offset(x = x, y = top.dp).width(width).height(height.dp).agendaChip(occurrence.done)
                .clickable { layer.onOpen(item) }
                .semantics { contentDescription = "日程，${item.title}，${item.start}" + (if (item.end.isNotEmpty()) " 至 ${item.end}" else "") + (if (occurrence.done) "，已完成" else "") }
                .padding(horizontal = 3.dp, vertical = 2.dp),
            contentAlignment = if (style.centered) Alignment.TopCenter else Alignment.TopStart,
        ) {
            Text(
                (if (occurrence.done) "✓ " else "") + item.title,
                fontSize = 9.sp, lineHeight = 11.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, fontFamily = scope.textFamily,
                color = ink, textAlign = if (style.centered) TextAlign.Center else TextAlign.Start,
                maxLines = (height / 11f).toInt().coerceAtLeast(1), overflow = TextOverflow.Ellipsis,
                textDecoration = if (occurrence.done) TextDecoration.LineThrough else null,
            )
        }
    }
}

/** The width of the bar an item at the same time as a class is drawn as. */
internal val AgendaBarWidth = 4.dp

/** The rules of 日程 around a class, free of Compose so they run in a unit test. */
object AgendaCourseRules {
    /**
     * The 日程 of one meeting: on its date ([entries] are that day's), at its
     * time (from [start] to [end], minutes) or naming the course.
     */
    fun related(entries: List<AgendaOccurrence>, courseName: String, start: Int?, end: Int?): List<AgendaOccurrence> {
        val name = courseName.trim()
        return entries.filter { entry ->
            val item = entry.item
            if (name.length >= 2 && (item.title.contains(name) || item.note.contains(name))) return@filter true
            val begins = ScheduleStyleTime.clockMinutes(item.start) ?: return@filter false
            val ends = ScheduleStyleTime.clockMinutes(item.end) ?: begins
            start != null && end != null && begins < end && ends >= start
        }
    }
}

/** All-day items shown in a week column before the rest fold into "+N". */
private const val ALL_DAY_VISIBLE = 2
private val AllDayChipHeight = 28.dp
private val AllDayMoreHeight = 16.dp
private val AllDayGap = 3.dp

/** A day's all-day items and to-dos without a time, open ones first. */
private fun ScheduleAgendaLayer.allDay(date: String) = on(date).filter { !it.item.timed }.sortedBy { it.done }

/** How many of [count] items a column draws as chips: all of up to three, else two and "+N". */
private fun allDayShown(count: Int) = if (count <= ALL_DAY_VISIBLE + 1) count else ALL_DAY_VISIBLE

/**
 * The height of a week's 全天 row, under the date headers, as tall as its
 * fullest day; nothing when no day has an all-day item.
 */
@Composable
internal fun agendaAllDayHeight(dates: List<String>): Dp {
    val layer = LocalScheduleAgenda.current ?: return 0.dp
    val tallest = dates.maxOfOrNull { date ->
        val count = layer.allDay(date).size
        val shown = allDayShown(count)
        val chips = AllDayChipHeight * shown + AllDayGap * (shown - 1).coerceAtLeast(0)
        if (count > shown) chips + AllDayGap + AllDayMoreHeight else chips
    } ?: 0.dp
    return if (tallest > 0.dp) tallest + AllDayGap * 2 else 0.dp
}

/** One day of the 全天 row: dashed chips like the timed items, and "+N" opening the day view. */
@Composable
internal fun AgendaAllDayCell(date: String, modifier: Modifier, onMore: () -> Unit) {
    val layer = LocalScheduleAgenda.current
    val items = layer?.allDay(date).orEmpty()
    if (layer == null || items.isEmpty()) {
        Box(modifier)
        return
    }
    val scope = LocalScheduleStyle.current
    val style = scope.style
    val ink = if (style == ScheduleVisualStyle.Paper || style == ScheduleVisualStyle.Board) scope.ink else scope.themeText
    val shown = items.take(allDayShown(items.size))
    Column(modifier.padding(vertical = AllDayGap), verticalArrangement = Arrangement.spacedBy(AllDayGap)) {
        shown.forEach { occurrence ->
            val item = occurrence.item
            Box(
                Modifier.fillMaxWidth().height(AllDayChipHeight).agendaChip(occurrence.done)
                    .clickable { layer.onOpen(item) }
                    .semantics { contentDescription = "全天日程，${item.title}" + (if (occurrence.done) "，已完成" else "") }
                    .padding(horizontal = 3.dp, vertical = 2.dp),
                contentAlignment = if (style.centered) Alignment.Center else Alignment.CenterStart,
            ) {
                Text(
                    (if (occurrence.done) "✓ " else "") + item.title,
                    fontSize = 9.sp, lineHeight = 11.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, fontFamily = scope.textFamily,
                    color = ink, textAlign = if (style.centered) TextAlign.Center else TextAlign.Start,
                    maxLines = 2, overflow = TextOverflow.Ellipsis,
                    textDecoration = if (occurrence.done) TextDecoration.LineThrough else null,
                )
            }
        }
        if (shown.size < items.size) {
            Box(
                Modifier.fillMaxWidth().height(AllDayMoreHeight).clip(RoundedCornerShape(5.dp)).clickable(onClick = onMore)
                    .semantics { contentDescription = "还有 ${items.size - shown.size} 项全天日程，查看当天" },
                contentAlignment = Alignment.Center,
            ) {
                Text("+${items.size - shown.size}", fontSize = 10.sp, lineHeight = 12.sp, letterSpacing = 0.sp,
                    fontWeight = FontWeight.SemiBold, color = scope.meta, maxLines = 1)
            }
        }
    }
}

/** The 全天 label on a week grid's period axis. */
@Composable
internal fun AgendaAllDayAxis(modifier: Modifier, color: Color) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Text("全天", fontSize = 10.sp, lineHeight = 12.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = color, maxLines = 1)
    }
}

/**
 * An item's chip in the style's corners and wash, with the dashed outline that
 * tells it from a class; faded when done.
 */
@Composable
private fun Modifier.agendaChip(done: Boolean): Modifier {
    val scope = LocalScheduleStyle.current
    val colors = LocalScheduleColors.current
    val style = scope.style
    val radius = min(style.cornerRadius, 6f).dp
    val ink = if (style == ScheduleVisualStyle.Paper || style == ScheduleVisualStyle.Board) scope.ink else scope.themeText
    return alpha(if (done) 0.55f else 1f)
        .clip(RoundedCornerShape(radius)).background(scope.canvas ?: colors.surface)
        // The board's classes have no fill, and paper's only a faint wash.
        .background(when (style.course) {
            StyleCourse.Departure -> Color.Transparent
            StyleCourse.Ink -> scope.themeTint(if (scope.dark) 0.16f else 0.09f)
            else -> scope.themeTint(if (scope.dark) 0.32f else 0.18f)
        })
        .drawBehind {
            val stroke = 1.dp.toPx()
            drawRoundRect(
                ink.copy(alpha = 0.6f), topLeft = Offset(stroke / 2, stroke / 2), size = Size(size.width - stroke, size.height - stroke),
                cornerRadius = CornerRadius((radius.toPx() - stroke / 2).coerceAtLeast(0f)),
                style = Stroke(stroke, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 2.dp.toPx()))),
            )
        }
}

/** A dot for a day that has all-day items or to-dos without a time, for a day strip's header. */
@Composable
internal fun AgendaHeaderDot(date: String, modifier: Modifier) {
    val layer = LocalScheduleAgenda.current ?: return
    if (layer.on(date).none { !it.item.timed && !it.done }) return
    Box(modifier.size(5.dp).clip(CircleShape).background(LocalScheduleStyle.current.themeFill))
}

/**
 * The day view's list of the user's own items, above the classes in every
 * style: the time (or 全天), a check, the title and the place.
 */
@Composable
internal fun AgendaDayStrip(date: String) {
    val layer = LocalScheduleAgenda.current ?: return
    val items = layer.on(date)
    if (items.isEmpty()) return
    val scope = LocalScheduleStyle.current
    Column(Modifier.fillMaxWidth().padding(bottom = 10.dp).scheduleSurface(14.dp, card = true).padding(vertical = 4.dp)) {
        Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("日程", fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.SemiBold, color = scope.meta, modifier = Modifier.weight(1f))
            Text("${items.size} 项", fontSize = 11.sp, lineHeight = 14.sp, color = scope.meta)
        }
        items.forEach { occurrence ->
            val item = occurrence.item
            Row(
                Modifier.fillMaxWidth().clickable { layer.onOpen(item) }.heightIn(min = 38.dp).padding(horizontal = 12.dp, vertical = 4.dp)
                    .alpha(if (occurrence.done) 0.55f else 1f),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    if (!item.timed) "全天" else if (item.end.isNotEmpty()) "${item.start}–${item.end}" else item.start,
                    fontSize = 12.sp, lineHeight = 15.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = scope.themeText,
                    modifier = Modifier.width(textWidth(84.dp)), maxLines = 1, softWrap = false,
                )
                run {
                    Box(
                        Modifier.size(28.dp).clip(CircleShape).clickable { layer.onToggle(occurrence) }
                            .semantics { contentDescription = if (occurrence.done) "标为未完成" else "标为完成" },
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            Modifier.size(16.dp).clip(CircleShape)
                                .then(if (occurrence.done) Modifier.background(scope.themeFill) else Modifier.border(1.5.dp, scope.meta, CircleShape)),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (occurrence.done) Icon(Icons.Rounded.Check, contentDescription = null, tint = scope.onFill, modifier = Modifier.size(11.dp))
                        }
                    }
                    Spacer(Modifier.width(4.dp))
                }
                Text(
                    item.title, fontSize = 14.sp, lineHeight = 18.sp, letterSpacing = 0.sp, color = scope.ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    textDecoration = if (occurrence.done) TextDecoration.LineThrough else null, modifier = Modifier.weight(1f),
                )
                if (item.location.isNotBlank()) {
                    Spacer(Modifier.width(8.dp))
                    Text(item.location, fontSize = 12.sp, lineHeight = 15.sp, letterSpacing = 0.sp, color = scope.meta, maxLines = 1,
                        overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 110.dp))
                }
            }
        }
    }
}
