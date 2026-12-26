package org.rukn.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

/* Android home-screen widgets: next prayer, adhkar and khatma/wird.
 *
 * The app pushes glanceable strings into SharedPreferences
 * (Native.updateWidgetData, computed by renderer/src/lib/home-widget-core.js)
 * and these providers only render them, so what a widget shows is decided
 * by unit-tested JS. Android also refreshes them every 30 minutes
 * (updatePeriodMillis) and tapping a widget deep-links into the matching
 * screen (rukn://prayer | adhkar | khatmah). */
public final class RuknWidgets {
    public static final String PREFS = "rukn_widgets";

    private RuknWidgets() {}

    public static void refresh(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) {
            /* The layout is chosen per provider class in onUpdate; this
             * helper re-renders through the provider that owns the id by
             * broadcasting an update for all three providers. */
        }
        for (Class<?> cls : new Class<?>[] { PrayerWidget.class, AdhkarWidget.class, KhatmaWidget.class }) {
            int[] owned = mgr.getAppWidgetIds(new android.content.ComponentName(ctx, cls));
            if (owned.length == 0) continue;
            Intent i = new Intent(ctx, cls);
            i.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, owned);
            ctx.sendBroadcast(i);
        }
    }

    private static PendingIntent deepLink(Context ctx, String uri, int requestCode) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
        open.setPackage(ctx.getPackageName());
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, requestCode, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static class PrayerWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
            SharedPreferences p = prefs(ctx);
            for (int id : ids) {
                RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_prayer);
                v.setTextViewText(R.id.widget_title,
                    p.getString("prayer_title", "مواقيت الصلاة"));
                v.setTextViewText(R.id.widget_main,
                    p.getString("prayer_time", "افتح رُكن لتحديد موقعك"));
                v.setTextViewText(R.id.widget_sub,
                    p.getString("prayer_countdown", ""));
                v.setOnClickPendingIntent(R.id.widget_root, deepLink(ctx, "rukn://prayer", 7101));
                mgr.updateAppWidget(id, v);
            }
        }
    }

    public static class AdhkarWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
            SharedPreferences p = prefs(ctx);
            for (int id : ids) {
                RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_adhkar);
                v.setTextViewText(R.id.widget_title,
                    p.getString("adhkar_title", "الأذكار"));
                v.setTextViewText(R.id.widget_main,
                    p.getString("adhkar_line", "اذكر الله"));
                v.setOnClickPendingIntent(R.id.widget_root, deepLink(ctx, "rukn://adhkar", 7102));
                mgr.updateAppWidget(id, v);
            }
        }
    }

    public static class KhatmaWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
            SharedPreferences p = prefs(ctx);
            int percent = 0;
            try { percent = Integer.parseInt(p.getString("khatma_percent", "0")); }
            catch (Exception ignored) { percent = 0; }
            for (int id : ids) {
                RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_khatma);
                v.setTextViewText(R.id.widget_title,
                    p.getString("khatma_title", "الختمة"));
                v.setTextViewText(R.id.widget_main,
                    p.getString("khatma_line", "ابدأ ختمة جديدة"));
                v.setProgressBar(R.id.widget_progress, 100, Math.max(0, Math.min(100, percent)), false);
                v.setTextViewText(R.id.widget_sub, percent + "%");
                v.setOnClickPendingIntent(R.id.widget_root, deepLink(ctx, "rukn://khatmah", 7103));
                mgr.updateAppWidget(id, v);
            }
        }
    }
}
