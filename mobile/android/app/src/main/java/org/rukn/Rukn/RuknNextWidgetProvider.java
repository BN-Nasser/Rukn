package org.rukn.Rukn;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Rukn next-prayer widget (w2, 2x2) — Rukn 1.1.23.
 *
 * Compact cell: the next prayer's name, its time, and a live countdown
 * (Chronometer on API 31+, static text below). Reads the same
 * "rukn_widget_data" SharedPreferences the app pushes through the
 * RuknWidget Capacitor plugin; tapping opens the app.
 */
public class RuknNextWidgetProvider extends AppWidgetProvider {

    private static final String PREFS = "rukn_widget_data";
    private static final String KEY_DATA = "data";

    private static final java.util.Map<String, String> PRAYER_NAMES =
            new java.util.HashMap<String, String>() {{
                put("fajr", "الفجر");
                put("sunrise", "الشروق");
                put("dhuhr", "الظهر");
                put("asr", "العصر");
                put("maghrib", "المغرب");
                put("isha", "العشاء");
            }};

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateWidget(context, appWidgetManager, id);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent != null ? intent.getAction() : null;
        if (RuknWidgetProvider.ACTION_RUKN_WIDGET_UPDATE.equals(action)
                || RuknWidgetProvider.ACTION_RUKN_WIDGET_REFRESH.equals(action)) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, RuknNextWidgetProvider.class));
            for (int id : ids) {
                updateWidget(context, manager, id);
            }
        }
    }

    private void updateWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_next);
        JSONObject data = loadData(context);

        String nextPrayer = data.optString("nextPrayer", "");
        long nextAt = data.optLong("nextPrayerAt", 0);

        if (nextPrayer.isEmpty() || nextAt <= 0) {
            views.setTextViewText(R.id.next_prayer_name, "رُكن");
            views.setTextViewText(R.id.next_prayer_time, "");
            views.setTextViewText(R.id.next_countdown, "افتح التطبيق");
        } else {
            String name = PRAYER_NAMES.get(nextPrayer);
            if (name == null) name = nextPrayer;
            views.setTextViewText(R.id.next_prayer_name, name);
            views.setTextViewText(R.id.next_prayer_time, formatTime(nextAt));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                views.setChronometer(R.id.next_countdown, nextAt, "بقي %s", true);
                views.setChronometerCountDown(R.id.next_countdown, true);
            } else {
                long remaining = nextAt - System.currentTimeMillis();
                if (remaining < 0) remaining = 0;
                views.setTextViewText(R.id.next_countdown, "بقي " + formatDuration(remaining));
            }
        }

        Intent openApp = new Intent(context, MainActivity.class);
        openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
                context, 0, openApp,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.next_root, openPending);

        manager.updateAppWidget(appWidgetId, views);
    }

    private JSONObject loadData(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_DATA, null);
            if (raw != null && !raw.isEmpty()) return new JSONObject(raw);
        } catch (Exception ignored) { /* fall through */ }
        return new JSONObject();
    }

    private String formatTime(long millis) {
        try {
            return new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(millis));
        } catch (Exception ignored) {
            return "";
        }
    }

    private String formatDuration(long millis) {
        long totalSeconds = millis / 1000;
        long h = totalSeconds / 3600;
        long m = (totalSeconds % 3600) / 60;
        if (h > 0) return String.format(Locale.getDefault(), "%d:%02d", h, m);
        return String.format(Locale.getDefault(), "%02d د", m);
    }
}
