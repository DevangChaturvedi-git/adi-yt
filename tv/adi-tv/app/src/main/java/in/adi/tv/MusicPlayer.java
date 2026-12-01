package in.adi.tv;

import android.graphics.*;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;
import in.adi.tv.MainActivity.Item;

/** The music player: big art, the song, a row of controls (shuffle, previous, play, next, repeat, like, lyrics, more),
 *  the queue underneath, synced lyrics, song radio, quality, sleep timer, and "now playing" in the top bar while you browse. */
final class MusicPlayer {
    final MainActivity a; ExoPlayer p; FrameLayout root, lyr; ImageView artV; TextView kick, titleV, subV, timeV, plainV; View fill; LinearLayout btns, qTrack, lyrCol;
    ImageView glowV; boolean breathing;
    final List<Item> q = new ArrayList<>(); String from = ""; int bi = 2, qi; String zone = "btns"; boolean lyricsOn, radioOn, topping; List<Object[]> lines = new ArrayList<>(); int lyrAt = -1; long sleepAt; boolean sleepEnd; Item shownArt;
    static final String[][] BTN = {{"shuffle", "Shuffle"}, {"prev", "Previous"}, {"play", "Play"}, {"next", "Next"}, {"repeat", "Repeat"}, {"heart", "Like"}, {"lyrics", "Lyrics"}, {"gear", "More"}};

