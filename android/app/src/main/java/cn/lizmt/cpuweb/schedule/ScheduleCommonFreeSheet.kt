package cn.lizmt.cpuweb.schedule

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.EditCalendar
import androidx.compose.material.icons.rounded.EventBusy
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext

/**
 * 上午, 下午 and 晚上 can be combined; at least one stays chosen. The evening
 * runs to 22:30, when the last class is long over (iOS 4.22).
 */
internal enum class FreePeriod(val label: String, val range: IntRange) {
    Morning("上午", 8 * 60..12 * 60), Afternoon("下午", 12 * 60..18 * 60), Evening("晚上", 18 * 60..22 * 60 + 30);

    companion object {
        /** The chosen parts of the day, those that touch joined into one span. */
        fun spans(chosen: Set<FreePeriod>): List<IntRange> = ScheduleCommonFree.merge(entries.filter { it in chosen }.map { it.range })

        /** 「每天 08:00–12:00、18:00–22:30」. */
        fun caption(chosen: Set<FreePeriod>): String =
            "每天 " + spans(chosen).joinToString("、") { "${OverlayTiming.clock(it.first)}–${OverlayTiming.clock(it.last)}" }

        /** Turning one on always works; the last one on stays on. */
        fun toggle(chosen: Set<FreePeriod>, period: FreePeriod): Set<FreePeriod> = when {
            period !in chosen -> chosen + period
            chosen.size > 1 -> chosen - period
            else -> chosen
        }
    }
}

/** 至少空闲: half an hour to a whole working day, in half hours. */
internal object FreeMinimum {
    const val LOWEST = 30
    const val HIGHEST = 480
    const val STEP = 30

    fun step(value: Int, by: Int): Int = (value + by * STEP).coerceIn(LOWEST, HIGHEST)
}

/**
 * 找共同空闲: pick whose timetables to compare, the dates, the shortest window
 * worth having and the parts of the day; the free times come out by date,
 * each day drawn as a bar of classes and gaps. A window can become a 日程
 * from its start to its end (iOS `NativeCommonFreeView`, 4.22).
 */
