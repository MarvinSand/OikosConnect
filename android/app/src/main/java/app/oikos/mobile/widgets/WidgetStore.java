package app.oikos.mobile.widgets;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;

/** Was die Widgets sich merken: Zugang (nur lesen, siehe phase161), Einstellungen je Widget, letzter Stand. */
final class WidgetStore {
    private static final String PREFS = "oikos_widgets";

    static final class Config {
        String source = "all";
        int interval;
        String look;
        boolean names = true;
    }

    private final SharedPreferences p;

    WidgetStore(Context c) { p = c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    // ── Zugang ──
    void setSession(String url, String key, String token, String uid, String lang) {
        if (!uid.equals(p.getString("uid", ""))) clear();
        SharedPreferences.Editor e = p.edit().putString("url", url).putString("key", key).putString("uid", uid).putString("lang", lang);
        // Andere Sprache: Texte neu holen
        if (!lang.equals(p.getString("lang", lang))) dropCache(e);
        e.putString("token", token).putBoolean("invalid", false).apply();
    }

    String url() { return p.getString("url", ""); }
    String key() { return p.getString("key", ""); }
    String token() { return p.getString("token", ""); }
    String uid() { return p.getString("uid", ""); }
    String lang() { return p.getString("lang", "de"); }
    boolean german() { return "de".equals(lang()); }
    boolean invalid() { return p.getBoolean("invalid", false); }
    boolean ready() { return !token().isEmpty() && !url().isEmpty() && !invalid(); }

    void markInvalid() {
        SharedPreferences.Editor e = p.edit().putBoolean("invalid", true);
        dropCache(e);
        e.apply();
    }

    /** Abmelden: alles Persönliche weg, nur die Einstellungen der Widgets bleiben */
    void clear() {
        SharedPreferences.Editor e = p.edit().remove("url").remove("key").remove("token").remove("uid").remove("invalid");
        dropCache(e);
        e.commit();
    }

    private void dropCache(SharedPreferences.Editor e) {
        for (String k : p.getAll().keySet()) if (k.startsWith("data:") || k.startsWith("at:") || k.startsWith("try:")) e.remove(k);
    }

    // ── Daten ──
    JSONObject data(WidgetKind kind, String source) {
        try { return new JSONObject(p.getString("data:" + kind.key + ":" + source, "")); } catch (Exception e) { return null; }
    }

    void putData(WidgetKind kind, String source, JSONObject data, long now) {
        String id = kind.key + ":" + source;
        p.edit().putString("data:" + id, data.toString()).putLong("at:" + id, now).remove("try:" + id).apply();
    }

    boolean stale(WidgetKind kind, String source, long now) {
        if (kind.refresh == 0) return false;
        long at = p.getLong("at:" + kind.key + ":" + source, 0);
        return at > now || now - at >= kind.refresh * 60_000L - 30_000L;
    }

    void tried(WidgetKind kind, String source, long now) { p.edit().putLong("try:" + kind.key + ":" + source, now).apply(); }

    boolean triedRecently(WidgetKind kind, String source, long now) {
        return Math.abs(now - p.getLong("try:" + kind.key + ":" + source, 0)) < 5 * 60_000L;
    }

    // ── Einstellungen je Widget ──
    Config config(int id, WidgetKind kind) {
        Config c = new Config();
        c.source = p.getString("cfg:" + id + ":source", "all");
        c.interval = p.getInt("cfg:" + id + ":interval", kind.interval);
        c.look = p.getString("cfg:" + id + ":look", kind.look);
        c.names = p.getBoolean("cfg:" + id + ":names", true);
        return c;
    }

    void putConfig(int id, Config c) {
        p.edit().putString("cfg:" + id + ":source", c.source).putInt("cfg:" + id + ":interval", c.interval)
            .putString("cfg:" + id + ":look", c.look).putBoolean("cfg:" + id + ":names", c.names).apply();
    }

    /** Weitergeblättert über den Pfeil */
    int offset(int id) { return p.getInt("cfg:" + id + ":offset", 0); }
    void next(int id) { p.edit().putInt("cfg:" + id + ":offset", offset(id) + 1).apply(); }

    void forget(int id) {
        SharedPreferences.Editor e = p.edit();
        for (String k : new String[] { "source", "interval", "look", "names", "offset" }) e.remove("cfg:" + id + ":" + k);
        e.apply();
    }
}
