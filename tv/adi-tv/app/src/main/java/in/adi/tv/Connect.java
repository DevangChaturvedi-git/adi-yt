package in.adi.tv;

import android.content.Intent;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONObject;
import in.adi.tv.MainActivity.Item;

/** Phone ↔ TV: the TV tells the hub what it is playing, and takes commands (play this, pause, seek, next) by long-poll. */
final class Connect {
    static volatile boolean polling; static final java.util.concurrent.ExecutorService OUT = java.util.concurrent.Executors.newSingleThreadExecutor(); static MainActivity act;   // reports leave in order
    static final Runnable reporter = new Runnable() { int n; public void run() { if (act != null && (act.vp.playing() || act.mp.playing() || ++n % 5 == 0)) report(act); Net.MAIN.postDelayed(this, 5000); } };
    static String name(MainActivity a) { String n = null; try { n = android.provider.Settings.Global.getString(a.getContentResolver(), "device_name"); } catch (Exception ignored) { } return n == null || n.isEmpty() ? android.os.Build.MODEL : n; }
    /** tell the hub this TV exists (so phones list it) under its own Wi-Fi address and name */
    static void register(MainActivity a) { String n = name(a); Net.IO.execute(() -> { try { if (Net.DEV == null) Net.DEV = Net.lanIp(); Net.fetch("/store/tvreg?name=" + MainActivity.enc(n)); } catch (Exception ignored) { } }); }
    static void start(MainActivity a) { act = a; register(a); if (polling) return; polling = true; Net.MAIN.postDelayed(reporter, 5000);
        new Thread(() -> { int n = 0; while (polling) { if (++n % 120 == 0) register(a); try { byte[] b = Net.fetch("/store/tvcmd?wait=20"); if (b.length > 0) { String s = new String(b, "UTF-8").trim(); Net.MAIN.post(() -> onCmds(s)); } } catch (Exception e) { try { Thread.sleep(3000); } catch (InterruptedException ignored) { } } } }, "tvcmd").start(); }
    static void stop() { polling = false; Net.MAIN.removeCallbacks(reporter); }
    static void onCmds(String s) { try { JSONArray a = s.startsWith("[") ? new JSONArray(s) : new JSONObject(s).has("cmds") ? new JSONObject(s).getJSONArray("cmds") : new JSONArray().put(new JSONObject(s)); for (int i = 0; i < a.length(); i++) cmd(a.getJSONObject(i)); } catch (Exception ignored) { } }
    static void cmd(JSONObject c) {
        MainActivity a = act; if (a == null) return; String k = c.optString("cmd"); boolean video = a.vp.open();
        android.util.Log.i("adi", "connect " + c);
        androidx.media3.exoplayer.ExoPlayer p = video ? a.vp.p : a.mp.p;
        switch (k) {
            case "playnow": a.handle(new Intent(Intent.ACTION_VIEW, Uri.parse("aditv://cast?kind=" + c.optString("kind", "video") + "&id=" + MainActivity.enc(c.optString("id")) + "&t=" + c.optDouble("t", 0)))); break;
            case "toggle": if (p != null) { if (p.isPlaying()) p.pause(); else p.play(); } break;
            case "play": if (p != null) p.play(); break;
            case "pause": if (p != null) p.pause(); break;
            case "seek": if (p != null) p.seekTo((long) (c.optDouble("t", 0) * 1000)); break;
            case "next": if (video) a.vp.next(); else a.mp.next(); break;
            case "prev": if (p != null) p.seekToPrevious(); break;
            case "stop": a.vp.close(); a.mp.pause(); a.mp.hide(); break;
            case "queue": queue(a, c); break;
            case "volup": case "voldown": case "mute": case "volset": volume(a, k, c.optInt("v", -1)); break;
            case "ping": break;
        }
        String from = c.optString("from"); if (!from.isEmpty() && (k.equals("playnow") || k.equals("queue"))) a.toast((k.equals("queue") ? "Queued from " : "Playing from ") + from);
        report(a);
    }
    static void volume(MainActivity a, String k, int v) { android.media.AudioManager am = (android.media.AudioManager) a.getSystemService(android.content.Context.AUDIO_SERVICE); int s = android.media.AudioManager.STREAM_MUSIC;
        if (k.equals("volset") && v >= 0) am.setStreamVolume(s, Math.min(v, am.getStreamMaxVolume(s)), android.media.AudioManager.FLAG_SHOW_UI);
        else am.adjustStreamVolume(s, k.equals("volup") ? android.media.AudioManager.ADJUST_RAISE : k.equals("voldown") ? android.media.AudioManager.ADJUST_LOWER : android.media.AudioManager.ADJUST_TOGGLE_MUTE, android.media.AudioManager.FLAG_SHOW_UI); }
    /** "add to the TV's queue" from a phone: songs join the music queue (next, or at the end); videos join Up next */
    static void queue(MainActivity a, JSONObject c) { String kind = c.optString("kind", "video"), id = c.optString("id"); boolean next = c.optBoolean("next");
        Net.IO.execute(() -> { try { Item it;
            if (kind.equals("song") && id.startsWith("nd:")) it = a.song(MainActivity.ndj("getSong", "id=" + MainActivity.enc(id.substring(3))).getJSONObject("song"));
            else { Item v = a.video(MainActivity.apio("/api/v1/videos/" + MainActivity.enc(id) + "?fields=videoId,title,author,authorId,lengthSeconds,viewCount,publishedText,liveNow")); it = kind.equals("song") ? a.ytSong(v) : v; }
            final Item fi = it; Net.MAIN.post(() -> { if (fi.kind.equals("song")) { if (next) a.mp.playNext(fi); else a.mp.enqueue(fi); }
                else if (a.vp.open()) { if (next) a.vp.queue.add(0, fi); else a.vp.queue.add(fi); a.vp.drawUpNext(); } else a.vp.play(fi, null, 0, -1); report(a); });
        } catch (Exception ignored) { } }); }
    static void report(MainActivity a) {
        try { JSONObject st = new JSONObject().put("visible", a.hasWindowFocus()).put("app", "adi").put("profile", a.meName).put("device", name(a)).put("ip", Net.DEV);
            VideoPlayer vp = a.vp; MusicPlayer mp = a.mp;
            if (vp != null && vp.open() && vp.it != null && vp.p != null) { Item v = vp.it; st.put("kind", "video").put("id", v.id).put("title", v.title).put("author", v.author).put("img", "/vi/" + v.id + "/mqdefault.jpg").put("t", vp.p.getCurrentPosition() / 1000.0).put("dur", Math.max(0, vp.p.getDuration()) / 1000.0).put("playing", vp.p.isPlaying());
                JSONArray qa = new JSONArray(); for (Item x : vp.upNext()) { if (qa.length() >= 15) break; qa.put(new JSONObject().put("kind", "video").put("id", x.id).put("title", x.title).put("author", x.author).put("img", "/vi/" + x.id + "/mqdefault.jpg")); } st.put("queue", qa); }
            else if (mp != null && mp.active() && mp.now() != null) { Item s = mp.now(); st.put("kind", "song").put("id", s.id.startsWith("yt:") ? s.id.substring(3) : "nd:" + s.id).put("title", s.title).put("author", s.author).put("img", s.img).put("t", mp.p.getCurrentPosition() / 1000.0).put("dur", Math.max(0, mp.p.getDuration()) / 1000.0).put("playing", mp.p.isPlaying());
                JSONArray qa = new JSONArray(); int i0 = mp.p.getCurrentMediaItemIndex(); for (int k = i0 + 1; k < Math.min(mp.q.size(), i0 + 16); k++) { Item x = mp.q.get(k); qa.put(new JSONObject().put("kind", "song").put("id", x.id.startsWith("yt:") ? x.id.substring(3) : "nd:" + x.id).put("title", x.title).put("author", x.author).put("img", x.img)); } st.put("queue", qa); }
            final String body = st.toString(); OUT.execute(() -> { try { Net.post("/store/tvplay", body); } catch (Exception ignored) { } });
        } catch (Exception ignored) { }
    }
}
