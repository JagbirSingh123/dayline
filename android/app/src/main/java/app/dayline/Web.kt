package app.dayline

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream

/** The screens: files inside the APK, or a newer signed set that Updater has checked. */
object Site {
    const val ORIGIN = "dayline.invalid" // can never exist on the internet
    private val OK = Regex("^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*(\\.[A-Za-z0-9-]+)+$")
    private const val CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    fun dir(c: Context, v: Int) = File(c.filesDir, "www/$v")
    /** The version in use: a downloaded one counts only if it is newer than the APK's and has not failed to start. */
    fun version(c: Context): Int { val p = Store.prefs(c); val v = p.getInt("web", 0); return if (v > BuildConfig.WEB && v != p.getInt("webBad", 0) && File(dir(c, v), "index.html").exists()) v else BuildConfig.WEB }
    private fun open(c: Context, v: Int, path: String): InputStream = if (v == BuildConfig.WEB) c.assets.open("www/$path") else File(dir(c, v), path).inputStream()
    private fun mime(p: String) = when (p.substringAfterLast('.')) { "html" -> "text/html"; "css" -> "text/css"; "js", "mjs" -> "text/javascript"; "woff2" -> "font/woff2"; "svg" -> "image/svg+xml"; "png" -> "image/png"; else -> "application/octet-stream" }
    private fun no() = WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    /** Answers every request of the web view. Nothing ever goes to the network. */
    fun answer(c: Context, v: Int, r: WebResourceRequest): WebResourceResponse {
        val u = r.url; val p = u.path?.trimStart('/')?.ifEmpty { "index.html" } ?: return no()
        if (u.scheme != "https" || u.host != ORIGIN || r.method != "GET" || !OK.matches(p)) return no()
        return try { WebResourceResponse(mime(p), "utf-8", 200, "OK", mapOf("Content-Security-Policy" to CSP, "X-Content-Type-Options" to "nosniff", "Referrer-Policy" to "no-referrer", "Cache-Control" to "no-store"), open(c, v, p)) } catch (e: java.io.IOException) { no() }
    }
}

@SuppressLint("SetJavaScriptEnabled")
fun dayView(c: Context, app: Context, version: Int, bridge: Bridge, gone: () -> Unit): WebView = WebView(c).apply {
    setBackgroundColor(Color.TRANSPARENT); overScrollMode = View.OVER_SCROLL_NEVER; isVerticalScrollBarEnabled = false; importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
    settings.run { javaScriptEnabled = true; domStorageEnabled = false; allowFileAccess = false; setGeolocationEnabled(false); setSupportMultipleWindows(false); javaScriptCanOpenWindowsAutomatically = false; mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW; safeBrowsingEnabled = false; textZoom = (100 * c.resources.configuration.fontScale.coerceIn(0.9f, 1.4f)).toInt() }
    webViewClient = object : WebViewClient() {
        override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = Site.answer(app, version, r)
        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = r.url.host != Site.ORIGIN || r.url.scheme != "https"
        override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { gone(); return true }
    }
    addJavascriptInterface(bridge, "Native")
}

/** Recomputes the plan with the app closed: a hidden page that lives about a second. */
object Headless {
    private val h = Handler(Looper.getMainLooper()); private var next = ArrayList<() -> Unit>(); private var now = ArrayList<() -> Unit>(); private var view: WebView? = null; private var limit: Runnable? = null; private var run = 0; private var since = 0L
    /** Each caller is told after the run that started after it asked, so nobody waits for more than two runs. */
    fun run(c: Context, then: () -> Unit) { val app = c.applicationContext; h.post { next += then; if (view == null) start(app) } }
    private fun start(app: Context) {
        now = next; next = ArrayList(); val mine = ++run; since = android.os.SystemClock.elapsedRealtime()
        if (!Store.unlocked(app)) { end(app); return }
        try { view = dayView(app, app, Site.version(app), Bridge(app, null, mine)) { h.post { if (mine == run) end(app) } }.also { it.loadUrl("https://${Site.ORIGIN}/index.html?mode=headless") }; limit = Runnable { if (BuildConfig.DEBUG) android.util.Log.i("Dayline", "hidden page timed out"); end(app) }.also { h.postDelayed(it, 4000) } } catch (e: RuntimeException) { end(app) }
    }
    fun done(app: Context, which: Int) { h.post { if (view != null && which == run) { if (BuildConfig.DEBUG) android.util.Log.i("Dayline", "hidden page took ${android.os.SystemClock.elapsedRealtime() - since} ms"); end(app) } } }
    private fun end(app: Context) { limit?.let(h::removeCallbacks); limit = null; view?.destroy(); view = null; val w = now; now = ArrayList(); w.forEach { it() }; if (next.isNotEmpty()) start(app) }
}

