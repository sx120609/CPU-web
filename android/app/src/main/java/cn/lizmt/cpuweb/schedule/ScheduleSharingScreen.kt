package cn.lizmt.cpuweb.schedule

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.animation.Crossfade
import kotlinx.coroutines.delay
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

/**
 * "共享课表": the user's own share code on top, the timetables other people
 * shared with them below (iOS `NativeScheduleSharingView`).
 */
@Composable
fun ScheduleSharingSheet(activity: MainActivity, store: ScheduleStore, onDismiss: () -> Unit, onOpen: (String) -> Unit) {
    val sharing = activity.sharing
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var importing by remember { mutableStateOf(DebugScheduleFixture.shareImportCode != null) }
    /** The code just copied; its button shows a check for a moment. */
    var copied by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(copied) {
        if (copied != null) {
            delay(1500)
            copied = null
        }
    }
    val clipboard = LocalClipboardManager.current
    var revokeTarget by remember { mutableStateOf<ShareMeta?>(null) }
    var removeTarget by remember { mutableStateOf<SharedSchedule?>(null) }
    var renameTarget by remember { mutableStateOf<SharedSchedule?>(null) }
    var renameText by remember { mutableStateOf("") }
    val semester = store.selectedSemester.ifEmpty { store.result?.currentSemester.orEmpty() }
    val semesterLabel = store.semesterOptions().firstOrNull { it.value == semester }?.label?.takeIf { it.isNotBlank() } ?: semester
    // Courses counted by name in the term on screen, from the whole-semester copy the
    // timetable already holds; nothing is loaded for this. The server counts meetings.
    val ownCourseCount = store.completeSnapshot()?.data?.takeIf { it.currentSemester == semester }?.let { SharedSchedule.courseCount(it.cells) }

    // Either may fail offline; the saved state stays on screen.
    LaunchedEffect(Unit) {
        runCatching { sharing.loadMine() }
        sharing.refresh()
    }

    fun perform(work: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = ""
        notice = ""
        scope.launch {
            try {
                work()
            } catch (failure: ShareRequestException) {
                error = failure.message.orEmpty()
            } catch (failure: SharedScheduleException) {
                error = failure.message.orEmpty()
            } finally {
                busy = false
            }
        }
    }

    fun publish() = perform {
        val result = sharing.publish(store.completeSnapshot())
        notice = when {
            result.created -> "分享码已生成，发给朋友就能看到你的课表。"
            result.changed -> "分享内容已更新，对方下次打开就能看到。"
            else -> "分享内容已经是最新的。"
        }
    }

    revokeTarget?.let { target ->
        CpuAlertDialog(
            onDismissRequest = { revokeTarget = null },
            title = { Text("撤销这个分享码？") },
            text = { Text("撤销后这个码立刻失效，服务器上的课表副本也会删除。已经保存到对方设备上的课表不会消失，只是不再更新。") },
            confirmButton = {
                TextButton(onClick = {
                    revokeTarget = null
                    perform {
                        sharing.revoke(target.code)
                        notice = "分享码 ${target.code} 已撤销。"
                    }
                }) { Text("撤销并删除", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { revokeTarget = null }) { Text("取消") } },
        )
    }
    removeTarget?.let { target ->
        CpuAlertDialog(
            onDismissRequest = { removeTarget = null },
            title = { Text("移除共享课表「${target.name}」？") },
            text = { Text("仅从你的列表移除，不影响对方课表。") },
            confirmButton = {
                TextButton(onClick = {
                    removeTarget = null
                    sharing.remove(target.meta.code)
                }) { Text("移除课表", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { removeTarget = null }) { Text("取消") } },
        )
    }
    renameTarget?.let { target ->
        CpuAlertDialog(
            onDismissRequest = { renameTarget = null },
            title = { Text("修改备注") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = renameText, onValueChange = { renameText = it.take(40) }, label = { Text("备注") }, singleLine = true)
                    Text("备注只保存在这台设备上，对方看不到。", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    sharing.rename(target.meta.code, renameText)
                    renameTarget = null
                }) { Text("保存") }
            },
            dismissButton = { TextButton(onClick = { renameTarget = null }) { Text("取消") } },
        )
    }

    ScheduleSheetContainer(onDismiss) {
        if (importing) {
            ShareImportForm(sharing, onBack = { importing = false })
        } else {
        SheetTitle("共享课表")
        SectionLabel("分享我的课表")
        val share = sharing.share(semester)
        if (share != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    SelectionContainer {
                        Text(share.code, fontSize = 30.sp, letterSpacing = 3.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Monospace,
                            modifier = Modifier.semantics { contentDescription = "分享码 " + share.code.toList().joinToString(" ") })
                    }
                    Text(
                        listOfNotNull(semesterLabel, ownCourseCount?.let { "$it 门课" }, SharedSchedule.updatedText(share.updatedAt)).joinToString(" · "),
                        fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                val done = copied == share.code
                IconButton(onClick = {
                    clipboard.setText(AnnotatedString(share.code))
                    copied = share.code
                }, modifier = Modifier.semantics { stateDescription = if (done) "已复制" else "" }) {
                    Crossfade(done, label = "copied") { check ->
                        Icon(if (check) Icons.Rounded.Check else Icons.Rounded.ContentCopy, contentDescription = "复制分享码",
                            tint = if (check) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp))
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            Button(onClick = {
                val intent = Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, SharedSchedule.invitation(share.code, AppConfig.origin))
                runCatching { activity.startActivity(Intent.createChooser(intent, "发送分享码")) }.onFailure { activity.toast("分享面板暂时不可用") }
            }, modifier = Modifier.fillMaxWidth()) { Text("发送给朋友") }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FilledTonalButton(onClick = { publish() }, enabled = !busy, modifier = Modifier.weight(1f)) { Text("更新分享内容") }
                OutlinedButton(onClick = { revokeTarget = share }, enabled = !busy) { Text("撤销分享", color = MaterialTheme.colorScheme.error) }
            }
        } else {
            Button(onClick = { publish() }, enabled = !busy && store.result != null, modifier = Modifier.fillMaxWidth()) { Text("生成分享码") }
        }
        if (busy) {
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                Text("正在处理…", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (notice.isNotEmpty()) Text(notice, fontSize = 12.sp, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 8.dp))
        if (error.isNotEmpty()) Text(error, fontSize = 12.sp, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 8.dp))
        Footnote("拿到分享码的人不用登录就能看「$semesterLabel」的课表；课表变了点「更新分享内容」。")

        val others = sharing.mine.filter { it.semester != semester }
        if (others.isNotEmpty()) {
            SectionLabel("其他学期的分享码")
            others.forEach { other ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(other.code, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Medium)
                        // The server's count is of meetings, not courses, so another term's code shows only its term.
                        Text(other.semester, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    TextButton(onClick = { revokeTarget = other }, enabled = !busy) { Text("撤销", color = MaterialTheme.colorScheme.error) }
                }
            }
        }

        SectionLabel("共享给我的课表")
        sharing.library.schedules.forEach { schedule ->
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable {
                    onDismiss()
                    onOpen(schedule.meta.code)
                }.semantics { contentDescription = "打开共享课表 ${schedule.name}" }.padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(Modifier.size(34.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Group, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                }
                Column(Modifier.weight(1f)) {
                    Text(schedule.name, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (schedule.revoked) {
                        Text("分享已撤销，不会再更新", fontSize = 12.sp, color = MaterialTheme.colorScheme.tertiary)
                    } else {
                        Text(sharedSummary(schedule), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1,
                            overflow = TextOverflow.Ellipsis)
                    }
                }
                // 备注 and 移除 in plain sight (iOS 4.22).
                Row(
                    Modifier.clip(CircleShape).background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.06f)),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(40.dp, 32.dp).clickable {
                        renameText = schedule.remark
                        renameTarget = schedule
                    }.semantics { contentDescription = "编辑共享课表「${schedule.name}」的备注" }, contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.Edit, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
                    }
                    Box(Modifier.size(0.5.dp, 14.dp).background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.18f)))
                    Box(Modifier.size(40.dp, 32.dp).clickable { removeTarget = schedule }
                        .semantics { contentDescription = "移除共享课表「${schedule.name}」" }, contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.DeleteOutline, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
        TextButton(onClick = { importing = true }) { Text("＋ 用分享码导入") }
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Spacer(Modifier.height(18.dp))
    Text(text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(8.dp))
}

@Composable
private fun Footnote(text: String) {
    Text(text, fontSize = 12.sp, lineHeight = 17.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp))
}

/** The remark is the title; the nickname is worth a line only when it differs. */
internal fun sharedSummary(schedule: SharedSchedule): String = listOfNotNull(
    schedule.meta.ownerName?.takeIf { it != schedule.name }?.let { "来自 $it" },
    "${schedule.courseCount} 门课",
    // When this device last received it, not when the publisher last saved it.
    schedule.receivedText(),
).joinToString(" · ")

/** Type a code, look at what it is, name it, keep it (iOS 4.22 `NativeScheduleShareImportView`). */
@Composable
private fun ShareImportForm(sharing: ScheduleSharing, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf(TextFieldValue(DebugScheduleFixture.shareImportCode.orEmpty())) }
    var remark by remember { mutableStateOf("") }
    var preview by remember { mutableStateOf<SharedSchedule?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val focus = LocalFocusManager.current
    val complete = code.text.length == ShareCodeInput.LENGTH
    val meta = MaterialTheme.colorScheme.onSurfaceVariant

    fun load() {
        // Reads the code as it is now: the keyboard's Go arrives through a callback made earlier.
        if (code.text.length != ShareCodeInput.LENGTH || loading) return
        // A whole code goes: the keyboard steps aside for the preview below.
        focus.clearFocus()
        loading = true
        error = ""
        val input = code.text
        scope.launch {
            try {
                val schedule = sharing.preview(input)
                if (input == code.text) {
                    sharing.library.schedules.firstOrNull { it.meta.code == schedule.meta.code }?.let { remark = it.remark }
                    preview = schedule
                }
            } catch (failure: ShareRequestException) {
                error = failure.message.orEmpty()
            } catch (failure: SharedScheduleException) {
                error = failure.message.orEmpty()
            } finally {
                loading = false
            }
        }
    }
    // A debug launch with a code in hand looks it up straight away.
    LaunchedEffect(Unit) { if (DebugScheduleFixture.shareImportCode != null) load() }

    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(if (preview == null) "用分享码导入" else "确认课表", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold,
            modifier = Modifier.weight(1f))
        TextButton(onClick = onBack, enabled = !loading) { Text("返回") }
    }
    Spacer(Modifier.height(10.dp))
    ShareCodeField(code, onValueChange = {
        if (it.text != code.text) {
            preview = null
            error = ""
        }
        code = it
    }, onSubmit = { load() }, enabled = !loading)
    Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Rounded.Sync, contentDescription = null, tint = meta, modifier = Modifier.size(14.dp))
        Spacer(Modifier.width(4.dp))
        Text("对方更新课表后，会自动同步。", fontSize = 12.sp, lineHeight = 17.sp, color = meta)
    }
    Text("分享码由对方在「课表 → 更多 → 共享课表」里生成，也可以直接粘贴分享链接。", fontSize = 12.sp, lineHeight = 17.sp, color = meta,
        modifier = Modifier.padding(top = 2.dp))
    Spacer(Modifier.height(14.dp))
    FilledTonalButton(onClick = ::load, enabled = !loading && complete, modifier = Modifier.fillMaxWidth()) {
        Text("预览课表")
        if (loading) {
            Spacer(Modifier.width(8.dp))
            CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
        }
    }
    if (error.isNotEmpty()) {
        Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.WarningAmber, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(5.dp))
            Text(error, fontSize = 12.sp, color = MaterialTheme.colorScheme.error)
        }
    }
    preview?.let { schedule ->
        val saved = sharing.library.contains(schedule.meta.code)
        SectionLabel("这份课表")
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .padding(horizontal = 14.dp, vertical = 6.dp)) {
            listOf(
                "来自" to (schedule.meta.ownerName ?: "没有留昵称"),
                "学期" to schedule.meta.semester,
                "课程" to "${schedule.courseCount} 门",
                "教学周" to "${schedule.weeks.size} 周",
            ).forEachIndexed { index, (label, value) ->
                if (index > 0) HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f))
                Row(Modifier.fillMaxWidth().padding(vertical = 9.dp)) {
                    Text(label, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    Text(value, fontSize = 15.sp, color = meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        if (saved) Footnote("这份课表已添加。更新后换成对方现在的课表，备注保留。")
        SectionLabel("备注")
        OutlinedTextField(
            value = remark, onValueChange = { remark = it.take(40) }, singleLine = true,
            placeholder = { Text("输入课表备注") },
            modifier = Modifier.fillMaxWidth(),
        )
        Footnote("备注仅自己可见，填好才能导入，用来在列表里认出这份课表。")
        Spacer(Modifier.height(12.dp))
        Button(
            onClick = {
                sharing.save(schedule, remark)
                onBack()
            },
            enabled = remark.isNotBlank(),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) { Text(if (saved) "更新" else "确认导入") }
    }
}

/**
 * Somebody else's timetable, over the user's own and read-only. It runs on
 * its own store, so nothing here reaches the user's widgets or archive.
 */
@Composable
fun SharedScheduleScreen(activity: MainActivity, code: String, onClose: () -> Unit) {
    val sharing = activity.sharing
    val current = sharing.library.schedules.firstOrNull { it.meta.code == code }
    if (current == null) {
        LaunchedEffect(code) { onClose() }
        return
    }
    val scope = rememberCoroutineScope()
    val store = remember(code) {
        ScheduleStore(scope, readOnly = true).apply {
            // Always the saved copy as it is now, so a refresh shows up here.
            loader = { (sharing.library.schedules.firstOrNull { it.meta.code == code } ?: current).snapshot() }
            markBridgeReady()
        }
    }
    LaunchedEffect(code) { sharing.refresh() }
    LaunchedEffect(current.meta.updatedAt, current.remark) { if (store.result != null) store.load(true) }
    BackHandler(onBack = onClose)
    val colors = LocalScheduleColors.current
    Column(Modifier.fillMaxSize().consumesTouches().background(colors.page)) {
        Row(
            Modifier.fillMaxWidth().background(colors.surface).statusBarsPadding().padding(start = 16.dp, end = 6.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Rounded.Group, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
            Column(Modifier.weight(1f)) {
                Text(current.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = colors.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (current.revoked) "分享已撤销，不会再更新" else "共享课表 · 只能查看", fontSize = 11.sp,
                    color = if (current.revoked) MaterialTheme.colorScheme.tertiary else colors.secondary)
            }
            TextButton(onClick = onClose) { Text("关闭", fontWeight = FontWeight.SemiBold) }
        }
        HorizontalDivider(color = colors.divider)
        Box(Modifier.weight(1f).fillMaxWidth()) { ScheduleSurface(activity, store, onOpenShared = null) }
    }
}
