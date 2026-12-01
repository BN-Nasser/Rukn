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
 * Rukn home-screen widget — Rukn 1.1.17 (misc).
 *
 * Shows the next prayer + live countdown + iqama time + the ayah of the
 * day, fed by the app through the RuknWidget Capacitor plugin
 * (bridge.widget.push). The JS side pushes a JSON object into the
 * "rukn_widget_data" SharedPreferences and broadcasts
 * ACTION_RUKN_WIDGET_UPDATE; this provider renders it. Tapping the
 * widget opens the app; the "تحديث" button asks the app to push fresh
 * data (it re-renders immediately from the stored data too).
 *
 * Note: RemoteViews cannot run JS or tick every second, so the live
 * countdown is an Android Chronometer (counts down to the next prayer)
 * on API 31+, falling back to a static "بقي …" text computed at render
 * time. The widget also refreshes every 30 minutes
 * (updatePeriodMillis in widget_info.xml) and whenever the app pushes.
 */
public class RuknWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_RUKN_WIDGET_UPDATE =
            "org.rukn.Rukn.ACTION_RUKN_WIDGET_UPDATE";
    public static final String ACTION_RUKN_WIDGET_REFRESH =
            "org.rukn.Rukn.ACTION_RUKN_WIDGET_REFRESH";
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
        if (ACTION_RUKN_WIDGET_UPDATE.equals(action) || ACTION_RUKN_WIDGET_REFRESH.equals(action)) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, RuknWidgetProvider.class));
            for (int id : ids) {
                updateWidget(context, manager, id);
            }
        }
    }

    private void updateWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer);
        JSONObject data = loadData(context);

        String shape = data.optString("shape", "ink");
        if (shape == null || shape.isEmpty()) shape = "ink";
        boolean paper = "paper".equals(shape);
        int bgRes;
        if ("paper".equals(shape)) bgRes = R.drawable.widget_bg_paper;
        else if ("glass".equals(shape)) bgRes = R.drawable.widget_bg_glass;
        else if ("transparent".equals(shape)) bgRes = R.drawable.widget_bg_transparent;
        else bgRes = R.drawable.widget_bg_ink;
        views.setInt(R.id.widget_root, "setBackgroundResource", bgRes);

        int mainText = paper ? 0xFF2B2118 : 0xFFF5E7C6;
        int mutedText = paper ? 0xFF6B5D4F : 0xFFC9A227;
        views.setTextColor(R.id.widget_prayer_name, mutedText);
        views.setTextColor(R.id.widget_prayer_time, mainText);
        views.setTextColor(R.id.widget_countdown, mainText);
        views.setTextColor(R.id.widget_iqama, mutedText);
        views.setTextColor(R.id.widget_ayah, mainText);
        views.setTextColor(R.id.widget_hijri, mutedText);
        views.setTextColor(R.id.widget_refresh, mutedText);

        String nextPrayer = data.optString("nextPrayer", "");
        long nextAt = data.optLong("nextPrayerAt", 0);
        int iqamaMinutes = data.optInt("iqamaMinutes", -1);
        JSONObject ayah = data.optJSONObject("ayah");
        String hijri = data.optString("hijri", "");

        if (nextPrayer.isEmpty() || nextAt <= 0) {
            views.setTextViewText(R.id.widget_prayer_name, "رُكن");
            views.setTextViewText(R.id.widget_prayer_time, "");
            views.setTextViewText(R.id.widget_countdown, "افتح التطبيق لتحديث الويدجت");
            views.setTextViewText(R.id.widget_iqama, "");
            views.setTextViewText(R.id.widget_ayah, "");
            views.setTextViewText(R.id.widget_hijri, hijri);
        } else {
            String name = PRAYER_NAMES.get(nextPrayer);
            if (name == null) name = nextPrayer;
            views.setTextViewText(R.id.widget_prayer_name, "الصلاة القادمة: " + name);
            views.setTextViewText(R.id.widget_prayer_time, formatTime(nextAt));
            long remaining = nextAt - System.currentTimeMillis();
            if (remaining < 0) remaining = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                views.setChronometer(R.id.widget_countdown, nextAt, "بقي %s", true);
                views.setChronometerCountDown(R.id.widget_countdown, true);
            } else {
                views.setTextViewText(R.id.widget_countdown, "بقي " + formatDuration(remaining));
            }
            if (iqamaMinutes >= 0) {
                views.setTextViewText(R.id.widget_iqama,
                        "الإقامة: " + formatTime(nextAt + iqamaMinutes * 60000L));
            } else {
                views.setTextViewText(R.id.widget_iqama, "");
            }
            if (ayah != null) {
                String text = ayah.optString("text", "");
                String ref = ayah.optString("ref", "");
                views.setTextViewText(R.id.widget_ayah,
                        ref.isEmpty() ? text : text + "  —  " + ref);
            } else {
                views.setTextViewText(R.id.widget_ayah, "");
            }
            views.setTextViewText(R.id.widget_hijri, hijri);
        }

        Intent openApp = new Intent(context, MainActivity.class);
        openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
                context, 0, openApp,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, openPending);

        Intent refresh = new Intent(context, RuknWidgetProvider.class);
        refresh.setAction(ACTION_RUKN_WIDGET_REFRESH);
        PendingIntent refreshPending = PendingIntent.getBroadcast(
                context, 1, refresh,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_refresh, refreshPending);

        manager.updateAppWidget(appWidgetId, views);
    }

    private JSONObject loadData(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_DATA, null);
            if (raw != null && !raw.isEmpty()) return new JSONObject(raw);
        } catch (Exception ignored) { /* fall through to empty data */ }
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
        long s = totalSeconds % 60;
        if (h > 0) return String.format(Locale.getDefault(), "%d:%02d:%02d", h, m, s);
        return String.format(Locale.getDefault(), "%02d:%02d", m, s);
    }
}