@Composable
internal fun CommonFreeSheet(
    activity: MainActivity,
    store: ScheduleStore,
    /** Opens a new 日程 on that date from the start to the end ("HH:mm"); null when 日程 cannot be added. */
    onAgenda: ((date: String, start: String, end: String) -> Unit)?,
    onDismiss: () -> Unit,
) {
    val couple = activity.couple
    // Shares the publisher stopped are listed and can be compared, but say so:
    // their copy no longer follows changes. They are never picked by default.
    val shares = activity.sharing.library.schedules
    val partner = couple.partnerStore?.takeIf { couple.active != null }?.completeSnapshot()
    val today = ScheduleStore.todayKey()
    var includesPartner by remember { mutableStateOf(true) }
    // Somebody to compare with from the start: the partner, else the first share still being kept up to date.
    var chosen by remember {
        mutableStateOf(if (partner == null) shares.firstOrNull { !it.revoked }?.let { setOf(it.meta.code) }.orEmpty() else emptySet())
    }
    var from by remember { mutableStateOf(today) }
    var to by remember { mutableStateOf(ScheduleCommonFree.shift(today, 6)) }
    var minimum by remember { mutableStateOf(60) }
    var periods by remember { mutableStateOf(FreePeriod.entries.toSet()) }
    var picking by remember { mutableStateOf<String?>(null) }
    val mine = store.completeSnapshot()
    val shareSnapshots = remember(shares) {
        shares.associate { it.meta.code to ScheduleJson.parseSnapshot(it.snapshot()) }
    }
    val participants = listOfNotNull(mine) + listOfNotNull(partner.takeIf { includesPartner }) +
        shares.filter { it.meta.code in chosen }.mapNotNull { shareSnapshots[it.meta.code] }
    val others = participants.size - (if (mine != null) 1 else 0)
    val spans = FreePeriod.spans(periods)
    // No result yet: the spinner shows. Afterwards the last result stays on screen while a new one is worked out.
    var days by remember { mutableStateOf<List<ScheduleCommonFree.Day>?>(null) }
    LaunchedEffect(participants, from, to, minimum, spans, today) {
        if (mine == null) return@LaunchedEffect
        val minute = ScheduleStyleTime.minutesNow()
        val context = currentCoroutineContext()
        // A whole semester per person, expanded off the main thread; a newer choice cancels this one.
        val next = withContext(Dispatchers.Default) {
            ScheduleCommonFree.days(participants, from, to, spans, minimum, today, minute) { !context.isActive }
        }
        if (context.isActive) days = next
    }
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    val brand = MaterialTheme.colorScheme.primary
    val card = MaterialTheme.colorScheme.surfaceContainerHigh
    ScheduleSheetContainer(onDismiss) {
        SheetTitle("找共同空闲")
        SectionLine("和谁比", if (others == 0) "只看自己的空闲" else "共 ${others + 1} 人")
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            // On the dark theme's light teal the icon takes the theme's ink, not white.
            FreePerson("我", "我的课表", brand, Icons.Rounded.Person, selected = true, card = card, onClick = null,
                onTint = MaterialTheme.colorScheme.onPrimary)
            couple.active?.let { bound ->
                FreePerson(bound.partner.nickname.ifEmpty { "TA" }, if (partner == null) "还没同步" else "情侣课表", CoupleAccent,
                    Icons.Rounded.Favorite, selected = includesPartner && partner != null, card = card,
                    onClick = if (partner == null) null else ({ includesPartner = !includesPartner }))
            }
            shares.forEach { schedule ->
                val code = schedule.meta.code
                FreePerson(schedule.name, if (schedule.revoked) "已停止分享" else schedule.school.ifEmpty { "分享课表" }, OverlayTeal, null,
                    selected = code in chosen, card = card) {
                    chosen = if (code in chosen) chosen - code else chosen + code
                }
            }
        }
        if (shares.any { it.revoked && it.meta.code in chosen }) {
            FreeFootnote("已停止分享的课表不会再更新，比较的是最后保存的那份。")
        }
        if (couple.active == null && shares.isEmpty()) {
            FreeFootnote("保存同学的分享码或绑定情侣课表后，就能在这里一起比较。")
        }

        Spacer(Modifier.height(10.dp))
        SectionLine("查找范围", null)
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(card)) {
            FreeDateRow("开始日期", OccurrenceRules.dateText(from)) { picking = "from" }
            FreeDivider()
            FreeDateRow("截止日期", OccurrenceRules.dateText(to)) { picking = "to" }
            FreeDivider()
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 14.dp, end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("至少空闲", fontSize = 15.sp, modifier = Modifier.weight(1f))
                Text(ScheduleCommonFree.durationText(minimum), fontSize = 14.sp, color = meta, modifier = Modifier.padding(end = 10.dp))
                FreeStepper(
                    canLower = minimum > FreeMinimum.LOWEST, canRaise = minimum < FreeMinimum.HIGHEST,
                    onLower = { minimum = FreeMinimum.step(minimum, -1) }, onRaise = { minimum = FreeMinimum.step(minimum, 1) },
                )
            }
            FreeDivider()
            Column(Modifier.fillMaxWidth().padding(start = 14.dp, end = 10.dp, top = 8.dp, bottom = 10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("查找时段", fontSize = 15.sp, modifier = Modifier.weight(1f))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FreePeriod.entries.forEach { period ->
                            FreePeriodChip(period.label, period in periods, brand) { periods = FreePeriod.toggle(periods, period) }
                        }
                    }
                }
                Text(FreePeriod.caption(periods), fontSize = 12.sp, color = meta, modifier = Modifier.padding(top = 4.dp))
            }
        }

        val shown = days
        val total = shown?.sumOf { it.windows.size } ?: 0
        Spacer(Modifier.height(14.dp))
        SectionLine("空闲时段", if (shown == null || mine == null) null else "$total 个时段")
        AnimatedContent(
            targetState = shown,
            transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(200)) },
            contentKey = { result -> result?.map { day -> day.date to day.windows } },
            label = "commonFree",
        ) { result ->
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                when {
                    mine == null -> FreeEmptyCard("课表还没加载完", "整学期课表还没有加载完，请刷新课表后再试。", card)
                    result == null -> Box(Modifier.fillMaxWidth().padding(vertical = 30.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 2.5.dp)
                    }
                    result.isEmpty() -> FreeEmptyCard("没有合适的时段", "所选日期不在大家都有课表的学期内，请选择共同学期内的日期。", card)
                    result.all { it.windows.isEmpty() } -> FreeEmptyCard("没有合适的时段", "试试缩短时长，或多选几个时段。", card)
                    else -> result.filter { it.windows.isNotEmpty() }.forEach { day ->
                        FreeDayCard(day, spans, today, brand, card, onAgenda?.let { create ->
                            { window ->
                                onDismiss()
                                create(window.date, OverlayTiming.clock(window.start), OverlayTiming.clock(window.end))
                            }
                        })
                    }
                }
            }
        }
        Text("比较的是各自的课表（含停课、调课和调休），不包括日程等个人安排。", fontSize = 12.sp, lineHeight = 16.sp, color = meta.copy(alpha = 0.8f),
            modifier = Modifier.padding(top = 10.dp, start = 4.dp))
    }

    picking?.let { which ->
        ChineseDatePickerDialog(
            initial = java.time.LocalDate.parse(if (which == "from") from else to),
            onDismiss = { picking = null },
            // The end is never before the start.
            selectable = { day -> which == "from" || day.toString() >= from },
            onConfirm = { day ->
                val picked = day.toString()
                if (which == "from") {
                    from = picked
                    if (to < picked) to = picked
                } else to = maxOf(picked, from)
                picking = null
            },
            dismissButton = { TextButton(onClick = { picking = null }) { Text("取消") } },
        )
    }
}

