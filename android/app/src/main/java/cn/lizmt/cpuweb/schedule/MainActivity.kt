package cn.lizmt.cpuweb.schedule

import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import androidx.compose.runtime.snapshotFlow
import android.Manifest
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.compose.ui.platform.ComposeView
import androidx.core.view.doOnPreDraw
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import android.widget.FrameLayout
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock

/**
 * The native shell: a Compose tab bar and timetable over one shared WebView,
 * following the iOS `ios_next` client and the HarmonyOS client.
 */
class MainActivity : ComponentActivity(), WebSessionHost {
    lateinit var web: WebSession
        private set
    lateinit var schedule: ScheduleStore
        private set
    lateinit var shell: ShellCoordinator
        private set
    lateinit var appearance: AppearanceSettings
        private set
    lateinit var style: ScheduleStyleSettings
        private set
    lateinit var widgets: WidgetSettings
        private set
    lateinit var sharing: ScheduleSharing
    lateinit var couple: ScheduleCouple
    lateinit var dorm: ScheduleDormRoom
    /** A sheet a launcher shortcut asked for; the timetable clears it when it shows it. */
    var shortcutSheet by mutableStateOf<String?>(null)
    /** 桌面小组件没按时刷新、该提醒一下；课表页显示提醒后清掉。 */
    var widgetMissNotice by mutableStateOf<WidgetRefreshWatch.Miss?>(null)
    /** 上课闹钟's switches. */
    lateinit var alarms: RoutineAlarmSettings
        private set
    /** 上课灵动岛（实验性）设置。 */
    lateinit var island: CourseIslandSettings
        private set
    /** The saved shared timetable laid over the user's own (叠加到我的课表). */
    lateinit var overlay: OverlayChoice
        private set
    /** A dorm code from a link (or empty) for the timetable to open 宿舍课表 with; null when nothing is asked. */
    var dormRequest by mutableStateOf<String?>(null)
    lateinit var agenda: AgendaRemote
    /** 考试安排 from 教务, drawn as read-only 日程; the 今天 page reads [NativeExams.upcoming]. */
    lateinit var exams: NativeExams
    /** What the timetable opens next: a 日程, a new one or 日程与待办; it clears the request when it shows it. */
    var agendaRequest by mutableStateOf<AgendaRequest?>(null)
    private lateinit var clientStats: ClientStats
    private var reportsClientStats = false
    /** A debug launch on the sample timetable (`debugMockSchedule`): nothing reaches the site. */
    var debugFixture = false
        private set
    private lateinit var legacyBridge: CpuAndroidBridge
    lateinit var nativeWebLayer: NativeWebLayer
        private set

    var imagePreview by mutableStateOf<ImagePreviewRequest?>(null)
    private var fullscreenView: View? = null
    private var exitFullscreen: (() -> Unit)? = null
    var welcomeSeen by mutableStateOf(true)
        private set
    lateinit var updates: AppUpdater
    /** The native 应用更新 sheet. */
    var updateSheetOpen by mutableStateOf(false)

    private var fileCallback: ValueCallback<Array<Uri>?>? = null
    private var permissionCallback: ((Boolean) -> Unit)? = null
    private var notificationPermissionCallback: ((Boolean) -> Unit)? = null

