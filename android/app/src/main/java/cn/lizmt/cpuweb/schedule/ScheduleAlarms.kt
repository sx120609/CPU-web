package cn.lizmt.cpuweb.schedule

import android.content.Context
import android.content.Intent
import android.provider.AlarmClock
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.WbTwilight
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Calendar
import kotlinx.coroutines.launch

/**
 * 上课闹钟 (NapTable's 作息响铃): an alarm before the first class of a
 * morning, and one before the first class after the noon break (iOS
 * `NativeRoutineAlarms`). A day of the term without such a class rings at a
 * set time instead (「没课」), and either case can be switched off by itself.
 * Days off, make-up days and single meetings moved or cancelled are already in
 * the dated meetings it reads.
 */
object RoutineAlarmRules {
    data class Planned(val kind: String, val date: String, val minute: Int, val title: String, val hasClass: Boolean = true) {
        val clock: String get() = OverlayTiming.clock(minute)
    }

    /**
     * One alarm as the plan reads it. [lead]: minutes before the first class of
     * its half of the day, on a day that has one. [freeTime]: the minute of the
     * day it rings at on a day that has none. Null: that case does not ring.
     */
    data class Rule(val lead: Int? = null, val freeTime: Int? = null)

    /** The four cases the page lists: each alarm on a day with a class in its half of the day, and on a day without. */
    enum class Case(val kind: String, val hasClass: Boolean, val title: String) {
        MorningClass("morning", true, "上午有课"),
        MorningFree("morning", false, "上午没课"),
        NapClass("nap", true, "下午有课"),
        NapFree("nap", false, "下午没课"),
    }

    val MORNING_LEADS = listOf(30, 45, 60, 90)
    val NAP_LEADS = listOf(10, 15, 20, 30)
    /** A class beginning before this (minutes) is a morning class. */
    private const val MORNING_ENDS = 12 * 60
    /** A class beginning before this (minutes) is an afternoon class. */
    private const val AFTERNOON_ENDS = 18 * 60

    /**
     * Whether a day rings at all. 节假日响铃 off: weekends and days off stay
     * quiet, a make-up day (调休补班) still rings (iOS `rings(on:in:holidays:)`).
     */
    fun rings(date: String, calendar: ScheduleCalendar?, holidays: Boolean): Boolean {
        if (holidays) return true
        val adjustment = calendar?.adjustments?.firstOrNull { it.date == date }
        if (adjustment?.kind == "swap") return true
        if (adjustment?.kind == "off") return false
        // The term's own table may not list a statutory holiday.
        if (runCatching { ChineseCalendarInfo.info(date)?.isStatutoryHoliday }.getOrNull() == true) return false
        val weekday = OccurrenceRules.calendar(date)?.get(Calendar.DAY_OF_WEEK) ?: return true
        return weekday != Calendar.SATURDAY && weekday != Calendar.SUNDAY
    }

