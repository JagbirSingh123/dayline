package app.dayline

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Turns the plan into phone alarms. Only the next moment of each kind is registered, so nothing runs in between. */
object Clock {
    private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    private const val LATE = 30 * 60_000L

    /** Called after every new plan. */
    fun planned(c: Context) {
        val p = Store.plan(c); val out = JSONArray()
        for (a in p.list("alarms")) out.put(JSONObject().put("id", a.getString("id")).put("at", a.getLong("at")).put("label", a.optString("label")).put("sub", a.optString("sub")))
        Store.early(c).edit().putString("list", out.toString()).putInt("snooze", p.optInt("snooze", 5)).apply()
        arm(c)
        val t = Store.prefs(c); if (!t.contains("tick")) t.edit().putLong("tick", System.currentTimeMillis()).apply()
        // the rest of a stretch was cancelled: what comes next is a new stretch, or nothing, so the sound comes back now
        val next = p.list("events").filter { it.optString("k") == "ring" && it.getLong("at") > System.currentTimeMillis() }.minByOrNull { it.getLong("at") }
        if (t.getBoolean("hushed", false) && next?.optString("mode") != "normal") ring(c, "normal")
        tick(c)
    }

    /** The next wake-up. Works before the first unlock. */
    @Synchronized fun arm(c: Context) {
        val e = Store.early(c); val now = System.currentTimeMillis(); var fired = e.getLong("fired", 0)
        if (fired > now + 60_000) { fired = now; e.edit().putLong("fired", now).apply() } // the clock was set back: repair the mark, or alarms would be skipped or repeat
        val list = try { JSONArray(e.getString("list", "[]")).objects() } catch (x: JSONException) { emptyList() }
        var best = list.filter { it.getLong("at") > fired && it.getLong("at") > now - LATE }.minByOrNull { it.getLong("at") }
        val sn = e.getString("again", null)?.let { try { JSONObject(it) } catch (x: JSONException) { null } }
        if (sn != null && sn.getLong("at") <= now - LATE) e.edit().remove("again").apply()
        if (sn != null && sn.getLong("at") > now - LATE && (best == null || sn.getLong("at") < best.getLong("at"))) best = sn
        val am = c.getSystemService(AlarmManager::class.java)
        val i = Intent(c, AlarmReceiver::class.java)
        if (best == null) { am.cancel(PendingIntent.getBroadcast(c, 1, i, FLAGS)); return }
        i.putExtra("a", best.toString())
        am.setAlarmClock(AlarmManager.AlarmClockInfo(best.getLong("at"), screen(c, "alarm", 2)), PendingIntent.getBroadcast(c, 1, i, FLAGS))
    }
    @Synchronized fun snooze(c: Context, a: JSONObject, at: Long, n: Int) { Store.early(c).edit().putString("again", JSONObject(a.toString()).apply { remove("brief") }.put("at", at).put("n", n).toString()).apply(); arm(c) }

