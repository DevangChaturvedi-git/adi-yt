package in.adi.tv;

import android.graphics.Color;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;
import in.adi.tv.MainActivity.Item;

/** A centred options sheet (hold OK on anything, the gear in a player, Settings). Opaque, ten reusable lines. */
final class Sheet {
    static final class Opt { final String icon, label, value; final Runnable run; final boolean stay; Opt(String i, String l, String v, Runnable r, boolean s) { icon = i; label = l; value = v; run = r; stay = s; } }
    static final int N = 9;
    final MainActivity a; final FrameLayout dim; final LinearLayout panel, list; final TextView titleV, subV; List<Opt> opts = new ArrayList<>(); int sel, top; Runnable reopen;

    Sheet(MainActivity a) {
        this.a = a; dim = new FrameLayout(a); dim.setBackgroundColor(0xA6000000); dim.setVisibility(View.GONE);
        panel = new LinearLayout(a) { @Override public boolean hasOverlappingRendering() { return false; } }; panel.setOrientation(LinearLayout.VERTICAL); panel.setBackground(new Ui.Round(0xFF17181D, Ui.px(30), 0x26FFFFFF, Ui.px(1.5f))); panel.setPadding(Ui.px(28), Ui.px(30), Ui.px(28), Ui.px(26));
        titleV = a.text("", 30, Color.WHITE, true, false); titleV.setMaxLines(2); titleV.setEllipsize(TextUtils.TruncateAt.END); titleV.setPadding(Ui.px(14), 0, Ui.px(14), 0); panel.addView(titleV);
        subV = a.text("", 19, a.T.faint, false, false); subV.setSingleLine(); subV.setEllipsize(TextUtils.TruncateAt.END); subV.setPadding(Ui.px(14), 0, Ui.px(14), 0); panel.addView(subV, MainActivity.lpm(-1, -2, 8));
        list = new LinearLayout(a); list.setOrientation(LinearLayout.VERTICAL); panel.addView(list, MainActivity.lpm(-1, -2, 20));
        for (int i = 0; i < N; i++) { LinearLayout l = new LinearLayout(a); l.setGravity(Gravity.CENTER_VERTICAL); l.setPadding(Ui.px(18), 0, Ui.px(22), 0);
            ImageView ic = new ImageView(a); LinearLayout.LayoutParams il = new LinearLayout.LayoutParams(Ui.px(24), Ui.px(24)); il.rightMargin = Ui.px(18); l.addView(ic, il);
            TextView t = a.text("", 23, Color.WHITE, true, false); t.setSingleLine(); t.setEllipsize(TextUtils.TruncateAt.END); l.addView(t, new LinearLayout.LayoutParams(0, -2, 1f));
            TextView v = a.text("", 20, a.T.sub, false, false); v.setSingleLine(); l.addView(v); list.addView(l, new LinearLayout.LayoutParams(-1, Ui.px(64))); }
        dim.addView(panel, new FrameLayout.LayoutParams(Ui.px(820), -2, Gravity.CENTER));
        a.root.addView(dim, new FrameLayout.LayoutParams(-1, -1));
    }
    boolean open() { return dim.getVisibility() == View.VISIBLE; }
    void show(String title, String sub, List<Opt> o) {
        opts = o; sel = 0; top = 0; titleV.setText(title); subV.setText(sub == null ? "" : sub); subV.setVisibility(sub == null || sub.isEmpty() ? View.GONE : View.VISIBLE);
        boolean was = open(); dim.setVisibility(View.VISIBLE); draw();
        if (!was) { dim.setAlpha(0f); dim.animate().alpha(1f).setDuration(160).start(); panel.setScaleX(0.96f); panel.setScaleY(0.96f); panel.animate().scaleX(1f).scaleY(1f).setDuration(220).setInterpolator(a.EASE).start(); }
    }
    void draw() {
        if (sel < top) top = sel; if (sel >= top + N) top = sel - N + 1;
        for (int i = 0; i < N; i++) { LinearLayout l = (LinearLayout) list.getChildAt(i); int k = top + i; if (k >= opts.size()) { l.setVisibility(View.GONE); continue; } l.setVisibility(View.VISIBLE); Opt o = opts.get(k); boolean f = k == sel;
            l.setBackground(f ? new Ui.Round(Color.WHITE, Ui.px(18)) : null); int fg = f ? 0xFF0B0C10 : Color.WHITE;
            ImageView ic = (ImageView) l.getChildAt(0); ic.setVisibility(o.icon == null ? View.GONE : View.VISIBLE); if (o.icon != null) ic.setImageDrawable(new Ui.Icon(o.icon, fg));
            ((TextView) l.getChildAt(1)).setText(o.label); ((TextView) l.getChildAt(1)).setTextColor(fg); ((TextView) l.getChildAt(2)).setText(o.value == null ? "" : o.value); ((TextView) l.getChildAt(2)).setTextColor(f ? 0x990B0C10 : a.T.sub); }
    }
    void key(int k) {
        if (k == KeyEvent.KEYCODE_DPAD_DOWN && sel < opts.size() - 1) sel++; else if (k == KeyEvent.KEYCODE_DPAD_UP && sel > 0) sel--;
        else if (k == KeyEvent.KEYCODE_DPAD_CENTER && sel < opts.size()) { Opt o = opts.get(sel); if (!o.stay) close(); if (o.run != null) o.run.run(); return; }
        draw();
    }
    void close() { if (!open()) return; dim.animate().alpha(0f).setDuration(140).withEndAction(() -> dim.setVisibility(View.GONE)).start(); }