    /**
     * The alarms the timetable calls for, from now to [days] days ahead; a null
     * rule leaves that alarm out. With a [calendar], a date outside its weeks
     * (before or after the term) gets no alarm.
     */
    fun plan(
        meetings: List<ScheduleMeeting>, today: String, nowMinute: Int, morning: Rule?, nap: Rule?,
        calendar: ScheduleCalendar? = null, holidays: Boolean = true, days: Int = 7,
    ): List<Planned> {
        val byDate = meetings.groupBy { it.date }
        val term = calendar?.weeks?.flatMap { it.days }?.toSet()?.takeIf { it.isNotEmpty() }
        val result = mutableListOf<Planned>()
        var date = today
        repeat(days) {
            val day = date
            fun append(kind: String, minute: Int, hasClass: Boolean, title: String) {
                if (minute < 0 || (day == today && minute <= nowMinute)) return
                result += Planned(kind, day, minute, title, hasClass)
            }
            if ((term == null || day in term) && rings(day, calendar, holidays)) {
                val list = byDate[day].orEmpty().filter { it.startMinutes != null && it.endMinutes != null }.sortedBy { it.startMinutes }
                // A set time of day never rings in the middle of a class.
                fun free(minute: Int) = list.none { it.startMinutes!! <= minute && minute < it.endMinutes!! }
                if (morning != null) {
                    val first = list.firstOrNull()
                    if (first != null && first.startMinutes!! < MORNING_ENDS) {
                        morning.lead?.let { append("morning", first.startMinutes!! - it, true, "早课：${first.start}「${first.course.name}」") }
                    } else if (morning.freeTime != null && free(morning.freeTime)) {
                        append("morning", morning.freeTime, false, "早安，该起床了")
                    }
                }
                if (nap != null) {
                    val afternoon = list.firstOrNull { it.startMinutes!! in MORNING_ENDS until AFTERNOON_ENDS }
                    if (afternoon != null) {
                        // Only after a break: a class running into the afternoon is not one.
                        if (nap.lead != null && list.none { it.startMinutes!! < MORNING_ENDS && it.endMinutes!! > afternoon.startMinutes!! - 30 }) {
                            append("nap", afternoon.startMinutes!! - nap.lead, true, "午休结束：${afternoon.start}「${afternoon.course.name}」")
                        }
                    } else if (nap.freeTime != null && free(nap.freeTime)) {
                        append("nap", nap.freeTime, false, "午休结束，该醒啦")
                    }
                }
            }
            date = ScheduleCommonFree.shift(date, 1)
        }
        return result.sortedWith(compareBy({ it.date }, { it.minute }))
    }

    /**
     * The system alarms for a plan: one per weekday and kind, repeating weekly
     * at the time the coming week asks for. Calendar weekday numbers (Sunday 1).
     */
    fun weekly(plan: List<Planned>): List<Triple<Int, Planned, Int>> = plan.mapNotNull { item ->
        val calendar = OccurrenceRules.calendar(item.date) ?: return@mapNotNull null
        Triple(calendar.get(Calendar.DAY_OF_WEEK), item, item.minute)
    }.distinctBy { it.first to it.second.kind }

    /** The label the clock app shows for an alarm: which one, and what it is for. */
    fun label(item: Planned): String = when {
        !item.hasClass -> if (item.kind == "morning") "没课 · 早安" else "没课 · 午休结束"
        else -> (if (item.kind == "morning") "早课" else "午休结束") + " · " + item.title.substringAfter('：')
    }

    /** "课前 1 小时" for a case with a class, "08:30" for one without. */
    fun valueText(case: Case, value: Int): String = if (case.hasClass) "课前 ${leadText(value)}" else OverlayTiming.clock(value)

    fun leadText(minutes: Int): String = when {
        minutes < 60 -> "$minutes 分钟"
        minutes % 60 == 0 -> "${minutes / 60} 小时"
        else -> "${minutes / 60} 小时 ${minutes % 60} 分"
    }

    /** A term id as the timetable's heading names it: "2026-2027-1" is "2026–27 第一学期 "; another form is shown as it is. */
    fun termName(id: String): String {
        val match = Regex("""\s*(\d{4})-(\d{4})-([1-3])\s*""").matchEntire(id) ?: return id.trim().ifEmpty { "本学期" } + " "
        val term = mapOf("1" to "第一学期", "2" to "第二学期", "3" to "第三学期")[match.groupValues[3]]
        return "${match.groupValues[1]}–${match.groupValues[2].takeLast(2)} $term "
    }

    /** 「今天 07:30」「明天 07:30」, the weekday within a week, the date beyond it. */
    fun whenText(item: Planned, today: String): String {
        val days = ScheduleCommonFree.range(today, item.date).size - 1
        val names = listOf("日", "一", "二", "三", "四", "五", "六")
        val weekday = OccurrenceRules.calendar(item.date)?.get(Calendar.DAY_OF_WEEK)?.let { "周" + names[it - 1] }
        return when {
            days == 0 -> "今天 ${item.clock}"
            days == 1 -> "明天 ${item.clock}"
            days in 2..6 && weekday != null -> "$weekday ${item.clock}"
            else -> "${OccurrenceRules.dateText(item.date)} ${item.clock}"
        }
    }
}

