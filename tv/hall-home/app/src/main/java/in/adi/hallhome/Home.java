package in.adi.hallhome;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.*;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.media.tv.TvContract;
import android.media.tv.TvInputInfo;
import android.media.tv.TvInputManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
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
import java.util.concurrent.ConcurrentHashMap;

/** hall@tv: the hall TV's home, after the Nava TV design, done the way Apple would: one quiet dark stage whose light
 *  takes the colour of whatever is in focus, a big glossy hero, and rows of real app icons.
 *  Rows: Favourites, Apps, Live TV, Songs, Albums, System. Hold OK (or Menu) on anything for its options:
 *  move, favourite, hide from Home, app info, stop. Everything is native views with tiles baked into single
 *  bitmaps, so the Mali-470 draws one image per tile and the motion stays at 60 fps. Guest account: "hall". */
public class Home extends Activity {
    static final class Item { String kind, id, title, sub = "", img, kicker, desc = ""; List<String> meta = new ArrayList<>(); int no, tone, tint; Runnable open; }
    static final class Row { String id, title, sub = "", empty = ""; String cls; List<Item> items = new ArrayList<>(); int col, scroll; LinearLayout track; TextView subV; View box; }

    int CAP; static final int LIVE_BG = 0xFFF2F2F7; static int SHADOW = 18; static final int ICON = 171, ICON_R = 40, GAP = 33, M = 120; static final float ZOOM = 1f; static int SW = 1920, SH = 1080;
    private final DecelerateInterpolator EASE = new DecelerateInterpolator(1.8f);
    private final OvershootInterpolator SPRING = new OvershootInterpolator(1.15f);
    private Ui.Theme T; private SharedPreferences prefs;
    private FrameLayout root, rowsBox, art; private LinearLayout column, nav, hero, runPill, bOpen, bFav; private ImageView artImg; private Drawable glowD; private boolean glowFront;
    private TextView clock, date, kicker, title, meta, desc, runText, toastV; private Ui.Icon wifiIcon;
    private final List<Row> rows = new ArrayList<>(); private final List<Item> apps = new ArrayList<>(), allApps = new ArrayList<>(); private final List<JSONObject> live = new ArrayList<>();
    private String page = "home", zone = "rows", over; private int r, navI, hb; private boolean deep; private Item heroItem; private View overlay, focusedTile; private long idleAt = System.currentTimeMillis();
    private List<String> running = new ArrayList<>(); private boolean moving; private final Map<View, Float> RAD = new WeakHashMap<>();
    private final Map<String, Bitmap> tiles = new ConcurrentHashMap<>(); private final Map<String, Drawable> icons = new ConcurrentHashMap<>();
    private final Runnable tickR = new Runnable() { public void run() { tick(); Net.MAIN.postDelayed(this, 15000); } };

    // ================================================================ setup
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        DisplayMetrics dm = getResources().getDisplayMetrics(); Ui.S = Math.max(dm.widthPixels, dm.heightPixels) / 1920f * ZOOM; SW = Math.max(dm.widthPixels, dm.heightPixels); SH = Math.min(dm.widthPixels, dm.heightPixels);
        prefs = getSharedPreferences("hall", MODE_PRIVATE);
        Net.DIR = new java.io.File(getCacheDir(), "img"); Net.DIR.mkdirs();
        Connect.start(getApplicationContext());
        try { ((android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerDefaultNetworkCallback(new android.net.ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(android.net.Network n) { Net.MAIN.postDelayed(() -> { if (page.equals("home") && over == null) { loadLive(); loadMusic(); register(); refreshRun(); } tick(); }, 1500); }
            @Override public void onLost(android.net.Network n) { Net.MAIN.post(Home.this::tick); } }); } catch (Exception ignored) { }
        build();
    }