@Composable
private fun SectionLine(title: String, trailing: String?) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 6.dp)) {
        Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
        if (trailing != null) Text(trailing, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun FreeFootnote(text: String) {
    Text(text, fontSize = 12.sp, lineHeight = 16.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp, start = 4.dp))
}

@Composable
private fun FreeDivider() {
    HorizontalDivider(Modifier.padding(start = 14.dp), thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f))
}

@Composable
private fun FreeDateRow(title: String, value: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(onClick = onClick).padding(start = 14.dp, end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, fontSize = 15.sp, modifier = Modifier.weight(1f))
        Text(value, fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 2.dp).size(20.dp))
    }
}

/** − and + in one capsule, as the iOS stepper. */
@Composable
private fun FreeStepper(canLower: Boolean, canRaise: Boolean, onLower: () -> Unit, onRaise: () -> Unit) {
    val ink = MaterialTheme.colorScheme.onSurface
    Row(
        Modifier.height(32.dp).clip(CircleShape).background(ink.copy(alpha = 0.06f)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        listOf(Triple(Icons.Rounded.Remove, "缩短", canLower to onLower), Triple(Icons.Rounded.Add, "加长", canRaise to onRaise))
            .forEachIndexed { index, (icon, label, action) ->
                if (index == 1) Box(Modifier.width(0.5.dp).height(16.dp).background(ink.copy(alpha = 0.18f)))
                Box(
                    Modifier.width(44.dp).height(32.dp).clickable(enabled = action.first, role = Role.Button, onClickLabel = label, onClick = action.second)
                        .semantics { contentDescription = "至少空闲$label 30 分钟" },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(icon, contentDescription = null, tint = ink, modifier = Modifier.size(18.dp).alpha(if (action.first) 1f else 0.3f))
                }
            }
    }
}

/** Multiple choice; the last chosen part cannot be turned off. */
@Composable
private fun FreePeriodChip(label: String, on: Boolean, brand: Color, onClick: () -> Unit) {
    Text(
        label, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal,
        color = if (on) brand else MaterialTheme.colorScheme.onSurface, maxLines = 1,
        modifier = Modifier.clip(CircleShape)
            .background(if (on) brand.copy(alpha = 0.14f) else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.06f))
            .clickable(role = Role.Checkbox, onClick = onClick).semantics { selected = on }
            .padding(horizontal = 14.dp, vertical = 6.dp),
    )
}

