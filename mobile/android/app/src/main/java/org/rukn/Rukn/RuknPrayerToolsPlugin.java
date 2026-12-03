package org.rukn.Rukn;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.AlarmManager.AlarmClockInfo;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * RuknPrayerTools Capacitor plugin — Rukn 1.1.22.
 *
 * Two premium prayer features that need a native layer:
 *
 * 1) Persistent next-prayer alert: an ongoing notification with a live
 *    countdown (Chronometer) to the next prayer. The JS side pushes the
 *    day's prayer instants (name + atMs) as JSON; the plugin stores them
 *    in SharedPreferences ("rukn_prayer_tools"), posts the notification
 *    and schedules an exact alarm at that prayer so PrayerAlertReceiver
 *    can flip the notification to the following prayer even when the app
 *    is dead. Chronometer keeps counting on its own (system-rendered).
 *
 * 2) Auto-silent at adhan: per-adhan exact alarms; SilentReceiver sets
 *    the ringer to silent and schedules the restore alarm N minutes
 *    later. DND (setInterruptionFilter) needs a user grant — the plugin
 *    exposes hasDndAccess/requestDndAccess and uses plain ringer-silent
 *    (no special permission) until access exists.
 */
@CapacitorPlugin(name = "RuknPrayerTools")
public class RuknPrayerToolsPlugin extends Plugin {

    static final String PREFS = "rukn_prayer_tools";
    static final String KEY_ALERT_ENABLED = "alert_enabled";
    static final String KEY_PRAYERS = "prayers"; /* [{name, atMs}] */
    static final String KEY_SILENT_ENABLED = "silent_enabled";
    static final String KEY_SILENT_EVENTS = "silent_events"; /* [atMs] */
    static final String KEY_RESTORE_MIN = "restore_min";

    static final String CHANNEL_ID = "rukn_prayer_alert";
    static final int NOTIF_ID = 4101;
    static final int REQ_ALERT = 5101;
    static final int REQ_SILENT_BASE = 6100;
    static final int REQ_RESTORE = 7101;

