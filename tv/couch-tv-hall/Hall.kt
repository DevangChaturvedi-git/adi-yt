package app.couchtv.launcher

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.ServerSocket

/**
 * hall@tv additions to couch-tv:
 *  - JellsTrip Connect: a tiny listener on port 8790 that only the home server may talk to
 *    (/ping, /key, /play opens adi@tv, /show puts a photo or video from a phone on the home screen).
 *  - HALL, a small page bridge: Wi-Fi state, volume.
 */
object Hall {
    private const val TAG = "Hall"
    const val PORT = 8790
    private const val SERVER = "192.168.1.90"
    private const val ADI = "in.adi.tv"
    private val MAIN = Handler(Looper.getMainLooper())
    @Volatile private var listening = false
    @Volatile var page: WebView? = null

    fun start(app: Context) {
        if (listening) return
        listening = true
        Thread({
            try {
                ServerSocket(PORT).use { ss ->
                    while (true) {
                        try {
                            ss.accept().use { s ->
                                s.soTimeout = 4000
                                val from = s.inetAddress
                                val ok = from.isLoopbackAddress || from.hostAddress == SERVER
                                val req = read(s.getInputStream())
                                val body = req.substringAfter("\r\n\r\n", "")
                                var reply = "{\"ok\":$ok,\"name\":\"Hall TV\"}"
                                if (ok) reply = handle(app, req, body) ?: reply
                                val b = reply.toByteArray()
                                s.getOutputStream().apply {
                                    write(("HTTP/1.1 " + (if (ok) "200 OK" else "403 Forbidden") + "\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: ${b.size}\r\n\r\n").toByteArray())
                                    write(b); flush()
                                }
                            }
                        } catch (e: Exception) { Log.i(TAG, "connect: $e") }
                    }
                }
            } catch (e: Exception) { Log.w(TAG, "listener stopped: $e"); listening = false }
        }, "hall-connect").apply { isDaemon = true; start() }
    }

    private fun handle(app: Context, req: String, body: String): String? {
        val j = try { JSONObject(body.ifBlank { "{}" }) } catch (e: Exception) { JSONObject() }
        return when {
            req.startsWith("POST /key") -> key(app, j.optString("key"), j.optString("v"))
            req.startsWith("POST /play") -> { MAIN.post { play(app, j) }; null }
            req.startsWith("POST /show") -> { MAIN.post { show(app, j) }; null }
            else -> null
        }
    }

    private fun key(app: Context, k: String, v: String): String {
        val am = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val st = AudioManager.STREAM_MUSIC
        when (k) {
            "volset" -> try { am.setStreamVolume(st, v.toFloat().toInt().coerceIn(0, am.getStreamMaxVolume(st)), AudioManager.FLAG_SHOW_UI) } catch (_: Exception) { }
            "volup" -> am.adjustStreamVolume(st, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI)
            "voldown" -> am.adjustStreamVolume(st, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI)
            "mute" -> am.adjustStreamVolume(st, AudioManager.ADJUST_TOGGLE_MUTE, AudioManager.FLAG_SHOW_UI)
            "home" -> MAIN.post { home(app) }
            "settings" -> MAIN.post { try { app.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { } }
            "playpause", "next", "prev" -> {
                val code = when (k) { "next" -> KeyEvent.KEYCODE_MEDIA_NEXT; "prev" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS; else -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE }
                am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code)); am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
            }
        }
        return "{\"ok\":true,\"vol\":${am.getStreamVolume(st)},\"max\":${am.getStreamMaxVolume(st)},\"muted\":${am.isStreamMute(st)}}"
    }

    private fun home(app: Context) {
        app.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setPackage(app.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun play(app: Context, j: JSONObject) {
        try {
            val i = if (j.optString("kind") == "open") app.packageManager.getLeanbackLaunchIntentForPackage(ADI) ?: app.packageManager.getLaunchIntentForPackage(ADI)
            else {
                val kind = if (j.optString("kind") == "song") "song" else "video"
                Intent(Intent.ACTION_VIEW, Uri.parse("aditv://cast?kind=$kind&id=" + Uri.encode(j.optString("id")) + "&t=" + maxOf(0, j.optInt("t")) + "&n=" + System.currentTimeMillis())).setPackage(ADI)
            }
            i?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let { app.startActivity(it) }
        } catch (e: Exception) { Log.i(TAG, "play: $e") }
    }

    private fun show(app: Context, j: JSONObject) {
        home(app)
        val js = "window.hallShow && hallShow(" + j.toString() + ")"
        MAIN.postDelayed({ page?.evaluateJavascript(js, null) }, 700)
    }

    private fun read(inp: InputStream): String {
        val b = ByteArrayOutputStream(); val buf = ByteArray(2048); var len = -1
        while (b.size() < 32768) {
            val n = inp.read(buf); if (n <= 0) break
            b.write(buf, 0, n)
            val s = b.toString("UTF-8"); val he = s.indexOf("\r\n\r\n")
            if (he >= 0) {
                if (len < 0) { val k = s.lowercase().indexOf("content-length:"); len = if (k < 0) 0 else s.substring(k + 15, s.indexOf("\r\n", k)).trim().toInt() }
                if (b.size() - he - 4 >= len) break
            }
        }
        return b.toString("UTF-8")
    }

    class Page(private val ctx: Context) {
        @JavascriptInterface
        fun wifi(): String {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            val on = caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            val wired = caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true
            var ssid = ""; var level = 0
            try {
                @Suppress("DEPRECATION") val wi = (ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).connectionInfo
                ssid = (wi?.ssid ?: "").trim('"').takeIf { !it.contains("unknown") } ?: ""
                @Suppress("DEPRECATION") level = WifiManager.calculateSignalLevel(wi?.rssi ?: -100, 4)
            } catch (_: Exception) { }
            return JSONObject().put("on", on).put("ssid", if (wired) "Ethernet" else ssid).put("level", level).toString()
        }

        @JavascriptInterface
        fun volume(): String {
            val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            return JSONObject().put("v", am.getStreamVolume(AudioManager.STREAM_MUSIC)).put("max", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)).toString()
        }

        @JavascriptInterface
        fun setVolume(v: Int) {
            val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.setStreamVolume(AudioManager.STREAM_MUSIC, v.coerceIn(0, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)), AudioManager.FLAG_SHOW_UI)
        }
    }
}
