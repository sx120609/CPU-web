package cn.lizmt.cpuweb.schedule

import androidx.compose.foundation.layout.statusBarsPadding
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScheduleSheetContainer(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    CpuBottomSheet(modifier = Modifier.statusBarsPadding(), onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 28.dp)) {
            content()
        }
    }
}

@Composable
fun SheetTitle(text: String) {
    Text(text, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    Spacer(Modifier.height(14.dp))
}

@Composable
fun OverlapSheet(blocks: List<CourseBlock>, palette: String, onDismiss: () -> Unit, onSelect: (CourseBlock) -> Unit) {
    val colors = LocalScheduleColors.current
    ScheduleSheetContainer(onDismiss) {
        SheetTitle("同一时段的课程")
        blocks.forEach { block ->
            val tone = scheduleCardTone(block.course.name, palette, colors.dark)
            Row(
                Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(12.dp)).background(Color(tone.fill))
                    .border(1.dp, Color(tone.border), RoundedCornerShape(12.dp)).clickable { onSelect(block) }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(block.course.name, fontWeight = FontWeight.Medium, color = Color(tone.text))
                    Text(
                        listOf(ScheduleStyleTime.location(block.course.location) ?: "地点待定", block.course.slotNote.orEmpty()).filter { it.isNotEmpty() }.joinToString(" · "),
                        fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WeekPickerSheet(store: ScheduleStore, onDismiss: () -> Unit) {
    val colors = LocalScheduleColors.current
    val current = store.weekOptions().firstOrNull { store.isCurrentWeek(it.value) }?.value
    CpuBottomSheet(
        modifier = Modifier.statusBarsPadding(),
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        dragHandle = {
            Box(Modifier.padding(vertical = 8.dp).size(width = 28.dp, height = 3.dp)
                .clip(CircleShape).background(colors.secondary.copy(alpha = 0.3f)))
        },
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 16.dp)) {
            Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("选择周次", fontSize = 15.sp, lineHeight = 20.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                TextButton(onClick = { onDismiss(); store.returnToCurrentWeek() }, modifier = Modifier.height(32.dp),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 4.dp)) {
                    Text("回到本周", fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.sp, color = colors.accent)
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                store.weekOptions().chunked(6).forEach { weeks ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        weeks.forEach { week ->
                            val chosen = week.value == store.selectedWeek
                            Box(
                                Modifier.weight(1f).height(36.dp).clip(RoundedCornerShape(8.dp))
                                    .background(if (chosen) colors.accent else colors.softSurface.copy(alpha = 0.65f))
                                    .border(if (week.value == current && !chosen) 1.dp else 0.dp,
                                        if (week.value == current && !chosen) colors.accent else Color.Transparent, RoundedCornerShape(8.dp))
                                    .clickable { onDismiss(); store.selectWeek(week.value) }
                                    .semantics { contentDescription = "第${week.value}周"; selected = chosen },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(week.value, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.sp, fontWeight = if (chosen) FontWeight.SemiBold else FontWeight.Medium,
                                    color = if (chosen) Color.White else colors.text)
                            }
                        }
                        repeat(6 - weeks.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
    }
}

@Composable
fun PaletteChoices(selected: String, allowCustom: Boolean = false, customColor: Int = DEFAULT_CUSTOM_COLOR, onSelect: (String) -> Unit) {
    var picking by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        SCHEDULE_THEME_ORDER.forEach { theme ->
            val swatch = if (theme == "color-glass") {
                Modifier.background(Brush.linearGradient(listOf(Color(0xFF78C9AF), Color(0xFF74A5F5), Color(0xFFB696E9), Color(0xFFEC9BB7))), CircleShape)
            } else {
                Modifier.background(Color(parseHexColor(schedulePalette(theme).accent)), CircleShape)
            }
            PaletteSwatch(scheduleThemeLabel(theme), selected == theme, swatch) { onSelect(theme) }
        }
        // 自定义 (iOS 4.22): the colour last picked, or a ring of hues before there is one.
        if (allowCustom) {
            val current = customPaletteColor(selected)
            val swatch = if (current != null) Modifier.background(Color(0xFF000000.toInt() or current), CircleShape)
            else Modifier.background(Brush.sweepGradient(listOf(Color(0xFFE5484D), Color(0xFFF5A524), Color(0xFF30A46C), Color(0xFF0091FF), Color(0xFF8E4EC6), Color(0xFFE5484D))), CircleShape)
            PaletteSwatch("自定义", current != null, swatch) { picking = true }
        }
    }
    if (picking) {
        CustomColorDialog(customPaletteColor(selected) ?: customColor, onDismiss = { picking = false }) {
            picking = false
            onSelect(customPaletteKey(it))
        }
    }
}

@Composable
private fun PaletteSwatch(label: String, chosen: Boolean, swatch: Modifier, onClick: () -> Unit) {
    Column(
        Modifier.width(52.dp).clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick)
            .semantics { contentDescription = label + "配色"; this.selected = chosen }
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(36.dp).border(1.5.dp, if (chosen) MaterialTheme.colorScheme.primary else Color.Transparent, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(26.dp).clip(CircleShape).then(swatch))
        }
        Spacer(Modifier.height(4.dp))
        Text(label, fontSize = 11.sp,
            color = if (chosen) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/**
 * 自定义主题色: a few colours to start from, then 色相 and 深浅 to settle it.
 * Lightness is held to the range where course text on the pale fill still
 * reads, so any pick works as a timetable theme.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CustomColorDialog(initial: Int, onDismiss: () -> Unit, onPick: (Int) -> Unit) {
    val start = FloatArray(3).also { androidx.core.graphics.ColorUtils.colorToHSL(0xFF000000.toInt() or initial, it) }
    var hue by androidx.compose.runtime.remember { androidx.compose.runtime.mutableFloatStateOf(start[0]) }
    var saturation by androidx.compose.runtime.remember { androidx.compose.runtime.mutableFloatStateOf(start[1].coerceIn(0f, 1f)) }
    var lightness by androidx.compose.runtime.remember { androidx.compose.runtime.mutableFloatStateOf(start[2].coerceIn(CUSTOM_LIGHTNESS.start, CUSTOM_LIGHTNESS.endInclusive)) }
    val color = androidx.core.graphics.ColorUtils.HSLToColor(floatArrayOf(hue, saturation, lightness)) and 0xFFFFFF
    val presets = listOf(0x0F8F7F, 0x2F6FE4, 0x5B5BD6, 0x8E4EC6, 0xD6409F, 0xE5484D, 0xF76B15, 0xC28A00, 0x30A46C, 0x12A594, 0x0091FF, 0x5E6470)
    CpuAlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("自定义主题色") },
        text = {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xFF000000.toInt() or color)))
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text("课程、今天和当前时间线都用这个颜色", fontSize = 13.sp, lineHeight = 17.sp)
                        Text("#%06X".format(color), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                Spacer(Modifier.height(12.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    presets.forEach { preset ->
                        val chosen = preset == color
                        Box(
                            Modifier.size(30.dp).border(1.5.dp, if (chosen) MaterialTheme.colorScheme.onSurface else Color.Transparent, CircleShape)
                                .padding(3.dp).clip(CircleShape).background(Color(0xFF000000.toInt() or preset))
                                .clickable {
                                    val hsl = FloatArray(3).also { androidx.core.graphics.ColorUtils.colorToHSL(0xFF000000.toInt() or preset, it) }
                                    hue = hsl[0]; saturation = hsl[1]; lightness = hsl[2].coerceIn(CUSTOM_LIGHTNESS.start, CUSTOM_LIGHTNESS.endInclusive)
                                }
                                .semantics { contentDescription = "#%06X".format(preset) },
                        )
                    }
                }
                Text("色相", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 12.dp))
                Box(Modifier.fillMaxWidth().padding(horizontal = 10.dp).height(8.dp).clip(RoundedCornerShape(4.dp))
                    .background(Brush.horizontalGradient((0..6).map { Color(androidx.core.graphics.ColorUtils.HSLToColor(floatArrayOf(it * 60f % 360f, saturation.coerceAtLeast(0.5f), 0.5f))) })))
                Slider(value = hue, onValueChange = { hue = it }, valueRange = 0f..359f, modifier = Modifier.semantics { contentDescription = "色相" })
                Text("鲜艳", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Slider(value = saturation, onValueChange = { saturation = it }, valueRange = 0f..1f, modifier = Modifier.semantics { contentDescription = "鲜艳程度" })
                Text("深浅", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Slider(value = lightness, onValueChange = { lightness = it }, valueRange = CUSTOM_LIGHTNESS, modifier = Modifier.semantics { contentDescription = "深浅" })
            }
        },
        confirmButton = { TextButton(onClick = { onPick(color) }) { Text("使用") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}

private val CUSTOM_LIGHTNESS = 0.22f..0.55f
