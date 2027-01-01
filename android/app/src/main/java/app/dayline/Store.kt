package app.dayline

import android.content.Context
import android.content.SharedPreferences
import android.os.UserManager
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArraySet

/** Private files of the app. The state is JSON written by the web code; the first line is its revision. */
object Store {
    val listeners = CopyOnWriteArraySet<() -> Unit>()
    private fun f(c: Context, n: String) = AtomicFile(File(c.filesDir, n))
    private fun read(c: Context, n: String): String? = try { f(c, n).readFully().toString(Charsets.UTF_8) } catch (e: java.io.IOException) { null }
    private fun write(c: Context, n: String, s: String): Boolean {
        val a = f(c, n); val o = try { a.startWrite() } catch (e: java.io.IOException) { return false }
        return try { o.write(s.toByteArray()); a.finishWrite(o); true } catch (e: java.io.IOException) { a.failWrite(o); false }
    }
    fun unlocked(c: Context) = c.getSystemService(UserManager::class.java).isUserUnlocked
    fun prefs(c: Context): SharedPreferences = c.getSharedPreferences("app", Context.MODE_PRIVATE)
    /** Readable before the first unlock after a restart: holds only alarm times and labels. */
    fun early(c: Context): SharedPreferences = c.createDeviceProtectedStorageContext().getSharedPreferences("alarm", Context.MODE_PRIVATE)

    @Synchronized fun load(c: Context): Pair<Int, String> {
        val s = read(c, "state") ?: return 0 to ""; val i = s.indexOf('\n'); return if (i < 0) 0 to "" else (s.substring(0, i).toIntOrNull() ?: 0) to s.substring(i + 1)
    }
    @Synchronized fun save(c: Context, rev: Int, json: String): Boolean {
        if (json.length > 8_000_000 || load(c).first != rev) return false
        return write(c, "state", "${rev + 1}\n$json").also { ok -> if (ok) listeners.forEach { it() } }
    }
    @Synchronized fun plan(c: Context): JSONObject = try { JSONObject(read(c, "plan") ?: "{}") } catch (e: org.json.JSONException) { JSONObject() }
    @Synchronized fun setPlan(c: Context, json: String) { JSONObject(json); write(c, "plan", json) }

    @Synchronized fun inbox(c: Context): JSONArray = try { JSONArray(read(c, "inbox") ?: "[]") } catch (e: org.json.JSONException) { JSONArray() }
    @Synchronized fun post(c: Context, act: JSONObject) { val a = inbox(c); a.put(act); write(c, "inbox", a.toString()) }
    @Synchronized fun clearInbox(c: Context, n: Int) { val a = inbox(c); repeat(minOf(n, a.length())) { a.remove(0) }; write(c, "inbox", a.toString()) }
}

fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }
fun JSONObject.list(k: String): List<JSONObject> = optJSONArray(k)?.objects() ?: emptyList()