    MusicPlayer(MainActivity a) {
        this.a = a; root = new FrameLayout(a) { @Override public boolean hasOverlappingRendering() { return false; } }; root.setBackgroundColor(0xFF0A0A0C); root.setVisibility(View.GONE); root.setClipChildren(false);
        // the glow: the cover's colour, soft and big behind the art; it breathes while the song plays
        glowV = new ImageView(a); glowV.setScaleType(ImageView.ScaleType.FIT_XY); FrameLayout.LayoutParams gl = new FrameLayout.LayoutParams(Ui.px(900), Ui.px(900)); gl.leftMargin = Ui.px(MainActivity.M + 250 - 450); gl.topMargin = Ui.px(130 + 250 - 450); root.addView(glowV, gl);
        artV = new ImageView(a); artV.setScaleType(ImageView.ScaleType.FIT_XY); FrameLayout.LayoutParams al = new FrameLayout.LayoutParams(Ui.px(500), Ui.px(500)); al.leftMargin = Ui.px(MainActivity.M); al.topMargin = Ui.px(130); root.addView(artV, al);
        LinearLayout col = new LinearLayout(a); col.setOrientation(LinearLayout.VERTICAL); col.setClipChildren(false);
        kick = a.text("", 18, a.T.acc, true, false); kick.setLetterSpacing(0.16f); kick.setSingleLine(); kick.setEllipsize(TextUtils.TruncateAt.END); col.addView(kick, new LinearLayout.LayoutParams(Ui.px(1000), -2));
        titleV = a.text("", 56, Color.WHITE, true, false); titleV.setMaxLines(2); titleV.setEllipsize(TextUtils.TruncateAt.END); col.addView(titleV, MainActivity.lpm(Ui.px(1040), -2, 14));
        subV = a.text("", 26, 0xCCFFFFFF, false, false); subV.setSingleLine(); subV.setEllipsize(TextUtils.TruncateAt.END); col.addView(subV, MainActivity.lpm(Ui.px(1040), -2, 12));
        FrameLayout track = new FrameLayout(a); track.setBackground(new Ui.Round(0x33FFFFFF, Ui.px(3))); fill = new View(a); fill.setBackground(new Ui.Round(Color.WHITE, Ui.px(3))); track.addView(fill, new FrameLayout.LayoutParams(0, -1)); col.addView(track, MainActivity.lpm(Ui.px(1040), Ui.px(6), 40));
        timeV = a.text("", 19, 0x99FFFFFF, false, false); col.addView(timeV, MainActivity.lpm(Ui.px(1040), -2, 12));
        btns = new LinearLayout(a); btns.setClipChildren(false); for (String[] b : BTN) { FrameLayout c = new FrameLayout(a); ImageView i = new ImageView(a); i.setImageDrawable(new Ui.Icon(b[0], Color.WHITE)); boolean big = b[0].equals("play"); c.addView(i, new FrameLayout.LayoutParams(Ui.px(big ? 32 : 26), Ui.px(big ? 32 : 26), Gravity.CENTER));
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(Ui.px(big ? 88 : 68), Ui.px(big ? 88 : 68)); l.rightMargin = Ui.px(16); l.gravity = Gravity.CENTER_VERTICAL; btns.addView(c, l); }
        col.addView(btns, MainActivity.lpm(-2, -2, 30));
        FrameLayout.LayoutParams cl = new FrameLayout.LayoutParams(-2, -2); cl.leftMargin = Ui.px(MainActivity.M + 560); cl.topMargin = Ui.px(150); root.addView(col, cl);
        // the queue, as a row of covers along the bottom
        LinearLayout qc = new LinearLayout(a); qc.setOrientation(LinearLayout.VERTICAL); qc.setClipChildren(false); qc.setPadding(Ui.px(MainActivity.M), 0, 0, 0); qc.addView(a.text("Up next", 26, Color.WHITE, true, false));
        qTrack = new LinearLayout(a); qTrack.setClipChildren(false); qTrack.setPadding(0, Ui.px(22), 0, 0); qc.addView(qTrack, new LinearLayout.LayoutParams(-2, -2));
        FrameLayout.LayoutParams ql = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM); ql.bottomMargin = Ui.px(40); root.addView(qc, ql);
        // lyrics: replaces the right side while on
        lyr = new FrameLayout(a); lyr.setVisibility(View.GONE); lyrCol = new LinearLayout(a); lyrCol.setOrientation(LinearLayout.VERTICAL); lyr.addView(lyrCol, new FrameLayout.LayoutParams(-1, -2));
        plainV = a.text("", 26, 0xCCFFFFFF, false, false); plainV.setLineSpacing(Ui.px(10), 1f); lyr.addView(plainV, new FrameLayout.LayoutParams(-1, -2));
        FrameLayout.LayoutParams ll = new FrameLayout.LayoutParams(Ui.px(1060), Ui.px(560)); ll.leftMargin = Ui.px(MainActivity.M + 560); ll.topMargin = Ui.px(130); root.addView(lyr, ll); lyr.setClipChildren(true);
        a.root.addView(root, new FrameLayout.LayoutParams(-1, -1));
    }
    boolean open() { return root.getVisibility() == View.VISIBLE; }
    boolean active() { return p != null && !q.isEmpty() && p.getPlaybackState() != Player.STATE_IDLE; }
    boolean playing() { return p != null && p.isPlaying(); }
    Item now() { int i = p == null ? -1 : p.getCurrentMediaItemIndex(); return i >= 0 && i < q.size() ? q.get(i) : null; }
    ExoPlayer player() {
        if (p != null) return p;
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setUserAgent("adi@tv native").setDefaultRequestProperties(Collections.singletonMap("X-Adi-Tv", Net.KEY)).setAllowCrossProtocolRedirects(true);
        p = new ExoPlayer.Builder(a).setMediaSourceFactory(new DefaultMediaSourceFactory(http)).build();
        p.addListener(new Player.Listener() {
            @Override public void onMediaItemTransition(MediaItem m, int reason) { Item s = now(); if (s != null) { logPlay(s); } refresh(); topUp(); Connect.report(a); if (sleepEnd && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) { sleepEnd = false; p.pause(); a.toast("Sleep timer: paused"); } }
            @Override public void onIsPlayingChanged(boolean pl) { icon(2, pl ? "pause" : "play"); breathe(pl); artV.animate().scaleX(pl ? 1f : 0.94f).scaleY(pl ? 1f : 0.94f).setDuration(380).setInterpolator(a.SPRING).start(); Connect.report(a); a.navNow(); }
            @Override public void onPlayerError(PlaybackException e) { android.util.Log.w("adi", "music error " + e.getErrorCodeName()); a.toast("Couldn't play that song, skipping"); if (p.hasNextMediaItem()) { p.seekToNextMediaItem(); p.prepare(); p.play(); } }
        });
        return p;
    }
    static int vivid(int c) { float[] h = new float[3]; Color.colorToHSV(c, h); h[1] = Math.max(h[1], 0.55f); h[2] = Math.max(h[2], 0.85f); return Color.HSVToColor(h); }
    /** the glow breathes (slow scale and brightness) while playing; still and dim when paused */
    void breathe(boolean on) { breathing = on; glowV.animate().cancel(); if (!on) { glowV.animate().alpha(0.45f).scaleX(0.92f).scaleY(0.92f).setDuration(500).start(); return; } breatheStep(true); }
    void breatheStep(boolean up) { if (!breathing || !open()) return; glowV.animate().alpha(up ? 1f : 0.7f).scaleX(up ? 1.08f : 0.98f).scaleY(up ? 1.08f : 0.98f).setDuration(1800).setInterpolator(new android.view.animation.AccelerateDecelerateInterpolator()).withEndAction(() -> breatheStep(!up)).start(); }
    String url(Item s) { if (s.id.startsWith("yt:")) return Net.BASE + "/latest_version?id=" + s.id.substring(3) + "&itag=140&local=true"; String mq = a.S("mq", "raw");
        return Net.BASE + MainActivity.nd("stream", "id=" + MainActivity.enc(s.id) + (mq.equals("raw") ? "&format=raw" : "&format=mp3&maxBitRate=" + mq)); }
    /** play a list from a position; opens the player */
    void play(List<Item> list, int at, String fromWhere, long startMs) {
        if (list.isEmpty()) return; a.vp.close(); q.clear(); q.addAll(list); from = fromWhere == null ? "" : fromWhere; radioOn = false;
        List<MediaItem> ms = new ArrayList<>(); for (Item s : q) ms.add(MediaItem.fromUri(url(s))); ExoPlayer pl = player(); pl.setMediaItems(ms, at, startMs); pl.prepare(); pl.play();
        show(); a.navNow(); Net.MAIN.removeCallbacks(tick); Net.MAIN.post(tick);
    }
    void show() { if (q.isEmpty()) return; a.sheet.close(); root.setVisibility(View.VISIBLE); root.setAlpha(0f); root.setTranslationY(Ui.px(40)); root.animate().alpha(1f).translationY(0).setDuration(240).setInterpolator(a.EASE).start(); zone = "btns"; bi = 2; refresh(); breathe(playing()); }
    void hide() { if (!open()) return; root.animate().alpha(0f).translationY(Ui.px(30)).setDuration(200).withEndAction(() -> root.setVisibility(View.GONE)).start(); a.navNow(); }
    void pause() { if (p != null) p.pause(); }
    void media(int k) { if (p == null || q.isEmpty()) { if (a.vp.open()) a.vp.toggle(); return; } if (k == KeyEvent.KEYCODE_MEDIA_NEXT) next(); else if (k == KeyEvent.KEYCODE_MEDIA_PREVIOUS) p.seekToPrevious(); else if (p.isPlaying()) p.pause(); else p.play(); }
    void next() { if (p == null) return; if (p.hasNextMediaItem()) p.seekToNextMediaItem(); else { topUp(); Net.MAIN.postDelayed(() -> { if (p.hasNextMediaItem()) p.seekToNextMediaItem(); }, 1500); } }

    // ---------------------------------------------------------------- the screen
    void refresh() {
        Item s = now(); if (s == null) return;
        kick.setText(("PLAYING FROM " + (from.isEmpty() ? "YOUR LIBRARY" : from) + (radioOn ? "  ·  RADIO ON" : "")).toUpperCase(Locale.ROOT)); titleV.setText(s.title); subV.setText(TextUtils.join("  ·  ", MainActivity.nonEmpty(s.author, s.album)));
        icon(5, liked(s) ? "heartF" : "heart"); icon(0, "shuffle"); icon(4, p.getRepeatMode() == Player.REPEAT_MODE_ONE ? "repeat1" : "repeat"); focusBtn();
        if (shownArt != s) { shownArt = s; int sz = Ui.px(500); String big = s.id.startsWith("yt:") ? "/vi/" + s.id.substring(3) + "/hqdefault.jpg" : s.img.replace("size=300", "size=800"); final Item me = s;
            Net.bitmap(big, sz, sz, (bm) -> { if (bm != null) Net.IO.execute(() -> { Bitmap sq = bm; if (bm.getWidth() > bm.getHeight() * 1.2f) { int w = bm.getHeight(); sq = Bitmap.createBitmap(bm, (bm.getWidth() - w) / 2, 0, w, w); }
                Bitmap o = Net.rounded(sq.copy(Bitmap.Config.ARGB_8888, false), sz, sz, Ui.px(24)); int tint = vivid(Ui.tint(bm)); Bitmap st = Ui.stage(tint, true); Bitmap blob = Ui.blob(256, (tint & 0x00FFFFFF) | 0xD9000000);
                Net.MAIN.post(() -> { if (shownArt != me) return; artV.setImageBitmap(o); glowV.setImageBitmap(blob); android.graphics.drawable.BitmapDrawable bg = new android.graphics.drawable.BitmapDrawable(a.getResources(), st); bg.setFilterBitmap(true); root.setBackground(bg); a.glow(st); a.nowArt(bm, tint); }); }); }); }
        drawQueue(); if (lyricsOn) lyrics();
    }
    void drawQueue() { qTrack.removeAllViews(); int i0 = p.getCurrentMediaItemIndex(); for (int i = i0 + 1; i < Math.min(q.size(), i0 + 14); i++) { LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-2, -2); l.rightMargin = Ui.px(MainActivity.GAP); View t = a.tile(q.get(i), "q"); qTrack.addView(t, l); } qTrack.setTranslationX(0); qi = 0; }
    void icon(int i, String n) { ImageView v = (ImageView) ((FrameLayout) btns.getChildAt(i)).getChildAt(0); ((Ui.Icon) v.getDrawable()).name = n; v.invalidate(); }
    void focusBtn() { for (int i = 0; i < btns.getChildCount(); i++) { FrameLayout c = (FrameLayout) btns.getChildAt(i); boolean f = zone.equals("btns") && i == bi;
            boolean on = i == 0 && p != null && p.getShuffleModeEnabled() || i == 4 && p != null && p.getRepeatMode() != Player.REPEAT_MODE_OFF || i == 6 && lyricsOn;
            c.setBackground(new Ui.Round(f ? Color.WHITE : on ? 0x660A84FF : 0x1FFFFFFF, Ui.px(44))); ((Ui.Icon) ((ImageView) c.getChildAt(0)).getDrawable()).color(f ? 0xFF0B0C10 : Color.WHITE); c.animate().scaleX(f ? 1.1f : 1f).scaleY(f ? 1.1f : 1f).setDuration(140).start(); }
        for (int i = 0; i < qTrack.getChildCount(); i++) { View t = ((ViewGroup) qTrack.getChildAt(i)).getChildAt(0); boolean f = zone.equals("queue") && i == qi; t.setForeground(f ? new Ui.Ring(Ui.px(18), Color.WHITE, 0) : null); t.animate().scaleX(f ? 1.08f : 1f).scaleY(f ? 1.08f : 1f).setDuration(160).start(); }
        View c = qTrack.getChildAt(qi); if (zone.equals("queue") && c != null) qTrack.animate().translationX(-Math.max(0, c.getLeft() - Ui.px(900))).setDuration(200).start(); }
    final Runnable tick = new Runnable() { public void run() {
        if (p == null) return; if (open()) { long t = p.getCurrentPosition(), d = p.getDuration(); View tr = (View) fill.getParent(); if (d > 0 && tr.getWidth() > 0) { fill.getLayoutParams().width = (int) (tr.getWidth() * Math.min(1, t / (double) d)); fill.requestLayout(); }
            timeV.setText(MainActivity.dur((int) (t / 1000)) + "  /  " + MainActivity.dur((int) (Math.max(0, d) / 1000)) + (sleepAt > 0 ? "   ·   sleep in " + Math.max(1, (sleepAt - System.currentTimeMillis()) / 60000) + " min" : sleepEnd ? "   ·   sleep after this song" : "")); if (lyricsOn) syncLyrics(t); }
        if (sleepAt > 0 && System.currentTimeMillis() > sleepAt) { sleepAt = 0; p.pause(); a.toast("Sleep timer: paused"); }
        Net.MAIN.postDelayed(this, lyricsOn ? 250 : 500); } };

    // ---------------------------------------------------------------- keys
    void key(int k) {
        if (zone.equals("btns")) {
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT && bi < BTN.length - 1) bi++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && bi > 0) bi--;
            else if (k == KeyEvent.KEYCODE_DPAD_DOWN && qTrack.getChildCount() > 0 && !lyricsOn) { zone = "queue"; qi = 0; }
            else if (k == KeyEvent.KEYCODE_DPAD_CENTER) { action(BTN[bi][0]); return; } }
        else { if (k == KeyEvent.KEYCODE_DPAD_RIGHT && qi < qTrack.getChildCount() - 1) qi++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && qi > 0) qi--; else if (k == KeyEvent.KEYCODE_DPAD_UP) zone = "btns";
            else if (k == KeyEvent.KEYCODE_DPAD_CENTER) { p.seekTo(p.getCurrentMediaItemIndex() + 1 + qi, 0); zone = "btns"; return; } }
        focusBtn();
    }
    void action(String b) {
        Item s = now(); switch (b) {
            case "play": if (p.isPlaying()) p.pause(); else { if (p.getPlaybackState() == Player.STATE_ENDED) p.seekTo(0, 0); p.play(); } break;
            case "prev": p.seekToPrevious(); break;
            case "next": next(); break;
            case "shuffle": p.setShuffleModeEnabled(!p.getShuffleModeEnabled()); a.toast(p.getShuffleModeEnabled() ? "Shuffle on" : "Shuffle off"); focusBtn(); break;
            case "repeat": int r = p.getRepeatMode(); p.setRepeatMode(r == Player.REPEAT_MODE_OFF ? Player.REPEAT_MODE_ALL : r == Player.REPEAT_MODE_ALL ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_OFF);
                a.toast(p.getRepeatMode() == Player.REPEAT_MODE_OFF ? "Repeat off" : p.getRepeatMode() == Player.REPEAT_MODE_ALL ? "Repeat all" : "Repeat this song"); refresh(); break;
            case "heart": if (s != null) { like(s); refresh(); } break;
            case "lyrics": lyricsOn = !lyricsOn; lyr.setVisibility(lyricsOn ? View.VISIBLE : View.GONE); ((View) titleV.getParent()).animate().alpha(lyricsOn ? 0f : 1f).setDuration(160).start(); if (lyricsOn) { lyrAt = -1; lyrics(); } focusBtn(); break;
            case "gear": options(); break;
        }
    }
    void options() {
        Item s = now(); if (s == null) return; List<Sheet.Opt> o = new ArrayList<>(); String mq = a.S("mq", "raw");
        o.add(new Sheet.Opt("radio", radioOn ? "Radio is on" : "Start radio from this song", null, () -> radio(true), false));
        if (!s.albumId.isEmpty()) o.add(new Sheet.Opt("album", "Go to album", s.album, () -> { hide(); a.open("album", s.albumId); }, false));
        if (!s.artistId.isEmpty()) o.add(new Sheet.Opt("user", "Go to artist", s.author, () -> { hide(); a.open("artist", s.artistId); }, false));
        else if (!s.authorId.isEmpty()) o.add(new Sheet.Opt("user", "Go to channel", s.author, () -> { hide(); a.vp.close(); a.open("channel", s.authorId); }, false));
        o.add(new Sheet.Opt("play", "Watch the video", null, () -> watch(s), false));
        o.add(new Sheet.Opt("plus", saved(s) ? "Remove from Saved for later" : "Save for later", null, () -> save(s), false));
        o.add(new Sheet.Opt("music", "Streaming quality", mq.equals("raw") ? "Lossless" : mq + " kbps", () -> { List<Sheet.Opt> x = new ArrayList<>(); for (String[] v : new String[][]{{"raw", "Lossless"}, {"320", "320 kbps"}, {"192", "192 kbps"}, {"128", "128 kbps"}})
            x.add(new Sheet.Opt(null, v[1], v[0].equals(mq) ? "✓" : null, () -> { a.prefs.edit().putString("s:mq", v[0]).apply(); a.toast("Quality · " + v[1] + " from the next song"); }, false)); a.sheet.show("Streaming quality", "your library only", x); }, true));
        o.add(new Sheet.Opt("radio", "Autoplay radio when the queue ends", a.SB("radio", true) ? "On" : "Off", () -> { a.prefs.edit().putBoolean("s:radio", !a.SB("radio", true)).apply(); options(); }, true));
        o.add(new Sheet.Opt("clock", "Sleep timer", sleepAt > 0 ? Math.max(1, (sleepAt - System.currentTimeMillis()) / 60000) + " min" : sleepEnd ? "End of song" : "Off", () -> { List<Sheet.Opt> x = new ArrayList<>();
            for (int m : new int[]{0, 15, 30, 45, 60, 90}) x.add(new Sheet.Opt(null, m == 0 ? "Off" : m + " minutes", null, () -> { sleepAt = m == 0 ? 0 : System.currentTimeMillis() + m * 60000L; sleepEnd = false; a.toast(m == 0 ? "Sleep timer off" : "Pausing in " + m + " minutes"); }, false));
            x.add(new Sheet.Opt(null, "End of this song", null, () -> { sleepAt = 0; sleepEnd = true; a.toast("Pausing after this song"); }, false)); a.sheet.show("Sleep timer", null, x); }, true));
        o.add(new Sheet.Opt("list", "Clear the queue", null, () -> { int i = p.getCurrentMediaItemIndex(); while (p.getMediaItemCount() > i + 1) { p.removeMediaItem(i + 1); q.remove(i + 1); } drawQueue(); a.toast("Queue cleared"); }, false));
        a.sheet.show(s.title, s.author, o);
    }

    // ---------------------------------------------------------------- queue edits (from card options)
    void playNext(Item s) { if (!active()) { play(new ArrayList<>(Collections.singletonList(s)), 0, "", 0); return; } int at = p.getCurrentMediaItemIndex() + 1; q.add(at, s); p.addMediaItem(at, MediaItem.fromUri(url(s))); a.toast("Playing next"); if (open()) drawQueue(); }
    void enqueue(Item s) { if (!active()) { play(new ArrayList<>(Collections.singletonList(s)), 0, "", 0); return; } q.add(s); p.addMediaItem(MediaItem.fromUri(url(s))); a.toast("Added to queue"); if (open()) drawQueue(); }
    void startRadio(Item s) { play(new ArrayList<>(Collections.singletonList(s)), 0, s.title + " radio", 0); radio(false); }
    /** radio: similar songs from your library, else music-looking videos YouTube recommends */
    void radio(boolean say) { radioOn = true; if (say) a.toast("Radio on: similar songs will follow"); refresh(); topUp(true); }
    void topUp() { topUp(false); }
    void topUp(boolean force) {
        if (p == null || topping || q.isEmpty()) return; int left = q.size() - 1 - p.getCurrentMediaItemIndex(); if (!force && (left > 1 || !(radioOn || a.SB("radio", true)))) return; Item s = now(); if (s == null) return; topping = true;
        Net.IO.execute(() -> { List<Item> l = new ArrayList<>(); Set<String> have = new HashSet<>(); for (Item x : q) have.add(x.id);
            try { if (!s.id.startsWith("yt:")) for (Item x : a.songs(MainActivity.ndl(MainActivity.ndj("getSimilarSongs2", "id=" + MainActivity.enc(s.id) + "&count=25"), "similarSongs2", "song"))) if (have.add(x.id)) l.add(x); } catch (Exception ignored) { }
            if (l.isEmpty()) try { String vid = s.id.startsWith("yt:") ? s.id.substring(3) : new JSONArray(Net.text("/api/v1/search?type=video&q=" + MainActivity.enc(s.title + " " + s.author))).getJSONObject(0).optString("videoId");
                JSONArray r = MainActivity.apio("/api/v1/videos/" + vid + "?fields=recommendedVideos").optJSONArray("recommendedVideos"); for (int i = 0; r != null && i < r.length(); i++) { JSONObject v = r.getJSONObject(i); if (v.optInt("lengthSeconds") > 0 && v.optInt("lengthSeconds") < 720 && MainActivity.looksMusic(v.optString("title"), v.optString("author"))) { Item x = a.ytSong(a.video(v)); if (have.add(x.id)) l.add(x); } } } catch (Exception ignored) { }
            if (l.isEmpty()) try { l.addAll(a.songs(MainActivity.ndl(MainActivity.ndj("getRandomSongs", "size=20"), "randomSongs", "song"))); } catch (Exception ignored) { }
            Net.MAIN.post(() -> { topping = false; if (p == null) return; for (Item x : l) { q.add(x); p.addMediaItem(MediaItem.fromUri(url(x))); } if (open()) drawQueue(); }); });
    }

    // ---------------------------------------------------------------- likes, saves, plays
    boolean liked(Item s) { if (!s.id.startsWith("yt:")) return s.starred; JSONArray l = a.arr("likes"); for (int i = 0; i < l.length(); i++) if (s.id.equals(l.optJSONObject(i).optString("id")) || ("yt:" + l.optJSONObject(i).optString("yt")).equals(s.id)) return true; return false; }
    void like(Item s) {
        boolean on = !liked(s);
        if (!s.id.startsWith("yt:")) { s.starred = on; Net.IO.execute(() -> { try { Net.fetch(MainActivity.nd(on ? "star" : "unstar", "id=" + MainActivity.enc(s.id))); } catch (Exception ignored) { } }); a.CACHE.remove("m:liked"); }
        else { JSONArray l = a.arr("likes"), o = new JSONArray(); for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (!s.id.equals(x.optString("id")) && !("yt:" + x.optString("yt")).equals(s.id)) o.put(x); } if (on && s.raw != null) o.put(s.raw); a.put("likes", o); }
        a.toast(on ? "Added to Liked songs" : "Removed from Liked songs");
    }
    boolean saved(Item s) { JSONArray l = a.arr("saves"); for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (s.id.equals(x.optString("id")) || s.id.equals("yt:" + x.optString("yt"))) return true; } return false; }
    void save(Item s) { boolean on = !saved(s); JSONArray l = a.arr("saves"), o = new JSONArray(); for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (!s.id.equals(x.optString("id")) && !s.id.equals("yt:" + x.optString("yt"))) o.put(x); } if (on && s.raw != null) o.put(s.raw); a.put("saves", o); a.toast(on ? "Saved for later" : "Removed from Saved for later"); }
    long scrobbleAt;
    void logPlay(Item s) {
        if (s.raw != null) { JSONArray l = a.arr("plays"); try { JSONObject c = new JSONObject(s.raw.toString()); c.put("at", System.currentTimeMillis()); l.put(c); } catch (Exception ignored) { } while (l.length() > 400) l.remove(0); a.put("plays", l); }
        if (!s.id.startsWith("yt:")) Net.IO.execute(() -> { try { Net.fetch(MainActivity.nd("scrobble", "id=" + MainActivity.enc(s.id) + "&submission=false")); Thread.sleep(30000); if (s == now()) Net.fetch(MainActivity.nd("scrobble", "id=" + MainActivity.enc(s.id) + "&submission=true")); } catch (Exception ignored) { } });
    }
    /** "watch the video": the song's YouTube video, from the same moment */
    void watch(Item s) { long t = p == null ? 0 : p.getCurrentPosition(); Net.IO.execute(() -> { try { Item v; if (s.id.startsWith("yt:")) { v = Pages.byId(a, s.id.substring(3)); }
        else { JSONArray r = MainActivity.api("/api/v1/search?type=video&q=" + MainActivity.enc(s.title + " " + s.author.split(",|&")[0] + " official")); v = r.length() > 0 ? a.video(r.getJSONObject(0)) : null; }
        final Item fv = v; Net.MAIN.post(() -> { if (fv == null) { a.toast("Couldn't find the video"); return; } pause(); hide(); a.vp.play(fv, null, t, -1); }); } catch (Exception e) { Net.MAIN.post(() -> a.toast("Couldn't find the video")); } }); }

    // ---------------------------------------------------------------- lyrics: synced from your library or LRCLIB, else plain
    void lyrics() {
        Item s = now(); if (s == null) return; lyrCol.removeAllViews(); plainV.setText("Finding the lyrics…"); lines = new ArrayList<>(); lyrAt = -1; lyrCol.setTranslationY(0); final Item me = s;
        Net.IO.execute(() -> { List<Object[]> sync = null; String plain = null;
            try { if (!s.id.startsWith("yt:")) { JSONObject j = MainActivity.ndj("getLyricsBySongId", "id=" + MainActivity.enc(s.id)).optJSONObject("lyricsList"); JSONArray st = j == null ? null : j.optJSONArray("structuredLyrics");
                for (int i = 0; st != null && i < st.length(); i++) { JSONObject x = st.getJSONObject(i); JSONArray ln = x.optJSONArray("line"); if (x.optBoolean("synced") && ln != null && ln.length() > 3) { sync = new ArrayList<>(); for (int k = 0; k < ln.length(); k++) { String v = ln.getJSONObject(k).optString("value").trim(); if (!v.isEmpty()) sync.add(new Object[]{ln.getJSONObject(k).optLong("start"), v}); } break; } } } } catch (Exception ignored) { }
            if (sync == null) try { String ar = s.author.split(",|&")[0].trim(); JSONObject x = null; try { x = MainActivity.apio("/lrclib/api/get?track_name=" + MainActivity.enc(s.title) + "&artist_name=" + MainActivity.enc(ar) + (s.dur > 0 ? "&duration=" + s.dur : "")); } catch (Exception ignored) { }
                if (x != null && !x.optString("syncedLyrics").isEmpty() && near(x.optInt("duration"), s.dur)) sync = lrc(x.optString("syncedLyrics"));
                if (sync == null) { JSONArray l = MainActivity.api("/lrclib/api/search?track_name=" + MainActivity.enc(s.title) + "&artist_name=" + MainActivity.enc(ar)); for (int i = 0; i < l.length() && sync == null; i++) { JSONObject y = l.getJSONObject(i); if (!y.optString("syncedLyrics").isEmpty() && near(y.optInt("duration"), s.dur)) sync = lrc(y.optString("syncedLyrics")); }
                    plain = x != null && !x.optString("plainLyrics").isEmpty() ? x.optString("plainLyrics") : null; for (int i = 0; plain == null && i < l.length(); i++) if (!l.getJSONObject(i).optString("plainLyrics").isEmpty()) plain = l.getJSONObject(i).optString("plainLyrics"); } } catch (Exception ignored) { }
            final List<Object[]> fs = sync; final String fp = plain;
            Net.MAIN.post(() -> { if (now() != me || !lyricsOn) return; if (fs != null) { plainV.setText(""); lines = fs; for (Object[] l : fs) { TextView t = a.text((String) l[1], 34, 0x59FFFFFF, true, false); t.setPadding(0, Ui.px(10), 0, Ui.px(10)); lyrCol.addView(t, new LinearLayout.LayoutParams(-1, -2)); } }
                else plainV.setText(fp != null ? fp : "No lyrics for this song."); }); });
    }
    static boolean near(int d, int dur) { return d == 0 || dur == 0 || Math.abs(d - dur) <= 20; }
    static List<Object[]> lrc(String t) { List<Object[]> l = new ArrayList<>(); java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\[(\\d+):(\\d+(?:\\.\\d+)?)\\]([^\\[\\n]*)").matcher(t);
        while (m.find()) { String v = m.group(3).trim(); if (!v.isEmpty()) l.add(new Object[]{(long) ((Long.parseLong(m.group(1)) * 60 + Double.parseDouble(m.group(2))) * 1000), v}); } return l.isEmpty() ? null : l; }
    void syncLyrics(long t) { int at = -1; for (int i = 0; i < lines.size(); i++) if ((long) lines.get(i)[0] <= t + 200) at = i; if (at == lyrAt || at < 0 || at >= lyrCol.getChildCount()) return;
        if (lyrAt >= 0 && lyrAt < lyrCol.getChildCount()) ((TextView) lyrCol.getChildAt(lyrAt)).setTextColor(0x59FFFFFF); lyrAt = at; TextView cur = (TextView) lyrCol.getChildAt(at); cur.setTextColor(Color.WHITE);
        lyrCol.animate().translationY(-Math.max(0, cur.getTop() - Ui.px(200))).setDuration(380).setInterpolator(a.EASE).start(); }
    void release() { if (p != null) p.release(); p = null; }
}