    private void build() {
        Ui.SYS = prefs.getString("dbg", "").contains("sysfont");
        T = new Ui.Theme(true); GLOW.clear(); CAP = 0xFFB8B8C0;   // the hall TV is always dark
        SHADOW = T.dark ? 0 : 18;   // on a black stage a shadow is invisible but still costs a full blend per pixel

        root = new FrameLayout(this); setContentView(root); barSig = ""; focusedTile = null; heroItem = null; sqBlank = null; heroBlank = null; liveBlank = null; HERO.evictAll();
        // the stage: one opaque, tiny, pre-blurred image scaled to the screen; the light in it takes the focused item's colour
        // one opaque layer only: the TV composites a single opaque window in hardware, anything more goes through the GPU.
        // The base is a flat colour (a free clear on the Mali); the light is an opaque image in the top-right corner only,
        // whose left and bottom edges are exactly the base colour, so it melts into the stage with no seam.
        // The light lives in the window background: that is drawn as the window's backdrop and measured free on this TV,
        // where the same image as a view cost a third of every frame. It changes only once the focus settles.
        glowKey = null; glowD = new BitmapDrawable(getResources(), Ui.stage(0, T.dark)); getWindow().setBackgroundDrawable(glowD);
        // top bar
        LinearLayout brand = new LinearLayout(this); brand.setBaselineAligned(true); brand.addView(text("hall", 36, T.fg, true, false));
        TextView tag = text("@tv:~$", 21, T.faint, false, true); LinearLayout.LayoutParams tgl = new LinearLayout.LayoutParams(-2, -2); tgl.leftMargin = Ui.px(8); brand.addView(tag, tgl); place(brand, M, 60, -2, -2);
        nav = new LinearLayout(this); nav.setPadding(Ui.px(5), Ui.px(5), Ui.px(5), Ui.px(5)); nav.setBackground(new Ui.Round(T.glass, Ui.px(33), T.line, Ui.px(1.5f)));
        String[][] NAV = {{"home", "Home"}, {"lib", "Apps"}, {"search", "Search"}, {"set", "Settings"}};
        for (String[] n : NAV) nav.addView(pill(n[0], n[1]));
        FrameLayout.LayoutParams nl = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL); nl.topMargin = Ui.px(51); root.addView(nav, nl);
        LinearLayout status = new LinearLayout(this); status.setGravity(Gravity.CENTER_VERTICAL); status.setBaselineAligned(true);
        runPill = new LinearLayout(this); runPill.setGravity(Gravity.CENTER_VERTICAL); runPill.setPadding(Ui.px(16), Ui.px(9), Ui.px(18), Ui.px(9));
        ImageView ri = new ImageView(this); ri.setImageDrawable(new Ui.Icon("lib", T.sub)); runPill.addView(ri, lp(17, 17, 0, 0, 8, 0));
        runText = text("", 17, T.sub, true, false); runPill.addView(runText); FrameLayout.LayoutParams rpl = new FrameLayout.LayoutParams(-2, -2); rpl.leftMargin = Ui.px(M + 225); rpl.topMargin = Ui.px(62); root.addView(runPill, rpl);
        ImageView wi = new ImageView(this); wifiIcon = new Ui.Icon("wifi", T.sub); wi.setImageDrawable(wifiIcon); status.addView(wi, lp(24, 24, 0, 0, 18, 0));
        date = text("", 21, T.sub, false, false); status.addView(date, lp(-2, -2, 0, 0, 20, 0));
        clock = text("", 29, T.fg, true, false); status.addView(clock);
        FrameLayout.LayoutParams sl = new FrameLayout.LayoutParams(-2, -2, Gravity.END); sl.topMargin = Ui.px(63); sl.rightMargin = Ui.px(M); root.addView(status, sl);
        // hero
        hero = new LinearLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } }; hero.setOrientation(LinearLayout.VERTICAL);
        kicker = text("", 18, T.acc, true, false); kicker.setLetterSpacing(0.18f); kicker.setAllCaps(true); kicker.setSingleLine(); hero.addView(kicker, lp(1000, 24, 0, 0, 0, 0));
        title = text("", 86, T.fg, true, false); title.setMaxLines(1); title.setEllipsize(TextUtils.TruncateAt.END); hero.addView(title, lp(1080, 108, 8, 0, 0, 0));
        meta = text("", 23, T.sub, false, false); meta.setSingleLine(); meta.setEllipsize(TextUtils.TruncateAt.END); hero.addView(meta, lp(1000, 30, 12, 0, 0, 0));
        desc = text("", 23, T.fg & 0xD9FFFFFF, false, false); desc.setMaxLines(1); desc.setEllipsize(TextUtils.TruncateAt.END); hero.addView(desc, lp(1000, 32, 16, 0, 0, 0));
        LinearLayout btns = new LinearLayout(this); bOpen = button("play", "Open", true); bFav = button("star", "Add to favourites", false);
        btns.setClipChildren(false); btns.setClipToPadding(false); hero.setClipChildren(false); hero.setClipToPadding(false); root.setClipChildren(false); btns.addView(bOpen); btns.addView(bFav, lp(-2, -2, 0, 20, 0, 0)); hero.addView(btns, lp(-2, -2, 44, 0, 0, 0));
        place(hero, M, 226, 1100, -2);
        art = new FrameLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } };   // fade without an offscreen layer
        if (SHADOW > 0) { ImageView sh = new ImageView(this); sh.setImageBitmap(Ui.shadowed(Ui.bake(Ui.px(380), Ui.px(380), Ui.px(90), T.dark ? 0xFF15161A : 0xFFFFFFFF, null, null, 0, null, null, null), Ui.px(SHADOW), Ui.px(90), T.dark)); art.addView(sh, new FrameLayout.LayoutParams(-1, -1)); }
        artImg = new ImageView(this); artImg.setScaleType(ImageView.ScaleType.FIT_XY); FrameLayout.LayoutParams ail = new FrameLayout.LayoutParams(-1, -1); ail.setMargins(Ui.px(SHADOW), Ui.px(SHADOW), Ui.px(SHADOW), Ui.px(SHADOW)); art.addView(artImg, ail);
        int az = Ui.px(380 + 2 * SHADOW); FrameLayout.LayoutParams al = new FrameLayout.LayoutParams(az, az, Gravity.END); al.topMargin = Ui.px(171 - SHADOW); al.rightMargin = Ui.px(192 - SHADOW); root.addView(art, al);
        // rows
        rowsBox = new FrameLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } }; rowsBox.setClipChildren(false); rowsBox.setClipToPadding(false);
        column = new LinearLayout(this); column.setOrientation(LinearLayout.VERTICAL); column.setClipChildren(false); column.setClipToPadding(false);
        rowsBox.addView(column, new FrameLayout.LayoutParams(-1, -2));
        column.setPadding(0, Ui.px(636), 0, Ui.px(400)); root.addView(rowsBox, new FrameLayout.LayoutParams(-1, -1));
        toastV = text("", 16, T.fg, true, false); toastV.setPadding(Ui.px(18), Ui.px(10), Ui.px(20), Ui.px(10)); toastV.setBackground(new Ui.Round(T.dark ? 0xF21C1D22 : 0xF7FFFFFF, Ui.px(22), T.line, Ui.px(1.5f)));
        toastV.setCompoundDrawablePadding(Ui.px(10)); toastV.setAlpha(0f); FrameLayout.LayoutParams tl = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL); tl.topMargin = Ui.px(126); root.addView(toastV, tl);
        String dbg = prefs.getString("dbg", "");   // perf experiments over adb: am start ... --es dbg "noglow,noart,nohero,nobg"
        
        if (dbg.contains("noart")) art.setVisibility(View.GONE);
        if (dbg.contains("nohero")) hero.setVisibility(View.GONE);
                if (dbg.contains("norows")) rowsBox.setVisibility(View.GONE);
        tick(); Net.MAIN.removeCallbacks(tickR); Net.MAIN.postDelayed(tickR, 15000);
        loadApps(); go(page.equals("apps") ? "apps" : "home");
    }

    /** Apple-style ambient light: a soft, very blurred wash of the focused art's own colours, fading out on every side */
    private final Map<String, Bitmap> GLOW = new ConcurrentHashMap<>(); private String glowKey;
    private void ambient(int color) { ambientFrom(null, "c" + color, color == 0 ? T.acc : color); }
    private void ambientFrom(Bitmap src, String key, int color) {
        if (key.equals(glowKey)) return; glowKey = key;
        Bitmap g = GLOW.get(key);
        if (g == null) { final boolean dk = T.dark; Net.IO.execute(() -> { Bitmap n = Ui.stage(src != null ? Ui.tint(src) : color, dk); Net.MAIN.post(() -> { if (GLOW.size() > 90) GLOW.clear(); GLOW.put(key, n); if (key.equals(glowKey)) { glowKey = null; ambientFrom(src, key, color); } }); }); return; }
        Net.MAIN.removeCallbacks(glowGo); glowNext = g; Net.MAIN.postDelayed(glowGo, 260);
    }

    private Bitmap glowNext;
    // the light just changes colour (no fade through dark), once the focus has rested for a moment
    private final Runnable glowGo = () -> { if (glowNext == null) return; android.graphics.drawable.TransitionDrawable t = new android.graphics.drawable.TransitionDrawable(new Drawable[]{glowD, new BitmapDrawable(getResources(), glowNext)});
        t.setCrossFadeEnabled(false); glowD = t.getDrawable(1); getWindow().setBackgroundDrawable(t); t.startTransition(450); glowNext = null; };
    // ================================================================ small view helpers
    private TextView text(String s, float size, int color, boolean bold, boolean mono) {
        TextView t = new TextView(this); t.setText(s); t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Ui.px(size)); t.setTextColor(color); t.setIncludeFontPadding(false);
        t.setTypeface(mono ? Typeface.create("monospace", bold ? Typeface.BOLD : Typeface.NORMAL) : Ui.font(this, bold ? (size >= 40 ? 700 : 600) : 400, size >= 40));
        if (!mono && size >= 40) t.setLetterSpacing(-0.025f);
        return t;
    }
    private LinearLayout.LayoutParams lp(int w, int h, int top, int left, int right, int bottom) {
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(w < 0 ? w : Ui.px(w), h < 0 ? h : Ui.px(h)); l.setMargins(Ui.px(left), Ui.px(top), Ui.px(right), Ui.px(bottom)); l.gravity = Gravity.CENTER_VERTICAL; return l;
    }
    private void place(View v, int x, int y, int w, int h) { FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(w < 0 ? w : Ui.px(w), h < 0 ? h : Ui.px(h)); l.leftMargin = Ui.px(x); l.topMargin = Ui.px(y); root.addView(v, l); }
    private static String hex(int c) { return String.format("#%06X", c & 0xFFFFFF); }
    private View pill(String icon, String label) {
        LinearLayout p = new LinearLayout(this); p.setGravity(Gravity.CENTER_VERTICAL); p.setPadding(Ui.px(28), Ui.px(13), Ui.px(30), Ui.px(13));
        ImageView i = new ImageView(this); i.setImageDrawable(new Ui.Icon(icon, T.sub)); p.addView(i, lp(21, 21, 0, 0, 12, 0));
        p.addView(text(label, 23, T.sub, true, false)); return p;
    }
    private LinearLayout button(String icon, String label, boolean primary) {
        LinearLayout p = new LinearLayout(this); p.setGravity(Gravity.CENTER_VERTICAL); p.setPadding(Ui.px(34), Ui.px(19), Ui.px(38), Ui.px(19));
        p.setBackground(primary ? new Ui.Round(T.dark0, Ui.px(40)) : new Ui.Round(T.glass2, Ui.px(40), T.line, Ui.px(1.5f)));
        ImageView i = new ImageView(this); i.setImageDrawable(new Ui.Icon(icon, primary ? T.onDark : T.fg)); p.addView(i, lp(19, 19, 0, 0, 14, 0));
        p.addView(text(label, 24, primary ? T.onDark : T.fg, true, false)); return p;
    }
    private void styleBtn(LinearLayout b, boolean lit) {
        if (Boolean.valueOf(lit).equals(b.getTag(R_LIT))) return; b.setTag(R_LIT, lit);
        b.setBackground(lit ? new Ui.Round(T.dark0, Ui.px(40)) : new Ui.Round(T.glass2, Ui.px(40), T.line, Ui.px(1.5f)));
        ((Ui.Icon) ((ImageView) b.getChildAt(0)).getDrawable()).color(lit ? T.onDark : T.fg); ((TextView) b.getChildAt(1)).setTextColor(lit ? T.onDark : T.fg);
    }
    static final int R_LIT = 0x7f0f0001;
    private void setButton(LinearLayout b, String icon, String label) { if (label.equals(b.getTag())) return; b.setTag(label); boolean lit = Boolean.TRUE.equals(b.getTag(R_LIT)); ((ImageView) b.getChildAt(0)).setImageDrawable(new Ui.Icon(icon, lit ? T.onDark : T.fg)); ((TextView) b.getChildAt(1)).setText(label); }
    private void toast(String s) {
        toastV.setText(s); Ui.Icon ic = new Ui.Icon("check", T.acc); ic.setBounds(0, 0, Ui.px(18), Ui.px(18)); toastV.setCompoundDrawablesRelative(ic, null, null, null);
        toastV.animate().cancel(); toastV.setTranslationY(-Ui.px(10)); toastV.animate().alpha(1f).translationY(0).setDuration(220).setInterpolator(EASE).start();
        Net.MAIN.removeCallbacks(toastOff); Net.MAIN.postDelayed(toastOff, 2600);
    }
    private final Runnable toastOff = () -> toastV.animate().alpha(0f).setDuration(300).start();

    // ================================================================ apps: order, hidden, favourites (cleanyourtv-style)
    private static final List<String> FIRST = Arrays.asList("tv.airtel.xstream.tvapp", "in.startv.hotstar", "com.netflix.ninja", "com.amazon.amazonvideo.livingroom",
            "com.google.android.youtube.tv", "com.sonyliv", "com.graymatrix.did", "com.fancode.tv", "com.apple.atve.androidtv.appletv", "in.adi.tv", "in.adi.hall", "com.spotify.tv.android");
    private static final Map<String, String> DESC = new HashMap<>(), CAT = new HashMap<>();
    static {
        String[][] d = {{"tv.airtel.xstream.tvapp", "Live TV, movies and shows from Airtel", "Movies & TV"}, {"in.startv.hotstar", "Cricket, Disney and Indian TV", "Movies & TV"},
                {"com.netflix.ninja", "Series, films and documentaries", "Movies & TV"}, {"com.amazon.amazonvideo.livingroom", "Movies, series and Amazon Originals", "Movies & TV"},
                {"com.google.android.youtube.tv", "Videos from YouTube", "Video"}, {"com.sonyliv", "Sony TV shows, sport and films", "Movies & TV"}, {"com.graymatrix.did", "ZEE5 shows, films and news", "Movies & TV"},
                {"com.fancode.tv", "Live sport and highlights", "Sports"}, {"com.apple.atve.androidtv.appletv", "Apple TV+ originals", "Movies & TV"}, {"com.spotify.tv.android", "Music and podcasts", "Music"},
                {"in.adi.tv", "adi@yt: music and video from the home server", "Music"}, {"in.adi.hall", "Hindi channels, live", "Live TV"}, {"com.android.vending", "Get apps for this TV", "System"},
                {"com.yablio.sendfilestotv", "Send files from a phone", "System"}};
        for (String[] x : d) { DESC.put(x[0], x[1]); CAT.put(x[0], x[2]); }
    }
    private JSONArray arr(String k) { try { return new JSONArray(prefs.getString(k, "[]")); } catch (Exception e) { return new JSONArray(); } }
    private List<String> list(String k) { JSONArray a = arr(k); List<String> l = new ArrayList<>(); for (int i = 0; i < a.length(); i++) l.add(a.optString(i)); return l; }
    private void save(String k, List<String> l) { prefs.edit().putString(k, new JSONArray(l).toString()).apply(); }

    private void loadApps() {
        allApps.clear(); apps.clear(); PackageManager pm = getPackageManager();
        List<ResolveInfo> l = pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER), 0);
        List<String> order = list("order"), hidden = list("hidden");
        Map<String, Item> by = new HashMap<>();
        for (ResolveInfo ri : l) {
            ActivityInfo ai = ri.activityInfo; if (ai.packageName.equals(getPackageName()) || by.containsKey(ai.packageName)) continue;
            Item it = new Item(); it.kind = "app"; it.id = ai.packageName; it.title = String.valueOf(ri.loadLabel(pm)); it.kicker = CAT.containsKey(it.id) ? CAT.get(it.id) : "App";
            it.meta.add(it.id.startsWith("in.adi") ? "Home server" : "Installed"); it.desc = DESC.containsKey(it.id) ? DESC.get(it.id) : "Open " + it.title + " on this TV";
            final Item fi = it; it.open = () -> launchApp(fi); by.put(it.id, it);
        }
        List<String> seq = new ArrayList<>(order);
        for (String p : FIRST) if (!seq.contains(p)) seq.add(p);
        List<String> rest = new ArrayList<>(by.keySet()); rest.sort((a, b) -> by.get(a).title.compareToIgnoreCase(by.get(b).title)); for (String p : rest) if (!seq.contains(p)) seq.add(p);
        for (String p : seq) { Item it = by.get(p); if (it == null) continue; allApps.add(it); if (!hidden.contains(p)) apps.add(it); }
        final List<String> pk = new ArrayList<>(); for (Item x : allApps) pk.add(x.id);
        Net.IO.execute(() -> { for (String p : pk) { try { Item x = by.get(p); x.tint = Ui.tint(iconTile(p, 200, 46)); Bitmap big = iconTile(p, 380, 90); if (!GLOW.containsKey("app:" + p)) GLOW.put("app:" + p, Ui.stage(Ui.tint(big), T.dark));  } catch (Exception ignored) { } } });
    }
    static final Set<String> FIT_ICONS = new HashSet<>(Arrays.asList("com.android.vending"));
    static final Set<String> ZOOM_ICONS = new HashSet<>(Arrays.asList("com.sonyliv"));
    private Drawable appIcon(String pkg) {
        Drawable d = icons.get(pkg); if (d != null) return d;
        try {
            PackageManager pm = getPackageManager(); android.content.pm.ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            if (ai.icon != 0) d = pm.getResourcesForApplication(ai).getDrawableForDensity(ai.icon, DisplayMetrics.DENSITY_XXXHIGH, null);
            if (d == null) d = pm.getApplicationIcon(pkg);
        } catch (Exception e) { d = new Ui.Icon("app", T.sub); }
        icons.put(pkg, d); return d;
    }
    /** full-bleed app icon, padding trimmed, baked once per size */
    private Bitmap iconTile(String pkg, int design, int radius) {
        String k = pkg + "@" + design; Bitmap b = tiles.get(k);
        if (b == null) { b = FIT_ICONS.contains(pkg) ? Ui.fitIcon(appIcon(pkg), Ui.px(design), Ui.px(radius)) : Ui.bakeIcon(appIcon(pkg), Ui.px(design), Ui.px(radius), false, ZOOM_ICONS.contains(pkg)); tiles.put(k, b); }
        return b;
    }
    private int tintOf(Item it) { if (it.tint != 0) return it.tint; if (it.kind.equals("app")) { it.tint = Ui.tint(iconTile(it.id, 200, 46)); return it.tint; } if (it.kind.equals("live")) return Ui.PASTEL[Math.abs(it.tone) % Ui.PASTEL.length][0]; return T.acc; }

    private boolean isFav(Item it) { return it != null && list("favs").contains(it.kind + ":" + it.id); }
    private void toggleFav(Item it) {
        if (it == null) return; List<String> f = list("favs"); String k = it.kind + ":" + it.id; boolean had = f.remove(k);
        if (!had) { f.add(0, k); prefs.edit().putString("fav." + k, favJson(it)).apply(); }
        save("favs", f); toast(had ? "“" + it.title + "” removed from favourites" : "“" + it.title + "” added to favourites — it’s first in the row now");
        if (page.equals("home")) refill("favs"); heroButtons(it);
    }
    private String favJson(Item it) { try { return new JSONObject().put("kind", it.kind).put("id", it.id).put("title", it.title).put("sub", it.sub).put("img", it.img == null ? "" : it.img).put("no", it.no).toString(); } catch (Exception e) { return "{}"; } }
    private List<Item> favItems() {
        List<Item> l = new ArrayList<>();
        for (String k : list("favs")) {
            try {
                JSONObject o = new JSONObject(prefs.getString("fav." + k, "{}")); String kind = o.optString("kind"), id = o.optString("id");
                if (kind.equals("app")) { for (Item a : allApps) if (a.id.equals(id)) l.add(a); continue; }
                Item it = new Item(); it.kind = kind; it.id = id; it.title = o.optString("title"); it.sub = o.optString("sub"); it.img = o.optString("img"); it.no = o.optInt("no");
                if (kind.equals("live")) { it.kicker = "Live TV"; it.tone = Math.max(0, it.no - 1); final int ch = it.tone; it.open = () -> openLive(ch); it.desc = "Live channel"; }
                else if (kind.equals("song")) { it.kicker = "Music · song"; it.meta.add(it.sub); it.open = () -> adi("song", "nd:" + id); }
                else { it.kicker = "Music · album"; it.meta.add(it.sub); it.open = () -> adi("album", id); }
                l.add(it);
            } catch (Exception ignored) { }
        }
        return l;
    }

    // ================================================================ pages and rows
    private void go(String p) {
        page = p; r = 0; zone = "rows"; moving = false; rowMoving = false; rows.clear(); column.removeAllViews(); focusedTile = null; column.setTranslationY(0); hero.setAlpha(1f); art.setAlpha(1f);
        rowsBox.setAlpha(0f); rowsBox.setTranslationY(Ui.px(40)); rowsBox.animate().alpha(1f).translationY(0).setDuration(420).setInterpolator(EASE).start();
        if (p.equals("home")) {
            List<String> order = list("rowOrder"); for (String id : ROWS) if (!order.contains(id)) order.add(id);
            for (String id : order) { if (id.equals("favs") && list("favs").isEmpty()) continue; String[] d = rowDef(id); if (d != null) addRow(id, d[0], d[1]); }
            refill("favs"); fill("apps", apps, apps.size() + " on Home"); loadLive(); loadMusic(); fill("sys", system(), "");
            register();
        } else {
            if (p.equals("chans")) {
                Map<String, List<Item>> by = new LinkedHashMap<>(); for (String c : new String[]{"News", "Sports", "Entertainment", "Music", "Movies", "Kids", "Others"}) by.put(c, new ArrayList<>());
                for (JSONObject o : liveAll) { String c = o.optString("k", "Others"); if (!by.containsKey(c)) c = "Others"; Item it = new Item(); it.kind = "pick"; it.id = o.optString("u"); it.title = o.optString("n"); it.img = o.optString("l");
                    it.no = 0; it.tone = by.get(c).size(); it.kicker = "Choose channels  \u00B7  " + c; it.desc = chosen(it.title) ? "On your Live TV row  \u00B7  OK removes it" : "OK adds it to the end of your Live TV row"; final Item fi = it; it.open = () -> toggleChan(fi); by.get(c).add(it); }
                for (Map.Entry<String, List<Item>> e : by.entrySet()) if (!e.getValue().isEmpty()) { String id = "pick:" + e.getKey(); addRow(id, e.getKey(), "live"); fill(id, e.getValue(), e.getValue().size() + " live now"); }
                focus(); return;
            }
            Map<String, List<Item>> cats = new LinkedHashMap<>();
            for (String c : new String[]{"Movies & TV", "Video", "Sports", "Live TV", "Music", "App", "System"}) cats.put(c, new ArrayList<>());
            for (Item a : allApps) { String c = a.kicker; if (!cats.containsKey(c)) c = "App"; cats.get(c).add(a); }
            for (Map.Entry<String, List<Item>> e : cats.entrySet()) if (!e.getValue().isEmpty()) { String id = "cat:" + e.getKey(); addRow(id, e.getKey().equals("App") ? "More apps" : e.getKey(), "app"); fill(id, e.getValue(), e.getValue().size() + " apps"); }
            toast("OK opens an app  ·  hold OK to add it to the Home screen");
        }
        focus();
    }
    static final String[] ROWS = {"favs", "apps", "live", "songs", "albums", "sys"};
    private static String[] rowDef(String id) {
        switch (id) { case "favs": return new String[]{"Favourites", "app"}; case "apps": return new String[]{"Apps", "app"}; case "live": return new String[]{"Live TV", "live"};
            case "songs": return new String[]{"Songs", "sq"}; case "albums": return new String[]{"Albums", "sq"}; case "sys": return new String[]{"System", "sys"}; default: return null; }
    }
    private void refill(String id) {
        if (!page.equals("home")) return;
        List<Item> f = favItems(); Row w = row("favs");
        if (w == null && !f.isEmpty()) { go("home"); return; }
        if (w != null) { if (f.isEmpty()) { go("home"); return; } fill("favs", f, f.size() + " saved"); }
    }
    private Row addRow(String id, String t, String cls) {
        Row w = new Row(); w.id = id; w.title = t; w.cls = cls;
        LinearLayout box = new LinearLayout(this) { @Override public boolean hasOverlappingRendering() { return false; } }; box.setOrientation(LinearLayout.VERTICAL); box.setClipChildren(false); box.setClipToPadding(false); box.setPadding(Ui.px(M), 0, 0, 0);
        LinearLayout head = new LinearLayout(this); head.setBaselineAligned(true);
        head.addView(text(t, 31, T.fg, true, false)); w.subV = text("", 20, T.faint, false, false); LinearLayout.LayoutParams svl = new LinearLayout.LayoutParams(-2, -2); svl.leftMargin = Ui.px(16); head.addView(w.subV, svl);
        box.addView(head);
        w.track = new LinearLayout(this); w.track.setClipChildren(false); w.track.setClipToPadding(false); w.track.setPadding(0, Ui.px(38), 0, Ui.px(20));
        box.addView(w.track, new LinearLayout.LayoutParams(-2, -2));
        int h = cls.equals("app") ? 342 : cls.equals("live") ? 320 : cls.equals("sys") ? 300 : 372;
        column.addView(box, new LinearLayout.LayoutParams(-1, Ui.px(h)));
        w.box = box; rows.add(w); return w;
    }
    private Row row(String id) { for (Row w : rows) if (w.id.equals(id)) return w; return null; }
    private int tileW(String cls) { return cls.equals("app") ? ICON : cls.equals("live") ? 300 : cls.equals("sys") ? 130 : 190; }
    private int tileH(String cls) { return cls.equals("app") ? ICON : cls.equals("live") ? 169 : cls.equals("sys") ? 130 : 190; }
    private void fill(String id, List<Item> items, String sub) {
        Row w = row(id); if (w == null) return;
        w.items = new ArrayList<>(items); w.subV.setText(sub == null ? "" : sub); w.track.removeAllViews();
        if (items.isEmpty() && !w.empty.isEmpty()) w.track.addView(text(w.empty, 18, T.faint, false, false), lp(-2, -2, 30, 0, 0, 0));
        for (Item it : items) w.track.addView(tile(it, w), lp(-2, -2, 0, 0, GAP, 0));
        w.track.setLayoutParams(new LinearLayout.LayoutParams(items.isEmpty() ? -2 : Ui.px(items.size() * (tileW(w.cls) + 24 + GAP) + 200), -2));
        w.col = Math.min(w.col, Math.max(0, items.size() - 1));
        if (rows.indexOf(w) == r) { focusedTile = null; focus(); }
    }
    /** a tile is one baked bitmap (shadow included) plus its caption */
    private View tile(Item it, Row row) {
        String cls = row.cls; int w = tileW(cls), h = tileH(cls), m = Ui.px(SHADOW);
        final float rad = Ui.px(cls.equals("app") ? ICON_R : cls.equals("sys") ? 34 : 24); final int pw = Ui.px(w), ph = Ui.px(h);
        LinearLayout col = new LinearLayout(this); col.setOrientation(LinearLayout.VERTICAL); col.setGravity(Gravity.CENTER_HORIZONTAL); col.setClipChildren(false);
        ImageView f = new ImageView(this); f.setScaleType(ImageView.ScaleType.FIT_XY);
        if (cls.equals("app")) {
            Bitmap ic = iconTile(it.id, w, ICON_R);
            f.setImageBitmap(Ui.shadowed(ic, m, rad, T.dark));
            if (row.id.startsWith("cat:") && list("hidden").contains(it.id)) f.setAlpha(0.38f);
        } else if (cls.equals("sys")) {
            f.setImageBitmap(Ui.shadowed(Ui.bake(pw, ph, rad, T.dark ? 0xFF1E1F25 : 0xFFFFFFFF, null, new Ui.Icon(it.img, T.fg), 0.36f, null, null, null), m, rad, T.dark));
        } else if (it.kind.equals("chpick")) {
            f.setImageBitmap(Ui.shadowed(Ui.bake(pw, ph, rad, T.dark ? 0xFF1E1F25 : 0xFFFFFFFF, null, new Ui.Icon("plus", T.fg), 0.3f, null, null, null), m, rad, T.dark));
        } else if (cls.equals("live")) {
            final boolean pick = it.kind.equals("pick"), on = pick && chosen(it.title);
            final int[] g = Ui.PASTEL[Math.abs(it.tone) % Ui.PASTEL.length]; final String no = String.valueOf(it.no), name = it.title;
            if (pick) { if (liveBlank == null) liveBlank = Ui.bake(pw, ph, rad, LIVE_BG, null, null, 0.56f, null, null, null); f.setImageBitmap(liveBlank);
                Net.IO.execute(() -> { Bitmap b0 = Ui.badge(Ui.bake(pw, ph, rad, LIVE_BG, null, null, 0.56f, null, null, name), on, T.acc); b0.prepareToDraw(); Net.MAIN.post(() -> { if (f.getDrawable() instanceof BitmapDrawable && ((BitmapDrawable) f.getDrawable()).getBitmap() == liveBlank) f.setImageBitmap(b0); }); }); }
            else f.setImageBitmap(Ui.bake(pw, ph, rad, LIVE_BG, null, null, 0.56f, null, no, name));
            Net.bitmap(it.img, Ui.px(170), Ui.px(90), (bm) -> { if (bm != null) Net.IO.execute(() -> { Bitmap b1 = Ui.bake(pw, ph, rad, Ui.lightArt(bm) ? 0xFF26272D : LIVE_BG, null, null, 0.56f, bm, pick ? null : no, null); Bitmap o = Ui.shadowed(pick ? Ui.badge(b1, on, T.acc) : b1, m, rad, T.dark); o.prepareToDraw(); Net.MAIN.post(() -> f.setImageBitmap(o)); }); });
        } else {
            if (sqBlank == null) sqBlank = Ui.shadowed(Ui.bake(pw, ph, rad, T.dark ? 0xFF1C1D22 : 0xFFF2F2F6, null, new Ui.Icon("music", T.faint), 0.3f, null, null, null), m, rad, T.dark); f.setImageBitmap(sqBlank);
            Net.bitmap(it.img, pw, ph, (bm) -> { if (bm != null) Net.IO.execute(() -> { Bitmap o = Ui.shadowed(Net.rounded(bm.copy(Bitmap.Config.ARGB_8888, false), pw, ph, rad), m, rad, T.dark); o.prepareToDraw(); if (it.tint == 0) it.tint = Ui.tint(bm); Net.MAIN.post(() -> f.setImageBitmap(o)); }); });
        }
        RAD.put(f, rad);
        LinearLayout.LayoutParams fl = new LinearLayout.LayoutParams(pw + 2 * m, ph + 2 * m); fl.setMargins(-m, -m, -m, -m); col.addView(f, fl);
        TextView cap = text(it.title, 22, CAP, true, false); cap.setSingleLine(); cap.setEllipsize(TextUtils.TruncateAt.END); cap.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(Ui.px(w + 24), -2); cl.topMargin = Ui.px(24); col.addView(cap, cl);
        if (prefs.getString("dbg", "").contains("nocap")) cap.setVisibility(View.INVISIBLE);
        if (cls.equals("sq") && !it.sub.isEmpty()) { TextView s2 = text(it.sub, 17, T.faint, false, false); s2.setSingleLine(); s2.setEllipsize(TextUtils.TruncateAt.END); s2.setGravity(Gravity.CENTER); col.addView(s2, new LinearLayout.LayoutParams(Ui.px(w + 24), -2)); ((LinearLayout.LayoutParams) s2.getLayoutParams()).topMargin = Ui.px(4); }
        return col;
    }

    // ================================================================ data
    private void loadLive() {
        if (!liveAll.isEmpty() && System.currentTimeMillis() - liveAt < 600_000) { fillLive(); return; }
        Net.IO.execute(() -> {
            try {
                JSONArray all = new JSONArray(Net.text("/adi/hall/tv/live-all.json")), def = new JSONArray(Net.text("/adi/hall/tv/live.json"));
                Net.MAIN.post(() -> {
                    liveAll.clear(); for (int k = 0; k < all.length(); k++) liveAll.add(all.optJSONObject(k));
                    JSONArray mine = arr("chans"); JSONArray use = mine.length() > 0 ? mine : def;
                    // keep the family's choice, but always with today's best stream for each channel (HD first, fresh links, fallbacks)
                    Map<String, JSONObject> fresh = new HashMap<>(); for (JSONObject o : liveAll) fresh.put(nkey(o.optString("n")), o);
                    live.clear(); Set<String> seen = new HashSet<>();
                    for (int k = 0; k < use.length(); k++) { JSONObject o = use.optJSONObject(k); String nk = nkey(o.optString("n")); if (!seen.add(nk)) continue; JSONObject f = fresh.get(nk); if (f != null) live.add(f); }   // only channels still in today's Hindi list
                    if (mine.length() > 0 && !prefs.getBoolean("chv2", false)) {   // once: the English news channels come back after the Hindi-only day
                        for (int k = 0; k < def.length(); k++) { JSONObject o = def.optJSONObject(k); if (!chosen(o.optString("n"))) live.add(o); } prefs.edit().putBoolean("chv2", true).apply(); }
                    if (mine.length() > 0) saveChans();
                    liveAt = System.currentTimeMillis(); fillLive();
                });
            } catch (Exception e) { Net.MAIN.post(() -> { Row w = row("live"); if (w != null) w.empty = "Waiting for the network  \u00B7  the channels appear as soon as Wi-Fi is back"; fill("live", new ArrayList<>(), online() ? "server not answering" : "no network"); }); }
        });
    }
    private final List<JSONObject> liveAll = new ArrayList<>();
    private static String nkey(String n) { return n.toLowerCase(Locale.ROOT).trim().replaceAll("\\s+hd$", "").replaceAll("[^a-z0-9]", ""); }
    private void fillLive() {
        List<Item> l = new ArrayList<>(); for (int k = 0; k < live.size(); k++) l.add(liveItem(k));
        Item add = new Item(); add.kind = "chpick"; add.id = "chpick"; add.title = "Choose channels"; add.kicker = "Live TV"; add.img = "plus";
        add.desc = "Pick any of the " + liveAll.size() + " channels that are live right now, in your order"; add.tint = T.acc; add.open = () -> go("chans"); l.add(add);
        fill("live", l, live.size() + " channels  \u00B7  hold OK to move");
    }
    private void saveChans() { JSONArray a = new JSONArray(); for (JSONObject o : live) a.put(o); prefs.edit().putString("chans", a.toString()).apply(); }
    private boolean chosen(String name) { for (JSONObject o : live) if (o.optString("n").equals(name)) return true; return false; }
    private void toggleChan(Item it) {
        JSONObject c = null; for (JSONObject o : liveAll) if (o.optString("n").equals(it.title)) c = o; if (c == null) return;
        boolean had = false; for (int k = live.size() - 1; k >= 0; k--) if (live.get(k).optString("n").equals(it.title)) { live.remove(k); had = true; }
        if (!had) live.add(c); saveChans();
        toast(had ? "\u201C" + it.title + "\u201D removed from Live TV" : "\u201C" + it.title + "\u201D added  \u00B7  it\u2019s channel " + live.size());
        if (page.equals("chans")) { Row w = rows.get(r); int at = w.items.indexOf(it); if (at >= 0) { it.desc = had ? "OK adds it to the end of your Live TV row" : "On your Live TV row  \u00B7  OK removes it";
            if (focusedTile != null) rest(focusedTile); focusedTile = null; w.track.removeViewAt(at); w.track.addView(tile(it, w), at, lp(-2, -2, 0, 0, GAP, 0)); } heroItem = null; focus(); }
    }
    private Item liveItem(int k) {
        JSONObject c = live.get(k); Item it = new Item(); it.kind = "live"; it.id = c.optString("u"); it.no = k + 1; it.tone = k; it.title = c.optString("n"); it.img = c.optString("l");
        it.kicker = "Live TV  ·  " + c.optString("k", "Others"); it.meta.add("Channel " + (k + 1)); it.meta.add(c.optString("k", "")); it.desc = "Watch live in Hindi. Up and down change channel, OK shows the list.";
        final int ch = k; it.open = () -> openLive(ch); return it;
    }
    private void openLiveObj(JSONObject o) { JSONArray a = new JSONArray(); for (JSONObject x : live) a.put(x); final String list = a.toString();
        splashGeneric(T.acc, null, o.optString("n"), "Live TV", () -> Connect.launch(this, new Intent().setClassName("in.adi.hall", "in.adi.hall.MainActivity").putExtra("list", list).putExtra("play", o.toString()))); }
    private void openLive(int ch) { JSONArray a = new JSONArray(); for (JSONObject o : live) a.put(o); final String list = a.toString();
        splashGeneric(Ui.PASTEL[Math.abs(ch) % Ui.PASTEL.length][0], null, ch < live.size() ? live.get(ch).optString("n") : "Live TV", "Live TV", () -> Connect.launch(this, new Intent().setClassName("in.adi.hall", "in.adi.hall.MainActivity").putExtra("ch", ch).putExtra("list", list))); }
    private List<Item> songsC, albumsC; private long musicAt, liveAt;
    private void loadMusic() {
        if (songsC != null && !songsC.isEmpty() && System.currentTimeMillis() - musicAt < 600_000) { fill("songs", songsC, "plays in adi@tv"); fill("albums", albumsC, "your library and Octo"); return; }
        Net.IO.execute(() -> {
            List<Item> songs = new ArrayList<>(), albums = new ArrayList<>(); Set<String> seen = new HashSet<>();
            try { JSONArray s = new JSONObject(Net.text(Music.nd("getRandomSongs", "size=24"))).getJSONObject("subsonic-response").getJSONObject("randomSongs").optJSONArray("song");
                for (int k = 0; s != null && k < s.length(); k++) songs.add(songItem(s.getJSONObject(k))); } catch (Exception ignored) { }
            for (String t : new String[]{"recent", "newest", "random"}) {
                try { JSONArray a = new JSONObject(Net.text(Music.nd("getAlbumList2", "type=" + t + "&size=12"))).getJSONObject("subsonic-response").getJSONObject("albumList2").optJSONArray("album");
                    for (int k = 0; a != null && k < a.length(); k++) { JSONObject al = a.getJSONObject(k); if (seen.add(al.optString("id"))) albums.add(albumItem(al)); } } catch (Exception ignored) { }
            }
            Net.MAIN.post(() -> { boolean off = songs.isEmpty() && !online(); for (String rid : new String[]{"songs", "albums"}) { Row w = row(rid); if (w != null) w.empty = off ? "Waiting for the network" : ""; } if (!songs.isEmpty()) { songsC = songs; albumsC = new ArrayList<>(albums.subList(0, Math.min(albums.size(), 24))); musicAt = System.currentTimeMillis(); } fill("songs", songs, off ? "no network" : "plays in adi@tv"); fill("albums", albums.subList(0, Math.min(albums.size(), 24)), "your library and Octo"); });
        });
    }
    private Item songItem(JSONObject s) {
        Item it = new Item(); it.kind = "song"; it.id = s.optString("id"); it.title = s.optString("title"); it.sub = s.optString("artist");
        it.img = Music.nd("getCoverArt", "id=" + s.optString("coverArt", s.optString("albumId")) + "&size=300"); it.kicker = "Music · song";
        it.meta.add(it.sub); it.meta.add(s.optString("album")); if (s.has("duration")) it.meta.add((s.optInt("duration") / 60) + ":" + String.format(Locale.ROOT, "%02d", s.optInt("duration") % 60));
        it.desc = "Plays in adi@tv"; it.open = () -> adi("song", "nd:" + it.id); return it;
    }
    private Item albumItem(JSONObject a) {
        Item it = new Item(); it.kind = "album"; it.id = a.optString("id"); it.title = a.optString("name", a.optString("album")); it.sub = a.optString("artist");
        it.img = Music.nd("getCoverArt", "id=" + a.optString("coverArt", it.id) + "&size=300"); it.kicker = "Music · album";
        it.meta.add(it.sub); if (a.has("year")) it.meta.add(a.optString("year")); if (a.has("songCount")) it.meta.add(a.optInt("songCount") + " songs");
        it.desc = "Opens in adi@tv and plays from the top"; it.open = () -> adi("album", it.id); return it;
    }
    private List<Item> system() {
        Object[][] s = {{"gear", "Settings", "Picture, sound, network and apps", (Runnable) () -> Connect.launch(this, new Intent(Settings.ACTION_SETTINGS))},
                {"wifi", "Wi-Fi", "Networks", (Runnable) () -> Connect.launch(this, new Intent(Settings.ACTION_WIFI_SETTINGS))},
                {"input", "Inputs", "HDMI and AV", (Runnable) this::openInputs},
                {"lib", "Apps", "Show, hide and arrange apps", (Runnable) () -> go("apps")},
                {"phone", "Phone remote", "192.168.1.90:8780", (Runnable) () -> { openPanel(); pf = 2; drawPanel(); }},
                {"clock", "Screensaver", "Clock on the stage", (Runnable) this::saver},
                {"power", "Sleep", "Turn the TV off", (Runnable) this::sleepTv}};
        List<Item> l = new ArrayList<>();
        for (Object[] x : s) { Item it = new Item(); it.kind = "sys"; it.id = (String) x[1]; it.title = (String) x[1]; it.img = (String) x[0]; it.kicker = "System"; it.desc = (String) x[2]; it.open = (Runnable) x[3]; it.tint = T.acc; l.add(it); }
        return l;
    }
    private void sleepTv() {
        toast("Going to sleep");
        Net.IO.execute(() -> { try { java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("http://192.168.1.90:8780/key").openConnection();
            c.setRequestMethod("POST"); c.setDoOutput(true); c.setConnectTimeout(3000); c.setReadTimeout(5000); c.setRequestProperty("Content-Type", "application/json");
            c.getOutputStream().write("{\"key\":\"power\"}".getBytes()); int code = c.getResponseCode(); c.disconnect(); if (code != 200) throw new Exception("" + code);
        } catch (Exception e) { Net.MAIN.post(() -> toast("Could not reach the home server  \u00B7  use the remote\u2019s power key")); } });
    }
    private void adi(String kind, String id) {
        Connect.launch(this, new Intent(Intent.ACTION_VIEW, Uri.parse("aditv://cast?kind=" + kind + "&id=" + Uri.encode(id) + "&t=0&n=" + System.currentTimeMillis())).setPackage("in.adi.tv"));
    }
    private void register() { Net.IO.execute(() -> { try { Net.fetch("/store/home?port=8790&name=Hall%20TV"); } catch (Exception ignored) { } }); }

    // ================================================================ focus, hero, page scroll
    private Item cur() { if (r >= rows.size()) return null; Row w = rows.get(r); return w.items.isEmpty() ? null : w.items.get(Math.min(w.col, w.items.size() - 1)); }
    private float rad(View v) { Float x = RAD.get(v); return x == null ? Ui.px(30) : x; }
    private String barSig = "";
    private void focus() {
        String sig = zone + navI + page + running.size() + hb; if (!sig.equals(barSig)) { barSig = sig; bar(); }
        focusRows();
    }
    private void bar() {
        for (int k = 0; k < nav.getChildCount(); k++) {
            LinearLayout p = (LinearLayout) nav.getChildAt(k); boolean sel = zone.equals("nav") && k == navI, onPage = (k == 0 && page.equals("home")) || (k == 1 && page.equals("apps"));
            p.setBackground(sel ? new Ui.Round(T.dark0, Ui.px(28)) : onPage ? new Ui.Round(T.glass2, Ui.px(28)) : null);
            int c = sel ? T.onDark : onPage ? T.fg : T.sub; ((Ui.Icon) ((ImageView) p.getChildAt(0)).getDrawable()).color(c); ((TextView) p.getChildAt(1)).setTextColor(c);
        }
        boolean rf = zone.equals("nav") && navI == 4;
        runPill.setBackground(new Ui.Round(rf ? T.dark0 : T.glass, Ui.px(24), rf ? 0 : T.line, Ui.px(1.5f)));
        int rc = rf ? T.onDark : running.isEmpty() ? T.sub : (T.dark ? 0xFFFF8FB1 : 0xFFC2185B); runText.setTextColor(rc); ((Ui.Icon) ((ImageView) runPill.getChildAt(0)).getDrawable()).color(rc);
        boolean inHero = zone.equals("hero"); styleBtn(bOpen, inHero ? hb == 0 : true); styleBtn(bFav, inHero && hb == 1);
        bOpen.animate().scaleX(inHero && hb == 0 ? 1.06f : 1f).scaleY(inHero && hb == 0 ? 1.06f : 1f).setDuration(180).start(); bFav.animate().scaleX(inHero && hb == 1 ? 1.06f : 1f).scaleY(inHero && hb == 1 ? 1.06f : 1f).setDuration(180).start();
    }
    private void focusRows() {
        if (r < rows.size()) {
            Row w = rows.get(r);
            // the page moves as one: the first two rows keep the hero, lower rows slide the stage up (Nava)
            int firstRows = page.equals("home") && rows.size() > 1 && rows.get(0).id.equals("favs") ? 2 : 1, y = 0;
            deep = r >= firstRows;
            if (deep) { for (int k = 0; k < r; k++) y += rows.get(k).box.getLayoutParams().height; y += Ui.px(636 - 150); }
            else for (int k = 0; k < r; k++) y += rows.get(k).box.getLayoutParams().height;
            if (prefs.getString("dbg", "").contains("onerow")) for (int k = 0; k < rows.size(); k++) rows.get(k).box.setVisibility(k == r ? View.VISIBLE : View.INVISIBLE);
            for (int k = 0; k < rows.size(); k++) { float a = deep && k < r ? 0f : 1f; View bx = rows.get(k).box; if (bx.getAlpha() != a) bx.animate().alpha(a).setDuration(200).start(); }
            cull(-y); column.animate().translationY(-y).setDuration(320).setInterpolator(EASE).withEndAction(() -> cull(column.getTranslationY())).start();
            hero.animate().alpha(deep ? 0f : 1f).translationY(deep ? -Ui.px(30) : 0).setDuration(260).start(); art.animate().alpha(deep ? 0f : 1f).setDuration(260).start();
            View tile = w.items.isEmpty() ? null : ((ViewGroup) w.track.getChildAt(w.col)).getChildAt(0);
            if (focusedTile != null && (focusedTile != tile || !zone.equals("rows"))) { rest(focusedTile); focusedTile = null; }
            if (tile != null && zone.equals("rows") && focusedTile != tile) {
                tile.setForeground(moving ? new Ui.Ring(rad(tile), 0xFFFFB020, Ui.px(SHADOW)) : null);
                tile.animate().scaleX(1.12f).scaleY(1.12f).translationY(-Ui.px(4)).setDuration(280).setInterpolator(SPRING).start();
                ViewGroup cg = (ViewGroup) tile.getParent(); TextView cp = (TextView) cg.getChildAt(1); cp.setTextColor(T.fg); cp.animate().translationY(Ui.px(10)).setDuration(280).setInterpolator(SPRING).start();
                if (cg.getChildCount() > 2) cg.getChildAt(2).animate().translationY(Ui.px(10)).setDuration(280).setInterpolator(SPRING).start();
                focusedTile = tile;
            }
            View cell = w.items.isEmpty() ? null : w.track.getChildAt(w.col);
            if (cell != null) {
                int view = SW - Ui.px(M + 100), edge = Ui.px(70), sc = w.scroll;
                if (cell.getRight() - sc > view) sc = cell.getRight() - view + edge;
                if (cell.getLeft() - sc < 0) sc = Math.max(0, cell.getLeft() - edge);
                if (w.col == 0) sc = 0;
                if (sc != w.scroll) { w.scroll = sc; w.track.animate().translationX(-sc).setDuration(300).setInterpolator(EASE).start(); }
            }
        }
        hero(cur());
    }
    /** rows that are off the screen (before and after the slide) are not drawn at all: the Mali pays for every view it is handed */
    private void cull(float target) {
        float now = column.getTranslationY(); int top = column.getPaddingTop();
        for (Row w : rows) { int h = w.box.getLayoutParams().height; boolean on = false;
            for (float t : new float[]{now, target}) { float a = top + t, b = a + h; if (b > -40 && a < SH + 40) on = true; }
            int v = on ? View.VISIBLE : View.INVISIBLE; if (w.box.getVisibility() != v) w.box.setVisibility(v); top += h; }
    }
    private void rest(View t) {
        t.animate().scaleX(1f).scaleY(1f).translationY(0).setDuration(220).setInterpolator(EASE).start(); t.setForeground(null);
        ViewGroup cg = (ViewGroup) t.getParent(); TextView cp = (TextView) cg.getChildAt(1); cp.setTextColor(CAP); cp.animate().translationY(0).setDuration(220).start();
        if (cg.getChildCount() > 2) cg.getChildAt(2).animate().translationY(0).setDuration(220).start();
    }
    private void hero(Item it) {
        if (it == heroItem) { heroButtons(it); return; }
        heroItem = it;
        if (it == null) { kicker.setText("hall@tv"); title.setText("Welcome home"); meta.setText(""); desc.setText(""); art.setVisibility(View.INVISIBLE); heroButtons(null); return; }
        kicker.setText((page.equals("apps") && it.kind.equals("app") ? it.kicker + "  ·  " + (list("hidden").contains(it.id) ? "not on Home" : "on Home") : it.kicker).toUpperCase(Locale.ROOT));
        title.setText(it.title); meta.setText(TextUtils.join("  ·  ", nonEmpty(it.meta))); desc.setText(it.desc);
        View hb0 = title; hb0.setTranslationX(Ui.px(16)); hb0.setAlpha(0.2f); hb0.animate().translationX(0).alpha(1f).setDuration(260).setInterpolator(EASE).start();
        if (!prefs.getString("dbg", "").contains("noart")) art.setVisibility(View.VISIBLE); heroArt(it);
        art.animate().cancel(); art.setAlpha(art.getAlpha() > 0.5f ? 0.55f : art.getAlpha()); art.setScaleX(0.95f); art.setScaleY(0.95f);
        if (deep) art.setAlpha(0f); else art.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(340).setInterpolator(SPRING).start();
        if (it.kind.equals("sys") || it.kind.equals("chpick")) ambient(T.acc); heroButtons(it);
    }
    private final android.util.LruCache<String, Bitmap> HERO = new android.util.LruCache<String, Bitmap>(14 << 20) { @Override protected int sizeOf(String k, Bitmap b) { return b.getByteCount(); } };
    private Bitmap heroBlank, sqBlank, liveBlank;
    /** the hero's big art: cached, and baked on the IO thread so a key press never waits for it */
    private void heroArt(Item it) {
        final int s = Ui.px(380); final float rr = Ui.px(90); final String key = it.kind + ":" + it.id;
        if (it.kind.equals("app")) { Bitmap b = tiles.get(it.id + "@380"); if (b != null) { artImg.setImageBitmap(b); ambientFrom(b, key, 0); return; } }
        Bitmap hit = HERO.get(key); if (hit != null) { artImg.setImageBitmap(hit); if (!it.kind.equals("sys")) ambientFrom(hit, key, 0); return; }
        if (heroBlank == null) heroBlank = Ui.bake(s, s, rr, T.dark ? 0xFF1C1D22 : 0xFFF2F2F6, null, new Ui.Icon("music", T.faint), 0.3f, null, null, null);
        artImg.setImageBitmap(heroBlank);
        final Item fi = it;
        java.util.function.Consumer<Bitmap> put = (b) -> { if (b == null) return; b.prepareToDraw(); Net.MAIN.post(() -> { HERO.put(key, b); if (heroItem == fi) { artImg.setImageBitmap(b); if (!fi.kind.equals("sys")) ambientFrom(b, key, 0); } }); };
        if (it.kind.equals("app")) Net.IO.execute(() -> put.accept(iconTile(fi.id, 380, 90)));
        else if (it.kind.equals("sys") || it.kind.equals("chpick")) Net.IO.execute(() -> put.accept(Ui.bake(s, s, rr, T.dark ? 0xFF1E1F25 : 0xFFFFFFFF, null, new Ui.Icon(fi.img, T.fg), 0.4f, null, null, null)));
        else if (it.kind.equals("live") || it.kind.equals("pick")) { int[] g = Ui.PASTEL[Math.abs(it.tone) % Ui.PASTEL.length];
            Net.bitmap(it.img, Ui.px(260), Ui.px(160), (bm) -> Net.IO.execute(() -> put.accept(Ui.bake(s, s, rr, Ui.lightArt(bm) ? 0xFF26272D : LIVE_BG, null, null, 0.6f, bm, null, bm == null ? fi.title : null)))); }
        else Net.bitmap(it.img == null ? null : it.img.replace("size=300", "size=600"), s, s, (bm) -> { if (bm != null) Net.IO.execute(() -> put.accept(Net.rounded(bm.copy(Bitmap.Config.ARGB_8888, false), s, s, rr))); });
    }
    private static List<String> nonEmpty(List<String> l) { List<String> o = new ArrayList<>(); for (String s : l) if (s != null && !s.isEmpty() && !s.equals("null")) o.add(s); return o; }
    private void heroButtons(Item it) {
        String verb = it == null || it.kind.equals("app") || it.kind.equals("sys") ? "Open" : it.kind.equals("live") ? "Watch live" : "Play";
        if (page.equals("apps") && it != null && it.kind.equals("app")) { setButton(bOpen, "play", "Open"); boolean h = list("hidden").contains(it.id); setButton(bFav, h ? "plus" : "check", h ? "Add to Home screen" : "On Home screen"); return; }
        if (it != null && it.kind.equals("pick")) { boolean on = chosen(it.title); setButton(bOpen, on ? "check" : "plus", on ? "On Live TV" : "Add to Live TV"); setButton(bFav, "chev", "Back to Home"); return; }
        setButton(bOpen, "play", verb);
        setButton(bFav, isFav(it) ? "starF" : "star", isFav(it) ? "In favourites" : "Add to favourites");
    }

    // ================================================================ keys (OK = open, hold OK or Menu = options)
    private long lastKey, okDown; private boolean longDone;
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN || k == KeyEvent.KEYCODE_VOLUME_MUTE || k == KeyEvent.KEYCODE_POWER) return super.dispatchKeyEvent(e);
        boolean ok = k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER;
        if (e.getAction() == KeyEvent.ACTION_UP) {
            if (k == KeyEvent.KEYCODE_BACK) back();
            else if (ok && !longDone && okDown > 0) { okDown = 0; press(); }
            okDown = 0; return true;
        }
        idleAt = System.currentTimeMillis();
        if ("saver".equals(over)) { closeOverlay(); return true; }
        if ("splash".equals(over)) return true;
        if (ok) {
            if (e.getRepeatCount() == 0) { okDown = System.currentTimeMillis(); longDone = false; return true; }
            if (!longDone && System.currentTimeMillis() - okDown > 450 && over == null && zone.equals("rows") && !moving) { longDone = true; openMenu(); }
            return true;
        }
        if (e.getRepeatCount() > 0 && System.currentTimeMillis() - lastKey < 110) return true; lastKey = System.currentTimeMillis();
        if (k == KeyEvent.KEYCODE_SETTINGS) { if ("panel".equals(over)) closeOverlay(); else openPanel(); return true; }
        if (k == KeyEvent.KEYCODE_MENU) { if (over == null && zone.equals("rows")) openMenu(); else if ("menu".equals(over)) closeOverlay(); return true; }
        if (k == KeyEvent.KEYCODE_BACK) return true;
        if (over != null) { overlayKey(k); return true; }
        if (rowMoving) { rowMoveKey(k); return true; }
        if (moving) { moveKey(k); return true; }
        if (zone.equals("rows") && r < rows.size()) {
            Row w = rows.get(r);
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT && w.col < w.items.size() - 1) w.col++;
            else if (k == KeyEvent.KEYCODE_DPAD_LEFT && w.col > 0) w.col--;
            else if (k == KeyEvent.KEYCODE_DPAD_DOWN && r < rows.size() - 1) r++;
            else if (k == KeyEvent.KEYCODE_DPAD_UP) { if (r > 0) r--; else { zone = "hero"; hb = 0; } }
            else return true;
        } else if (zone.equals("hero")) {
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT) hb = 1; else if (k == KeyEvent.KEYCODE_DPAD_LEFT) hb = 0; else if (k == KeyEvent.KEYCODE_DPAD_DOWN) zone = "rows";
            else if (k == KeyEvent.KEYCODE_DPAD_UP) { zone = "nav"; navI = page.equals("apps") ? 1 : 0; }
        } else if (zone.equals("nav")) {
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT) { if (navI == 4) navI = 0; else if (navI < 3) navI++; } else if (k == KeyEvent.KEYCODE_DPAD_LEFT) { if (navI == 0) navI = 4; else if (navI > 0 && navI < 4) navI--; } else if (k == KeyEvent.KEYCODE_DPAD_DOWN) zone = "hero";
        }
        focus(); return true;
    }
    /** a short OK press */
    private void press() {
        if (over != null) { overlayKey(KeyEvent.KEYCODE_DPAD_CENTER); return; }
        if (rowMoving) { endRowMove(); return; }
        if (moving) { moveKey(KeyEvent.KEYCODE_DPAD_CENTER); return; }
        Item it = cur();
        if (zone.equals("rows")) {
            if (it != null && it.kind.equals("pick")) { toggleChan(it); return; }
            if (it != null && it.open != null) it.open.run();
        } else if (zone.equals("hero")) {
            if (page.equals("apps") && it != null && it.kind.equals("app")) { if (hb == 0) it.open.run(); else toggleHome(it); return; }
            if (hb == 0) { if (it != null && it.open != null) it.open.run(); } else if (it != null && it.kind.equals("pick")) go("home"); else toggleFav(it);
        } else if (zone.equals("nav")) { if (navI == 0) go("home"); else if (navI == 1) go("apps"); else if (navI == 2) openSearch(); else if (navI == 3) openPanel(); else openRunning(); }
    }
    private void back() {
        idleAt = System.currentTimeMillis(); if ("splash".equals(over)) return;
        if (over != null) { closeOverlay(); return; }
        if (rowMoving) { endRowMove(); return; }
        if (moving) { endMove(); return; }
        if (!zone.equals("rows")) { zone = "rows"; focus(); return; }
        if (!page.equals("home")) { go("home"); return; }
        if (r > 0 || (!rows.isEmpty() && rows.get(0).col > 0)) { r = 0; rows.get(0).col = 0; focus(); }
    }

    // ================================================================ app options, move, hide (from cleanyourtv)
    private int msel; private LinearLayout menuBox; private final List<Object[]> menu = new ArrayList<>();
    private void openMenu() {
        Item it = cur(); if (it == null) return; if (it.kind.equals("sys") || it.kind.equals("chpick")) { if (page.equals("home")) { menu.clear(); menu.add(new Object[]{"lib", "Move this row", (Runnable) this::startRowMove}); showMenu(it); } return; }
        menu.clear(); boolean app = it.kind.equals("app"), hidden = app && list("hidden").contains(it.id);
        menu.add(new Object[]{app ? "chev" : "play", app ? "Open" : "Play", (Runnable) () -> it.open.run()});
        String rid = rows.get(r).id;
        if (it.kind.equals("pick")) { menu.clear(); menu.add(new Object[]{"plus", chosen(it.title) ? "Remove from Live TV" : "Add to Live TV", (Runnable) () -> toggleChan(it)}); showMenu(it); return; }
        if (page.equals("home") && (rid.equals("apps") || rid.equals("favs") || rid.equals("live")) || page.equals("apps") && app) menu.add(new Object[]{"chev", "Move", (Runnable) this::startMove});
        if (page.equals("home")) menu.add(new Object[]{"lib", "Move this row", (Runnable) this::startRowMove});
        if (it.kind.equals("live")) menu.add(new Object[]{"power", "Remove from Live TV", (Runnable) () -> { for (int k = live.size() - 1; k >= 0; k--) if (live.get(k).optString("n").equals(it.title)) live.remove(k); saveChans(); fillLive(); toast("Removed " + it.title); }});
        menu.add(new Object[]{isFav(it) ? "starF" : "star", isFav(it) ? "Remove from favourites" : "Add to favourites", (Runnable) () -> toggleFav(it)});
        if (app) {
            menu.add(new Object[]{hidden ? "plus" : "home", hidden ? "Add to Home screen" : "Remove from Home screen", (Runnable) () -> toggleHome(it)});
            menu.add(new Object[]{"gear", "App info", (Runnable) () -> Connect.launch(this, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + it.id)))});
            menu.add(new Object[]{"power", "Stop app", (Runnable) () -> { stopApps(Collections.singletonList(it.id)); toast("Stopped " + it.title); }});
        }
        showMenu(it);
    }
    private void showMenu(Item it) {
        over = "menu"; FrameLayout f = ovl(); f.setBackgroundColor(T.dark ? 0x66000000 : 0x2214151A); msel = 0;
        menuBox = new LinearLayout(this); menuBox.setOrientation(LinearLayout.VERTICAL); menuBox.setPadding(Ui.px(12), Ui.px(18), Ui.px(12), Ui.px(12));
        menuBox.setBackground(new Ui.Round(T.dark ? 0xF71C1D22 : 0xF7FFFFFF, Ui.px(30), T.line, Ui.px(1.5f))); menuBox.setElevation(Ui.px(24));
        FrameLayout.LayoutParams ml = new FrameLayout.LayoutParams(Ui.px(460), -2, Gravity.CENTER); f.addView(menuBox, ml);
        menuBox.setAlpha(0f); menuBox.setScaleX(0.94f); menuBox.setScaleY(0.94f); menuBox.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(200).setInterpolator(SPRING).start();
        drawMenu(it);
    }
    private boolean rowMoving;
    private void startRowMove() { closeOverlay(); rowMoving = true; moving = true; focusedTile = null; rows.get(r).box.animate().scaleX(0.97f).scaleY(0.97f).alpha(0.85f).setDuration(160).start(); toast("Up / Down to move the row  \u00B7  OK to drop"); }
    private void rowMoveKey(int k) {
        if (k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN) {
            int to = r + (k == KeyEvent.KEYCODE_DPAD_DOWN ? 1 : -1); if (to < 0 || to >= rows.size()) return;
            Collections.swap(rows, r, to); View a = column.getChildAt(r); column.removeViewAt(r); column.addView(a, to); r = to; focus();
        } else if (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER) endRowMove();
    }
    private void endRowMove() {
        rowMoving = false; moving = false; rows.get(r).box.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(160).start();
        List<String> o = new ArrayList<>(); for (Row w : rows) o.add(w.id); for (String id : ROWS) if (!o.contains(id)) o.add(id); save("rowOrder", o); toast("Saved the new row order"); focusedTile = null; focus();
    }
    private void drawMenu(Item it) {
        menuBox.removeAllViews();
        LinearLayout head = new LinearLayout(this); head.setGravity(Gravity.CENTER_VERTICAL); head.setPadding(Ui.px(12), 0, 0, Ui.px(12));
        if (it.kind.equals("app")) { ImageView ic = new ImageView(this); ic.setImageBitmap(iconTile(it.id, 56, 14)); head.addView(ic, lp(56, 56, 0, 0, 16, 0)); }
        LinearLayout ht = new LinearLayout(this); ht.setOrientation(LinearLayout.VERTICAL); TextView mt = text(it.title, 22, T.fg, true, false); mt.setSingleLine(); mt.setEllipsize(TextUtils.TruncateAt.END); ht.addView(mt, new LinearLayout.LayoutParams(-1, -2)); ht.addView(text(it.kicker, 14, T.faint, false, false), lp(-2, -2, 4, 0, 0, 0)); head.addView(ht, new LinearLayout.LayoutParams(0, -2, 1f));
        menuBox.addView(head);
        for (int k = 0; k < menu.size(); k++) {
            Object[] o = menu.get(k); boolean f = k == msel;
            LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(Ui.px(18), Ui.px(13), Ui.px(18), Ui.px(13));
            if (f) row.setBackground(new Ui.Round(T.acc, Ui.px(18)));
            ImageView ic = new ImageView(this); ic.setImageDrawable(new Ui.Icon((String) o[0], f ? Color.WHITE : T.sub)); row.addView(ic, lp(20, 20, 0, 0, 16, 0));
            row.addView(text((String) o[1], 19, f ? Color.WHITE : T.fg, f, false)); menuBox.addView(row, lp(-1, -2, 2, 0, 0, 0));
        }
    }
    private Item moveItem;
    private void startMove() { closeOverlay(); rowMoving = false; moving = true; moveItem = cur(); focusedTile = null; focus(); toast("Left / Right to move  ·  OK to drop"); }
    private void moveKey(int k) {
        Row w = rows.get(r);
        if (k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT) {
            int to = w.col + (k == KeyEvent.KEYCODE_DPAD_RIGHT ? 1 : -1); if (to < 0 || to >= w.items.size() || w.items.get(to).kind.equals("chpick")) return;
            Collections.swap(w.items, w.col, to); View a = w.track.getChildAt(w.col); ViewGroup.LayoutParams lpa = a.getLayoutParams(); w.track.removeViewAt(w.col); w.track.addView(a, to, lpa); w.col = to; focusedTile = null; focus();
        } else if (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER) endMove();
    }
    private void endMove() {
        moving = false; Row w = rows.get(r);
        if (w.id.equals("live")) { List<JSONObject> n = new ArrayList<>(); for (Item i : w.items) for (JSONObject o : live) if (o.optString("n").equals(i.title) && !n.contains(o)) n.add(o);
            live.clear(); live.addAll(n); saveChans(); fillLive(); toast("Saved the channel order"); focusedTile = null; focus(); return; }
        if (w.id.equals("favs")) { List<String> f = new ArrayList<>(); for (Item i : w.items) f.add(i.kind + ":" + i.id); save("favs", f); toast("Saved the new order"); focusedTile = null; focus(); return; }
        // the new order of this row, then everything else in its old order
        List<String> order = new ArrayList<>(); for (Item i : w.items) order.add(i.id); for (Item i : allApps) if (!order.contains(i.id)) order.add(i.id);
        save("order", order); loadApps(); toast("Saved the new order"); focusedTile = null; focus();
    }
    private void toggleHome(Item it) {
        List<String> h = list("hidden"); boolean was = h.remove(it.id); if (!was) h.add(it.id); save("hidden", h); loadApps();
        toast(was ? "“" + it.title + "” is on Home" : "“" + it.title + "” is hidden from Home  ·  it’s still in Apps");
        if (page.equals("apps")) {   // update the tile where it is; an app joining Home lights up
            Row w = rows.get(r); View col = w.track.getChildAt(w.col); View img = col == null ? null : ((ViewGroup) col).getChildAt(0);
            if (img != null) { img.animate().cancel(); img.setAlpha(was ? 0.38f : 1f);
                if (was) { img.setAlpha(1f); img.setForeground(new Ui.Ring(rad(img), 0xFFFFFFFF, 0)); img.animate().scaleX(1.28f).scaleY(1.28f).setDuration(220).setInterpolator(SPRING).withEndAction(() -> { img.animate().scaleX(1.12f).scaleY(1.12f).setDuration(380).start(); Net.MAIN.postDelayed(() -> img.setForeground(null), 900); }).start(); }
                else img.animate().alpha(0.38f).setDuration(250).start(); }
            heroItem = null; focus(); }
        else { fill("apps", apps, apps.size() + " on Home"); }
    }

    // ================================================================ launch: the tile grows into the app's colour, full screen
    private void launchApp(Item it) { Bitmap ic = iconTile(it.id, 200, 46); splashGeneric(tintOf(it), ic, it.title, it.kicker, () -> { Intent i = getPackageManager().getLeanbackLaunchIntentForPackage(it.id); if (i == null) i = getPackageManager().getLaunchIntentForPackage(it.id); if (i != null) Connect.launch(this, i); }); }
    private void splashGeneric(int c, Bitmap ic, String name, String sub, Runnable go) {
        if (over != null) closeOverlay();
        FrameLayout f = new FrameLayout(this); root.addView(f, new FrameLayout.LayoutParams(-1, -1)); overlay = f; over = "splash";
        float hsv[] = new float[3]; Color.colorToHSV(c, hsv); hsv[1] = Math.min(hsv[1], 0.7f); hsv[2] = Math.min(Math.max(hsv[2], 0.45f), 0.85f); int base = Color.HSVToColor(hsv);
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{blend(base, 0xFFFFFFFF, 0.18f), base, blend(base, 0xFF000000, 0.35f)});
        View bg = new View(this); bg.setBackground(g); f.addView(bg, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setGravity(Gravity.CENTER_HORIZONTAL);
        if (ic != null) { ImageView iv = new ImageView(this); iv.setImageBitmap(Ui.shadowed(ic, Ui.px(20), Ui.px(46), true)); box.addView(iv, new LinearLayout.LayoutParams(Ui.px(240), Ui.px(240))); }
        box.addView(text(name, 50, Color.WHITE, true, false), lp(-2, -2, ic == null ? 0 : 20, 0, 0, 0));
        box.addView(text(sub, 18, 0xCCFFFFFF, false, false), lp(-2, -2, 10, 0, 0, 0));
        ProgressBar pb = new ProgressBar(this); pb.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(0xCCFFFFFF)); box.addView(pb, lp(34, 34, 34, 0, 0, 0));
        box.addView(text("Press Home on the remote to come back", 14, 0x99FFFFFF, false, false), lp(-2, -2, 26, 0, 0, 0));
        f.addView(box, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        // grow from the focused tile to the whole screen
        View from = focusedTile; float sx = 0.3f, sy = 0.3f, tx = 0, ty = 0;
        if (from != null) { int[] a0 = new int[2]; from.getLocationOnScreen(a0); float cw = from.getWidth() * from.getScaleX(), chh = from.getHeight() * from.getScaleY();
            sx = Math.max(0.08f, (cw - 2 * Ui.px(SHADOW)) / root.getWidth()); sy = Math.max(0.08f, (chh - 2 * Ui.px(SHADOW)) / root.getHeight());
            tx = a0[0] + cw / 2f - root.getWidth() / 2f; ty = a0[1] + chh / 2f - root.getHeight() / 2f; }
        bg.setScaleX(sx); bg.setScaleY(sy); bg.setTranslationX(tx); bg.setTranslationY(ty); box.setAlpha(0f); box.setScaleX(0.9f); box.setScaleY(0.9f);
        bg.animate().scaleX(1f).scaleY(1f).translationX(0).translationY(0).setDuration(360).setInterpolator(EASE).start();
        box.animate().alpha(1f).scaleX(1f).scaleY(1f).setStartDelay(160).setDuration(260).setInterpolator(EASE).start();
        Net.MAIN.postDelayed(go, 560);
    }
    private static int blend(int a, int b, float t) { return Color.rgb((int) (Color.red(a) + (Color.red(b) - Color.red(a)) * t), (int) (Color.green(a) + (Color.green(b) - Color.green(a)) * t), (int) (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t)); }

    // ================================================================ overlays
    private FrameLayout ovl() { FrameLayout f = new FrameLayout(this); f.setBackgroundColor(T.dark ? 0x99000000 : 0x3314151A); root.addView(f, new FrameLayout.LayoutParams(-1, -1)); overlay = f; f.setAlpha(0f); f.animate().alpha(1f).setDuration(180).start(); return f; }
    private void closeOverlay() { if (overlay != null) { final View o = overlay; o.animate().alpha(0f).setDuration(140).withEndAction(() -> root.removeView(o)).start(); } overlay = null; over = null; focus(); }
    private void overlayKey(int k) {
        boolean ok = k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER;
        if ("menu".equals(over)) {
            Item it = cur();
            if (k == KeyEvent.KEYCODE_DPAD_DOWN && msel < menu.size() - 1) msel++; else if (k == KeyEvent.KEYCODE_DPAD_UP && msel > 0) msel--;
            else if (ok) { Runnable go = (Runnable) menu.get(msel)[2]; boolean mv = "Move".equals(menu.get(msel)[1]); if (!mv) closeOverlay(); go.run(); return; }
            if (it != null) drawMenu(it);
        } else if ("search".equals(over)) searchKey(k);
        else if ("panel".equals(over)) panelKey(k);
        else if ("running".equals(over)) runningKey(k);
        else if ("inputs".equals(over)) inputsKey(k);
    }

    // ---------------- search (Nava card + keyboard)
    private static final String KEYS = "1234567890qwertyuiopasdfghjkl@zxcvbnm-_.";
    private final StringBuilder q = new StringBuilder(); private int kb = 10, li; private boolean inList; private TextView qv; private LinearLayout list; private GridLayout grid; private final List<Object[]> sug = new ArrayList<>();
    private void openSearch() {
        over = "search"; FrameLayout f = ovl(); q.setLength(0); kb = 10; inList = false;
        LinearLayout card = new LinearLayout(this); card.setOrientation(LinearLayout.VERTICAL);
        LinearLayout box = new LinearLayout(this); box.setGravity(Gravity.CENTER_VERTICAL); box.setPadding(Ui.px(24), Ui.px(18), Ui.px(24), Ui.px(18)); box.setBackground(new Ui.Round(T.dark ? 0xF21C1D22 : 0xF7FFFFFF, Ui.px(24), T.line, Ui.px(1.5f)));
        ImageView si = new ImageView(this); si.setImageDrawable(new Ui.Icon("search", T.sub)); box.addView(si, lp(24, 24, 0, 0, 16, 0)); qv = text("", 26, T.fg, false, false); box.addView(qv, new LinearLayout.LayoutParams(0, -2, 1f));
        TextView bk = text("Back", 13, T.faint, true, false); bk.setPadding(Ui.px(10), Ui.px(4), Ui.px(10), Ui.px(4)); bk.setBackground(new Ui.Round(T.glass, Ui.px(8))); box.addView(bk); card.addView(box);
        list = new LinearLayout(this); list.setOrientation(LinearLayout.VERTICAL); list.setPadding(Ui.px(10), Ui.px(12), Ui.px(10), Ui.px(12)); list.setBackground(new Ui.Round(T.dark ? 0xF21C1D22 : 0xF7FFFFFF, Ui.px(24), T.line, Ui.px(1.5f))); card.addView(list, lp(-1, -2, 12, 0, 0, 0));
        FrameLayout.LayoutParams cl = new FrameLayout.LayoutParams(Ui.px(1000), -2, Gravity.CENTER_HORIZONTAL); cl.topMargin = Ui.px(90); f.addView(card, cl);
        grid = new GridLayout(this); grid.setColumnCount(10); grid.setPadding(Ui.px(16), Ui.px(16), Ui.px(16), Ui.px(16)); grid.setBackground(new Ui.Round(T.dark ? 0xF21C1D22 : 0xF7FFFFFF, Ui.px(24), T.line, Ui.px(1.5f)));
        String[] extra = {"Space", "⌫", "Clear", "Done"}; int[] span = {4, 2, 2, 2};
        for (int k = 0; k < KEYS.length() + 4; k++) {
            TextView b = text(k < KEYS.length() ? String.valueOf(KEYS.charAt(k)) : extra[k - KEYS.length()], k < KEYS.length() ? 22 : 17, T.fg, k >= KEYS.length(), false); b.setGravity(Gravity.CENTER);
            int sp = k < KEYS.length() ? 1 : span[k - KEYS.length()];
            GridLayout.LayoutParams g = new GridLayout.LayoutParams(GridLayout.spec(GridLayout.UNDEFINED), GridLayout.spec(GridLayout.UNDEFINED, sp)); g.width = Ui.px(86 * sp + 10 * (sp - 1)); g.height = Ui.px(56); g.setMargins(Ui.px(5), Ui.px(5), Ui.px(5), Ui.px(5)); grid.addView(b, g);
        }
        FrameLayout.LayoutParams gl = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM); gl.bottomMargin = Ui.px(70); f.addView(grid, gl);
        suggest();
    }
    private void suggest() {
        sug.clear(); String s = q.toString().trim(), sl = s.toLowerCase(Locale.ROOT);
        if (!s.isEmpty()) {
            sug.add(new Object[]{"Search “" + s + "” in YouTube", "Opens YouTube", "com.google.android.youtube.tv", (Runnable) () -> { Intent i = new Intent(Intent.ACTION_SEARCH).setPackage("com.google.android.youtube.tv").putExtra("query", s); Connect.launch(this, i); }});
            sug.add(new Object[]{"Search “" + s + "” in Music", "Songs and albums, plays in adi@tv", "in.adi.tv", (Runnable) () -> results(s)});
            for (Item a : allApps) if (a.title.toLowerCase(Locale.ROOT).contains(sl) && sug.size() < 5) sug.add(new Object[]{a.title, a.kicker, a.id, a.open});
            for (int k = 0; k < live.size() && sug.size() < 7; k++) if (live.get(k).optString("n").toLowerCase(Locale.ROOT).contains(sl)) { Item it = liveItem(k); sug.add(new Object[]{it.title, "Live TV · channel " + (k + 1), "in.adi.hall", it.open}); }
            for (JSONObject o : liveAll) { if (sug.size() >= 8) break; String n = o.optString("n"); if (!n.toLowerCase(Locale.ROOT).contains(sl) || chosen(n)) continue;
                sug.add(new Object[]{n, "Live TV · " + o.optString("k", "Others") + "  ·  not on your row", "in.adi.hall", (Runnable) () -> openLiveObj(o)}); }
        } else for (Item a : apps.subList(0, Math.min(4, apps.size()))) sug.add(new Object[]{a.title, a.kicker, a.id, a.open});
        li = Math.min(li, Math.max(0, sug.size() - 1)); drawSearch();
    }
    private void drawSearch() {
        qv.setText(q.length() == 0 ? "Apps, live channels, songs or a YouTube search" : q.toString()); qv.setTextColor(q.length() == 0 ? T.faint : T.fg);
        list.removeAllViews(); TextView h = text(q.length() == 0 ? "SUGGESTIONS" : "RESULTS", 12, T.faint, true, false); h.setLetterSpacing(0.14f); list.addView(h, lp(-2, -2, 4, 12, 0, 8));
        for (int k = 0; k < sug.size(); k++) {
            Object[] o = sug.get(k); boolean f = inList && k == li;
            LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(Ui.px(12), Ui.px(8), Ui.px(12), Ui.px(8)); if (f) row.setBackground(new Ui.Round(T.acc, Ui.px(16)));
            ImageView ic = new ImageView(this); try { ic.setImageBitmap(iconTile((String) o[2], 48, 12)); } catch (Exception e) { ic.setImageDrawable(new Ui.Icon("search", T.sub)); } row.addView(ic, lp(48, 48, 0, 0, 16, 0));
            LinearLayout tt = new LinearLayout(this); tt.setOrientation(LinearLayout.VERTICAL); tt.addView(text((String) o[0], 19, f ? Color.WHITE : T.fg, true, false)); tt.addView(text((String) o[1], 13, f ? 0xCCFFFFFF : T.faint, false, false), lp(-2, -2, 3, 0, 0, 0));
            row.addView(tt); list.addView(row);
        }
        for (int k = 0; k < grid.getChildCount(); k++) { View b = grid.getChildAt(k); boolean f = !inList && k == kb, done = k == grid.getChildCount() - 1;
            b.setBackground(new Ui.Round(f ? T.acc : done ? T.dark0 : (T.dark ? 0x14FFFFFF : 0x0D14151A), Ui.px(12))); ((TextView) b).setTextColor(f ? Color.WHITE : done ? T.onDark : T.fg); }
    }
    private void searchKey(int k) {
        int n = grid.getChildCount(); boolean ok = k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER;
        if (!inList) {
            int row = kb < 40 ? kb / 10 : 4, colx = kb < 40 ? kb % 10 : new int[]{0, 4, 6, 8}[kb - 40];
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT && kb < n - 1) kb++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && kb > 0) kb--;
            else if (k == KeyEvent.KEYCODE_DPAD_DOWN && row < 4) kb = row == 3 ? 40 + (colx < 4 ? 0 : colx < 6 ? 1 : colx < 8 ? 2 : 3) : kb + 10;
            else if (k == KeyEvent.KEYCODE_DPAD_UP) { if (row == 0) { if (!sug.isEmpty()) { inList = true; li = sug.size() - 1; } } else kb = kb >= 40 ? 30 + colx : kb - 10; }
            else if (ok) { if (kb < 40) q.append(KEYS.charAt(kb)); else if (kb == 40) q.append(' '); else if (kb == 41) { if (q.length() > 0) q.setLength(q.length() - 1); } else if (kb == 42) q.setLength(0); else { if (!sug.isEmpty()) runSug(0); return; } suggest(); return; }
        } else {
            if (k == KeyEvent.KEYCODE_DPAD_DOWN) { if (li < sug.size() - 1) li++; else { inList = false; kb = 4; } } else if (k == KeyEvent.KEYCODE_DPAD_UP && li > 0) li--;
            else if (ok && li < sug.size()) { runSug(li); return; }
        }
        drawSearch();
    }
    private void runSug(int i) { Runnable go = (Runnable) sug.get(i)[3]; closeOverlay(); go.run(); }
    private void results(String text) {
        page = "search"; rows.clear(); column.removeAllViews(); r = 0; zone = "rows"; focusedTile = null; column.setTranslationY(0);
        addRow("qsongs", "Songs · “" + text + "”", "sq"); addRow("qalbums", "Albums", "sq"); addRow("qlive", "Live TV", "live");
        List<Item> ll = new ArrayList<>(); for (int k = 0; k < live.size() && ll.size() < 20; k++) if ((live.get(k).optString("n") + " " + live.get(k).optString("k")).toLowerCase(Locale.ROOT).contains(text.toLowerCase(Locale.ROOT))) ll.add(liveItem(k)); fill("qlive", ll, "channels");
        Net.IO.execute(() -> {
            List<Item> so = new ArrayList<>(), al = new ArrayList<>();
            try { JSONObject x = new JSONObject(Net.text(Music.nd("search3", "query=" + Uri.encode(text) + "&songCount=24&albumCount=12&artistCount=0"))).getJSONObject("subsonic-response").optJSONObject("searchResult3");
                JSONArray a = x == null ? null : x.optJSONArray("album"); for (int k = 0; a != null && k < a.length(); k++) al.add(albumItem(a.getJSONObject(k)));
                JSONArray s = x == null ? null : x.optJSONArray("song"); for (int k = 0; s != null && k < s.length(); k++) so.add(songItem(s.getJSONObject(k))); } catch (Exception ignored) { }
            Net.MAIN.post(() -> { fill("qsongs", so, "library + Octo  ·  plays in adi@tv"); fill("qalbums", al, ""); });
        });
        focus();
    }

    // ---------------- quick settings (Nava panel)
    private int pf; private LinearLayout panel; private final List<Object[]> ptiles = new ArrayList<>();
    private void openPanel() {
        over = "panel"; FrameLayout f = ovl(); f.setBackgroundColor(T.dark ? 0x55000000 : 0x1414151A); pf = 0;
        panel = new LinearLayout(this); panel.setOrientation(LinearLayout.VERTICAL); panel.setPadding(Ui.px(34), Ui.px(38), Ui.px(34), Ui.px(28));
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{T.pTop, T.pBot}); g.setCornerRadius(Ui.px(42)); g.setStroke(Ui.px(1.5f), T.line); panel.setBackground(g); panel.setElevation(Ui.px(24));
        FrameLayout.LayoutParams pl = new FrameLayout.LayoutParams(Ui.px(560), -1, Gravity.END); pl.setMargins(0, Ui.px(36), Ui.px(36), Ui.px(36)); f.addView(panel, pl);
        panel.setTranslationX(Ui.px(70)); panel.animate().translationX(0).setDuration(260).setInterpolator(EASE).start();
        drawPanel();
    }
    private void drawPanel() {
        panel.removeAllViews(); ptiles.clear();
        TextView ck = text(new SimpleDateFormat("h:mm", Locale.ENGLISH).format(new Date()), 84, T.pfg, false, false); ck.setTypeface(Ui.font(this, 300, true)); panel.addView(ck);
        panel.addView(text(new SimpleDateFormat("EEEE, d MMMM", Locale.ENGLISH).format(new Date()), 19, T.psub, false, false), lp(-2, -2, 6, 0, 0, 0));
        String ssid = ssid(); boolean saver = prefs.getBoolean("saver", true);
        boolean net = online(); ptiles.add(new Object[]{"wifi", "Wi-Fi", !net ? "Not connected" : ssid.isEmpty() ? "Connected" : ssid, net, (Runnable) () -> Connect.launch(this, new Intent(Settings.ACTION_WIFI_SETTINGS))});
        ptiles.add(new Object[]{"clock", "Screensaver", saver ? "After 5 min" : "Off", saver, (Runnable) () -> { prefs.edit().putBoolean("saver", !prefs.getBoolean("saver", true)).apply(); drawPanel(); }});
        ptiles.add(new Object[]{"phone", "Phone remote", "Scan the code", false, (Runnable) () -> { }});
        ptiles.add(new Object[]{"input", "Inputs", "HDMI, AV", false, (Runnable) () -> { closeOverlay(); openInputs(); }});
        ptiles.add(new Object[]{"vol", "Sound", "TV speakers, HDMI ARC", false, (Runnable) () -> Connect.launch(this, new Intent(Settings.ACTION_SOUND_SETTINGS))});
        ptiles.add(new Object[]{"lib", "Apps", "Show, hide, arrange", false, (Runnable) () -> { closeOverlay(); go("apps"); }});
        ptiles.add(new Object[]{"gear", "TV settings", "Picture and more", false, (Runnable) () -> Connect.launch(this, new Intent(Settings.ACTION_SETTINGS))});
        GridLayout g = new GridLayout(this); g.setColumnCount(2);
        for (int k = 0; k < ptiles.size(); k++) {
            Object[] t = ptiles.get(k); boolean f = k == pf, on = (Boolean) t[3];
            LinearLayout c = new LinearLayout(this); c.setOrientation(LinearLayout.VERTICAL); c.setPadding(Ui.px(18), Ui.px(16), Ui.px(18), Ui.px(16));
            c.setBackground(new Ui.Round(f ? T.acc : on ? T.pOn : T.pTile, Ui.px(22)));
            ImageView ic = new ImageView(this); ic.setImageDrawable(new Ui.Icon((String) t[0], f ? Color.WHITE : T.acc)); c.addView(ic, new LinearLayout.LayoutParams(Ui.px(24), Ui.px(24)));
            c.addView(text((String) t[1], 18, f ? Color.WHITE : T.pfg, true, false), lp(-2, -2, 10, 0, 0, 0)); TextView sub = text((String) t[2], 14, f ? 0xD9FFFFFF : T.psub, false, false); sub.setSingleLine(); c.addView(sub, lp(-2, -2, 3, 0, 0, 0));
            GridLayout.LayoutParams gl = new GridLayout.LayoutParams(); gl.width = Ui.px(238); gl.height = Ui.px(110); gl.setMargins(Ui.px(6), Ui.px(6), Ui.px(6), Ui.px(6)); g.addView(c, gl);
        }
        panel.addView(g, lp(-2, -2, 24, -6, 0, 0));
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE); int v = am.getStreamVolume(AudioManager.STREAM_MUSIC), mx = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        LinearLayout vol = new LinearLayout(this); vol.setGravity(Gravity.CENTER_VERTICAL); vol.setPadding(Ui.px(20), Ui.px(18), Ui.px(20), Ui.px(18));
        vol.setBackground(new Ui.Round(pf == ptiles.size() ? T.pOn : T.pTile, Ui.px(22), pf == ptiles.size() ? T.acc : 0, Ui.px(2)));
        ImageView vi = new ImageView(this); vi.setImageDrawable(new Ui.Icon("vol", T.acc)); vol.addView(vi, lp(22, 22, 0, 0, 16, 0));
        FrameLayout track = new FrameLayout(this); track.setBackground(new Ui.Round(T.pTrack, Ui.px(4))); View fillv = new View(this); fillv.setBackground(new Ui.Round(T.pfg, Ui.px(4)));
        track.addView(fillv, new FrameLayout.LayoutParams(Math.round(Ui.px(340) * (mx == 0 ? 0 : v / (float) mx)), -1)); vol.addView(track, new LinearLayout.LayoutParams(Ui.px(340), Ui.px(8)));
        vol.addView(text(String.valueOf(v), 18, T.pfg, true, false), lp(-2, -2, 0, 16, 0, 0)); panel.addView(vol, lp(-1, -2, 12, 0, 0, 0));
        if (pf == 2) { ImageView qr = new ImageView(this); qr.setBackground(new Ui.Round(Color.WHITE, Ui.px(12))); qr.setPadding(Ui.px(8), Ui.px(8), Ui.px(8), Ui.px(8)); Net.image(qr, "/adi/hall/tv/remote-qr.png", Ui.px(124), Ui.px(124));
            LinearLayout qrow = new LinearLayout(this); qrow.setGravity(Gravity.CENTER_VERTICAL); qrow.addView(qr, new LinearLayout.LayoutParams(Ui.px(124), Ui.px(124)));
            LinearLayout qt = new LinearLayout(this); qt.setOrientation(LinearLayout.VERTICAL); qt.addView(text("Your phone is the remote", 18, T.pfg, true, false)); qt.addView(text("Scan on the home Wi-Fi. No app, no login.", 14, T.psub, false, false), lp(-2, -2, 6, 0, 0, 0));
            qrow.addView(qt, lp(-2, -2, 0, 18, 0, 0)); panel.addView(qrow, lp(-1, -2, 14, 0, 0, 0)); }
        View sp = new View(this); panel.addView(sp, new LinearLayout.LayoutParams(1, 0, 1f));
        LinearLayout foot = new LinearLayout(this); foot.addView(text("hall@tv · 2.0", 13, T.psub, false, true), new LinearLayout.LayoutParams(0, -2, 1f)); foot.addView(text("Back to close", 13, T.psub, false, false)); panel.addView(foot);
    }
    private void panelKey(int k) {
        int n = ptiles.size(); boolean ok = k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER;
        if (pf == n) { AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT) am.adjustStreamVolume(AudioManager.STREAM_MUSIC, k == KeyEvent.KEYCODE_DPAD_RIGHT ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER, 0);
            else if (k == KeyEvent.KEYCODE_DPAD_UP) pf = n - 2; }
        else if (k == KeyEvent.KEYCODE_DPAD_RIGHT && pf % 2 == 0) pf++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && pf % 2 == 1) pf--;
        else if (k == KeyEvent.KEYCODE_DPAD_DOWN) pf = pf + 2 < n ? pf + 2 : n; else if (k == KeyEvent.KEYCODE_DPAD_UP && pf >= 2) pf -= 2;
        else if (ok && pf < n) { ((Runnable) ptiles.get(pf)[4]).run(); if (!"panel".equals(over)) return; }
        if ("panel".equals(over)) drawPanel();
    }
    private boolean online() { try { android.net.ConnectivityManager cm = (android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE); android.net.NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return nc != null && nc.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) && nc.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED); } catch (Exception e) { return false; } }
    private String ssid() { try { @SuppressWarnings("deprecation") String s = ((android.net.wifi.WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).getConnectionInfo().getSSID(); s = s == null ? "" : s.replace("\"", ""); return s.contains("unknown") ? "" : s; } catch (Exception e) { return ""; } }

    // ---------------- inputs (HDMI / AV through the TV input framework, as cleanyourtv does)
    private final List<Object[]> inputs = new ArrayList<>(); private int isel; private LinearLayout inBox;
    private void openInputs() {
        inputs.clear();
        try { TvInputManager tm = (TvInputManager) getSystemService(TV_INPUT_SERVICE);
            for (TvInputInfo ti : tm.getTvInputList()) { if (ti.getType() == TvInputInfo.TYPE_TUNER || ti.isHidden(this)) continue; if (ti.getParentId() != null) continue;
                CharSequence l = ti.loadCustomLabel(this); if (l == null) l = ti.loadLabel(this); inputs.add(new Object[]{String.valueOf(l), ti.getId(), ti.isPassthroughInput()}); } } catch (Exception ignored) { }
        if (inputs.isEmpty()) { toast("No inputs found on this TV"); return; }
        over = "inputs"; FrameLayout f = ovl(); isel = 0;
        inBox = new LinearLayout(this); inBox.setOrientation(LinearLayout.VERTICAL); inBox.setPadding(Ui.px(12), Ui.px(16), Ui.px(12), Ui.px(12)); inBox.setBackground(new Ui.Round(T.dark ? 0xF71C1D22 : 0xF7FFFFFF, Ui.px(28), T.line, Ui.px(1.5f)));
        f.addView(inBox, new FrameLayout.LayoutParams(Ui.px(440), -2, Gravity.CENTER)); drawInputs();
    }
    private void drawInputs() {
        inBox.removeAllViews(); TextView h = text("INPUTS", 12, T.faint, true, false); h.setLetterSpacing(0.14f); inBox.addView(h, lp(-2, -2, 0, 14, 0, 10));
        for (int k = 0; k < inputs.size(); k++) { boolean f = k == isel; LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(Ui.px(16), Ui.px(13), Ui.px(16), Ui.px(13));
            if (f) row.setBackground(new Ui.Round(T.acc, Ui.px(16))); ImageView ic = new ImageView(this); ic.setImageDrawable(new Ui.Icon("input", f ? Color.WHITE : T.sub)); row.addView(ic, lp(20, 20, 0, 0, 14, 0));
            row.addView(text((String) inputs.get(k)[0], 19, f ? Color.WHITE : T.fg, f, false)); inBox.addView(row); }
    }
    private void inputsKey(int k) {
        if (k == KeyEvent.KEYCODE_DPAD_DOWN && isel < inputs.size() - 1) isel++; else if (k == KeyEvent.KEYCODE_DPAD_UP && isel > 0) isel--;
        else if (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER) { String id = (String) inputs.get(isel)[1]; closeOverlay();
            Connect.launch(this, new Intent(Intent.ACTION_VIEW, TvContract.buildChannelUriForPassthroughInput(id))); return; }
        drawInputs();
    }

    // ---------------- apps running in the background (Mi Box pill)
    private int rsel; private LinearLayout runBox;
    private void refreshRun() {
        Net.IO.execute(() -> { List<String> l = backgroundApps(); Net.MAIN.post(() -> { running = l == null ? new ArrayList<>() : l;
            runText.setText(l == null ? "Allow app access" : l.isEmpty() ? freeMb() + " MB free" : l.size() + " running  ·  " + freeMb() + " MB free"); focus(); }); });
    }
    private long freeMb() { android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo(); ((android.app.ActivityManager) getSystemService(ACTIVITY_SERVICE)).getMemoryInfo(mi); return mi.availMem >> 20; }
    private List<String> backgroundApps() {
        android.app.AppOpsManager ops = (android.app.AppOpsManager) getSystemService(APP_OPS_SERVICE);
        if (ops.checkOpNoThrow(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), getPackageName()) != android.app.AppOpsManager.MODE_ALLOWED) return null;
        android.app.usage.UsageStatsManager um = (android.app.usage.UsageStatsManager) getSystemService(USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis(), boot = now - android.os.SystemClock.elapsedRealtime(); PackageManager pm = getPackageManager(); List<String> out = new ArrayList<>();
        for (android.app.usage.UsageStats u : um.queryAndAggregateUsageStats(boot, now).values()) {
            String p = u.getPackageName(); if (p.equals(getPackageName()) || u.getLastTimeUsed() < boot || u.getTotalTimeInForeground() <= 0 || u.getLastTimeUsed() < prefs.getLong("stopped." + p, 0)) continue;
            if (pm.getLeanbackLaunchIntentForPackage(p) == null && pm.getLaunchIntentForPackage(p) == null) continue; out.add(p);
        }
        return out;
    }
    private void stopApps(List<String> pkgs) {
        android.app.ActivityManager am = (android.app.ActivityManager) getSystemService(ACTIVITY_SERVICE); SharedPreferences.Editor e = prefs.edit(); long now = System.currentTimeMillis();
        for (String p : pkgs) { try { am.killBackgroundProcesses(p); } catch (Exception ignored) { } e.putLong("stopped." + p, now); }
        e.apply(); running.removeAll(pkgs); refreshRun();
    }
    private void openRunning() {
        if (running.isEmpty() && backgroundApps() == null) { Connect.launch(this, new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); return; }
        over = "running"; FrameLayout f = ovl(); f.setBackgroundColor(0x22000000); rsel = 0;
        runBox = new LinearLayout(this); runBox.setOrientation(LinearLayout.VERTICAL); runBox.setPadding(Ui.px(12), Ui.px(16), Ui.px(12), Ui.px(12)); runBox.setBackground(new Ui.Round(T.dark ? 0xF71C1D22 : 0xF7FFFFFF, Ui.px(26), T.line, Ui.px(1.5f)));
        FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(Ui.px(500), -2, Gravity.START); l.topMargin = Ui.px(112); l.leftMargin = Ui.px(M + 225); f.addView(runBox, l);   // drops down under the pill
        runBox.setTranslationY(-Ui.px(12)); runBox.animate().translationY(0).setDuration(200).setInterpolator(EASE).start(); drawRunning();
    }
    private void drawRunning() {
        runBox.removeAllViews();
        TextView h = text(running.isEmpty() ? "NOTHING RUNNING IN THE BACKGROUND" : running.size() + (running.size() == 1 ? " APP" : " APPS") + " SINCE YOU LAST CLEARED", 12, T.faint, true, false); h.setLetterSpacing(0.12f); runBox.addView(h, lp(-2, -2, 0, 14, 0, 10));
        for (int k = 0; k <= running.size(); k++) {
            boolean f = k == rsel; LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(Ui.px(14), Ui.px(10), Ui.px(14), Ui.px(10));
            if (f) row.setBackground(new Ui.Round(k == 0 ? 0xFFFF375F : T.acc, Ui.px(16)));
            ImageView ic = new ImageView(this);
            if (k == 0) { ic.setImageDrawable(new Ui.Icon("power", f ? Color.WHITE : 0xFFFF375F)); row.addView(ic, lp(22, 22, 0, 4, 16, 0)); row.addView(text(running.isEmpty() ? "Close" : "Stop all", 19, f ? Color.WHITE : 0xFFFF375F, true, false)); }
            else { String p = running.get(k - 1); ic.setImageBitmap(iconTile(p, 44, 11)); row.addView(ic, lp(44, 44, 0, 0, 14, 0)); String label; try { label = String.valueOf(getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(p, 0))); } catch (Exception e) { label = p; }
                LinearLayout tt = new LinearLayout(this); tt.setOrientation(LinearLayout.VERTICAL); tt.addView(text(label, 18, f ? Color.WHITE : T.fg, false, false)); tt.addView(text("OK to stop", 13, f ? 0xCCFFFFFF : T.faint, false, false)); row.addView(tt); }
            runBox.addView(row, lp(-1, -2, 2, 0, 0, 2));
        }
    }
    private void runningKey(int k) {
        int n = running.size() + 1;
        if (k == KeyEvent.KEYCODE_DPAD_DOWN && rsel < n - 1) rsel++; else if (k == KeyEvent.KEYCODE_DPAD_UP && rsel > 0) rsel--;
        else if (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER) {
            if (running.isEmpty()) { closeOverlay(); return; }
            List<String> which = rsel == 0 ? new ArrayList<>(running) : Collections.singletonList(running.get(rsel - 1)); stopApps(which);
            toast("Stopped " + which.size() + (which.size() == 1 ? " app" : " apps") + "  ·  " + freeMb() + " MB free"); if (running.isEmpty()) { closeOverlay(); return; } rsel = Math.min(rsel, running.size());
        }
        drawRunning();
    }

    // ---------------- screensaver (Nava: big thin clock on the stage)
    private void saver() {
        if (over != null || !prefs.getBoolean("saver", true)) return; over = "saver"; FrameLayout f = ovl(); f.setAlpha(0f);
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, T.dark ? new int[]{0xFF050608, 0xFF12151D, 0xFF0A1016} : new int[]{0xFF1B1D2A, 0xFF2A3350, 0xFF1D2B3A}); f.setBackground(g);
        LinearLayout c = new LinearLayout(this); c.setOrientation(LinearLayout.VERTICAL);
        TextView t = text("", 170, Color.WHITE, true, false); t.setIncludeFontPadding(true); t.setLetterSpacing(-0.03f); c.addView(t);
        TextView dt = text("", 30, 0xCCFFFFFF, true, false); dt.setIncludeFontPadding(true); c.addView(dt, lp(-2, -2, 0, 8, 0, 0));
        Runnable tk = new Runnable() { public void run() { if (!"saver".equals(over)) return; Date d = new Date(); t.setText(new SimpleDateFormat("h:mm", Locale.ENGLISH).format(d)); dt.setText(new SimpleDateFormat("EEEE, d MMMM", Locale.ENGLISH).format(d)); Net.MAIN.postDelayed(this, 10000); } };
        tk.run();
        FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.START); l.leftMargin = Ui.px(120); l.bottomMargin = Ui.px(110); f.addView(c, l);
        TextView m = text("hall@tv:~$", 20, 0x80FFFFFF, false, true); FrameLayout.LayoutParams ml = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.END); ml.rightMargin = Ui.px(120); ml.bottomMargin = Ui.px(118); f.addView(m, ml);
        f.animate().alpha(1f).setDuration(900).start();
    }

    // ================================================================ clock, idle, lifecycle
    private void tick() {
        Date d = new Date(); String t = new SimpleDateFormat("h:mm", Locale.ENGLISH).format(d), ap = new SimpleDateFormat("a", Locale.ENGLISH).format(d).toLowerCase(Locale.ROOT);
        android.text.SpannableString sp = new android.text.SpannableString(t + " " + ap); sp.setSpan(new android.text.style.RelativeSizeSpan(0.62f), t.length(), sp.length(), 0); sp.setSpan(new android.text.style.ForegroundColorSpan(T.sub), t.length(), sp.length(), 0);
        clock.setText(sp); date.setText(new SimpleDateFormat("EEE, d MMM", Locale.ENGLISH).format(d));
        android.net.ConnectivityManager cm = (android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE); android.net.NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
        wifiIcon.color(nc != null && nc.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) ? T.sub : 0xFFFF6B6B);
        if (System.currentTimeMillis() - idleAt > 5 * 60_000L && over == null && hasWindowFocus()) saver();
    }
    @Override protected void onResume() {
        super.onResume(); idleAt = System.currentTimeMillis();
        if ("splash".equals(over) && overlay != null) {   // coming back from an app: the colour card shrinks away and Home settles in
            final View o = overlay; overlay = null; over = null;
            o.animate().alpha(0f).scaleX(0.92f).scaleY(0.92f).setDuration(320).setInterpolator(EASE).withEndAction(() -> root.removeView(o)).start();
            rowsBox.setTranslationY(Ui.px(24)); rowsBox.animate().translationY(0).setDuration(420).setInterpolator(EASE).start();
        }
        refreshRun(); register(); if (ChanSync.dirty) { ChanSync.dirty = false; liveAt = 0; }
        arrive();
        if (page.equals("home")) { loadApps(); fill("apps", apps, apps.size() + " on Home"); refill("favs"); }
    }
    /** coming home, the way Apple does it: the whole screen settles from slightly large and soft into place */
    private long arrivedAt;
    private void arrive() {
        if (System.currentTimeMillis() - arrivedAt < 600) return; arrivedAt = System.currentTimeMillis();
        root.setScaleX(1.06f); root.setScaleY(1.06f); root.setAlpha(0.35f);
        root.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(420).setInterpolator(new android.view.animation.PathInterpolator(0.2f, 0.9f, 0.25f, 1f)).start();
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); if (i.hasExtra("dbg")) { prefs.edit().putString("dbg", i.getStringExtra("dbg")).apply(); build(); return; } if (Intent.ACTION_MAIN.equals(i.getAction())) { if (over != null && !"splash".equals(over)) closeOverlay(); moving = false; if (!page.equals("home")) go("home"); else { r = 0; if (!rows.isEmpty()) rows.get(0).col = 0; zone = "rows"; focus(); } } }
}