/**
 * Whether each alarm and each of its cases is on, how early or at what time
 * it rings, and 节假日响铃; kept on this device. Whoever used the alarms before
 * 「没课」 existed keeps them as they were (only days with a class); someone new
 * gets both cases on.
 */
class RoutineAlarmSettings(context: Context) {
    private val prefs = context.getSharedPreferences("routine_alarms", Context.MODE_PRIVATE)

    init {
        // Settled once and written down, so the answer does not change once anything is saved.
        if (!prefs.contains("morningFree")) {
            val existing = prefs.all.isNotEmpty()
            prefs.edit().putBoolean("morningFree", !existing).putBoolean("napFree", !existing).apply()
        }
    }

    var morningOn by mutableStateOf(prefs.getBoolean("morning", true))
        private set
    var morningLead by mutableIntStateOf(prefs.getInt("morningLead", 60))
        private set
    var napOn by mutableStateOf(prefs.getBoolean("nap", true))
        private set
    var napLead by mutableIntStateOf(prefs.getInt("napLead", 15))
        private set
    var morningClassOn by mutableStateOf(prefs.getBoolean("morningClass", true))
        private set
    var napClassOn by mutableStateOf(prefs.getBoolean("napClass", true))
        private set
    var morningFreeOn by mutableStateOf(prefs.getBoolean("morningFree", true))
        private set
    var napFreeOn by mutableStateOf(prefs.getBoolean("napFree", true))
        private set
    var morningFreeTime by mutableIntStateOf(prefs.getInt("morningFreeTime", 8 * 60 + 30))
        private set
    var napFreeTime by mutableIntStateOf(prefs.getInt("napFreeTime", 14 * 60))
        private set
    /** 节假日响铃. Off: weekends and days off do not ring, make-up days still do. */
    var holidaysOn by mutableStateOf(prefs.getBoolean("holidays", true))
        private set
    /** When the plan was last handed to the clock app (ms), or 0. */
    var handedAt by mutableStateOf(prefs.getLong("handedAt", 0L))
        private set

    fun isOn(kind: String) = if (kind == "morning") morningOn else napOn

    fun setOn(kind: String, on: Boolean) {
        if (kind == "morning") morningOn = on else napOn = on
        prefs.edit().putBoolean(kind, on).apply()
    }

    fun isOn(case: RoutineAlarmRules.Case): Boolean = when (case) {
        RoutineAlarmRules.Case.MorningClass -> morningClassOn
        RoutineAlarmRules.Case.MorningFree -> morningFreeOn
        RoutineAlarmRules.Case.NapClass -> napClassOn
        RoutineAlarmRules.Case.NapFree -> napFreeOn
    }

    /** A lead in minutes for a case with a class, a minute of the day for one without. */
    fun value(case: RoutineAlarmRules.Case): Int = when (case) {
        RoutineAlarmRules.Case.MorningClass -> morningLead
        RoutineAlarmRules.Case.MorningFree -> morningFreeTime
        RoutineAlarmRules.Case.NapClass -> napLead
        RoutineAlarmRules.Case.NapFree -> napFreeTime
    }

    fun set(case: RoutineAlarmRules.Case, on: Boolean, value: Int) {
        val edit = prefs.edit()
        when (case) {
            RoutineAlarmRules.Case.MorningClass -> { morningClassOn = on; morningLead = value; edit.putBoolean("morningClass", on).putInt("morningLead", value) }
            RoutineAlarmRules.Case.MorningFree -> { morningFreeOn = on; morningFreeTime = value.coerceIn(0, 1439); edit.putBoolean("morningFree", on).putInt("morningFreeTime", morningFreeTime) }
            RoutineAlarmRules.Case.NapClass -> { napClassOn = on; napLead = value; edit.putBoolean("napClass", on).putInt("napLead", value) }
            RoutineAlarmRules.Case.NapFree -> { napFreeOn = on; napFreeTime = value.coerceIn(0, 1439); edit.putBoolean("napFree", on).putInt("napFreeTime", napFreeTime) }
        }
        edit.apply()
    }

