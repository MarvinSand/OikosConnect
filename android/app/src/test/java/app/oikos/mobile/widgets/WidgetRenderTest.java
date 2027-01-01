package app.oikos.mobile.widgets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Path;
import android.view.View;
import android.view.View.MeasureSpec;
import android.widget.FrameLayout;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

/** Zeichnet alle Widgets mit Beispielen (build/widget-snapshots) und prüft Wechsel, leere Zustände und Zeiten. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35, qualifiers = "w411dp-h891dp-xhdpi", application = android.app.Application.class)
public class WidgetRenderTest {
    private static final long NOW = WidgetRenderer.time("2027-01-05T12:00:00+00:00");
    private final Context c = RuntimeEnvironment.getApplication();

    private Bitmap draw(WidgetKind kind, String look, JSONObject data, int w, int h) {
        WidgetStore.Config cfg = new WidgetStore(c).config(0, kind);
        if (look != null) cfg.look = look;
        WidgetRenderer.Content x = WidgetRenderer.content(kind, cfg, data, 0, 0, true);
        if (kind == WidgetKind.NEXT) x = WidgetRenderer.content(kind, cfg, data, 0, NOW, true);
        float d = c.getResources().getDisplayMetrics().density;
        FrameLayout parent = new FrameLayout(c);
        View v = WidgetRenderer.build(c, 0, kind, cfg, x, true, w, h).apply(c, parent);
        parent.addView(v, new FrameLayout.LayoutParams(-1, -1));
        int pw = Math.round(w * d), ph = Math.round(h * d);
        // Zweimal: Die automatische Schriftgröße steht erst nach dem ersten Layout fest
        for (int i = 0; i < 2; i++) {
            parent.measure(MeasureSpec.makeMeasureSpec(pw, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(ph, MeasureSpec.EXACTLY));
            parent.layout(0, 0, pw, ph);
        }
        Bitmap b = Bitmap.createBitmap(pw, ph, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(b);
        Path clip = new Path();
        clip.addRoundRect(0, 0, pw, ph, 22 * d, 22 * d, Path.Direction.CW);
        canvas.clipPath(clip);
        parent.draw(canvas);
        return b;
    }

    private static void save(Bitmap b, String name) throws Exception {
        File dir = new File("build/widget-snapshots");
        dir.mkdirs();
        try (FileOutputStream o = new FileOutputStream(new File(dir, name + ".png"))) { b.compress(Bitmap.CompressFormat.PNG, 100, o); }
    }

    @Test
    public void snapshots() throws Exception {
        float d = c.getResources().getDisplayMetrics().density;
        WidgetKind[] kinds = WidgetKind.values();
        String[] looks = { "night", "dawn", "light" };
        Bitmap sheet = Bitmap.createBitmap(Math.round(1080 * d), Math.round(kinds.length * 180 * d), Bitmap.Config.ARGB_8888);
        Canvas s = new Canvas(sheet);
        s.drawColor(0xFF6E7F92);
        for (int i = 0; i < kinds.length; i++) {
            WidgetKind k = kinds[i];
            JSONObject data = WidgetSamples.of(k, true);
            float y = (i * 180 + 8) * d;
            Bitmap wide = draw(k, null, data, 340, k == WidgetKind.QUICK ? 84 : 164);
            save(k == WidgetKind.STREAK ? draw(k, null, data, 164, 164) : wide, "widget_preview_" + k.key);
            s.drawBitmap(wide, 8 * d, y, null);
            s.drawBitmap(draw(k, looks[(i + 1) % 3], data, 164, 164), 356 * d, y, null);
            s.drawBitmap(draw(k, looks[(i + 2) % 3], data, 260, 164), 528 * d, y, null);
            s.drawBitmap(draw(k, looks[i % 3], data, 272, 70), 800 * d, y, null);
            // Leer bzw. noch nicht geladen
            s.drawBitmap(draw(k, null, null, 272, 84), 800 * d, y + 80 * d, null);
        }
        save(sheet, "sheet");
    }

    @Test
    public void rotatesByInterval() throws Exception {
        JSONObject data = new JSONObject("{'items':[{'title':'a'},{'title':'b'},{'title':'c'}]}");
        WidgetStore.Config cfg = new WidgetStore(c).config(0, WidgetKind.CREEDS);
        cfg.interval = 60;
        String now = WidgetRenderer.content(WidgetKind.CREEDS, cfg, data, 0, NOW, true).title;
        assertEquals(now, WidgetRenderer.content(WidgetKind.CREEDS, cfg, data, 0, NOW + 59 * 60_000L, true).title);
        assertNotEquals(now, WidgetRenderer.content(WidgetKind.CREEDS, cfg, data, 0, NOW + 60 * 60_000L, true).title);
        assertEquals(now, WidgetRenderer.content(WidgetKind.CREEDS, cfg, data, 3, NOW, true).title);
        assertNotEquals(now, WidgetRenderer.content(WidgetKind.CREEDS, cfg, data, 1, NOW, true).title);
    }

    @Test
    public void hidesNames() {
        WidgetStore.Config cfg = new WidgetStore(c).config(0, WidgetKind.PRAYERS);
        cfg.names = false;
        assertEquals(null, WidgetRenderer.content(WidgetKind.PRAYERS, cfg, WidgetSamples.of(WidgetKind.PRAYERS, true), 0, 0, true).footer);
        assertEquals("J.", WidgetRenderer.content(WidgetKind.PEOPLE, cfg, WidgetSamples.of(WidgetKind.PEOPLE, true), 0, 0, true).title);
    }

    @Test
    public void nextSkipsPastAndNamesTheDay() throws Exception {
        JSONObject data = new JSONObject("{'items':[{'title':'alt','at':'2027-01-05T08:00:00+00:00'},{'title':'neu','name':'Event','at':'2027-01-06T18:00:00.5+00:00'}]}");
        WidgetRenderer.Content x = WidgetRenderer.content(WidgetKind.NEXT, new WidgetStore(c).config(0, WidgetKind.NEXT), data, 0, NOW, true);
        assertEquals("neu", x.title);
        assertTrue(x.body, x.body.startsWith("Morgen, "));
    }

    @Test
    public void streakResetsOnANewDay() throws Exception {
        JSONObject data = new JSONObject("{'today':'2027-01-04','streak':{'current':3,'prayed_today':true}}");
        WidgetStore.Config cfg = new WidgetStore(c).config(0, WidgetKind.STREAK);
        assertFalse(WidgetRenderer.content(WidgetKind.STREAK, cfg, data, 0, NOW, true).streak.optBoolean("prayed_today"));
        data.put("today", "2027-01-05");
        assertTrue(WidgetRenderer.content(WidgetKind.STREAK, cfg, data, 0, NOW, true).streak.optBoolean("prayed_today"));
    }

    @Test
    public void signedOutShowsHint() {
        WidgetStore store = new WidgetStore(c);
        store.clear();
        assertTrue(WidgetRenderer.content(store, WidgetKind.PRAYERS, store.config(0, WidgetKind.PRAYERS), 0, NOW).title.contains("melde dich an"));
        store.setSession("https://x.invalid", "k", "t", "u", "en");
        assertEquals("Loading …", WidgetRenderer.content(store, WidgetKind.PRAYERS, store.config(0, WidgetKind.PRAYERS), 0, NOW).title);
        store.markInvalid();
        assertFalse(store.ready());
    }
}
