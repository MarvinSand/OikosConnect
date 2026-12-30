package app.oikos.mobile.widgets;

import app.oikos.mobile.R;

/**
 * Alle Widget-Arten. `key` ist zugleich der Wert für `get_widget_data(p_kind)`.
 * Neue Art = Eintrag hier + Empfänger-Klasse in OikosWidgets + Eintrag im Manifest + res/xml/widget_*.xml.
 */
public enum WidgetKind {
    PRAYERS("prayers", OikosWidgets.Prayers.class, R.drawable.widget_ic_pray, "Gebetsanliegen", "Prayer requests", 60, 60, "night"),
    CREEDS("creeds", OikosWidgets.Creeds.class, R.drawable.widget_ic_creed, "Bekenntnis", "Confession", 60, 12 * 60, "night"),
    STREAK("streak", OikosWidgets.Streak.class, R.drawable.widget_ic_flame, "Gebetsserie", "Prayer streak", 24 * 60, 30, "night"),
    PEOPLE("people", OikosWidgets.People.class, R.drawable.widget_ic_heart, "Heute beten für", "Pray today for", 24 * 60, 6 * 60, "night"),
    VERSE("verse", OikosWidgets.Verse.class, R.drawable.widget_ic_book, "Vers des Tages", "Verse of the day", 24 * 60, 24 * 60, "dawn"),
    QUESTION("question", OikosWidgets.Question.class, R.drawable.widget_ic_question, "Frage des Tages", "Question of the day", 24 * 60, 60, "night"),
    NEXT("next", OikosWidgets.Next.class, R.drawable.widget_ic_calendar, "Als Nächstes", "Up next", 24 * 60, 60, "night"),
    QUICK("quick", OikosWidgets.Quick.class, R.drawable.widget_ic_pray, "Oikos", "Oikos", 24 * 60, 0, "night");

    public final String key;
    public final Class<?> provider;
    public final int icon;
    private final String de;
    private final String en;
    /** Standard: wie oft der Inhalt wechselt (Minuten) */
    public final int interval;
    /** Ab wann neue Daten geholt werden (Minuten), 0 = braucht keine */
    public final int refresh;
    public final String look;

    WidgetKind(String key, Class<?> provider, int icon, String de, String en, int interval, int refresh, String look) {
        this.key = key; this.provider = provider; this.icon = icon; this.de = de; this.en = en;
        this.interval = interval; this.refresh = refresh; this.look = look;
    }

    public String label(boolean german) { return german ? de : en; }

    /** Blättert durch mehrere Einträge (Abstand einstellbar) */
    public boolean rotates() { return this == PRAYERS || this == CREEDS || this == PEOPLE || this == VERSE; }

    public String[] sources() {
        if (this == PRAYERS) return new String[] { "all", "oikos", "siblings", "community", "mine" };
        if (this == CREEDS) return new String[] { "all", "mine", "official" };
        return new String[] { "all" };
    }

    static WidgetKind of(String key) {
        for (WidgetKind k : values()) if (k.key.equals(key)) return k;
        return null;
    }
}
