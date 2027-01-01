package app.dayline

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

class Widget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = draw(c)
    companion object {
        private val ROW = intArrayOf(R.id.r1, R.id.r2, R.id.r3, R.id.r4, R.id.r5); private val BOX = intArrayOf(R.id.b1, R.id.b2, R.id.b3, R.id.b4, R.id.b5); private val TXT = intArrayOf(R.id.t1, R.id.t2, R.id.t3, R.id.t4, R.id.t5); private val SUB = intArrayOf(R.id.s1, R.id.s2, R.id.s3, R.id.s4, R.id.s5)
        private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        fun draw(c: Context) {
            val m = AppWidgetManager.getInstance(c); val me = ComponentName(c, Widget::class.java); if (m.getAppWidgetIds(me).isEmpty()) return
            val now = System.currentTimeMillis(); val f = Store.plan(c).list("widget").lastOrNull { it.getLong("at") <= now }
            m.updateAppWidget(me, RemoteViews(mapOf(SizeF(120f, 40f) to view(c, f, 0, false), SizeF(230f, 40f) to view(c, f, 0, true), SizeF(120f, 112f) to view(c, f, 1, false), SizeF(230f, 112f) to view(c, f, 1, true), SizeF(230f, 156f) to view(c, f, 2, true), SizeF(120f, 200f) to view(c, f, 3, false), SizeF(230f, 200f) to view(c, f, 3, true), SizeF(230f, 244f) to view(c, f, 4, true), SizeF(230f, 288f) to view(c, f, 5, true))))
        }
        internal fun view(c: Context, f: JSONObject?, rows: Int, wide: Boolean) = RemoteViews(c.packageName, R.layout.widget).apply {
            fun quick(a: String, code: Int) = PendingIntent.getActivity(c, code, Intent(c, QuickActivity::class.java).setAction(a).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK), FLAGS)
            setOnClickPendingIntent(R.id.add, quick("add", 21)); setOnClickPendingIntent(R.id.mic, quick("mic", 22)); setViewVisibility(R.id.mic, if (wide) View.VISIBLE else View.GONE)
            setOnClickPendingIntent(android.R.id.background, Clock.screen(c, "today", 23))
            setTextViewText(R.id.head, f?.optString("head") ?: "Dayline"); setTextViewText(R.id.sub, f?.optString("sub") ?: "Open the app to set it up")
            val t = f?.list("tasks") ?: emptyList(); setViewVisibility(R.id.tasks, if (rows > 0) View.VISIBLE else View.GONE); setViewVisibility(R.id.none, if (f != null && t.isEmpty()) View.VISIBLE else View.GONE)
            for (k in ROW.indices) { val x = t.getOrNull(k)?.takeIf { k < rows }; setViewVisibility(ROW[k], if (x != null) View.VISIBLE else View.GONE); if (x == null) continue
                setTextViewText(TXT[k], x.optString("t")); setTextViewText(SUB[k], x.optString("s")); setContentDescription(BOX[k], "Mark done: ${x.optString("t")}")
                val act = JSONObject().put("act", "done").put("id", x.optString("id")).toString()
                setOnClickPendingIntent(BOX[k], PendingIntent.getBroadcast(c, 30 + k, Intent(c, ActReceiver::class.java).setAction("w$k").putExtra("act", act), FLAGS)) }
        }
    }
}
