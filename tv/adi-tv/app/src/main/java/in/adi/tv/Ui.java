package in.adi.tv;

import android.graphics.*;
import android.graphics.drawable.Drawable;

/** Drawing helpers for the hall home: colours, the background (painted once into a bitmap), glass shapes and line icons. */
final class Ui {
    static float S = 1f;                       // px per design px (design is 1920x1080)
    static int px(float d) { return Math.round(d * S); }

    private static final java.util.Map<Integer, Typeface> FONTS = new java.util.HashMap<>();
    static boolean SYS;
    static Typeface font(android.content.Context c, int weight, boolean display) {
        int k = weight * 2 + (display ? 1 : 0) + (SYS ? 10000 : 0); Typeface t = FONTS.get(k);
        if (t == null && SYS) { t = Typeface.create(weight >= 600 ? "sans-serif-medium" : "sans-serif", Typeface.NORMAL); FONTS.put(k, t); }
        if (t == null) { try { t = new Typeface.Builder(c.getAssets(), "inter.ttf").setFontVariationSettings("'wght' " + weight + ", 'opsz' " + (display ? 32 : 14)).build(); } catch (Exception e) { t = null; }
            if (t == null) t = Typeface.create(weight >= 600 ? "sans-serif-medium" : "sans-serif", weight >= 700 ? Typeface.BOLD : Typeface.NORMAL); FONTS.put(k, t); }
        return t;
    }

    /** soft drop shadow baked around a finished tile: the GPU then draws one bitmap, shadow included */
    static Bitmap shadowed(Bitmap tile, int m, float r, boolean dark) {
        if (m <= 0) return tile;
        int w = tile.getWidth() + 2 * m, h = tile.getHeight() + 2 * m;
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(out);
        Paint s = new Paint(Paint.ANTI_ALIAS_FLAG); s.setColor(dark ? 0xFF000000 : 0xFFE9E9F2); s.setShadowLayer(m * 0.75f, 0, m * 0.35f, dark ? 0x99000000 : 0x382A2C5C);
        c.drawRoundRect(new RectF(m, m, m + tile.getWidth(), m + tile.getHeight()), r, r, s);
        c.drawBitmap(tile, m, m, null); out.prepareToDraw(); return out;
    }

    static final class Theme {
        final boolean dark; final int fg, sub, faint, glass, glass2, line, dark0, onDark, acc, tile, pTop, pBot, pfg, psub, pTile, pOn, pTrack;
        final int[] wash;
        Theme(boolean dark) {
            this.dark = dark;
            fg = dark ? 0xFFF5F5F7 : 0xFF14151A; sub = dark ? 0xFFA1A1AA : 0xFF62636E; faint = dark ? 0xFF6E6F78 : 0xFF9A9BA6;
            glass = dark ? 0x14FFFFFF : 0x9EFFFFFF; glass2 = dark ? 0x24FFFFFF : 0xD9FFFFFF; line = dark ? 0x1AFFFFFF : 0xE6FFFFFF;
            dark0 = dark ? 0xFFF5F5F7 : 0xFF14151A; onDark = dark ? 0xFF0B0C10 : 0xFFFFFFFF; tile = dark ? 0x14FFFFFF : 0xB3FFFFFF;
            acc = dark ? 0xFF0A84FF : 0xFF007AFF;
            // Nava: lavender top-left, lime-cream top-right, peach bottom-right, sky bottom-left; dark is graphite with faint cool light
            wash = dark ? new int[]{0xFF050506, 0xFF15171B, 0xFF121316, 0xFF141416, 0xFF101215}
                        : new int[]{0xFFF2F2F7, 0xFFE4E3FB, 0xFFEAF5CF, 0xFFFFE6D3, 0xFFD8E9FF};
            pTop = dark ? 0xF71C1D22 : 0xF7FFFFFF; pBot = dark ? 0xFA131418 : 0xF7F1F2F7; pfg = dark ? 0xFFF5F5F7 : 0xFF14151A; psub = dark ? 0xFF9A9BA6 : 0xFF6E6F7A;
            pTile = dark ? 0x12FFFFFF : 0x0D14151A; pOn = dark ? 0x400A84FF : 0x26007AFF; pTrack = dark ? 0x26FFFFFF : 0x1F14151A;
        }
    }

