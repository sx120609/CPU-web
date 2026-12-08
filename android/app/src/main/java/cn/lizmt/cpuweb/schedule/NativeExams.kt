package cn.lizmt.cpuweb.schedule

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import cn.lizmt.cpuweb.schedule.agenda.AgendaItem
import cn.lizmt.cpuweb.schedule.agenda.AgendaKind
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * One exam arrangement as 教务 lists it (`GET /api/jwxt/exams`, the Web's 考试安排, iOS
 * `NativeExam`). Only the course name is certain; the time is 教务's own text, which each
 * school writes its own way.
 */
data class NativeExam(
    val courseName: String,
    /** e.g. "2026-07-08(09:00-12:00)" (南医) or "2027-01-05 09:30~11:30" (南中医); may be empty. */
    val examTime: String = "",
    val location: String = "",
    val seat: String = "",
    val examType: String = "",
    val examName: String = "",
    val courseCode: String = "",
    val semester: String = "",
) {
    /** 教务 gives no identity: the same course at the same time is the same exam, a moved one a new one. */
    val id: String get() = ExamRules.ID_PREFIX + ExamRules.fnv64("$semester|$courseName|$examTime")

    val time: ExamRules.When? get() = ExamRules.parse(examTime)

    /** The kind of exam when it says more than 教务's long title (期末考试, 重修). */
    val kindText: String
        get() {
            val type = examType.ifEmpty { examName }
            // 南医 writes the whole 「2025-2026学年第二学期期末考试」 into both.
            val at = type.indexOf("学期")
            return if (at >= 0) type.substring(at + 2).trim() else type
        }

    val place: String get() = listOf(location, if (seat.isEmpty()) "" else "座位 $seat").filter { it.isNotEmpty() }.joinToString(" · ")

    fun toJson(): JSONObject = JSONObject().put("courseName", courseName).put("examTime", examTime).put("location", location)
        .put("seat", seat).put("examType", examType).put("examName", examName).put("courseCode", courseCode).put("semester", semester)

    companion object {
        fun fromJson(json: JSONObject, semester: String = ""): NativeExam? {
            fun text(key: String) = (json.opt(key) as? String)?.trim().orEmpty()
            val name = text("courseName").takeIf { it.isNotEmpty() } ?: return null
            return NativeExam(name, text("examTime"), text("location"), text("seat"), text("examType"), text("examName"),
                text("courseCode"), text("semester").ifEmpty { semester })
        }
    }
}

/**
 * An exam still ahead, as the timetable, the 今天 page and the exam list show it: the
 * course, its day and times, the room and seat, and how many days off it is.
 */
data class UpcomingExam(
    val id: String,
    val courseName: String,
    /** "yyyy-MM-dd" */
    val date: String,
    /** "HH:mm", or empty when 教务 gives no clock. */
    val start: String,
    val end: String,
    val location: String,
    val seat: String,
    /** 期末考试, 重修…, or empty. */
    val kind: String,
    /** 0 today, 1 tomorrow… */
    val daysLeft: Int,
) {
    /** 「今天」, 「明天」, 「后天」, 「N 天后」. */
    val countdown: String get() = ExamRules.countdown(daysLeft)
}

/** The rules of exams, free of Android so they run in unit tests (iOS `NativeExamRules`). */
object ExamRules {
    const val ID_PREFIX = "exam:"

    data class When(val date: String, val start: String, val end: String)

    private val DATE = Regex("(\\d{4})\\s*[-/.年]\\s*(\\d{1,2})\\s*[-/.月]\\s*(\\d{1,2})\\s*日?")
    private val CLOCK = Regex("(\\d{1,2})\\s*[:：]\\s*(\\d{2})(?:\\s*[:：]\\s*\\d{2})?")

