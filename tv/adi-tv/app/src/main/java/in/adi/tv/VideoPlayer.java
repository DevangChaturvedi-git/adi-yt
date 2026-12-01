package in.adi.tv;

import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;
import in.adi.tv.MainActivity.Item;

/** The video player: controls bar, up-next row, autoplay countdown, captions, quality / audio / speed, chapters,
 *  storyboard previews while seeking, SponsorBlock, resume points, and "play as song". */
final class VideoPlayer {
    final MainActivity a; ExoPlayer p; FrameLayout root, bar, upBox, cdBox; SurfaceView surface; TextView titleV, chanV, timeV, ccV, chapV, cdTitle, cdCount, seekT; View fill, buffered; LinearLayout btns, upTrack; ImageView sbV;
    Item it; List<Item> ctx = new ArrayList<>(), recs = new ArrayList<>(); JSONObject info; final List<long[]> segs = new ArrayList<>(); final List<Object[]> chaps = new ArrayList<>(); List<Object[]> cues = new ArrayList<>(); JSONArray caps = new JSONArray();
    String mode = "hidden"; int bi = 0, ui = 0; boolean fallback, ccOn; String ccLang = ""; long seekTo = -1; int cd; JSONObject sb;
    static final String[][] BTN = {{"play", "Play"}, {"back10", "Back 10s"}, {"fwd10", "Forward 10s"}, {"next", "Next video"}, {"cc", "Captions"}, {"music", "Play as song"}, {"user", "Go to channel"}, {"gear", "Settings"}};