    fun setHolidays(on: Boolean) {
        holidaysOn = on
        prefs.edit().putBoolean("holidays", on).apply()
    }

    fun markHanded() {
        handedAt = System.currentTimeMillis()
        prefs.edit().putLong("handedAt", handedAt).apply()
    }

    val morningRule: RoutineAlarmRules.Rule?
        get() = if (morningOn) RoutineAlarmRules.Rule(morningLead.takeIf { morningClassOn }, morningFreeTime.takeIf { morningFreeOn })
            .takeIf { it.lead != null || it.freeTime != null } else null
    val napRule: RoutineAlarmRules.Rule?
        get() = if (napOn) RoutineAlarmRules.Rule(napLead.takeIf { napClassOn }, napFreeTime.takeIf { napFreeOn })
            .takeIf { it.lead != null || it.freeTime != null } else null
}

/**
 * Sets the plan in the system clock app, which rings reliably on every phone
 * here (an alarm of this app's own would be stopped by the vendor's battery
 * rules): one alarm per weekday and kind, repeating weekly, without opening
 * the clock. Clock apps reuse an alarm of the same time and label, so setting
 * it again does not pile them up. False when no clock app takes it.
 */
suspend fun setSystemAlarms(context: Context, plan: List<RoutineAlarmRules.Planned>): Boolean {
    var sent = false
    RoutineAlarmRules.weekly(plan).forEachIndexed { index, (weekday, item, minute) ->
        // The clock app takes one request at a time: a burst of them keeps only one.
        if (index > 0) kotlinx.coroutines.delay(900)
        val intent = Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, minute / 60)
            .putExtra(AlarmClock.EXTRA_MINUTES, minute % 60)
            .putExtra(AlarmClock.EXTRA_MESSAGE, RoutineAlarmRules.label(item))
            .putExtra(AlarmClock.EXTRA_DAYS, arrayListOf(weekday))
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            .putExtra(AlarmClock.EXTRA_VIBRATE, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (runCatching { context.startActivity(intent) }.isSuccess) sent = true
    }
    return sent
}

/**
 * 上课闹钟, laid out as NapTable's own page: a card for each alarm (switch,
 * what happens next, a row for each of its two cases), 节假日响铃 under them,
 * then the coming week and the button that hands it to the clock app.
 */
