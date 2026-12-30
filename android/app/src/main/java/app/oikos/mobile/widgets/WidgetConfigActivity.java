package app.oikos.mobile.widgets;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import org.json.JSONObject;

/** Einstellungen eines Widgets: beim Ablegen und später über langes Drücken. Mit Live-Vorschau. */
public class WidgetConfigActivity extends Activity {
    private int id;
    private WidgetKind kind;
    private WidgetStore store;
    private WidgetStore.Config cfg;
    private boolean de;
    private FrameLayout preview;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setResult(RESULT_CANCELED);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        kind = id == AppWidgetManager.INVALID_APPWIDGET_ID ? null : WidgetRenderer.kindOf(AppWidgetManager.getInstance(this), id);
        if (kind == null) { finish(); return; }
        store = new WidgetStore(this);
        cfg = store.config(id, kind);
        de = store.german();

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        box.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(kind.label(de));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        ViewCompat.setAccessibilityHeading(title, true);
        box.addView(title);

        preview = new FrameLayout(this);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(170));
        lp.topMargin = dp(16);
        box.addView(preview, lp);

        if (kind == WidgetKind.PRAYERS) {
            choice(box, de ? "Von wem?" : "From whom?", kind.sources(),
                de ? new String[] { "Alle", "Meine Oikos Map", "Geschwister", "Meine Communities", "Meine eigenen" }
                   : new String[] { "Everyone", "My Oikos Map", "Siblings", "My communities", "My own" }, cfg.source, v -> cfg.source = v);
        } else if (kind == WidgetKind.CREEDS) {
            choice(box, de ? "Welche Bekenntnisse?" : "Which confessions?", kind.sources(),
                de ? new String[] { "Eigene und offizielle", "Nur meine", "Nur das offizielle" }
                   : new String[] { "Mine and official", "Only mine", "Only the official one" }, cfg.source, v -> cfg.source = v);
        }
        if (kind.rotates()) {
            choice(box, de ? "Wie oft wechseln?" : "How often should it change?", new String[] { "15", "30", "60", "180", "360", "720", "1440" },
                de ? new String[] { "Alle 15 Minuten", "Alle 30 Minuten", "Jede Stunde", "Alle 3 Stunden", "Alle 6 Stunden", "Alle 12 Stunden", "Einmal am Tag" }
                   : new String[] { "Every 15 minutes", "Every 30 minutes", "Every hour", "Every 3 hours", "Every 6 hours", "Every 12 hours", "Once a day" },
                String.valueOf(cfg.interval), v -> cfg.interval = Integer.parseInt(v));
        }
        choice(box, de ? "Aussehen" : "Look", new String[] { "night", "dawn", "light" },
            de ? new String[] { "Nacht", "Morgenrot", "Hell" } : new String[] { "Night", "Dawn", "Light" }, cfg.look, v -> cfg.look = v);
        if (kind == WidgetKind.PRAYERS || kind == WidgetKind.PEOPLE) {
            heading(box, de ? "Privatsphäre" : "Privacy");
            CheckBox names = new CheckBox(this);
            names.setText(de ? "Namen zeigen (auch auf dem Sperrbildschirm)" : "Show names (also on the lock screen)");
            names.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            names.setMinHeight(dp(48));
            names.setChecked(cfg.names);
            names.setOnCheckedChangeListener((b, on) -> { cfg.names = on; show(); });
            box.addView(names);
        }

        Button done = new Button(this);
        done.setText(de ? "Fertig" : "Done");
        done.setAllCaps(false);
        done.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        done.setTypeface(Typeface.DEFAULT_BOLD);
        done.setTextColor(0xFF04222F);
        done.setBackgroundResource(app.oikos.mobile.R.drawable.widget_button);
        done.setOnClickListener(v -> save());
        LinearLayout.LayoutParams dl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        dl.topMargin = dp(24);
        box.addView(done, dl);

        ScrollView scroll = new ScrollView(this);
        scroll.setClipToPadding(false);
        scroll.addView(box);
        setContentView(scroll);
        ViewCompat.setOnApplyWindowInsetsListener(scroll, (v, w) -> {
            Insets i = w.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        show();
    }

    private interface Pick { void on(String value); }

    private void heading(LinearLayout box, String text) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, dp(24), 0, dp(4));
        ViewCompat.setAccessibilityHeading(t, true);
        box.addView(t);
    }

    private void choice(LinearLayout box, String title, String[] values, String[] labels, String current, Pick pick) {
        heading(box, title);
        RadioGroup g = new RadioGroup(this);
        for (int i = 0; i < values.length; i++) {
            RadioButton r = new RadioButton(this);
            r.setId(View.generateViewId());
            r.setText(labels[i]);
            r.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            r.setMinHeight(dp(48));
            g.addView(r, new RadioGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            if (values[i].equals(current)) r.setChecked(true);
            String value = values[i];
            r.setOnCheckedChangeListener((b, on) -> { if (on) { pick.on(value); show(); } });
        }
        box.addView(g);
    }

    private void show() {
        if (preview == null) return;
        // Echte Daten, wenn schon welche da sind, sonst ein Beispiel
        JSONObject data = store.data(kind, cfg.source);
        if (data == null) data = WidgetSamples.of(kind, de);
        preview.removeAllViews();
        WidgetRenderer.Content x = WidgetRenderer.content(kind, cfg, data, store.offset(id), System.currentTimeMillis(), de);
        View v = WidgetRenderer.build(this, id, kind, cfg, x, de, 320, 170).apply(this, preview);
        preview.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // Nur Ansicht: Tippen soll hier nichts öffnen
        View cover = new View(this);
        cover.setClickable(true);
        cover.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        preview.addView(cover, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void save() {
        store.putConfig(id, cfg);
        WidgetRenderer.update(this, AppWidgetManager.getInstance(this), id);
        WidgetRenderer.scheduleTick(this);
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
        finish();
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
