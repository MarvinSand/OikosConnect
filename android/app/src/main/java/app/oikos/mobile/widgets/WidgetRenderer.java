package app.oikos.mobile.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import app.oikos.mobile.MainActivity;
import app.oikos.mobile.R;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/** Baut die Ansicht eines Widgets aus dem gemerkten Stand (kein Netz) und plant den nächsten Wechsel. */
final class WidgetRenderer {
    private WidgetRenderer() {}

    static final String EXTRA_PATH = "oikos_widget_path";
    private static final int[] DOTS = { R.id.d0, R.id.d1, R.id.d2, R.id.d3, R.id.d4, R.id.d5, R.id.d6 };

    /** Was auf dem Widget steht */
    static final class Content {
        String label, title, body, footer, url = "/";
        boolean canNext;
        JSONObject streak;
    }

    static final class Look {
        final int bg, text, sub, accent;
        Look(int bg, int text, int sub, int accent) { this.bg = bg; this.text = text; this.sub = sub; this.accent = accent; }
        static Look of(String name) {
            if ("light".equals(name)) return new Look(R.drawable.widget_bg_light, 0xFF1C1C1E, 0xFF5F6470, 0xFF0A6C94);
            if ("dawn".equals(name)) return new Look(R.drawable.widget_bg_dawn, 0xFFFFFFFF, 0xFFF6DFD3, 0xFFFFE1A6);
            return new Look(R.drawable.widget_bg_night, 0xFFFFFFFF, 0xFFAEBCD8, 0xFF7FD5FF);
        }
    }

    // ── Aktualisieren ──

    static void updateAll(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        if (mgr == null) return;
        for (WidgetKind k : WidgetKind.values()) for (int id : mgr.getAppWidgetIds(new ComponentName(c, k.provider))) update(c, mgr, id);
    }

    static WidgetKind kindOf(AppWidgetManager mgr, int id) {
        AppWidgetProviderInfo info = mgr.getAppWidgetInfo(id);
        if (info == null) return null;
        for (WidgetKind k : WidgetKind.values()) if (k.provider.getName().equals(info.provider.getClassName())) return k;
        return null;
    }

    static void update(Context c, AppWidgetManager mgr, int id) {
        WidgetKind kind = kindOf(mgr, id);
        if (kind == null) return;
        long now = System.currentTimeMillis();
        WidgetStore store = new WidgetStore(c);
        WidgetStore.Config cfg = store.config(id, kind);
        Content content = content(store, kind, cfg, store.offset(id), now);
        if (store.ready() && store.stale(kind, cfg.source, now) && !store.triedRecently(kind, cfg.source, now)) WidgetSync.schedule(c);
        try { mgr.updateAppWidget(id, sized(c, mgr, id, kind, cfg, content, store.german())); } catch (RuntimeException ignored) { /* Launcher weg */ }
    }

    /** Ab Android 12 je Größe eine Ansicht, davor die aktuelle Größe */
    private static RemoteViews sized(Context c, AppWidgetManager mgr, int id, WidgetKind kind, WidgetStore.Config cfg, Content content, boolean german) {
        Bundle o = mgr.getAppWidgetOptions(id);
        if (Build.VERSION.SDK_INT >= 31) {
            ArrayList<SizeF> sizes = o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if (sizes != null && !sizes.isEmpty() && sizes.size() <= 16) {
                Map<SizeF, RemoteViews> m = new HashMap<>();
                for (SizeF s : sizes) m.put(s, build(c, id, kind, cfg, content, german, (int) s.getWidth(), (int) s.getHeight()));
                return new RemoteViews(m);
            }
        }
        boolean land = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int w = o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int h = o.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        return build(c, id, kind, cfg, content, german, w > 0 ? w : 250, h > 0 ? h : 120);
    }

    // ── Inhalt ──

    static long slot(long now, int minutes) {
        return Math.floorDiv(now + TimeZone.getDefault().getOffset(now), minutes * 60_000L);
    }

    static Content content(WidgetStore store, WidgetKind kind, WidgetStore.Config cfg, int offset, long now) {
        boolean de = store.german();
        if (kind != WidgetKind.QUICK && !store.ready()) {
            Content x = new Content();
            x.label = kind.label(de);
            x.title = store.token().isEmpty()
                ? (de ? "Öffne Oikos Connect und melde dich an" : "Open Oikos Connect and sign in")
                : (de ? "Öffne Oikos Connect einmal, dann geht es hier weiter" : "Open Oikos Connect once to continue here");
            return x;
        }
        return content(kind, cfg, store.data(kind, cfg.source), offset, now, de);
    }

