package app.dayline

import android.app.Activity
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AlarmService : Service() {
    companion object { var current: JSONObject? = null; var missed = false; var onChange: (() -> Unit)? = null; private const val RING_FOR = 10 * 60_000L; private const val MAX_AUTO = 3 }
    private val h = Handler(Looper.getMainLooper()); private var player: MediaPlayer? = null; private var lock: PowerManager.WakeLock? = null; private var focus: AudioFocusRequest? = null; private var vol = 0.15f
    private val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    private val vib get() = getSystemService(VibratorManager::class.java).defaultVibrator
    override fun onBind(i: Intent?): IBinder? = null

    override fun onStartCommand(i: Intent?, f: Int, id: Int): Int {
        when (i?.action) {
            "ring" -> ring(JSONObject(i.getStringExtra("a")!!))
            "snooze" -> current?.let { again(it, false) } ?: stopSelf()
            "dismiss" -> dismiss()
            else -> stopSelf()
        }
        return START_REDELIVER_INTENT
    }

    private fun act(a: String) = PendingIntent.getService(this, a.hashCode(), Intent(this, AlarmService::class.java).setAction(a), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun ring(a: JSONObject) {
        quiet(); current = a; missed = false
        // kept aside, because the plan is rebuilt without this alarm while it is snoozed
        if (Store.unlocked(this)) { val id = a.optString("id"); val p = Store.prefs(this); val fresh = Store.plan(this).list("alarms").firstOrNull { it.optString("id") == id }?.optJSONObject("brief")
            if (fresh != null) p.edit().putString("brief", fresh.toString()).putString("briefId", id).apply()
            val s = if (fresh != null) fresh.toString() else if (p.getString("briefId", "") == id) p.getString("brief", null) else null; if (s != null) a.put("brief", JSONObject(s)) }
        val show = PendingIntent.getActivity(this, 9, Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(this, "alarm").setSmallIcon(R.drawable.ic_note).setColor(getColor(R.color.acc)).setContentTitle(a.optString("label", "Alarm")).setContentText(a.optString("sub")).setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true).setContentIntent(show).setFullScreenIntent(show, true).setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(Notification.Action.Builder(null, "Snooze", act("snooze")).build()).addAction(Notification.Action.Builder(null, "Turn off", act("dismiss")).build()).build()
        startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED)
        lock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dayline:alarm").apply { acquire(RING_FOR + 60_000) }
        val am = getSystemService(AudioManager::class.java)
        focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attrs).build().also { am.requestAudioFocus(it) }
        // an alarm volume near zero would mean sleeping through it
        val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM); if (am.getStreamVolume(AudioManager.STREAM_ALARM) < max / 3) try { am.setStreamVolume(AudioManager.STREAM_ALARM, max / 2, 0) } catch (e: SecurityException) { }
        play(); vol = 0.15f; fade()
        vib.vibrate(VibrationEffect.createWaveform(longArrayOf(1500, 500, 300, 500, 1200), 0), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        h.postDelayed({ if (a.optInt("auto") < MAX_AUTO) again(a, true) else { missed = true; log(a, "missed"); end() } }, RING_FOR)
        onChange?.invoke()
    }
    private fun play() {
        val own = Store.early(this).getString("tone", null)?.let(Uri::parse); val std = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM)
        for (u in listOfNotNull(own, std, Uri.parse("android.resource://$packageName/${R.raw.chime}"))) {
            val p = MediaPlayer()
            try { p.setAudioAttributes(attrs); p.setDataSource(this, u); p.isLooping = true; p.setVolume(vol, vol); p.prepare(); p.start(); player = p; return } catch (e: Exception) { p.release() }
        }
    }
    private fun fade() { player?.setVolume(vol, vol); if (vol < 1f) { vol = minOf(1f, vol + 0.05f); h.postDelayed(::fade, 1500) } }
    private fun quiet() { h.removeCallbacksAndMessages(null); player?.run { try { stop() } catch (e: IllegalStateException) { }; release() }; player = null; vib.cancel(); focus?.let { getSystemService(AudioManager::class.java).abandonAudioFocusRequest(it) }; focus = null; lock?.let { if (it.isHeld) it.release() }; lock = null }
    private fun again(a: JSONObject, auto: Boolean) {
        val n = a.optInt("n") + 1; if (auto) a.put("auto", a.optInt("auto") + 1)
        Clock.snooze(this, a, System.currentTimeMillis() + Store.early(this).getInt("snooze", 5) * 60_000L, n); end()
    }
    private fun dismiss() { current?.let { log(it, "off") }; end() }
    private fun log(a: JSONObject, how: String) { if (Store.unlocked(this)) { Store.post(this, JSONObject().put("act", "woke").put("id", a.optString("id")).put("n", a.optInt("n")).put("at", System.currentTimeMillis()).put("how", how)); Headless.run(applicationContext) {} } }
    private fun end() { quiet(); current = null; stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); onChange?.invoke() }
    override fun onDestroy() { quiet(); super.onDestroy() }
}