    /** Runs everything due since the last tick, then registers the next moment. */
    @Synchronized fun tick(c: Context): Boolean {
        val p = Store.plan(c); val prefs = Store.prefs(c); val now = System.currentTimeMillis(); val last = prefs.getLong("tick", now)
        val ev = p.list("events"); var refresh = false; var ring: String? = null
        for (e in ev) { val at = e.getLong("at"); if (at <= last || at > now) continue
            when (e.optString("k")) { "ring" -> ring = e.optString("mode"); "refresh" -> refresh = true; else -> if (now < e.optLong("until", at + LATE)) notify(c, e) } }
        ring?.let { ring(c, it) }
        prefs.edit().putLong("tick", now).apply()
        Widget.draw(c)
        val am = c.getSystemService(AlarmManager::class.java)
        ev.map { it.getLong("at") }.filter { it > now }.minOrNull().let { at -> val pi = tickIntent(c, 13, "tick"); if (at != null) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi) else am.cancel(pi) }
        // the widget alone never wakes the phone
        p.list("widget").map { it.getLong("at") }.filter { it > now }.minOrNull()?.let { am.set(AlarmManager.RTC, it, PendingIntent.getBroadcast(c, 4, Intent(c, TickReceiver::class.java).setAction("widget"), FLAGS)) }
        return refresh
    }

    /** Foreground broadcasts: with the screen off, Android would otherwise give the hidden page too little time to finish. */
    private fun tickIntent(c: Context, code: Int, what: String) = PendingIntent.getBroadcast(c, code, Intent(c, TickReceiver::class.java).setAction(what).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), FLAGS)
    /** Class group messages wait here: a burst is handled once, and never more than once a minute. */
    fun messages(c: Context) {
        val now = System.currentTimeMillis(); val last = Store.prefs(c).getLong("waRun", 0).let { if (it > now) 0 else it }
        val p = Store.prefs(c); if (p.getLong("waDue", 0) in now..now + 60_000) return // already on its way: a busy group must not push it back
        val at = maxOf(now + 4_000, last + 60_000); p.edit().putLong("waDue", at).apply()
        c.getSystemService(AlarmManager::class.java).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, tickIntent(c, 15, "messages"))
    }

    private fun ring(c: Context, mode: String) {
        val am = c.getSystemService(AudioManager::class.java); val p = Store.prefs(c)
        try {
            if (mode == "vibrate" && am.ringerMode == AudioManager.RINGER_MODE_NORMAL) { am.ringerMode = AudioManager.RINGER_MODE_VIBRATE; p.edit().putBoolean("hushed", true).apply() }
            if (mode == "normal") { if (p.getBoolean("hushed", false) && am.ringerMode == AudioManager.RINGER_MODE_VIBRATE) am.ringerMode = AudioManager.RINGER_MODE_NORMAL; p.edit().putBoolean("hushed", false).apply() }
        } catch (e: SecurityException) { /* Do Not Disturb is in charge: leave it */ }
    }

    fun screen(c: Context, route: String, code: Int): PendingIntent = PendingIntent.getActivity(c, code, Intent(c, MainActivity::class.java).setAction("open.$route").putExtra("r", route).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS)

    private fun notify(c: Context, e: JSONObject) {
        val nm = c.getSystemService(NotificationManager::class.java); if (!nm.areNotificationsEnabled()) return
        val id = e.getString("id"); val n = id.hashCode(); val text = e.optString("text")
        val b = Notification.Builder(c, e.optString("ch", "task")).setSmallIcon(R.drawable.ic_note).setColor(c.getColor(R.color.acc)).setContentTitle(e.optString("title")).setContentText(text)
            .setAutoCancel(true).setShowWhen(true).setWhen(e.getLong("at")).setContentIntent(screen(c, e.optString("open", "today"), n)).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setTimeoutAfter(maxOf(60_000, e.optLong("until", 0) - System.currentTimeMillis()))
        e.optJSONArray("lines")?.let { l -> b.setStyle(Notification.BigTextStyle().bigText((0 until l.length()).joinToString("\n") { l.getString(it) })) }
        e.optJSONArray("actions")?.let { l -> for (k in 0 until minOf(3, l.length())) {
            val a = l.getJSONArray(k); val o = a.getJSONObject(1)
            val pi = if (o.has("open")) screen(c, o.getString("open"), n + k + 1) else PendingIntent.getBroadcast(c, n + k + 1, Intent(c, ActReceiver::class.java).setAction("$id.$k").putExtra("act", o.toString()).putExtra("id", id), FLAGS)
            b.addAction(Notification.Action.Builder(null, a.getString(0), pi).build())
        } }
        nm.notify(id, 0, b.build())
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val a = try { JSONObject(i.getStringExtra("a") ?: return) } catch (e: JSONException) { return }
        val e = Store.early(c); val ed = e.edit()
        if (a.has("n")) ed.remove("again") else { val f = e.getLong("fired", 0); val at = a.getLong("at"); ed.putLong("fired", if (f > System.currentTimeMillis() + 60_000) at else maxOf(f, at)) }
        ed.commit()
        try { Clock.arm(c) } catch (x: RuntimeException) { /* ringing now matters more */ }
        c.startForegroundService(Intent(c, AlarmService::class.java).setAction("ring").putExtra("a", a.toString()))
    }
}

class TickReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == "messages") { Store.prefs(c).edit().putLong("waRun", System.currentTimeMillis()).remove("waDue").apply(); val r = goAsync(); Headless.run(c) { r.finish() }; return }
        if (Clock.tick(c)) { val r = goAsync(); Headless.run(c) { r.finish() } } }
}

/** A button in a notification or a tick in the widget. */
class ActReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val act = try { JSONObject(i.getStringExtra("act") ?: return) } catch (e: JSONException) { return }
        i.getStringExtra("id")?.let { c.getSystemService(NotificationManager::class.java).cancel(it, 0) }
        Store.post(c, act); val r = goAsync(); Headless.run(c) { r.finish() }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        Clock.arm(c)
        if (!Store.unlocked(c) || i.action == Intent.ACTION_LOCKED_BOOT_COMPLETED) return
        Clock.tick(c); val r = goAsync(); Headless.run(c) { r.finish() }
    }
}
