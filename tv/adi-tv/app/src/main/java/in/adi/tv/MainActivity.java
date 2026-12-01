package in.adi.tv;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.*;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.*;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.*;

/** adi@tv, native. The same app as the web one (video from Invidious, music from Navidrome, the house's guest account),
 *  drawn with native views so it runs at 60 fps on small TV chips. Talks only to http://192.168.1.90 with the house key,
 *  so it works on any TV at home with no Tailscale. Pages are rows of tiles; players and sheets are overlays. */
public class MainActivity extends Activity {
    // ---------------------------------------------------------------- model
    static final class Item { String kind, id, title = "", sub = "", img, author = "", authorId = "", albumId = "", artistId = "", album = ""; int dur, color; boolean starred; JSONObject raw; Runnable open; int tint; List<Item> ctx; String from = ""; }
    static final class Row { String id, title, sub = "", cls; List<Item> items = new ArrayList<>(); int col, scroll, top; LinearLayout track, box; TextView titleV, subV; }

    static final int M = 120, GAP = 28;
    final DecelerateInterpolator EASE = new DecelerateInterpolator(1.8f); final OvershootInterpolator SPRING = new OvershootInterpolator(1.1f);
    Ui.Theme T; SharedPreferences prefs; FrameLayout root, rowsBox, art; LinearLayout column, nav, hero, heroBtns; ImageView artImg; TextView kicker, title, meta, about, clock, toastV;
    final List<Row> rows = new ArrayList<>(); String mode = "video", page = "home"; int r, navI; String zone = "rows"; View focusedTile; Item heroItem; boolean fixedHero;
    final ArrayDeque<Runnable> history = new ArrayDeque<>(); Drawable glowD; String meName = "Guest";
    VideoPlayer vp; MusicPlayer mp; Sheet sheet; Search search;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        DisplayMetrics dm = getResources().getDisplayMetrics(); Ui.S = Math.max(dm.widthPixels, dm.heightPixels) / 1920f;
        prefs = getSharedPreferences("adi", MODE_PRIVATE); T = new Ui.Theme(true); mode = S("startIn", "video");
        Net.DIR = new java.io.File(getCacheDir(), "img"); Net.DIR.mkdirs();
        build(); vp = new VideoPlayer(this); mp = new MusicPlayer(this); sheet = new Sheet(this); search = new Search(this);
        Net.IO.execute(() -> { try { JSONObject g = new JSONObject(Net.text("/store/guest")); Net.TOKEN = g.optString("token", null); Net.MAIN.post(() -> { meName = g.optString("name", "Guest"); go(mode, "home"); }); }
            catch (Exception e) { Net.MAIN.post(() -> { toast("Can't reach the home server at 192.168.1.90"); go(mode, "home"); }); } });
        Connect.start(this);
        handle(getIntent());
    }
    String S(String k, String d) { return prefs.getString("s:" + k, d); }
    boolean SB(String k, boolean d) { return prefs.getBoolean("s:" + k, d); }

    // ---------------------------------------------------------------- frame: brand, centre nav, clock, hero, rows
    static final String[][] NAV_V = {{"play", "Video"}, {"music", "Music"}, {"home", "Home"}, {"spark", "Explore"}, {"tv", "Subscriptions"}, {"lib", "Library"}, {"search", "Search"}, {"gear", ""}};
    static final String[][] NAV_M = {{"play", "Video"}, {"music", "Music"}, {"home", "Home"}, {"spark", "Explore"}, {"lib", "Library"}, {"search", "Search"}, {"gear", ""}};
    boolean navHasNow;
    String[][] navItems() { return mode.equals("video") ? NAV_V : NAV_M; }
    FrameLayout nowPill; ImageView nowArt, nowGlow;
    int navMax() { return nav.getChildCount() - 1 + (navHasNow ? 1 : 0); }
    void nowArt(Bitmap art, int tint) { if (art != null) Net.IO.execute(() -> { int s = Ui.px(56); Bitmap c = Net.rounded(art.copy(Bitmap.Config.ARGB_8888, false), s, s, s / 2f); Bitmap g = Ui.blob(128, (tint & 0x00FFFFFF) | 0xE6000000); Net.MAIN.post(() -> { nowArt.setImageBitmap(c); nowGlow.setImageBitmap(g); }); }); }
    /** while music plays, a "Now playing" pill joins the top bar */
    void navNow() { boolean has = mp != null && mp.active(); if (has != navHasNow) { navHasNow = has; nowPill.setVisibility(has ? View.VISIBLE : View.GONE); if (has) { nowPill.setScaleX(0.6f); nowPill.setScaleY(0.6f); nowPill.animate().scaleX(1f).scaleY(1f).setDuration(260).setInterpolator(SPRING).start(); } if (navI > navMax()) navI = navMax(); navFocus(); }
        if (nowGlow != null) nowGlow.animate().alpha(has && mp.playing() ? 1f : 0.35f).setDuration(300).start(); }
    void build() {
        glowD = new BitmapDrawable(getResources(), Ui.stage(0, true)); getWindow().setBackgroundDrawable(glowD);
        root = new FrameLayout(this); root.setClipChildren(false); setContentView(root);
        LinearLayout brand = new LinearLayout(this); brand.addView(text("adi", 34, Color.WHITE, true, false)); TextView tg = text("@tv:~$", 20, T.faint, false, true); LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(-2, -2); tl.leftMargin = Ui.px(8); brand.addView(tg, tl); place(brand, M, 58);
        nav = new LinearLayout(this); nav.setPadding(Ui.px(5), Ui.px(5), Ui.px(5), Ui.px(5)); nav.setBackground(new Ui.Round(T.glass, Ui.px(33), T.line, Ui.px(1.5f)));
        FrameLayout.LayoutParams nl = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL); nl.topMargin = Ui.px(50); root.addView(nav, nl); buildNav();
        nowPill = new FrameLayout(this); nowPill.setClipChildren(false); nowPill.setVisibility(View.GONE); nowGlow = new ImageView(this); nowPill.addView(nowGlow, new FrameLayout.LayoutParams(Ui.px(110), Ui.px(110), Gravity.CENTER));
        nowArt = new ImageView(this); nowArt.setBackground(new Ui.Round(0xFF1C1D22, Ui.px(28))); nowPill.addView(nowArt, new FrameLayout.LayoutParams(Ui.px(56), Ui.px(56), Gravity.CENTER));
        FrameLayout.LayoutParams npl = new FrameLayout.LayoutParams(Ui.px(110), Ui.px(110), Gravity.END); npl.topMargin = Ui.px(28); npl.rightMargin = Ui.px(M + 96); root.addView(nowPill, npl);
        clock = text("", 29, Color.WHITE, true, false); FrameLayout.LayoutParams cl = new FrameLayout.LayoutParams(-2, -2, Gravity.END); cl.topMargin = Ui.px(62); cl.rightMargin = Ui.px(M); root.addView(clock, cl); tick();
        hero = new LinearLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } }; hero.setOrientation(LinearLayout.VERTICAL); hero.setClipChildren(false);
        kicker = text("", 18, T.acc, true, false); kicker.setLetterSpacing(0.18f); kicker.setSingleLine(); hero.addView(kicker, new LinearLayout.LayoutParams(Ui.px(1000), Ui.px(24)));
        title = text("", 60, Color.WHITE, true, false); title.setMaxLines(2); title.setEllipsize(TextUtils.TruncateAt.END); title.setIncludeFontPadding(true); hero.addView(title, lpm(Ui.px(1000), Ui.px(170), 8));
        meta = text("", 23, T.sub, false, false); meta.setSingleLine(); meta.setEllipsize(TextUtils.TruncateAt.END); hero.addView(meta, lpm(Ui.px(1000), Ui.px(32), 6));
        about = text("", 20, 0xB3FFFFFF, false, false); about.setMaxLines(3); about.setEllipsize(TextUtils.TruncateAt.END); hero.addView(about, lpm(Ui.px(980), -2, 10));
        heroBtns = new LinearLayout(this); heroBtns.setClipChildren(false); hero.addView(heroBtns, lpm(-2, -2, 22));
        FrameLayout.LayoutParams hl = new FrameLayout.LayoutParams(-2, -2); hl.leftMargin = Ui.px(M); hl.topMargin = Ui.px(190); root.addView(hero, hl);
        art = new FrameLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } }; artImg = new ImageView(this); artImg.setScaleType(ImageView.ScaleType.FIT_XY); art.addView(artImg, new FrameLayout.LayoutParams(-1, -1));
        FrameLayout.LayoutParams al = new FrameLayout.LayoutParams(Ui.px(640), Ui.px(360), Gravity.END); al.topMargin = Ui.px(150); al.rightMargin = Ui.px(M); root.addView(art, al);
        rowsBox = new FrameLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } }; rowsBox.setClipChildren(false); rowsBox.setClipToPadding(false);
        column = new LinearLayout(this); column.setOrientation(LinearLayout.VERTICAL); column.setClipChildren(false); column.setClipToPadding(false); column.setPadding(0, Ui.px(590), 0, Ui.px(500));
        rowsBox.addView(column, new FrameLayout.LayoutParams(-1, -2)); root.addView(rowsBox, new FrameLayout.LayoutParams(-1, -1));
        toastV = text("", 20, Color.WHITE, true, false); toastV.setPadding(Ui.px(22), Ui.px(12), Ui.px(24), Ui.px(12)); toastV.setBackground(new Ui.Round(0xF21C1D22, Ui.px(26), T.line, Ui.px(1.5f))); toastV.setAlpha(0f); toastV.setElevation(Ui.px(40));
        FrameLayout.LayoutParams tol = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM); tol.bottomMargin = Ui.px(70); root.addView(toastV, tol);
    }
    void buildNav() { nav.removeAllViews(); for (String[] n : navItems()) nav.addView(pill(n[0], n[1])); if (navI > navMax()) navI = navMax(); navFocus(); }
    TextView text(String s, float size, int color, boolean bold, boolean mono) {
        TextView t = new TextView(this); t.setText(s); t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Ui.px(size)); t.setTextColor(color); t.setIncludeFontPadding(false);
        t.setTypeface(mono ? Typeface.create("monospace", Typeface.NORMAL) : Ui.font(this, bold ? (size >= 40 ? 700 : 600) : 400, size >= 40)); if (!mono && size >= 40) t.setLetterSpacing(-0.025f); return t;
    }
    static LinearLayout.LayoutParams lpm(int w, int h, int top) { LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(w, h); l.topMargin = Ui.px(top); return l; }
    void place(View v, int x, int y) { FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(-2, -2); l.leftMargin = Ui.px(x); l.topMargin = Ui.px(y); root.addView(v, l); }
    LinearLayout pill(String icon, String label) {
        LinearLayout p = new LinearLayout(this); p.setGravity(Gravity.CENTER_VERTICAL); p.setPadding(Ui.px(label.isEmpty() ? 16 : 18), Ui.px(12), Ui.px(label.isEmpty() ? 16 : 20), Ui.px(12));
        ImageView i = new ImageView(this); i.setImageDrawable(new Ui.Icon(icon, T.sub)); LinearLayout.LayoutParams il = new LinearLayout.LayoutParams(Ui.px(20), Ui.px(20)); if (!label.isEmpty()) il.rightMargin = Ui.px(8); p.addView(i, il);
        TextView t = text(label, 21, T.sub, true, false); if (label.isEmpty()) t.setVisibility(View.GONE); p.addView(t); return p;
    }
    /** a white "primary" or glass button, used in page headers */
    LinearLayout button(String icon, String label, boolean primary) {
        LinearLayout p = new LinearLayout(this); p.setGravity(Gravity.CENTER_VERTICAL); p.setPadding(Ui.px(30), Ui.px(17), Ui.px(label.isEmpty() ? 30 : 34), Ui.px(17));
        p.setBackground(primary ? new Ui.Round(Color.WHITE, Ui.px(34)) : new Ui.Round(0x1FFFFFFF, Ui.px(34)));
        ImageView i = new ImageView(this); i.setImageDrawable(new Ui.Icon(icon, primary ? 0xFF0B0C10 : Color.WHITE)); LinearLayout.LayoutParams il = new LinearLayout.LayoutParams(Ui.px(20), Ui.px(20)); if (!label.isEmpty()) il.rightMargin = Ui.px(12); p.addView(i, il);
        if (!label.isEmpty()) p.addView(text(label, 22, primary ? 0xFF0B0C10 : Color.WHITE, true, false)); return p;
    }
    void toast(String s) { toastV.setText(s); toastV.animate().cancel(); toastV.setTranslationY(Ui.px(12)); toastV.animate().alpha(1f).translationY(0).setDuration(200).start(); Net.MAIN.removeCallbacks(toastOff); Net.MAIN.postDelayed(toastOff, 2800); }
    final Runnable toastOff = () -> toastV.animate().alpha(0f).setDuration(260).start();
    void tick() { clock.setText(new SimpleDateFormat("h:mm", Locale.ENGLISH).format(new Date())); Net.MAIN.postDelayed(this::tick, 20000); }
    static String dur(int s) { return s <= 0 ? "" : s >= 3600 ? String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String.format(Locale.ROOT, "%d:%02d", s / 60, s % 60); }
    static String num(long n) { return n >= 10_000_000 ? (n / 1_000_000) + "M" : n >= 1_000_000 ? String.format(Locale.ROOT, "%.1fM", n / 1e6) : n >= 1000 ? (n / 1000) + "K" : n > 0 ? String.valueOf(n) : ""; }
    static String enc(String s) { return Uri.encode(s); }
    JSONArray arr(String k) { try { return new JSONArray(prefs.getString(k, "[]")); } catch (Exception e) { return new JSONArray(); } }
    void put(String k, JSONArray a) { prefs.edit().putString(k, a.toString()).apply(); }
    static List<String> nonEmpty(String... s) { List<String> l = new ArrayList<>(); for (String x : s) if (x != null && !x.isEmpty() && !x.equals("null") && !x.equals("0")) l.add(x); return l; }
    static String fixUrl(String u) { if (u == null || u.isEmpty()) return null; if (u.startsWith("//")) return "https:" + u; return u.replace("https://yt.adi.arpa", "").replace("http://yt.adi.arpa", ""); }

    // ---------------------------------------------------------------- items from the APIs (same shapes the web app uses)
    static boolean isShort(JSONObject v) { return v.optInt("lengthSeconds") > 0 && v.optInt("lengthSeconds") <= 60 || v.optString("title").toLowerCase(Locale.ROOT).contains("#shorts"); }
    static boolean looksMusic(String title, String author) { return java.util.regex.Pattern.compile("official (music )?video|lyric|audio|\\bft\\.|feat\\.|- topic$|vevo|\\bsong\\b|remix", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(title + " " + author).find(); }
    Item video(JSONObject v) {
        Item it = new Item(); it.kind = "video"; it.raw = v; it.id = v.optString("videoId"); it.title = v.optString("title"); it.author = v.optString("author"); it.authorId = v.optString("authorId");
        it.dur = v.optInt("lengthSeconds"); it.img = "/vi/" + it.id + "/mqdefault.jpg"; long vc = v.optLong("viewCount");
        it.sub = TextUtils.join("  ·  ", nonEmpty(it.author, vc > 0 ? num(vc) + " views" : "", v.optString("publishedText"), v.optBoolean("liveNow") ? "LIVE" : "")); return it;
    }
    Item channel(JSONObject c) {
        Item it = new Item(); it.kind = "channel"; it.raw = c; it.id = c.optString("authorId"); it.title = c.optString("author"); JSONArray th = c.optJSONArray("authorThumbnails");
        it.img = th != null && th.length() > 0 ? fixUrl(th.optJSONObject(th.length() - 1).optString("url")) : null; it.sub = c.optLong("subCount") > 0 ? num(c.optLong("subCount")) + " subscribers" : "Channel"; return it;
    }
    Item ypl(JSONObject p) {
        Item it = new Item(); it.kind = "ypl"; it.raw = p; it.id = p.optString("playlistId"); it.title = p.optString("title"); it.author = p.optString("author"); it.sub = p.optInt("videoCount") + " videos";
        JSONArray vs = p.optJSONArray("videos"); String vid = vs != null && vs.length() > 0 ? vs.optJSONObject(0).optString("videoId") : p.optString("playlistThumbnail").replaceAll(".*/vi/([^/]+)/.*", "$1"); it.img = vid.isEmpty() ? null : "/vi/" + vid + "/mqdefault.jpg"; return it;
    }
    static String cover(String id, int size) { return "/nd/rest/getCoverArt?id=" + enc(id) + "&size=" + size; }
    Item song(JSONObject s) {
        Item it = new Item(); it.kind = "song"; it.raw = s; it.id = s.optString("id"); it.title = s.optString("title"); it.author = s.optString("artist"); it.dur = s.optInt("duration");
        it.album = s.optString("album"); it.albumId = s.optString("albumId"); it.artistId = s.optString("artistId"); it.starred = s.has("starred");
        it.img = cover(s.optString("coverArt", it.albumId.isEmpty() ? it.id : it.albumId), 300); it.sub = TextUtils.join("  ·  ", nonEmpty(it.author, it.album)); return it;
    }
    Item ytSong(Item v) { Item it = new Item(); it.kind = "song"; it.id = "yt:" + v.id; it.title = v.title; it.author = v.author; it.authorId = v.authorId; it.dur = v.dur; it.img = "/vi/" + v.id + "/mqdefault.jpg"; it.sub = v.author + "  ·  from YouTube";
        try { it.raw = new JSONObject().put("yt", v.id).put("title", v.title).put("artist", v.author).put("duration", v.dur).put("authorId", v.authorId); } catch (Exception ignored) { } return it; }
    Item fromPlay(JSONObject p) { if (p.has("yt")) { Item v = new Item(); v.id = p.optString("yt"); v.title = p.optString("title"); v.author = p.optString("artist"); v.dur = p.optInt("duration"); v.authorId = p.optString("authorId"); return ytSong(v); } return song(p); }
    Item album(JSONObject a) {
        Item it = new Item(); it.kind = "album"; it.raw = a; it.id = a.optString("id"); it.title = a.optString("name", a.optString("album")); it.author = a.optString("artist"); it.artistId = a.optString("artistId");
        it.img = cover(a.optString("coverArt", it.id), 300); it.sub = TextUtils.join("  ·  ", nonEmpty(it.author, a.optString("year"), a.optInt("songCount") > 0 ? a.optInt("songCount") + " songs" : "")); return it;
    }
    Item artist(JSONObject a) { Item it = new Item(); it.kind = "artist"; it.raw = a; it.id = a.optString("id"); it.title = a.optString("name"); String u = a.optString("artistImageUrl"); it.img = u.startsWith("http") ? u : cover(a.optString("coverArt", "ar-" + it.id), 300);
        it.sub = a.optInt("albumCount") > 0 ? a.optInt("albumCount") + " albums" : "Artist"; return it; }
    Item playlist(JSONObject p) { Item it = new Item(); it.kind = "playlist"; it.raw = p; it.id = p.optString("id"); it.title = p.optString("name"); it.img = cover(p.optString("coverArt", it.id), 300); it.sub = p.optInt("songCount") + " songs"; return it; }
    Item tile(String kind, String title, String sub, int color, Runnable open) { Item it = new Item(); it.kind = kind; it.title = title; it.sub = sub; it.color = color; it.open = open; it.id = kind + ":" + title; return it; }
    Item action(String icon, String title, Runnable open) { Item it = new Item(); it.kind = "btn"; it.img = icon; it.title = title; it.open = open; it.id = "btn:" + title; return it; }
    static int hue(String s) { float[] hsv = {Math.abs(s.hashCode()) % 360, 0.55f, 0.85f}; return Color.HSVToColor(hsv); }
    List<Item> videos(JSONArray a) { List<Item> l = new ArrayList<>(); boolean nm = SB("nomusic", true) && page.equals("home"); for (int i = 0; a != null && i < a.length(); i++) { JSONObject v = a.optJSONObject(i); if (v == null || !"video".equals(v.optString("type", "video")) || isShort(v)) continue; if (nm && looksMusic(v.optString("title"), v.optString("author")) && !v.optBoolean("liveNow")) continue; l.add(video(v)); } return l; }
    static String nd(String method, String q) { return "/nd/rest/" + method + "?f=json&v=1.16.1&c=adi-native" + (q.isEmpty() ? "" : "&" + q); }
    static JSONObject ndj(String method, String q) throws Exception { return new JSONObject(Net.text(nd(method, q))).getJSONObject("subsonic-response"); }
    static JSONArray ndl(JSONObject j, String a, String b) { JSONObject o = j.optJSONObject(a); JSONArray x = o == null ? null : o.optJSONArray(b); return x == null ? new JSONArray() : x; }
    List<Item> songs(JSONArray a) { List<Item> l = new ArrayList<>(); for (int i = 0; i < a.length(); i++) l.add(song(a.optJSONObject(i))); return l; }
    static JSONArray api(String path) throws Exception { String t = Net.text(path); return t.trim().startsWith("[") ? new JSONArray(t) : new JSONArray(); }
    static JSONObject apio(String path) throws Exception { return new JSONObject(Net.text(path)); }

    // ---------------------------------------------------------------- rows
    void clearPage() { rows.clear(); column.removeAllViews(); r = 0; zone = "rows"; focusedTile = null; heroItem = NONE; fixedHero = false; heroBtns.removeAllViews(); about.setText(""); column.setTranslationY(0);
        rowsBox.animate().cancel(); rowsBox.setAlpha(1f); rowsBox.setTranslationY(Ui.px(30)); rowsBox.animate().translationY(0).setDuration(200).setInterpolator(EASE).start(); }
    Row addRow(String id, String t, String cls) { return addRow(id, t, "", cls); }
    Row addRow(String id, String t, String sub, String cls) {
        Row w = new Row(); w.id = id; w.title = t; w.cls = cls; w.sub = sub;
        LinearLayout box = new LinearLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } }; box.setOrientation(LinearLayout.VERTICAL); box.setClipChildren(false); box.setClipToPadding(false); box.setPadding(Ui.px(M), 0, 0, 0);
        LinearLayout head = new LinearLayout(this); head.setBaselineAligned(true); w.titleV = text(t, 30, Color.WHITE, true, false); head.addView(w.titleV); w.subV = text(sub, 19, T.faint, false, false); LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(-2, -2); sl.leftMargin = Ui.px(16); head.addView(w.subV, sl);
        if (!t.isEmpty()) box.addView(head);
        w.track = new LinearLayout(this); w.track.setClipChildren(false); w.track.setClipToPadding(false); w.track.setPadding(Ui.px(cls.equals("b") ? 6 : 0), Ui.px(cls.equals("b") ? 14 : t.isEmpty() ? 6 : 30), 0, Ui.px(cls.equals("b") ? 6 : 20)); if (cls.equals("l")) w.track.setOrientation(LinearLayout.VERTICAL);
        box.addView(w.track, new LinearLayout.LayoutParams(-2, -2));
        column.addView(box, new LinearLayout.LayoutParams(-1, Ui.px(rowH(cls, t.isEmpty())))); w.box = box; rows.add(w); return w;
    }
    static int tileW(String c) { return c.equals("v") ? 400 : c.equals("c") ? 200 : c.equals("t") ? 330 : c.equals("b") ? 0 : 230; }
    static int tileH(String c) { return c.equals("v") ? 225 : c.equals("c") ? 200 : c.equals("t") ? 186 : c.equals("b") ? 0 : 230; }
    static int rowH(String c, boolean noTitle) { int h = c.equals("v") ? 410 : c.equals("c") ? 360 : c.equals("t") ? 330 : c.equals("b") ? 130 : c.equals("l") ? 720 : 400; return noTitle && !c.equals("b") ? h - 50 : h; }
    Row row(String id) { for (Row w : rows) if (w.id.equals(id)) return w; return null; }
    void fill(String id, List<Item> items) { fill(id, items, null, null); }
    void fill(String id, List<Item> items, String newTitle, String sub) {
        Row w = row(id); if (w == null) return;
        if (items.isEmpty()) { int at = rows.indexOf(w); column.removeView(w.box); rows.remove(w); if (at < r || r >= rows.size()) r = Math.max(0, Math.min(rows.size() - 1, at < r ? r - 1 : r)); focusedTile = null; if (!rows.isEmpty()) focus(); else hero(null); return; }
        if (newTitle != null) { w.title = newTitle; w.titleV.setText(newTitle); } if (sub != null) w.subV.setText(sub);
        for (Item it : items) it.ctx = items;
        w.items = new ArrayList<>(items); w.track.removeAllViews();
        if (w.cls.equals("l")) { w.top = 0; drawList(w); }
        else { for (Item it : items) { LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-2, -2); l.rightMargin = Ui.px(w.cls.equals("b") ? 16 : GAP); w.track.addView(w.cls.equals("b") ? btnTile(it) : tile(it, w.cls), l); }
            w.track.setLayoutParams(new LinearLayout.LayoutParams(w.cls.equals("b") ? -2 : Ui.px(items.size() * (tileW(w.cls) + 24 + GAP) + 300), -2)); }
        w.col = Math.min(w.col, items.size() - 1); if (rows.indexOf(w) == r) { focusedTile = null; focus(); }
    }
    View btnTile(Item it) { LinearLayout b = button(it.img, it.title, false); b.setTag(it); return b; }
    /** a tile: the picture baked with its corners (one bitmap), a caption under it */
    View tile(Item it, String cls) {
        int w = Ui.px(tileW(cls)), h = Ui.px(tileH(cls)); float rad = cls.equals("c") ? w / 2f : Ui.px(18);
        LinearLayout col = new LinearLayout(this); col.setOrientation(LinearLayout.VERTICAL); col.setClipChildren(false);
        ImageView f = new ImageView(this); f.setScaleType(ImageView.ScaleType.FIT_XY); col.addView(f, new LinearLayout.LayoutParams(w, h));
        if (it.color != 0) { f.setImageBitmap(colorTile(it, w, h, rad)); }
        else { f.setImageBitmap(blank(w, h, rad)); Net.bitmap(it.img, w, h, (bm) -> { if (bm != null) Net.IO.execute(() -> { Bitmap o = Net.rounded(bm.copy(Bitmap.Config.ARGB_8888, false), w, h, rad); o.prepareToDraw(); if (it.tint == 0) it.tint = Ui.tint(bm); Net.MAIN.post(() -> f.setImageBitmap(o)); }); }); }
        if (it.color != 0) return col;
        TextView cap = text(it.title, 21, 0xFFE5E5EA, true, false); cap.setMaxLines(cls.equals("v") ? 2 : 1); cap.setEllipsize(TextUtils.TruncateAt.END); if (!cls.equals("v")) cap.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(w, -2); cl.topMargin = Ui.px(16); col.addView(cap, cl);
        String s2 = cls.equals("v") ? it.author + (it.dur > 0 ? "  ·  " + dur(it.dur) : "") : cls.equals("c") ? "" : it.kind.equals("artist") || it.kind.equals("playlist") ? it.sub : it.author;
        if (!s2.isEmpty()) { TextView s = text(s2, 17, T.faint, false, false); s.setSingleLine(); s.setEllipsize(TextUtils.TruncateAt.END); if (!cls.equals("v")) s.setGravity(Gravity.CENTER); LinearLayout.LayoutParams l2 = new LinearLayout.LayoutParams(w, -2); l2.topMargin = Ui.px(5); col.addView(s, l2); }
        return col;
    }
    Bitmap colorTile(Item it, int w, int h, float r) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(b); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        int a = it.color, d = Color.rgb(Color.red(a) / 3, Color.green(a) / 3, Color.blue(a) / 3);
        p.setShader(new LinearGradient(0, 0, w, h, a, d, Shader.TileMode.CLAMP)); c.drawRoundRect(new RectF(0, 0, w, h), r, r, p); p.setShader(null);
        p.setColor(Color.WHITE); p.setTypeface(Ui.font(this, 700, true)); p.setTextSize(Ui.px(32)); c.drawText(TextUtils.ellipsize(it.title, new android.text.TextPaint(p), w - Ui.px(48), TextUtils.TruncateAt.END).toString(), Ui.px(24), h - Ui.px(54), p);
        p.setTypeface(Ui.font(this, 400, false)); p.setTextSize(Ui.px(18)); p.setColor(0xCCFFFFFF); c.drawText(it.sub, Ui.px(24), h - Ui.px(24), p); return b;
    }
    final Map<String, Bitmap> BLANK = new HashMap<>();
    Bitmap blank(int w, int h, float r) { String k = w + "x" + h + ":" + r; Bitmap b = BLANK.get(k); if (b == null) { b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); p.setColor(0xFF1C1C21); new Canvas(b).drawRoundRect(new RectF(0, 0, w, h), r, r, p); BLANK.put(k, b); } return b; }
    /** a track list (album, playlist): ten lines, refilled as you move */
    static final int LIST_N = 10;
    void drawList(Row w) {
        LinearLayout t = w.track; if (t.getChildCount() == 0) for (int i = 0; i < LIST_N; i++) {
            LinearLayout line = new LinearLayout(this); line.setGravity(Gravity.CENTER_VERTICAL); line.setPadding(Ui.px(22), 0, Ui.px(26), 0);
            TextView n = text("", 20, T.faint, false, true); line.addView(n, new LinearLayout.LayoutParams(Ui.px(60), -2));
            LinearLayout tx = new LinearLayout(this); tx.setOrientation(LinearLayout.VERTICAL); TextView a = text("", 23, Color.WHITE, true, false); a.setSingleLine(); a.setEllipsize(TextUtils.TruncateAt.END); tx.addView(a);
            TextView b = text("", 17, T.faint, false, false); b.setSingleLine(); b.setEllipsize(TextUtils.TruncateAt.END); tx.addView(b, lpm(-1, -2, 3)); line.addView(tx, new LinearLayout.LayoutParams(0, -2, 1f));
            TextView d = text("", 19, T.faint, false, false); line.addView(d); t.addView(line, new LinearLayout.LayoutParams(Ui.px(1000), Ui.px(64)));
        }
        int sel = zone.equals("rows") && rows.indexOf(w) == r ? w.col : -1; if (w.col < w.top) w.top = w.col; if (w.col >= w.top + LIST_N) w.top = w.col - LIST_N + 1;
        for (int i = 0; i < LIST_N; i++) { LinearLayout line = (LinearLayout) t.getChildAt(i); int k = w.top + i; if (k >= w.items.size()) { line.setVisibility(View.INVISIBLE); continue; } line.setVisibility(View.VISIBLE);
            Item it = w.items.get(k); boolean f = k == sel; line.setBackground(f ? new Ui.Round(Color.WHITE, Ui.px(16)) : null);
            ((TextView) line.getChildAt(0)).setText(String.valueOf(k + 1)); ((TextView) line.getChildAt(0)).setTextColor(f ? 0xFF0B0C10 : T.faint);
            LinearLayout tx = (LinearLayout) line.getChildAt(1); ((TextView) tx.getChildAt(0)).setText(it.title); ((TextView) tx.getChildAt(0)).setTextColor(f ? 0xFF0B0C10 : Color.WHITE);
            ((TextView) tx.getChildAt(1)).setText(it.author + (!it.album.isEmpty() && !it.album.equals(w.title) ? "  ·  " + it.album : "")); ((TextView) tx.getChildAt(1)).setTextColor(f ? 0x990B0C10 : T.faint);
            ((TextView) line.getChildAt(2)).setText(dur(it.dur)); ((TextView) line.getChildAt(2)).setTextColor(f ? 0x990B0C10 : T.faint); }
    }

    /** a row that shows what it had last time at once, then refreshes quietly */
    interface Src { List<Item> get() throws Exception; }
    void load(String key, String rowId, Src src) { load(key, rowId, src, null); }
    void load(String key, String rowId, Src src, java.util.function.Consumer<List<Item>> after) {
        List<Item> cached = CACHE.get(key); if (cached != null) fill(rowId, cached);
        final String pg = pageKey;
        Net.IO.execute(() -> { List<Item> l; try { l = src.get(); } catch (Exception e) { l = null; } final List<Item> fl = l;
            Net.MAIN.post(() -> { if (!pg.equals(pageKey)) return; if (fl == null) { if (cached == null) fill(rowId, new ArrayList<>()); return; } CACHE.put(key, fl); if (cached == null || !sameIds(cached, fl)) fill(rowId, fl); if (after != null) after.accept(fl); }); });
    }
    static boolean sameIds(List<Item> a, List<Item> b) { if (a.size() != b.size()) return false; for (int i = 0; i < a.size(); i++) if (!String.valueOf(a.get(i).id).equals(String.valueOf(b.get(i).id))) return false; return true; }
    final Map<String, List<Item>> CACHE = new HashMap<>(); String pageKey = "";

    // ---------------------------------------------------------------- navigation between pages
    void go(String m, String p) { if (!m.equals(mode)) { mode = m; buildNav(); } history.clear(); show(p, null); }
    /** open a page; back returns to where you were */
    void open(String p, String arg) { final String pm = mode, pp = page, pa = pageArg; final int pr = r, pc = rows.isEmpty() || r >= rows.size() ? 0 : rows.get(r).col; history.push(() -> { if (!pm.equals(mode)) { mode = pm; buildNav(); } show(pp, pa); restoreFocus(pr, pc); }); show(p, arg); }
    void restoreFocus(int pr, int pc) { Net.MAIN.postDelayed(() -> { if (pr < rows.size()) { r = pr; rows.get(r).col = Math.min(pc, Math.max(0, rows.get(r).items.size() - 1)); focusedTile = null; focus(); } }, 60); }
    String pageArg;
    void show(String p, String arg) {
        page = p; pageArg = arg; pageKey = p + "|" + arg + "|" + System.nanoTime(); clearPage(); navFocus();
        switch (p) {
            case "home": if (mode.equals("video")) Pages.videoHome(this); else Pages.musicHome(this); break;
            case "explore": if (mode.equals("video")) Pages.explore(this); else Pages.musicExplore(this); break;
            case "subs": Pages.subs(this); break;
            case "library": if (mode.equals("video")) Pages.library(this); else Pages.musicLibrary(this); break;
            case "topic": Pages.topic(this, arg); break;
            case "channel": Pages.channel(this, arg); break;
            case "ypl": Pages.ytPlaylist(this, arg); break;
            case "album": Pages.album(this, arg); break;
            case "playlist": Pages.ndPlaylist(this, arg); break;
            case "artist": Pages.artist(this, arg); break;
            case "results": Pages.results(this, arg); break;
        }
        if (rows.isEmpty()) hero(null); else focus();
    }
    /** what OK does on a tile */
    void openItem(Item it) {
        switch (it.kind) {
            case "video": vp.play(it, it.ctx, 0, -1); break;
            case "song": { List<Item> q = new ArrayList<>(); int at = 0; for (Item x : it.ctx) if (x.kind.equals("song")) { if (x == it) at = q.size(); q.add(x); } mp.play(q, at, it.from.isEmpty() ? currentRowTitle() : it.from, 0); break; }
            case "channel": open("channel", it.id); break;
            case "ypl": open("ypl", it.id); break;
            case "album": open("album", it.id); break;
            case "playlist": open("playlist", it.id); break;
            case "artist": open("artist", it.id); break;
            default: if (it.open != null) it.open.run();
        }
    }
    String currentRowTitle() { return r < rows.size() ? rows.get(r).title : ""; }

    // ---------------------------------------------------------------- focus and the hero
    final Item NONE = new Item();
    Item cur() { if (r >= rows.size()) return null; Row w = rows.get(r); return w.items.isEmpty() ? null : w.items.get(Math.min(w.col, w.items.size() - 1)); }
    void navFocus() {
        String[][] it = navItems();
        for (int k = 0; k < nav.getChildCount(); k++) { LinearLayout p = (LinearLayout) nav.getChildAt(k); String lab = it[k][1].isEmpty() ? "Settings" : it[k][1]; boolean sel = zone.equals("nav") && k == navI;
            boolean on = lab.equals("Video") && mode.equals("video") || lab.equals("Music") && mode.equals("music") || lab.equals("Home") && page.equals("home") || lab.equals("Explore") && page.equals("explore") || lab.equals("Subscriptions") && page.equals("subs") || lab.equals("Library") && page.equals("library") || lab.equals("Search") && page.equals("results");
            p.setBackground(sel ? new Ui.Round(Color.WHITE, Ui.px(28)) : on ? new Ui.Round(T.glass2, Ui.px(28)) : null); int c = sel ? 0xFF0B0C10 : on ? Color.WHITE : T.sub;
            ((Ui.Icon) ((ImageView) p.getChildAt(0)).getDrawable()).color(c); ((TextView) p.getChildAt(1)).setTextColor(c); }
        if (nowPill != null) { boolean f = zone.equals("nav") && navI == nav.getChildCount(); nowArt.setForeground(f ? new Ui.Ring(Ui.px(28), Color.WHITE, 0) : null); nowPill.animate().scaleX(f ? 1.15f : 1f).scaleY(f ? 1.15f : 1f).setDuration(160).start(); }
    }
    void focus() {
        if (r >= rows.size()) { hero(null); return; }
        Row w = rows.get(r); int y = 0; for (int k = 0; k < r; k++) y += rows.get(k).box.getLayoutParams().height;
        boolean deep = r >= 1 && rows.size() > 1 && (!fixedHero || r >= 2 || w.cls.equals("l")); if (deep) y += Ui.px(590 - 150);
        if (!deep) y = 0;
        for (int k = 0; k < rows.size(); k++) { float a = deep && k < r ? 0f : 1f; View bx = rows.get(k).box; if (bx.getAlpha() != a) bx.animate().alpha(a).setDuration(180).start(); }
        column.animate().translationY(-y).setDuration(220).setInterpolator(EASE).start();
        hero.animate().alpha(deep ? 0f : 1f).setDuration(180).start(); art.animate().alpha(deep ? 0f : 1f).setDuration(180).start();
        View tile = null;
        if (zone.equals("rows") && !w.items.isEmpty() && !w.cls.equals("l")) { View cell = w.track.getChildAt(Math.min(w.col, w.track.getChildCount() - 1)); tile = w.cls.equals("b") ? cell : ((ViewGroup) cell).getChildAt(0); }
        if (focusedTile != null && focusedTile != tile) { unfocusTile(focusedTile); }
        if (tile != null && tile != focusedTile) {
            if (w.cls.equals("b")) { tile.setBackground(new Ui.Round(Color.WHITE, Ui.px(34))); recolor((ViewGroup) tile, 0xFF0B0C10); tile.animate().scaleX(1.06f).scaleY(1.06f).setDuration(160).start(); }
            else { tile.setForeground(new Ui.Ring(w.cls.equals("c") ? tile.getWidth() / 2f : Ui.px(18), Color.WHITE, 0)); tile.animate().scaleX(1.08f).scaleY(1.08f).setDuration(200).setInterpolator(SPRING).start(); }
        }
        focusedTile = tile;
        if (w.cls.equals("l")) drawList(w);
        for (Row o : rows) if (o != w && o.cls.equals("l")) drawList(o);
        View cell = w.items.isEmpty() || w.cls.equals("l") ? null : w.track.getChildAt(w.col);
        if (cell != null) { int view = getResources().getDisplayMetrics().widthPixels - Ui.px(M + 120), sc = w.scroll;
            if (cell.getRight() - sc > view) sc = cell.getRight() - view; if (cell.getLeft() - sc < 0) sc = Math.max(0, cell.getLeft() - Ui.px(40)); if (w.col == 0) sc = 0;
            if (sc != w.scroll) { w.scroll = sc; w.track.animate().translationX(-sc).setDuration(220).setInterpolator(EASE).start(); } }
        if (!fixedHero) hero(cur());
    }
    void unfocusTile(View t) { t.animate().scaleX(1f).scaleY(1f).setDuration(160).start(); if (t.getTag() instanceof Item) { t.setBackground(new Ui.Round(0x1FFFFFFF, Ui.px(34))); recolor((ViewGroup) t, Color.WHITE); } else t.setForeground(null); }
    static void recolor(ViewGroup g, int c) { for (int i = 0; i < g.getChildCount(); i++) { View v = g.getChildAt(i); if (v instanceof TextView) ((TextView) v).setTextColor(c); else if (v instanceof ImageView && ((ImageView) v).getDrawable() instanceof Ui.Icon) ((Ui.Icon) ((ImageView) v).getDrawable()).color(c); } }
    /** a page with its own header (channel, album, artist): the hero becomes the header */
    void header(String kick, String t, String m, String ab, String img, boolean round) {
        fixedHero = true; heroItem = null; kicker.setText(kick.toUpperCase(Locale.ROOT)); title.setText(t); meta.setText(m); about.setText(ab == null ? "" : ab);
        int s = Ui.px(round ? 360 : 360); ((FrameLayout.LayoutParams) art.getLayoutParams()).width = s; art.requestLayout(); artImg.setImageDrawable(null);
        Net.bitmap(img, s, s, (bm) -> { if (bm != null) Net.IO.execute(() -> { Bitmap o = Net.rounded(bm.copy(Bitmap.Config.ARGB_8888, false), s, s, round ? s / 2f : Ui.px(24)); Bitmap st = Ui.stage(Ui.tint(bm), true); Net.MAIN.post(() -> { artImg.setImageBitmap(o); glow(st); }); }); });
    }
    void hero(Item it) {
        if (it != null && it.kind.equals("btn")) it = null; if (fixedHero || it == heroItem) return; heroItem = it; about.setText("");
        if (it == null) { kicker.setText(page.equals("home") ? (mode.equals("video") ? "ADI@TV:~$ WHOAMI" : "ADI@YT:~/MUSIC$ WHOAMI") : ""); title.setText(page.equals("home") ? Pages.greet(this) : ""); meta.setText(page.equals("home") ? Pages.greetSub(this) : ""); artImg.setImageDrawable(null); return; }
        kicker.setText((it.kind.equals("video") ? "VIDEO" : it.kind.equals("channel") ? "CHANNEL" : it.kind.equals("album") ? "ALBUM" : it.kind.equals("playlist") || it.kind.equals("ypl") ? "PLAYLIST" : it.kind.equals("artist") ? "ARTIST" : it.kind.equals("song") ? "SONG" : it.kind.equals("mix") ? "MIX" : "TOPIC") + (it.dur > 0 ? "  ·  " + dur(it.dur) : ""));
        title.setText(it.title); meta.setText(it.sub); title.setAlpha(0.3f);
        if (it.kind.equals("video")) { String d = DESC.get(it.id); if (d != null) about.setText(d); else { Net.MAIN.removeCallbacks(detGo); Net.MAIN.postDelayed(detGo, 350); } } title.animate().alpha(1f).setDuration(180).start();
        if (it.color != 0) { artImg.setImageDrawable(null); glow(Ui.stage(it.color, true)); return; }
        final Item fi = it; boolean sq = !it.kind.equals("video") && !it.kind.equals("ypl"); boolean round = it.kind.equals("channel") || it.kind.equals("artist"); int w = Ui.px(sq ? 360 : 640), h = Ui.px(360);
        ((FrameLayout.LayoutParams) art.getLayoutParams()).width = w; art.requestLayout();
        String big = it.kind.equals("video") ? "/vi/" + it.id + "/hqdefault.jpg" : it.img == null ? null : it.img.replace("size=300", "size=600");
        Net.bitmap(big, w, h, (bm) -> { if (bm != null && heroItem == fi) Net.IO.execute(() -> { Bitmap o = Net.rounded(bm.copy(Bitmap.Config.ARGB_8888, false), w, h, round ? h / 2f : Ui.px(24)); Bitmap st = Ui.stage(Ui.tint(bm), true);
            Net.MAIN.post(() -> { if (heroItem != fi) return; artImg.setImageBitmap(o); glow(st); }); }); });
    }
    final Map<String, String> DESC = new HashMap<>();
    final Runnable detGo = () -> { Item d = heroItem; if (d == null || d == NONE || !"video".equals(d.kind)) return;
        Net.IO.execute(() -> { try { JSONObject j = apio("/api/v1/videos/" + enc(d.id) + "?fields=description,likeCount,genre");
            String s = j.optString("description").replaceAll("https?://\\S+", "").replaceAll("#\\S+", "").replaceAll("\\s+", " ").trim(); long likes = j.optLong("likeCount");
            String txt = TextUtils.join("  ·  ", nonEmpty(likes > 0 ? num(likes) + " likes" : "", j.optString("genre"))) + (s.isEmpty() ? "" : (likes > 0 ? "\n" : "") + s);
            DESC.put(d.id, txt); Net.MAIN.post(() -> { if (heroItem == d) { about.setText(txt); about.setAlpha(0f); about.animate().alpha(1f).setDuration(200).start(); } }); } catch (Exception ignored) { } }); };
    /** the stage light changes colour (window background: drawn by the system, free on this GPU) */
    void glow(Bitmap st) { Net.MAIN.removeCallbacks(glowGo); glowNext = st; Net.MAIN.postDelayed(glowGo, 260); }
    Bitmap glowNext; final Runnable glowGo = () -> { if (glowNext == null) return; android.graphics.drawable.TransitionDrawable t = new android.graphics.drawable.TransitionDrawable(new Drawable[]{glowD, new BitmapDrawable(getResources(), glowNext)});
        t.setCrossFadeEnabled(false); glowD = t.getDrawable(1); getWindow().setBackgroundDrawable(t); t.startTransition(450); glowNext = null; };

    // ---------------------------------------------------------------- keys: OK opens, hold OK (or Menu) for options
    long lastKey, okAt; boolean okLong;
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN || k == KeyEvent.KEYCODE_VOLUME_MUTE || k == KeyEvent.KEYCODE_HOME || k == KeyEvent.KEYCODE_POWER) return super.dispatchKeyEvent(e);
        boolean ok = k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER;
        if (e.getAction() == KeyEvent.ACTION_UP) {
            if (k == KeyEvent.KEYCODE_BACK) back();
            else if (ok && okAt > 0 && !okLong) { okAt = 0; press(); }
            okAt = 0; return true;
        }
        if (ok) { if (e.getRepeatCount() == 0) { okAt = System.currentTimeMillis(); okLong = false; } else if (!okLong && System.currentTimeMillis() - okAt > 500) { okLong = true; longPress(); } return true; }
        if (e.getRepeatCount() > 0 && System.currentTimeMillis() - lastKey < 70) return true; lastKey = System.currentTimeMillis();
        if (k == KeyEvent.KEYCODE_BACK) return true;
        if (sheet.open()) { sheet.key(k); return true; }
        if (vp.open()) { vp.key(k); return true; }
        if (mp.open()) { mp.key(k); return true; }
        if (search.open()) { search.key(k); return true; }
        if (k == KeyEvent.KEYCODE_MENU) { longPress(); return true; }
        if (k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || k == KeyEvent.KEYCODE_MEDIA_NEXT || k == KeyEvent.KEYCODE_MEDIA_PREVIOUS) { mp.media(k); return true; }
        if (zone.equals("nav")) {
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT && navI < navMax()) navI++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && navI > 0) navI--; else if (k == KeyEvent.KEYCODE_DPAD_DOWN && !rows.isEmpty()) zone = "rows";
            navFocus(); focus(); return true;
        }
        if (r < rows.size()) { Row w = rows.get(r);
            boolean list = w.cls.equals("l");
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT && !list && w.col < w.items.size() - 1) w.col++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && !list && w.col > 0) w.col--;
            else if (k == KeyEvent.KEYCODE_DPAD_DOWN) { if (list && w.col < w.items.size() - 1) w.col++; else if (r < rows.size() - 1) r++; }
            else if (k == KeyEvent.KEYCODE_DPAD_UP) { if (list && w.col > 0) w.col--; else if (r > 0) r--; else { zone = "nav"; navI = navIndexOfPage(); navFocus(); } }
            else return true;
        } else if (k == KeyEvent.KEYCODE_DPAD_UP) { zone = "nav"; navFocus(); }
        focus(); return true;
    }
    int navIndexOfPage() { String[][] it = navItems(); for (int i = 0; i < it.length; i++) { String l = it[i][1]; if (l.equals("Home") && page.equals("home") || l.equals("Explore") && page.equals("explore") || l.equals("Subscriptions") && page.equals("subs") || l.equals("Library") && page.equals("library")) return i; } return 2; }
    void press() {
        if (sheet.open()) { sheet.key(KeyEvent.KEYCODE_DPAD_CENTER); return; }
        if (vp.open()) { vp.key(KeyEvent.KEYCODE_DPAD_CENTER); return; }
        if (mp.open()) { mp.key(KeyEvent.KEYCODE_DPAD_CENTER); return; }
        if (search.open()) { search.key(KeyEvent.KEYCODE_DPAD_CENTER); return; }
        if (zone.equals("nav")) { String lab = navI >= nav.getChildCount() ? "Now playing" : navItems()[navI][1]; zone = "rows";
            switch (lab) { case "Video": go("video", "home"); break; case "Music": go("music", "home"); break; case "Home": go(mode, "home"); break; case "Explore": go(mode, "explore"); break;
                case "Subscriptions": go(mode, "subs"); break; case "Library": go(mode, "library"); break; case "Search": search.show(); break; case "Now playing": mp.show(); break; default: sheet.sel = 0; sheet.settings(); }
            return; }
        Item it = cur(); if (it != null) openItem(it);
    }
    void longPress() {
        if (vp.open()) { vp.options(); return; } if (mp.open()) { mp.options(); return; } if (sheet.open() || search.open() || !zone.equals("rows")) return;
        Item it = cur(); if (it != null) sheet.cardOptions(it);
    }
    void back() {
        if (sheet.open()) { sheet.close(); return; } if (vp.open()) { vp.back(); return; } if (mp.open()) { mp.hide(); return; } if (search.open()) { search.close(); return; }
        if (zone.equals("nav")) { zone = "rows"; navFocus(); focus(); return; }
        if (!history.isEmpty()) { history.pop().run(); return; }
        if (r > 0 || (!rows.isEmpty() && rows.get(0).col > 0)) { r = 0; if (!rows.isEmpty()) rows.get(0).col = 0; focus(); return; }
        if (!page.equals("home")) { go(mode, "home"); return; }
        moveTaskToBack(true);
    }

    // ---------------------------------------------------------------- Connect: "Play on TV" links, and commands from the phone
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); handle(i); }
    void handle(Intent i) {
        Uri u = i == null ? null : i.getData(); if (u == null || !"cast".equals(u.getHost())) return; i.setData(null);
        String kind = u.getQueryParameter("kind"), id = u.getQueryParameter("id"); long t = 0; try { t = (long) (Double.parseDouble(u.getQueryParameter("t")) * 1000); } catch (Exception ignored) { }
        android.util.Log.i("adi", "cast " + kind + " " + id + " t=" + t); if (id != null) cast(kind == null ? "video" : kind, id, t);
    }
    void cast(String kind, String id, long st) { sheet.close(); if (search.open()) search.close();
        Net.IO.execute(() -> { try {
            if ("album".equals(kind)) { List<Item> l = songs(ndl(ndj("getAlbum", "id=" + enc(id)), "album", "song")); Net.MAIN.post(() -> { if (!l.isEmpty()) mp.play(l, 0, "from your phone", 0); }); }
            else if ("song".equals(kind) && id.startsWith("nd:")) { Item s = song(ndj("getSong", "id=" + enc(id.substring(3))).getJSONObject("song")); Net.MAIN.post(() -> mp.play(new ArrayList<>(Collections.singletonList(s)), 0, "from your phone", st)); }
            else { Item v = video(apio("/api/v1/videos/" + enc(id) + "?fields=videoId,title,author,authorId,lengthSeconds,viewCount,publishedText,liveNow"));
                Net.MAIN.post(() -> { if ("song".equals(kind)) mp.play(new ArrayList<>(Collections.singletonList(ytSong(v))), 0, "from your phone", st); else vp.play(v, null, st, -1); }); }
        } catch (Exception e) { android.util.Log.w("adi", "cast failed " + e); Net.MAIN.post(() -> toast("Couldn't open that")); } });
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); Connect.report(this); }
    @Override protected void onStop() { super.onStop(); vp.pause(); Connect.report(this); }
    @Override protected void onDestroy() { Connect.stop(); vp.release(); mp.release(); super.onDestroy(); }
}