/** Shown over the lock screen. Native on purpose: it has to work even before the phone is first unlocked. */
class AlarmActivity : Activity() {
    private var shown: JSONObject? = null; private var brief = false; private val h = Handler(Looper.getMainLooper())
    private val d get() = resources.displayMetrics.density
    private fun px(v: Int) = (v * d).toInt()
    private val face by lazy { resources.getFont(R.font.hanken) }
    private fun text(s: String, sp: Float, w: Int, color: Int) = TextView(this).apply { text = s; textSize = sp; typeface = face; fontVariationSettings = "'wght' $w"; setTextColor(getColor(color)) }
    private fun button(s: String, bg: Int, ink: Int, go: () -> Unit) = text(s, 18f, 650, ink).apply { gravity = Gravity.CENTER; minHeight = px(64); setPadding(px(20), 0, px(20), 0); background = GradientDrawable().apply { setColor(getColor(bg)); cornerRadius = px(32).toFloat() }; isClickable = true; isFocusable = true; defaultFocusHighlightEnabled = false; setOnClickListener { go() } }
    private fun lp(w: Int = MATCH_PARENT, ht: Int = WRAP_CONTENT, weight: Float = 0f, top: Int = 0) = LinearLayout.LayoutParams(w, ht, weight).apply { topMargin = px(top) }

