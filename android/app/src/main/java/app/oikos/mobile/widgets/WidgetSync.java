package app.oikos.mobile.widgets;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

/** Holt neue Daten für die abgelegten Widgets, nur mit Netz und nur, wenn der Stand alt ist. */
public class WidgetSync extends JobService {
    private static final int JOB = 161;

    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null || js.getPendingJob(JOB) != null) return;
        js.schedule(new JobInfo.Builder(JOB, new ComponentName(c, WidgetSync.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            boolean ok = run(getApplicationContext(), false);
            jobFinished(params, !ok);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) { return true; }

    /** Nie im UI-Thread aufrufen. false = Netzfehler, später noch einmal. */
    static synchronized boolean run(Context c, boolean force) {
        WidgetStore store = new WidgetStore(c);
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        if (mgr == null) return true;
        boolean ok = true;
        long now = System.currentTimeMillis();
        Set<String> done = new HashSet<>();
        for (WidgetKind kind : WidgetKind.values()) {
            if (kind.refresh == 0) continue;
            for (int id : mgr.getAppWidgetIds(new ComponentName(c, kind.provider))) {
                String source = store.config(id, kind).source;
                if (!store.ready() || !done.add(kind.key + ":" + source) || !(force || store.stale(kind, source, now))) continue;
                store.tried(kind, source, now);
                try {
                    String body = fetch(store, kind.key, source);
                    if ("null".equals(body)) store.markInvalid();
                    else store.putData(kind, source, new JSONObject(body), now);
                } catch (Exception e) { ok = false; }
            }
        }
        WidgetRenderer.updateAll(c);
        return ok;
    }

    private static String fetch(WidgetStore s, String kind, String source) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(s.url() + "/rest/v1/rpc/get_widget_data").openConnection();
        try {
            h.setConnectTimeout(15_000);
            h.setReadTimeout(20_000);
            h.setRequestMethod("POST");
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("apikey", s.key());
            byte[] out = new JSONObject().put("p_token", s.token()).put("p_kind", kind).put("p_source", source).put("p_lang", s.lang())
                .toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream o = h.getOutputStream()) { o.write(out); }
            if (h.getResponseCode() != 200) throw new java.io.IOException("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream()) {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
                return b.toString("UTF-8").trim();
            }
        } finally { h.disconnect(); }
    }
}
