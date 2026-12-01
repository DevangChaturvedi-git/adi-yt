package in.adi.hallhome;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;
import android.view.KeyEvent;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/** JellsTrip Connect for the hall TV: a listener on port 8790 that only the home server may talk to.
 *  /ping, /key (volume, media, home), /play (opens adi@tv), /show (a photo or video from a phone, in the Live TV app). */
final class Connect {
    static final int PORT = 8790;
    private static volatile boolean on;

    static synchronized void start(Context app) {
        if (on) return; on = true;
        Thread t = new Thread(() -> {
            try (ServerSocket ss = new ServerSocket(PORT)) {
                while (true) {
                    try (Socket s = ss.accept()) {
                        s.setSoTimeout(4000);
                        String ip = s.getInetAddress().getHostAddress();
                        boolean ok = s.getInetAddress().isLoopbackAddress() || "192.168.1.90".equals(ip);
                        String req = read(s.getInputStream()), body = req.contains("\r\n\r\n") ? req.substring(req.indexOf("\r\n\r\n") + 4) : "";
                        String reply = "{\"ok\":" + ok + ",\"name\":\"Hall TV\"}";
                        if (ok) {
                            JSONObject j; try { j = new JSONObject(body.isEmpty() ? "{}" : body); } catch (Exception e) { j = new JSONObject(); }
                            if (req.startsWith("POST /key")) reply = key(app, j.optString("key"), j.optString("v"));
                            else if (req.startsWith("POST /play")) { final JSONObject f = j; Net.MAIN.post(() -> play(app, f)); }
                            else if (req.startsWith("POST /show")) { final String b = body; Net.MAIN.post(() -> launch(app, new Intent().setClassName("in.adi.hall", "in.adi.hall.MainActivity").putExtra("show", b))); }
                        }
                        byte[] out = reply.getBytes(StandardCharsets.UTF_8); OutputStream o = s.getOutputStream();
                        o.write(("HTTP/1.1 " + (ok ? "200 OK" : "403 Forbidden") + "\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: " + out.length + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                        o.write(out); o.flush();
                    } catch (Exception e) { Log.i("hall", "connect: " + e); }
                }
            } catch (Exception e) { Log.w("hall", "listener stopped: " + e); on = false; }
        }, "hall-connect");
        t.setDaemon(true); t.start();
    }

    static String key(Context app, String k, String v) {
        AudioManager am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE); int st = AudioManager.STREAM_MUSIC;
        switch (k) {
            case "volset": try { am.setStreamVolume(st, Math.max(0, Math.min(am.getStreamMaxVolume(st), (int) Float.parseFloat(v))), AudioManager.FLAG_SHOW_UI); } catch (Exception ignored) { } break;
            case "volup": am.adjustStreamVolume(st, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI); break;
            case "voldown": am.adjustStreamVolume(st, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI); break;
            case "mute": am.adjustStreamVolume(st, AudioManager.ADJUST_TOGGLE_MUTE, AudioManager.FLAG_SHOW_UI); break;
            case "home": Net.MAIN.post(() -> launch(app, new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).setPackage(app.getPackageName()))); break;
            case "settings": Net.MAIN.post(() -> launch(app, new Intent(Settings.ACTION_SETTINGS))); break;
            case "playpause": case "next": case "prev": {
                int code = k.equals("next") ? KeyEvent.KEYCODE_MEDIA_NEXT : k.equals("prev") ? KeyEvent.KEYCODE_MEDIA_PREVIOUS : KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE;
                am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code)); am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, code)); break;
            }
        }
        return "{\"ok\":true,\"vol\":" + am.getStreamVolume(st) + ",\"max\":" + am.getStreamMaxVolume(st) + ",\"muted\":" + am.isStreamMute(st) + "}";
    }

    static void play(Context app, JSONObject j) {
        Intent i;
        if ("open".equals(j.optString("kind"))) i = app.getPackageManager().getLeanbackLaunchIntentForPackage("in.adi.tv");
        else i = new Intent(Intent.ACTION_VIEW, Uri.parse("aditv://cast?kind=" + ("song".equals(j.optString("kind")) ? "song" : "video") + "&id=" + Uri.encode(j.optString("id"))
                + "&t=" + Math.max(0, j.optInt("t")) + "&n=" + System.currentTimeMillis())).setPackage("in.adi.tv");
        if (i != null) launch(app, i);
    }

    static void launch(Context app, Intent i) { try { app.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { Log.i("hall", "launch: " + e); } }

    private static String read(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[2048]; int len = -1, n;
        while (b.size() < 32768 && (n = in.read(buf)) > 0) {
            b.write(buf, 0, n); String s = b.toString("UTF-8"); int he = s.indexOf("\r\n\r\n");
            if (he >= 0) { if (len < 0) { int k = s.toLowerCase().indexOf("content-length:"); len = k < 0 ? 0 : Integer.parseInt(s.substring(k + 15, s.indexOf("\r\n", k)).trim()); } if (b.size() - he - 4 >= len) break; }
        }
        return b.toString("UTF-8");
    }
}