/** An activity whose screen is the web view. */
abstract class Host : Activity() {
    protected var web: WebView? = null; protected lateinit var frame: FrameLayout; private var loaded = 0
    private var pick: ValueCallback<Array<Uri>>? = null; private var save: String? = null
    private val changed: () -> Unit = { if (!saving) js("changed", null) }
    @Volatile var saving = false
    protected abstract fun query(): String

    protected fun build() {
        frame = FrameLayout(this); setContentView(frame); open()
    }
    private fun open() {
        web?.let { frame.removeView(it); it.destroy() }
        loaded = Site.version(this); Updater.starting(this, loaded)
        web = dayView(this, applicationContext, loaded, Bridge(applicationContext, this)) { web = null; if (!isFinishing) runOnUiThread { open() } }.also { v ->
            v.webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(w: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                    pick?.onReceiveValue(null); pick = cb
                    return try { startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 10); true } catch (e: ActivityNotFoundException) { pick = null; false }
                }
            }
            frame.addView(v, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)); v.loadUrl("https://${Site.ORIGIN}/index.html?${query()}")
        }
    }
    fun js(name: String, data: String?) { runOnUiThread { web?.evaluateJavascript("window.dayline&&dayline.on(${JSONObject.quote(name)},${if (data == null) "null" else JSONObject.quote(data)})", null) } }
    override fun onStart() { super.onStart(); Store.listeners += changed }
    override fun onStop() { Store.listeners -= changed; super.onStop() }
    override fun onResume() { super.onResume(); web?.onResume(); if (web == null || Site.version(this) != loaded) open() else js("resume", null) }
    override fun onPause() { web?.onPause(); super.onPause() }
    override fun onDestroy() { web?.destroy(); web = null; super.onDestroy() }
    @Deprecated("Deprecated in Java") override fun onBackPressed() { if (web != null) js("back", null) else finish() }

    fun keyboard() { val w = web ?: return; w.requestFocus(); getSystemService(android.view.inputmethod.InputMethodManager::class.java).showSoftInput(w, 0) }
    override fun onWindowFocusChanged(has: Boolean) { super.onWindowFocusChanged(has); if (has) js("focus", null) }
    fun export(name: String, text: String) { save = text; try { startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), 11) } catch (e: ActivityNotFoundException) { save = null } }
    fun listen() { try { startActivityForResult(Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "en-IN"), 12) } catch (e: ActivityNotFoundException) { android.widget.Toast.makeText(this, "No speech service on this phone", android.widget.Toast.LENGTH_SHORT).show() } }
    fun tone() { val now = Store.early(this).getString("tone", null)?.let(Uri::parse) ?: android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM); startActivityForResult(Intent(android.media.RingtoneManager.ACTION_RINGTONE_PICKER).putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TYPE, android.media.RingtoneManager.TYPE_ALARM).putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false).putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, now), 13) }
    @Deprecated("Deprecated in Java") override fun onActivityResult(q: Int, r: Int, d: Intent?) {
        val ok = r == RESULT_OK
        when (q) {
            10 -> { pick?.onReceiveValue(if (ok && d?.data != null) arrayOf(d.data!!) else null); pick = null }
            11 -> { val s = save; save = null; if (ok && d?.data != null && s != null) try { contentResolver.openOutputStream(d.data!!, "wt")!!.use { it.write(s.toByteArray()) }; js("exported", null) } catch (e: Exception) { android.widget.Toast.makeText(this, "The backup could not be saved", android.widget.Toast.LENGTH_LONG).show() } }
            12 -> if (ok) d?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { js("heard", it) }
            13 -> if (ok) { @Suppress("DEPRECATION") val u = d?.getParcelableExtra<Uri>(android.media.RingtoneManager.EXTRA_RINGTONE_PICKED_URI); Store.early(this).edit().putString("tone", u?.toString()).apply(); js("perm", null) }
        }
    }
    override fun onRequestPermissionsResult(q: Int, p: Array<out String>, g: IntArray) {
        super.onRequestPermissionsResult(q, p, g)
        // refused for good: only the phone's own settings page can change it now
        if (g.isNotEmpty() && g[0] != PackageManager.PERMISSION_GRANTED && !shouldShowRequestPermissionRationale(p[0])) startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        js("perm", null)
    }
}

