package cn.lizmt.cpuweb.schedule.agenda

import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.temporal.ChronoUnit
import kotlin.math.max
import kotlin.math.min

/**
 * The rules of 日程 that iOS 4.22 took from NapTable (`NativeAgendaRules`), free of
 * Compose so they run in unit tests: what is still owed, homework written from a
 * class, how overdue reads, and where a timed item goes in a week column.
 */
object AgendaRules {
    /**
     * What is still to do: past items left unticked (oldest first), then the ones
     * without a day in the order they were added. A to-do is owed until it is ticked,
     * with a time or not (homework is due at a class's time and would otherwise drop
     * out the day after); an event of a day gone by is over unless it had no time.
     */
    fun openTodos(items: List<AgendaItem>, today: LocalDate): List<AgendaItem> {
        val candidates = items.filter { it.repeat == AgendaRepeat.None && !it.done }
        val overdue = candidates.filter { item ->
            (!item.timed || item.kind == AgendaKind.Todo) && AgendaItem.parseDate(item.date)?.isBefore(today) == true
        }.sortedWith(compareBy({ it.date }, { it.start }))
        return overdue + candidates.filter { !it.dated }.sortedBy { it.createdAt }
    }

    /** 作业 is a to-do titled with the course's name and a colon; nothing else ties it to the course. */
    fun homeworkTitle(course: String) = course.trim() + "："

    fun isHomework(item: AgendaItem, course: String): Boolean {
        val name = course.trim()
        return name.isNotEmpty() && item.kind == AgendaKind.Todo && (item.title.startsWith("$name：") || item.title.startsWith("$name:"))
    }

    /** The open homework of [course], due soonest first, undated last. */
    fun homework(items: List<AgendaItem>, course: String): List<AgendaItem> =
        items.filter { !it.done && it.repeat == AgendaRepeat.None && isHomework(it, course) }
            .sortedWith(compareBy({ it.date.ifEmpty { "9999" } }, { it.createdAt }))

    /** The homework of [course] already ticked off, newest due date first. */
    fun finishedHomework(items: List<AgendaItem>, course: String): List<AgendaItem> =
        items.filter { it.done && it.repeat == AgendaRepeat.None && isHomework(it, course) }
            .sortedWith(compareByDescending<AgendaItem> { it.date.ifEmpty { "0000" } }.thenByDescending { it.start }.thenByDescending { it.createdAt })

    /** New homework due when the course next meets ([due] at [start]), reminded the day before; undated without a next meeting. */
    fun homeworkDraft(id: String, course: String, due: String, start: String): AgendaItem {
        val dated = AgendaItem.parseDate(due) != null
        return AgendaItem(
            id = id, kind = AgendaKind.Todo, title = homeworkTitle(course),
            date = if (dated) due else "", start = if (dated && AgendaItem.parseTime(start) != null) start else "",
            remind = if (dated) 1440 else AgendaRemind.NONE,
        )
    }

    private fun moment(date: String, clock: String): LocalDateTime? {
        val day = AgendaItem.parseDate(date) ?: return null
        val time = AgendaItem.parseTime(clock) ?: return day.atStartOfDay()
        return day.atTime(time)
    }

    /** An open to-do past its due: its time, or the whole day without one. Events are never overdue. */
    fun isOverdue(item: AgendaItem, date: String, now: LocalDateTime): Boolean {
        if (item.kind != AgendaKind.Todo) return false
        val day = AgendaItem.parseDate(date) ?: return false
        if (item.timed) return moment(date, item.start)?.isBefore(now) == true
        return day.isBefore(now.toLocalDate())
    }

    /** 「逾期不足 1 小时」, whole hours, then whole days; calendar days without a time. Null when not overdue. */
    fun overdueText(item: AgendaItem, date: String, now: LocalDateTime): String? {
        if (!isOverdue(item, date, now)) return null
        if (item.timed) {
            val due = moment(date, item.start) ?: return null
            val elapsed = Duration.between(due, now).seconds
            return when {
                elapsed < 3_600 -> "逾期不足 1 小时"
                elapsed < 86_400 -> "逾期 ${elapsed / 3_600} 小时"
                else -> "逾期 ${elapsed / 86_400} 天"
            }
        }
        val days = ChronoUnit.DAYS.between(AgendaItem.parseDate(date), now.toLocalDate())
        return "逾期 ${max(1L, days)} 天"
    }

