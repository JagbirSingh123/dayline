package app.dayline

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.biometrics.BiometricManager
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import android.provider.CalendarContract.Reminders
import android.provider.Settings
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

/** All that the web code can ask of the phone. Only the app's own signed files can reach it: see Site.answer. */
class Bridge(private val c: Context, private val host: Host?, private val run: Int = 0) {
    private fun has(p: String) = c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    private fun cal() = has(Manifest.permission.READ_CALENDAR) && has(Manifest.permission.WRITE_CALENDAR)
    private fun ui(f: (Host) -> Unit) { host?.let { a -> a.runOnUiThread { if (!a.isFinishing) f(a) } } }

    @JavascriptInterface fun load(): String { val (r, j) = Store.load(c); return JSONObject().put("rev", r).put("json", j).toString() }
    @JavascriptInterface fun save(rev: Int, json: String): Boolean { host?.saving = true; try { return Store.save(c, rev, json) } finally { host?.saving = false } }
    @JavascriptInterface fun setPlan(json: String) { Store.setPlan(c, json); Clock.planned(c) }
    @JavascriptInterface fun inbox(): String = Store.inbox(c).toString()
    @JavascriptInterface fun clearInbox(n: Int) = Store.clearInbox(c, n)
    @JavascriptInterface fun done() { if (host == null) Headless.done(c, run) }
    @JavascriptInterface fun ready() { if (host != null) Updater.good(c) }
    @JavascriptInterface fun close() = ui { it.finish() }

    @JavascriptInterface fun info(): String {
        val nm = c.getSystemService(NotificationManager::class.java)
        return JSONObject().put("notif", nm.areNotificationsEnabled()).put("cal", cal()).put("full", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent())
            .put("battery", c.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(c.packageName)).put("install", c.packageManager.canRequestPackageInstalls()).put("exact", c.getSystemService(AlarmManager::class.java).canScheduleExactAlarms())
            .put("shell", BuildConfig.SHELL).put("web", Site.version(c)).put("tone", tone()).put("bio", c.getSystemService(BiometricManager::class.java).canAuthenticate(MainActivity.AUTH) == BiometricManager.BIOMETRIC_SUCCESS).toString()
    }
    private fun tone() = try { Store.early(c).getString("tone", null)?.let { RingtoneManager.getRingtone(c, Uri.parse(it))?.getTitle(c) } ?: "Phone's default" } catch (e: Exception) { "Phone's default" }

