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
import androidx.compose.material.icons.automirrored.outlined.Assignment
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
import cn.lizmt.cpuweb.schedule.agenda.AgendaRules
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.automirrored.rounded.EventNote
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
 * The day's timed items over one week column, placed as iOS 4.22 (NapTable) does
 * ([AgendaRules.chips]): an item that starts during a class is a count on that class's
 * card, so the class stays readable; the rest are cards in the free time between the
 * classes that never cover one. Cards that cover each other too much share one cell,
 * which opens a list. Ticked items leave the grid (the day list and the month keep them).
 */
@Composable
internal fun AgendaColumnChips(date: String, blocks: List<PlacedBlock>, periods: List<SchedulePeriod>, columnWidth: Dp, rowHeight: Float, gap: Float) {
    val layer = LocalScheduleAgenda.current ?: return
    val items = timed(layer.on(date))
    if (items.isEmpty()) return
    val rows = agendaRows(periods)
    val chips = AgendaRules.chips(items, rows, rowHeight, gap, blocks.map { it.startSlot..it.endSlot })
    if (chips.isEmpty()) return
    var group by remember { mutableStateOf<List<AgendaOccurrence>?>(null) }
    fun open(entries: List<AgendaOccurrence>) {
        if (entries.size == 1) layer.onOpen(entries[0].item) else group = entries
    }
    val step = rowHeight + gap
    AgendaRules.attached(chips).forEach { (index, entries) ->
        val block = blocks.getOrNull(index) ?: return@forEach
        val laneWidth = columnWidth / block.lanes
        val bottom = block.endSlot * step - gap
        AgendaCourseBadge(
            entries.size,
            Modifier.offset(x = laneWidth * (block.lane + 1) - AgendaBadgeWidth - 2.dp, y = bottom.dp - AgendaBadgeHeight - 2.dp),
        ) { open(entries) }
    }
    val wide = columnWidth >= 80.dp
    chips.filter { !it.beside }.forEach { chip -> AgendaWeekCard(chip, rows, columnWidth, wide) { open(chip.entries) } }
    group?.let { entries -> AgendaGroupDialog(entries, layer) { group = null } }
}

/** The classes of a column (indices into [blocks]) with a count of 日程 at their foot; their text stays above it by [AgendaBadgeSpace]. */
@Composable
internal fun agendaBadgedCourses(date: String, blocks: List<PlacedBlock>, periods: List<SchedulePeriod>, rowHeight: Float, gap: Float): Set<Int> {
    val layer = LocalScheduleAgenda.current ?: return emptySet()
    val items = if (date.isEmpty()) emptyList() else timed(layer.on(date))
    if (items.isEmpty()) return emptySet()
    return AgendaRules.attached(AgendaRules.chips(items, agendaRows(periods), rowHeight, gap, blocks.map { it.startSlot..it.endSlot })).keys
}

internal fun agendaRows(periods: List<SchedulePeriod>): List<AgendaRules.Row> = periods.mapNotNull { period ->
    val start = ScheduleStyleTime.clockMinutes(period.startTime) ?: return@mapNotNull null
    val end = ScheduleStyleTime.clockMinutes(period.endTime) ?: return@mapNotNull null
    AgendaRules.Row(start, end)
}

private val AgendaBadgeWidth = 22.dp
private val AgendaBadgeHeight = 13.dp
internal val AgendaBadgeSpace = AgendaBadgeHeight + 1.dp

