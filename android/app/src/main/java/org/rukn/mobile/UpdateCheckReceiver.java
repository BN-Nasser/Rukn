package org.rukn.mobile;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/* Background in-app-update check for Android.
 *
 * Armed from the app (scheduleUpdateChecks) with AlarmManager inexact
 * repeating alarms at the user's cadence, and re-armed after reboot.
 * Each run fetches the official GitHub release feed, compares it with
 * the installed version and — once per new version, honouring the
 * skipped version — posts a notification. Tapping it opens Rukn on the
 * update dialog (rukn://update), where the APK downloads and installs
 * inside the app. All failures are silent (offline never nags). */
public class UpdateCheckReceiver extends BroadcastReceiver {
    private static final String PREFS = "rukn_updates";
    private static final String CHANNEL = "rukn_updates";
    private static final int NOTIFICATION_ID = 777001;
    private static final int REQUEST_CODE = 777002;
    private static final String API =
        "https://api.github.com/repos/BN-Nasser/Rukn/releases/latest";

    public static void schedule(Context ctx, boolean enabled, int intervalHours, String dismissedVersion) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit()
            .putBoolean("enabled", enabled)
            .putInt("intervalHours", intervalHours)
            .putString("dismissedVersion", dismissedVersion == null ? "" : dismissedVersion)
            .apply();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pendingIntent(ctx);
        am.cancel(pi);
        if (!enabled) return;
        long interval = Math.max(6, intervalHours) * 3600_000L;
        /* First background check after one interval; the foreground check
         * on launch covers the immediate case. Inexact = battery friendly
         * and needs no exact-alarm permission. */
        am.setInexactRepeating(AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + interval, interval, pi);
    }

    public static void rescheduleFromPrefs(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (prefs.getBoolean("enabled", true)) {
            schedule(ctx, true, prefs.getInt("intervalHours", 24),
                prefs.getString("dismissedVersion", ""));
        }
    }

    private static PendingIntent pendingIntent(Context ctx) {
        Intent i = new Intent(ctx, UpdateCheckReceiver.class);
        i.setAction("org.rukn.mobile.CHECK_UPDATE");
        return PendingIntent.getBroadcast(ctx, REQUEST_CODE, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent != null && Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            rescheduleFromPrefs(ctx);
            return;
        }
        final PendingResult pending = goAsync();
        new Thread(() -> {
            try { check(ctx.getApplicationContext()); }
            catch (Exception ignored) { /* silent: offline / rate limit */ }
            finally { pending.finish(); }
        }).start();
    }

    private void check(Context ctx) throws Exception {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!prefs.getBoolean("enabled", true)) return;

        HttpURLConnection c = (HttpURLConnection) new URL(API).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(10000);
        c.setRequestProperty("User-Agent", "Rukn-Mobile");
        c.setRequestProperty("Accept", "application/vnd.github+json");
        if (c.getResponseCode() != 200) { c.disconnect(); return; }
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        } finally { c.disconnect(); }

        JSONObject json = new JSONObject(sb.toString());
        if (json.optBoolean("draft", false)) return;
        String latest = json.optString("tag_name", "").replaceFirst("(?i)^(android-)?v", "").trim();
        if (latest.isEmpty() || latest.toLowerCase().contains("beta")) return;

        PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
        String current = info.versionName == null ? "0" : info.versionName;
        if (compareVersions(latest, current) <= 0) return;
        if (latest.equals(prefs.getString("dismissedVersion", ""))) return;
        if (latest.equals(prefs.getString("lastNotifiedVersion", ""))) return;
        prefs.edit().putString("lastNotifiedVersion", latest).apply();
        notify(ctx, latest);
    }

    private void notify(Context ctx, String version) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL,
                "تحديثات رُكن", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("إشعار عند توفر إصدار جديد من رُكن");
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("rukn://update"));
        open.setPackage(ctx.getPackageName());
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, NOTIFICATION_ID, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_rukn)
            .setContentTitle("يتوفر تحديث جديد لرُكن")
            .setContentText("الإصدار v" + version + " جاهز — اضغط للتحديث من داخل التطبيق")
            .setAutoCancel(true)
            .setContentIntent(pi);
        try { nm.notify(NOTIFICATION_ID, b.build()); }
        catch (SecurityException ignored) { /* notification permission denied */ }
    }

    static int compareVersions(String a, String b) {
        String[] pa = a.split("-")[0].split("\\.");
        String[] pb = b.split("-")[0].split("\\.");
        int len = Math.max(pa.length, pb.length);
        for (int i = 0; i < len; i++) {
            int x = i < pa.length ? parseInt(pa[i]) : 0;
            int y = i < pb.length ? parseInt(pb[i]) : 0;
            if (x != y) return x < y ? -1 : 1;
        }
        return 0;
    }

    private static int parseInt(String s) {
        try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; }
    }
}
