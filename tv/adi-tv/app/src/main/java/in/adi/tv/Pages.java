package in.adi.tv;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;
import in.adi.tv.MainActivity.Item;

/** Every page of the web app, row for row: the same sources, titles and order. */
final class Pages {
    static final String[][] EXPLORE = {{"Tech", "tech review", "#4C9DFF"}, {"Gaming", "gaming video", "#B9A6FF"}, {"Science", "science explained", "#5AE6FF"}, {"Cars", "car review", "#FF7A59"}, {"Cooking", "cooking recipe", "#FFB45A"},
            {"Travel", "travel vlog", "#30D158"}, {"Comedy", "stand up comedy", "#FF6FAE"}, {"F1", "formula 1", "#E10600"}, {"Movies", "movie trailer", "#E8D44D"}, {"News", "news today india", "#9A9AA6"}};
    static final int[] DECADES = {2020, 2010, 2000, 1990, 1980};

    static String greet(MainActivity a) { int h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY); return (h < 5 ? "Late night" : h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening") + ", " + a.meName + "."; }
    static String greetSub(MainActivity a) {
        if (a.mode.equals("video")) return "Pick up where you left off, or find something new.";
        long now = System.currentTimeMillis(); JSONArray p = a.arr("plays"); Map<String, Integer> art = new HashMap<>(); int n = 0;
        for (int i = 0; i < p.length(); i++) { JSONObject o = p.optJSONObject(i); if (o.optLong("at") < now - 7 * 864e5) continue; n++; String ar = o.optString("artist").split(",|&| x | feat")[0].trim(); if (!ar.isEmpty()) art.merge(ar, 1, Integer::sum); }
        Map.Entry<String, Integer> top = null; for (Map.Entry<String, Integer> e : art.entrySet()) if (top == null || e.getValue() > top.getValue()) top = e;
        if (top != null && top.getValue() >= 3) return "You've had " + top.getKey() + " on repeat this week — " + top.getValue() + " plays.";
        return n > 0 ? n + " songs this week, " + art.size() + " artists. Here's where to pick up." : "Fresh week. Let's find something good.";
    }
    static List<Item> L(Item... x) { List<Item> l = new ArrayList<>(); for (Item i : x) if (i != null) l.add(i); return l; }
    static int col(String hex) { return android.graphics.Color.parseColor(hex); }

    // ================================================================ video
    static List<String> history(MainActivity a, int n) { try { JSONArray h = MainActivity.api("/api/v1/auth/history?max_results=" + n); List<String> l = new ArrayList<>(); for (int i = 0; i < h.length(); i++) l.add(h.optString(i)); return l; } catch (Exception e) { return new ArrayList<>(); } }
    static List<String> localIds(MainActivity a, boolean unfinished) { JSONArray r = a.arr("resume"); List<String> l = new ArrayList<>(); for (int i = r.length() - 1; i >= 0; i--) { JSONObject o = r.optJSONObject(i); if (!unfinished || o.optLong("d") > 0 && o.optLong("t") < o.optLong("d") * 0.95) l.add(o.optString("id")); } return l; }
    static Item byId(MainActivity a, String id) { try { return a.video(MainActivity.apio("/api/v1/videos/" + id + "?fields=videoId,title,author,authorId,lengthSeconds,viewCount,publishedText,liveNow")); } catch (Exception e) { return null; } }
    static List<Item> feed(MainActivity a, int n) throws Exception { JSONObject r = MainActivity.apio("/api/v1/auth/feed?max_results=" + n); JSONArray all = new JSONArray(); for (String k : new String[]{"notifications", "videos"}) { JSONArray x = r.optJSONArray(k); for (int i = 0; x != null && i < x.length(); i++) all.put(x.get(i)); }
        List<Item> l = new ArrayList<>(); Set<String> seen = new HashSet<>(); for (Item it : a.videos(all)) if (seen.add(it.id)) l.add(it); return l; }
    static List<Item> recsFor(MainActivity a, List<String> ids, int n) {
        List<List<Item>> recs = new ArrayList<>(); for (String id : ids) try { recs.add(a.videos(MainActivity.apio("/api/v1/videos/" + id + "?fields=recommendedVideos").optJSONArray("recommendedVideos"))); } catch (Exception ignored) { }
        Set<String> seen = new HashSet<>(ids); List<Item> l = new ArrayList<>(); for (int i = 0; i < 20; i++) for (List<Item> r : recs) if (i < r.size() && seen.add(r.get(i).id)) l.add(r.get(i)); return l.subList(0, Math.min(n, l.size()));
    }
    static List<Item> search(MainActivity a, String q, String extra) throws Exception { return a.videos(MainActivity.api("/api/v1/search?q=" + MainActivity.enc(q) + "&type=video" + extra)); }
    static List<Item> chVideos(MainActivity a, String id, String extra) throws Exception { JSONObject x = MainActivity.apio("/api/v1/channels/" + id + "/videos" + extra); return a.videos(x.optJSONArray("videos")); }

    static void videoHome(MainActivity a) {
        a.addRow("btn", "", "b");
        List<String> loc = localIds(a, true);
        a.fill("btn", L(loc.isEmpty() ? null : a.action("play", "Continue watching", () -> { Item v = byIdCached(a, loc.get(0)); if (v != null) a.vp.play(v, null, -1, -1); else a.toast("Couldn't load that"); }),
                a.action("tv", "Subscriptions", () -> a.go("video", "subs")), a.action("spark", "Explore", () -> a.go("video", "explore")), a.action("music", "Music", () -> a.go("music", "home"))));
        a.addRow("cont", "Continue watching", "v"); a.addRow("subs", "New from your subscriptions", "v"); a.addRow("recs", "Recommended for you", "v");
        a.addRow("bw0", "Because you watched", "v"); a.addRow("ch0", "Latest", "v"); a.addRow("chs", "Your channels", "c"); a.addRow("bw1", "Because you watched", "v"); a.addRow("ch1", "Latest", "v");
        a.addRow("tp0", "Topic", "v"); a.addRow("tr", "Trending in India", "v"); a.addRow("ch2", "Latest", "v"); a.addRow("bw2", "Because you watched", "v"); a.addRow("tp1", "Topic", "v"); a.addRow("ch3", "Latest", "v");
        a.addRow("pop", "Popular on this server", "v"); a.addRow("tp2", "Topic", "v");
        a.load("v:cont", "cont", () -> { List<String> ids = new ArrayList<>(localIds(a, true)); for (String h : history(a, 24)) if (!ids.contains(h)) ids.add(h); List<Item> l = new ArrayList<>(); for (String id : ids.subList(0, Math.min(16, ids.size()))) { Item v = byId(a, id); if (v != null) l.add(v); } return l; });
        a.load("v:subs", "subs", () -> { List<Item> l = feed(a, 48); return l.subList(0, Math.min(30, l.size())); });
        a.load("v:recs", "recs", () -> { List<String> ids = history(a, 6); if (ids.isEmpty()) ids = localIds(a, false); return recsFor(a, ids.subList(0, Math.min(4, ids.size())), 30); });
        Net.IO.execute(() -> { List<String> ids = history(a, 8); if (ids.isEmpty()) ids = localIds(a, false); final List<String> h = ids;
            for (int i = 0; i < 3; i++) { final int k = i; if (k >= h.size()) { Net.MAIN.post(() -> a.fill("bw" + k, new ArrayList<>())); continue; }
                a.load("v:bw" + k + h.get(k), "bw" + k, () -> { JSONObject d = MainActivity.apio("/api/v1/videos/" + h.get(k) + "?fields=title,recommendedVideos"); List<Item> l = a.videos(d.optJSONArray("recommendedVideos")); String t = d.optString("title");
                    Net.MAIN.post(() -> { MainActivity.Row w = a.row("bw" + k); if (w != null) { w.titleV.setText("Because you watched"); w.subV.setText(t.length() > 60 ? t.substring(0, 60) + "…" : t); } }); return l.subList(0, Math.min(20, l.size())); }); } });
        Net.IO.execute(() -> { List<Item> f; try { f = feed(a, 80); } catch (Exception e) { f = new ArrayList<>(); } Map<String, Integer> cnt = new LinkedHashMap<>(); Map<String, String> name = new HashMap<>();
            for (Item v : f) { cnt.merge(v.authorId, 1, Integer::sum); name.put(v.authorId, v.author); } List<String> top = new ArrayList<>(cnt.keySet()); top.sort((x, y) -> cnt.get(y) - cnt.get(x));
            for (int i = 0; i < 4; i++) { final int k = i; if (k >= top.size()) { Net.MAIN.post(() -> a.fill("ch" + k, new ArrayList<>())); continue; } String id = top.get(k), n = name.get(id);
                Net.MAIN.post(() -> a.load("v:ch" + id, "ch" + k, () -> { List<Item> l = chVideos(a, id, ""); return l.subList(0, Math.min(16, l.size())); }, (l) -> { MainActivity.Row w = a.row("ch" + k); if (w != null) w.titleV.setText("Latest from " + n); })); } });
        a.load("v:chs", "chs", () -> { JSONArray s = MainActivity.api("/api/v1/auth/subscriptions"); List<Item> l = new ArrayList<>(); for (int i = 0; i < Math.min(40, s.length()); i++) l.add(a.channel(s.getJSONObject(i))); return l; });
        int day = Calendar.getInstance().get(Calendar.DAY_OF_MONTH);
        for (int k = 0; k < 3; k++) { String[] t = EXPLORE[(day + k * 3) % EXPLORE.length]; final int kk = k;
            a.load("v:tp" + t[0], "tp" + k, () -> { List<Item> l = search(a, t[1], "&sort_by=upload_date"); return l.subList(0, Math.min(16, l.size())); }, (l) -> { MainActivity.Row w = a.row("tp" + kk); if (w != null) { w.titleV.setText(t[0]); w.subV.setText("fresh today"); } }); }
        a.load("v:tr", "tr", () -> { List<Item> l = a.videos(MainActivity.api("/api/v1/trending?region=IN")); return l.subList(0, Math.min(20, l.size())); });
        a.load("v:pop", "pop", () -> { List<Item> l = a.videos(MainActivity.api("/api/v1/popular")); return l.subList(0, Math.min(30, l.size())); });
    }
    static Item byIdCached(MainActivity a, String id) { for (List<Item> l : a.CACHE.values()) for (Item i : l) if (i.kind.equals("video") && id.equals(i.id)) return i; Item v = new Item(); v.kind = "video"; v.id = id; v.title = ""; return v; }
    static void explore(MainActivity a) {
        a.addRow("topics", "Topics", "t"); List<Item> t = new ArrayList<>(); for (String[] e : EXPLORE) t.add(a.tile("topic", e[0], "latest", col(e[2]), () -> a.open("topic", e[1] + "|" + e[0]))); a.fill("topics", t);
        for (int i = 0; i < 6; i++) { String[] e = EXPLORE[i]; a.addRow("x" + i, e[0], "latest", "v"); a.load("x:" + e[0], "x" + i, () -> { List<Item> l = search(a, e[1], "&sort_by=upload_date"); return l.subList(0, Math.min(20, l.size())); }); }
    }
    static void topic(MainActivity a, String arg) { String[] p = arg.split("\\|"); a.header("topic", p.length > 1 ? p[1] : p[0], "the newest videos", null, null, false); a.addRow("t1", "Latest", "v"); a.addRow("t2", "Most viewed", "v");
        a.load("tp1:" + p[0], "t1", () -> search(a, p[0], "&sort_by=upload_date")); a.load("tp2:" + p[0], "t2", () -> search(a, p[0], "")); }
    static void subs(MainActivity a) {
        a.addRow("chs", "Channels", "c"); a.addRow("feed", "Latest", "newest first", "v");
        a.load("v:chs", "chs", () -> { JSONArray s = MainActivity.api("/api/v1/auth/subscriptions"); List<Item> l = new ArrayList<>(); for (int i = 0; i < s.length(); i++) l.add(a.channel(s.getJSONObject(i))); return l; });
        a.load("v:feed80", "feed", () -> feed(a, 80));
        Net.MAIN.postDelayed(() -> { if (a.page.equals("subs") && a.rows.isEmpty()) { a.title.setText("Subscriptions"); a.meta.setText("Nothing here yet. Subscribe to channels from their page."); } }, 4000);
    }
    static void library(MainActivity a) {
        a.addRow("cont", "Continue watching", "v"); a.addRow("hist", "History", "v"); a.addRow("pl", "Your playlists", "v");
        a.load("v:cont", "cont", () -> { List<Item> l = new ArrayList<>(); for (String id : localIds(a, true)) { Item v = byId(a, id); if (v != null) l.add(v); if (l.size() >= 16) break; } return l; });
        a.load("v:hist", "hist", () -> { List<Item> l = new ArrayList<>(); List<String> ids = history(a, 30); if (ids.isEmpty()) ids = localIds(a, false); for (String id : ids) { Item v = byId(a, id); if (v != null) l.add(v); } return l; });
        a.load("v:ypl", "pl", () -> { JSONArray p = MainActivity.api("/api/v1/auth/playlists"); List<Item> l = new ArrayList<>(); for (int i = 0; i < p.length(); i++) l.add(a.ypl(p.getJSONObject(i))); return l; });
    }
    static void channel(MainActivity a, String id) {
        a.header("channel", "", "", null, null, true); a.addRow("btn", "", "b"); a.addRow("latest", "Videos", "latest", "v"); a.addRow("popular", "Popular uploads", "v");
        Net.IO.execute(() -> { try { JSONObject c = MainActivity.apio("/api/v1/channels/" + id); JSONArray th = c.optJSONArray("authorThumbnails"); String av = th != null && th.length() > 0 ? MainActivity.fixUrl(th.optJSONObject(th.length() - 1).optString("url")) : null;
            boolean sub = false; try { JSONArray s = MainActivity.api("/api/v1/auth/subscriptions"); for (int i = 0; i < s.length(); i++) if (id.equals(s.getJSONObject(i).optString("authorId"))) sub = true; } catch (Exception ignored) { } final boolean subbed = sub;
            Net.MAIN.post(() -> { a.header("channel", c.optString("author"), MainActivity.num(c.optLong("subCount")) + " subscribers  ·  " + MainActivity.num(c.optLong("totalViews")) + " views", c.optString("description").replace('\n', ' '), av, true);
                a.fill("btn", L(a.action("play", "Play latest", () -> { MainActivity.Row w = a.row("latest"); if (w != null && !w.items.isEmpty()) a.vp.play(w.items.get(0), w.items, -1, -1); }),
                        a.action(subbed ? "check" : "plus", subbed ? "Subscribed" : "Subscribe", () -> subscribe(a, id, !subbed)))); }); } catch (Exception e) { Net.MAIN.post(() -> a.toast("Couldn't load this channel")); } });
        a.load("ch:" + id, "latest", () -> chVideos(a, id, "")); a.load("chp:" + id, "popular", () -> chVideos(a, id, "?sort_by=popular"));
    }
    static void subscribe(MainActivity a, String id, boolean on) { Net.IO.execute(() -> { try { if (on) Net.post("/api/v1/auth/subscriptions/" + id, "{}"); else Net.del("/api/v1/auth/subscriptions/" + id); Net.MAIN.post(() -> { a.toast(on ? "Subscribed" : "Unsubscribed"); a.CACHE.remove("v:chs"); a.show("channel", id); }); } catch (Exception e) { Net.MAIN.post(() -> a.toast("That didn't work")); } }); }
    static void ytPlaylist(MainActivity a, String id) {
        a.header("playlist", "", "", null, null, false); a.addRow("btn", "", "b"); a.addRow("vids", "Videos", "v");
        a.load("ypl:" + id, "vids", () -> { JSONObject p; try { p = MainActivity.apio("/api/v1/auth/playlists/" + id); } catch (Exception e) { p = MainActivity.apio("/api/v1/playlists/" + id); } final JSONObject pp = p;
            List<Item> l = a.videos(p.optJSONArray("videos")); Net.MAIN.post(() -> { a.header("playlist", pp.optString("title"), l.size() + " videos", null, l.isEmpty() ? null : "/vi/" + l.get(0).id + "/hqdefault.jpg", false);
                a.fill("btn", L(a.action("play", "Play all", () -> { if (!l.isEmpty()) a.vp.play(l.get(0), l, -1, -1); }))); }); return l; });
    }

    // ================================================================ music
    static List<Item> plays(MainActivity a) { JSONArray p = a.arr("plays"); List<Item> l = new ArrayList<>(); for (int i = p.length() - 1; i >= 0; i--) l.add(a.fromPlay(p.optJSONObject(i))); return l; }
    static List<Item> jumpBack(MainActivity a) { Set<String> seen = new HashSet<>(); List<Item> l = new ArrayList<>(); for (Item s : plays(a)) if (seen.add(s.id) && l.size() < 20) l.add(s); return l; }
    static List<Item> albums(MainActivity a, String type, int n) throws Exception { List<Item> l = new ArrayList<>(); JSONArray x = MainActivity.ndl(MainActivity.ndj("getAlbumList2", "type=" + type + "&size=" + n), "albumList2", "album"); for (int i = 0; i < x.length(); i++) l.add(a.album(x.getJSONObject(i))); return l; }
    static List<Item> playlists(MainActivity a) throws Exception { List<Item> l = new ArrayList<>(); JSONArray x = MainActivity.ndl(MainActivity.ndj("getPlaylists", ""), "playlists", "playlist"); for (int i = 0; i < x.length(); i++) l.add(a.playlist(x.getJSONObject(i))); return l; }
    static List<Item> artistsOf(MainActivity a, JSONArray x) { List<Item> l = new ArrayList<>(); for (int i = 0; i < x.length(); i++) { JSONObject o = x.optJSONObject(i); if (o != null && !o.optString("id").isEmpty()) l.add(a.artist(o)); } return l; }
    static void musicHome(MainActivity a) {
        List<Item> jb = jumpBack(a); Item last = null; for (Item s : jb) if (!s.id.startsWith("yt:")) { last = s; break; } final Item ls = last;
        a.addRow("btn", "", "b");
        a.fill("btn", L(a.action("shuffle", "Shuffle my library", () -> mix(a, "Shuffle my library", "", 0, false)), jb.isEmpty() ? null : a.action("play", jb.get(0).title.length() > 24 ? jb.get(0).title.substring(0, 24) : jb.get(0).title, () -> a.mp.play(jb, 0, "Jump back in", 0)),
                a.action("heart", "Liked mix", () -> mix(a, "Liked songs mix", "", 0, true)), a.action("spark", "Explore", () -> a.go("music", "explore"))));
        a.addRow("jb", "Jump back in", "s"); a.addRow("fy", "For you right now", "like what you just played", "s"); a.addRow("reps", "On repeat", "songs you keep coming back to", "s"); a.addRow("freq", "Albums on repeat", "s");
        a.addRow("mix", "Mixes", "t"); a.addRow("ars", "Artists for you", "like the one you just played", "s"); a.addRow("new", "Recently added", "s"); a.addRow("pl", "Your playlists", "s"); a.addRow("rand", "Rediscover", "s");
        for (Item s : jb) s.from = "Jump back in"; a.fill("jb", jb);
        if (ls != null) a.load("m:fy" + ls.id, "fy", () -> a.songs(MainActivity.ndl(MainActivity.ndj("getSimilarSongs2", "id=" + MainActivity.enc(ls.id) + "&count=30"), "similarSongs2", "song"))); else a.fill("fy", new ArrayList<>());
        { Map<String, int[]> cnt = new HashMap<>(); Map<String, Item> by = new HashMap<>(); long now = System.currentTimeMillis(); JSONArray p = a.arr("plays");
            for (int i = 0; i < p.length(); i++) { JSONObject o = p.optJSONObject(i); if (o.has("yt") || o.optLong("at") < now - 30 * 864e5) continue; String id = o.optString("id"); cnt.computeIfAbsent(id, k -> new int[1])[0]++; by.put(id, a.song(o)); }
            List<String> ids = new ArrayList<>(); for (String id : cnt.keySet()) if (cnt.get(id)[0] > 1) ids.add(id); ids.sort((x, y) -> cnt.get(y)[0] - cnt.get(x)[0]); List<Item> l = new ArrayList<>(); for (String id : ids.subList(0, Math.min(24, ids.size()))) l.add(by.get(id)); a.fill("reps", l); }
        a.load("m:freq", "freq", () -> albums(a, "frequent", 24));
        a.load("m:mix", "mix", () -> { List<Item> l = L(a.tile("mix", "Shuffle my library", "everything, mixed", col("#30D158"), () -> mix(a, "Shuffle my library", "", 0, false)), a.tile("mix", "Liked songs mix", "your hearts, shuffled", col("#FF6FAE"), () -> mix(a, "Liked songs mix", "", 0, true)));
            JSONArray g = MainActivity.ndl(MainActivity.ndj("getGenres", ""), "genres", "genre"); List<JSONObject> gs = new ArrayList<>(); for (int i = 0; i < g.length(); i++) if (g.getJSONObject(i).optInt("songCount") > 5) gs.add(g.getJSONObject(i)); gs.sort((x, y) -> y.optInt("songCount") - x.optInt("songCount"));
            for (JSONObject x : gs.subList(0, Math.min(10, gs.size()))) { String v = x.optString("value"); l.add(a.tile("mix", v, x.optInt("songCount") + " songs", MainActivity.hue(v), () -> mix(a, v, v, 0, false))); } return l; });
        if (ls != null) a.load("m:ars" + ls.id, "ars", () -> { JSONObject s = MainActivity.ndj("getSong", "id=" + MainActivity.enc(ls.id)).getJSONObject("song"); String ar = s.optString("artistId"); if (ar.isEmpty()) return new ArrayList<>();
            JSONObject inf = MainActivity.ndj("getArtistInfo2", "id=" + MainActivity.enc(ar) + "&count=20").optJSONObject("artistInfo2"); return inf == null ? new ArrayList<>() : artistsOf(a, inf.optJSONArray("similarArtist") == null ? new JSONArray() : inf.optJSONArray("similarArtist")); }); else a.fill("ars", new ArrayList<>());
        a.load("m:new", "new", () -> albums(a, "newest", 24)); a.load("m:pl", "pl", () -> playlists(a)); a.load("m:rand", "rand", () -> albums(a, "random", 24));
    }
    /** mixes: shuffle the library, a genre or a decade; or your liked songs */
    static void mix(MainActivity a, String title, String genre, int decade, boolean liked) {
        a.toast("Starting " + title);
        Net.IO.execute(() -> { try { List<Item> l; if (liked) { l = a.songs(MainActivity.ndl(MainActivity.ndj("getStarred2", ""), "starred2", "song")); Collections.shuffle(l); }
            else l = a.songs(MainActivity.ndl(MainActivity.ndj("getRandomSongs", "size=60" + (genre.isEmpty() ? "" : "&genre=" + MainActivity.enc(genre)) + (decade > 0 ? "&fromYear=" + decade + "&toYear=" + (decade + 9) : "")), "randomSongs", "song"));
            Net.MAIN.post(() -> { if (l.isEmpty()) a.toast("Nothing to play"); else a.mp.play(l, 0, title, 0); }); } catch (Exception e) { Net.MAIN.post(() -> a.toast("Nothing to play")); } });
    }
    static void musicExplore(MainActivity a) {
        a.addRow("gen", "Genres", "t"); a.addRow("dec", "Decades", "t"); a.addRow("ar", "Artists in your library", "s"); a.addRow("top", "Top rated", "s");
        a.load("m:gen", "gen", () -> { JSONArray g = MainActivity.ndl(MainActivity.ndj("getGenres", ""), "genres", "genre"); List<JSONObject> gs = new ArrayList<>(); for (int i = 0; i < g.length(); i++) if (g.getJSONObject(i).optInt("songCount") > 2) gs.add(g.getJSONObject(i)); gs.sort((x, y) -> y.optInt("songCount") - x.optInt("songCount"));
            List<Item> l = new ArrayList<>(); for (JSONObject x : gs.subList(0, Math.min(24, gs.size()))) { String v = x.optString("value"); l.add(a.tile("mix", v, x.optInt("songCount") + " songs", MainActivity.hue(v), () -> mix(a, v, v, 0, false))); } return l; });
        List<Item> d = new ArrayList<>(); for (int y : DECADES) { String n = y == 2020 ? "2020s" : "’" + String.valueOf(y).substring(2) + "s"; d.add(a.tile("mix", n, y + "–" + (y + 9), MainActivity.hue("dec" + y), () -> mix(a, n, "", y, false))); } a.fill("dec", d);
        a.load("m:ars", "ar", () -> { JSONArray idx = MainActivity.ndl(MainActivity.ndj("getArtists", ""), "artists", "index"); List<JSONObject> all = new ArrayList<>(); for (int i = 0; i < idx.length(); i++) { JSONArray x = idx.getJSONObject(i).optJSONArray("artist"); for (int k = 0; x != null && k < x.length(); k++) all.add(x.getJSONObject(k)); }
            all.sort((x, y) -> y.optInt("albumCount") - x.optInt("albumCount")); JSONArray o = new JSONArray(); for (JSONObject x : all.subList(0, Math.min(30, all.size()))) o.put(x); return artistsOf(a, o); });
        a.load("m:top", "top", () -> albums(a, "highest", 24));
    }
    static void musicLibrary(MainActivity a) {
        a.addRow("liked", "Liked songs", "s"); a.addRow("saves", "Saved for later", "s"); a.addRow("pl", "Playlists", "s"); a.addRow("lal", "Liked albums", "s"); a.addRow("al", "Albums", "A–Z", "s"); a.addRow("ar", "Artists", "s");
        a.load("m:liked", "liked", () -> a.songs(MainActivity.ndl(MainActivity.ndj("getStarred2", ""), "starred2", "song")));
        JSONArray sv = a.arr("saves"); List<Item> s = new ArrayList<>(); for (int i = sv.length() - 1; i >= 0; i--) s.add(a.fromPlay(sv.optJSONObject(i))); a.fill("saves", s);
        a.load("m:pl", "pl", () -> playlists(a));
        a.load("m:lal", "lal", () -> { JSONArray x = MainActivity.ndl(MainActivity.ndj("getStarred2", ""), "starred2", "album"); List<Item> l = new ArrayList<>(); for (int i = 0; i < x.length(); i++) l.add(a.album(x.getJSONObject(i))); return l; });
        a.load("m:al", "al", () -> albums(a, "alphabeticalByName", 60));
        a.load("m:arall", "ar", () -> { JSONArray idx = MainActivity.ndl(MainActivity.ndj("getArtists", ""), "artists", "index"); JSONArray o = new JSONArray(); for (int i = 0; i < idx.length() && o.length() < 60; i++) { JSONArray x = idx.getJSONObject(i).optJSONArray("artist"); for (int k = 0; x != null && k < x.length() && o.length() < 60; k++) o.put(x.get(k)); } return artistsOf(a, o); });
    }
    static String total(List<Item> l) { int t = 0; for (Item s : l) t += s.dur; return MainActivity.dur(t); }
    static String strip(String h) { return android.text.Html.fromHtml(h == null ? "" : h, 0).toString().replaceAll("\\s*Read more on Last\\.fm\\.?", "").trim(); }
    /** album and playlist pages: big art, Play / Shuffle / Radio / Artist, and the track list */
    static void detailButtons(MainActivity a, List<Item> l, String title, String artistId) {
        a.fill("btn", L(a.action("play", "Play", () -> a.mp.play(l, 0, title, 0)), a.action("shuffle", "Shuffle", () -> { List<Item> s = new ArrayList<>(l); Collections.shuffle(s); a.mp.play(s, 0, title, 0); }),
                a.action("radio", "Radio", () -> { a.mp.play(new ArrayList<>(l.subList(0, 1)), 0, l.get(0).title + " radio", 0); a.mp.radio(false); }), artistId == null || artistId.isEmpty() ? null : a.action("user", "Artist", () -> a.open("artist", artistId))));
    }
    static void album(MainActivity a, String id) {
        a.header("album", "", "", null, null, false); a.addRow("btn", "", "b"); a.addRow("songs", "Songs", "l");
        a.load("al:" + id, "songs", () -> { JSONObject al = MainActivity.ndj("getAlbum", "id=" + MainActivity.enc(id)).getJSONObject("album"); List<Item> l = a.songs(al.optJSONArray("song") == null ? new JSONArray() : al.optJSONArray("song"));
            String ab = ""; try { ab = strip(MainActivity.ndj("getAlbumInfo2", "id=" + MainActivity.enc(id)).optJSONObject("albumInfo").optString("notes")); } catch (Exception ignored) { } final String about = ab.length() > 280 ? ab.substring(0, 280) + "…" : ab;
            for (Item s : l) s.from = al.optString("name");
            Net.MAIN.post(() -> { a.header("album" + (al.has("year") ? "  ·  " + al.optInt("year") : ""), al.optString("name"), al.optString("artist") + "  ·  " + l.size() + " songs  ·  " + total(l), about, MainActivity.cover(al.optString("coverArt", id), 900), false); if (!l.isEmpty()) detailButtons(a, l, al.optString("name"), al.optString("artistId")); }); return l; });
    }
    static void ndPlaylist(MainActivity a, String id) {
        a.header("playlist", "", "", null, null, false); a.addRow("btn", "", "b"); a.addRow("songs", "Songs", "l");
        a.load("pl:" + id, "songs", () -> { JSONObject p = MainActivity.ndj("getPlaylist", "id=" + MainActivity.enc(id)).getJSONObject("playlist"); List<Item> l = a.songs(p.optJSONArray("entry") == null ? new JSONArray() : p.optJSONArray("entry")); for (Item s : l) s.from = p.optString("name");
            Net.MAIN.post(() -> { a.header("playlist", p.optString("name"), l.size() + " songs  ·  " + total(l), p.optString("comment"), MainActivity.cover(p.optString("coverArt", id), 900), false); if (!l.isEmpty()) detailButtons(a, l, p.optString("name"), null); }); return l; });
    }
    static void artist(MainActivity a, String id) {
        a.header("artist", "", "", null, null, true); a.addRow("btn", "", "b"); a.addRow("top", "Top songs", "what everyone plays", "s"); a.addRow("most", "Your most played", "s"); a.addRow("al", "Albums", "newest first", "s"); a.addRow("sg", "Singles & EPs", "s"); a.addRow("all", "All songs", "s"); a.addRow("sim", "Fans also like", "s");
        Net.IO.execute(() -> { try {
            JSONObject ar = MainActivity.ndj("getArtist", "id=" + MainActivity.enc(id)).getJSONObject("artist"); String name = ar.optString("name");
            List<Item> top = new ArrayList<>(); try { top = a.songs(MainActivity.ndl(MainActivity.ndj("getTopSongs", "artist=" + MainActivity.enc(name) + "&count=30"), "topSongs", "song")); } catch (Exception ignored) { }
            JSONObject info = new JSONObject(); try { info = MainActivity.ndj("getArtistInfo2", "id=" + MainActivity.enc(id) + "&count=20").optJSONObject("artistInfo2"); if (info == null) info = new JSONObject(); } catch (Exception ignored) { }
            List<Item> all = new ArrayList<>(); try { JSONObject x = MainActivity.ndj("search3", "query=" + MainActivity.enc(name) + "&songCount=300&albumCount=0&artistCount=0").optJSONObject("searchResult3"); JSONArray s = x == null ? null : x.optJSONArray("song");
                for (int i = 0; s != null && i < s.length(); i++) { JSONObject o = s.getJSONObject(i); if (id.equals(o.optString("artistId")) || o.optString("artist").toLowerCase(Locale.ROOT).contains(name.toLowerCase(Locale.ROOT))) all.add(a.song(o)); } } catch (Exception ignored) { }
            JSONArray als = ar.optJSONArray("album") == null ? new JSONArray() : ar.optJSONArray("album"); List<JSONObject> al = new ArrayList<>(); for (int i = 0; i < als.length(); i++) al.add(als.getJSONObject(i)); al.sort((x, y) -> y.optInt("year") - x.optInt("year"));
            List<Item> big = new ArrayList<>(), singles = new ArrayList<>(); for (JSONObject x : al) (x.optInt("songCount") > 3 ? big : singles).add(a.album(x));
            Map<String, int[]> cnt = new HashMap<>(); Map<String, Item> by = new HashMap<>(); JSONArray p = a.arr("plays"); for (int i = 0; i < p.length(); i++) { JSONObject o = p.optJSONObject(i); if (!o.has("yt") && o.optString("artist").toLowerCase(Locale.ROOT).contains(name.toLowerCase(Locale.ROOT))) { cnt.computeIfAbsent(o.optString("id"), k -> new int[1])[0]++; by.put(o.optString("id"), a.song(o)); } }
            List<String> ids = new ArrayList<>(cnt.keySet()); ids.sort((x, y) -> cnt.get(y)[0] - cnt.get(x)[0]); List<Item> most = new ArrayList<>(); int played = 0; for (String k : ids) { if (most.size() < 20) most.add(by.get(k)); played += cnt.get(k)[0]; }
            String img = info.optString("largeImageUrl"); if (!img.startsWith("http")) img = ar.optString("artistImageUrl"); if (!img.startsWith("http")) img = MainActivity.cover(ar.optString("coverArt", "ar-" + id), 900);
            String bio = strip(info.optString("biography")); final List<Item> topL = top.isEmpty() ? new ArrayList<>(all.subList(0, Math.min(20, all.size()))) : top; final int pl = played; final String fimg = img; final JSONObject finfo = info;
            for (Item s : topL) s.from = name; for (Item s : all) s.from = name;
            Net.MAIN.post(() -> { a.header("artist", name, al.size() + " releases  ·  " + Math.max(all.size(), topL.size()) + " songs in your library" + (pl > 0 ? "  ·  you've played " + pl + " times" : ""), bio.length() > 240 ? bio.substring(0, 240) + "…" : bio, fimg, true);
                a.fill("btn", L(topL.isEmpty() ? null : a.action("play", "Play", () -> a.mp.play(topL, 0, name, 0)), topL.isEmpty() ? null : a.action("shuffle", "Shuffle", () -> { List<Item> s = new ArrayList<>(all.isEmpty() ? topL : all); Collections.shuffle(s); a.mp.play(s, 0, name, 0); }),
                        topL.isEmpty() ? null : a.action("radio", "Radio", () -> { a.mp.play(new ArrayList<>(topL.subList(0, 1)), 0, name + " radio", 0); a.mp.radio(false); }), a.action("search", "Search " + name, () -> a.open("results", "m|" + name))));
                a.fill("top", topL); a.fill("most", most); a.fill("al", big); a.fill("sg", singles); a.fill("all", new ArrayList<>(all.subList(0, Math.min(60, all.size()))), null, all.size() + " in your library");
                a.fill("sim", artistsOf(a, finfo.optJSONArray("similarArtist") == null ? new JSONArray() : finfo.optJSONArray("similarArtist"))); });
        } catch (Exception e) { Net.MAIN.post(() -> a.toast("Couldn't load the artist")); } });
    }

    // ================================================================ search results ("v|query" or "m|query")
    static void results(MainActivity a, String arg) {
        boolean music = arg.startsWith("m|"); String q = arg.substring(2), e = MainActivity.enc(q);
        a.header(music ? "music search" : "search", "“" + q + "”", music ? "your library and YouTube" : "videos, channels and playlists", null, null, false);
        if (music) {
            a.addRow("s", "Songs", "in your library", "s"); a.addRow("ar", "Artists", "s"); a.addRow("al", "Albums", "s"); a.addRow("y", "From YouTube", "plays as a song", "s");
            Net.IO.execute(() -> { try { JSONObject x = MainActivity.ndj("search3", "query=" + e + "&songCount=30&albumCount=16&artistCount=12").optJSONObject("searchResult3"); if (x == null) x = new JSONObject(); final JSONObject fx = x;
                List<Item> s = a.songs(fx.optJSONArray("song") == null ? new JSONArray() : fx.optJSONArray("song")); for (Item it : s) it.from = "Search"; List<Item> al = new ArrayList<>(); JSONArray aa = fx.optJSONArray("album"); for (int i = 0; aa != null && i < aa.length(); i++) al.add(a.album(aa.getJSONObject(i)));
                List<Item> ar = artistsOf(a, fx.optJSONArray("artist") == null ? new JSONArray() : fx.optJSONArray("artist"));
                Net.MAIN.post(() -> { a.fill("s", s); a.fill("al", al); a.fill("ar", ar); }); } catch (Exception ex) { Net.MAIN.post(() -> { a.fill("s", new ArrayList<>()); a.fill("al", new ArrayList<>()); a.fill("ar", new ArrayList<>()); }); } });
            a.load("ys:" + q, "y", () -> { List<Item> l = new ArrayList<>(); for (Item v : a.videos(MainActivity.api("/api/v1/search?q=" + MainActivity.enc(q + " song") + "&type=video"))) if (v.dur < 720 && l.size() < 20) { Item s = a.ytSong(v); s.from = "YouTube"; l.add(s); } return l; });
        } else {
            a.addRow("c", "Channels", "c"); a.addRow("v", "Videos", "v"); a.addRow("p", "Playlists", "v");
            Net.IO.execute(() -> { try { JSONArray r = MainActivity.api("/api/v1/search?q=" + e + "&type=all"); List<Item> v = new ArrayList<>(), c = new ArrayList<>(), p = new ArrayList<>(); JSONArray vs = new JSONArray();
                for (int i = 0; i < r.length(); i++) { JSONObject o = r.getJSONObject(i); String t = o.optString("type"); if (t.equals("video")) vs.put(o); else if (t.equals("channel")) c.add(a.channel(o)); else if (t.equals("playlist")) p.add(a.ypl(o)); }
                v.addAll(a.videos(vs)); try { if (v.size() < 10) v.addAll(search(a, q, "&page=2")); } catch (Exception ignored) { }
                Net.MAIN.post(() -> { a.fill("c", c); a.fill("v", v); a.fill("p", p); }); } catch (Exception ex) { Net.MAIN.post(() -> a.toast("Search didn't answer")); } });
        }
    }
}