@Composable
private fun FreePerson(
    name: String, detail: String, tint: Color, icon: ImageVector?, selected: Boolean, card: Color,
    onTint: Color = Color.White, onClick: (() -> Unit)?,
) {
    Column(
        Modifier.width(textWidth(80.dp)).clip(RoundedCornerShape(16.dp)).background(card)
            .border(1.5.dp, if (selected && onClick != null) tint.copy(alpha = 0.6f) else Color.Transparent, RoundedCornerShape(16.dp))
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .semantics(mergeDescendants = true) { this.selected = selected }
            .padding(vertical = 10.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box {
            Box(Modifier.size(46.dp).clip(CircleShape).background(if (selected) tint else tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
                if (icon != null) Icon(icon, contentDescription = null, tint = if (selected) onTint else tint, modifier = Modifier.size(20.dp))
                else Text(name.take(1), fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = if (selected) onTint else tint)
            }
            if (selected && onClick != null) {
                Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = tint,
                    modifier = Modifier.align(Alignment.BottomEnd).offset(3.dp, 3.dp).size(17.dp).clip(CircleShape).background(Color.White))
            }
        }
        Spacer(Modifier.height(6.dp))
        Text(name, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(detail, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, textAlign = TextAlign.Center,
            overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun FreeEmptyCard(title: String, detail: String, card: Color) {
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(card).padding(horizontal = 20.dp, vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(Icons.Rounded.EventBusy, contentDescription = null, tint = meta.copy(alpha = 0.55f), modifier = Modifier.size(30.dp))
        Spacer(Modifier.height(8.dp))
        Text(title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(4.dp))
        Text(detail, fontSize = 13.sp, lineHeight = 18.sp, color = meta, textAlign = TextAlign.Center)
    }
}

@Composable
private fun FreeDayCard(
    day: ScheduleCommonFree.Day, spans: List<IntRange>, today: String, brand: Color, card: Color,
    onAgenda: ((ScheduleCommonFree.Window) -> Unit)?,
) {
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(card).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(OccurrenceRules.dateText(day.date), fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            val relative = when (day.date) {
                today -> "今天"
                ScheduleCommonFree.shift(today, 1) -> "明天"
                else -> null
            }
            if (relative != null) {
                Spacer(Modifier.width(6.dp))
                Text(relative, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = brand,
                    modifier = Modifier.clip(CircleShape).background(brand.copy(alpha = 0.12f)).padding(horizontal = 7.dp, vertical = 1.dp))
            }
            Spacer(Modifier.weight(1f))
            Text("${day.windows.size} 个时段", fontSize = 12.sp, color = meta)
        }
        FreeDayBar(day, spans.firstOrNull()?.first ?: 8 * 60, spans.lastOrNull()?.last ?: 22 * 60 + 30, brand)
        day.windows.forEach { window ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f).semantics(mergeDescendants = true) {
                    contentDescription = "${OverlayTiming.clock(window.start)} 到 ${OverlayTiming.clock(window.end)}，${ScheduleCommonFree.durationText(window.minutes)}"
                }, verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(width = 4.dp, height = 34.dp).clip(RoundedCornerShape(2.dp)).background(brand))
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text("${OverlayTiming.clock(window.start)} – ${OverlayTiming.clock(window.end)}", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Text(ScheduleCommonFree.durationText(window.minutes), fontSize = 12.sp, color = meta)
                    }
                }
                if (onAgenda != null) {
                    OutlinedButton(
                        onClick = { onAgenda(window) }, modifier = Modifier.height(32.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                    ) {
                        Icon(Icons.Rounded.EditCalendar, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("建日程", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

/** One day from the start to the end of the chosen parts: classes grey, the free windows in the brand colour. */
@Composable
private fun FreeDayBar(day: ScheduleCommonFree.Day, earliest: Int, latest: Int, brand: Color) {
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    Column(Modifier.clearAndSetSemantics {}) {
        BoxWithConstraints(Modifier.fillMaxWidth().height(10.dp).clip(CircleShape).background(meta.copy(alpha = 0.12f))) {
            val scale = maxWidth / (latest - earliest).coerceAtLeast(1)
            day.busy.forEach { range ->
                val start = maxOf(range.first, earliest)
                val end = minOf(range.last, latest)
                if (end > start) Box(Modifier.offset(x = scale * (start - earliest)).width(scale * (end - start)).height(10.dp)
                    .clip(RoundedCornerShape(3.dp)).background(meta.copy(alpha = 0.35f)))
            }
            day.windows.forEach { window ->
                Box(Modifier.offset(x = scale * (window.start - earliest)).width(maxOf(3.dp, scale * (window.end - window.start))).height(10.dp)
                    .clip(RoundedCornerShape(3.dp)).background(brand))
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
            listOf(earliest, (earliest + latest) / 2, latest).forEachIndexed { index, value ->
                if (index > 0) Spacer(Modifier.weight(1f))
                Text(OverlayTiming.clock(value), fontSize = 10.sp, color = meta.copy(alpha = 0.75f))
            }
        }
    }
}
