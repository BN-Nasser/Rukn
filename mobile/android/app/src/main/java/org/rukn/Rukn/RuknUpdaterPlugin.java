package org.rukn.Rukn;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * RuknUpdater: in-app update. download() fetches the release APK into the
 * app cache (progress events), install() hands it to the system installer,
 * which updates Rukn in place and keeps its data (same signing key).
 *
 * Safety: only https URLs on the Rukn-releases GitHub path are accepted, and
 * the downloaded file must be this app's package with a higher versionCode.
 */
@CapacitorPlugin(name = "RuknUpdater")
public class RuknUpdaterPlugin extends Plugin {

    private static final String ALLOWED_PREFIX = "https://github.com/BN-Nasser/Rukn-releases/releases/download/";
    private volatile boolean cancelled = false;

    private File apkFile() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "Rukn-update.apk");
    }

    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url", "");
        if (url == null || !url.startsWith(ALLOWED_PREFIX) || !url.toLowerCase().endsWith(".apk")) {
            call.reject("bad-url");
            return;
        }
        cancelled = false;
        new Thread(new Runnable() {
            @Override public void run() {
                File out = apkFile();
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setInstanceFollowRedirects(true);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    int code = c.getResponseCode();
                    if (code != 200) { call.reject("http-" + code); return; }
                    long total = c.getContentLengthLong();
                    long loaded = 0, lastEmit = 0;
                    try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            if (cancelled) { fo.close(); out.delete(); call.reject("cancelled"); return; }
                            fo.write(buf, 0, n);
                            loaded += n;
                            if (loaded - lastEmit > 256 * 1024) {
                                lastEmit = loaded;
                                JSObject p = new JSObject();
                                p.put("loaded", loaded);
                                p.put("total", total);
                                notifyListeners("progress", p);
                            }
                        }
                    }
                    if (total > 0 && out.length() != total) { out.delete(); call.reject("incomplete"); return; }
                    PackageManager pm = getContext().getPackageManager();
                    PackageInfo got = pm.getPackageArchiveInfo(out.getAbsolutePath(), 0);
                    PackageInfo mine = pm.getPackageInfo(getContext().getPackageName(), 0);
                    if (got == null || !getContext().getPackageName().equals(got.packageName)) { out.delete(); call.reject("not-rukn"); return; }
                    long gotCode = Build.VERSION.SDK_INT >= 28 ? got.getLongVersionCode() : got.versionCode;
                    long myCode = Build.VERSION.SDK_INT >= 28 ? mine.getLongVersionCode() : mine.versionCode;
                    if (gotCode <= myCode) { out.delete(); call.reject("not-newer"); return; }
                    JSObject r = new JSObject();
                    r.put("path", out.getAbsolutePath());
                    r.put("size", out.length());
                    r.put("versionName", got.versionName);
                    call.resolve(r);
                } catch (Exception e) {
                    out.delete();
                    call.reject("download-failed");
                } finally {
                    if (c != null) c.disconnect();
                }
            }
        }).start();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled = true;
        call.resolve();
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        boolean ok = Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
        r.put("ok", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void install(PluginCall call) {
        File f = apkFile();
        if (!f.exists()) { call.reject("no-file"); return; }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            /* First time: send the user to the "install unknown apps" switch for Rukn. */
            Intent s = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
            s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(s);
            call.reject("permission");
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }
}