    static Content content(WidgetKind kind, WidgetStore.Config cfg, JSONObject data, int offset, long now, boolean de) {
        Content x = new Content();
        x.label = kind.label(de);
        if (kind == WidgetKind.QUICK) return x;
        if (data == null) {
            x.title = de ? "Wird geladen …" : "Loading …";
            return x;
        }
        if (kind == WidgetKind.STREAK) {
            x.url = "/prayer/me";
            x.streak = streak(data, now);
            int n = x.streak.optInt("current");
            boolean today = x.streak.optBoolean("prayed_today");
            x.title = n + (de ? (n == 1 ? " Tag" : " Tage") : (n == 1 ? " day" : " days"));
            x.body = today ? (de ? "Heute schon gebetet 🙌" : "You prayed today 🙌")
                : n > 0 ? (de ? "Bete heute, damit sie weitergeht" : "Pray today to keep it going")
                : (de ? "Starte heute mit einem Gebet" : "Start today with a prayer");
            return x;
        }
        JSONArray items = data.optJSONArray("items");
        int n = items == null ? 0 : items.length();
        if (n == 0) {
            JSONObject e = data.optJSONObject("empty");
            x.title = str(e, "title");
            if (e != null) x.url = e.optString("url", "/");
            return x;
        }
        int index = kind.rotates() ? (int) Math.floorMod(slot(now, cfg.interval) + offset, (long) n) : 0;
        if (kind == WidgetKind.NEXT) {
            // Termine, die seit mehr als einer Stunde laufen, überspringen
            while (index < n - 1 && time(items.optJSONObject(index).optString("at")) < now - 3_600_000L) index++;
        }
        JSONObject it = items.optJSONObject(index);
        x.canNext = kind.rotates() && n > 1;
        x.url = it.optString("url", "/");
        x.title = str(it, "title");
        String name = str(it, "name"), body = str(it, "body");
        switch (kind) {
            case PRAYERS:
                x.body = body;
                x.footer = !cfg.names ? null : name == null ? (de ? "Dein Anliegen" : "Your request") : name;
                break;
            case CREEDS:
                if (name != null) x.label = name;
                x.footer = body;
                break;
            case NEXT:
                x.body = when(time(it.optString("at")), now, de);
                x.footer = body == null ? name : name + " · " + body;
                break;
            case QUESTION:
                int count = it.optInt("count");
                String answers = count == 0 ? null : de ? count + (count == 1 ? " Antwort" : " Antworten") : count + (count == 1 ? " answer" : " answers");
                String call = it.optBoolean("mine") ? (de ? "Du hast geantwortet" : "You answered") : (de ? "Jetzt antworten" : "Answer now");
                x.footer = answers == null ? call : call + " · " + answers;
                if (name != null) x.title = name + "  " + x.title;
                break;
            case PEOPLE:
                if (!cfg.names) { x.title = initials(x.title); body = de ? "Nimm dir eine Minute zum Beten." : "Take a minute to pray."; }
                x.body = body;
                break;
            default:
                x.footer = body;
        }
        return x;
    }

