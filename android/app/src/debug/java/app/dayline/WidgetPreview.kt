package app.dayline

import android.app.Activity
import android.os.Bundle
import android.widget.FrameLayout
import android.widget.LinearLayout

/** Test builds only: draws the widget at three sizes, because the emulator has no easy way to place one. */
class WidgetPreview : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); val d = resources.displayMetrics.density; val now = System.currentTimeMillis(); val f = Store.plan(this).list("widget").lastOrNull { it.getLong("at") <= now }
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 160, 40, 0); setBackgroundColor(0xFF6A7F8C.toInt()) }
        for ((n, w, h) in listOf(Triple(0, 340, 64), Triple(1, 170, 112), Triple(3, 340, 190))) { val box = FrameLayout(this); col.addView(box, LinearLayout.LayoutParams((w * d).toInt(), (h * d).toInt()).apply { bottomMargin = 48 }); box.addView(Widget.view(this, f, n, w > 200).apply(applicationContext, box)) }
        setContentView(col)
    }
}