    @SuppressLint("InlinedApi") @JavascriptInterface fun ask(what: String) = ui { a ->
        val pkg = Uri.parse("package:${a.packageName}")
        try { when (what) {
            "notif" -> a.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
            "cal" -> a.requestPermissions(arrayOf(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR), 2)
            "full" -> a.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg))
            "battery" -> a.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg))
            "chat" -> a.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listener().flattenToString()))
            "app" -> a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg))
            "install" -> a.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg))
        } } catch (e: android.content.ActivityNotFoundException) { a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)) }
    }

    /* ---- Google Calendar, through the copy that the phone keeps in sync ---- */
    private fun calendars(): List<JSONObject> {
        val out = ArrayList<JSONObject>(); if (!cal()) return out
        c.contentResolver.query(Calendars.CONTENT_URI, arrayOf(Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME, Calendars.ACCOUNT_NAME, Calendars.CALENDAR_ACCESS_LEVEL, Calendars.ACCOUNT_TYPE, Calendars.IS_PRIMARY), "${Calendars.VISIBLE}=1", null, null)?.use { q -> while (q.moveToNext()) out += JSONObject().put("id", q.getLong(0)).put("name", q.getString(1) ?: "Calendar").put("acc", q.getString(2) ?: "").put("write", q.getInt(3) >= Calendars.CAL_ACCESS_CONTRIBUTOR).put("google", q.getString(4) == "com.google").put("main", q.getInt(5) == 1) }
        return out.sortedByDescending { (if (it.getBoolean("google")) 2 else 0) + if (it.getBoolean("main")) 1 else 0 }
    }
    private fun writable(id: Long) = calendars().any { it.getLong("id") == id && it.getBoolean("write") }
    @JavascriptInterface fun calList(): String = JSONArray(calendars()).toString()
    @JavascriptInterface fun calEvents(from: Double, to: Double): String {
        val out = JSONArray(); if (!cal()) return "[]"
        val u = Instances.CONTENT_URI.buildUpon().also { ContentUris.appendId(it, from.toLong()); ContentUris.appendId(it, to.toLong()) }.build()
        try { c.contentResolver.query(u, arrayOf(Instances.EVENT_ID, Instances.TITLE, Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.EVENT_LOCATION, Instances.CALENDAR_ID, Instances.RRULE, Instances.OWNER_ACCOUNT, Instances.STATUS, Instances.SELF_ATTENDEE_STATUS, Instances.ORIGINAL_ID), "${Instances.VISIBLE}=1", null, Instances.BEGIN)?.use { q ->
            while (q.moveToNext() && out.length() < 1500) { if (q.getInt(9) == Events.STATUS_CANCELED && !q.isNull(9) || q.getInt(10) == 2) continue
                out.put(JSONObject().put("id", q.getLong(0)).put("title", (q.getString(1) ?: "No title").take(200)).put("b", q.getLong(2)).put("e", q.getLong(3)).put("allDay", q.getInt(4) == 1).put("loc", (q.getString(5) ?: "").take(200)).put("cal", q.getLong(6)).put("rep", !q.getString(7).isNullOrEmpty() || !q.isNull(11)).put("hol", (q.getString(8) ?: "").contains("holiday"))) }
        } } catch (e: RuntimeException) { return "[]" }
        return out.toString()
    }
    private fun values(o: JSONObject) = ContentValues().apply { val all = o.getBoolean("allDay"); put(Events.TITLE, o.getString("title").take(500)); put(Events.EVENT_LOCATION, o.optString("loc").take(500)); put(Events.DTSTART, o.getLong("b")); put(Events.DTEND, o.getLong("e")); put(Events.ALL_DAY, if (all) 1 else 0); put(Events.EVENT_TIMEZONE, if (all) "UTC" else TimeZone.getDefault().id) }
    @JavascriptInterface fun calInsert(j: String): Double {
        val o = JSONObject(j); val id = o.optLong("cal"); if (!cal() || !writable(id)) return 0.0
        return try { val u = c.contentResolver.insert(Events.CONTENT_URI, values(o).apply { put(Events.CALENDAR_ID, id) }) ?: return 0.0; val e = ContentUris.parseId(u)
            if (!o.getBoolean("allDay")) c.contentResolver.insert(Reminders.CONTENT_URI, ContentValues().apply { put(Reminders.EVENT_ID, e); put(Reminders.MINUTES, 15); put(Reminders.METHOD, Reminders.METHOD_ALERT) }); e.toDouble() } catch (x: RuntimeException) { 0.0 }
    }
    /** Single events only: a repeating one is opened in Google Calendar, which asks which of them to change. */
    private fun single(id: Long): Boolean = c.contentResolver.query(ContentUris.withAppendedId(Events.CONTENT_URI, id), arrayOf(Events.RRULE, Events.CALENDAR_ID, Events.ORIGINAL_ID), null, null, null)?.use { it.moveToFirst() && it.getString(0).isNullOrEmpty() && it.isNull(2) && writable(it.getLong(1)) } ?: false
    @JavascriptInterface fun calUpdate(id: Double, j: String): Boolean = try { cal() && single(id.toLong()) && c.contentResolver.update(ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong()), values(JSONObject(j)), null, null) == 1 } catch (e: RuntimeException) { false }
    @JavascriptInterface fun calDelete(id: Double): Boolean = try { cal() && single(id.toLong()) && c.contentResolver.delete(ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong()), null, null) == 1 } catch (e: RuntimeException) { false }
    @JavascriptInterface fun calOpen(id: Double) = ui { try { it.startActivity(Intent(Intent.ACTION_VIEW, ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong()))) } catch (e: android.content.ActivityNotFoundException) { } }

    /* ---- class group messages ---- */
    private fun listener() = android.content.ComponentName(c, MessageListener::class.java)
    private fun hears() = c.getSystemService(NotificationManager::class.java).isNotificationListenerAccessGranted(listener())
    @JavascriptInterface fun chat(): String = MessageListener.status(c, hears())
    @JavascriptInterface fun setChat(on: Boolean, groups: String) = MessageListener.choose(c, on, JSONArray(groups))

    /* ---- small things ---- */
    @JavascriptInterface fun keyboard() = ui { it.keyboard() }
    @JavascriptInterface fun speak(s: String) = ui { Speaker.say(c, s, false) }
    @JavascriptInterface fun hush() = ui { Speaker.stop() }
    @JavascriptInterface fun listen() = ui { it.listen() }
    @JavascriptInterface fun exportFile(name: String, text: String) = ui { it.export(name.replace(Regex("[^A-Za-z0-9._-]"), ""), text) }
    @JavascriptInterface fun haptic() = ui { it.window.decorView.performHapticFeedback(android.view.HapticFeedbackConstants.CONFIRM) }
    @JavascriptInterface fun pickTone() = ui { it.tone() }
    @JavascriptInterface fun testAlarm(s: Int): Boolean { if (Store.early(c).contains("again")) return false /* a real snooze is waiting */; val am = JSONObject().put("id", "test").put("label", "Test alarm").put("sub", "This is how mornings will look"); Clock.snooze(c, am, System.currentTimeMillis() + s.coerceIn(3, 120) * 1000L, 0); return true }
    @JavascriptInterface fun setLock(on: Boolean) { Store.prefs(c).edit().putBoolean("lock", on).apply(); ui { (it as? MainActivity)?.secure() } }
    @JavascriptInterface fun appearance(dark: Boolean) = ui { a ->
        if (a is MainActivity) { @Suppress("DEPRECATION") run { a.window.statusBarColor = android.graphics.Color.parseColor(if (dark) "#0E1412" else "#F3F5F4"); a.window.navigationBarColor = android.graphics.Color.parseColor(if (dark) "#171F1C" else "#FFFFFF") }; a.window.decorView.setBackgroundColor(android.graphics.Color.parseColor(if (dark) "#0E1412" else "#F3F5F4")) }
        val l = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS; a.window.insetsController?.setSystemBarsAppearance(if (dark) 0 else l, l)
    }
    @JavascriptInterface fun checkUpdate() { host?.let { h -> Updater.check(c, true) { h.js("update", it) } } }
    @JavascriptInterface fun installUpdate() { host?.let { h -> Updater.install(c) { h.js("update", it) } } }
}