@Composable
internal fun RoutineAlarmSheet(activity: MainActivity, onDismiss: () -> Unit) {
    val settings = activity.alarms
    val store = activity.schedule
    val snapshot = store.completeSnapshot()
    val meetings = remember(snapshot) { snapshot?.let(ScheduleMeetings::make).orEmpty() }
    val today = ScheduleStore.todayKey()
    val plan = RoutineAlarmRules.plan(
        meetings, today, ScheduleStyleTime.minutesNow(), settings.morningRule, settings.napRule,
        calendar = snapshot?.calendar, holidays = settings.holidaysOn,
    )
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    val scope = rememberCoroutineScope()
    var setting by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<RoutineAlarmRules.Case?>(null) }
    ScheduleSheetContainer(onDismiss) {
        SheetTitle("上课闹钟")
        Text(
            if (snapshot == null) "先登录并刷新一次课表，让闹钟跟着课程走。" else "跟随 ${RoutineAlarmRules.termName(snapshot.data?.currentSemester.orEmpty())}课表，用手机自带的时钟响铃。",
            fontSize = 13.sp, lineHeight = 18.sp, color = meta, modifier = Modifier.padding(bottom = 14.dp),
        )
        AlarmCard(settings, "morning", plan, today) { editing = it }
        Spacer(Modifier.height(14.dp))
        AlarmCard(settings, "nap", plan, today) { editing = it }
        Spacer(Modifier.height(14.dp))
        HolidaysCard(settings)
        Spacer(Modifier.height(14.dp))
        AlarmSurface {
            Text("接下来 7 天", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 4.dp))
            when {
                snapshot == null -> Text("整学期课表还没有加载完，请刷新课表后再试。", fontSize = 13.sp, color = meta)
                plan.isEmpty() -> Text("未来 7 天没有要响的闹钟。", fontSize = 13.sp, color = meta)
                else -> plan.take(6).forEach { item ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(kindIcon(item.kind), contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(RoutineAlarmRules.whenText(item, today), fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text(item.title, fontSize = 12.sp, color = meta, maxLines = 1)
                        }
                    }
                }
            }
            if (plan.size > 6) Text("还有 ${plan.size - 6} 个", fontSize = 13.sp, color = meta, modifier = Modifier.padding(start = 32.dp, top = 2.dp))
            Text(
                "放假、调休、停课和调课都已算进去。周末和假期算没课的日子，按「没课」那一行的时间响。",
                fontSize = 12.sp, lineHeight = 17.sp, color = meta, modifier = Modifier.padding(top = 6.dp),
            )
        }
        Spacer(Modifier.height(16.dp))
        Button(
            onClick = {
                setting = true
                scope.launch {
                    val sent = setSystemAlarms(activity, plan)
                    setting = false
                    if (sent) settings.markHanded()
                    activity.toast(if (sent) "已交给系统时钟：${RoutineAlarmRules.weekly(plan).size} 个闹钟" else "没有找到可以设闹钟的时钟 App")
                }
            },
            enabled = plan.isNotEmpty() && !setting, modifier = Modifier.fillMaxWidth(),
        ) { Text(if (setting) "正在设置…" else "设到系统时钟") }
        OutlinedButton(
            onClick = {
                runCatching { activity.startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS)) }.onFailure { activity.toast("没有找到时钟 App") }
            },
            modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
        ) { Text("打开时钟查看或删除") }
        Text(
            "每个星期几按接下来这一周各设一个每周重复的闹钟；单双周、放假或调课让时间变了，回来再点一次就行。" +
                "稍后再响的时长、铃声和静音时响不响由系统时钟决定；要跳过某一次，在时钟里关掉那一次即可（多数时钟会在响铃前提前提醒）。",
            fontSize = 12.sp, lineHeight = 17.sp, color = meta, modifier = Modifier.padding(top = 10.dp),
        )
    }
    editing?.let { case -> AlarmCaseEditor(settings, case) { editing = null } }
}

private fun kindIcon(kind: String): ImageVector = if (kind == "morning") Icons.Rounded.WbTwilight else Icons.Rounded.Bedtime

@Composable
private fun AlarmSurface(content: @Composable () -> Unit) {
    val primary = MaterialTheme.colorScheme.primary
    val shape = RoundedCornerShape(24.dp)
    Column(
        Modifier.fillMaxWidth().clip(shape).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
            .border(1.dp, primary.copy(alpha = 0.10f), shape).padding(18.dp),
    ) { content() }
}