    /** Am nächsten Tag stimmt „heute gebetet“ nicht mehr, auch wenn noch keine neuen Daten da sind */
    private static JSONObject streak(JSONObject data, long now) {
        JSONObject s = data.optJSONObject("streak");
        if (s == null) s = new JSONObject();
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(now));
        if (data.isNull("today") || today.equals(data.optString("today"))) return s;
        try {
            JSONObject copy = new JSONObject(s.toString()).put("prayed_today", false);
            if (weekday(now) == 0) copy.put("week", new JSONArray());
            return copy;
        } catch (Exception e) { return s; }
    }

    /** 0 = Montag */
    private static int weekday(long now) {
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(now);
        return (k.get(Calendar.DAY_OF_WEEK) + 5) % 7;
    }

    private static String str(JSONObject o, String key) {
        if (o == null || o.isNull(key)) return null;
        String s = o.optString(key).trim();
        return s.isEmpty() ? null : s;
    }

    private static String initials(String name) {
        StringBuilder b = new StringBuilder();
        for (String w : name.split("\\s+")) if (!w.isEmpty() && b.length() < 6) b.appendCodePoint(w.codePointAt(0)).append(". ");
        return b.toString().trim();
    }

    static long time(String iso) {
        // Postgres liefert 2027-01-05T18:00:00+00:00, teils mit Sekundenbruchteilen
        try {
            String s = iso.replaceAll("\\.\\d+", "").replace("Z", "+00:00");
            return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).parse(s).getTime();
        } catch (Exception e) { return Long.MAX_VALUE; }
    }

    private static String when(long at, long now, boolean de) {
        if (at == Long.MAX_VALUE) return null;
        Locale l = de ? Locale.GERMANY : Locale.ENGLISH;
        String hm = new SimpleDateFormat(de ? "HH:mm" : "h:mm a", l).format(new Date(at));
        if (at <= now) return de ? "Läuft gerade" : "Happening now";
        long days = slot(at, 24 * 60) - slot(now, 24 * 60);
        if (days == 0) return (de ? "Heute, " : "Today, ") + hm;
        if (days == 1) return (de ? "Morgen, " : "Tomorrow, ") + hm;
        return new SimpleDateFormat(de ? "EE d. MMM" : "EE, MMM d", l).format(new Date(at)) + ", " + hm;
    }

    // ── Ansicht ──

    static RemoteViews build(Context c, int id, WidgetKind kind, WidgetStore.Config cfg, Content x, boolean de, int w, int h) {
        Look look = Look.of(cfg.look);
        RemoteViews v;
        if (kind == WidgetKind.QUICK) v = quick(c, id, look, de, w, h);
        else if (h < 100) v = compact(c, kind, look, x);
        else if (x.streak != null) v = streak(c, look, x, de, w, h);
        else v = item(c, id, kind, look, x, de, w, h);
        v.setInt(R.id.root, "setBackgroundResource", look.bg);
        if (kind != WidgetKind.QUICK) v.setOnClickPendingIntent(R.id.root, open(c, id, 0, x.url));
        return v;
    }

    private static void text(RemoteViews v, int view, String s, int color) {
        v.setViewVisibility(view, s == null ? View.GONE : View.VISIBLE);
        if (s != null) { v.setTextViewText(view, s); v.setTextColor(view, color); }
    }

    private static RemoteViews item(Context c, int id, WidgetKind kind, Look look, Content x, boolean de, int w, int h) {
        // Größere Fläche = größere Schrift. Ab Android 8 passt sich der Text zusätzlich an.
        RemoteViews v = new RemoteViews(c.getPackageName(), kind == WidgetKind.CREEDS || kind == WidgetKind.VERSE ? R.layout.widget_item_serif : R.layout.widget_item);
        v.setImageViewResource(R.id.icon, kind.icon);
        v.setInt(R.id.icon, "setColorFilter", look.accent);
        text(v, R.id.label, x.label, look.accent);
        text(v, R.id.title, x.title, look.text);
        text(v, R.id.body, h >= 150 || kind == WidgetKind.NEXT ? x.body : null, look.sub);
        text(v, R.id.footer, x.footer, look.sub);
        if (kind == WidgetKind.NEXT) v.setTextColor(R.id.body, look.accent);
        v.setViewVisibility(R.id.next, x.canNext ? View.VISIBLE : View.GONE);
        if (x.canNext) {
            v.setInt(R.id.next, "setColorFilter", look.sub);
            v.setContentDescription(R.id.next, de ? "Nächster Eintrag" : "Next entry");
            Intent i = new Intent(c, OikosWidgets.Tick.class).setAction(OikosWidgets.ACTION_NEXT).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            v.setOnClickPendingIntent(R.id.next, PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        return v;
    }

    private static RemoteViews compact(Context c, WidgetKind kind, Look look, Content x) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_compact);
        v.setImageViewResource(R.id.icon, kind.icon);
        v.setInt(R.id.icon, "setColorFilter", kind == WidgetKind.STREAK ? 0xFFFF9F43 : look.accent);
        text(v, R.id.title, x.title, look.text);
        text(v, R.id.footer, kind == WidgetKind.NEXT || kind == WidgetKind.STREAK || x.footer == null ? x.body : x.footer, look.sub);
        return v;
    }

    private static RemoteViews streak(Context c, Look look, Content x, boolean de, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_streak);
        boolean today = x.streak.optBoolean("prayed_today");
        int n = x.streak.optInt("current");
        v.setImageViewResource(R.id.icon, WidgetKind.STREAK.icon);
        v.setInt(R.id.icon, "setColorFilter", today ? 0xFFFF9F43 : look.sub);
        text(v, R.id.title, String.valueOf(n), look.text);
        text(v, R.id.label, de ? (n == 1 ? "Tag in Folge" : "Tage in Folge") : (n == 1 ? "day in a row" : "days in a row"), look.sub);
        text(v, R.id.body, h >= 130 ? x.body : null, look.accent);
        JSONArray week = x.streak.optJSONArray("week");
        String[] names = de ? new String[] { "M", "D", "M", "D", "F", "S", "S" } : new String[] { "M", "T", "W", "T", "F", "S", "S" };
        int day = weekday(System.currentTimeMillis());
        for (int i = 0; i < 7; i++) {
            boolean on = week != null && week.optBoolean(i) || i == day && today;
            v.setTextViewText(DOTS[i], names[i]);
            v.setTextColor(DOTS[i], on ? 0xFF3A2300 : look.sub);
            v.setInt(DOTS[i], "setBackgroundResource", on ? R.drawable.widget_dot_on : i == day ? R.drawable.widget_dot_today : R.drawable.widget_dot_off);
        }
        return v;
    }

    private static RemoteViews quick(Context c, int id, Look look, boolean de, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), h >= 110 && w < 230 ? R.layout.widget_quick_square : R.layout.widget_quick);
        int[] boxes = { R.id.q0, R.id.q1, R.id.q2, R.id.q3 }, icons = { R.id.qi0, R.id.qi1, R.id.qi2, R.id.qi3 }, labels = { R.id.qt0, R.id.qt1, R.id.qt2, R.id.qt3 };
        int[] res = { R.drawable.widget_ic_pray, R.drawable.widget_ic_live, R.drawable.widget_ic_book, R.drawable.widget_ic_creed };
        String[] text = de ? new String[] { "Beten", "Live", "Bibel", "Bekennen" } : new String[] { "Pray", "Live", "Bible", "Confess" };
        boolean narrow = w < 300;
        String[] urls = { "/prayers", "/live", "/bible", "/profile?tab=creeds" };
        for (int i = 0; i < 4; i++) {
            v.setImageViewResource(icons[i], res[i]);
            v.setInt(icons[i], "setColorFilter", look.accent);
            text(v, labels[i], text[i], look.text);
            if (narrow) v.setTextViewTextSize(labels[i], TypedValue.COMPLEX_UNIT_SP, 10);
            v.setInt(boxes[i], "setBackgroundResource", look.bg == R.drawable.widget_bg_light ? R.drawable.widget_tile_light : R.drawable.widget_tile);
            v.setOnClickPendingIntent(boxes[i], open(c, id, i + 1, urls[i]));
        }
        return v;
    }

    /** Öffnet die App an der passenden Stelle (OikosWidgetsPlugin liest den Pfad) */
    private static PendingIntent open(Context c, int id, int part, String path) {
        Intent i = new Intent(c, MainActivity.class).setAction("app.oikos.mobile.widgets.OPEN." + id + "." + part)
            .putExtra(EXTRA_PATH, path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, part, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ── Nächster Wechsel ──

    /** Weckt das Handy nicht: Ist der Bildschirm aus, wechselt der Inhalt beim nächsten Einschalten. */
    static void scheduleTick(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (mgr == null || am == null) return;
        WidgetStore store = new WidgetStore(c);
        long now = System.currentTimeMillis(), next = Long.MAX_VALUE;
        for (WidgetKind k : WidgetKind.values()) {
            for (int id : mgr.getAppWidgetIds(new ComponentName(c, k.provider))) {
                int minutes = k.rotates() ? store.config(id, k).interval : 24 * 60;
                if (k.refresh > 0) minutes = Math.min(minutes, Math.max(60, k.refresh));
                next = Math.min(next, (slot(now, minutes) + 1) * minutes * 60_000L - TimeZone.getDefault().getOffset(now));
            }
        }
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, OikosWidgets.Tick.class).setAction(OikosWidgets.ACTION_TICK),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (next == Long.MAX_VALUE) am.cancel(pi);
        else am.set(AlarmManager.RTC, next + 1_000L, pi);
    }
}