    private val fileChooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val callback = fileCallback ?: return@registerForActivityResult
        fileCallback = null
        callback.onReceiveValue(if (result.resultCode == RESULT_OK) parseChosenFiles(result.data) else null)
    }

    private var pendingCalendar: String? = null

    private val calendarSaver = registerForActivityResult(ActivityResultContracts.CreateDocument("text/calendar")) { uri ->
        val content = pendingCalendar
        pendingCalendar = null
        if (uri == null || content == null) return@registerForActivityResult
        val saved = runCatching {
            contentResolver.openOutputStream(uri, "wt")?.use { it.write(content.toByteArray()) } != null
        }.getOrDefault(false)
        toast(if (saved) "日历文件已保存" else "日历导出失败")
    }

    /** Which appearance the photo being picked is for. */
    private var pickingDarkBackground = false
    /** A new photo was set: the background sheet opens its framing at once. */
    var backgroundToFrame by mutableStateOf<Boolean?>(null)

    private val backgroundPicker = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@registerForActivityResult
        val dark = pickingDarkBackground
        lifecycleScope.launch {
            val result = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { style.importBackground(uri, dark) }
            result.onSuccess {
                style.showBackground(it, dark)
                backgroundToFrame = dark
            }.onFailure { toast(it.message ?: "图片读取失败") }
        }
    }

    /** 小组件背景: a photo for the widgets, kept apart from the timetable's own. */
    private val widgetPhotoPicker = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@registerForActivityResult
        lifecycleScope.launch {
            val bitmap = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                runCatching {
                    val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    contentResolver.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it, null, bounds) }
                    var sample = 1
                    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 900) sample *= 2
                    contentResolver.openInputStream(uri)?.use {
                        android.graphics.BitmapFactory.decodeStream(it, null, android.graphics.BitmapFactory.Options().apply { inSampleSize = sample })
                    }
                }.getOrNull()
            }
            if (bitmap == null) toast("图片读取失败") else widgets.setPhoto(bitmap)
        }
    }

    fun pickWidgetBackground() {
        widgetPhotoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    }

    private val webPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        val callback = permissionCallback ?: return@registerForActivityResult
        permissionCallback = null
        callback(granted.values.all { it })
    }

    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val callback = notificationPermissionCallback ?: return@registerForActivityResult
        notificationPermissionCallback = null
        callback(granted)
    }

    fun hasNotificationPermission(): Boolean = CourseIslandScheduler.hasNotificationPermission(this)

    fun requestNotificationPermission(onResult: (Boolean) -> Unit) {
        if (hasNotificationPermission() || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            onResult(true)
            return
        }
        notificationPermissionCallback?.invoke(false)
        notificationPermissionCallback = onResult
        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    override fun attachBaseContext(newBase: android.content.Context) {
        super.attachBaseContext(newBase)
        applyOverrideConfiguration(nativeConfigurationOverride())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // 先看一眼桌面上的倒计时：下面同步课表会重画小组件，把过期的记录换掉。
        WidgetRefreshWatch.capture(this)
        val coldStart = savedInstanceState == null && ClientStats.claimColdStart()
        val preferences = getSharedPreferences(SHELL_PREFS, MODE_PRIVATE)
        welcomeSeen = preferences.getBoolean(KEY_WELCOME_SEEN, false)
        // Someone upgrading while signed in already knows the app: skip the first-run welcome.
        if (!welcomeSeen && ScheduleArchive.currentSessionFingerprint().isNotEmpty()) {
            welcomeSeen = true
            preferences.edit().putBoolean(KEY_WELCOME_SEEN, true).apply()
        }
        updates = AppUpdater.get(this)
        appearance = AppearanceSettings(this)
        style = ScheduleStyleSettings(this)
        widgets = WidgetSettings(this)
        legacyBridge = CpuAndroidBridge(this)
        web = WebSession(this, lifecycleScope, this, legacyBridge)
        web.onAppearanceReported = { mode -> appearance.adoptWebMode(mode) }
        web.nativeAppearanceMode = { appearance.mode }
        val debugFixture = BuildConfig.DEBUG && intent.getBooleanExtra(DebugScheduleFixture.EXTRA, false)
        this.debugFixture = debugFixture
        val priorities = getSharedPreferences(PRIORITY_PREFS, MODE_PRIVATE)
        schedule = ScheduleStore(
            lifecycleScope, ScheduleArchive.create(this),
            savedPriorities = priorities.getString(KEY_PRIORITIES, null),
            savePriorities = { priorities.edit().putString(KEY_PRIORITIES, it).apply() },
        )
        schedule.launchView = style.launchView
        // Shared timetables are other people's data: they stay out of device backups.
        sharing = if (debugFixture) ScheduleSharing(lifecycleScope, null, { DebugScheduleFixture.shares(it) })
        else ScheduleSharing(lifecycleScope, java.io.File(noBackupFilesDir, "shared-schedules.json"), { web.shares(it) })
        couple = if (debugFixture) ScheduleCouple(lifecycleScope, null, { DebugScheduleFixture.couple(it) })
        else ScheduleCouple(lifecycleScope, getSharedPreferences(COUPLE_PREFS, MODE_PRIVATE), { web.couple(it) })
        dorm = if (debugFixture) ScheduleDormRoom(lifecycleScope, null, { DebugScheduleFixture.dorm(it) })
        else ScheduleDormRoom(lifecycleScope, getSharedPreferences(DORM_PREFS, MODE_PRIVATE), { web.dormRoom(it) })
        alarms = RoutineAlarmSettings(this)
        island = CourseIslandSettings(this)
        overlay = OverlayChoice(if (debugFixture) null else getSharedPreferences(COUPLE_PREFS, MODE_PRIVATE))
        // Pictures handed to the share sheet an hour or more ago are no longer being read.
        lifecycleScope.launch(kotlinx.coroutines.Dispatchers.IO) { runCatching { ShareFiles.sweep(this@MainActivity) } }
        // A share removed here, or gone with an account change, is no longer laid on top:
        // otherwise 叠加到我的课表 would go on believing an overlay is on while nothing is drawn.
        sharing.onLibraryChanged = { library ->
            if (overlay.code.isNotEmpty() && !library.contains(overlay.code)) overlay.select("")
        }
        shell = ShellCoordinator(lifecycleScope, web, schedule)
        shell.onOpenDorm = { page -> openDormSchedule(page) }
        agenda =AgendaRemote(this, lifecycleScope) { web.agenda(it) }
        exams = NativeExams(this, lifecycleScope) { web.exams(it) }
        web.onAgendaChanged = { agenda.refresh(force = true) }
        web.onOpenAgenda = { raw ->
            val json = runCatching { org.json.JSONObject(raw) }.getOrNull()
            val id = json?.optString("item").orEmpty()
            when {
                id.isNotEmpty() -> openAgenda(id, json?.optString("date"))
                json?.optBoolean("new") == true -> openAgenda(null, json.optString("date"), json.optString("start"))
                else -> openAgendaList()
            }
        }
        removeAgendaReminderLeftovers(preferences)
        // The 日程 widget draws from the list the app keeps; ticks made on it are saved once the site answers.
        lifecycleScope.launch {
            snapshotFlow { Triple(agenda.items, agenda.available, exams.exams) }.collectLatest {
                delay(300)
                AgendaWidgetProvider.syncPending(this@MainActivity, agenda)
                AgendaWidgetProvider.updateAll(this@MainActivity)
            }
        }
        lifecycleScope.launch {
            snapshotFlow { web.authState.ready to web.authState.authenticated }.collectLatest { (ready, authenticated) ->
                if (!ready) return@collectLatest
                if (!authenticated) {
                    agenda.clear()
                    exams.clear()
                    return@collectLatest
                }
                agenda.refresh(force = true)
                exams.refresh(force = true)
            }
        }
        clientStats = ClientStats(this, lifecycleScope) {
            ClientFeatureState(appearance.mode, style.visualStyle.id, style.hasBackground)
        }
        // The fixture is a development surface, not a real launch of the app.
        reportsClientStats = !debugFixture
        web.onRendererLost = { crashed -> if (reportsClientStats) clientStats.recordRendererLoss(crashed) }
        shell.onAccountChanged = { account ->
            widgets.handleAccountChanged(account)
            if (account.isEmpty()) CourseIslandScheduler.stopAndCancel(this, clearDismissed = true)
            else CourseIslandScheduler.sync(this, schedule)
            if (reportsClientStats) clientStats.report(force = true)
        }
        // Widgets read the timetable the app writes locally: follow every change of
        // the data shown (network, archive, prefetched weeks, edits) and of sign-in.
        lifecycleScope.launch {
            snapshotFlow { listOf(schedule.result, schedule.calendar, schedule.dataRevision, web.authState.authenticated) }
                .collectLatest {
                    // The saved shared timetables belong to the account whose timetable is on screen.
                    if (!debugFixture) sharing.adopt(schedule.accountScope)
                    couple.adopt(schedule.accountScope)
                    dorm.adopt(schedule.accountScope)
                    delay(400)
                    widgets.syncLocalDays(schedule, web)
                    CourseIslandScheduler.sync(this@MainActivity, schedule)
                    // The partner sees the term that is running now, edits included. Wait until
                    // the timetable has settled so one launch uploads once.
                    if (debugFixture || web.authState.authenticated) {
                        couple.refresh()
                        delay(4_000)
                        if (schedule.selectedSemester == schedule.currentSemesterValue()) couple.sync(schedule.completeSnapshot())
                        // Roommates see the same term; the dorm is asked at most every ten minutes.
                        dorm.refresh()
                        dorm.sync(currentTermSnapshot())
                    }
                }
        }
        if (debugFixture) {
            welcomeSeen = true
            shell.connectDebugFixture()
            DebugScheduleFixture.configure(this, intent)
        } else {
            shell.connect()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                exitFullscreen?.let {
                    it()
                    return
                }
                if (imagePreview != null) {
                    imagePreview = null
                    return
                }
                lifecycleScope.launch {
                    if (!shell.handleBack()) {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })

        val root = FrameLayout(this)
        nativeWebLayer = NativeWebLayer(this)
        val chrome = ComposeView(this)
        root.addView(chrome, FrameLayout.LayoutParams(-1, -1))
        root.addView(nativeWebLayer, FrameLayout.LayoutParams(0, 0))
        setContentView(root)
        nativeWebLayer.setAction(ComposeView(this).apply {
            setContent { CpuTheme(appearance.mode) { NativePostAction(this@MainActivity) } }
        })
        chrome.setContent {
            CpuTheme(appearance.mode) {
                AppRoot(this)
            }
        }
        if (coldStart && reportsClientStats) {
            chrome.doOnPreDraw {
                // Posted so the first frame's own drawing is part of the launch.
                chrome.post { clientStats.recordLaunch(SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()) }
            }
        }
        handleLaunchIntent(intent)
        ScheduleShortcuts.publish(this)
    }

    fun finishWelcome() {
        welcomeSeen = true
        getSharedPreferences(SHELL_PREFS, MODE_PRIVATE).edit().putBoolean(KEY_WELCOME_SEEN, true).apply()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLaunchIntent(intent)
    }

    /**
     * Opens one 日程 in the timetable's editor, or a new one on [date] (`yyyy-MM-dd`, empty for
     * none) at [start] when [id] is null. 日程 live in the timetable, so it comes to the front.
     */
    fun openAgenda(id: String?, date: String?, start: String = "") {
        agendaRequest = if (id != null && ExamRules.isExam(id)) AgendaRequest(exam = id)
        else AgendaRequest(id = id.orEmpty(), date = date.orEmpty().takeIf { it.length == 10 }.orEmpty(), start = start)
        shell.showSchedule()
    }

    /** 日程与待办 over the timetable. */
    fun openAgendaList() {
        agendaRequest = AgendaRequest(list = true)
        shell.showSchedule()
    }

    /**
     * 宿舍课表 opens over the native timetable; a link's `?code=` fills in the
     * join field. The Web page `/dorm-schedule` is no longer used here.
     */
    fun openDormSchedule(page: String = ScheduleDorm.PAGE) {
        dormRequest = ScheduleDorm.inviteCode(page.substringAfter("code=", "").substringBefore('&'))
        shell.showSchedule()
    }

    /**
     * The term running now, edits included, complete. Only that term: a past
     * one the user is browsing must never replace it on the server.
     */
    fun currentTermSnapshot(): ScheduleSnapshot? =
        schedule.completeSnapshot()?.takeIf { schedule.selectedSemester == schedule.currentSemesterValue() }

    /**
     * 日程 reminders in the notification bar are gone: vendor systems on most phones here kill the
     * alarms. Clears what an older version left behind, once: its channel and its alarm bookkeeping.
     */
    private fun removeAgendaReminderLeftovers(preferences: android.content.SharedPreferences) {
        if (preferences.getBoolean(KEY_AGENDA_REMINDERS_REMOVED, false)) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            runCatching { getSystemService(android.app.NotificationManager::class.java)?.deleteNotificationChannel("agenda") }
        }
        runCatching { deleteSharedPreferences("agenda_reminders") }
        preferences.edit().remove("agenda_notifications_asked").putBoolean(KEY_AGENDA_REMINDERS_REMOVED, true).apply()
    }

    /** Widgets open the native timetable at the current week (or the week they showed). */
    private fun handleLaunchIntent(intent: Intent?) {
        val link = intent?.data
        if (intent?.action == Intent.ACTION_VIEW && link?.scheme == "cpuweb" && link.host == "open") {
            intent.data = null
            link.getQueryParameter("path")?.let { shell.openLink(it.trim()) }
            return
        }
        if (intent?.action == Intent.ACTION_SEND) {
            sharedAgendaSource(intent)?.let { source ->
                intent.action = null
                agendaRequest = AgendaRequest(source = source)
                shell.showSchedule()
            }
            return
        }
        intent?.getStringExtra(ScheduleShortcuts.EXTRA)?.let { shortcut ->
            intent.removeExtra(ScheduleShortcuts.EXTRA)
            ScheduleShortcuts.ENTRIES.firstOrNull { it.first == shortcut }?.let { runCatching {
                androidx.core.content.pm.ShortcutManagerCompat.reportShortcutUsed(this, shortcut)
            } }
            when (shortcut) {
                ScheduleShortcuts.TODAY -> {
                    shell.openSchedule(null, null)
                    schedule.selectViewMode("day")
                }
                ScheduleShortcuts.NEW_AGENDA -> openAgenda(null, ScheduleStore.todayKey())
                ScheduleShortcuts.AGENDA -> openAgendaList()
                ScheduleShortcuts.FREE -> {
                    shortcutSheet = ScheduleShortcuts.FREE
                    shell.showSchedule()
                }
            }
            return
        }
        if (intent?.getBooleanExtra(EXTRA_OPEN_SCHEDULE, false) != true) return
        val semester = intent.getStringExtra(EXTRA_SEMESTER)?.takeIf { Regex("^\\d{4}-\\d{4}-[12]$").matches(it) }
        val week = intent.getStringExtra(EXTRA_WEEK)?.takeIf { it.toIntOrNull() in 1..64 }
        intent.removeExtra(EXTRA_OPEN_SCHEDULE)
        shell.openSchedule(semester, week)
    }

    /**
     * A screenshot or notice shared to the app (分享 → 拾间, 记成日程): a new 日程 that
     * 拾间AI fills from it. Text too short to be a notice becomes the title as it is.
     */
    private fun sharedAgendaSource(intent: Intent): AgendaSource? {
        val type = intent.type.orEmpty()
        if (type.startsWith("image/")) {
            @Suppress("DEPRECATION")
            val uri = if (android.os.Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, android.net.Uri::class.java)
            else intent.getParcelableExtra(Intent.EXTRA_STREAM) as? android.net.Uri
            return uri?.let { AgendaSource.Image(it) }
        }
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        return text.takeIf { it.isNotEmpty() }?.let { AgendaSource.Text(it.take(4_000)) }
    }

    /** Opens 应用更新; checking again unless something is already under way. */
    fun openUpdater() {
        updateSheetOpen = true
        val state = updates.state
        if (state is UpdateState.Idle || state is UpdateState.UpToDate || state is UpdateState.Failed) updates.check()
    }

    override fun onStart() {
        super.onStart()
        updates.onForeground(this)
    }

    override fun onStop() {
        updates.onBackground(this)
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        web.webView.onResume()
        legacyBridge.resumePendingInstall()
        widgets.refreshForNightMode()
        WidgetRefreshWatch.onResume(this)?.let { widgetMissNotice = it }
        if (reportsClientStats) clientStats.report()
        agenda.refresh()
        exams.refresh()
        CourseIslandScheduler.sync(this, schedule)
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        widgets.refreshForNightMode()
    }

    /**
     * Replaces the changes of one meeting (one per edit key in [keys]) by
     * [changes], through the page's editor bridge. Null when saved, else why not.
     */
    suspend fun saveOccurrence(semester: String, keys: List<String>, date: String, changes: List<OccurrenceChange>): String? =
        // Edits made in quick succession are saved one after another (iOS 4.22): each reads and rewrites the saved set.
        occurrenceSaves.withLock { saveOccurrenceNow(semester, keys, date, changes) }

    private val occurrenceSaves = kotlinx.coroutines.sync.Mutex()

    private suspend fun saveOccurrenceNow(semester: String, keys: List<String>, date: String, changes: List<OccurrenceChange>): String? {
        if (debugFixture) {
            DebugScheduleFixture.changeOccurrence(keys, date, changes)
            return null
        }
        val payload = org.json.JSONObject().put("action", "occurrence").put("semester", semester)
            .put("keys", org.json.JSONArray(keys)).put("date", date).put("changes", OccurrenceChange.toJsonArray(changes))
        val reply = web.editCourse(payload)?.let { runCatching { org.json.JSONObject(it) }.getOrNull() }
            ?: return "网页会话还没有准备好，请稍后重试"
        val error = reply.optString("error").ifEmpty { reply.optString("__error") }
        return error.ifEmpty { null }
    }

    fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    /** 登录页的扫码验证：二维码存进相册，再到学校指定的 App（扫一扫 → 相册）里识别。 */
    fun saveImageData(dataUrl: String, fileName: String): Boolean = legacyBridge.saveImage(dataUrl, fileName)

    /** 打开学校指定的扫码 App；没装时返回 false。直接 startActivity，不需要在清单里登记各个包名。 */
    fun openApp(packageName: String): Boolean {
        if (packageName.isBlank()) return false
        val launch = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return runCatching { startActivity(launch); true }.getOrDefault(false)
    }

    /** JWXT authorization lives on the Web 教务 page; it returns to the native timetable when done. */
    fun openAcademicAuthorization() {
        shell.openWeb("/jwxt?reauthorize=1&redirect=/schedule", ShellTab.Academic)
    }

    fun pickScheduleBackground(dark: Boolean = false) {
        pickingDarkBackground = dark
        backgroundPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    }

    fun saveCalendarFile(fileName: String, content: String) {
        pendingCalendar = content
        try {
            calendarSaver.launch(fileName)
        } catch (_: ActivityNotFoundException) {
            pendingCalendar = null
            toast("没有可以保存日历文件的应用")
        }
    }

    override fun onPause() {
        legacyBridge.pauseUpdateTracking()
        android.webkit.CookieManager.getInstance().flush()
        web.webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        fileCallback?.onReceiveValue(null)
        fileCallback = null
        (web.webView.parent as? android.view.ViewGroup)?.removeView(web.webView)
        web.destroy()
        super.onDestroy()
    }

    // region WebSessionHost

    override fun openExternal(uri: Uri) {
        if (uri.scheme.equals("intent", ignoreCase = true)) {
            openIntentUri(uri.toString())
            return
        }
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, "没有可以打开此链接的应用", Toast.LENGTH_SHORT).show()
        }
    }

    /** `intent://` links from payment pages, limited to browsable activities like Chrome does. */
    private fun openIntentUri(url: String) {
        val intent = runCatching { Intent.parseUri(url, Intent.URI_INTENT_SCHEME) }.getOrNull() ?: return
        intent.addCategory(Intent.CATEGORY_BROWSABLE)
        intent.component = null
        intent.selector = null
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            val fallback = intent.getStringExtra("browser_fallback_url")?.let(Uri::parse)
            if (fallback != null && AppConfig.isHttpUrl(fallback.toString())) openExternal(fallback)
            else Toast.makeText(this, "没有可以打开此链接的应用", Toast.LENGTH_SHORT).show()
        }
    }

    override fun handleApkDownload(url: String): Boolean = legacyBridge.downloadAndInstallApk(url, "")

    override fun chooseFiles(params: WebChromeClient.FileChooserParams, callback: ValueCallback<Array<Uri>?>) {
        fileCallback?.onReceiveValue(null)
        fileCallback = callback
        val accepted = acceptedMimeTypes(params)
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(if (accepted.size == 1) accepted[0] else "*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, accepted)
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        try {
            fileChooser.launch(intent)
        } catch (_: ActivityNotFoundException) {
            fileCallback = null
            callback.onReceiveValue(null)
        }
    }

    override fun requestWebPermissions(permissions: Array<String>, onResult: (Boolean) -> Unit) {
        val missing = permissions.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isEmpty()) {
            onResult(true)
            return
        }
        permissionCallback?.invoke(false)
        permissionCallback = onResult
        webPermissions.launch(missing.toTypedArray())
    }

    override fun showFullscreen(view: View, exit: () -> Unit) {
        if (fullscreenView != null) {
            exit()
            return
        }
        fullscreenView = view
        exitFullscreen = exit
        view.setBackgroundColor(android.graphics.Color.BLACK)
        (window.decorView as ViewGroup).addView(view, FrameLayout.LayoutParams(-1, -1))
        WindowCompat.getInsetsController(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun lockFullscreenLandscape() {
        if (fullscreenView != null) requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    }

    override fun hideFullscreen() {
        val view = fullscreenView ?: return
        fullscreenView = null
        exitFullscreen = null
        (view.parent as? ViewGroup)?.removeView(view)
        WindowCompat.getInsetsController(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }

    // endregion

    /** Called by the legacy `CPUAndroid.previewImages` bridge and the Web gallery. */
    fun showImagePreview(request: ImagePreviewRequest) {
        runOnUiThread { imagePreview = request }
    }

    /** Android 9 and older need the storage permission to write into Pictures. */
    fun ensureLegacyStoragePermission(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return true
        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) return true
        requestPermissions(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE), REQUEST_WRITE_STORAGE)
        return false
    }

    private fun acceptedMimeTypes(params: WebChromeClient.FileChooserParams): Array<String> {
        val result = mutableListOf<String>()
        params.acceptTypes?.forEach { accept ->
            accept?.split(',')?.forEach { part ->
                var normalized = part.trim().lowercase()
                if (normalized.isEmpty() || normalized.startsWith(".")) return@forEach
                if (!normalized.contains('/') && normalized != "*") return@forEach
                if (normalized == "*") normalized = "*/*"
                if (normalized !in result) result += normalized
            }
        }
        return (result.ifEmpty { listOf("*/*") }).toTypedArray()
    }

    private fun parseChosenFiles(data: Intent?): Array<Uri>? {
        val uris = mutableListOf<Uri>()
        val clip: ClipData? = data?.clipData
        if (clip != null) for (index in 0 until clip.itemCount) clip.getItemAt(index).uri?.let { if (it !in uris) uris += it }
        data?.data?.let { if (it !in uris) uris += it }
        return uris.takeIf { it.isNotEmpty() }?.toTypedArray()
    }

    companion object {
        const val EXTRA_OPEN_SCHEDULE = "cn.lizmt.cpuweb.OPEN_SCHEDULE"
        const val EXTRA_SEMESTER = "cn.lizmt.cpuweb.SCHEDULE_SEMESTER"
        const val EXTRA_WEEK = "cn.lizmt.cpuweb.SCHEDULE_WEEK"
        private const val SHELL_PREFS = "native_shell"
        private const val PRIORITY_PREFS = "native_schedule_priorities"
        private const val KEY_PRIORITIES = "v1"
        private const val COUPLE_PREFS = "native_schedule_couple"
        private const val DORM_PREFS = "native_schedule_dorm"
        private const val KEY_WELCOME_SEEN = "welcome_seen_v4"
        private const val KEY_AGENDA_REMINDERS_REMOVED = "agenda_reminders_removed"
        private const val REQUEST_WRITE_STORAGE = 2002
    }
}