    /**
     * Reads 教务's time text as the Web's 考试安排 does (`parseExamTime`): the first real
     * date, then the clocks after it; the second clock is the end only when it is later.
     */
    fun parse(text: String): When? {
        val match = DATE.find(text) ?: return null
        val (year, month, day) = match.destructured.toList().map { it.toInt() }
        val date = runCatching { LocalDate.of(year, month, day) }.getOrNull() ?: return null
        val clocks = CLOCK.findAll(text.substring(match.range.last + 1)).mapNotNull { found ->
            val hour = found.groupValues[1].toInt()
            val minute = found.groupValues[2].toInt()
            if (hour < 24 && minute < 60) hour * 60 + minute else null
        }.toList()
        fun clock(minutes: Int) = "%02d:%02d".format(minutes / 60, minutes % 60)
        val start = clocks.firstOrNull()
        val end = clocks.getOrNull(1)?.takeIf { it > (start ?: 0) }
        return When(date.toString(), start?.let(::clock).orEmpty(), end?.let(::clock).orEmpty())
    }

    /** FNV-1a over UTF-8, as hex: stable across launches and the same as iOS. */
    fun fnv64(text: String): String {
        var value = -0x340d631b7bdddcdbL // 0xcbf29ce484222325
        text.toByteArray(Charsets.UTF_8).forEach { byte ->
            value = value xor (byte.toLong() and 0xff)
            value *= 0x100000001b3L
        }
        return java.lang.Long.toUnsignedString(value, 16)
    }

    fun isExam(id: String) = id.startsWith(ID_PREFIX)

    fun daysUntil(date: String, today: LocalDate): Int? = AgendaItem.parseDate(date)?.let { ChronoUnit.DAYS.between(today, it).toInt() }

    fun countdown(days: Int): String = when {
        days < 0 -> "已结束"
        days == 0 -> "今天"
        days == 1 -> "明天"
        days == 2 -> "后天"
        else -> "$days 天后"
    }

    /** Dated exams still ahead soonest first, then the undated ones, then the past ones newest first. */
    fun ordered(exams: List<NativeExam>, today: LocalDate): List<NativeExam> {
        val key = today.toString()
        fun rank(exam: NativeExam) = exam.time?.let { if (it.date >= key) 0 else 2 } ?: 1
        fun moment(exam: NativeExam) = exam.time?.let { it.date + it.start }.orEmpty()
        return exams.sortedWith { a, b ->
            val ranks = rank(a).compareTo(rank(b))
            if (ranks != 0) return@sortedWith ranks
            val moments = moment(a).compareTo(moment(b))
            if (moments == 0) a.courseName.compareTo(b.courseName) else if (rank(a) == 2) -moments else moments
        }
    }

    /**
     * The id the Web gives an exam it adds to the user's 日程 (`examAgendaId` in
     * web/src/components/jwxt/examAgenda.ts): two 32-bit FNV-style hashes in base 36.
     */
    fun agendaId(semester: String, exam: NativeExam): String {
        val key = "$semester|${exam.examName.trim()}|${exam.courseCode.ifEmpty { exam.courseName }.trim()}"
        fun hash(seed: Long): String {
            var value = seed and 0xffffffffL
            key.forEach { char ->
                value = value xor char.code.toLong()
                value = (value * 0x01000193L) and 0xffffffffL
            }
            return java.lang.Long.toString(value, 36).padStart(7, '0')
        }
        return "ex" + hash(0x811c9dc5L) + hash(0x01234567L)
    }

    /** The 日程 the Web would write for an exam (「考试：药剂学 @E306」), for 加入日程 here. */
    fun agendaDraft(exam: NativeExam): AgendaItem? {
        val time = exam.time ?: return null
        val location = exam.location.trim().take(40)
        val details = listOf(
            if (exam.seat.isNotEmpty()) "座位号 ${exam.seat.trim()}" else "",
            exam.examType.trim(),
            if (exam.examName.isNotEmpty() && exam.examName != exam.examType) exam.examName.trim() else "",
        ).filter { it.isNotEmpty() }.distinct()
        return AgendaItem(
            id = agendaId(exam.semester, exam), kind = AgendaKind.Event,
            title = ("考试：" + exam.courseName.trim().ifEmpty { "课程" } + if (location.isNotEmpty()) " @$location" else "").replace(Regex("\\s+"), " ").take(60),
            date = time.date, start = time.start, end = time.end.takeIf { time.start.isNotEmpty() && it > time.start }.orEmpty(),
            location = location, note = details.joinToString("\n"), remind = 1440,
        )
    }