    // ---------------------------------------------------------------- hold OK on a card
    void cardOptions(Item it) {
        List<Opt> o = new ArrayList<>(); MusicPlayer mp = a.mp;
        switch (it.kind) {
            case "video":
                o.add(new Opt("play", "Play", null, () -> a.openItem(it), false));
                o.add(new Opt("prev", "Play from start", null, () -> a.vp.play(it, it.ctx, 0, -1), false));
                o.add(new Opt("music", "Play as song", null, () -> mp.play(new ArrayList<>(Collections.singletonList(a.ytSong(it))), 0, "YouTube", 0), false));
                if (!it.authorId.isEmpty()) o.add(new Opt("user", "Go to channel", it.author, () -> a.open("channel", it.authorId), false));
                if (a.vp.resumeAt(it.id) > 0) o.add(new Opt("check", "Remove from Continue watching", null, () -> { JSONArray r = a.arr("resume"), n = new JSONArray(); for (int i = 0; i < r.length(); i++) if (!it.id.equals(r.optJSONObject(i).optString("id"))) n.put(r.opt(i)); a.put("resume", n); a.CACHE.remove("v:cont"); a.toast("Removed"); a.show(a.page, a.pageArg); }, false));
                break;
            case "song":
                o.add(new Opt("play", "Play", null, () -> a.openItem(it), false));
                o.add(new Opt("next", "Play next", null, () -> mp.playNext(it), false));
                o.add(new Opt("list", "Add to queue", null, () -> mp.enqueue(it), false));
                o.add(new Opt("radio", "Start radio", null, () -> mp.startRadio(it), false));
                if (!it.albumId.isEmpty()) o.add(new Opt("album", "Go to album", it.album, () -> a.open("album", it.albumId), false));
                if (!it.artistId.isEmpty()) o.add(new Opt("user", "Go to artist", it.author, () -> a.open("artist", it.artistId), false));
                if (it.id.startsWith("yt:") && !it.authorId.isEmpty()) o.add(new Opt("user", "Go to channel", it.author, () -> a.open("channel", it.authorId), false));
                o.add(new Opt("tv", "Watch the video", null, () -> mp.watch(it), false));
                o.add(new Opt(mp.liked(it) ? "heartF" : "heart", mp.liked(it) ? "Remove from Liked songs" : "Like", null, () -> mp.like(it), false));
                o.add(new Opt("plus", mp.saved(it) ? "Remove from Saved for later" : "Save for later", null, () -> mp.save(it), false));
                break;
            case "album": case "playlist":
                o.add(new Opt("play", "Play", null, () -> playAll(it, false), false));
                o.add(new Opt("shuffle", "Shuffle", null, () -> playAll(it, true), false));
                o.add(new Opt("list", "Add to queue", null, () -> addAll(it), false));
                o.add(new Opt("lib", "Open", null, () -> a.openItem(it), false));
                if (it.kind.equals("album") && !it.artistId.isEmpty()) o.add(new Opt("user", "Go to artist", it.author, () -> a.open("artist", it.artistId), false));
                if (it.kind.equals("album")) o.add(new Opt("star", "Like album", null, () -> Net.IO.execute(() -> { try { Net.fetch(MainActivity.nd("star", "albumId=" + MainActivity.enc(it.id))); a.CACHE.remove("m:lal"); Net.MAIN.post(() -> a.toast("Added to Liked albums")); } catch (Exception ignored) { } }), false));
                break;
            case "artist":
                o.add(new Opt("user", "Open", null, () -> a.openItem(it), false));
                o.add(new Opt("radio", "Artist radio", null, () -> Net.IO.execute(() -> { try { List<Item> l = a.songs(MainActivity.ndl(MainActivity.ndj("getTopSongs", "artist=" + MainActivity.enc(it.title) + "&count=20"), "topSongs", "song")); Net.MAIN.post(() -> { if (l.isEmpty()) a.toast("Nothing to play"); else { a.mp.play(new ArrayList<>(l.subList(0, 1)), 0, it.title + " radio", 0); a.mp.radio(false); } }); } catch (Exception ignored) { } }), false));
                break;
            case "channel":
                o.add(new Opt("user", "Open channel", null, () -> a.openItem(it), false)); break;
            case "ypl":
                o.add(new Opt("lib", "Open", null, () -> a.openItem(it), false)); break;
            default: if (it.open != null) o.add(new Opt("play", "Open", null, it.open, false));
        }
        if (!o.isEmpty()) show(it.title, it.sub, o);
    }
    void playAll(Item it, boolean shuffle) { Net.IO.execute(() -> { try { List<Item> l = tracks(it); if (shuffle) Collections.shuffle(l); Net.MAIN.post(() -> { if (!l.isEmpty()) a.mp.play(l, 0, it.title, 0); }); } catch (Exception e) { Net.MAIN.post(() -> a.toast("Couldn't load that")); } }); }
    void addAll(Item it) { Net.IO.execute(() -> { try { List<Item> l = tracks(it); Net.MAIN.post(() -> { for (Item s : l) a.mp.enqueue(s); }); } catch (Exception ignored) { } }); }
    List<Item> tracks(Item it) throws Exception { return it.kind.equals("album") ? a.songs(MainActivity.ndl(MainActivity.ndj("getAlbum", "id=" + MainActivity.enc(it.id)), "album", "song")) : a.songs(MainActivity.ndl(MainActivity.ndj("getPlaylist", "id=" + MainActivity.enc(it.id)), "playlist", "entry")); }

