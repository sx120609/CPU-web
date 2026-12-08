package cn.lizmt.cpuweb.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import kotlinx.coroutines.launch

/**
 * 更多 → 考试安排 (iOS 4.22): the exams 教务 lists, soonest first with a countdown, then the
 * ones without a time yet and, folded, the ones gone by. Android shows no notifications
 * of its own (vendor systems kill them), so an exam can be added as a 日程 of the user's,
 * the way the Web's 考试 tab does, and reminded through 微信也提醒.
 */
@Composable
internal fun ExamListSheet(activity: MainActivity, focus: String?, onDismiss: () -> Unit) {
    val exams = activity.exams
    val today = LocalDate.now()
    val key = today.toString()
    val ordered = ExamRules.ordered(exams.exams, today)
    val ahead = ordered.filter { it.time?.date?.let { date -> date >= key } == true }
    val undated = ordered.filter { it.time == null }
    val past = ordered.filter { it.time?.date?.let { date -> date < key } == true }
    var showPast by remember { mutableStateOf(false) }
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    ScheduleSheetContainer(onDismiss) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("考试安排", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (exams.loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
        }
        Text(
            listOfNotNull(exams.semester.takeIf { it.isNotEmpty() }?.let { RoutineAlarmRules.termName(it).trim() }, "来自教务和学校公布的考试日程").joinToString(" · "),
            fontSize = 13.sp, color = meta, modifier = Modifier.padding(top = 4.dp, bottom = 14.dp),
        )
        if (exams.error.isNotEmpty()) {
            Text("这次没能更新：${exams.error}", fontSize = 13.sp, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(bottom = 10.dp))
        }
        if (ordered.isEmpty()) {
            Text(if (exams.loading) "正在读取…" else "教务还没有排出考试。", fontSize = 15.sp, color = meta, modifier = Modifier.padding(vertical = 18.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ahead.forEach { ExamRow(activity, it, today, it.id == focus) }
            if (undated.isNotEmpty()) {
                Text("时间待定", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = meta, modifier = Modifier.padding(top = 6.dp))
                undated.forEach { ExamRow(activity, it, today, it.id == focus) }
            }
            if (past.isNotEmpty()) {
                Text(
                    if (showPast) "已结束 · ${past.size}" else "已结束 · ${past.size}  展开",
                    fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = meta,
                    modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable { showPast = !showPast }.padding(vertical = 6.dp),
                )
                if (showPast) past.forEach { ExamRow(activity, it, today, false, Modifier.alpha(0.6f)) }
            }
        }
        Spacer(Modifier.height(14.dp))
        Text(
            "还没考的考试会画进课表的周、日、月视图和桌面日程小组件。想要提醒：点「加入日程」，在日程与待办里打开「微信也提醒」，提前一天推到微信服务号。",
            fontSize = 12.sp, lineHeight = 17.sp, color = meta,
        )
    }
}

@Composable
private fun ExamRow(activity: MainActivity, exam: NativeExam, today: LocalDate, focused: Boolean, modifier: Modifier = Modifier) {
    val scheme = MaterialTheme.colorScheme
    val meta = scheme.onSurfaceVariant
    val time = exam.time
    val days = time?.let { ExamRules.daysUntil(it.date, today) }
    val accent = when {
        days == null || days < 0 -> meta
        days <= 3 -> Color(0xFFE5484D)
        days <= 7 -> Color(0xFFE08A1E)
        else -> scheme.primary
    }
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf(false) }
    val draft = ExamRules.agendaDraft(exam)
    val existing = ExamRules.covered(exam, activity.agenda.items)
    val state = when {
        existing == null -> "加入日程"
        draft != null && existing.title == draft.title && existing.date == draft.date && existing.start == draft.start &&
            existing.end == draft.end && existing.location == draft.location -> "已在日程"
        else -> "更新日程"
    }
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(scheme.surfaceVariant.copy(alpha = 0.55f))
            .then(if (focused) Modifier.border(1.5.dp, scheme.primary, RoundedCornerShape(16.dp)) else Modifier)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(exam.courseName, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 2)
                if (exam.kindText.isNotEmpty()) Text(exam.kindText, fontSize = 12.sp, color = meta)
            }
            if (days != null) {
                Text(
                    ExamRules.countdown(days), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = accent,
                    modifier = Modifier.clip(CircleShape).background(accent.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Schedule, contentDescription = null, tint = meta, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(6.dp))
            Text(
                time?.let { OccurrenceRules.dateText(it.date) + if (it.start.isNotEmpty()) " " + it.start + (if (it.end.isNotEmpty()) "–${it.end}" else "") else "" }
                    ?: exam.examTime.ifEmpty { "时间待定" },
                fontSize = 14.sp,
            )
        }
        if (exam.place.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Place, contentDescription = null, tint = meta, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(6.dp))
            Text(exam.place, fontSize = 14.sp)
        }
        if (draft != null && days != null && days >= 0 && activity.agenda.available) {
            Text(
                if (saving) "正在保存…" else state, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                color = if (state == "已在日程") meta else scheme.primary,
                modifier = Modifier.padding(top = 2.dp).heightIn(min = 32.dp).clip(CircleShape)
                    .then(if (state == "已在日程" || saving) Modifier else Modifier.clickable {
                        saving = true
                        scope.launch {
                            // An exam added earlier keeps its id, so this updates it.
                            val result = activity.agenda.save(draft.copy(id = existing?.id ?: draft.id))
                            saving = false
                            activity.toast(if (result.isSuccess) "已加入日程" else result.exceptionOrNull()?.message ?: "没能保存")
                            activity.agenda.refresh(force = true)
                        }
                    })
                    .border(1.dp, (if (state == "已在日程") meta else scheme.primary).copy(alpha = 0.4f), CircleShape)
                    .padding(horizontal = 14.dp, vertical = 6.dp)
                    .semantics { contentDescription = "$state：${exam.courseName}" },
            )
        }
    }
}
