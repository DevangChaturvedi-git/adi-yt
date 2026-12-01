package in.adi.tv;

import android.graphics.Color;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;

/** Search: an on-screen keyboard, Video / Music tabs, live suggestions (or recent searches) on the right. */
final class Search {
    static final String KEYS = "abcdefghijklmnopqrstuvwxyz1234567890"; static final String[] ACT = {"Space", "⌫", "Clear", "Search"}; static final int COLS = 9, SUG = 8;
    final MainActivity a; final FrameLayout root; final TextView qV, hintV, sugHead; final LinearLayout tabs, grid, sugs; final StringBuilder q = new StringBuilder();
    String zone = "keys", mode = "video"; int kr, kc, si, ti; List<String> list = new ArrayList<>(); boolean recent;

    Search(MainActivity a) {
        this.a = a; root = new FrameLayout(a) { @Override public boolean hasOverlappingRendering() { return false; } }; root.setBackgroundColor(0xFF0A0A0C); root.setVisibility(View.GONE);
        LinearLayout left = new LinearLayout(a); left.setOrientation(LinearLayout.VERTICAL); left.setClipChildren(false);
        tabs = new LinearLayout(a); tabs.setPadding(Ui.px(5), Ui.px(5), Ui.px(5), Ui.px(5)); tabs.setBackground(new Ui.Round(a.T.glass, Ui.px(30), a.T.line, Ui.px(1.5f)));
        for (String[] t : new String[][]{{"play", "Video"}, {"music", "Music"}}) tabs.addView(a.pill(t[0], t[1])); left.addView(tabs, new LinearLayout.LayoutParams(-2, -2));
        qV = a.text("", 58, Color.WHITE, true, false); qV.setSingleLine(); qV.setEllipsize(TextUtils.TruncateAt.START); left.addView(qV, MainActivity.lpm(Ui.px(860), Ui.px(80), 40));
        View line = new View(a); line.setBackgroundColor(0x40FFFFFF); left.addView(line, MainActivity.lpm(Ui.px(860), Ui.px(2), 6));
        hintV = a.text("", 19, a.T.faint, false, false); left.addView(hintV, MainActivity.lpm(-2, -2, 14));
        grid = new LinearLayout(a); grid.setOrientation(LinearLayout.VERTICAL); grid.setClipChildren(false);
        for (int r = 0; r < 4; r++) { LinearLayout row = new LinearLayout(a); row.setClipChildren(false); for (int c = 0; c < COLS; c++) row.addView(key(String.valueOf(KEYS.charAt(r * COLS + c)), 84), kl()); grid.addView(row); }
        LinearLayout act = new LinearLayout(a); act.setClipChildren(false); for (String s : ACT) act.addView(key(s, s.equals("⌫") ? 160 : 205), kl()); grid.addView(act);
        left.addView(grid, MainActivity.lpm(-2, -2, 36));
        FrameLayout.LayoutParams ll = new FrameLayout.LayoutParams(-2, -2); ll.leftMargin = Ui.px(MainActivity.M); ll.topMargin = Ui.px(90); root.addView(left, ll);
        LinearLayout right = new LinearLayout(a); right.setOrientation(LinearLayout.VERTICAL); sugHead = a.text("", 19, a.T.acc, true, false); sugHead.setLetterSpacing(0.16f); right.addView(sugHead);
        sugs = new LinearLayout(a); sugs.setOrientation(LinearLayout.VERTICAL); for (int i = 0; i < SUG; i++) { LinearLayout s = new LinearLayout(a); s.setGravity(Gravity.CENTER_VERTICAL); s.setPadding(Ui.px(22), 0, Ui.px(22), 0);
            ImageView ic = new ImageView(a); ic.setImageDrawable(new Ui.Icon("search", a.T.sub)); LinearLayout.LayoutParams il = new LinearLayout.LayoutParams(Ui.px(22), Ui.px(22)); il.rightMargin = Ui.px(18); s.addView(ic, il);
            TextView t = a.text("", 25, Color.WHITE, true, false); t.setSingleLine(); t.setEllipsize(TextUtils.TruncateAt.END); s.addView(t, new LinearLayout.LayoutParams(-1, -2)); sugs.addView(s, MainActivity.lpm(-1, Ui.px(68), 6)); }
        right.addView(sugs, MainActivity.lpm(-1, -2, 18));
        FrameLayout.LayoutParams rl = new FrameLayout.LayoutParams(Ui.px(700), -2, Gravity.END); rl.rightMargin = Ui.px(MainActivity.M); rl.topMargin = Ui.px(240); root.addView(right, rl);
        a.root.addView(root, new FrameLayout.LayoutParams(-1, -1));
    }
    LinearLayout.LayoutParams kl() { LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-2, -2); l.rightMargin = Ui.px(10); l.bottomMargin = Ui.px(10); return l; }
    TextView key(String s, int w) { TextView t = a.text(s, 28, Color.WHITE, true, false); t.setGravity(Gravity.CENTER); t.setWidth(Ui.px(w)); t.setHeight(Ui.px(72)); t.setBackground(new Ui.Round(0x14FFFFFF, Ui.px(16))); return t; }
    boolean open() { return root.getVisibility() == View.VISIBLE; }
    void show() { mode = a.mode; zone = "keys"; kr = 0; kc = 0; root.setVisibility(View.VISIBLE); root.setAlpha(0f); root.animate().alpha(1f).setDuration(180).start(); text(); focus(); }
    void close() { root.animate().alpha(0f).setDuration(160).withEndAction(() -> root.setVisibility(View.GONE)).start(); }
    void text() { qV.setText(q.length() == 0 ? "" : q); hintV.setText(mode.equals("video") ? "Searching videos, channels and playlists" : "Searching your music library and YouTube"); suggest(); }
    int rowLen(int r) { return r == 4 ? ACT.length : COLS; }
    void key(int k) {
        if (zone.equals("tabs")) { if (k == KeyEvent.KEYCODE_DPAD_RIGHT) ti = 1; else if (k == KeyEvent.KEYCODE_DPAD_LEFT) ti = 0; else if (k == KeyEvent.KEYCODE_DPAD_DOWN) zone = "keys"; else if (k == KeyEvent.KEYCODE_DPAD_CENTER) { mode = ti == 0 ? "video" : "music"; text(); } }
        else if (zone.equals("keys")) {
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT) { if (kc < rowLen(kr) - 1) kc++; else if (visible() > 0) { zone = "sugs"; si = 0; } }
            else if (k == KeyEvent.KEYCODE_DPAD_LEFT && kc > 0) kc--;
            else if (k == KeyEvent.KEYCODE_DPAD_DOWN && kr < 4) { kr++; if (kr == 4) kc = Math.min(ACT.length - 1, kc * ACT.length / COLS); }
            else if (k == KeyEvent.KEYCODE_DPAD_UP) { if (kr == 0) { zone = "tabs"; ti = mode.equals("video") ? 0 : 1; } else { if (kr == 4) kc = Math.min(COLS - 1, kc * COLS / ACT.length + 1); kr--; } }
            else if (k == KeyEvent.KEYCODE_DPAD_CENTER) { press(); return; }
            else if (k >= KeyEvent.KEYCODE_A && k <= KeyEvent.KEYCODE_Z) { q.append((char) ('a' + k - KeyEvent.KEYCODE_A)); text(); }
            else if (k >= KeyEvent.KEYCODE_0 && k <= KeyEvent.KEYCODE_9) { q.append((char) ('0' + k - KeyEvent.KEYCODE_0)); text(); }
            else if (k == KeyEvent.KEYCODE_DEL) { if (q.length() > 0) q.setLength(q.length() - 1); text(); } }
        else { if (k == KeyEvent.KEYCODE_DPAD_DOWN && si < visible() - 1) si++; else if (k == KeyEvent.KEYCODE_DPAD_UP && si > 0) si--; else if (k == KeyEvent.KEYCODE_DPAD_LEFT) zone = "keys"; else if (k == KeyEvent.KEYCODE_DPAD_CENTER && si < list.size()) { run(list.get(si)); return; } }
        focus();
    }
    void press() { String s = kr == 4 ? ACT[kc] : String.valueOf(KEYS.charAt(kr * COLS + kc));
        switch (s) { case "Space": if (q.length() > 0 && q.charAt(q.length() - 1) != ' ') q.append(' '); break; case "⌫": if (q.length() > 0) q.setLength(q.length() - 1); break; case "Clear": q.setLength(0); break; case "Search": if (q.toString().trim().length() > 0) run(q.toString().trim()); return; default: q.append(s); }
        text(); focus(); }
    void run(String s) { JSONArray r = a.arr("recent"), n = new JSONArray(); n.put(s); for (int i = 0; i < r.length() && n.length() < 8; i++) if (!r.optString(i).equalsIgnoreCase(s)) n.put(r.optString(i)); a.put("recent", n);
        close(); if (!mode.equals(a.mode)) { a.mode = mode; a.buildNav(); } a.open("results", (mode.equals("music") ? "m|" : "v|") + s); }
    int visible() { return Math.min(SUG, list.size()); }
    final Runnable fetch = this::fetchNow; int gen;
    void suggest() { Net.MAIN.removeCallbacks(fetch); String s = q.toString().trim();
        if (s.isEmpty()) { recent = true; list = new ArrayList<>(); JSONArray r = a.arr("recent"); for (int i = 0; i < r.length(); i++) list.add(r.optString(i)); drawSugs(); return; }
        Net.MAIN.postDelayed(fetch, 280); }
    void fetchNow() { String s = q.toString().trim(); final int g = ++gen; final String m = mode;
        Net.IO.execute(() -> { List<String> l = new ArrayList<>(); try {
            if (m.equals("video")) { JSONArray x = MainActivity.apio("/api/v1/search/suggestions?q=" + MainActivity.enc(s)).optJSONArray("suggestions"); for (int i = 0; x != null && i < x.length() && l.size() < SUG; i++) l.add(android.text.Html.fromHtml(x.optString(i), 0).toString()); }
            else { JSONObject x = MainActivity.ndj("search3", "query=" + MainActivity.enc(s) + "&songCount=5&albumCount=3&artistCount=3").optJSONObject("searchResult3"); Set<String> seen = new LinkedHashSet<>();
                for (String kind : new String[]{"artist", "album", "song"}) { JSONArray y = x == null ? null : x.optJSONArray(kind); for (int i = 0; y != null && i < y.length(); i++) seen.add(y.getJSONObject(i).optString(kind.equals("song") ? "title" : "name")); }
                for (String v : seen) if (l.size() < SUG && !v.isEmpty()) l.add(v); }
        } catch (Exception ignored) { } Net.MAIN.post(() -> { if (g != gen) return; recent = false; list = l; if (si >= visible()) si = Math.max(0, visible() - 1); if (zone.equals("sugs") && list.isEmpty()) zone = "keys"; drawSugs(); focus(); }); });
    }
    void drawSugs() { sugHead.setText(list.isEmpty() ? "" : recent ? "RECENT SEARCHES" : "SUGGESTIONS"); for (int i = 0; i < SUG; i++) { View v = sugs.getChildAt(i); if (i < list.size()) { v.setVisibility(View.VISIBLE); ((TextView) ((LinearLayout) v).getChildAt(1)).setText(list.get(i)); ((Ui.Icon) ((ImageView) ((LinearLayout) v).getChildAt(0)).getDrawable()).name = recent ? "clock" : "search"; } else v.setVisibility(View.GONE); } }
    void focus() {
        for (int r = 0; r < grid.getChildCount(); r++) { LinearLayout row = (LinearLayout) grid.getChildAt(r); for (int c = 0; c < row.getChildCount(); c++) { TextView t = (TextView) row.getChildAt(c); boolean f = zone.equals("keys") && r == kr && c == kc;
            t.setBackground(new Ui.Round(f ? Color.WHITE : r == 4 && c == 3 ? 0x330A84FF : 0x14FFFFFF, Ui.px(16))); t.setTextColor(f ? 0xFF0B0C10 : Color.WHITE); } }
        for (int i = 0; i < SUG; i++) { LinearLayout s = (LinearLayout) sugs.getChildAt(i); boolean f = zone.equals("sugs") && i == si; s.setBackground(f ? new Ui.Round(Color.WHITE, Ui.px(18)) : null);
            ((TextView) s.getChildAt(1)).setTextColor(f ? 0xFF0B0C10 : Color.WHITE); ((Ui.Icon) ((ImageView) s.getChildAt(0)).getDrawable()).color(f ? 0xFF0B0C10 : a.T.sub); }
        for (int i = 0; i < 2; i++) { LinearLayout p = (LinearLayout) tabs.getChildAt(i); boolean f = zone.equals("tabs") && i == ti, on = (i == 0) == mode.equals("video");
            p.setBackground(f ? new Ui.Round(Color.WHITE, Ui.px(26)) : on ? new Ui.Round(a.T.glass2, Ui.px(26)) : null); int c = f ? 0xFF0B0C10 : on ? Color.WHITE : a.T.sub; ((Ui.Icon) ((ImageView) p.getChildAt(0)).getDrawable()).color(c); ((TextView) p.getChildAt(1)).setTextColor(c); }
    }
}