    // ---------------------------------------------------------------- Settings
    void settings() {
        List<Opt> o = new ArrayList<>();
        o.add(new Opt("user", "Signed in as", a.meName + " (guest)", null, true));
        o.add(cycle("home", "Start in", "startIn", new String[][]{{"video", "Video"}, {"music", "Music"}}, "video"));
        o.add(toggle("tv", "Hide music videos on Home", "nomusic", true));
        o.add(toggle("clock", "Resume where you left off", "resume", true));
        o.add(toggle("next", "Autoplay next video", "autonext", true));
        o.add(cycle("gear", "Video quality", "maxh", new String[][]{{"auto", "Auto"}, {"2160", "2160p"}, {"1440", "1440p"}, {"1080", "1080p"}, {"720", "720p"}, {"480", "480p"}}, "auto"));
        o.add(cycle("vol", "Audio track", "audio", new String[][]{{"orig", "Original"}, {"en", "English"}, {"hi", "Hindi"}}, "orig"));
        o.add(cycle("cc", "Captions", "cc", new String[][]{{"off", "Off"}, {"en", "English"}, {"hi", "Hindi"}, {"auto", "Any"}}, "off"));
        o.add(cycle("music", "Music quality", "mq", new String[][]{{"raw", "Lossless"}, {"320", "320 kbps"}, {"192", "192 kbps"}, {"128", "128 kbps"}}, "raw"));
        o.add(toggle("radio", "Autoplay radio when the queue ends", "radio", true));
        o.add(new Opt("check", "Clear resume points", null, () -> { a.put("resume", new JSONArray()); a.CACHE.remove("v:cont"); a.toast("Resume points cleared"); }, false));
        o.add(new Opt("phone", "Phone remote", "adi@yt app → Play on TV", null, true));
        o.add(new Opt("spark", "Version", "2.1 native", null, true));
        reopen = this::settings; int keep = open() ? sel : 0; show("Settings", "adi@tv on this TV", o); sel = Math.min(keep, o.size() - 1); draw();
    }
    Opt cycle(String icon, String label, String key, String[][] vals, String def) { String cur = a.S(key, def); int at = 0; for (int i = 0; i < vals.length; i++) if (vals[i][0].equals(cur)) at = i; final int n = (at + 1) % vals.length;
        return new Opt(icon, label, vals[at][1], () -> { a.prefs.edit().putString("s:" + key, vals[n][0]).apply(); if (key.equals("maxh") || key.equals("audio")) a.vp.applyTracks(); settings(); }, true); }
    Opt toggle(String icon, String label, String key, boolean def) { boolean on = a.SB(key, def); return new Opt(icon, label, on ? "On" : "Off", () -> { a.prefs.edit().putBoolean("s:" + key, !on).apply(); if (key.equals("nomusic")) a.CACHE.clear(); settings(); }, true); }
}