    /** soft pastel (or indigo) wash with a couple of faint wave lines: drawn once, shown as the window background */
    static Bitmap background(int w, int h, Theme t) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.RGB_565);
        Canvas c = new Canvas(b); c.drawColor(t.wash[0]);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.DITHER_FLAG);
        float[][] spots = {{0.12f, 0.05f, 0.75f}, {0.78f, 0.0f, 0.7f}, {0.9f, 0.85f, 0.65f}, {0.05f, 0.95f, 0.6f}};
        for (int i = 0; i < spots.length; i++) {
            float cx = spots[i][0] * w, cy = spots[i][1] * h, r = spots[i][2] * w;
            p.setShader(new RadialGradient(cx, cy, r, new int[]{t.wash[i + 1], t.wash[i + 1] & 0x00FFFFFF}, null, Shader.TileMode.CLAMP));
            c.drawCircle(cx, cy, r, p);
        }
        p.setShader(null); if (t.dark) return b; p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(px(2)); p.setColor(0x8CFFFFFF);
        Path a = new Path(); a.moveTo(-40 * S, 760 * S); a.cubicTo(380 * S, 600 * S, 760 * S, 900 * S, 1180 * S, 720 * S); a.cubicTo(1500 * S, 600 * S, 1800 * S, 560 * S, 1980 * S, 690 * S); c.drawPath(a, p);
        Path b2 = new Path(); b2.moveTo(-40 * S, 840 * S); b2.cubicTo(420 * S, 700 * S, 820 * S, 980 * S, 1240 * S, 800 * S); b2.cubicTo(1560 * S, 680 * S, 1820 * S, 660 * S, 1980 * S, 780 * S); c.drawPath(b2, p);
        return b;
    }

    /** rounded rectangle with optional rim; used for pills, panels and tiles */
    static final class Round extends Drawable {
        final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG), rim = new Paint(Paint.ANTI_ALIAS_FLAG); final float r; final RectF rf = new RectF();
        Round(int color, float radius, int rimColor, float rimW) { fill.setColor(color); r = radius; rim.setStyle(Paint.Style.STROKE); rim.setColor(rimColor); rim.setStrokeWidth(rimW); }
        Round(int color, float radius) { this(color, radius, 0, 0); }
        @Override public void draw(Canvas c) { rf.set(getBounds()); float h = rim.getStrokeWidth() / 2; rf.inset(h, h); c.drawRoundRect(rf, r, r, fill); if (rim.getStrokeWidth() > 0 && rim.getColor() != 0) c.drawRoundRect(rf, r, r, rim); }
        @Override public void setAlpha(int a) { } @Override public void setColorFilter(ColorFilter f) { } @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    /** glossy sheen laid over artwork (the Nava "glass" top-left light) */
    static final class Sheen extends Drawable {
        final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG), rim = new Paint(Paint.ANTI_ALIAS_FLAG); final float r; final RectF rf = new RectF();
        Sheen(float radius) { r = radius; rim.setStyle(Paint.Style.STROKE); rim.setStrokeWidth(px(2)); rim.setColor(0x59FFFFFF); }
        @Override protected void onBoundsChange(Rect b) { p.setShader(new LinearGradient(b.left, b.top, b.left + b.width() * 0.62f, b.top + b.height() * 0.8f, new int[]{0x73FFFFFF, 0x14FFFFFF, 0x00FFFFFF}, new float[]{0, 0.4f, 1}, Shader.TileMode.CLAMP)); }
        @Override public void draw(Canvas c) { rf.set(getBounds()); c.drawRoundRect(rf, r, r, p); rf.inset(px(1), px(1)); c.drawRoundRect(rf, r, r, rim); }
        @Override public void setAlpha(int a) { } @Override public void setColorFilter(ColorFilter f) { } @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    /** focus ring: white inner rim + accent outer rim */
    static final java.util.Map<String, Bitmap> RINGS = new java.util.HashMap<>();
    static final class Ring extends Drawable {
        final Paint a = new Paint(Paint.ANTI_ALIAS_FLAG), b = new Paint(Paint.ANTI_ALIAS_FLAG); final float r; final RectF rf = new RectF();
        float inset = 0;
        Ring(float radius, int acc, float inset) { this(radius, acc); this.inset = inset; }
        Ring(float radius, int acc) { r = radius; a.setStyle(Paint.Style.STROKE); a.setStrokeWidth(px(3)); a.setColor(Color.WHITE); b.setStyle(Paint.Style.STROKE); b.setStrokeWidth(px(3)); b.setColor(acc); }
        // baked once into a bitmap: a stroked round rect under a changing scale would be re-rasterised on the CPU every frame
        private Bitmap baked; private int bw, bh; private final Paint bp = new Paint(Paint.FILTER_BITMAP_FLAG);
        @Override public void draw(Canvas c) {
            Rect bo = getBounds(); if (bo.width() <= 0) return;
            if (baked == null || bw != bo.width() || bh != bo.height()) { bw = bo.width(); bh = bo.height(); String key = bw + "x" + bh + ":" + r + ":" + b.getColor() + ":" + inset; baked = RINGS.get(key);
                if (baked != null) { c.drawBitmap(baked, bo.left, bo.top, bp); return; }
                baked = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888); RINGS.put(key, baked); Canvas k = new Canvas(baked);
                rf.set(0, 0, bw, bh); rf.inset(inset + px(2), inset + px(2)); k.drawRoundRect(rf, r, r, a); rf.inset(-px(3), -px(3)); k.drawRoundRect(rf, r + px(3), r + px(3), b); baked.prepareToDraw(); }
            c.drawBitmap(baked, bo.left, bo.top, bp);
        }
        @Override public void setAlpha(int x) { } @Override public void setColorFilter(ColorFilter f) { } @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    /** line icons (24-unit grid, lucide-like) */
    static final class Icon extends Drawable {
        String name; final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        Icon(String name, int color) { this.name = name; p.setColor(color); p.setStyle(Paint.Style.STROKE); p.setStrokeCap(Paint.Cap.ROUND); p.setStrokeJoin(Paint.Join.ROUND); }
        void color(int c) { p.setColor(c); invalidateSelf(); }
        @Override public void draw(Canvas c) {
            Rect b = getBounds(); float k = b.width() / 24f; c.save(); c.translate(b.left, b.top); c.scale(k, k); p.setStrokeWidth(2f);
            Path q = new Path(); p.setStyle(Paint.Style.STROKE);
            switch (name) {
                case "home": q.moveTo(3, 10.5f); q.lineTo(12, 3); q.lineTo(21, 10.5f); q.lineTo(21, 20); q.lineTo(15, 20); q.lineTo(15, 14); q.lineTo(9, 14); q.lineTo(9, 20); q.lineTo(3, 20); q.close(); c.drawPath(q, p); break;
                case "lib": for (int i = 0; i < 4; i++) c.drawRoundRect(new RectF(3 + (i % 2) * 11, 3 + (i / 2) * 11, 10 + (i % 2) * 11, 10 + (i / 2) * 11), 2, 2, p); break;
                case "search": c.drawCircle(11, 11, 7, p); c.drawLine(16.5f, 16.5f, 20, 20, p); break;
                case "set": c.drawLine(4, 6, 14, 6, p); c.drawLine(18, 6, 20, 6, p); c.drawLine(4, 12, 8, 12, p); c.drawLine(12, 12, 20, 12, p); c.drawLine(4, 18, 16, 18, p); c.drawCircle(16, 6, 2, p); c.drawCircle(10, 12, 2, p); c.drawCircle(18, 18, 2, p); break;
                case "wifi": q.addArc(new RectF(2, 2, 22, 22), 215, 110); q.addArc(new RectF(5.5f, 5.5f, 18.5f, 18.5f), 215, 110); q.addArc(new RectF(9, 9.5f, 15, 15.5f), 215, 110); c.drawPath(q, p); p.setStyle(Paint.Style.FILL); c.drawCircle(12, 18.5f, 1.4f, p); break;
                case "play": p.setStyle(Paint.Style.FILL); q.moveTo(7, 4.5f); q.lineTo(19, 12); q.lineTo(7, 19.5f); q.close(); c.drawPath(q, p); break;
                case "pause": p.setStyle(Paint.Style.FILL); c.drawRoundRect(new RectF(6, 5, 10, 19), 1, 1, p); c.drawRoundRect(new RectF(14, 5, 18, 19), 1, 1, p); break;
                case "next": p.setStyle(Paint.Style.FILL); q.moveTo(5, 5); q.lineTo(15, 12); q.lineTo(5, 19); q.close(); c.drawPath(q, p); p.setStyle(Paint.Style.STROKE); c.drawLine(19, 5, 19, 19, p); break;
                case "prev": p.setStyle(Paint.Style.FILL); q.moveTo(19, 5); q.lineTo(9, 12); q.lineTo(19, 19); q.close(); c.drawPath(q, p); p.setStyle(Paint.Style.STROKE); c.drawLine(5, 5, 5, 19, p); break;
                case "star": case "starF": star(q); if (name.equals("starF")) { p.setStyle(Paint.Style.FILL_AND_STROKE); } c.drawPath(q, p); break;
                case "chev": q.moveTo(9, 6); q.lineTo(15, 12); q.lineTo(9, 18); c.drawPath(q, p); break;
                case "tv": c.drawRoundRect(new RectF(2, 6, 22, 19), 2, 2, p); q.moveTo(8, 2); q.lineTo(12, 6); q.lineTo(16, 2); c.drawPath(q, p); break;
                case "music": c.drawLine(9, 18, 9, 5, p); c.drawLine(9, 5, 21, 3, p); c.drawLine(21, 3, 21, 16, p); c.drawCircle(6, 18, 3, p); c.drawCircle(18, 16, 3, p); break;
                case "sun": c.drawCircle(12, 12, 4, p); for (int i = 0; i < 8; i++) { double a = Math.PI / 4 * i; c.drawLine(12 + (float) Math.cos(a) * 7, 12 + (float) Math.sin(a) * 7, 12 + (float) Math.cos(a) * 9.5f, 12 + (float) Math.sin(a) * 9.5f, p); } break;
                case "moon": q.addArc(new RectF(3, 3, 21, 21), 60, 280); q.arcTo(new RectF(9, 1, 23, 15), 160, -200); c.drawPath(q, p); break;
                case "clock": c.drawCircle(12, 12, 9, p); q.moveTo(12, 7); q.lineTo(12, 12); q.lineTo(15, 14); c.drawPath(q, p); break;
                case "vol": p.setStyle(Paint.Style.FILL); q.moveTo(4, 9); q.lineTo(8, 9); q.lineTo(13, 5); q.lineTo(13, 19); q.lineTo(8, 15); q.lineTo(4, 15); q.close(); c.drawPath(q, p); p.setStyle(Paint.Style.STROKE); c.drawArc(new RectF(12, 7, 19, 17), -60, 120, false, p); break;
                case "power": c.drawLine(12, 2, 12, 12, p); c.drawArc(new RectF(3.5f, 4.5f, 20.5f, 21.5f), -60, 300, false, p); break;
                case "news": c.drawRoundRect(new RectF(3, 4, 21, 20), 2, 2, p); c.drawLine(7, 9, 17, 9, p); c.drawLine(7, 13, 17, 13, p); c.drawLine(7, 16.5f, 13, 16.5f, p); break;
                case "sport": c.drawCircle(12, 12, 9, p); c.drawArc(new RectF(-1, 3, 13, 21), -50, 100, false, p); c.drawArc(new RectF(11, 3, 25, 21), 130, 100, false, p); break;
                case "film": c.drawRoundRect(new RectF(2, 3, 22, 21), 2, 2, p); c.drawLine(7, 3, 7, 21, p); c.drawLine(17, 3, 17, 21, p); c.drawLine(2, 8, 7, 8, p); c.drawLine(2, 16, 7, 16, p); c.drawLine(17, 8, 22, 8, p); c.drawLine(17, 16, 22, 16, p); break;
                case "kids": c.drawCircle(12, 12, 9, p); c.drawArc(new RectF(8, 9, 16, 16.5f), 20, 140, false, p); p.setStyle(Paint.Style.FILL); c.drawCircle(9, 10, 1.1f, p); c.drawCircle(15, 10, 1.1f, p); break;
                case "spark": q.moveTo(12, 3); q.lineTo(14, 10); q.lineTo(21, 12); q.lineTo(14, 14); q.lineTo(12, 21); q.lineTo(10, 14); q.lineTo(3, 12); q.lineTo(10, 10); q.close(); c.drawPath(q, p); break;
                case "plus": c.drawLine(12, 4, 12, 20, p); c.drawLine(4, 12, 20, 12, p); break;
                case "check": q.moveTo(5, 12.5f); q.lineTo(10, 17.5f); q.lineTo(19, 7); c.drawPath(q, p); break;
                case "phone": c.drawRoundRect(new RectF(6, 2, 18, 22), 2, 2, p); c.drawLine(11, 18, 13, 18, p); break;
                case "gear": c.drawCircle(12, 12, 3, p); c.drawCircle(12, 12, 8, p); for (int i = 0; i < 8; i++) { double a = Math.PI / 4 * i; c.drawLine(12 + (float) Math.cos(a) * 8, 12 + (float) Math.sin(a) * 8, 12 + (float) Math.cos(a) * 10.5f, 12 + (float) Math.sin(a) * 10.5f, p); } break;
                case "input": c.drawRoundRect(new RectF(3, 4, 21, 16), 2, 2, p); c.drawLine(8, 20, 16, 20, p); c.drawLine(12, 16, 12, 20, p); break;
                case "shuffle": q.moveTo(3, 7); q.lineTo(7, 7); q.lineTo(17, 17); q.lineTo(21, 17); q.moveTo(3, 17); q.lineTo(7, 17); q.lineTo(17, 7); q.lineTo(21, 7); q.moveTo(18, 4); q.lineTo(21, 7); q.lineTo(18, 10); q.moveTo(18, 14); q.lineTo(21, 17); q.lineTo(18, 20); c.drawPath(q, p); break;
                case "repeat": case "repeat1": q.moveTo(4, 11); q.lineTo(4, 8); q.lineTo(18, 8); q.moveTo(15, 5); q.lineTo(18, 8); q.lineTo(15, 11); q.moveTo(20, 13); q.lineTo(20, 16); q.lineTo(6, 16); q.moveTo(9, 19); q.lineTo(6, 16); q.lineTo(9, 13); c.drawPath(q, p); if (name.equals("repeat1")) { p.setStyle(Paint.Style.FILL); c.drawCircle(12, 12, 1.8f, p); } break;
                case "heart": case "heartF": q.moveTo(12, 20); q.cubicTo(4, 14, 2, 10, 4, 6.5f); q.cubicTo(6, 3.5f, 10, 4, 12, 7); q.cubicTo(14, 4, 18, 3.5f, 20, 6.5f); q.cubicTo(22, 10, 20, 14, 12, 20); q.close(); if (name.equals("heartF")) p.setStyle(Paint.Style.FILL_AND_STROKE); c.drawPath(q, p); break;
                case "radio": c.drawCircle(12, 12, 2, p); c.drawArc(new RectF(6, 6, 18, 18), -40, 80, false, p); c.drawArc(new RectF(6, 6, 18, 18), 140, 80, false, p); c.drawArc(new RectF(2, 2, 22, 22), -40, 80, false, p); c.drawArc(new RectF(2, 2, 22, 22), 140, 80, false, p); break;
                case "user": c.drawCircle(12, 8, 4, p); c.drawArc(new RectF(4, 13, 20, 29), 180, 180, false, p); break;
                case "back10": case "fwd10": { boolean f = name.equals("fwd10"); c.drawArc(new RectF(4, 4, 20, 20), f ? -60 : -120, f ? 300 : -300, false, p); float x = f ? 18 : 6; q.moveTo(x - 3, 2.5f); q.lineTo(x, 5.5f); q.lineTo(x - (f ? 3 : -3) * 0, 5.5f); c.drawLine(x, 5.5f, f ? x - 4 : x + 4, 5.5f, p); c.drawLine(x, 5.5f, x, 1.5f, p); break; }
                case "cc": c.drawRoundRect(new RectF(2, 5, 22, 19), 3, 3, p); c.drawArc(new RectF(5, 9, 11, 15), 45, 270, false, p); c.drawArc(new RectF(13, 9, 19, 15), 45, 270, false, p); break;
                case "lyrics": c.drawLine(4, 6, 20, 6, p); c.drawLine(4, 11, 20, 11, p); c.drawLine(4, 16, 13, 16, p); c.drawCircle(17.5f, 18, 2, p); c.drawLine(19.5f, 18, 19.5f, 12, p); break;
                case "album": c.drawCircle(12, 12, 9, p); c.drawCircle(12, 12, 2.5f, p); break;
                case "list": for (int i = 0; i < 3; i++) { c.drawLine(8, 6 + i * 6, 20, 6 + i * 6, p); c.drawCircle(4.5f, 6 + i * 6, 0.8f, p); } break;
                case "moon2": c.drawCircle(12, 12, 9, p); break;
                case "image": c.drawRoundRect(new RectF(3, 3, 21, 21), 2, 2, p); c.drawCircle(9, 9, 2, p); q.moveTo(21, 15); q.lineTo(16, 10); q.lineTo(5, 21); c.drawPath(q, p); break;
                default: c.drawRoundRect(new RectF(4, 4, 20, 20), 4, 4, p);
            }
            c.restore();
        }
        private static void star(Path q) { float[] pts = {12, 3, 14.8f, 8.7f, 21, 9.6f, 16.5f, 14, 17.5f, 20.2f, 12, 17.3f, 6.5f, 20.2f, 7.5f, 14, 3, 9.6f, 9.2f, 8.7f}; q.moveTo(pts[0], pts[1]); for (int i = 2; i < pts.length; i += 2) q.lineTo(pts[i], pts[i + 1]); q.close(); }
        @Override public void setAlpha(int a) { p.setAlpha(a); } @Override public void setColorFilter(ColorFilter f) { p.setColorFilter(f); } @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    /** a whole tile baked into one bitmap (one draw per tile per frame on the Mali-470): glass or pastel card, art, sheen, number */
    static Bitmap bake(int w, int h, float r, int bg, int[] grad, Drawable icon, float iconFrac, Bitmap art, String no, String name) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(b); RectF rf = new RectF(0, 0, w, h);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        if (grad != null) p.setShader(new LinearGradient(0, 0, w, h, grad[0], grad[1], Shader.TileMode.CLAMP)); else p.setColor(bg);
        c.drawRoundRect(rf, r, r, p); p.setShader(null);
        if (icon != null) { int iw = Math.round(w * iconFrac), ih = Math.round(h * iconFrac); icon.setBounds((w - iw) / 2, (h - ih) / 2, (w + iw) / 2, (h + ih) / 2); icon.draw(c); }
        if (art != null) { float k = Math.min(w * iconFrac / art.getWidth(), h * 0.52f / art.getHeight()); int aw = Math.round(art.getWidth() * k), ah = Math.round(art.getHeight() * k);
            c.drawBitmap(art, null, new Rect((w - aw) / 2, (h - ah) / 2, (w + aw) / 2, (h + ah) / 2), p); }
        else if (name != null) { Paint t = new Paint(Paint.ANTI_ALIAS_FLAG); t.setColor(grad == null && Color.luminance(bg) > 0.5f ? 0xFF1C1C1E : Color.WHITE); t.setTextSize(px(26)); t.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD)); t.setTextAlign(Paint.Align.CENTER);
            String n = name.length() > 16 ? name.substring(0, 15) + "\u2026" : name; c.drawText(n, w / 2f, h / 2f + px(9), t); }
        if (grad != null) { Paint wv = new Paint(Paint.ANTI_ALIAS_FLAG); wv.setStyle(Paint.Style.STROKE); wv.setStrokeWidth(Math.max(1, w / 160f)); wv.setColor(0x40FFFFFF);
            Path a = new Path(); a.moveTo(-w * 0.1f, h * 0.78f); a.cubicTo(w * 0.3f, h * 0.45f, w * 0.6f, h * 1.05f, w * 1.1f, h * 0.55f); c.drawPath(a, wv);
            Path b2 = new Path(); b2.moveTo(-w * 0.1f, h * 0.95f); b2.cubicTo(w * 0.35f, h * 0.65f, w * 0.7f, h * 1.2f, w * 1.1f, h * 0.8f); c.drawPath(b2, wv); }
        if (grad != null) { Paint sh = new Paint(Paint.ANTI_ALIAS_FLAG); sh.setShader(new LinearGradient(0, 0, w * 0.62f, h * 0.8f, new int[]{0x66FFFFFF, 0x12FFFFFF, 0x00FFFFFF}, new float[]{0, 0.4f, 1}, Shader.TileMode.CLAMP)); c.drawRoundRect(rf, r, r, sh); }
        if (no != null) { Paint t = new Paint(Paint.ANTI_ALIAS_FLAG); t.setColor(grad == null && Color.luminance(bg) > 0.5f ? 0x8C1C1C1E : 0xE6FFFFFF); t.setTextSize(px(18)); t.setTypeface(Typeface.create("monospace", Typeface.BOLD)); c.drawText(no, px(18), px(34), t); }
        b.prepareToDraw(); return b;
    }

    /** an app icon as a full-bleed glossy tile (Nava style): adaptive icons fill the square, corners baked in once */
    /** an icon whose artwork wants room around it (Play Store): white tile, logo at its natural size */
    static Bitmap fitIcon(Drawable d, int size, float r) {
        Bitmap tmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(tmp); c.drawColor(0xFFFFFFFF);
        Drawable fg = d instanceof android.graphics.drawable.AdaptiveIconDrawable ? ((android.graphics.drawable.AdaptiveIconDrawable) d).getForeground() : d; int o = Math.round(size * 0.14f);
        if (fg != null && fg != d) { fg.setBounds(-o, -o, size + o, size + o); fg.draw(c); }
        else if (fg != null) { int in = Math.round(size * 0.2f); fg.setBounds(in, in, size - in, size - in); fg.draw(c); }   // a plain bitmap icon: centred with room, never blown up
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888); Canvas k = new Canvas(out); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        p.setShader(new BitmapShader(tmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)); k.drawRoundRect(new RectF(0, 0, size, size), r, r, p); tmp.recycle(); out.prepareToDraw(); return out;
    }
    static Bitmap bakeIcon(Drawable d, int size, float r, boolean sheen) { return bakeIcon(d, size, r, sheen, false); }
    static Bitmap bakeIcon(Drawable d, int size, float r, boolean sheen, boolean zoom) {
        Bitmap tmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(tmp); c.drawColor(Color.WHITE);
        if (d instanceof android.graphics.drawable.AdaptiveIconDrawable) {
            android.graphics.drawable.AdaptiveIconDrawable a = (android.graphics.drawable.AdaptiveIconDrawable) d; int o = size / 4;
            for (Drawable l : new Drawable[]{a.getBackground(), a.getForeground()}) if (l != null) { l.setBounds(-o, -o, size + o, size + o); l.draw(c); }
            // a small logo floating in the safe zone (Sony LIV): zoom the layers so the logo fills the tile like Nava's icons
            Bitmap sm = Bitmap.createScaledBitmap(tmp, 64, 64, true); int ec = sm.getPixel(1, 1), x0 = 64, y0 = 64, x1 = -1, y1 = -1;
            for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) { int p = sm.getPixel(x, y); if (Math.abs(Color.red(p) - Color.red(ec)) + Math.abs(Color.green(p) - Color.green(ec)) + Math.abs(Color.blue(p) - Color.blue(ec)) > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
            sm.recycle(); float cw = (x1 - x0 + 1) / 64f, ch = (y1 - y0 + 1) / 64f;
            if (zoom && x1 > 0 && Math.max(cw, ch) < 0.62f) {
                float k = Math.min(1.6f, 0.80f / Math.max(cw, ch)); float ccx = (x0 + x1 + 1) / 2f / 64f * size, ccy = (y0 + y1 + 1) / 2f / 64f * size;
                c.drawColor(Color.WHITE); c.save(); c.translate(size / 2f, size / 2f); c.scale(k, k); c.translate(-ccx, -ccy);
                for (Drawable l : new Drawable[]{a.getBackground(), a.getForeground()}) if (l != null) { l.setBounds(-o, -o, size + o, size + o); l.draw(c); }
                c.restore();
            }
        } else if (d != null) { trimmed(d, size, c, zoom); }
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888); Canvas oc = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG); p.setShader(new BitmapShader(tmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        RectF rf = new RectF(0, 0, size, size); oc.drawRoundRect(rf, r, r, p);
        if (sheen) { Paint sh = new Paint(Paint.ANTI_ALIAS_FLAG); sh.setShader(new LinearGradient(0, 0, size * 0.7f, size * 0.85f, new int[]{0x40FFFFFF, 0x0AFFFFFF, 0x00FFFFFF}, new float[]{0, 0.45f, 1}, Shader.TileMode.CLAMP)); oc.drawRoundRect(rf, r, r, sh);
            Paint rim = new Paint(Paint.ANTI_ALIAS_FLAG); rim.setStyle(Paint.Style.STROKE); rim.setStrokeWidth(Math.max(1, size / 160f)); rim.setColor(0x33FFFFFF); rf.inset(rim.getStrokeWidth() / 2, rim.getStrokeWidth() / 2); oc.drawRoundRect(rf, r, r, rim); }
        tmp.recycle(); out.prepareToDraw(); return out;
    }

    /** a legacy icon: find its opaque box, fill the tile with the edge colour, and blow the art up to cover */
    static void trimmed(Drawable d, int size, Canvas c, boolean zoom) {
        int n = 96; Bitmap s = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888); d.setBounds(0, 0, n, n); d.draw(new Canvas(s));
        int x0 = n, y0 = n, x1 = -1, y1 = -1;
        for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) if (Color.alpha(s.getPixel(x, y)) > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        if (x1 < 0) { d.setBounds(0, 0, size, size); d.draw(c); s.recycle(); return; }
        if (zoom && (x1 - x0) > n * 0.9f && (y1 - y0) > n * 0.9f) {   // opaque square: look for the logo inside the plate
            int ec = s.getPixel(x0 + 2, y0 + 2), cx0 = n, cy0 = n, cx1 = -1, cy1 = -1;
            for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { int p = s.getPixel(x, y); int dd = Math.abs(Color.red(p) - Color.red(ec)) + Math.abs(Color.green(p) - Color.green(ec)) + Math.abs(Color.blue(p) - Color.blue(ec));
                if (dd > 60 && Color.alpha(p) > 200) { cx0 = Math.min(cx0, x); cx1 = Math.max(cx1, x); cy0 = Math.min(cy0, y); cy1 = Math.max(cy1, y); } }
            float cw = (cx1 - cx0 + 1) / (float) n, ch = (cy1 - cy0 + 1) / (float) n;
            if (cx1 > 0 && Math.max(cw, ch) < 0.72f) {
                c.drawColor(ec | 0xFF000000); float k = 0.80f / Math.max(cw, ch); int full = Math.round(size * k);
                float ccx = (cx0 + cx1 + 1) / 2f / n * full, ccy = (cy0 + cy1 + 1) / 2f / n * full; int ox = Math.round(size / 2f - ccx), oy = Math.round(size / 2f - ccy);
                d.setBounds(ox, oy, ox + full, oy + full); d.draw(c); s.recycle(); return;
            }
        }
        // edge colour: the opaque pixel just inside the box on each side, averaged
        int[] e = {s.getPixel((x0 + x1) / 2, y0 + 1), s.getPixel((x0 + x1) / 2, y1 - 1), s.getPixel(x0 + 1, (y0 + y1) / 2), s.getPixel(x1 - 1, (y0 + y1) / 2)};
        int rr = 0, gg = 0, bb = 0; for (int v : e) { rr += Color.red(v); gg += Color.green(v); bb += Color.blue(v); } c.drawColor(Color.rgb(rr / 4, gg / 4, bb / 4));
        float bw = (x1 - x0 + 1) / (float) n, bh = (y1 - y0 + 1) / (float) n, k = 1f / Math.max(0.05f, Math.min(bw, bh));
        // a square-ish opaque box gets covered; a wide or tall logo is fitted with a little margin instead
        if (Math.abs(bw - bh) > 0.18f) k = 0.86f / Math.max(bw, bh);
        int full = Math.round(size * k); float cx = (x0 + x1 + 1) / 2f / n * full, cy = (y0 + y1 + 1) / 2f / n * full;
        int ox = Math.round(size / 2f - cx), oy = Math.round(size / 2f - cy); d.setBounds(ox, oy, ox + full, oy + full); d.draw(c); s.recycle();
    }

    /** an Apps-page icon with an On Home check badge (or a dimmed icon when it is hidden) */
    static Bitmap badge(Bitmap ic, boolean on, int acc) {
        Bitmap b = ic.copy(Bitmap.Config.ARGB_8888, true); Canvas c = new Canvas(b); int w = b.getWidth(); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        if (!on) { p.setColor(0x66000000); c.drawRoundRect(new RectF(0, 0, w, b.getHeight()), Math.min(w, b.getHeight()) * 0.2f, Math.min(w, b.getHeight()) * 0.2f, p); }
        int mn = Math.min(w, b.getHeight()); float r = mn * 0.11f, cx = w - r - mn * 0.07f, cy = r + mn * 0.07f;   // a small corner badge, clear of the name
        p.setColor(on ? acc : 0xCC2C2C2E); c.drawCircle(cx, cy, r, p); p.setColor(Color.WHITE); p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(r * 0.22f); p.setStrokeCap(Paint.Cap.ROUND);
        if (on) { Path q = new Path(); q.moveTo(cx - r * 0.45f, cy + r * 0.02f); q.lineTo(cx - r * 0.1f, cy + r * 0.38f); q.lineTo(cx + r * 0.48f, cy - r * 0.32f); c.drawPath(q, p); }
        else { c.drawLine(cx - r * 0.45f, cy, cx + r * 0.45f, cy, p); c.drawLine(cx, cy - r * 0.45f, cx, cy + r * 0.45f, p); }
        b.prepareToDraw(); return b;
    }

    /** the stage light behind the hero: the art shrunk to a few pixels (so only its colours survive), blurred,
     *  white and grey parts dimmed, and faded to nothing well before the left and bottom edges */
    static Bitmap glow(Bitmap src, int color, boolean dark) {
        int W = 96, H = 57; int[] px = new int[W * H];
        if (src != null) { Bitmap t = Bitmap.createScaledBitmap(src, 6, 6, true); Bitmap u = Bitmap.createScaledBitmap(t, W, H, true); u.getPixels(px, 0, W, 0, 0, W, H); t.recycle(); u.recycle(); }
        else java.util.Arrays.fill(px, color);
        for (int pass = 0; pass < 3; pass++) px = blur(px, W, H, 7);
        float[] hsv = new float[3];
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
            int c = px[y * W + x]; Color.colorToHSV(c | 0xFF000000, hsv);
            float sat = hsv[1]; hsv[1] = Math.min(1f, sat * 1.25f); hsv[2] = Math.min(hsv[2], dark ? 0.85f : 1f);
            float dx = (x / (float) (W - 1) - 0.64f) / 0.64f, dy = (y / (float) (H - 1) - 0.30f) / 0.70f, d = (float) Math.sqrt(dx * dx + dy * dy);
            float fall = Math.max(0f, 1f - d); fall = fall * fall * (3 - 2 * fall);
            float a = fall * (dark ? 0.62f : 0.75f) * (0.30f + 0.70f * sat) * (Color.alpha(c) / 255f);
            px[y * W + x] = Color.HSVToColor(Math.round(a * 255), hsv);
        }
        Bitmap b = Bitmap.createBitmap(px, W, H, Bitmap.Config.ARGB_8888); b.prepareToDraw(); return b;
    }
    private static int[] blur(int[] in, int w, int h, int r) {
        int[] tmp = new int[in.length], out = new int[in.length];
        for (int pass = 0; pass < 2; pass++) { int[] src = pass == 0 ? in : tmp, dst = pass == 0 ? tmp : out; boolean hor = pass == 0;
            int len = hor ? w : h, lines = hor ? h : w;
            for (int l = 0; l < lines; l++) for (int i = 0; i < len; i++) { int a = 0, rr = 0, gg = 0, bb = 0, n = 0;
                for (int k = -r; k <= r; k++) { int j = Math.min(len - 1, Math.max(0, i + k)); int c = src[hor ? l * w + j : j * w + l]; a += c >>> 24; rr += (c >> 16) & 255; gg += (c >> 8) & 255; bb += c & 255; n++; }
                dst[hor ? l * w + i : i * w + l] = ((a / n) << 24) | ((rr / n) << 16) | ((gg / n) << 8) | (bb / n); } }
        return out;
    }

    /** the whole stage in one opaque image: Apple-dark base with a soft pool of the focused item's colour up at the
     *  top right, fading smoothly to the base long before any edge. Small and lightly dithered, scaled up by the GPU. */
    static int base(boolean dark) { return dark ? 0xFF09090B : 0xFFF2F2F7; }
    static Bitmap stage(int tint, boolean dark) {
        int W = 160, H = 90; int[] px = new int[W * H]; int base = base(dark);
        float[] hsv = new float[3]; Color.colorToHSV(tint == 0 ? 0xFF3A4A66 : tint, hsv);
        if (hsv[1] < 0.18f) { hsv[0] = 222; hsv[1] = 0.25f; }   // black, white or grey art: a cool neutral light instead of a muddy one
        hsv[1] = Math.min(0.85f, Math.max(0.45f, hsv[1])); hsv[2] = dark ? 0.62f : 0.95f; int lc = Color.HSVToColor(hsv);
        float br = Color.red(base), bg = Color.green(base), bb = Color.blue(base), lr = Color.red(lc), lg = Color.green(lc), lb = Color.blue(lc);
        java.util.Random rnd = new java.util.Random(7);
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
            float u = x / (float) (W - 1), v = y / (float) (H - 1);
            float dx = (u - 0.78f) / 0.55f, dy = (v - 0.24f) / 0.80f, d = (float) Math.sqrt(dx * dx + dy * dy);
            float a = Math.max(0f, 1f - d); a = a * a * a * (a * (a * 6 - 15) + 10) * (dark ? 0.6f : 0.4f);   // smootherstep: flat at the rim, no seam
            float n = a > 0.004f ? rnd.nextFloat() - 0.5f : 0f;
            int r = Math.round(br + (lr - br) * a + n), g = Math.round(bg + (lg - bg) * a + n), b = Math.round(bb + (lb - bb) * a + n);
            px[y * W + x] = 0xFF000000 | (Math.max(0, Math.min(255, r)) << 16) | (Math.max(0, Math.min(255, g)) << 8) | Math.max(0, Math.min(255, b));
        }
        Bitmap out = Bitmap.createBitmap(px, W, H, Bitmap.Config.ARGB_8888); out.setHasAlpha(false); out.prepareToDraw(); return out;
    }

    /** a logo that is mostly white (DD Sports, Travelxp) needs a dark card or it vanishes */
    static boolean lightArt(Bitmap b) {
        if (b == null) return false; Bitmap s = Bitmap.createScaledBitmap(b, 24, 24, true); float lum = 0, w = 0;
        for (int y = 0; y < 24; y++) for (int x = 0; x < 24; x++) { int p = s.getPixel(x, y); float a = Color.alpha(p) / 255f; if (a < 0.2f) continue; lum += a * (0.3f * Color.red(p) + 0.59f * Color.green(p) + 0.11f * Color.blue(p)) / 255f; w += a; }
        s.recycle(); return w > 20 && lum / w > 0.82f;
    }

    /** the main colour of an icon, for the launch splash */
    static int tint(Bitmap b) {
        Bitmap s = Bitmap.createScaledBitmap(b, 8, 8, true); long rr = 0, gg = 0, bb = 0; int n = 0;
        for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) { int c = s.getPixel(x, y); if (Color.alpha(c) < 200) continue; int mx = Math.max(Color.red(c), Math.max(Color.green(c), Color.blue(c))), mn = Math.min(Color.red(c), Math.min(Color.green(c), Color.blue(c)));
            int w = 1 + (mx - mn) / 16; rr += Color.red(c) * w; gg += Color.green(c) * w; bb += Color.blue(c) * w; n += w; }
        return n == 0 ? 0xFF5B5BF0 : Color.rgb((int) (rr / n), (int) (gg / n), (int) (bb / n));
    }

    static Bitmap blob(int size, int color) {
        Bitmap b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(b); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.DITHER_FLAG);
        p.setShader(new RadialGradient(size / 2f, size / 2f, size / 2f, new int[]{color, color & 0x00FFFFFF}, null, Shader.TileMode.CLAMP)); c.drawCircle(size / 2f, size / 2f, size / 2f, p); return b;
    }

    static final int[][] PASTEL = {{0xFF0A63D6, 0xFF3A9BFF}, {0xFFD62D5B, 0xFFFF6482}, {0xFF0E7FA8, 0xFF4FC3E8}, {0xFFD9731A, 0xFFFFA94D}, {0xFF1E9E52, 0xFF4CD580}, {0xFF128C85, 0xFF40C8C0}, {0xFFC9342C, 0xFFFF6A5E}, {0xFF3A3D45, 0xFF6B6F7A}};
    static Drawable pastel(int i, float radius) {
        int[] c = PASTEL[Math.abs(i) % PASTEL.length];
        android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TL_BR, c);
        g.setCornerRadius(radius); return g;
    }
}
