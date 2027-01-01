package app.dayline

import android.app.Notification
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * Reads notifications of WhatsApp groups that the person has chosen, and of nothing else.
 * Every other app and every private chat is dropped here. Of other groups only the name is kept, so that they can be offered in the list.
 * A message stays on the phone: it goes into the inbox file and is read by notices.js.
 */
class MessageListener : NotificationListenerService() {
    private val h = Handler(Looper.getMainLooper()); private val work = Runnable { Headless.run(applicationContext) {} }

    override fun onListenerConnected() { try { activeNotifications?.forEach(::take) } catch (e: RuntimeException) { /* the phone took the access back */ } }
    override fun onNotificationPosted(n: StatusBarNotification) = take(n)
    override fun onDestroy() { h.removeCallbacks(work); super.onDestroy() }

    private fun take(n: StatusBarNotification) {
        if (n.packageName !in APPS || n.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0 || !Store.unlocked(this)) return
        val p = Store.prefs(this); if (!p.getBoolean("waOn", false)) return
        val x = n.notification.extras; val title = x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString() ?: return // private chats have none
        val group = title.replace(COUNT, "").trim().take(100); if (group.isEmpty()) return
        remember(this, "waSeen", group, 30)
        if (group !in names(this, "waGroups")) return
        val done = ArrayDeque(names(this, "waDone")); var fresh = false; var seen = false
        @Suppress("DEPRECATION") val list = Notification.MessagingStyle.Message.getMessagesFromBundleArray(x.getParcelableArray(Notification.EXTRA_MESSAGES))
        for (m in list.takeLast(25)) {
            val from = m.senderPerson?.name?.toString()?.trim()?.take(80) ?: continue; val text = m.text?.toString()?.trim()?.take(1500) ?: continue // the person's own messages have no sender
            val key = Integer.toHexString("$group|$from|$text|${m.timestamp}".hashCode()); if (key in done) continue; done.addLast(key); seen = true; while (done.size > 300) done.removeFirst()
            remember(this, "waPeople", "$group\n$from", 200)
            if (text.length < 8 || !HINT.containsMatchIn(text)) continue // no day or date in it: not worth waking the web code
            Store.post(this, JSONObject().put("act", "wa").put("g", group).put("from", from).put("text", text).put("t", m.timestamp)); fresh = true
        }
        if (seen) p.edit().putString("waDone", JSONArray(done as Collection<*>).toString()).apply()
        if (fresh) { h.removeCallbacks(work); h.postDelayed(work, 4000) } // a burst of messages is handled once
    }

    companion object {
        private val APPS = BuildConfig.CHAT_APPS.split(',').toSet()
        private val COUNT = Regex("\\s*\\(\\d+ [^()]{3,20}\\)\\s*$")
        private val HINT = Regex("\\d|\\b(to-?day|tomorrow|tmrw?|tonight|aaj|kal|parso|(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?|[a-z]+(vaa?r|waa?r)|next week|week)\\b", RegexOption.IGNORE_CASE)
        private fun names(c: Context, k: String): List<String> = try { JSONArray(Store.prefs(c).getString(k, "[]")).let { a -> (0 until a.length()).map { a.getString(it) } } } catch (e: JSONException) { emptyList() }
        private fun remember(c: Context, k: String, v: String, max: Int) { val l = names(c, k); if (v !in l) Store.prefs(c).edit().putString(k, JSONArray((l + v).takeLast(max)).toString()).apply() }
        fun status(c: Context, allowed: Boolean): String { val people = JSONObject(); for (x in names(c, "waPeople")) { val (g, n) = x.split("\n", limit = 2).let { it[0] to it.getOrElse(1) { "" } }; (people.optJSONArray(g) ?: JSONArray().also { people.put(g, it) }).put(n) }
            return JSONObject().put("allowed", allowed).put("groups", JSONArray(names(c, "waSeen"))).put("people", people).toString() }
        fun choose(c: Context, on: Boolean, groups: JSONArray) { val e = Store.prefs(c).edit().putBoolean("waOn", on).putString("waGroups", groups.toString()); if (!on) e.remove("waSeen").remove("waPeople").remove("waDone"); e.apply() }
    }
}