/** One alarm: its switch, what it does next, and a row for each of its two cases. */
@Composable
private fun AlarmCard(
    settings: RoutineAlarmSettings, kind: String, plan: List<RoutineAlarmRules.Planned>, today: String,
    onEdit: (RoutineAlarmRules.Case) -> Unit,
) {
    val primary = MaterialTheme.colorScheme.primary
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    val on = settings.isOn(kind)
    val title = if (kind == "morning") "早课闹钟" else "午休闹钟"
    AlarmSurface {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(46.dp).clip(RoundedCornerShape(15.dp)).background(primary.copy(alpha = 0.10f)), contentAlignment = Alignment.Center) {
                Icon(kindIcon(kind), contentDescription = null, tint = primary, modifier = Modifier.size(24.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(if (kind == "morning") "早课早起，没课多睡一会儿" else "休息一下，下午也有精神", fontSize = 12.sp, color = meta)
            }
            Switch(checked = on, onCheckedChange = { settings.setOn(kind, it) }, modifier = Modifier.semantics { contentDescription = title })
        }
        // The one place in the card that says what the alarm is doing.
        val next = plan.firstOrNull { it.kind == kind }
        val anyCase = if (kind == "morning") settings.morningClassOn || settings.morningFreeOn else settings.napClassOn || settings.napFreeOn
        val (status, icon) = when {
            !on || !anyCase -> "已关闭" to Icons.Rounded.NotificationsOff
            next != null -> "下一次 ${RoutineAlarmRules.whenText(next, today)}" to Icons.Rounded.NotificationsActive
            else -> "暂时没有要响的闹钟" to Icons.Rounded.Notifications
        }
        Row(Modifier.padding(top = 14.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = primary, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(status, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
        val cases = if (kind == "morning") listOf(RoutineAlarmRules.Case.MorningClass, RoutineAlarmRules.Case.MorningFree)
        else listOf(RoutineAlarmRules.Case.NapClass, RoutineAlarmRules.Case.NapFree)
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(primary.copy(alpha = 0.07f))) {
            cases.forEachIndexed { index, case ->
                if (index > 0) Box(Modifier.padding(start = 14.dp).fillMaxWidth().height(1.dp).background(primary.copy(alpha = 0.12f)))
                val caseOn = settings.isOn(case)
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable { onEdit(case) }.padding(horizontal = 14.dp, vertical = 8.dp)
                        .semantics { contentDescription = "$title，${case.title}，${if (caseOn) RoutineAlarmRules.valueText(case, settings.value(case)) else "不响铃"}" },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(case.title, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    Text(
                        if (caseOn) RoutineAlarmRules.valueText(case, settings.value(case)) else "不响",
                        fontSize = if (caseOn) 17.sp else 15.sp, fontWeight = if (caseOn) FontWeight.SemiBold else FontWeight.Normal,
                        color = if (caseOn && on) MaterialTheme.colorScheme.onSurface else meta,
                    )
                    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = null, tint = meta.copy(alpha = 0.6f))
                }
            }
        }
    }
}

/** 节假日响铃: the switch beside what switching it off does. */
@Composable
private fun HolidaysCard(settings: RoutineAlarmSettings) {
    AlarmSurface {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.CalendarMonth, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("节假日响铃", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text("关闭后周末和放假日不响铃，调休补班日照常。", fontSize = 12.sp, lineHeight = 16.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Switch(checked = settings.holidaysOn, onCheckedChange = settings::setHolidays,
                modifier = Modifier.semantics { contentDescription = "节假日响铃" })
        }
    }
}

/** One case of an alarm: whether it rings, and how early (with a class) or at what time (without). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AlarmCaseEditor(settings: RoutineAlarmSettings, case: RoutineAlarmRules.Case, onDismiss: () -> Unit) {
    var on by remember { mutableStateOf(settings.isOn(case)) }
    var lead by remember { mutableIntStateOf(settings.value(case)) }
    val initial = settings.value(case)
    val time = rememberTimePickerState(initialHour = initial / 60, initialMinute = initial % 60, is24Hour = true)
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    CpuAlertDialog(
        onDismissRequest = onDismiss,
        title = { Text((if (case.kind == "morning") "早课闹钟 · " else "午休闹钟 · ") + case.title) },
        text = {
            Column {
                SettingsSwitchRow("响铃", on) { on = it }
                if (case.hasClass) {
                    Text(if (case.kind == "morning") "在上午第一节课前" else "在午休后第一节课前（上午的课一直上到下午时不响）",
                        fontSize = 12.sp, lineHeight = 16.sp, color = meta, modifier = Modifier.padding(vertical = 6.dp))
                    val leads = if (case.kind == "morning") RoutineAlarmRules.MORNING_LEADS else RoutineAlarmRules.NAP_LEADS
                    SettingsSegmented(leads.map { it.toString() to RoutineAlarmRules.leadText(it) }, lead.toString()) { lead = it.toInt() }
                } else {
                    Text(if (case.kind == "morning") "这天上午没有课时，在这个时间响；正赶上一节课时不响。" else "这天下午没有课时，在这个时间响；正赶上一节课时不响。",
                        fontSize = 12.sp, lineHeight = 16.sp, color = meta, modifier = Modifier.padding(vertical = 6.dp))
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TimePicker(state = time) }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                settings.set(case, on, if (case.hasClass) lead else time.hour * 60 + time.minute)
                onDismiss()
            }) { Text("完成") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}