    /** 「还有 N 天」, 「还有 N 小时」, 「还有 N 分钟」, or how overdue / past it is; null for undated and all-day on its day. */
    fun remainingText(item: AgendaItem, date: String, now: LocalDateTime): String? {
        overdueText(item, date, now)?.let { return it }
        val day = AgendaItem.parseDate(date) ?: return null
        val today = now.toLocalDate()
        val ahead = ChronoUnit.DAYS.between(today, day)
        val at = if (item.timed) moment(date, item.start) else null
        if (at == null) return if (ahead > 0) "还有 $ahead 天" else null
        val seconds = Duration.between(now, at).seconds
        if (seconds >= 0 && ahead > 0) return "还有 $ahead 天"
        val magnitude = kotlin.math.abs(seconds)
        val amount = when {
            seconds <= -86_400 -> "${magnitude / 86_400} 天"
            magnitude >= 3_600 -> "${magnitude / 3_600} 小时"
            else -> "${max(1L, magnitude / 60)} 分钟"
        }
        return (if (seconds >= 0) "还有 " else "时间已过 ") + amount
    }

    private val WEEKDAYS = listOf("周一", "周二", "周三", "周四", "周五", "周六", "周日")

    /** 「今天 18:00」, 「明天 18:00」, 「10 月 23 日 周五 18:00」, 「2027 年 1 月 5 日 18:00」. */
    fun deadlineText(date: String, start: String, today: LocalDate): String {
        val day = AgendaItem.parseDate(date) ?: return ""
        val clock = if (AgendaItem.parseTime(start) != null) " $start" else ""
        return when (ChronoUnit.DAYS.between(today, day)) {
            0L -> "今天$clock"
            1L -> "明天$clock"
            else -> if (day.year == today.year) "${day.monthValue} 月 ${day.dayOfMonth} 日 ${WEEKDAYS[day.dayOfWeek.value - 1]}$clock"
            else "${day.year} 年 ${day.monthValue} 月 ${day.dayOfMonth} 日$clock"
        }
    }

    private fun minutes(clock: String): Int? = AgendaItem.parseTime(clock)?.let { it.hour * 60 + it.minute }

    /** One period of a grid, as minutes since midnight. */
    data class Row(val start: Int, val end: Int)

    /**
     * A timed item's place in a week column, in dp down the periods. [beside]: it starts
     * during the class at [course] and is a count on that card instead of a card of its
     * own. Items in free time that cover each other too much share one cell ([entries]);
     * [marks] are where each really starts.
     */
    data class Chip(
        val entries: List<AgendaOccurrence>,
        val y: Float,
        val height: Float,
        val beside: Boolean,
        val course: Int? = null,
        val marks: List<Float> = entries.map { y },
    )

    /** Where a clock time falls down a grid of [rowHeight] periods [gap] apart. */
    fun gridOffset(minute: Int, rows: List<Row>, rowHeight: Float, gap: Float): Float {
        val step = rowHeight + gap
        var previousEnd: Int? = null
        rows.forEachIndexed { index, row ->
            if (minute < row.start) {
                if (index == 0) return 0f
                val breakStart = previousEnd ?: row.start
                val length = max(1, row.start - breakStart)
                return index * step - gap + gap * min(length, max(0, minute - breakStart)) / length
            }
            if (minute <= row.end) return index * step + rowHeight * (minute - row.start) / max(1, row.end - row.start)
            previousEnd = row.end
        }
        return max(0f, rows.size * step - gap)
    }

