package app.dayline

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.URL
import java.security.MessageDigest
import java.security.Signature
import java.security.cert.CertificateFactory
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream
import javax.net.ssl.HttpsURLConnection

/**
 * The only code that uses the network. It reads one signed list from the project's GitHub releases.
 * The list must carry a signature made with the same key as the installed APK, so a changed file on the way,
 * or a release made without the key, is refused. Files are then checked against the list, and older versions are never taken.
 */
object Updater {
    private val pool = Executors.newSingleThreadExecutor(); private const val BASE = "https://github.com/${BuildConfig.REPO}/releases"
    private const val EVERY = 60 * 60_000L

    private fun get(url: String, max: Int): ByteArray {
        val u = URL(url).openConnection() as HttpsURLConnection; u.connectTimeout = 15_000; u.readTimeout = 30_000; u.useCaches = false
        try {
            if (u.responseCode != 200) throw IOException("HTTP ${u.responseCode}")
            val h = u.url.host; if (u.url.protocol != "https" || !(h == "github.com" || h.endsWith(".githubusercontent.com"))) throw IOException("Unexpected host")
            val out = ByteArrayOutputStream(); val b = ByteArray(16384); u.inputStream.use { while (true) { val n = it.read(b); if (n < 0) break; out.write(b, 0, n); if (out.size() > max) throw IOException("Too large") } }; return out.toByteArray()
        } finally { u.disconnect() }
    }
    private fun sha(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
    private fun manifest(c: Context): JSONObject {
        val m = get("$BASE/latest/download/manifest.json", 20_000); val s = Base64.decode(get("$BASE/latest/download/manifest.sig", 2_000), Base64.DEFAULT)
        val cert = c.packageManager.getPackageInfo(c.packageName, PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())).signingInfo!!.apkContentsSigners[0].toByteArray()
        val key = CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(cert)).publicKey
        val ok = Signature.getInstance(if (key.algorithm == "EC") "SHA256withECDSA" else "SHA256withRSA").run { initVerify(key); update(m); verify(s) }
        if (!ok) throw SecurityException("Bad signature")
        val o = JSONObject(String(m)); if (o.getString("repo") != BuildConfig.REPO || !o.getString("tag").matches(Regex("v\\d+"))) throw SecurityException("Wrong list"); return o
    }

    /** Tells back: "web" (new screens are ready), "apk" (a new app is waiting), "none", "fail". */
    fun check(c: Context, asked: Boolean, tell: (String) -> Unit) {
        val p = Store.prefs(c); val now = System.currentTimeMillis()
        if (!asked && p.getInt("apk", 0) > BuildConfig.SHELL) tell("apk")
        if (!asked && now - p.getLong("checked", 0) in 0 until EVERY) return
        pool.execute {
            try {
                val m = manifest(c); p.edit().putLong("checked", now).putInt("apk", m.getInt("shell")).apply(); val web = m.getInt("web")
                if (m.getInt("shell") > BuildConfig.SHELL) tell("apk")
                else if (web > Site.version(c) && web != p.getInt("webBad", 0)) { unpack(c, web, m); tell("web") }
                else if (asked) tell("none")
            } catch (e: Exception) { if (asked) tell("fail") }
        }
    }
    private fun unpack(c: Context, v: Int, m: JSONObject) {
        val z = get("$BASE/download/${m.getString("tag")}/web.zip", 10_000_000); if (sha(z) != m.getString("webSha")) throw SecurityException("Wrong file")
        val old = Site.version(c); val to = Site.dir(c, v); val tmp = File(to.parentFile, "$v.tmp"); tmp.deleteRecursively(); tmp.mkdirs(); val root = tmp.canonicalPath + File.separator; var total = 0L; var n = 0
        ZipInputStream(ByteArrayInputStream(z)).use { s -> while (true) { val e = s.nextEntry ?: break; val f = File(tmp, e.name); if (!f.canonicalPath.startsWith(root) || ++n > 200) throw SecurityException("Bad archive"); if (e.isDirectory) continue
            f.parentFile!!.mkdirs(); f.outputStream().use { o -> val b = ByteArray(16384); while (true) { val k = s.read(b); if (k < 0) break; total += k; if (total > 30_000_000) throw IOException("Too large"); o.write(b, 0, k) } } } }
        if (!File(tmp, "index.html").exists()) throw IOException("Incomplete"); to.deleteRecursively(); if (!tmp.renameTo(to)) throw IOException("Could not store")
        Store.prefs(c).edit().putInt("web", v).putInt("tries", 0).putInt("webGood", 0).commit()
        to.parentFile!!.listFiles()?.forEach { if (it.name != "$v" && it.name != "$old") it.deleteRecursively() /* the running one still loads files */ }
    }
    /** New screens that fail to start three times are dropped, and the ones in the APK come back. */
    fun starting(c: Context, v: Int) { if (v == BuildConfig.WEB) return; val p = Store.prefs(c); if (p.getInt("webGood", 0) == v) return; val t = p.getInt("tries", 0) + 1; p.edit().putInt("tries", t).apply { if (t > 3) putInt("webBad", v) }.commit() }
    fun good(c: Context) { val v = Site.version(c); if (v != BuildConfig.WEB) Store.prefs(c).edit().putInt("webGood", v).putInt("tries", 0).apply() }

    fun install(c: Context, tell: (String) -> Unit) = pool.execute {
        try {
            val m = manifest(c); if (m.getInt("shell") <= BuildConfig.SHELL) { tell("none"); return@execute }
            val apk = get("$BASE/download/${m.getString("tag")}/dayline.apk", 40_000_000); if (sha(apk) != m.getString("apkSha")) throw SecurityException("Wrong file")
            val pi = c.packageManager.packageInstaller; val id = pi.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(c.packageName); setSize(apk.size.toLong()); setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED) })
            pi.openSession(id).use { s -> s.openWrite("dayline", 0, apk.size.toLong()).use { it.write(apk); s.fsync(it) }
                // the system fills in the result, so this one has to be mutable; it is explicit and goes to a private receiver
                s.commit(PendingIntent.getBroadcast(c, 77, Intent(c, InstallReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE).intentSender) }
        } catch (e: Exception) { tell("fail") }
    }
}

class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -1)
        if (st != PackageInstaller.STATUS_PENDING_USER_ACTION) {
            val why = when (st) { PackageInstaller.STATUS_SUCCESS -> return; PackageInstaller.STATUS_FAILURE_ABORTED -> "The update was cancelled"; PackageInstaller.STATUS_FAILURE_BLOCKED -> "Your phone blocked the update"; PackageInstaller.STATUS_FAILURE_STORAGE -> "Not enough space for the update"; else -> "The update could not be installed" }
            android.widget.Toast.makeText(c, why, android.widget.Toast.LENGTH_LONG).show(); return
        }
        i.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)?.let { c.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
}