    /** A 日程 of the user's that is this exam, added on the Web or here: the same id, or 「考试：课程」 on its day. */
    fun covered(exam: NativeExam, agenda: List<AgendaItem>): AgendaItem? {
        val time = exam.time ?: return null
        val name = exam.courseName.trim()
        val id = agendaId(exam.semester, exam)
        return agenda.firstOrNull { item ->
            item.id == id || (item.id.startsWith("ex") && item.date == time.date &&
                (item.title.startsWith("考试：$name") || item.title.startsWith("考试:$name")))
        }
    }

    /**
     * The exams still ahead (or today) as read-only 日程, so the week, day and month views
     * and the 日程 widget draw them like the rest. Made from 教务's list each time, never saved;
     * one the user already added as a 日程 of their own is left to that one.
     */
    fun agendaItems(exams: List<NativeExam>, today: LocalDate, agenda: List<AgendaItem> = emptyList()): List<AgendaItem> {
        val key = today.toString()
        val seen = HashSet<String>()
        return exams.mapNotNull { exam ->
            val time = exam.time ?: return@mapNotNull null
            if (time.date < key || !seen.add(exam.id) || covered(exam, agenda) != null) return@mapNotNull null
            AgendaItem(
                id = exam.id, kind = AgendaKind.Event, title = "考试 · ${exam.courseName}", date = time.date,
                start = time.start, end = time.end, location = exam.place, note = exam.kindText, remind = 1440,
            )
        }
    }

    /** The exams from [today] on, soonest first; undated ones are left out. */
    fun upcoming(exams: List<NativeExam>, today: LocalDate): List<UpcomingExam> = ordered(exams, today).mapNotNull { exam ->
        val time = exam.time ?: return@mapNotNull null
        val days = daysUntil(time.date, today) ?: return@mapNotNull null
        if (days < 0) return@mapNotNull null
        UpcomingExam(exam.id, exam.courseName, time.date, time.start, time.end, exam.location, exam.seat, exam.kindText, days)
    }.distinctBy { it.id }
}

/**
 * The user's exams (考试安排) in the app: read through the page's bridge
 * `CPUTimeNativeExams` (web/src/utils/nativeExamsBridge.ts), kept in
 * `files/exam-cache.json` by account, and shown in the timetable as read-only 日程.
 * Schools whose 教务 has no exam data answer `supported: false` and nothing shows.
 *
 * Other parts of the app (the 今天 page) read [upcoming].
 */
