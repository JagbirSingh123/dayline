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
        i.getStringExtra("chat")?.let { s -> MessageListener.choose(c, true, org.json.JSONArray().put(s)) }
        i.getStringExtra("plan")?.let { s -> Store.setPlan(c, GZIPInputStream(Base64.decode(s, Base64.DEFAULT).inputStream()).readBytes().decodeToString()); Clock.planned(c); return }
        val r = goAsync(); Headless.run(c) { r.finish() }
    }
}
