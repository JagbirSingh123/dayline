package app.dayline

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        fun ch(id: String, name: String, level: Int, quiet: Boolean = false) = NotificationChannel(id, name, level).apply { if (quiet) { setSound(null, null); enableVibration(false) } }
        nm.createNotificationChannels(listOf(
            ch("alarm", "Alarm", NotificationManager.IMPORTANCE_HIGH, true), // the alarm plays its own sound
            ch("evening", "Evening summary", NotificationManager.IMPORTANCE_HIGH), ch("class", "Before class", NotificationManager.IMPORTANCE_HIGH),
            ch("att", "Attendance", NotificationManager.IMPORTANCE_DEFAULT), ch("task", "Tasks", NotificationManager.IMPORTANCE_HIGH), ch("plan", "Bedtime", NotificationManager.IMPORTANCE_DEFAULT),
        ))
    }
}