    VideoPlayer(MainActivity a) {
        this.a = a; root = new FrameLayout(a); root.setBackgroundColor(Color.BLACK); root.setVisibility(View.GONE);
        surface = new SurfaceView(a); root.addView(surface, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        ccV = a.text("", 34, Color.WHITE, true, false); ccV.setGravity(Gravity.CENTER); ccV.setShadowLayer(Ui.px(6), 0, Ui.px(2), Color.BLACK); ccV.setBackground(new Ui.Round(0x99000000, Ui.px(10))); ccV.setPadding(Ui.px(18), Ui.px(8), Ui.px(18), Ui.px(8)); ccV.setVisibility(View.GONE);
        FrameLayout.LayoutParams cl = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL); cl.bottomMargin = Ui.px(90); root.addView(ccV, cl);
        // the controls: one gradient at the bottom, the title, a progress line, a row of round buttons
        bar = new FrameLayout(a) { @Override public boolean hasOverlappingRendering() { return false; } };
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[]{0xF2000000, 0xB3000000, 0x00000000}); bar.setBackground(g);
        LinearLayout col = new LinearLayout(a); col.setOrientation(LinearLayout.VERTICAL); col.setClipChildren(false); col.setPadding(Ui.px(MainActivity.M), Ui.px(120), Ui.px(MainActivity.M), Ui.px(60));
        chapV = a.text("", 18, a.T.acc, true, false); chapV.setLetterSpacing(0.12f); col.addView(chapV);
        titleV = a.text("", 44, Color.WHITE, true, false); titleV.setMaxLines(2); titleV.setEllipsize(TextUtils.TruncateAt.END); col.addView(titleV, MainActivity.lpm(-1, -2, 8));
        chanV = a.text("", 22, 0xCCFFFFFF, false, false); col.addView(chanV, MainActivity.lpm(-1, -2, 10));
        FrameLayout track = new FrameLayout(a); track.setBackground(new Ui.Round(0x33FFFFFF, Ui.px(3))); buffered = new View(a); buffered.setBackground(new Ui.Round(0x4DFFFFFF, Ui.px(3))); fill = new View(a); fill.setBackground(new Ui.Round(Color.WHITE, Ui.px(3)));
        track.addView(buffered, new FrameLayout.LayoutParams(0, -1)); track.addView(fill, new FrameLayout.LayoutParams(0, -1)); col.addView(track, MainActivity.lpm(-1, Ui.px(6), 30));
        LinearLayout under = new LinearLayout(a); under.setGravity(Gravity.CENTER_VERTICAL); timeV = a.text("", 20, 0xCCFFFFFF, false, false); under.addView(timeV, new LinearLayout.LayoutParams(0, -2, 1f));
        btns = new LinearLayout(a); btns.setClipChildren(false); for (String[] b : BTN) { FrameLayout c = new FrameLayout(a); ImageView i = new ImageView(a); i.setImageDrawable(new Ui.Icon(b[0], Color.WHITE)); FrameLayout.LayoutParams il = new FrameLayout.LayoutParams(Ui.px(26), Ui.px(26), Gravity.CENTER); c.addView(i, il);
            c.setBackground(new Ui.Round(0x26FFFFFF, Ui.px(34))); LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(Ui.px(68), Ui.px(68)); l.leftMargin = Ui.px(14); btns.addView(c, l); }
        under.addView(btns); col.addView(under, MainActivity.lpm(-1, -2, 22));
        seekT = a.text("", 19, Color.WHITE, true, false); col.addView(seekT, MainActivity.lpm(-2, -2, 8));
        bar.addView(col, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM)); root.addView(bar, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        sbV = new ImageView(a); sbV.setScaleType(ImageView.ScaleType.FIT_XY); sbV.setBackground(new Ui.Round(Color.BLACK, Ui.px(10), Color.WHITE, Ui.px(3))); sbV.setPadding(Ui.px(3), Ui.px(3), Ui.px(3), Ui.px(3)); sbV.setVisibility(View.GONE);
        root.addView(sbV, new FrameLayout.LayoutParams(Ui.px(320), Ui.px(180), Gravity.BOTTOM));
        // up next: a row of videos above the controls
        upBox = new FrameLayout(a); upBox.setClipChildren(false); upBox.setVisibility(View.GONE); LinearLayout uc = new LinearLayout(a); uc.setOrientation(LinearLayout.VERTICAL); uc.setClipChildren(false); uc.setPadding(Ui.px(MainActivity.M), 0, 0, 0);
        uc.addView(a.text("Up next", 28, Color.WHITE, true, false)); upTrack = new LinearLayout(a); upTrack.setClipChildren(false); upTrack.setPadding(0, Ui.px(24), 0, 0); uc.addView(upTrack, new LinearLayout.LayoutParams(-2, -2));
        upBox.addView(uc); FrameLayout.LayoutParams ul = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM); ul.bottomMargin = Ui.px(60); root.addView(upBox, ul);
        // autoplay countdown card
        cdBox = new FrameLayout(a); cdBox.setBackground(new Ui.Round(0xF21C1D22, Ui.px(24), 0x33FFFFFF, Ui.px(1.5f))); cdBox.setPadding(Ui.px(30), Ui.px(24), Ui.px(30), Ui.px(26)); cdBox.setVisibility(View.GONE);
        LinearLayout cc = new LinearLayout(a); cc.setOrientation(LinearLayout.VERTICAL); cdCount = a.text("", 18, a.T.acc, true, false); cdCount.setLetterSpacing(0.12f); cc.addView(cdCount); cdTitle = a.text("", 28, Color.WHITE, true, false); cdTitle.setMaxLines(2); cdTitle.setEllipsize(TextUtils.TruncateAt.END); cc.addView(cdTitle, MainActivity.lpm(Ui.px(560), -2, 10));
        cc.addView(a.text("OK to play now  ·  Back to stay", 18, 0x99FFFFFF, false, false), MainActivity.lpm(-2, -2, 14)); cdBox.addView(cc);
        FrameLayout.LayoutParams cdl = new FrameLayout.LayoutParams(-2, -2, Gravity.END | Gravity.BOTTOM); cdl.rightMargin = Ui.px(MainActivity.M); cdl.bottomMargin = Ui.px(120); root.addView(cdBox, cdl);
        a.root.addView(root, new FrameLayout.LayoutParams(-1, -1));
    }
    boolean open() { return root.getVisibility() == View.VISIBLE; }
    ExoPlayer player() {
        if (p != null) return p;
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setUserAgent("adi@tv native").setDefaultRequestProperties(Collections.singletonMap("X-Adi-Tv", Net.KEY)).setAllowCrossProtocolRedirects(true);
        p = new ExoPlayer.Builder(a).setMediaSourceFactory(new DefaultMediaSourceFactory(http)).build(); applyTracks();
        p.addListener(new Player.Listener() {
            @Override public void onPlayerError(PlaybackException e) { android.util.Log.w("adi", "video error " + e.getErrorCodeName());
                if (it != null && !fallback && !live()) { fallback = true; long t = p.getCurrentPosition(); boolean go = p.getPlayWhenReady(); p.setMediaItem(MediaItem.fromUri(Net.BASE + "/latest_version?id=" + it.id + "&itag=18&local=true")); p.prepare(); p.seekTo(t); p.setPlayWhenReady(go); }
                else a.toast("That video didn't play"); }
            @Override public void onIsPlayingChanged(boolean playing) { icon(0, playing ? "pause" : "play"); Connect.report(a); if (playing) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
            @Override public void onPlaybackStateChanged(int s) { if (s == Player.STATE_ENDED && open()) ended(); }
        });
        return p;
    }
    boolean live() { return it != null && it.raw != null && it.raw.optBoolean("liveNow"); }
    void applyTracks() { if (p == null) return; String mh = a.S("maxh", "auto"), au = a.S("audio", "orig");
        androidx.media3.common.TrackSelectionParameters.Builder b = p.getTrackSelectionParameters().buildUpon().setMaxVideoSize(Integer.MAX_VALUE, mh.equals("auto") ? Integer.MAX_VALUE : Integer.parseInt(mh));
        if (au.equals("orig")) b.setPreferredAudioLanguage(null).setPreferredAudioRoleFlags(C.ROLE_FLAG_MAIN); else b.setPreferredAudioLanguage(au).setPreferredAudioRoleFlags(0); p.setTrackSelectionParameters(b.build()); }

    /** start a video; startMs -1 = resume where you left off (if that setting is on) */
    void play(Item v, List<Item> list, long startMs, int unused) { android.util.Log.i("adi", "video play " + v.id + " at " + startMs);
        if (a.mp.playing()) a.mp.pause(); a.sheet.close();
        queue.remove(v); for (int i = queue.size() - 1; i >= 0; i--) if (queue.get(i).id.equals(v.id)) queue.remove(i);
        it = v; ctx = list == null ? new ArrayList<>() : new ArrayList<>(list); recs.clear(); info = null; fallback = false; segs.clear(); chaps.clear(); cues.clear(); caps = new JSONArray(); sb = null; ccOn = false; ccV.setVisibility(View.GONE); cdBox.setVisibility(View.GONE); Net.MAIN.removeCallbacks(cdTick);
        titleV.setText(v.title); chanV.setText(v.author); chapV.setText(""); timeV.setText(""); fill.getLayoutParams().width = 0; fill.requestLayout();
        root.setVisibility(View.VISIBLE); root.setAlpha(0f); root.animate().alpha(1f).setDuration(200).start();
        ExoPlayer pl = player(); pl.setVideoSurfaceView(surface); pl.setPlaybackSpeed(1f);
        long st = startMs >= 0 ? startMs : a.SB("resume", true) ? resumeAt(v.id) * 1000 : 0; final Item me = v;
        Net.IO.execute(() -> { JSONObject d = null; try { d = MainActivity.apio("/api/v1/videos/" + v.id + "?fields=title,author,authorId,lengthSeconds,viewCount,publishedText,description,liveNow,hlsUrl,recommendedVideos,captions,storyboards"); } catch (Exception ignored) { } final JSONObject fd = d;
            Net.MAIN.post(() -> { if (it != me) return; info = fd; if (fd != null) { if (it.title.isEmpty()) it.title = fd.optString("title"); it.author = fd.optString("author", it.author); it.authorId = fd.optString("authorId", it.authorId); it.dur = fd.optInt("lengthSeconds", it.dur); if (it.raw == null) it.raw = fd; else try { it.raw.put("liveNow", fd.optBoolean("liveNow")); } catch (Exception ignored) { }
                    titleV.setText(it.title); chanV.setText(TextUtils.join("  ·  ", MainActivity.nonEmpty(it.author, fd.optLong("viewCount") > 0 ? MainActivity.num(fd.optLong("viewCount")) + " views" : "", fd.optString("publishedText"))));
                    recs = a.videos(fd.optJSONArray("recommendedVideos")); caps = fd.optJSONArray("captions") == null ? new JSONArray() : fd.optJSONArray("captions"); parseChapters(fd.optString("description")); pickStoryboard(fd); drawUpNext(); }
                if (live() && fd != null && !fd.optString("hlsUrl").isEmpty()) { pl.setMediaItem(new MediaItem.Builder().setUri(Net.BASE + MainActivity.fixUrl(fd.optString("hlsUrl")).replaceFirst("^https?://[^/]+", "")).setMimeType(MimeTypes.APPLICATION_M3U8).build()); pl.prepare(); pl.play(); }
                else { pl.setMediaItem(new MediaItem.Builder().setUri(Net.BASE + "/companion/api/manifest/dash/id/" + it.id + "?local=true").setMimeType(MimeTypes.APPLICATION_MPD).build()); pl.prepare(); if (st > 0) pl.seekTo(st); pl.play(); }
                String cc = a.S("cc", "off"); if (!cc.equals("off") && caps.length() > 0) captions(cc, false); }); });
        Net.IO.execute(() -> { try { JSONArray s = new JSONArray(Net.text("https://sponsor.ajay.app/api/skipSegments?videoID=" + v.id + "&categories=" + MainActivity.enc("[\"sponsor\",\"selfpromo\",\"interaction\"]")));
            List<long[]> l = new ArrayList<>(); for (int i = 0; i < s.length(); i++) { JSONArray x = s.getJSONObject(i).getJSONArray("segment"); l.add(new long[]{(long) (x.getDouble(0) * 1000), (long) (x.getDouble(1) * 1000)}); } Net.MAIN.post(() -> { if (it == me) segs.addAll(l); }); } catch (Exception ignored) { } });
        Net.IO.execute(() -> { try { Net.post("/api/v1/auth/history/" + v.id, "{}"); } catch (Exception ignored) { } });
        controls(); Net.MAIN.removeCallbacks(tick); Net.MAIN.post(tick); Connect.report(a);
    }
    long resumeAt(String id) { JSONArray r = a.arr("resume"); for (int i = 0; i < r.length(); i++) { JSONObject o = r.optJSONObject(i); if (id.equals(o.optString("id"))) { long t = o.optLong("t"), d = o.optLong("d"); return d > 0 && t > d * 0.95 ? 0 : Math.max(0, t - 3); } } return 0; }
    void saveResume() { if (it == null || p == null || live()) return; long t = p.getCurrentPosition() / 1000, d = Math.max(0, p.getDuration()) / 1000; if (t < 10) return;
        JSONArray r = a.arr("resume"), o = new JSONArray(); for (int i = 0; i < r.length(); i++) if (!it.id.equals(r.optJSONObject(i).optString("id"))) o.put(r.opt(i));
        try { o.put(new JSONObject().put("id", it.id).put("t", t).put("d", d).put("title", it.title).put("author", it.author)); } catch (Exception ignored) { } while (o.length() > 200) o.remove(0); a.put("resume", o); a.CACHE.remove("v:cont"); }

    // ---------------------------------------------------------------- the clock: progress, sponsor skips, captions, chapters
    final Runnable tick = new Runnable() { int n; public void run() {
        if (!open() || p == null) return; long t = p.getCurrentPosition(), d = p.getDuration();
        for (long[] s : segs) if (t >= s[0] && t < s[1] - 500) { p.seekTo(s[1]); a.toast("Skipped a sponsor"); break; }
        if (ccOn) { String c = ""; for (Object[] q : cues) if (t >= (long) q[0] && t < (long) q[1]) { c = (String) q[2]; break; } ccV.setText(c); ccV.setVisibility(c.isEmpty() ? View.GONE : View.VISIBLE);
            ((FrameLayout.LayoutParams) ccV.getLayoutParams()).bottomMargin = Ui.px(mode.equals("hidden") ? 90 : 420); }
        if (!mode.equals("hidden")) progress(seekTo >= 0 ? seekTo : t, d);
        if (++n % 10 == 0) { saveResume(); } Net.MAIN.postDelayed(this, 500); } };
    void progress(long t, long d) {
        View tr = (View) fill.getParent(); int w = tr.getWidth(); if (d > 0 && w > 0) { fill.getLayoutParams().width = (int) (w * Math.min(1, t / (double) d)); buffered.getLayoutParams().width = (int) (w * Math.min(1, p.getBufferedPosition() / (double) d)); fill.requestLayout(); }
        timeV.setText(live() ? "● LIVE" : MainActivity.dur((int) (t / 1000)) + "  /  " + MainActivity.dur((int) (Math.max(0, d) / 1000)) + (p.getPlaybackParameters().speed != 1f ? "   ·   " + p.getPlaybackParameters().speed + "×" : ""));
        Object[] ch = null; for (Object[] c : chaps) if (t >= (long) c[0]) ch = c; chapV.setText(ch == null ? (live() ? "LIVE" : "") : ((String) ch[1]).toUpperCase(Locale.ROOT));
    }
    void parseChapters(String desc) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?m)^\\s*(?:\\d+[.)]\\s*)?\\(?((?:\\d{1,2}:)?\\d{1,2}:\\d{2})\\)?\\s*[-–—:|]?\\s*(.{2,80})$").matcher(desc == null ? "" : desc);
        while (m.find()) { String[] parts = m.group(1).split(":"); long s = 0; for (String x : parts) s = s * 60 + Long.parseLong(x); chaps.add(new Object[]{s * 1000, m.group(2).trim()}); }
        if (chaps.size() < 3 || (long) chaps.get(0)[0] != 0) chaps.clear();
    }
    void pickStoryboard(JSONObject d) { JSONArray s = d.optJSONArray("storyboards"); JSONObject best = null; for (int i = 0; s != null && i < s.length(); i++) { JSONObject x = s.optJSONObject(i); if (x.optString("templateUrl").isEmpty() || x.optInt("count") == 0) continue; if (best == null || Math.abs(x.optInt("width") - 320) < Math.abs(best.optInt("width") - 320)) best = x; } sb = best; }
    final Map<String, Bitmap> sheets = new HashMap<>();
    void preview(long t) {
        if (sb == null || seekTo < 0) { sbV.setVisibility(View.GONE); return; }
        int cols = sb.optInt("storyboardWidth", 5), rws = sb.optInt("storyboardHeight", 5), count = sb.optInt("count"); long iv = sb.optLong("interval", 0); if (iv <= 0 && count > 0) iv = Math.max(1, p.getDuration() / count);
        int idx = (int) Math.min(count - 1, t / Math.max(1, iv)), per = cols * rws, sh = idx / per, cell = idx % per; String url = sb.optString("templateUrl").replaceFirst("^https?://[^/]+", "").replace("$M", String.valueOf(sh));
        View tr = (View) fill.getParent(); int[] loc = new int[2]; tr.getLocationOnScreen(loc); long d = Math.max(1, p.getDuration()); int x = loc[0] + (int) (tr.getWidth() * (t / (double) d)) - Ui.px(160);
        FrameLayout.LayoutParams l = (FrameLayout.LayoutParams) sbV.getLayoutParams(); l.leftMargin = Math.max(Ui.px(40), Math.min(a.root.getWidth() - Ui.px(360), x)); l.bottomMargin = a.root.getHeight() - loc[1] + Ui.px(20); sbV.setLayoutParams(l);
        Bitmap b = sheets.get(url); if (b != null) { show(b, cell, cols, rws); return; }
        sheets.put(url, null); Net.IO.execute(() -> { try { byte[] raw = Net.cached(url); Bitmap bm = BitmapFactory.decodeByteArray(raw, 0, raw.length); if (bm != null) Net.MAIN.post(() -> { sheets.put(url, bm); if (seekTo >= 0) preview(seekTo); }); } catch (Exception ignored) { } });
    }
    void show(Bitmap b, int cell, int cols, int rws) { int w = b.getWidth() / cols, h = b.getHeight() / rws; sbV.setImageBitmap(Bitmap.createBitmap(b, (cell % cols) * w, (cell / cols) * h, w, h)); sbV.setVisibility(View.VISIBLE); }

    // ---------------------------------------------------------------- captions
    void captions(String lang, boolean say) {
        if (lang.equals("off")) { ccOn = false; ccV.setVisibility(View.GONE); if (say) a.toast("Captions off"); icon(4, "cc"); return; }
        JSONObject c = null; for (int i = 0; i < caps.length(); i++) { JSONObject x = caps.optJSONObject(i); if (x.optString("language_code").equals(lang)) { c = x; break; } }
        if (c == null) for (int i = 0; i < caps.length(); i++) { JSONObject x = caps.optJSONObject(i); if (x.optString("language_code").startsWith(lang)) { c = x; break; } }
        if (c == null && caps.length() > 0 && lang.equals("auto")) c = caps.optJSONObject(0); if (c == null) { if (say) a.toast("No captions for this video"); return; } final JSONObject fc = c; final Item me = it;
        Net.IO.execute(() -> { List<Object[]> l = null; for (String u : new String[]{fc.optString("url").startsWith("/api/v1/captions") ? "/companion" + fc.optString("url") : null, fc.optString("url")}) { if (u == null) continue; try { String t = Net.text(u); if (t.startsWith("WEBVTT")) { l = vtt(t); break; } } catch (Exception ignored) { } }
            final List<Object[]> fl = l; Net.MAIN.post(() -> { if (it != me) return; if (fl == null) { a.toast("Captions didn't load"); return; } cues = fl; ccOn = true; ccLang = fc.optString("language_code"); if (say) a.toast("Captions · " + fc.optString("label")); }); });
    }
    static long ts(String s) { String[] p = s.trim().replace(',', '.').split(":"); double t = 0; for (String x : p) t = t * 60 + Double.parseDouble(x); return (long) (t * 1000); }
    static List<Object[]> vtt(String t) { List<Object[]> l = new ArrayList<>(); String[] blocks = t.replace("\r", "").split("\n\n");
        for (String b : blocks) { String[] lines = b.split("\n"); for (int i = 0; i < lines.length; i++) if (lines[i].contains("-->")) { String[] se = lines[i].split("-->"); StringBuilder tx = new StringBuilder(); for (int k = i + 1; k < lines.length; k++) { if (tx.length() > 0) tx.append('\n'); tx.append(lines[k].replaceAll("<[^>]+>", "")); }
            try { String txt = tx.toString().trim(); if (!txt.isEmpty()) l.add(new Object[]{ts(se[0]), ts(se[1].trim().split(" ")[0]), txt}); } catch (Exception ignored) { } break; } }
        // auto captions repeat the previous line: keep only the newest line of each cue
        for (int i = 1; i < l.size(); i++) { String prev = (String) l.get(i - 1)[2], cur = (String) l.get(i)[2]; if (cur.startsWith(prev + "\n")) l.get(i)[2] = cur.substring(prev.length() + 1); } return l; }

    // ---------------------------------------------------------------- controls and keys
    void icon(int i, String name) { ((Ui.Icon) ((ImageView) ((FrameLayout) btns.getChildAt(i)).getChildAt(0)).getDrawable()).name = name; ((ImageView) ((FrameLayout) btns.getChildAt(i)).getChildAt(0)).invalidate(); }
    void controls() { mode = "controls"; bar.animate().cancel(); bar.setVisibility(View.VISIBLE); bar.animate().alpha(1f).translationY(0).setDuration(200).start(); upBox.setVisibility(View.GONE); focusBtn(); Net.MAIN.removeCallbacks(hide); Net.MAIN.postDelayed(hide, 6000); }
    final Runnable hide = () -> { if (p != null && p.isPlaying() && mode.equals("controls")) { mode = "hidden"; bar.animate().alpha(0f).translationY(Ui.px(40)).setDuration(260).withEndAction(() -> bar.setVisibility(View.INVISIBLE)).start(); } };
    void focusBtn() { for (int i = 0; i < btns.getChildCount(); i++) { FrameLayout c = (FrameLayout) btns.getChildAt(i); boolean f = i == bi && mode.equals("controls"); c.setBackground(new Ui.Round(f ? Color.WHITE : (i == 4 && ccOn ? 0x660A84FF : 0x26FFFFFF), Ui.px(34)));
        ((Ui.Icon) ((ImageView) c.getChildAt(0)).getDrawable()).color(f ? 0xFF0B0C10 : Color.WHITE); c.animate().scaleX(f ? 1.12f : 1f).scaleY(f ? 1.12f : 1f).setDuration(140).start(); }
        seekT.setText(mode.equals("controls") ? BTN[bi][1] : ""); }
    void drawUpNext() { upTrack.removeAllViews(); List<Item> l = upNext(); for (Item v : l) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2); lp.rightMargin = Ui.px(MainActivity.GAP); upTrack.addView(a.tile(v, "v"), lp); } }
    final List<Item> queue = new ArrayList<>();   // videos sent from a phone with "add to TV queue"
    List<Item> upNext() { List<Item> l = new ArrayList<>(queue); int at = -1; for (int i = 0; i < ctx.size(); i++) if (ctx.get(i).id.equals(it.id)) at = i; for (int i = at + 1; at >= 0 && i < ctx.size() && l.size() < 4; i++) l.add(ctx.get(i)); for (Item r : recs) if (l.size() < 12) l.add(r); return l; }
    void focusUp() { for (int i = 0; i < upTrack.getChildCount(); i++) { View t = ((ViewGroup) upTrack.getChildAt(i)).getChildAt(0); boolean f = i == ui; t.setForeground(f ? new Ui.Ring(Ui.px(18), Color.WHITE, 0) : null); t.animate().scaleX(f ? 1.08f : 1f).scaleY(f ? 1.08f : 1f).setDuration(180).start(); }
        View c = upTrack.getChildAt(ui); if (c != null) upTrack.animate().translationX(-Math.max(0, c.getLeft() - Ui.px(500))).setDuration(200).start(); }
    void key(int k) {
        Net.MAIN.removeCallbacks(hide); if (mode.equals("controls")) Net.MAIN.postDelayed(hide, 6000);
        if (cdBox.getVisibility() == View.VISIBLE) { if (k == KeyEvent.KEYCODE_DPAD_CENTER) { Net.MAIN.removeCallbacks(cdTick); next(); } return; }
        boolean lr = k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT;
        if (mode.equals("hidden")) {
            if (k == KeyEvent.KEYCODE_DPAD_CENTER) { bi = 0; controls(); }
            else if (lr && !live()) { controls(); scrub(k == KeyEvent.KEYCODE_DPAD_RIGHT ? 10000 : -10000); }
            else if (k == KeyEvent.KEYCODE_DPAD_DOWN && !upNext().isEmpty()) upNextMode();
            else { bi = 0; controls(); } return; }
        if (mode.equals("upnext")) {
            if (k == KeyEvent.KEYCODE_DPAD_RIGHT && ui < upTrack.getChildCount() - 1) ui++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && ui > 0) ui--;
            else if (k == KeyEvent.KEYCODE_DPAD_UP) { controls(); return; } else if (k == KeyEvent.KEYCODE_DPAD_CENTER) { List<Item> l = upNext(); if (ui < l.size()) { saveResume(); play(l.get(ui), ctx.isEmpty() ? l : ctx, -1, -1); } return; }
            focusUp(); return; }
        if (k == KeyEvent.KEYCODE_DPAD_RIGHT && bi < BTN.length - 1) bi++; else if (k == KeyEvent.KEYCODE_DPAD_LEFT && bi > 0) bi--;
        else if (k == KeyEvent.KEYCODE_DPAD_DOWN) { if (!upNext().isEmpty()) upNextMode(); return; }
        else if (k == KeyEvent.KEYCODE_DPAD_UP) { if (!live()) { bi = 1; } }
        else if (k == KeyEvent.KEYCODE_DPAD_CENTER) { action(BTN[bi][0]); return; }
        focusBtn();
    }
    void upNextMode() { mode = "upnext"; ui = 0; bar.animate().alpha(0f).setDuration(160).withEndAction(() -> bar.setVisibility(View.INVISIBLE)).start(); upBox.setVisibility(View.VISIBLE); upBox.setTranslationY(Ui.px(40)); upBox.setAlpha(0f); upBox.animate().alpha(1f).translationY(0).setDuration(220).start(); focusUp(); }
    void action(String b) {
        switch (b) {
            case "play": toggle(); break;
            case "back10": scrub(-10000); break;
            case "fwd10": scrub(10000); break;
            case "next": next(); break;
            case "cc": if (ccOn) captions("off", true); else { if (caps.length() == 0) a.toast("No captions for this video"); else if (caps.length() == 1) captions(caps.optJSONObject(0).optString("language_code"), true); else ccMenu(); } focusBtn(); break;
            case "music": asSong(); break;
            case "user": if (!it.authorId.isEmpty()) { String id = it.authorId; close(); a.open("channel", id); } break;
            case "gear": options(); break;
        }
    }
    void toggle() { if (p == null) return; if (p.isPlaying()) p.pause(); else p.play(); }
    /** left/right while watching: move a seek point (with a storyboard preview), jump there when you stop pressing */
    void scrub(long by) { if (p == null || live()) return; long d = p.getDuration(); if (seekTo < 0) seekTo = p.getCurrentPosition(); seekTo = Math.max(0, Math.min(d > 0 ? d - 1000 : Long.MAX_VALUE, seekTo + by)); progress(seekTo, d); preview(seekTo);
        Net.MAIN.removeCallbacks(seekGo); Net.MAIN.postDelayed(seekGo, 650); }
    final Runnable seekGo = () -> { if (seekTo >= 0 && p != null) p.seekTo(seekTo); seekTo = -1; sbV.setVisibility(View.GONE); };
    void next() { List<Item> l = upNext(); cdBox.setVisibility(View.GONE); if (l.isEmpty()) { a.toast("Nothing up next"); return; } saveResume(); play(l.get(0), ctx.isEmpty() ? null : ctx, -1, -1); }
    void ended() { saveResume(); List<Item> l = upNext(); if (l.isEmpty() || !a.SB("autonext", true)) { controls(); return; } cd = 8; cdTitle.setText(l.get(0).title); cdBox.setVisibility(View.VISIBLE); cdBox.setAlpha(0f); cdBox.animate().alpha(1f).setDuration(220).start(); Net.MAIN.post(cdTick); }
    final Runnable cdTick = new Runnable() { public void run() { if (cdBox.getVisibility() != View.VISIBLE) return; if (cd <= 0) { next(); return; } cdCount.setText("UP NEXT IN " + cd); cd--; Net.MAIN.postDelayed(this, 1000); } };
    /** "play as song": your library's copy if there is one, else the video's audio, from the same moment */
    void asSong() {
        long t = p == null ? 0 : p.getCurrentPosition(); Item v = it; close();
        Net.IO.execute(() -> { Item s = null; try { String q = v.title.replaceAll("(?i)\\(.*?(official|video|audio|lyric).*?\\)|\\[.*?\\]|official (music )?video|lyrics?", "").replaceAll("\\s+", " ").trim();
            JSONObject x = MainActivity.ndj("search3", "query=" + MainActivity.enc(q.split("[|\\-–]")[q.contains(" - ") ? 1 : 0].trim()) + "&songCount=8&albumCount=0&artistCount=0").optJSONObject("searchResult3"); JSONArray ss = x == null ? null : x.optJSONArray("song");
            for (int i = 0; ss != null && i < ss.length(); i++) { JSONObject o = ss.getJSONObject(i); String ar = o.optString("artist").toLowerCase(Locale.ROOT).split(",|&")[0].trim(); if (!ar.isEmpty() && (v.title.toLowerCase(Locale.ROOT).contains(ar) || v.author.toLowerCase(Locale.ROOT).contains(ar))) { s = a.song(o); break; } } } catch (Exception ignored) { }
            final Item fs = s; Net.MAIN.post(() -> { if (fs != null) { a.toast("Playing from your library"); a.mp.play(new ArrayList<>(Collections.singletonList(fs)), 0, "Your library", t); } else a.mp.play(new ArrayList<>(Collections.singletonList(a.ytSong(v))), 0, "YouTube", t); }); });
    }
    void ccMenu() { List<Sheet.Opt> o = new ArrayList<>(); o.add(new Sheet.Opt(null, "Off", ccOn ? null : "✓", () -> captions("off", true), false));
        for (int i = 0; i < caps.length(); i++) { JSONObject c = caps.optJSONObject(i); String code = c.optString("language_code"); o.add(new Sheet.Opt(null, c.optString("label"), ccOn && code.equals(ccLang) ? "✓" : null, () -> captions(code, true), false)); } a.sheet.show("Captions", null, o); }
    /** the gear: quality, audio, speed, captions, chapters, and more */
    void options() {
        if (it == null) return; List<Sheet.Opt> o = new ArrayList<>(); String mh = a.S("maxh", "auto");
        o.add(new Sheet.Opt("gear", "Quality", mh.equals("auto") ? "Auto" : mh + "p", () -> { List<Sheet.Opt> q = new ArrayList<>(); for (String h : new String[]{"auto", "2160", "1440", "1080", "720", "480", "360"}) q.add(new Sheet.Opt(null, h.equals("auto") ? "Auto" : h + "p", h.equals(mh) ? "✓" : null, () -> { a.prefs.edit().putString("s:maxh", h).apply(); applyTracks(); a.toast("Quality · " + (h.equals("auto") ? "Auto" : h + "p")); }, false)); a.sheet.show("Quality", null, q); }, true));
        String au = a.S("audio", "orig"); o.add(new Sheet.Opt("vol", "Audio track", au.equals("orig") ? "Original" : au.equals("en") ? "English" : "Hindi", () -> { List<Sheet.Opt> q = new ArrayList<>(); for (String[] x : new String[][]{{"orig", "Original"}, {"en", "English"}, {"hi", "Hindi"}}) q.add(new Sheet.Opt(null, x[1], x[0].equals(au) ? "✓" : null, () -> { a.prefs.edit().putString("s:audio", x[0]).apply(); applyTracks(); a.toast("Audio · " + x[1]); }, false)); a.sheet.show("Audio track", "used when the video has more than one", q); }, true));
        float sp = p == null ? 1f : p.getPlaybackParameters().speed; o.add(new Sheet.Opt("clock", "Speed", sp + "×", () -> { List<Sheet.Opt> q = new ArrayList<>(); for (float s : new float[]{0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f}) q.add(new Sheet.Opt(null, s == 1f ? "Normal" : s + "×", s == sp ? "✓" : null, () -> p.setPlaybackSpeed(s), false)); a.sheet.show("Speed", null, q); }, true));
        o.add(new Sheet.Opt("cc", "Captions", ccOn ? ccLang : "Off", () -> { if (caps.length() == 0) a.toast("No captions for this video"); else ccMenu(); }, true));
        if (!chaps.isEmpty()) o.add(new Sheet.Opt("list", "Chapters", chaps.size() + "", () -> { List<Sheet.Opt> q = new ArrayList<>(); for (Object[] c : chaps) q.add(new Sheet.Opt(null, (String) c[1], MainActivity.dur((int) ((long) c[0] / 1000)), () -> p.seekTo((long) c[0]), false)); a.sheet.show("Chapters", null, q); }, true));
        o.add(new Sheet.Opt("music", "Play as song", null, this::asSong, false));
        o.add(new Sheet.Opt("play", "Play from start", null, () -> p.seekTo(0), false));
        if (!it.authorId.isEmpty()) o.add(new Sheet.Opt("user", "Go to channel", it.author, () -> { String id = it.authorId; close(); a.open("channel", id); }, false));
        o.add(new Sheet.Opt("next", "Autoplay next video", a.SB("autonext", true) ? "On" : "Off", () -> { a.prefs.edit().putBoolean("s:autonext", !a.SB("autonext", true)).apply(); options(); }, true));
        a.sheet.show(it.title, it.author, o);
    }
    void back() { if (cdBox.getVisibility() == View.VISIBLE) { cdBox.setVisibility(View.GONE); Net.MAIN.removeCallbacks(cdTick); controls(); return; } if (seekTo >= 0) { Net.MAIN.removeCallbacks(seekGo); seekTo = -1; sbV.setVisibility(View.GONE); return; }
        if (!mode.equals("hidden") && p != null && p.isPlaying()) { mode = "controls"; hide.run(); upBox.setVisibility(View.GONE); return; } close(); }
    void close() { if (!open()) return; android.util.Log.i("adi", "video close " + (it == null ? "" : it.id)); saveResume(); if (p != null) p.stop(); Net.MAIN.removeCallbacks(tick); Net.MAIN.removeCallbacks(cdTick); cdBox.setVisibility(View.GONE); sbV.setVisibility(View.GONE); mode = "hidden"; Item was = it; it = null;
        a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); root.animate().alpha(0f).setDuration(180).withEndAction(() -> root.setVisibility(View.GONE)).start(); Connect.report(a);
        if (a.page.equals("home") && a.mode.equals("video") && was != null) { a.CACHE.remove("v:cont"); } }
    void pause() { if (p != null && open()) p.pause(); }
    boolean playing() { return p != null && open() && p.isPlaying(); }
    void release() { if (p != null) p.release(); p = null; }
}