/** 「日程图标＋条数」 at the foot of a class that has items starting during it. */
@Composable
private fun AgendaCourseBadge(count: Int, modifier: Modifier, onClick: () -> Unit) {
    val scope = LocalScheduleStyle.current
    val ink = if (scope.style == ScheduleVisualStyle.Paper || scope.style == ScheduleVisualStyle.Board) scope.ink else scope.themeText
    Row(
        modifier.width(AgendaBadgeWidth).height(AgendaBadgeHeight).clip(CircleShape)
            .background(scope.canvas ?: LocalScheduleColors.current.surface)
            .background(ink.copy(alpha = 0.14f))
            .clickable(onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "同时有 $count 条日程" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(Icons.AutoMirrored.Rounded.EventNote, contentDescription = null, tint = ink, modifier = Modifier.size(9.dp))
        Spacer(Modifier.width(1.dp))
        Text("$count", fontSize = 8.sp, lineHeight = 9.sp, letterSpacing = 0.sp, fontWeight = FontWeight.Bold, color = ink, maxLines = 1)
    }
}

/**
 * One card in free time: its time on the first line, then as much of the title as the card has room for.
 * Minimal and grid draw a folded sticky note (minimal folds the bottom corner, grid the
 * top one, with an edge); the other styles a dashed frame. A merged cell reads
 * 「N 条日程」 with a dot at the edge where each item starts.
 */
@Composable
private fun AgendaWeekCard(chip: AgendaRules.Chip, rows: List<AgendaRules.Row>, columnWidth: Dp, wide: Boolean, onClick: () -> Unit) {
    val scope = LocalScheduleStyle.current
    val colors = LocalScheduleColors.current
    val style = scope.style
    val ink = if (style == ScheduleVisualStyle.Paper || style == ScheduleVisualStyle.Board) scope.ink else scope.themeText
    val note = style == ScheduleVisualStyle.Minimal || style == ScheduleVisualStyle.Grid
    val merged = chip.entries.size > 1
    val first = chip.entries[0].item
    val width = columnWidth - 2.dp
    val height = chip.height.coerceAtLeast(12f).dp
    val shape = if (note) Modifier.agendaNote(style == ScheduleVisualStyle.Grid) else Modifier.agendaChip(false)
    Box(
        Modifier.offset(x = 1.dp, y = chip.y.dp).width(width).height(height)
            .then(if (note && merged) Modifier.drawBehind {
                // The next note peeks out behind, tilted down to the right.
                drawRoundRect(ink.copy(alpha = 0.22f), topLeft = Offset(2.dp.toPx(), 2.dp.toPx()), size = size,
                    cornerRadius = CornerRadius(4.dp.toPx()))
            } else Modifier)
            .then(shape)
            .clickable(onClick = onClick)
            .semantics {
                contentDescription = if (merged) "${chip.entries.size} 条日程，" + chip.entries.joinToString("，") { "${it.item.start} ${it.item.title}" }
                else "日程，${first.title}，${first.start}" + (if (first.end.isNotEmpty()) " 至 ${first.end}" else "")
            }
            // A note tall enough for more than two lines keeps its last one clear of the folded corner.
            .padding(start = 3.dp, end = if (merged && !note) 6.dp else 3.dp, top = 2.dp,
                bottom = if (style == ScheduleVisualStyle.Minimal && chip.height >= 48f) 7.dp else 2.dp),
        contentAlignment = if (style.centered) Alignment.TopCenter else Alignment.TopStart,
    ) {
        val align = if (style.centered) TextAlign.Center else TextAlign.Start
        Column(horizontalAlignment = if (style.centered) Alignment.CenterHorizontally else Alignment.Start) {
            Text(
                if (merged) "${chip.entries.size} 条日程" else AgendaRules.chipCaption(first, rows, wide),
                fontSize = 8.sp, lineHeight = 11.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, fontFamily = scope.textFamily,
                color = ink.copy(alpha = 0.8f), textAlign = align, maxLines = 1, overflow = TextOverflow.Clip, softWrap = false,
            )
            if (chip.height >= 24f) Text(
                if (merged) chip.entries.joinToString("、") { it.item.title } else first.title,
                fontSize = 9.sp, lineHeight = 11.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, fontFamily = scope.textFamily,
                color = if (style.course == StyleCourse.Departure) scope.ink else colors.text.takeIf { note } ?: ink,
                textAlign = align, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
            )
        }
    }
    if (merged && !note) {
        // Where each item of a merged cell really starts, on the cell's right edge.
        chip.marks.forEach { mark ->
            val y = (mark - chip.y).coerceIn(2f, chip.height - 6f)
            Box(Modifier.offset(x = width - 3.dp, y = (chip.y + y).dp).size(4.dp).clip(CircleShape).background(ink.copy(alpha = 0.8f)))
        }
    }
}

/** A sticky note: a wash of the theme with one corner folded over ([top] folds the top one and draws an edge). */
@Composable
private fun Modifier.agendaNote(top: Boolean): Modifier {
    val scope = LocalScheduleStyle.current
    val colors = LocalScheduleColors.current
    val fill = scope.themeTint(if (scope.dark) 0.30f else 0.16f)
    val fold = scope.themeTint(if (scope.dark) 0.55f else 0.36f)
    val base = scope.canvas ?: colors.surface
    val edge = scope.themeText.copy(alpha = 0.55f)
    return clip(RoundedCornerShape(4.dp)).drawBehind {
        val corner = 7.dp.toPx().coerceAtMost(size.minDimension / 2)
        drawRect(base)
        drawRect(fill)
        val path = androidx.compose.ui.graphics.Path()
        if (top) {
            path.moveTo(size.width - corner, 0f); path.lineTo(size.width, corner); path.lineTo(size.width - corner, corner); path.close()
            drawPath(androidx.compose.ui.graphics.Path().apply { moveTo(size.width - corner, 0f); lineTo(size.width, 0f); lineTo(size.width, corner); close() }, base)
        } else {
            path.moveTo(size.width - corner, size.height); path.lineTo(size.width, size.height - corner); path.lineTo(size.width - corner, size.height - corner); path.close()
            drawPath(androidx.compose.ui.graphics.Path().apply { moveTo(size.width - corner, size.height); lineTo(size.width, size.height); lineTo(size.width, size.height - corner); close() }, base)
        }
        drawPath(path, fold)
        if (top) {
            val stroke = 1.dp.toPx()
            drawRoundRect(edge, topLeft = Offset(stroke / 2, stroke / 2), size = Size(size.width - stroke, size.height - stroke),
                cornerRadius = CornerRadius(4.dp.toPx()), style = Stroke(stroke))
        }
    }
}

/** The items of a merged cell or a class's count, one row each: tick it off, or open it. */
@Composable
private fun AgendaGroupDialog(entries: List<AgendaOccurrence>, layer: ScheduleAgendaLayer, onDismiss: () -> Unit) {
    CpuAlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("${entries.size} 条日程") },
        text = {
            Column {
                entries.forEach { entry ->
                    val item = entry.item
                    Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (ExamRules.isExam(item.id)) Icon(
                            Icons.AutoMirrored.Outlined.Assignment, contentDescription = null, tint = LocalScheduleStyle.current.themeText,
                            modifier = Modifier.size(28.dp).padding(4.dp),
                        ) else Icon(
                            if (entry.done) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                            contentDescription = if (entry.done) "${item.title}，已完成" else "完成${item.title}",
                            tint = LocalScheduleStyle.current.themeText,
                            modifier = Modifier.size(28.dp).clip(CircleShape).clickable { layer.onToggle(entry); onDismiss() }.padding(3.dp),
                        )
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).clickable { onDismiss(); layer.onOpen(item) }.padding(vertical = 4.dp)) {
                            Text(item.title, fontSize = 15.sp, maxLines = 2, overflow = TextOverflow.Ellipsis,
                                textDecoration = if (entry.done) TextDecoration.LineThrough else null)
                            Text(
                                listOf(if (item.end.isNotEmpty()) "${item.start}–${item.end}" else item.start, item.location).filter { it.isNotBlank() }.joinToString(" · "),
                                fontSize = 12.sp, color = androidx.compose.material3.MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1,
                            )
                        }
                    }
                }
            }
        },
        confirmButton = { androidx.compose.material3.TextButton(onClick = onDismiss) { Text("关闭") } },
    )
}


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
                if (ExamRules.isExam(item.id)) {
                    Icon(Icons.AutoMirrored.Outlined.Assignment, contentDescription = "考试", tint = scope.themeText, modifier = Modifier.size(28.dp).padding(5.dp))
                    Spacer(Modifier.width(4.dp))
                } else run {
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