    @PluginMethod
    public void syncAlert(PluginCall call) {
        try {
            boolean enabled = call.getBoolean("enabled", false);
            String prayers = call.getString("prayers", "[]");
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            prefs.edit()
                    .putBoolean(KEY_ALERT_ENABLED, enabled)
                    .putString(KEY_PRAYERS, prayers)
                    .apply();
            refreshAlert(context);
            call.resolve();
        } catch (Exception e) {
            call.reject("syncAlert failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void syncAutoSilent(PluginCall call) {
        try {
            boolean enabled = call.getBoolean("enabled", false);
            String events = call.getString("events", "[]");
            int restoreMin = call.getInt("restoreMinutes", 30);
            if (restoreMin < 5) restoreMin = 5;
            if (restoreMin > 180) restoreMin = 180;
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            prefs.edit()
                    .putBoolean(KEY_SILENT_ENABLED, enabled)
                    .putString(KEY_SILENT_EVENTS, events)
                    .putInt(KEY_RESTORE_MIN, restoreMin)
                    .apply();
            scheduleAutoSilent(context);
            call.resolve();
        } catch (Exception e) {
            call.reject("syncAutoSilent failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void hasDndAccess(PluginCall call) {
        NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        boolean ok = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || nm.isNotificationPolicyAccessGranted();
        JSObject out = new JSObject();
        out.put("granted", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void requestDndAccess(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("cannot open policy settings: " + e.getMessage());
        }
    }

    /* ---------- shared logic (also used by the receivers) ---------- */

    /** Post/update the ongoing next-prayer notification + boundary alarm. */
    static void refreshAlert(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent alarmPi = PendingIntent.getBroadcast(
                context, REQ_ALERT,
                new Intent(context, PrayerAlertReceiver.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        boolean enabled = prefs.getBoolean(KEY_ALERT_ENABLED, false);
        if (!enabled) {
            nm.cancel(NOTIF_ID);
            am.cancel(alarmPi);
            return;
        }

        long now = System.currentTimeMillis();
        String name = null;
        long atMs = 0;
        try {
            JSONArray prayers = new JSONArray(prefs.getString(KEY_PRAYERS, "[]"));
            for (int i = 0; i < prayers.length(); i++) {
                JSONObject p = prayers.getJSONObject(i);
                long t = p.optLong("atMs", 0);
                if (t > now) {
                    name = p.optString("name", "");
                    atMs = t;
                    break;
                }
            }
        } catch (Exception ignored) {}

        if (name == null) {
            /* Nothing left today — wait for the JS side's next sync. */
            nm.cancel(NOTIF_ID);
            am.cancel(alarmPi);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "الصلاة القادمة", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("إشعار ثابت بعدّاد للصلاة القادمة");
            nm.createNotificationChannel(channel);
        }

        Intent openIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        PendingIntent openPi = openIntent != null
                ? PendingIntent.getActivity(context, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                : null;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(context.getApplicationInfo().icon)
                .setContentTitle("الصلاة القادمة: " + name)
                .setContentText("باقي على الأذان")
                .setWhen(atMs)
                .setUsesChronometer(true)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_EVENT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setChronometerCountDown(true);
        }
        if (openPi != null) builder.setContentIntent(openPi);
        try {
            NotificationManagerCompat.from(context).notify(NOTIF_ID, builder.build());
        } catch (SecurityException ignored) {
            /* POST_NOTIFICATIONS not granted — nothing more we can do. */
        }

        /* Flip to the following prayer right after this one's adhan. */
        long flipAt = atMs + 60_000;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, flipAt, alarmPi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                am.setAlarmClock(new AlarmClockInfo(flipAt, null), alarmPi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, flipAt, alarmPi);
        }
        } catch (Exception ignored) {}
    }

    /** (Re)schedule one silence alarm per upcoming adhan event. */
    static void scheduleAutoSilent(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        boolean enabled = prefs.getBoolean(KEY_SILENT_ENABLED, false);
        long now = System.currentTimeMillis();
        try {
            JSONArray events = new JSONArray(prefs.getString(KEY_SILENT_EVENTS, "[]"));
            for (int i = 0; i < events.length() && i < 12; i++) {
                PendingIntent pi = PendingIntent.getBroadcast(
                        context, REQ_SILENT_BASE + i,
                        new Intent(context, SilentReceiver.class).setAction(SilentReceiver.ACTION_SILENCE),
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                long atMs = events.optLong(i, 0);
                if (!enabled || atMs <= now) {
                    am.cancel(pi);
                    continue;
                }
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        am.setAlarmClock(new AlarmClockInfo(atMs, null), pi);
                    } else {
                        am.setExact(AlarmManager.RTC_WAKEUP, atMs, pi);
                    }
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    /** Silence now and schedule the restore. Called by SilentReceiver. */
    static void silenceNow(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_SILENT_ENABLED, false)) return;
        AudioManager audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        try {
            audio.setRingerMode(AudioManager.RINGER_MODE_SILENT);
        } catch (Exception ignored) {}
        int restoreMin = prefs.getInt(KEY_RESTORE_MIN, 30);
        long restoreAt = System.currentTimeMillis() + restoreMin * 60_000L;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(
                context, REQ_RESTORE,
                new Intent(context, SilentReceiver.class).setAction(SilentReceiver.ACTION_RESTORE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, restoreAt, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                am.setAlarmClock(new AlarmClockInfo(restoreAt, null), pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, restoreAt, pi);
            }
        } catch (Exception ignored) {}
    }

    /** Restore the ringer. Called by SilentReceiver. */
    static void restoreNow(Context context) {
        AudioManager audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        try {
            audio.setRingerMode(AudioManager.RINGER_MODE_NORMAL);
        } catch (Exception ignored) {}
    }
}
