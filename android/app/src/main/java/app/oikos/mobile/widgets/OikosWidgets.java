package app.oikos.mobile.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Eine Empfänger-Klasse je Widget-Art (Android verlangt das), die Arbeit macht WidgetRenderer. */
public final class OikosWidgets {
    private OikosWidgets() {}

    static final String ACTION_TICK = "app.oikos.mobile.widgets.TICK";
    static final String ACTION_NEXT = "app.oikos.mobile.widgets.NEXT";

    public abstract static class Base extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
            for (int id : ids) WidgetRenderer.update(c, mgr, id);
            WidgetRenderer.scheduleTick(c);
        }

        @Override
        public void onAppWidgetOptionsChanged(Context c, AppWidgetManager mgr, int id, Bundle options) { WidgetRenderer.update(c, mgr, id); }

        @Override
        public void onDeleted(Context c, int[] ids) {
            WidgetStore s = new WidgetStore(c);
            for (int id : ids) s.forget(id);
        }
    }

    public static class Prayers extends Base {}
    public static class Creeds extends Base {}
    public static class Streak extends Base {}
    public static class People extends Base {}
    public static class Verse extends Base {}
    public static class Question extends Base {}
    public static class Next extends Base {}
    public static class Quick extends Base {}

    /** Nächster Eintrag nach Zeitplan bzw. über den Pfeil */
    public static class Tick extends BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent i) {
            if (ACTION_NEXT.equals(i.getAction())) {
                int id = i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
                if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return;
                new WidgetStore(c).next(id);
                WidgetRenderer.update(c, AppWidgetManager.getInstance(c), id);
            } else {
                WidgetRenderer.updateAll(c);
                WidgetRenderer.scheduleTick(c);
            }
        }
    }
}