class NativeExams(
    private val context: Context,
    private val scope: CoroutineScope,
    /** One bridge request; the reply is the bridge's JSON, or null when the page could not answer. */
    private val request: suspend (JSONObject) -> String?,
) {
    private val cached = readCache(context)
    var exams by mutableStateOf(cached.exams)
        private set
    /** This school's 教务 lists exams. Kept from the last answer, so the entry shows at once. */
    var supported by mutableStateOf(cached.supported)
        private set
    var semester by mutableStateOf(cached.semester)
        private set
    /** Why the last read failed, while the kept list is still shown. */
    var error by mutableStateOf("")
        private set
    var loading by mutableStateOf(false)
        private set
    private var account = cached.account
    private var job: Job? = null
    private var lastLoaded = 0L
    private var frozen = false

    /** The exams from [today] on, soonest first, for the 今天 page and the timetable. */
    fun upcoming(today: LocalDate = LocalDate.now()): List<UpcomingExam> = ExamRules.upcoming(exams, today)

    /** Read-only 日程 for the exams still ahead, minus those the user added as 日程 of their own. */
    fun agendaItems(agenda: List<AgendaItem>, today: LocalDate = LocalDate.now()): List<AgendaItem> =
        ExamRules.agendaItems(exams, today, agenda)

    /** Debug builds only (`--ez debugExams true`): sample exams without a site session. */
    internal fun debugSeed(sample: List<NativeExam>) {
        frozen = true
        supported = true
        semester = sample.firstOrNull()?.semester.orEmpty()
        exams = sample
        writeCache(context, Cache("debug", true, semester, sample))
    }

    /** Reads the list again; without [force] at most every ten minutes (教务 is slow). */
    fun refresh(force: Boolean = false) {
        if (frozen) return
        val now = System.currentTimeMillis()
        if (job?.isActive == true || (!force && now - lastLoaded < 10 * 60_000L)) return
        lastLoaded = now
        job = scope.launch {
            loading = true
            accept(request(JSONObject()))
            loading = false
        }
    }

    /** Forgets the list (signed out or another account). */
    fun clear() {
        if (frozen) return
        exams = emptyList()
        error = ""
        account = ""
        semester = ""
        writeCache(context, Cache("", supported, "", emptyList()))
    }

    internal fun accept(raw: String?) {
        val reply = raw?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return
        // An older site without the bridge, or the page not signed in yet: keep what is shown.
        if (reply.optBoolean("missing", false)) return
        supported = reply.optBoolean("supported", false)
        if (!supported || !reply.optBoolean("authenticated", false)) {
            exams = emptyList()
            error = ""
            writeCache(context, Cache("", supported, "", emptyList()))
            return
        }
        val nextAccount = reply.optString("account")
        if (reply.has("error")) {
            // 教务 is down for a moment: keep the list of the same account.
            error = reply.optString("error")
            if (nextAccount.isNotEmpty() && nextAccount != account) exams = emptyList()
            return
        }
        error = ""
        account = nextAccount
        semester = reply.optString("semester")
        val array = reply.optJSONArray("list") ?: JSONArray()
        exams = (0 until array.length()).mapNotNull { array.optJSONObject(it)?.let { row -> NativeExam.fromJson(row, semester) } }.take(200)
        writeCache(context, Cache(account, true, semester, exams))
    }

    internal data class Cache(val account: String, val supported: Boolean, val semester: String, val exams: List<NativeExam>)

    companion object {
        private const val FILE = "exam-cache.json"

        internal fun readCache(context: Context): Cache {
            val raw = runCatching { File(context.filesDir, FILE).takeIf { it.exists() }?.readText() }.getOrNull()
            val json = raw?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return Cache("", false, "", emptyList())
            val list = json.optJSONArray("list") ?: JSONArray()
            val semester = json.optString("semester")
            return Cache(json.optString("account"), json.optBoolean("supported"), semester,
                (0 until list.length()).mapNotNull { list.optJSONObject(it)?.let { row -> NativeExam.fromJson(row, semester) } })
        }

        private fun writeCache(context: Context, cache: Cache) {
            runCatching {
                val body = JSONObject().put("account", cache.account).put("supported", cache.supported).put("semester", cache.semester)
                    .put("list", JSONArray(cache.exams.map { it.toJson() })).toString()
                val temp = File(context.filesDir, "$FILE.tmp")
                temp.writeText(body)
                if (!temp.renameTo(File(context.filesDir, FILE))) {
                    File(context.filesDir, FILE).writeText(body)
                    temp.delete()
                }
            }
        }

        /** The kept exams still ahead as 日程, for the widget, which has no app running. */
        fun cachedAgendaItems(context: Context, agenda: List<AgendaItem>, today: LocalDate = LocalDate.now()): List<AgendaItem> =
            ExamRules.agendaItems(readCache(context).exams, today, agenda)
    }
}
