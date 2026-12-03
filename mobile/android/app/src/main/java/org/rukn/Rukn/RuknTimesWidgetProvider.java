package org.rukn.Rukn;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Rukn prayer-times widget (w1, 4x2) — Rukn 1.1.23.
 *
 * Today's six times (fajr, sunrise, dhuhr, asr, maghrib, isha) in a
 * 3x2 grid, the next prayer highlighted in gold, Hijri date on top.
 * Reads the "times" object the app pushes into "rukn_widget_data"
 * (RuknWidget Capacitor plugin); tapping opens the app.
 */
public class RuknTimesWidgetProvider extends AppWidgetProvider {

    private static final String PREFS = "rukn_widget_data";
    private static final String KEY_DATA = "data";

    private static final String[] KEYS = { "fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha" };
    private static final String[] NAMES = { "الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء" };
    private static final int[] NAME_IDS = {
            R.id.times_name_1, R.id.times_name_2, R.id.times_name_3,
            R.id.times_name_4, R.id.times_name_5, R.id.times_name_6 };
    private static final int[] TIME_IDS = {
            R.id.times_time_1, R.id.times_time_2, R.id.times_time_3,
            R.id.times_time_4, R.id.times_time_5, R.id.times_time_6 };

    private static final int COLOR_MAIN = 0xFFF5E7C6;
    private static final int COLOR_MUTED = 0xFFC9A227;
    private static final int COLOR_NEXT = 0xFFFFD700;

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
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, RuknTimesWidgetProvider.class));
            for (int id : ids) {
                updateWidget(context, manager, id);
            }
        }
    }

    private void updateWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_times);
        JSONObject data = loadData(context);
        JSONObject times = data.optJSONObject("times");
        String nextPrayer = data.optString("nextPrayer", "");
        String hijri = data.optString("hijri", "");

        views.setTextViewText(R.id.times_hijri, hijri);

        for (int i = 0; i < KEYS.length; i++) {
            views.setTextViewText(NAME_IDS[i], NAMES[i]);
            long at = times != null ? times.optLong(KEYS[i], 0) : 0;
            views.setTextViewText(TIME_IDS[i], at > 0 ? formatTime(at) : "--:--");
            boolean isNext = KEYS[i].equals(nextPrayer);
            views.setTextColor(NAME_IDS[i], isNext ? COLOR_NEXT : COLOR_MUTED);
            views.setTextColor(TIME_IDS[i], isNext ? COLOR_NEXT : COLOR_MAIN);
        }

        Intent openApp = new Intent(context, MainActivity.class);
        openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
                context, 0, openApp,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.times_root, openPending);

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
}
