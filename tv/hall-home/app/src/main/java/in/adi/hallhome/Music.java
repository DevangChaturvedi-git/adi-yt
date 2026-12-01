package in.adi.hallhome;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

/** Music for the hall: plays Navidrome / Octo albums as the guest account (the server pins this TV to it). */
final class Music {
    interface Listener { void onSong(JSONObject song, boolean playing); }
    static final List<JSONObject> Q = new ArrayList<>();
    static int i; static MediaPlayer mp; static Listener l; static boolean prepared;
    private static AudioFocusRequest focus;

    static String nd(String method, String q) { return "/nd/rest/" + method + "?f=json&" + q; }

    static void album(Context c, String id) {
        Net.IO.execute(() -> {
            try {
                JSONArray songs = new JSONObject(Net.text(nd("getAlbum", "id=" + id))).getJSONObject("subsonic-response").getJSONObject("album").optJSONArray("song");
                List<JSONObject> list = new ArrayList<>();
                for (int k = 0; songs != null && k < songs.length(); k++) list.add(songs.getJSONObject(k));
                Net.MAIN.post(() -> play(c, list, 0));
            } catch (Exception ignored) { }
        });
    }

    static void play(Context c, List<JSONObject> list, int at) {
        if (list.isEmpty()) return;
        Q.clear(); Q.addAll(list); i = at; start(c);
    }

    static JSONObject now() { return i >= 0 && i < Q.size() ? Q.get(i) : null; }
    static boolean playing() { return mp != null && prepared && mp.isPlaying(); }

    private static void start(Context c) {
        JSONObject s = now(); if (s == null) return;
        if (mp != null) { mp.release(); mp = null; }
        prepared = false;
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(aa)
                .setOnAudioFocusChangeListener((f) -> { if (f == AudioManager.AUDIOFOCUS_LOSS || f == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) pause(); }).build();
        am.requestAudioFocus(focus);
        mp = new MediaPlayer(); mp.setAudioAttributes(aa);
        try {
            mp.setDataSource(Net.BASE + nd("stream", "id=" + s.optString("id") + "&format=mp3&maxBitRate=320"));
            mp.setOnPreparedListener((m) -> { prepared = true; m.start(); tell(); });
            mp.setOnCompletionListener((m) -> { scrobble(s.optString("id"), true); if (i < Q.size() - 1) { i++; start(c); } else { prepared = false; tell(); } });
            mp.setOnErrorListener((m, a, b) -> { if (i < Q.size() - 1) { i++; start(c); } return true; });
            mp.prepareAsync();
        } catch (Exception e) { return; }
        scrobble(s.optString("id"), false); tell();
    }

    static void toggle() { if (mp == null || !prepared) return; if (mp.isPlaying()) mp.pause(); else mp.start(); tell(); }
    static void pause() { if (mp != null && prepared && mp.isPlaying()) { mp.pause(); tell(); } }
    static void next(Context c) { if (i < Q.size() - 1) { i++; start(c); } }
    static void prev(Context c) { if (mp != null && prepared && mp.getCurrentPosition() > 4000) { mp.seekTo(0); return; } if (i > 0) { i--; start(c); } }
    static int pos() { try { return mp != null && prepared ? mp.getCurrentPosition() : 0; } catch (Exception e) { return 0; } }
    static int dur() { try { return mp != null && prepared ? mp.getDuration() : 0; } catch (Exception e) { return 0; } }

    private static void scrobble(String id, boolean done) { Net.IO.execute(() -> { try { Net.fetch(nd("scrobble", "id=" + id + "&submission=" + done)); } catch (Exception ignored) { } }); }
    private static void tell() { if (l != null) l.onSong(now(), playing()); }
}
