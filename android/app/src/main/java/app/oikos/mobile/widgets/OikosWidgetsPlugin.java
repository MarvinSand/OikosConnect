package app.oikos.mobile.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Verbindung zwischen App und Widgets (Gegenstück: src/lib/widgets.js). */
@CapacitorPlugin(name = "OikosWidgets")
public class OikosWidgetsPlugin extends Plugin {
    @Override
    public void load() { handle(getActivity().getIntent()); }

    @Override
    protected void handleOnNewIntent(Intent intent) { handle(intent); }

    /** Tipp auf ein Widget: Pfad an die Web-App geben, wartet bis sie zuhört */
    private void handle(Intent intent) {
        String path = intent == null ? null : intent.getStringExtra(WidgetRenderer.EXTRA_PATH);
        if (path == null) return;
        intent.removeExtra(WidgetRenderer.EXTRA_PATH);
        notifyListeners("open", new JSObject().put("path", path), true);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        WidgetStore s = new WidgetStore(getContext());
        AppWidgetManager mgr = AppWidgetManager.getInstance(getContext());
        int active = 0;
        if (mgr != null) for (WidgetKind k : WidgetKind.values()) active += mgr.getAppWidgetIds(new ComponentName(getContext(), k.provider)).length;
        call.resolve(new JSObject().put("token", s.invalid() ? "" : s.token()).put("uid", s.uid()).put("lang", s.lang()).put("active", active)
            .put("canPin", Build.VERSION.SDK_INT >= 26 && mgr != null && mgr.isRequestPinAppWidgetSupported()));
    }

    @PluginMethod
    public void setSession(PluginCall call) {
        String url = call.getString("url", ""), token = call.getString("token", "");
        if (url.isEmpty() || token.isEmpty()) { call.reject("url/token fehlt"); return; }
        new WidgetStore(getContext()).setSession(url, call.getString("key", ""), token, call.getString("uid", ""), call.getString("lang", "de"));
        sync(true);
        call.resolve();
    }

    @PluginMethod
    public void reload(PluginCall call) {
        sync(Boolean.TRUE.equals(call.getBoolean("force", false)));
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        new WidgetStore(getContext()).clear();
        WidgetRenderer.updateAll(getContext());
        call.resolve();
    }

    /** „Hinzufügen“ direkt aus der App: Android fragt nach und legt das Widget ab */
    @PluginMethod
    public void pin(PluginCall call) {
        WidgetKind kind = WidgetKind.of(call.getString("kind", ""));
        boolean ok = false;
        if (kind != null && Build.VERSION.SDK_INT >= 26) {
            AppWidgetManager mgr = AppWidgetManager.getInstance(getContext());
            // Nach dem Ablegen direkt die Einstellungen zeigen (Android trägt die Widget-ID ein)
            Intent config = new Intent(getContext(), WidgetConfigActivity.class);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent placed = PendingIntent.getActivity(getContext(), kind.ordinal(), config, flags);
            ok = mgr != null && mgr.isRequestPinAppWidgetSupported() && mgr.requestPinAppWidget(new ComponentName(getContext(), kind.provider), null, placed);
        }
        call.resolve(new JSObject().put("ok", ok));
    }

    private void sync(boolean force) { new Thread(() -> WidgetSync.run(getContext().getApplicationContext(), force)).start(); }
}