class MainActivity : Host() {
    private var cover: View? = null; private var left = 0L; private var route: String? = null; private var asking = false
    override fun query() = "mode=app" + (route?.let { "&r=" + Uri.encode(it) } ?: "").also { route = null }
    override fun onCreate(b: android.os.Bundle?) {
        super.onCreate(b); route = clean(intent); build(); secure()
        if (Store.prefs(this).getBoolean("lock", false)) lock()
        Updater.check(this, false) { js("update", it) }
    }
    private fun clean(i: Intent?) = i?.getStringExtra("r")?.takeIf { it.matches(Regex("[a-z]{2,8}(/\\d{4}-\\d\\d-\\d\\d)?")) }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); clean(i)?.let { js("route", it) } }
    fun secure() { val on = Store.prefs(this).getBoolean("lock", false); if (on) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) }
    override fun onStart() { super.onStart(); if (left > 0 && Store.prefs(this).getBoolean("lock", false) && android.os.SystemClock.elapsedRealtime() - left > 30_000) lock(); if (left > 0) Updater.check(this, false) { js("update", it) } }
    override fun onStop() { left = android.os.SystemClock.elapsedRealtime(); super.onStop() }
    private fun lock() {
        if (cover == null) cover = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.bg)); isClickable = true; addView(android.widget.TextView(context).apply { text = "Unlock Dayline"; textSize = 18f; setTextColor(getColor(R.color.acc)); gravity = android.view.Gravity.CENTER }, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)); setOnClickListener { auth() } }.also { frame.addView(it, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)) }
        web?.visibility = View.INVISIBLE; auth()
    }
    private fun auth() {
        if (asking) return; asking = true
        android.hardware.biometrics.BiometricPrompt.Builder(this).setTitle("Unlock Dayline").setAllowedAuthenticators(AUTH).build().authenticate(android.os.CancellationSignal(), mainExecutor, object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(r: android.hardware.biometrics.BiometricPrompt.AuthenticationResult?) { asking = false; cover?.let(frame::removeView); cover = null; web?.visibility = View.VISIBLE }
            override fun onAuthenticationError(c: Int, s: CharSequence?) { asking = false }
        })
    }
    @Deprecated("Deprecated in Java") override fun onBackPressed() { if (cover != null) finish() else @Suppress("DEPRECATION") super.onBackPressed() }
    companion object { const val AUTH = android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK or android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL }
}

class QuickActivity : Host() {
    /** Text that the person shared. Plain text only, limited in length, and handed to the screen once. */
    val shared = java.util.concurrent.atomic.AtomicReference<String?>(null)
    private fun take(i: Intent?) = try { when (i?.action) { Intent.ACTION_SEND -> i.getCharSequenceExtra(Intent.EXTRA_TEXT) ?: i.getStringExtra(Intent.EXTRA_TEXT); Intent.ACTION_PROCESS_TEXT -> i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT); else -> null }?.toString()?.take(6000)?.ifBlank { null } } catch (e: RuntimeException) { null }
    override fun query() = "mode=quick" + if (intent?.action == "mic") "&mic=1" else ""
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); take(i)?.let { shared.set(it); js("shared", null) } }
    override fun onCreate(b: android.os.Bundle?) { super.onCreate(b); if (b == null) shared.set(take(intent)); if (Store.prefs(this).getBoolean("lock", false)) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE); build() }
}
