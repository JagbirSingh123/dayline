package app.dayline

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Base64
import java.util.zip.GZIPInputStream

/** Test builds only: lets the emulator test load made-up data. Not part of the released app. */
class SeedReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        i.getStringExtra("state")?.let { s -> Store.save(c, Store.load(c).first, GZIPInputStream(Base64.decode(s, Base64.DEFAULT).inputStream()).readBytes().decodeToString()) }
        i.getStringExtra("say")?.let { s -> val (g, from, text) = s.split('|', limit = 3) // looks like a WhatsApp group notification
            val who = android.app.Person.Builder().setName(from).build(); val style = android.app.Notification.MessagingStyle(android.app.Person.Builder().setName("You").build()).addMessage(text, System.currentTimeMillis(), who)
            if (g.isNotEmpty()) style.setConversationTitle(g).setGroupConversation(true)
            c.getSystemService(android.app.NotificationManager::class.java).notify(s, 5, android.app.Notification.Builder(c, "task").setSmallIcon(R.drawable.ic_note).setStyle(style).build()); return }
        i.getStringExtra("chat")?.let { s -> MessageListener.choose(c, true, org.json.JSONArray().put(s)) }
        i.getStringExtra("plan")?.let { s -> Store.setPlan(c, GZIPInputStream(Base64.decode(s, Base64.DEFAULT).inputStream()).readBytes().decodeToString()); Clock.planned(c); return }
        val r = goAsync(); Headless.run(c) { r.finish() }
    }
}