    /**
     * NapTable's placement of a day's timed items ([entries], that day's) over a column whose
     * classes take the period ranges in [courses]. An item starting on a class belongs to
     * it. Any other gets a card topped at its time, at least a period tall (its length when
     * longer), stopped by the next class and the foot of the column; squeezed under
     * min(half a period, 22) or past the last period it is lifted, never over the class
     * above. One that still cannot fit (a short break) counts with the nearer class.
     * Finished items leave the grid.
     */
    fun chips(entries: List<AgendaOccurrence>, rows: List<Row>, rowHeight: Float, gap: Float, courses: List<IntRange>): List<Chip> {
        val step = rowHeight + gap
        val height = max(0f, rows.size * step - gap)
        if (rowHeight <= 0f || height <= 0f) return emptyList()
        val obstacles = courses.map { range ->
            val top = (range.first - 1) * step
            top to max(top, max(range.first, range.last) * step - gap)
        }
        val minimum = min(rowHeight / 2, 22f)
        val placed = entries.sortedWith(compareBy({ it.item.start }, { it.item.createdAt })).mapNotNull { entry ->
            if (entry.done) return@mapNotNull null
            val start = minutes(entry.item.start) ?: return@mapNotNull null
            val offset = gridOffset(start, rows, rowHeight, gap)
            val y = offset.coerceIn(0f, height)
            val length = minutes(entry.item.end)?.takeIf { it > start }?.let { gridOffset(it, rows, rowHeight, gap) - offset } ?: 0f
            obstacles.indexOfFirst { (from, to) -> y in from..to }.takeIf { it >= 0 }?.let {
                return@mapNotNull Chip(listOf(entry), y, max(0f, length), beside = true, course = it)
            }
            var top = y
            val desired = max(length, rowHeight)
            val above = obstacles.map { it.second }.filter { it <= top }.maxOrNull() ?: 0f
            if (top + desired > height) top = max(above, height - desired)
            val below = obstacles.map { it.first }.filter { it > top }.minOrNull() ?: height
            val bottom = minOf(top + desired, below, height)
            if (bottom - top < minimum) top = max(above, bottom - minimum)
            if (bottom - top < minimum) {
                val before = obstacles.indices.filter { obstacles[it].second <= y }.maxByOrNull { obstacles[it].second }
                val after = obstacles.indices.filter { obstacles[it].first > y }.minByOrNull { obstacles[it].first }
                val nearer = when {
                    before != null && after != null -> if (y - obstacles[before].second <= obstacles[after].first - y) before else after
                    else -> before ?: after
                }
                if (nearer != null) return@mapNotNull Chip(listOf(entry), y, 0f, beside = true, course = nearer)
            }
            Chip(listOf(entry), top, bottom - top, beside = false, marks = listOf(y))
        }
        return placed.filter { it.beside } + clusters(placed.filter { !it.beside })
    }

    /** The items each class carries, by its index in the courses, in the order they start. */
    fun attached(chips: List<Chip>): Map<Int, List<AgendaOccurrence>> {
        val result = linkedMapOf<Int, MutableList<AgendaOccurrence>>()
        chips.filter { it.beside }.forEach { chip -> chip.course?.let { result.getOrPut(it) { mutableListOf() } += chip.entries } }
        return result
    }

    /**
     * Cells for items in free time: down the column, an item joins the cell above when
     * they overlap by more than min(8, a fifth of either); a slight overlap keeps two cells.
     */
    fun clusters(chips: List<Chip>): List<Chip> {
        val ordered = chips.sortedWith(compareBy<Chip>({ it.y }, { it.entries[0].item.start }, { it.entries[0].item.id }))
        val cells = mutableListOf<Chip>()
        var group = mutableListOf<AgendaOccurrence>()
        var marks = mutableListOf<Float>()
        var top = 0f
        var bottom = 0f
        fun flush() {
            if (group.isNotEmpty()) cells += Chip(group.toList(), top, bottom - top, beside = false, marks = marks.toList())
        }
        ordered.forEach { chip ->
            val overlap = min(bottom, chip.y + chip.height) - max(top, chip.y)
            val allowance = minOf(8f, (bottom - top) / 5, chip.height / 5)
            if (group.isNotEmpty() && overlap > allowance) {
                group += chip.entries[0]
                marks += chip.marks.firstOrNull() ?: chip.y
                top = min(top, chip.y)
                bottom = max(bottom, chip.y + chip.height)
            } else {
                flush()
                group = mutableListOf(chip.entries[0])
                marks = mutableListOf(chip.marks.firstOrNull() ?: chip.y)
                top = chip.y
                bottom = chip.y + chip.height
            }
        }
        flush()
        return cells
    }

    /** The time on a week card: 「课前 」 / 「课后 」 outside the periods, the start, 「 截止」 for a to-do; [wide] columns only add the words. */
    fun chipCaption(item: AgendaItem, rows: List<Row>, wide: Boolean): String {
        if (!wide) return item.start
        val minute = minutes(item.start) ?: 0
        val first = rows.firstOrNull()?.start ?: 0
        val last = rows.lastOrNull()?.end ?: 1440
        val edge = if (minute < first) "课前 " else if (minute > last) "课后 " else ""
        return edge + item.start + if (item.kind == AgendaKind.Todo) " 截止" else ""
    }
}
