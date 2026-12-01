package in.adi.tv;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Tiny HTTP + image loading for the hall home. Images are decoded off the main thread at the size they are shown. */
final class Net {
    static final String BASE = "http://192.168.1.90";   // the home server on the LAN, plain http: works on any TV in the house without Tailscale
    static final ExecutorService IO = Executors.newFixedThreadPool(6);
    static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final LruCache<String, Bitmap> CACHE = new LruCache<String, Bitmap>(24 * 1024 * 1024) {
        @Override protected int sizeOf(String k, Bitmap b) { return b.getByteCount(); }
    };

    static Bitmap rounded(Bitmap src, int w, int h, float r) {
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        android.graphics.Canvas c = new android.graphics.Canvas(out);
        float sc = Math.max(w / (float) src.getWidth(), h / (float) src.getHeight());
        android.graphics.Matrix m = new android.graphics.Matrix(); m.setScale(sc, sc); m.postTranslate((w - src.getWidth() * sc) / 2f, (h - src.getHeight() * sc) / 2f);
        android.graphics.BitmapShader sh = new android.graphics.BitmapShader(src, android.graphics.Shader.TileMode.CLAMP, android.graphics.Shader.TileMode.CLAMP); sh.setLocalMatrix(m);
        android.graphics.Paint p = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG | android.graphics.Paint.FILTER_BITMAP_FLAG); p.setShader(sh);
        c.drawRoundRect(new android.graphics.RectF(0, 0, w, h), r, r, p); src.recycle(); return out;
    }

    /** every request carries the house key: the server then treats this TV as the guest account (no Tailscale, no IP pinning) */
    static final String KEY = BuildConfig.ADI_KEY; static volatile String TOKEN;
    static byte[] fetch(String url) throws Exception { return send(url, null); }
    static byte[] post(String url, String json) throws Exception { return send(url, json); }
    /** this TV's own address on the home Wi-Fi: how phones tell the TVs apart for Connect */
    static String DEV = lanIp();
    static String lanIp() { try { for (java.net.NetworkInterface n : java.util.Collections.list(java.net.NetworkInterface.getNetworkInterfaces())) { if (!n.isUp() || n.isLoopback()) continue;
        for (java.net.InetAddress ad : java.util.Collections.list(n.getInetAddresses())) if (ad instanceof java.net.Inet4Address && ad.getHostAddress().startsWith("192.168.")) return ad.getHostAddress(); } } catch (Exception ignored) { } return null; }
    static byte[] del(String url) throws Exception { return send(url, null, "DELETE"); }
    static byte[] send(String url, String json) throws Exception { return send(url, json, json == null ? "GET" : "POST"); }
    static byte[] send(String url, String json, String method) throws Exception {
        boolean ours = !url.startsWith("http") || url.startsWith(BASE);
        HttpURLConnection c = (HttpURLConnection) new URL(url.startsWith("http") ? url : BASE + url).openConnection();
        c.setConnectTimeout(4000); c.setReadTimeout(json == null ? 12000 : 30000); c.setRequestProperty("User-Agent", "adi@tv native");
        if (ours) { c.setRequestProperty("X-Adi-Tv", KEY); if (DEV != null) c.setRequestProperty("X-Adi-Dev", DEV); if (TOKEN != null && (url.contains("/auth/") || url.startsWith("/store"))) c.setRequestProperty("Authorization", "Bearer " + TOKEN); }
        if (!method.equals("POST") && !method.equals("GET")) c.setRequestMethod(method);
        if (json != null) { c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json"); c.getOutputStream().write(json.getBytes(StandardCharsets.UTF_8)); }
        int code = c.getResponseCode(); if (code >= 400) { c.disconnect(); throw new java.io.IOException("HTTP " + code); }
        if (code == 204) { c.disconnect(); return new byte[0]; }
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
            while ((n = in.read(buf)) > 0) { b.write(buf, 0, n); if (b.size() > 6 << 20) break; }
            return b.toByteArray();
        } finally { c.disconnect(); }
    }
    /** pictures are kept on disk too, so channel logos and covers are instant after the first time */
    static java.io.File DIR;
    static byte[] cached(String url) throws Exception {
        java.io.File f = null;
        if (DIR != null) { f = new java.io.File(DIR, Integer.toHexString(url.hashCode()) + "_" + url.length());
            if (f.exists() && f.length() > 0) { byte[] b = new byte[(int) f.length()]; try (java.io.FileInputStream in = new java.io.FileInputStream(f)) { int off = 0; while (off < b.length) { int r = in.read(b, off, b.length - off); if (r < 0) break; off += r; } } return b; } }
        byte[] b = fetch(url);
        if (f != null && b.length > 0) try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(b); } catch (Exception ignored) { }
        return b;
    }
    static String text(String url) throws Exception { return new String(fetch(url), StandardCharsets.UTF_8); }

    /** loads url into v at (w x h) px, RGB_565 for opaque art; a tag check drops late answers for recycled views */
    static void image(ImageView v, String url, int w, int h) { image(v, url, w, h, 0); }

    /** decoded bitmap (at most w x h) for baking into a tile; the callback runs on the main thread, null on failure */
    static void bitmap(String url, int w, int h, java.util.function.Consumer<Bitmap> done) {
        if (url == null || url.isEmpty()) { done.accept(null); return; }
        String key = url + "@raw" + w; Bitmap hit = CACHE.get(key); if (hit != null) { done.accept(hit); return; }
        IO.execute(() -> {
            Bitmap bm = null;
            try { byte[] b = cached(url); BitmapFactory.Options o = new BitmapFactory.Options(); o.inJustDecodeBounds = true; BitmapFactory.decodeByteArray(b, 0, b.length, o);
                int s = 1; while (o.outWidth / (s * 2) >= w && o.outHeight / (s * 2) >= h) s *= 2; o = new BitmapFactory.Options(); o.inSampleSize = s; bm = BitmapFactory.decodeByteArray(b, 0, b.length, o);
                if (bm != null) CACHE.put(key, bm); } catch (Exception ignored) { }
            final Bitmap f = bm; MAIN.post(() -> done.accept(f));
        });
    }

    /** with radius > 0 the picture is cropped to w x h and its corners are baked in once, so the GPU never clips it per frame */
    static void image(ImageView v, String url, int w, int h, float radius) {
        v.setTag(url);
        if (url == null || url.isEmpty()) { v.setImageDrawable(null); return; }
        String key = url + "@" + w + "x" + h + "r" + radius;
        Bitmap hit = CACHE.get(key);
        if (hit != null) { v.setImageBitmap(hit); return; }
        v.setImageDrawable(null);
        IO.execute(() -> {
            try {
                byte[] b = cached(url);
                BitmapFactory.Options o = new BitmapFactory.Options(); o.inJustDecodeBounds = true; BitmapFactory.decodeByteArray(b, 0, b.length, o);
                int s = 1; while (o.outWidth / (s * 2) >= w && o.outHeight / (s * 2) >= h) s *= 2;
                o = new BitmapFactory.Options(); o.inSampleSize = s;
                Bitmap bm = BitmapFactory.decodeByteArray(b, 0, b.length, o);
                if (bm == null) return;
                if (radius > 0) bm = rounded(bm, w, h, radius);
                else if (bm.getWidth() > w * 1.5f) { Bitmap sc = Bitmap.createScaledBitmap(bm, w, Math.max(1, bm.getHeight() * w / bm.getWidth()), true); if (sc != bm) bm.recycle(); bm = sc; }
                bm.prepareToDraw(); CACHE.put(key, bm);
                final Bitmap f = bm;
                MAIN.post(() -> { if (url.equals(v.getTag())) v.setImageBitmap(f); });
            } catch (Exception ignored) { }
        });
    }
}
