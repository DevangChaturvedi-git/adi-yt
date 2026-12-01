package in.adi.hall;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** hall@tv Live TV: Hindi channels in a native, hardware-decoded player (ExoPlayer), Apple-dark overlays.
 *  Up / Down change channel (or type its number), OK opens the list, Left / Right switch category, Back leaves.
 *  Also shows photos and videos sent from a phone (extra "show"); opens a channel from the home screen (extra "ch"). */
public class MainActivity extends Activity {
    static final String LIST = "/adi/hall/tv/live.json";
    static final String[][] CATS = {{"News", "news"}, {"Sports", "sport"}, {"Entertainment", "spark"}, {"Music", "music"}, {"Movies", "film"}, {"Kids", "kids"}, {"Others", "lib"}};
    private final DecelerateInterpolator EASE = new DecelerateInterpolator(1.6f);
    private ExoPlayer player; private SurfaceView surface; private FrameLayout root;
    private final List<JSONObject> ch = new ArrayList<>(), all = new ArrayList<>(); private JSONObject now, pending; private JSONObject epg = new JSONObject(); private LinearLayout detail; private TextView nowV, nextV; private View prog, progBg; private int cur, lf, alt; private boolean listOpen, proxyTried, video;
    private LinearLayout info, bar, panel, listBox, tabs; private TextView kicker, title, sub, hint, num, err, live, digits; private ProgressBar spin; private ImageView playIcon, photo;
    private String pendingShow; private int pendingCh = -1; private final StringBuilder typed = new StringBuilder();
    private final Runnable hideChrome = () -> { if (!listOpen) { info.animate().alpha(0f).setDuration(400).start(); bar.animate().alpha(0f).translationY(Ui.px(20)).setDuration(400).start(); } };
    private final Runnable tuneNow = () -> play(cur);
    private final Runnable typedGo = () -> { try { int n = Integer.parseInt(typed.toString()); if (n >= 1 && n <= ch.size()) { cur = n - 1; play(cur); show(); } } catch (Exception ignored) { } typed.setLength(0); digits.setVisibility(View.GONE); };

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        DisplayMetrics dm = getResources().getDisplayMetrics(); Ui.S = Math.max(dm.widthPixels, dm.heightPixels) / 1920f * 1.15f;
        root = new FrameLayout(this); root.setBackgroundColor(Color.BLACK); setContentView(root);
        surface = new SurfaceView(this); root.addView(surface, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        photo = new ImageView(this); photo.setScaleType(ImageView.ScaleType.FIT_CENTER); photo.setBackgroundColor(Color.BLACK); photo.setVisibility(View.GONE); root.addView(photo, new FrameLayout.LayoutParams(-1, -1));
        // top-left: what is on (Nava)
        info = new LinearLayout(this); info.setOrientation(LinearLayout.VERTICAL);
        kicker = text("", 14, 0xFF0A84FF, 600); kicker.setLetterSpacing(0.14f); kicker.setAllCaps(true); info.addView(kicker);
        title = text("", 56, Color.WHITE, 700); title.setShadowLayer(Ui.px(18), 0, Ui.px(2), 0x99000000); info.addView(title, lp(-2, -2, 10, 0));
        sub = text("", 18, 0xCCFFFFFF, 400); sub.setShadowLayer(Ui.px(12), 0, Ui.px(1), 0x99000000); info.addView(sub, lp(-2, -2, 8, 0));
        nowV = text("", 22, Color.WHITE, 600); nowV.setShadowLayer(Ui.px(12), 0, Ui.px(1), 0x99000000); nowV.setSingleLine(); nowV.setEllipsize(TextUtils.TruncateAt.END); info.addView(nowV, lp(Ui.px(760), -2, 22, 0));
        FrameLayout pb = new FrameLayout(this); progBg = pb; pb.setBackground(new Ui.Round(0x40FFFFFF, Ui.px(3))); prog = new View(this); prog.setBackground(new Ui.Round(Color.WHITE, Ui.px(3))); pb.addView(prog, new FrameLayout.LayoutParams(0, -1)); info.addView(pb, lp(Ui.px(420), Ui.px(5), 12, 0));
        nextV = text("", 17, 0xB3FFFFFF, 400); nextV.setShadowLayer(Ui.px(12), 0, Ui.px(1), 0x99000000); nextV.setSingleLine(); nextV.setEllipsize(TextUtils.TruncateAt.END); info.addView(nextV, lp(Ui.px(760), -2, 12, 0));
        FrameLayout.LayoutParams il = new FrameLayout.LayoutParams(-2, -2); il.leftMargin = Ui.px(110); il.topMargin = Ui.px(90); root.addView(info, il);
        // bottom glass bar
        bar = new LinearLayout(this); bar.setGravity(Gravity.CENTER_VERTICAL); bar.setPadding(Ui.px(16), Ui.px(14), Ui.px(36), Ui.px(14)); bar.setBackground(new Ui.Round(0xB3141519, Ui.px(44), 0x1AFFFFFF, Ui.px(1.5f)));
        FrameLayout pc = new FrameLayout(this); pc.setBackground(new Ui.Round(Color.WHITE, Ui.px(30))); playIcon = new ImageView(this); playIcon.setImageDrawable(new Ui.Icon("pause", 0xFF0B0C10));
        pc.addView(playIcon, new FrameLayout.LayoutParams(Ui.px(22), Ui.px(22), Gravity.CENTER)); bar.addView(pc, new LinearLayout.LayoutParams(Ui.px(60), Ui.px(60)));
        View dot = new View(this); dot.setBackground(new Ui.Round(0xFFFF453A, Ui.px(6))); LinearLayout.LayoutParams dl = new LinearLayout.LayoutParams(Ui.px(10), Ui.px(10)); dl.leftMargin = Ui.px(22); bar.addView(dot, dl);
        live = text("Live", 19, Color.WHITE, 600); bar.addView(live, lp(-2, -2, 0, 10));
        hint = text("↑ ↓  channels  ·  OK  list  ·  Back  exit", 16, 0x99FFFFFF, 400); hint.setGravity(Gravity.CENTER); bar.addView(hint, new LinearLayout.LayoutParams(0, -2, 1f));
        num = text("", 19, Color.WHITE, 600); bar.addView(num);
        FrameLayout.LayoutParams bl = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM); bl.setMargins(Ui.px(90), 0, Ui.px(90), Ui.px(60)); root.addView(bar, bl);
        spin = new ProgressBar(this); spin.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(Color.WHITE)); root.addView(spin, new FrameLayout.LayoutParams(Ui.px(64), Ui.px(64), Gravity.CENTER));
        err = text("", 24, Color.WHITE, 500); err.setGravity(Gravity.CENTER); err.setVisibility(View.GONE); root.addView(err, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        digits = text("", 64, Color.WHITE, 300); digits.setVisibility(View.GONE); FrameLayout.LayoutParams gl = new FrameLayout.LayoutParams(-2, -2, Gravity.END); gl.topMargin = Ui.px(80); gl.rightMargin = Ui.px(110); root.addView(digits, gl);
        buildPanel();
        startPlayer();
        handle(getIntent());
        Net.IO.execute(() -> {
            try {
                String mine = listExtra(getIntent()); JSONArray a = new JSONArray(mine != null ? mine : Net.text(LIST)); JSONArray aa; try { aa = new JSONArray(Net.text("/adi/hall/tv/live-all.json")); } catch (Exception e) { aa = a; } try { epg = new JSONObject(Net.text("/adi/hall/tv/live-epg.json")); } catch (Exception ignored) { } final JSONArray fa = aa; List<JSONObject> l = new ArrayList<>(); for (int k = 0; k < a.length(); k++) l.add(a.getJSONObject(k));
                Net.MAIN.post(() -> { ch.clear(); ch.addAll(l); all.clear(); for (int k = 0; k < fa.length(); k++) all.add(fa.optJSONObject(k)); if (all.isEmpty()) all.addAll(l); if (pendingShow != null) { showShared(pendingShow); pendingShow = null; return; } if (pending != null) { JSONObject o = pending; pending = null; playObj(o); show(); return; }
                    cur = pendingCh >= 0 ? pendingCh : Math.min(getSharedPreferences("live", MODE_PRIVATE).getInt("ch", 0), ch.size() - 1); pendingCh = -1; play(cur); show(); });
            } catch (Exception e) { Net.MAIN.post(() -> error("The channel list did not load")); }
        });
    }

    private TextView text(String s, float size, int color, int weight) {
        TextView t = new TextView(this); t.setText(s); t.setTextColor(color); t.setIncludeFontPadding(false);
        t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Ui.px(size)); t.setTypeface(Ui.font(this, weight, size >= 40)); if (size >= 40) t.setLetterSpacing(-0.02f); return t;
    }
    private LinearLayout.LayoutParams lp(int w, int h, int top, int left) { LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(w, h); l.topMargin = Ui.px(top); l.leftMargin = Ui.px(left); l.gravity = Gravity.CENTER_VERTICAL; return l; }

    // ------------------------------------------------------------------ player
    private void startPlayer() {
        if (player != null) return;
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setUserAgent("Mozilla/5.0 (Linux; Android 11) hall-tv").setAllowCrossProtocolRedirects(true).setConnectTimeoutMs(8000).setReadTimeoutMs(10000);
        player = new ExoPlayer.Builder(this).setMediaSourceFactory(new DefaultMediaSourceFactory(http))
                .setLoadControl(new DefaultLoadControl.Builder().setBufferDurationsMs(10000, 30000, 1500, 3000).build()).build();
        player.setVideoSurfaceView(surface);
        player.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int s) { if (s == Player.STATE_READY && now != null) android.util.Log.i("hall-live", "ready " + now.optString("n") + " try " + alt); spin.setVisibility(s == Player.STATE_BUFFERING ? View.VISIBLE : View.GONE); if (s == Player.STATE_READY) err.setVisibility(View.GONE); }
            @Override public void onIsPlayingChanged(boolean p) { playIcon.setImageDrawable(new Ui.Icon(p ? "pause" : "play", 0xFF0B0C10)); }
            @Override public void onPlayerError(PlaybackException e) {
                android.util.Log.w("hall-live", "error " + e.getErrorCodeName() + " " + e.getMessage() + " on " + (now == null ? "?" : now.optString("n")) + " try " + alt);
                if (!video && now != null) {   // next: the home server's HLS proxy, then each fallback stream for this channel
                    JSONArray a = now.optJSONArray("a"); List<String> tries = new ArrayList<>(); tries.add(now.optString("u"));
                    if (a != null) for (int k = 0; k < a.length(); k++) { tries.add(a.optString(k)); tries.add("http://192.168.1.90:8889/proxy/hls?url=" + Uri.encode(a.optString(k))); }
                    if (alt < tries.size()) { load(tries.get(alt++)); return; }
                }
                error(video ? "That video did not start" : "This channel is not on air right now\nUp / Down for another channel");
            }
        });
    }
    private void load(String url) {
        if (player == null) return;   // a channel change that lands after the app was closed
        err.setVisibility(View.GONE); spin.setVisibility(View.VISIBLE);
        MediaItem.Builder m = new MediaItem.Builder().setUri(Uri.parse(url));
        if (url.contains(".m3u8") || url.contains("/proxy/hls")) m.setMimeType(MimeTypes.APPLICATION_M3U8);
        player.setMediaItem(m.build()); player.prepare(); player.setPlayWhenReady(true);
    }
    private void play(int i) {
        if (ch.isEmpty()) return; video = false; photo.setVisibility(View.GONE);
        cur = (i + ch.size()) % ch.size(); getSharedPreferences("live", MODE_PRIVATE).edit().putInt("ch", cur).apply(); playObj(ch.get(cur));
    }
    private void playObj(JSONObject c) {
        video = false; photo.setVisibility(View.GONE); now = c; alt = 0; proxyTried = false; String src = c.optString("s"); load(src.isEmpty() ? c.optString("u") : src);
    }
    private void error(String s) { spin.setVisibility(View.GONE); err.setText(s); err.setVisibility(View.VISIBLE); }

    /** the overlays for the current channel, shown for a few seconds */
    private void show() {
        if (listOpen) return;   // the channel list is up: no captions behind it
        if (!video && !ch.isEmpty()) {
            JSONObject c = now != null ? now : ch.get(cur); int at = idx(ch, c.optString("n"));
            kicker.setText((at >= 0 ? "Channel " + (at + 1) : "All channels") + "  ·  " + c.optString("k", "Others")); title.setText(c.optString("n")); sub.setText(at >= 0 ? (at + 1) + " of " + ch.size() + " on your list" : "Not on your list  ·  add it from Choose channels on Home");
            num.setText(at >= 0 ? String.valueOf(at + 1) : "·"); live.setText("Live");
            JSONObject[] p = progs(c.optString("n")); long t = System.currentTimeMillis() / 1000;
            if (p[1] != null) { nowV.setText("Now   " + p[1].optString("t") + "   " + hm(p[1].optLong("s")) + " – " + hm(p[1].optLong("e"))); progBg.setVisibility(View.VISIBLE);
                float f = Math.max(0, Math.min(1, (t - p[1].optLong("s")) / (float) Math.max(1, p[1].optLong("e") - p[1].optLong("s")))); prog.getLayoutParams().width = Math.round(Ui.px(420) * f); prog.requestLayout(); }
            else { nowV.setText(""); progBg.setVisibility(View.GONE); }
            nextV.setText(p[2] != null ? "Next   " + p[2].optString("t") + "   at " + hm(p[2].optLong("s")) : "");
        }
        info.animate().cancel(); bar.animate().cancel(); info.setAlpha(1f); bar.setAlpha(1f); bar.setTranslationY(0);
        Net.MAIN.removeCallbacks(hideChrome); Net.MAIN.postDelayed(hideChrome, 4000);
    }

    // ------------------------------------------------------------------ channel list with categories
    private void buildPanel() {
        panel = new LinearLayout(this); panel.setOrientation(LinearLayout.VERTICAL); panel.setPadding(Ui.px(30), Ui.px(34), Ui.px(30), Ui.px(30));
        panel.setBackground(new Ui.Round(0xFF0E0F13, Ui.px(40), 0x1FFFFFFF, Ui.px(1.5f)));   // opaque: this TV lets video bleed through any translucent layer
        TextView h = text("Guide", 34, Color.WHITE, 700); panel.addView(h);
        hint2 = text("Up / Down for channels  ·  Left / Right for category  ·  OK to watch  ·  Hold OK to add to My channels", 15, 0x80FFFFFF, 400); TextView hs = hint2; panel.addView(hs, lp(-2, -2, 6, 0));
        tabs = new LinearLayout(this); panel.addView(tabs, lp(-2, -2, 22, 0));
        LinearLayout body = new LinearLayout(this); panel.addView(body, lp(-1, -1, 18, 0));
        listBox = new LinearLayout(this); listBox.setOrientation(LinearLayout.VERTICAL); body.addView(listBox, new LinearLayout.LayoutParams(0, -2, 1f));
        detail = new LinearLayout(this); detail.setOrientation(LinearLayout.VERTICAL); detail.setPadding(Ui.px(30), Ui.px(6), Ui.px(4), 0); body.addView(detail, new LinearLayout.LayoutParams(Ui.px(470), -1));
        int sw = getResources().getDisplayMetrics().widthPixels, sh = getResources().getDisplayMetrics().heightPixels, gm = Math.round(sw * 0.075f);   // well inside the TV's overscan, centred
        FrameLayout.LayoutParams pl = new FrameLayout.LayoutParams(sw - 2 * gm, sh - 2 * Math.round(sh * 0.085f), Gravity.CENTER);
        panel.setVisibility(View.GONE); root.addView(panel, pl);
        for (int n = 0; n < ROWS; n++) { Row r = new Row(); rowV.add(r); listBox.addView(r.v, new LinearLayout.LayoutParams(-1, Ui.px(76))); }
    }
    /** the guide for a channel: [earlier, now, next, later] (any may be null) */
    private JSONObject[] progs(String name) {
        JSONObject[] r = new JSONObject[4]; JSONArray a = epg.optJSONArray(name); if (a == null) return r; long t = System.currentTimeMillis() / 1000;
        for (int i = 0; i < a.length(); i++) { JSONObject p = a.optJSONObject(i); if (p.optLong("s") <= t && t < p.optLong("e")) { r[1] = p; if (i > 0) r[0] = a.optJSONObject(i - 1); if (i + 1 < a.length()) r[2] = a.optJSONObject(i + 1); if (i + 2 < a.length()) r[3] = a.optJSONObject(i + 2); break; } }
        if (r[1] == null) for (int i = 0; i < a.length(); i++) { JSONObject p = a.optJSONObject(i); if (p.optLong("s") > t) { r[2] = p; if (i + 1 < a.length()) r[3] = a.optJSONObject(i + 1); break; } }
        return r;
    }
    private static String hm(long s) { return new java.text.SimpleDateFormat("h:mm a", java.util.Locale.ENGLISH).format(new java.util.Date(s * 1000)).toLowerCase(java.util.Locale.ROOT); }
    private static int idx(List<JSONObject> l, String n) { for (int i = 0; i < l.size(); i++) if (l.get(i).optString("n").equals(n)) return i; return -1; }
    static final String MINE = "My channels"; private String tab = MINE; private TextView hint2;
    private List<Integer> tabIds(String t) { if (!t.equals(MINE)) return inCat(t); List<Integer> l = new ArrayList<>(); for (JSONObject o : ch) { int i = idx(all, o.optString("n")); if (i >= 0) l.add(i); } return l; }
    private List<String> tabsList() { List<String> l = new ArrayList<>(); l.add(MINE); for (String[] c : CATS) if (!inCat(c[0]).isEmpty()) l.add(c[0]); return l; }
    private String cat(int i) { return i >= 0 && i < all.size() ? all.get(i).optString("k", "Others") : "Others"; }
    private List<Integer> inCat(String k) { List<Integer> l = new ArrayList<>(); for (int i = 0; i < all.size(); i++) if (cat(i).equals(k)) l.add(i); return l; }
    private void openList() { if (ch.isEmpty()) return; listOpen = true; okAt = 0; okLong = false; Net.MAIN.removeCallbacks(hideChrome); info.animate().cancel(); bar.animate().cancel(); info.animate().alpha(0f).setDuration(150).start(); bar.animate().alpha(0f).setDuration(150).start(); tab = MINE; lastTabs = null; lf = Math.max(0, idx(all, now != null ? now.optString("n") : "")); if (!tabIds(MINE).contains(lf)) tab = cat(lf); panel.setVisibility(View.VISIBLE); panel.setAlpha(0f); panel.setTranslationX(-Ui.px(40)); panel.animate().alpha(1f).translationX(0).setDuration(220).setInterpolator(EASE).start(); drawList(); show(); }
    private void closeList() { listOpen = false; panel.animate().alpha(0f).translationX(-Ui.px(30)).setDuration(160).withEndAction(() -> panel.setVisibility(View.GONE)).start(); show(); }
    final class Row { final LinearLayout v = new LinearLayout(MainActivity.this); final TextView no, nm, pt, on; final ImageView li; String logo;
        Row() { v.setGravity(Gravity.CENTER_VERTICAL); v.setPadding(Ui.px(16), 0, Ui.px(16), 0);
            no = text("", 17, 0x80FFFFFF, 600); no.setTypeface(Typeface.create("monospace", Typeface.BOLD)); v.addView(no, new LinearLayout.LayoutParams(Ui.px(58), -2));
            FrameLayout lg = new FrameLayout(MainActivity.this); lg.setBackground(new Ui.Round(0x1AFFFFFF, Ui.px(10))); li = new ImageView(MainActivity.this); li.setScaleType(ImageView.ScaleType.FIT_CENTER);
            lg.addView(li, new FrameLayout.LayoutParams(Ui.px(64), Ui.px(36), Gravity.CENTER)); v.addView(lg, new LinearLayout.LayoutParams(Ui.px(80), Ui.px(48)));
            LinearLayout tx = new LinearLayout(MainActivity.this); tx.setOrientation(LinearLayout.VERTICAL);
            nm = text("", 21, Color.WHITE, 600); nm.setSingleLine(); nm.setEllipsize(TextUtils.TruncateAt.END); tx.addView(nm);
            pt = text("", 15, 0x80FFFFFF, 400); pt.setSingleLine(); pt.setEllipsize(TextUtils.TruncateAt.END); tx.addView(pt, lp(-1, -2, 3, 0));
            LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(0, -2, 1f); tl.leftMargin = Ui.px(18); v.addView(tx, tl);
            on = text("Playing", 14, 0xFFFF453A, 600); v.addView(on); }
    }
    static final int ROWS = 7; private final List<Row> rowV = new ArrayList<>(); private String lastTabs; private final android.graphics.drawable.Drawable SEL = new Ui.Round(0xFF0A84FF, Ui.px(18));
    private void drawList() {
        List<String> ts = tabsList(); String sig = tab + ts;
        if (!sig.equals(lastTabs)) { lastTabs = sig; tabs.removeAllViews();
            for (String c : ts) { boolean on = c.equals(tab); String icon = c.equals(MINE) ? "star" : "tv"; for (String[] x : CATS) if (x[0].equals(c)) icon = x[1];
                LinearLayout t = new LinearLayout(this); t.setGravity(Gravity.CENTER_VERTICAL); t.setPadding(Ui.px(14), Ui.px(10), Ui.px(on ? 18 : 14), Ui.px(10));
                t.setBackground(new Ui.Round(on ? Color.WHITE : 0x14FFFFFF, Ui.px(24)));
                ImageView ic = new ImageView(this); ic.setImageDrawable(new Ui.Icon(icon, on ? 0xFF0B0C10 : 0xCCFFFFFF)); t.addView(ic, new LinearLayout.LayoutParams(Ui.px(22), Ui.px(22)));
                if (on) t.addView(text(c, 17, 0xFF0B0C10, 600), lp(-2, -2, 0, 10));
                LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(-2, -2); tl.rightMargin = Ui.px(8); tabs.addView(t, tl); } }
        List<Integer> ids = tabIds(tab); int p = Math.max(0, ids.indexOf(lf)), top = Math.max(0, Math.min(p - 3, ids.size() - ROWS));
        for (int n = 0; n < ROWS; n++) { Row r = rowV.get(n); int at = top + n; if (at >= ids.size()) { r.v.setVisibility(View.INVISIBLE); continue; } r.v.setVisibility(View.VISIBLE);
            int i = ids.get(at); JSONObject c = all.get(i); boolean f = i == lf, on = now != null && c.optString("n").equals(now.optString("n")); int mine = idx(ch, c.optString("n"));
            r.v.setBackground(f ? SEL : null); r.no.setText(mine >= 0 ? String.valueOf(mine + 1) : ""); r.no.setTextColor(f ? Color.WHITE : on ? 0xFFFF453A : 0x80FFFFFF);
            r.nm.setText(c.optString("n")); JSONObject np = progs(c.optString("n"))[1]; r.pt.setText(np != null ? np.optString("t") : "No guide for this channel"); r.pt.setTextColor(f ? 0xD9FFFFFF : 0x80FFFFFF);
            r.on.setVisibility(on ? View.VISIBLE : View.GONE); r.on.setTextColor(f ? Color.WHITE : 0xFFFF453A);
            String l = c.optString("l"); if (!l.equals(r.logo)) { r.logo = l; r.li.setImageDrawable(null); Net.image(r.li, l, Ui.px(120), Ui.px(68)); } }
        Net.MAIN.removeCallbacks(detailGo); Net.MAIN.postDelayed(detailGo, 90);   // the right side follows once the remote rests
    }
    private final Runnable detailGo = () -> { if (listOpen) { drawDetail(); detail.setAlpha(0.4f); detail.animate().alpha(1f).setDuration(160).start(); } };

    // ------------------------------------------------------------------ keys
    private long lastKey;
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN || k == KeyEvent.KEYCODE_VOLUME_MUTE || k == KeyEvent.KEYCODE_POWER || k == KeyEvent.KEYCODE_HOME) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_UP) {
            if (k == KeyEvent.KEYCODE_BACK) back();
            else if (listOpen && (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER) && !okLong && sheet == null && okAt > 0) { okAt = 0; JSONObject c = all.get(lf); closeList(); int m = idx(ch, c.optString("n")); if (m >= 0) play(m); else playObj(c); show(); }
            else if (sheet != null && (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER) && okLong) okLong = false;
            return true; }
        if (e.getRepeatCount() > 0 && System.currentTimeMillis() - lastKey < 90) return true; lastKey = System.currentTimeMillis();
        boolean ok = k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER;
        if (photo.getVisibility() == View.VISIBLE) return true;
        if (listOpen) {
            if (sheet != null) { sheetKey(k, ok, e.getRepeatCount()); return true; }
            List<Integer> ids = tabIds(tab); int p = Math.max(0, ids.indexOf(lf));
            if (ok) { if (e.getRepeatCount() == 0) { okAt = System.currentTimeMillis(); okLong = false; } else if (!okLong && System.currentTimeMillis() - okAt > 500) { okLong = true; openSheet(); } return true; }
            if (ids.isEmpty() && (k == KeyEvent.KEYCODE_DPAD_DOWN || k == KeyEvent.KEYCODE_DPAD_UP)) return true;
            if (k == KeyEvent.KEYCODE_DPAD_DOWN) lf = ids.get(Math.min(ids.size() - 1, p + 1)); else if (k == KeyEvent.KEYCODE_DPAD_UP) lf = ids.get(Math.max(0, p - 1));
            else if (k == KeyEvent.KEYCODE_DPAD_RIGHT || k == KeyEvent.KEYCODE_DPAD_LEFT) {
                List<String> cs = tabsList(); int ci = cs.indexOf(tab) + (k == KeyEvent.KEYCODE_DPAD_RIGHT ? 1 : -1);
                if (ci >= 0 && ci < cs.size()) { tab = cs.get(ci); List<Integer> ni = tabIds(tab); if (!ni.isEmpty()) lf = ni.get(0); listBox.setTranslationX(Ui.px(k == KeyEvent.KEYCODE_DPAD_RIGHT ? 24 : -24)); listBox.setAlpha(0.5f); listBox.animate().translationX(0).alpha(1f).setDuration(180).start(); }
            } else return true;
            drawList(); return true;
        }
        if (video) {
            if (ok || k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) player.setPlayWhenReady(!player.getPlayWhenReady());
            else if (k == KeyEvent.KEYCODE_DPAD_RIGHT) player.seekTo(player.getCurrentPosition() + 10000); else if (k == KeyEvent.KEYCODE_DPAD_LEFT) player.seekTo(Math.max(0, player.getCurrentPosition() - 10000));
            show(); return true;
        }
        if (k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_CHANNEL_UP || k == KeyEvent.KEYCODE_DPAD_DOWN || k == KeyEvent.KEYCODE_CHANNEL_DOWN) {
            // show the next channel at once, start it when the remote rests (no reload storm while flicking)
            cur = (cur + (k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_CHANNEL_UP ? 1 : -1) + ch.size()) % Math.max(1, ch.size()); if (!ch.isEmpty()) now = ch.get(cur); show();
            Net.MAIN.removeCallbacks(tuneNow); Net.MAIN.postDelayed(tuneNow, 450); return true;
        }
        if (k >= KeyEvent.KEYCODE_0 && k <= KeyEvent.KEYCODE_9) { typed.append(k - KeyEvent.KEYCODE_0); digits.setText(typed); digits.setVisibility(View.VISIBLE); Net.MAIN.removeCallbacks(typedGo); Net.MAIN.postDelayed(typedGo, 1400); return true; }
        if (ok) { openList(); return true; }
        if (k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) { player.setPlayWhenReady(!player.getPlayWhenReady()); show(); return true; }
        show(); return true;
    }
    private void drawDetail() {
        detail.removeAllViews(); if (lf < 0 || lf >= all.size()) return; JSONObject c = all.get(lf); JSONObject[] p = progs(c.optString("n")); long t = System.currentTimeMillis() / 1000;
        TextView k = text(c.optString("k", "Others"), 13, 0xFF0A84FF, 600); k.setAllCaps(true); k.setLetterSpacing(0.16f); detail.addView(k);
        TextView n = text(c.optString("n"), 34, Color.WHITE, 700); n.setSingleLine(); n.setEllipsize(TextUtils.TruncateAt.END); detail.addView(n, lp(-1, -2, 8, 0));
        int mine = idx(ch, c.optString("n")); detail.addView(text(mine >= 0 ? "Channel " + (mine + 1) + " on your list" : "Not on your list  ·  add it from Choose channels on Home", 15, 0x80FFFFFF, 400), lp(-2, -2, 6, 0));
        if (p[1] == null && p[2] == null) { detail.addView(text("This channel does not publish a guide.", 17, 0x99FFFFFF, 400), lp(-2, -2, 30, 0)); return; }
        String[] lab = {"Earlier", "Now", "Next", "Later"};
        for (int i = 0; i < 4; i++) { if (p[i] == null) continue; boolean cur = i == 1;
            LinearLayout b = new LinearLayout(this); b.setOrientation(LinearLayout.VERTICAL); b.setPadding(Ui.px(20), Ui.px(16), Ui.px(20), Ui.px(16));
            b.setBackground(new Ui.Round(cur ? 0x260A84FF : 0x0DFFFFFF, Ui.px(20), cur ? 0x660A84FF : 0, Ui.px(1.5f)));
            LinearLayout top = new LinearLayout(this); TextView l = text(lab[i], 13, cur ? 0xFF64B5FF : 0x80FFFFFF, 600); l.setAllCaps(true); l.setLetterSpacing(0.12f); top.addView(l, new LinearLayout.LayoutParams(0, -2, 1f));
            top.addView(text(hm(p[i].optLong("s")) + " – " + hm(p[i].optLong("e")), 14, 0x99FFFFFF, 400)); b.addView(top);
            TextView tt = text(p[i].optString("t"), cur ? 22 : 19, i == 0 ? 0x99FFFFFF : Color.WHITE, cur ? 600 : 500); tt.setMaxLines(2); tt.setEllipsize(TextUtils.TruncateAt.END); b.addView(tt, lp(-1, -2, 6, 0));
            if (cur) { FrameLayout pb = new FrameLayout(this); pb.setBackground(new Ui.Round(0x33FFFFFF, Ui.px(3))); View pv = new View(this); pv.setBackground(new Ui.Round(0xFF0A84FF, Ui.px(3)));
                float f = Math.max(0, Math.min(1, (t - p[1].optLong("s")) / (float) Math.max(1, p[1].optLong("e") - p[1].optLong("s")))); pb.addView(pv, new FrameLayout.LayoutParams(Math.round(Ui.px(390) * f), -1)); b.addView(pb, lp(-1, Ui.px(5), 12, 0));
                long left = (p[1].optLong("e") - t) / 60; b.addView(text(left + " min left", 13, 0x99FFFFFF, 400), lp(-2, -2, 8, 0)); }
            detail.addView(b, lp(-1, -2, i == 0 ? 26 : 12, 0));
        }
    }
    private long okAt; private boolean okLong; private LinearLayout sheet; private int ssel; private final List<String[]> sheetOps = new ArrayList<>();
    private void openSheet() {
        JSONObject c = all.get(lf); int m = idx(ch, c.optString("n")); sheetOps.clear();
        if (m < 0) sheetOps.add(new String[]{"plus", "Add to the top of My channels"}); else { if (m > 0) sheetOps.add(new String[]{"star", "Move to the top"}); sheetOps.add(new String[]{"power", "Remove from My channels"}); }
        sheet = new LinearLayout(this); sheet.setOrientation(LinearLayout.VERTICAL); sheet.setPadding(Ui.px(14), Ui.px(18), Ui.px(14), Ui.px(14)); sheet.setBackground(new Ui.Round(0xF71C1D22, Ui.px(28), 0x1FFFFFFF, Ui.px(1.5f))); sheet.setElevation(Ui.px(30));
        root.addView(sheet, new FrameLayout.LayoutParams(Ui.px(520), -2, Gravity.CENTER)); ssel = 0; drawSheet(c);
        sheet.setAlpha(0f); sheet.setScaleX(0.94f); sheet.setScaleY(0.94f); sheet.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(180).start();
    }
    private void drawSheet(JSONObject c) {
        sheet.removeAllViews(); TextView h = text(c.optString("n"), 24, Color.WHITE, 700); h.setPadding(Ui.px(12), 0, 0, Ui.px(12)); sheet.addView(h);
        for (int i = 0; i < sheetOps.size(); i++) { boolean f = i == ssel; LinearLayout r = new LinearLayout(this); r.setGravity(Gravity.CENTER_VERTICAL); r.setPadding(Ui.px(18), Ui.px(14), Ui.px(18), Ui.px(14)); if (f) r.setBackground(new Ui.Round(0xFF0A84FF, Ui.px(16)));
            ImageView ic = new ImageView(this); ic.setImageDrawable(new Ui.Icon(sheetOps.get(i)[0], f ? Color.WHITE : 0xCCFFFFFF)); r.addView(ic, new LinearLayout.LayoutParams(Ui.px(20), Ui.px(20)));
            r.addView(text(sheetOps.get(i)[1], 19, Color.WHITE, f ? 600 : 400), lp(-2, -2, 0, 16)); sheet.addView(r); }
    }
    private void closeSheet() { final View s0 = sheet; sheet = null; if (s0 != null) s0.animate().alpha(0f).setDuration(140).withEndAction(() -> root.removeView(s0)).start(); }
    private void sheetKey(int k, boolean ok, int rep) {
        if (k == KeyEvent.KEYCODE_DPAD_DOWN && ssel < sheetOps.size() - 1) ssel++; else if (k == KeyEvent.KEYCODE_DPAD_UP && ssel > 0) ssel--;
        else if (ok && rep == 0 && !okLong) { String op = sheetOps.get(ssel)[1]; JSONObject c = all.get(lf); int m = idx(ch, c.optString("n"));
            if (op.startsWith("Add")) ch.add(0, c); else if (op.startsWith("Move")) { ch.remove(m); ch.add(0, c); } else if (ch.size() > 1) ch.remove(m);
            if (now != null) { int nc = idx(ch, now.optString("n")); if (nc >= 0) cur = nc; } syncList(); closeSheet(); tab = MINE; lastTabs = null; drawList(); return; }
        else return;
        drawSheet(all.get(lf));
    }
    /** the list lives on Home too: tell it, and keep our own copy for launches from the app drawer */
    private void syncList() {
        JSONArray a = new JSONArray(); for (JSONObject o : ch) a.put(o); String l = a.toString(); getSharedPreferences("live", MODE_PRIVATE).edit().putString("list", l).apply();
        try { sendBroadcast(new Intent("in.adi.hallhome.CHANS").setPackage("in.adi.hallhome").putExtra("list", l)); } catch (Exception ignored) { }
    }
    private void back() {
        if (photo.getVisibility() == View.VISIBLE) { photo.setVisibility(View.GONE); if (ch.isEmpty()) finish(); return; }
        if (sheet != null) { closeSheet(); return; }
        if (listOpen) { closeList(); return; }
        if (video && !ch.isEmpty()) { play(cur); show(); return; }
        root.animate().alpha(0f).scaleX(0.96f).scaleY(0.96f).setDuration(220).withEndAction(() -> { finish(); overridePendingTransition(0, 0); }).start();
    }

    // ------------------------------------------------------------------ intents: a channel from the home, or something a phone sent
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); handle(i); }
    /** the channels the family picked on the home screen (sent with the launch, and kept for launches from the app list) */
    private String listExtra(Intent i) {
        android.content.SharedPreferences p = getSharedPreferences("live", MODE_PRIVATE); String l = i == null ? null : i.getStringExtra("list");
        if (l != null) { p.edit().putString("list", l).apply(); return l; } return p.getString("list", null);
    }
    private void handle(Intent i) {
        if (i == null) return;
        String l = i.getStringExtra("list"), one = i.getStringExtra("play");
        if (one != null) { try { JSONObject o = new JSONObject(one); i.removeExtra("play"); if (ch.isEmpty()) pending = o; else { playObj(o); show(); } } catch (Exception ignored) { } }
        if (l != null && !ch.isEmpty()) { try { JSONArray a = new JSONArray(listExtra(i)); ch.clear(); for (int k = 0; k < a.length(); k++) ch.add(a.getJSONObject(k)); } catch (Exception ignored) { } }
        int c = i.getIntExtra("ch", -1);
        if (c >= 0) { if (ch.isEmpty()) pendingCh = c; else { cur = Math.min(c, ch.size() - 1); play(cur); show(); } }
        String s = i.getStringExtra("show"); if (s != null) { if (ch.isEmpty() && player == null) pendingShow = s; else showShared(s); }
    }
    private void showShared(String json) {
        try {
            JSONObject j = new JSONObject(json), f = j.optJSONObject("file"); if (f == null) f = new JSONObject();
            String url = f.optString("url", j.optString("url")); if (url.isEmpty()) return;
            String full = (url.startsWith("http") ? url : Net.BASE + url) + (url.contains("?") ? "&" : "?") + "view=1", who = j.optString("fromName", "a phone");
            if (f.optString("type").startsWith("video/")) {
                video = true; photo.setVisibility(View.GONE); kicker.setText("Sent from " + who); title.setText(f.optString("name", "Video")); sub.setText(""); num.setText(""); live.setText("Video");
                hint.setText("OK  pause  ·  ← →  10 s  ·  Back  close"); proxyTried = true; load(full); show();
            } else { Net.image(photo, full, Ui.px(1920), Ui.px(1080)); photo.setVisibility(View.VISIBLE); }
        } catch (Exception ignored) { }
    }

    @Override protected void onStart() { super.onStart(); startPlayer(); if (!ch.isEmpty() && !video) play(cur); }
    @Override protected void onStop() { super.onStop(); Net.MAIN.removeCallbacks(tuneNow); Net.MAIN.removeCallbacks(typedGo); if (player != null) { player.release(); player = null; } }
}
