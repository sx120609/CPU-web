package cn.lizmt.cpuweb.schedule

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import kotlin.coroutines.coroutineContext
import kotlin.math.floor
import kotlin.math.max

/**
 * Files handed to the share sheet: a timetable picture. Each export gets a
 * folder of its own under the cache's `shared/`, so two exports with the same
 * name never overwrite each other (iOS `NativeShareFiles`). Android does not
 * say when the receiving app has finished reading, so a folder goes once it is
 * an hour old: at the next export, or at the next launch.
 */
internal object ShareFiles {
    private const val KEEP_MILLIS = 60 * 60 * 1000L

    fun root(context: Context): File = File(context.cacheDir, "shared")

    /** Writes [bitmap] as a PNG named [fileName] into a new folder and returns the file. */
    fun write(context: Context, bitmap: Bitmap, fileName: String): File {
        sweep(context)
        val folder = File(root(context), UUID.randomUUID().toString()).apply { mkdirs() }
        val file = File(folder, fileName)
        try {
            // A hardware bitmap (what a recorded layer gives back) is copied before it is encoded.
            val readable = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O && bitmap.config == Bitmap.Config.HARDWARE) bitmap.copy(Bitmap.Config.ARGB_8888, false) else bitmap
            file.outputStream().use { if (!readable.compress(Bitmap.CompressFormat.PNG, 100, it)) error("PNG encoding failed") }
        } catch (failure: Throwable) {
            folder.deleteRecursively()
            throw failure
        }
        return file
    }

    /** Deletes the folder [file] was written into; anything outside the share folder is left alone. */
    fun remove(context: Context, file: File) {
        val folder = file.parentFile ?: return
        if (folder.parentFile?.canonicalPath == root(context).canonicalPath) folder.deleteRecursively()
    }

    /** Clears exports older than an hour, and the loose files the single-folder version left. */
    fun sweep(context: Context, now: Long = System.currentTimeMillis()) {
        root(context).listFiles()?.forEach { entry ->
            if (entry.isFile || now - entry.lastModified() > KEEP_MILLIS) entry.deleteRecursively()
        }
    }

    /** Opens the system share sheet for [file]; false when there is none. */
    fun open(context: Context, file: File, title: String): Boolean = runCatching {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        intent.clipData = ClipData.newRawUri(file.name, uri)
        context.startActivity(Intent.createChooser(intent, title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        true
    }.getOrDefault(false)

    /**
     * Encodes and writes [bitmap] off the main thread, then opens the share
     * sheet. A cancelled export (a newer one, or the timetable left) opens
     * nothing and leaves no file behind.
     */
    suspend fun share(context: Context, bitmap: Bitmap, fileName: String, title: String): Boolean {
        val file = withContext(Dispatchers.IO) { runCatching { write(context, bitmap, fileName) }.getOrNull() } ?: return false
        try {
            coroutineContext.ensureActive()
        } catch (cancelled: Throwable) {
            remove(context, file)
            throw cancelled
        }
        return open(context, file, title)
    }
}

/**
 * The week as a picture, as iOS 4.22 draws it after NapTable: a phone-shaped
 * canvas 520 wide with a 32 inset, the rows stretched until the picture is
 * about 5:9 and never shorter than 46.
 */
internal object WeekPictureLayout {
    const val WIDTH = 520f
    const val INSET = 32f
    /** The title block and the space under it. */
    const val HEADER = 76f
    const val HEIGHT = WIDTH * 9 / 5
    const val MIN_ROW = 46f
    /** The classic grid's date row and the gap under it. */
    private const val CLASSIC_HEADER = 40f

    /** What the grid has under the title. */
    private const val ROOM = HEIGHT - 2 * INSET - HEADER

    /** The classic grid's row pitch (a row and the 4 under it). */
    fun classicStride(slots: Int): Float = max(MIN_ROW, floor((ROOM - CLASSIC_HEADER) / slots.coerceAtLeast(1)))

    /** A styled grid's row height. */
    fun styledRow(style: ScheduleVisualStyle, slots: Int): Float = max(MIN_ROW, floor(styledWeekRowHeight(ROOM + 6f, style, slots.coerceAtLeast(1))))

    /** "09.07 - 09.13", as the iOS picture dates the week. */
    fun range(monday: String, sunday: String): String? {
        fun short(date: String) = date.split('-').takeIf { it.size >= 3 }?.let { "${it[it.size - 2]}.${it.last()}" }
        val first = short(monday) ?: return null
        val last = short(sunday) ?: return null
        return "$first - $last"
    }
}

/**
 * Draws [content] at [width] where nobody sees it, records it and hands the
 * picture to [onReady] once it has been drawn. It sits under everything else
 * and takes no touches or accessibility focus.
 */
@Composable
internal fun OffscreenPicture(width: Dp, onReady: (ImageBitmap) -> Unit, content: @Composable () -> Unit) {
    val layer = rememberGraphicsLayer()
    val drawn = remember { booleanArrayOf(false) }
    Box(Modifier.size(0.dp)) {
        Box(
            Modifier.wrapContentSize(Alignment.TopStart, unbounded = true).requiredWidth(width).clearAndSetSemantics {}
                .drawWithContent {
                    // Recorded into the layer only: the layer itself is never drawn on screen.
                    layer.record { this@drawWithContent.drawContent() }
                    drawn[0] = true
                },
        ) { content() }
    }
    LaunchedEffect(layer) {
        while (!drawn[0]) withFrameNanos {}
        onReady(layer.toImageBitmap())
    }
}

/** The picture as an Android bitmap. */
internal fun ImageBitmap.toShareBitmap(): Bitmap = asAndroidBitmap()
