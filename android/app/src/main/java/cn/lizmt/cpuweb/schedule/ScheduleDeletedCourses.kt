package cn.lizmt.cpuweb.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Undo
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * 已删除的课程 (iOS 4.22 `ScheduleDeletedCoursesView`): academic courses the
 * user deleted this term, each with 恢复. The timetable has already left a
 * deleted course out, so the list is read from the saved keys themselves. A
 * course that was edited also hides its original, but its edited copy stands
 * in for it and is put back with 恢复教务原始安排 in its own editor, so it is
 * not listed here.
 */
data class DeletedCourse(
    val key: String,
    val name: String,
    val day: Int?,
    val startSlot: Int?,
    val endSlot: Int?,
    val teacher: String,
    val location: String,
    val weeks: String,
) {
    /** 「周三 第3-4节」. */
    val slotText: String
        get() {
            val dayText = day?.let { WEEKDAY_NAMES[it - 1] }.orEmpty()
            val start = startSlot ?: return dayText
            val end = endSlot ?: start
            val slots = if (end == start) "第${start}节" else "第$start-${end}节"
            return if (dayText.isEmpty()) slots else "$dayText $slots"
        }

    val details: String get() = listOf(weeks, teacher, location).filter { it.isNotEmpty() }.joinToString(" · ")

    companion object {
        private val WEEKDAY_NAMES = listOf("周一", "周二", "周三", "周四", "周五", "周六", "周日")

        /** A saved key, `jwxt|day|bigSlot|start|end|name|teacher|room|weeks`; another form is shown by itself. */
        fun parse(key: String): DeletedCourse {
            val parts = key.split('|').map { it.trim() }
            if (parts.size < 9 || parts[0] != "jwxt") return DeletedCourse(key, key, null, null, null, "", "", "")
            val bigSlot = parts[2].toIntOrNull()
            return DeletedCourse(
                key = key,
                name = parts[5].ifEmpty { "未命名课程" },
                day = parts[1].toIntOrNull()?.takeIf { it in 1..7 },
                startSlot = parts[3].toIntOrNull() ?: bigSlot?.let { it * 2 - 1 },
                endSlot = parts[4].toIntOrNull() ?: bigSlot?.let { it * 2 },
                teacher = parts[6],
                location = parts[7],
                // A name or room may hold "|" itself; the weeks are always last.
                weeks = if (parts.size == 9) parts[8] else parts.last(),
            )
        }

        /** The hidden keys no edited copy on the timetable stands in for, once each, in the order they were deleted. */
        fun list(hidden: List<String>, cells: List<ScheduleCell>): List<DeletedCourse> {
            val replaced = cells.flatMap { cell -> cell.courses.mapNotNull { it.sourceKey } }.toSet()
            return hidden.filter { it.isNotEmpty() && it !in replaced }.distinct().map(::parse)
        }
    }
}

@Composable
internal fun DeletedCoursesSheet(store: ScheduleStore, model: CourseEditorModel, onDismiss: () -> Unit) {
    var restoring by remember { mutableStateOf<String?>(null) }
    var restored by remember { mutableStateOf(0) }
    // An edit session lists the hidden keys; a restore ends the session, so a new one is opened to list the rest.
    LaunchedEffect(model.visible, model.busy) {
        if (!model.visible && !model.busy) {
            if (restoring != null) {
                restoring = null
                restored += 1
            }
            model.open(store, null)
        }
    }
    LaunchedEffect(model.error) { if (model.error.isNotEmpty()) restoring = null }
    val loading = model.session.isEmpty() && model.error.isEmpty() && store.result != null
    val courses = if (loading) emptyList() else DeletedCourse.list(model.hidden.map { it.key }, store.result?.cells.orEmpty())
    val meta = MaterialTheme.colorScheme.onSurfaceVariant
    ScheduleSheetContainer({ model.cancel(); onDismiss() }) {
        SheetTitle("已删除的课程")
        when {
            loading -> Row(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalArrangement = androidx.compose.foundation.layout.Arrangement.Center) {
                CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
            }
            store.result == null -> Text("课表还没有加载完，请刷新后再试。", fontSize = 14.sp, color = meta)
            model.error.isNotEmpty() && model.session.isEmpty() -> Text(model.error, fontSize = 14.sp, color = MaterialTheme.colorScheme.error)
            courses.isEmpty() -> Column(Modifier.fillMaxWidth().padding(vertical = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Icon(Icons.Rounded.VisibilityOff, contentDescription = null, tint = meta, modifier = Modifier.size(36.dp))
                Spacer(Modifier.size(10.dp))
                Text("没有删除的课程", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text("删除的教务课程会收在这里，可随时恢复。", fontSize = 13.sp, color = meta, modifier = Modifier.padding(top = 4.dp))
            }
            else -> {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f))
                    .padding(horizontal = 14.dp, vertical = 4.dp)) {
                    courses.forEach { course ->
                        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(course.name, fontSize = 15.sp)
                                if (course.slotText.isNotEmpty()) Text(course.slotText, fontSize = 12.sp, color = meta)
                                if (course.details.isNotEmpty()) Text(course.details, fontSize = 12.sp, color = meta, maxLines = 2)
                            }
                            Spacer(Modifier.width(8.dp))
                            if (restoring == course.key) {
                                CircularProgressIndicator(Modifier.size(18.dp).padding(end = 8.dp), strokeWidth = 2.dp)
                            } else {
                                TextButton(
                                    onClick = {
                                        restoring = course.key
                                        model.submit("restoreHidden", course.key)
                                    },
                                    enabled = restoring == null && !model.busy,
                                    modifier = Modifier.semantics { contentDescription = "恢复${course.name}" },
                                ) {
                                    Icon(Icons.AutoMirrored.Rounded.Undo, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("恢复", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
                Text("恢复后，课程回到原时段；和别的课同时上时，轻点课程可选择优先显示哪门。",
                    fontSize = 12.sp, lineHeight = 17.sp, color = meta, modifier = Modifier.padding(top = 10.dp))
            }
        }
        if (model.error.isNotEmpty() && model.session.isNotEmpty()) {
            Text(model.error, fontSize = 13.sp, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 8.dp))
        }
        if (restored > 0) Text("已恢复 $restored 门，课表正在刷新。", fontSize = 12.sp, color = meta, modifier = Modifier.padding(top = 8.dp))
    }
}