    override fun onCreate(b: Bundle?) { super.onCreate(b); window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); AlarmService.onChange = ::update; update() }
    override fun onNewIntent(i: Intent?) { super.onNewIntent(i); brief = false; update() }
    override fun onDestroy() { h.removeCallbacksAndMessages(null); AlarmService.onChange = null; if (brief) Speaker.stop(); super.onDestroy() }
    @Deprecated("Deprecated in Java") override fun onBackPressed() { if (AlarmService.current == null) finish() }
    private fun send(a: String) { startService(Intent(this, AlarmService::class.java).setAction(a)) }

    private fun update() {
        val a = AlarmService.current
        if (a != null) { brief = false; shown = a; Speaker.stop(); ringing(a) }
        else { val was = shown; if (was == null || brief) { if (!brief) finish(); return }; if (Store.early(this).contains("again") || AlarmService.missed) finish() else morning(was) }
    }
    private fun ringing(a: JSONObject) {
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(px(28), px(72), px(28), px(36)); setBackgroundColor(getColor(R.color.bg)) }
        val now = Date(); val t = text(SimpleDateFormat("h:mm", Locale.ENGLISH).format(now), 96f, 700, R.color.ink).apply { letterSpacing = -0.03f; includeFontPadding = false }
        fun step() { t.text = SimpleDateFormat("h:mm", Locale.ENGLISH).format(Date()); h.postDelayed(::step, 5000) }; h.removeCallbacksAndMessages(null); step()
        root.addView(text(SimpleDateFormat("EEEE, d MMMM", Locale.ENGLISH).format(now), 20f, 500, R.color.soft), lp()); root.addView(t, lp(top = 4))
        root.addView(text(a.optString("label", "Alarm"), 24f, 650, R.color.ink), lp(top = 20)); if (a.optString("sub").isNotEmpty()) root.addView(text(a.optString("sub"), 17f, 450, R.color.soft), lp(top = 4))
        root.addView(View(this), lp(ht = 0, weight = 1f))
        root.addView(button("Snooze ${Store.early(this).getInt("snooze", 5)} minutes", R.color.tint, R.color.ink) { send("snooze") }, lp()); root.addView(button("I'm awake", R.color.acc, R.color.on) { send("dismiss") }, lp(top = 12))
        setContentView(root)
    }
    /** What the day holds, right after the alarm. */
    private fun morning(a: JSONObject) {
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) // from here on the phone may go dark by itself
        h.removeCallbacksAndMessages(null)
        val b = a.optJSONObject("brief")
        if (b == null) { finish(); return }
        brief = true
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        list.addView(text("Good morning", 17f, 500, R.color.soft), lp()); list.addView(text(b.optString("title"), 30f, 700, R.color.ink).apply { letterSpacing = -0.02f }, lp(top = 2)); list.addView(View(this), lp(ht = px(16)))
        for (r in b.list("rows")) {
            val row = LinearLayout(this).apply { setPadding(0, px(9), 0, px(9)) }
            row.addView(text(r.optString("t"), 16f, 500, R.color.soft).apply { fontFeatureSettings = "tnum" }, LinearLayout.LayoutParams(px(60), WRAP_CONTENT))
            val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }; col.addView(text(r.optString("h"), 18f, 600, R.color.ink)); if (r.optString("s").isNotEmpty()) col.addView(text(r.optString("s"), 15f, 450, R.color.soft)); row.addView(col, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f)); list.addView(row, lp())
        }
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(px(28), px(56), px(28), px(36)); setBackgroundColor(getColor(R.color.bg)) }
        root.addView(ScrollView(this).apply { addView(list); isVerticalScrollBarEnabled = false }, lp(ht = 0, weight = 1f))
        val speech = b.optString("speech"); val two = LinearLayout(this)
        if (speech.isNotEmpty()) { two.addView(button("Stop reading", R.color.tint, R.color.ink) { Speaker.stop() }, lp(w = 0, weight = 1f)); two.addView(View(this), LinearLayout.LayoutParams(px(12), 1)) }
        two.addView(button("Close", R.color.acc, R.color.on) { finish() }, lp(w = 0, weight = 1f)); root.addView(two, lp(top = 16))
        setContentView(root); if (speech.isNotEmpty()) Speaker.say(this, speech, true)
    }
}

object Speaker {
    private var tts: android.speech.tts.TextToSpeech? = null
    fun say(c: Context, s: String, alarm: Boolean) {
        stop(); var t: android.speech.tts.TextToSpeech? = null
        t = android.speech.tts.TextToSpeech(c.applicationContext) { ok ->
            val x = t ?: return@TextToSpeech; if (ok != android.speech.tts.TextToSpeech.SUCCESS) return@TextToSpeech
            x.setAudioAttributes(AudioAttributes.Builder().setUsage(if (alarm) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            x.setLanguage(Locale.forLanguageTag("en-IN")).let { if (it < 0) x.setLanguage(Locale.ENGLISH) }; x.setSpeechRate(0.95f)
            s.take(3500).split(Regex("(?<=[.!?])\\s+")).forEachIndexed { k, p -> x.speak(p, android.speech.tts.TextToSpeech.QUEUE_ADD, null, "s$k") }
        }
        tts = t
    }
    fun stop() { tts?.run { stop(); shutdown() }; tts = null }
}
