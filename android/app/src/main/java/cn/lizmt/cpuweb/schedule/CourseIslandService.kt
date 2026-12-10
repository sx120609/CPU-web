package cn.lizmt.cpuweb.schedule

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.media.app.NotificationCompat as MediaNotificationCompat
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

/**
 * Foreground service presenting the active or upcoming class:
 * - On Android 16 (API 36+): uses native Live Updates (ProgressStyle +
 *   shortCriticalText + requestPromotedOngoing) with phase-aware icons on the
 *   left (hourglass pre-class, open book in-class), clean course/room text in
 *   the center, and a transparent right-aligned countdown (`setLargeIcon`) so
 *   the lock screen (where OEMs show the app icon on the left) never shows
 *   duplicate app logos or duplicate timers.
 * - On Android 15 and below: falls back to MediaStyle with the static rounded
 *   app icon and time-range subtitle.
 *
 * Strictly never requests AudioFocus and never plays any real or silent audio.
 */
class CourseIslandService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var mediaSession: MediaSessionCompat? = null
    private var currentEntry: CourseIslandEntry? = null
    private var inForeground = false
    private var activeNotificationId: Int = NOTIFICATION_ID_BASE
    private var pendingCancelNotificationId: Int? = null
    private var pendingFreshAlert = true
    private var trackerDotBitmap: Bitmap? = null
    private var roundedLauncherBitmap: Bitmap? = null
    private var roundedLauncherIcon: Icon? = null

    private val tickRunnable = Runnable { onTick() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        ensureChannels()
        if (!useNativeLiveUpdates()) {
            initMediaSession()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                tearDown(rescheduleNext = false)
                return START_NOT_STICKY
            }
            ACTION_DISMISS -> {
                val targetEntryId = intent.getStringExtra(EXTRA_ID)
                if (targetEntryId.isNullOrEmpty() || currentEntry == null || targetEntryId == currentEntry?.id) {
                    handleManualDismiss()
                }
                return START_NOT_STICKY
            }
            ACTION_PREVIEW -> {
                val now = System.currentTimeMillis()
                currentEntry = CourseIslandTimeline.previewEntry(now)
                isPreviewActive = true
                prepareFreshPresentation()
                renderAndSchedule(now)
                return START_NOT_STICKY
            }
            ACTION_SHOW -> {
                val entry = extractEntry(intent)
                if (entry != null) {
                    val isDifferentEntry = currentEntry?.id != entry.id || !inForeground
                    currentEntry = entry
                    isPreviewActive = entry.isPreview
                    if (isDifferentEntry) {
                        prepareFreshPresentation()
                    }
                    renderAndSchedule(System.currentTimeMillis())
                } else if (currentEntry != null) {
                    renderAndSchedule(System.currentTimeMillis())
                } else {
                    tearDown(rescheduleNext = true)
                }
                return START_NOT_STICKY
            }
            else -> {
                if (currentEntry != null) {
                    renderAndSchedule(System.currentTimeMillis())
                } else {
                    tearDown(rescheduleNext = true)
                }
                return START_NOT_STICKY
            }
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(tickRunnable)
        releaseMediaSession()
        trackerDotBitmap?.recycle()
        trackerDotBitmap = null
        roundedLauncherIcon = null
        roundedLauncherBitmap?.recycle()
        roundedLauncherBitmap = null
        inForeground = false
        isPreviewActive = false
        isRunning = false
        super.onDestroy()
    }

    private fun useNativeLiveUpdates(): Boolean = Build.VERSION.SDK_INT >= 36

    /**
     * Rotates the notification ID (and rebuilds MediaSession on legacy ROMs)
     * whenever a fresh preview or course starts, so OEM islands do not keep
     * the capsule permanently hidden after a prior dismiss.
     */
    private fun prepareFreshPresentation() {
        val previousId = activeNotificationId
        activeNotificationId = nextNotificationId()
        pendingFreshAlert = true
        if (!useNativeLiveUpdates()) {
            releaseMediaSession()
            initMediaSession()
        }
        // Defer canceling previousId until AFTER startForeground switches to activeNotificationId,
        // because Android ignores cancel() on a currently attached foreground notification.
        if (previousId != activeNotificationId) {
            pendingCancelNotificationId = previousId
        }
    }

    private fun initMediaSession() {
        if (mediaSession != null) return
        mediaSession = MediaSessionCompat(this, MEDIA_SESSION_TAG).apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPause() {
                    handleManualDismiss()
                }

                override fun onStop() {
                    handleManualDismiss()
                }

                override fun onPlay() {
                    renderAndSchedule(System.currentTimeMillis())
                }
            })
            isActive = true
        }
    }

    private fun releaseMediaSession() {
        mediaSession?.let { session ->
            runCatching {
                session.isActive = false
                session.setCallback(null)
                session.release()
            }
        }
        mediaSession = null
    }

    private fun onTick() {
        val entry = currentEntry
        val now = System.currentTimeMillis()
        if (entry == null) {
            tearDown(rescheduleNext = true)
            return
        }
        if (entry.isPreview) {
            if (now >= entry.endMillis) {
                isPreviewActive = false
                currentEntry = null
                advanceOrStop(now)
                return
            }
            renderAndSchedule(now)
            return
        }

        if (!CourseIslandSettings.isEnabled(this) || !CourseIslandScheduler.hasNotificationPermission(this)) {
            tearDown(rescheduleNext = false)
            return
        }

        if (now < entry.endMillis) {
            renderAndSchedule(now)
            return
        }

        advanceOrStop(now)
    }

    private fun advanceOrStop(nowMillis: Long) {
        if (!CourseIslandSettings.isEnabled(this) || !CourseIslandScheduler.hasNotificationPermission(this)) {
            tearDown(rescheduleNext = false)
            return
        }
        val previousId = currentEntry?.id
        val entries = CourseIslandScheduler.loadEntries(this)
        val dismissed = CourseIslandSettings.activeDismissedIds(this, nowMillis)
        val decision = CourseIslandTimeline.resolve(
            entries,
            nowMillis,
            CourseIslandSettings.leadMinutes(this),
            dismissed,
        )
        if (decision.nextWakeMillis != null) {
            CourseIslandScheduler.scheduleWakeAlarm(this, decision.nextWakeMillis)
        } else {
            CourseIslandScheduler.cancelAlarm(this)
        }
        val nextActive = decision.active
        if (nextActive != null && nextActive.entry.id != previousId) {
            currentEntry = nextActive.entry
            prepareFreshPresentation()
            renderAndSchedule(nowMillis)
        } else {
            tearDown(rescheduleNext = false)
        }
    }

    private fun renderAndSchedule(nowMillis: Long) {
        handler.removeCallbacks(tickRunnable)
        val entry = currentEntry ?: run {
            tearDown(rescheduleNext = true)
            return
        }
        val leadMinutes = CourseIslandSettings.leadMinutes(this)
        val phase = CourseIslandTimeline.phaseOf(entry, nowMillis, leadMinutes)
        if (phase == null || phase == CourseIslandPhase.ENDED) {
            if (!inForeground) {
                val fallbackState = CourseIslandActive(
                    entry = entry,
                    phase = CourseIslandPhase.ENDED,
                    remainingToStartMillis = 0L,
                    elapsedMillis = entry.durationMillis,
                    nextTransitionMillis = entry.endMillis,
                )
                postForegroundNotification(fallbackState)
            }
            if (entry.isPreview || phase == null) {
                tearDown(rescheduleNext = true)
            } else {
                advanceOrStop(nowMillis)
            }
            return
        }

        val active = CourseIslandActive(
            entry = entry,
            phase = phase,
            remainingToStartMillis = if (phase == CourseIslandPhase.UPCOMING) {
                (entry.startMillis - nowMillis).coerceAtLeast(0L)
            } else {
                0L
            },
            elapsedMillis = if (phase == CourseIslandPhase.IN_CLASS) {
                (nowMillis - entry.startMillis).coerceIn(0L, entry.durationMillis)
            } else {
                0L
            },
            nextTransitionMillis = if (phase == CourseIslandPhase.UPCOMING) entry.startMillis else entry.endMillis,
        )

        postForegroundNotification(active)

        val delayMs = if (useNativeLiveUpdates()) {
            CourseIslandTimeline.liveUpdateRefreshDelayMillis(active, nowMillis)
        } else {
            CourseIslandTimeline.nextRefreshDelayMillis(active, nowMillis)
        }
        handler.postDelayed(tickRunnable, delayMs.coerceAtLeast(100L))
    }

    private fun postForegroundNotification(active: CourseIslandActive) {
        val onlyAlertOnce = !pendingFreshAlert
        val notification = if (Build.VERSION.SDK_INT >= 36) {
            releaseMediaSession()
            buildLiveUpdateNotification(active, onlyAlertOnce)
        } else {
            buildLegacyMediaNotification(active, onlyAlertOnce) ?: return
        }
        pendingFreshAlert = false

        val started = runCatching {
            val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            } else {
                0
            }
            ServiceCompat.startForeground(this, activeNotificationId, notification, fgsType)
            inForeground = true
        }.isSuccess
        if (!started) {
            val manager = getSystemService(NotificationManager::class.java)
            runCatching { manager?.notify(activeNotificationId, notification) }
        }
        pendingCancelNotificationId?.let { staleId ->
            if (staleId != activeNotificationId) {
                runCatching { getSystemService(NotificationManager::class.java)?.cancel(staleId) }
            }
            pendingCancelNotificationId = null
        }
    }

    private fun isNightMode(): Boolean =
        (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    private fun styleLiveText(raw: String, lightModeColor: Int, bold: Boolean): CharSequence {
        if (raw.isEmpty() || isNightMode()) {
            if (!bold) return raw
            return SpannableString(raw).apply {
                setSpan(StyleSpan(Typeface.BOLD), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
        return SpannableString("$raw\u200B").apply {
            setSpan(ForegroundColorSpan(lightModeColor), 0, raw.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            if (bold) {
                setSpan(StyleSpan(Typeface.BOLD), 0, raw.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
    }

    private fun smallIconResFor(phase: CourseIslandPhase): Int = when (phase) {
        CourseIslandPhase.UPCOMING -> R.drawable.ic_island_upcoming
        CourseIslandPhase.IN_CLASS, CourseIslandPhase.ENDED -> R.drawable.ic_island_course
    }

    /**
     * Draws a transparent right-aligned two-line teal countdown
     * ("距下课" / "距上课" + compact tabular timer) so it pairs cleanly with
     * the system app icon on the lock screen and the hourglass/book icon on
     * the expanded Live Update card without duplicating timers.
     */
    private fun buildRightCountdownBitmap(active: CourseIslandActive): Bitmap {
        val size = 240
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        val night = isNightMode()
        val labelColor = if (night) IOS_LABEL_TEAL_DARK else IOS_LABEL_TEAL_LIGHT
        val timerColor = if (night) IOS_TIMER_TEAL_DARK else IOS_TIMER_TEAL_LIGHT

        val statusLabel = when (active.phase) {
            CourseIslandPhase.UPCOMING -> "距上课"
            CourseIslandPhase.IN_CLASS -> "距下课"
            CourseIslandPhase.ENDED -> "已下课"
        }
        val timerText = CourseIslandTimeline.formatHeroTimer(active)

        val rightX = size - 8f
        val maxWidth = size - 16f

        val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = labelColor
            textAlign = Paint.Align.RIGHT
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
            textSize = 42f
        }

        val timerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = timerColor
            textAlign = Paint.Align.RIGHT
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            fontFeatureSettings = "tnum"
            textSize = 84f
        }
        while (timerPaint.measureText(timerText) > maxWidth && timerPaint.textSize > 44f) {
            timerPaint.textSize -= 2f
        }

        val labelCenterY = size * 0.34f
        val timerCenterY = size * 0.66f
        val labelBaseline = labelCenterY - (labelPaint.descent() + labelPaint.ascent()) / 2f
        val timerBaseline = timerCenterY - (timerPaint.descent() + timerPaint.ascent()) / 2f

        canvas.drawText(statusLabel, rightX, labelBaseline, labelPaint)
        canvas.drawText(timerText, rightX, timerBaseline, timerPaint)

        return bitmap
    }

    /**
     * Loads the full-color launcher icon and clips it into a rounded square
     * for MediaStyle fallback artwork and Xiaomi HyperOS Focus Notification (`miui.focus.pics`).
     */
    private fun getOrCreateRoundedLauncherBitmap(): Bitmap? {
        roundedLauncherBitmap?.takeIf { !it.isRecycled }?.let { return it }
        val drawable = runCatching {
            ContextCompat.getDrawable(this, R.mipmap.ic_launcher) ?: packageManager.getApplicationIcon(applicationInfo)
        }.getOrNull() ?: return null

        val size = 256
        val rawBitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val rawCanvas = Canvas(rawBitmap)
        drawable.setBounds(0, 0, size, size)
        drawable.draw(rawCanvas)

        val clipped = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(clipped)
        val clipPath = Path().apply {
            addRoundRect(RectF(0f, 0f, size.toFloat(), size.toFloat()), 56f, 56f, Path.Direction.CW)
        }
        canvas.clipPath(clipPath)
        canvas.drawBitmap(rawBitmap, 0f, 0f, Paint(Paint.ANTI_ALIAS_FLAG))
        if (!rawBitmap.isRecycled) rawBitmap.recycle()

        roundedLauncherBitmap = clipped
        return clipped
    }

    /**
     * Attaches Xiaomi HyperOS Focus Notification / Super Island extras
     * (`miui.focus.param` + `miui.focus.pics`) carrying the rounded color app icon.
     * Non-Xiaomi ROMs and non-whitelisted devices safely ignore these extras and
     * fall back to the standard Android 16 ProgressStyle Live Update card.
     */
    private fun attachXiaomiFocusExtras(
        extras: Bundle,
        active: CourseIslandActive,
        rawTitle: String,
        rawSubtitle: String,
        chipText: String,
        progressPercent: Int,
    ) {
        val appIcon = roundedLauncherIcon ?: getOrCreateRoundedLauncherBitmap()?.let {
            Icon.createWithBitmap(it).also { icon -> roundedLauncherIcon = icon }
        } ?: return
        val statusLabel = when (active.phase) {
            CourseIslandPhase.UPCOMING -> "距上课"
            CourseIslandPhase.IN_CLASS -> "距下课"
            CourseIslandPhase.ENDED -> "已下课"
        }

        val picKey = "miui.focus.pic_app"
        val picsBundle = Bundle().apply {
            putParcelable(picKey, appIcon)
        }

        val picInfo = JSONObject().apply {
            put("type", 1)
            put("pic", picKey)
        }

        val baseInfo = JSONObject().apply {
            put("type", 1)
            put("title", rawTitle)
            put("content", rawSubtitle)
            put("subTitle", statusLabel)
            put("extraTitle", chipText)
            put("colorExtraTitle", "#0D9488")
            put("colorExtraTitleDark", "#2DD4BF")
            put("showDivider", false)
        }

        val progressInfo = JSONObject().apply {
            put("progress", progressPercent.coerceIn(0, 100))
            put("colorProgress", "#14B8A6")
            put("colorProgressEnd", "#0F8F7F")
        }

        val bigIslandArea = JSONObject().apply {
            put(
                "imageTextInfoLeft",
                JSONObject().apply {
                    put("type", 1)
                    put("picInfo", JSONObject(picInfo.toString()))
                    put(
                        "textInfo",
                        JSONObject().apply {
                            put("title", rawTitle)
                        },
                    )
                },
            )
            put(
                "textInfo",
                JSONObject().apply {
                    put("title", chipText)
                    put("narrowFont", true)
                    put("showHighlightColor", true)
                },
            )
        }

        val smallIslandArea = JSONObject().apply {
            put("picInfo", JSONObject(picInfo.toString()))
        }

        val paramIsland = JSONObject().apply {
            put("islandProperty", 1)
            put("highlightColor", "#14B8A6")
            put("bigIslandArea", bigIslandArea)
            put("smallIslandArea", smallIslandArea)
        }

        val paramV2 = JSONObject().apply {
            put("protocol", 1)
            put("enableFloat", false)
            put("updatable", true)
            put("ticker", "$rawTitle · $chipText")
            put("tickerPic", picKey)
            put("aodTitle", rawTitle)
            put("aodPic", picKey)
            put("picInfo", picInfo)
            put("baseInfo", baseInfo)
            put("progressInfo", progressInfo)
            put("param_island", paramIsland)
        }

        val root = JSONObject().apply {
            put("param_v2", paramV2)
        }

        extras.putString("miui.focus.param", root.toString())
        extras.putBundle("miui.focus.pics", picsBundle)
    }

    @RequiresApi(36)
    private fun buildLiveUpdateNotification(active: CourseIslandActive, onlyAlertOnce: Boolean): Notification {
        val rawTitle = CourseIslandTimeline.truncateTitle(active.entry.courseName)
        val rawSubtitle = CourseIslandTimeline.formatArtist(active)
        val chipText = CourseIslandTimeline.shortChipText(active)
        val countdownBitmap = buildRightCountdownBitmap(active)

        val styledTitle = styleLiveText(rawTitle, LIGHT_MODE_TITLE_TEAL, bold = true)
        val styledSubtitle = styleLiveText(rawSubtitle, LIGHT_MODE_SUBTITLE_TEAL, bold = false)

        val progressMax = 1000
        val progressValue = when (active.phase) {
            CourseIslandPhase.UPCOMING -> 0
            CourseIslandPhase.IN_CLASS -> {
                ((active.elapsedMillis * progressMax) / active.entry.durationMillis).toInt().coerceIn(0, progressMax)
            }
            CourseIslandPhase.ENDED -> progressMax
        }
        val progressPercent = (progressValue * 100) / progressMax

        val progressStyle = Notification.ProgressStyle()
            .setStyledByProgress(true)
            .setProgress(progressValue)
            .setProgressTrackerIcon(Icon.createWithBitmap(getOrCreateTrackerDotBitmap()))
            .addProgressSegment(
                Notification.ProgressStyle.Segment(progressMax).setColor(BRAND_TEAL_BRIGHT),
            )

        val extras = Bundle().apply {
            putBoolean("android.requestPromotedOngoing", true)
        }
        attachXiaomiFocusExtras(extras, active, rawTitle, rawSubtitle, chipText, progressPercent)

        return Notification.Builder(this, LIVE_CHANNEL_ID)
            .setSmallIcon(smallIconResFor(active.phase))
            .setLargeIcon(countdownBitmap)
            .setColor(BRAND_TEAL_ICON_BG)
            .setContentTitle(styledTitle)
            .setContentText(styledSubtitle)
            .setShortCriticalText(chipText)
            .setContentIntent(contentPendingIntent())
            .setDeleteIntent(dismissPendingIntent(active.entry.id, activeNotificationId))
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setOnlyAlertOnce(onlyAlertOnce)
            .setOngoing(true)
            .setShowWhen(false)
            .addExtras(extras)
            .setStyle(progressStyle)
            .build()
    }

    private fun buildLegacyMediaNotification(active: CourseIslandActive, onlyAlertOnce: Boolean): Notification? {
        val session = mediaSession ?: run {
            initMediaSession()
            mediaSession
        } ?: return null

        val title = CourseIslandTimeline.truncateTitle(active.entry.courseName)
        val artist = CourseIslandTimeline.formatLegacyArtist(active)
        val durationMs = active.entry.durationMillis
        val appBitmap = getOrCreateRoundedLauncherBitmap()

        val metadata = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_SUBTITLE, artist)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs)
            .apply { if (appBitmap != null) putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, appBitmap) }
            .build()
        session.setMetadata(metadata)

        val speed = if (active.phase == CourseIslandPhase.IN_CLASS) 1.0f else 0.0f
        val position = if (active.phase == CourseIslandPhase.IN_CLASS) active.elapsedMillis else 0L
        val playbackState = PlaybackStateCompat.Builder()
            .setActions(0L)
            .setState(PlaybackStateCompat.STATE_PLAYING, position, speed, SystemClock.elapsedRealtime())
            .build()
        session.setPlaybackState(playbackState)
        if (!session.isActive) session.isActive = true

        val mediaStyle = MediaNotificationCompat.MediaStyle()
            .setMediaSession(session.sessionToken)

        return NotificationCompat.Builder(this, LEGACY_CHANNEL_ID)
            .setSmallIcon(smallIconResFor(active.phase))
            .apply { if (appBitmap != null) setLargeIcon(appBitmap) }
            .setColor(BRAND_TEAL_ICON_BG)
            .setContentTitle(title)
            .setContentText(artist)
            .setContentIntent(contentPendingIntent())
            .setDeleteIntent(dismissPendingIntent(active.entry.id, activeNotificationId))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setSilent(true)
            .setOnlyAlertOnce(onlyAlertOnce)
            .setOngoing(true)
            .setShowWhen(false)
            .setStyle(mediaStyle)
            .build()
    }

    private fun contentPendingIntent(): PendingIntent {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            putExtra(MainActivity.EXTRA_OPEN_SCHEDULE, true)
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        return PendingIntent.getActivity(
            this,
            CONTENT_REQUEST_CODE,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun dismissPendingIntent(entryId: String, notificationId: Int): PendingIntent {
        val dismissIntent = Intent(this, CourseIslandService::class.java)
            .setAction(ACTION_DISMISS)
            .putExtra(EXTRA_ID, entryId)
        val requestCode = DISMISS_REQUEST_CODE + ((notificationId - NOTIFICATION_ID_BASE).coerceAtLeast(0) % NOTIFICATION_ID_SPAN)
        return PendingIntent.getService(
            this,
            requestCode,
            dismissIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /** Crisp white/teal glowing dot for the ProgressStyle tracker indicator (cached). */
    private fun getOrCreateTrackerDotBitmap(): Bitmap {
        trackerDotBitmap?.takeIf { !it.isRecycled }?.let { return it }
        val size = 36
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val cx = size / 2f
        val cy = size / 2f
        val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = BRAND_TEAL_BRIGHT
        }
        val corePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
        }
        canvas.drawCircle(cx, cy, size * 0.44f, ringPaint)
        canvas.drawCircle(cx, cy, size * 0.28f, corePaint)
        trackerDotBitmap = bitmap
        return bitmap
    }

    private fun handleManualDismiss() {
        val entry = currentEntry
        if (entry != null && !entry.isPreview) {
            CourseIslandSettings.dismissCourse(this, entry.id, entry.endMillis)
        }
        tearDown(rescheduleNext = true)
    }

    private fun tearDown(rescheduleNext: Boolean) {
        handler.removeCallbacks(tickRunnable)
        currentEntry = null
        isPreviewActive = false
        releaseMediaSession()
        if (inForeground) {
            runCatching { ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE) }
            inForeground = false
        }
        runCatching { getSystemService(NotificationManager::class.java)?.cancel(activeNotificationId) }
        pendingCancelNotificationId?.let { staleId ->
            runCatching { getSystemService(NotificationManager::class.java)?.cancel(staleId) }
            pendingCancelNotificationId = null
        }
        if (rescheduleNext) {
            CourseIslandScheduler.scheduleNextAlarmFromLocal(this)
        }
        stopSelf()
    }

    private fun ensureChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return

        val liveChannel = NotificationChannel(
            LIVE_CHANNEL_ID,
            "上课实况",
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = "在状态栏和锁屏实时展示课前倒计时与下课剩余时间"
            setSound(null, null)
            enableVibration(false)
            enableLights(false)
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(liveChannel)

        val legacyChannel = NotificationChannel(
            LEGACY_CHANNEL_ID,
            "上课实况（兼容模式）",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Android 15 及以下展示上课进度"
            setSound(null, null)
            enableVibration(false)
            enableLights(false)
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(legacyChannel)
    }

    private fun extractEntry(intent: Intent): CourseIslandEntry? {
        val id = intent.getStringExtra(EXTRA_ID)?.takeIf { it.isNotEmpty() } ?: return null
        val name = intent.getStringExtra(EXTRA_NAME)?.takeIf { it.isNotEmpty() } ?: return null
        val startMillis = intent.getLongExtra(EXTRA_START_MS, 0L)
        val endMillis = intent.getLongExtra(EXTRA_END_MS, 0L)
        if (startMillis <= 0L || endMillis <= startMillis) return null
        return CourseIslandEntry(
            id = id,
            courseName = name,
            location = intent.getStringExtra(EXTRA_LOCATION).orEmpty(),
            startText = intent.getStringExtra(EXTRA_START_TEXT).orEmpty(),
            endText = intent.getStringExtra(EXTRA_END_TEXT).orEmpty(),
            startMillis = startMillis,
            endMillis = endMillis,
            isPreview = intent.getBooleanExtra(EXTRA_IS_PREVIEW, false),
        )
    }

    companion object {
        // Unified 药大拾间 teal palette (matches widget_accent #0F8F7F & app icon).
        private val BRAND_TEAL_BRIGHT = Color.parseColor("#14B8A6")
        private val BRAND_TEAL_ICON_BG = Color.parseColor("#0B786B")
        private val LIGHT_MODE_TITLE_TEAL = Color.parseColor("#14B8A6")
        private val LIGHT_MODE_SUBTITLE_TEAL = Color.parseColor("#45B8AC")
        private val IOS_LABEL_TEAL_LIGHT = Color.parseColor("#0F8F7F")
        private val IOS_TIMER_TEAL_LIGHT = Color.parseColor("#14B8A6")
        private val IOS_LABEL_TEAL_DARK = Color.parseColor("#5EEAD4")
        private val IOS_TIMER_TEAL_DARK = Color.parseColor("#2DD4BF")

        private const val LIVE_CHANNEL_ID = "course_island_live_v1"
        private const val LEGACY_CHANNEL_ID = "course_island_media"
        private const val MEDIA_SESSION_TAG = "CourseIslandSession"
        private const val NOTIFICATION_ID_BASE = 42001
        private const val NOTIFICATION_ID_SPAN = 500
        private val notificationIdSeq = AtomicInteger(0)

        private fun nextNotificationId(): Int =
            NOTIFICATION_ID_BASE + (notificationIdSeq.getAndIncrement() % NOTIFICATION_ID_SPAN)

        private const val CONTENT_REQUEST_CODE = 42002
        private const val DISMISS_REQUEST_CODE = 42003

        private const val ACTION_SHOW = "cn.lizmt.cpuweb.schedule.island.ACTION_SHOW"
        private const val ACTION_PREVIEW = "cn.lizmt.cpuweb.schedule.island.ACTION_PREVIEW"
        private const val ACTION_DISMISS = "cn.lizmt.cpuweb.schedule.island.ACTION_DISMISS"
        private const val ACTION_STOP = "cn.lizmt.cpuweb.schedule.island.ACTION_STOP"

        private const val EXTRA_ID = "id"
        private const val EXTRA_NAME = "name"
        private const val EXTRA_LOCATION = "location"
        private const val EXTRA_START_TEXT = "start_text"
        private const val EXTRA_END_TEXT = "end_text"
        private const val EXTRA_START_MS = "start_ms"
        private const val EXTRA_END_MS = "end_ms"
        private const val EXTRA_IS_PREVIEW = "is_preview"

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var isPreviewActive: Boolean = false
            private set

        fun startForEntry(context: Context, entry: CourseIslandEntry) {
            val intent = Intent(context, CourseIslandService::class.java).apply {
                action = ACTION_SHOW
                putExtra(EXTRA_ID, entry.id)
                putExtra(EXTRA_NAME, entry.courseName)
                putExtra(EXTRA_LOCATION, entry.location)
                putExtra(EXTRA_START_TEXT, entry.startText)
                putExtra(EXTRA_END_TEXT, entry.endText)
                putExtra(EXTRA_START_MS, entry.startMillis)
                putExtra(EXTRA_END_MS, entry.endMillis)
                putExtra(EXTRA_IS_PREVIEW, entry.isPreview)
            }
            runCatching { ContextCompat.startForegroundService(context, intent) }
        }

        fun startPreview(context: Context) {
            val intent = Intent(context, CourseIslandService::class.java).setAction(ACTION_PREVIEW)
            runCatching { ContextCompat.startForegroundService(context, intent) }
        }

        fun stop(context: Context) {
            val intent = Intent(context, CourseIslandService::class.java).setAction(ACTION_STOP)
            runCatching { context.startService(intent) }
        }
    }
}
