package org.rukn.mobile;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.view.View;
import android.view.Window;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;

/* Native helpers for Rukn: bundled SQLite library (copy-on-first-run + read-only
 * queries), streamed audio downloads, adhan file import, immersive mode. */
@CapacitorPlugin(name = "RuknNative")
public class RuknNativePlugin extends Plugin {
    private static final String DB_ASSET = "library.db.gz";
    private SQLiteDatabase db;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final ExecutorService dl = Executors.newSingleThreadExecutor();

    private File dbFile() { return new File(getContext().getFilesDir(), "library.db"); }
    private File verFile() { return new File(getContext().getFilesDir(), "library.db.ver"); }

    /* Copies the bundled library database on first run (or after an app update
     * that ships a new one). Reports progress through the "dbProgress" event. */
    @PluginMethod
    public void dbOpen(final PluginCall call) {
        final String version = call.getString("version", "1");
        io.execute(() -> {
            try {
                if (db != null && db.isOpen()) { JSObject r = new JSObject(); r.put("ready", true); call.resolve(r); return; }
                File f = dbFile();
                boolean fresh = f.exists() && f.length() > 0 && verFile().exists() && readText(verFile()).equals(version);
                if (!fresh) {
                    File tmp = new File(f.getPath() + ".tmp");
                    long total = 0;
                    try (InputStream in = new java.util.zip.GZIPInputStream(getContext().getAssets().open(DB_ASSET), 1 << 16); OutputStream out = new FileOutputStream(tmp)) {
                        total = call.getLong("size", 0L);
                        byte[] buf = new byte[1 << 20];
                        long done = 0; int n; long lastEmit = 0;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            done += n;
                            long now = System.currentTimeMillis();
                            if (now - lastEmit > 250) {
                                lastEmit = now;
                                JSObject p = new JSObject(); p.put("done", done); p.put("total", total);
                                notifyListeners("dbProgress", p);
                            }
                        }
                    }
                    if (f.exists()) f.delete();
                    if (!tmp.renameTo(f)) throw new Exception("rename failed");
                    writeText(verFile(), version);
                }
                db = SQLiteDatabase.openDatabase(f.getPath(), null, SQLiteDatabase.OPEN_READONLY);
                JSObject r = new JSObject(); r.put("ready", true); call.resolve(r);
            } catch (Exception e) {
                call.reject("db_open_failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void dbQuery(final PluginCall call) {
        final String sql = call.getString("sql");
        final JSONArray params = call.getArray("params", new JSArray());
        io.execute(() -> {
            try {
                if (db == null || !db.isOpen()) { call.reject("db_not_open"); return; }
                String[] args = new String[params.length()];
                for (int i = 0; i < args.length; i++) args[i] = params.isNull(i) ? null : String.valueOf(params.get(i));
                JSArray rows = new JSArray();
                try (Cursor c = db.rawQuery(sql, args)) {
                    String[] cols = c.getColumnNames();
                    while (c.moveToNext()) {
                        JSObject row = new JSObject();
                        for (int i = 0; i < cols.length; i++) {
                            switch (c.getType(i)) {
                                case Cursor.FIELD_TYPE_INTEGER: row.put(cols[i], c.getLong(i)); break;
                                case Cursor.FIELD_TYPE_FLOAT: row.put(cols[i], c.getDouble(i)); break;
                                case Cursor.FIELD_TYPE_NULL: row.put(cols[i], JSObject.NULL); break;
                                default: row.put(cols[i], c.getString(i));
                            }
                        }
                        rows.put(row);
                    }
                }
                JSObject r = new JSObject(); r.put("rows", rows); call.resolve(r);
            } catch (Exception e) {
                call.reject("db_query_failed: " + e.getMessage());
            }
        });
    }

    /* Streams one HTTPS file to app storage (never into memory) with progress. */
    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url");
        final String rel = call.getString("dest");
        if (url == null || rel == null || !url.startsWith("https://") || rel.contains("..")) { call.reject("invalid"); return; }
        dl.execute(() -> {
            File dest = new File(getContext().getFilesDir(), rel);
            File tmp = new File(dest.getPath() + ".part");
            HttpURLConnection c = null;
            try {
                dest.getParentFile().mkdirs();
                String cur = url;
                for (int hop = 0; hop < 5; hop++) {
                    c = (HttpURLConnection) new URL(cur).openConnection();
                    c.setConnectTimeout(20000); c.setReadTimeout(45000);
                    c.setRequestProperty("User-Agent", "Rukn-Mobile");
                    c.setInstanceFollowRedirects(false);
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                        String loc = new URL(new URL(cur), c.getHeaderField("Location")).toString();
                        if (!loc.startsWith("https://")) throw new Exception("non-https redirect");
                        cur = loc; c.disconnect(); continue;
                    }
                    if (code != 200) throw new Exception("HTTP " + code);
                    break;
                }
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[64 * 1024]; int n; long done = 0;
                    while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); done += n; }
                    if (done == 0) throw new Exception("empty");
                }
                if (dest.exists()) dest.delete();
                if (!tmp.renameTo(dest)) throw new Exception("rename failed");
                JSObject r = new JSObject(); r.put("bytes", dest.length()); call.resolve(r);
            } catch (Exception e) {
                tmp.delete();
                call.reject("download_failed: " + e.getMessage());
            } finally { if (c != null) c.disconnect(); }
        });
    }

    @PluginMethod
    public void fileInfo(PluginCall call) {
        File dir = new File(getContext().getFilesDir(), call.getString("path", ""));
        JSArray files = new JSArray(); long bytes = 0;
        File[] list = dir.isDirectory() ? dir.listFiles() : null;
        if (list != null) for (File f : list) { if (f.isFile() && !f.getName().endsWith(".part")) { files.put(f.getName()); bytes += f.length(); } }
        JSObject r = new JSObject(); r.put("files", files); r.put("bytes", bytes); call.resolve(r);
    }

    @PluginMethod
    public void deletePath(PluginCall call) {
        String rel = call.getString("path", "");
        if (rel.isEmpty() || rel.contains("..")) { call.reject("invalid"); return; }
        long freed = deleteRec(new File(getContext().getFilesDir(), rel));
        JSObject r = new JSObject(); r.put("freed", freed); call.resolve(r);
    }

    private long deleteRec(File f) {
        long n = 0;
        if (f.isDirectory()) { File[] l = f.listFiles(); if (l != null) for (File c : l) n += deleteRec(c); }
        else n = f.length();
        f.delete();
        return n;
    }

    @PluginMethod
    public void filesDir(PluginCall call) {
        JSObject r = new JSObject(); r.put("path", getContext().getFilesDir().getAbsolutePath()); call.resolve(r);
    }

    /* Adhan import: system file picker, copy into files/athan/. */
    @PluginMethod
    public void pickAudio(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("audio/*");
        startActivityForResult(call, i, "pickAudioResult");
    }

    @ActivityCallback
    private void pickAudioResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject(); r.put("canceled", true); call.resolve(r); return;
        }
        Uri uri = result.getData().getData();
        try {
            String name = "athan";
            try (Cursor c = getContext().getContentResolver().query(uri, null, null, null, null)) {
                if (c != null && c.moveToFirst()) { int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME); if (idx >= 0) name = c.getString(idx); }
            }
            name = name.replaceAll("[^\\p{L}\\p{N}._-]", "_");
            if (!name.toLowerCase().matches(".*\\.(mp3|wav|ogg|m4a)$")) { call.reject("invalid_audio"); return; }
            File dir = new File(getContext().getFilesDir(), "athan"); dir.mkdirs();
            try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(new File(dir, name))) {
                byte[] buf = new byte[64 * 1024]; int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            JSObject r = new JSObject(); r.put("canceled", false); r.put("file", name); call.resolve(r);
        } catch (Exception e) { call.reject("import_failed: " + e.getMessage()); }
    }

    /* True fullscreen for the Quran reader: hide status and navigation bars. */
    @PluginMethod
    public void setImmersive(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
            WindowCompat.setDecorFitsSystemWindows(w, !on ? true : false);
            if (on) { c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsetsCompat.Type.systemBars()); }
            else { c.show(WindowInsetsCompat.Type.systemBars()); WindowCompat.setDecorFitsSystemWindows(w, true); }
            JSObject r = new JSObject(); r.put("on", on); call.resolve(r);
        });
    }

    @PluginMethod
    public void keepAwake(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    private static String readText(File f) throws Exception {
        try (InputStream in = new java.io.FileInputStream(f)) { return new String(readAll(in), "UTF-8").trim(); }
    }
    private static byte[] readAll(InputStream in) throws Exception {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[4096]; int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        return b.toByteArray();
    }
    private static void writeText(File f, String s) throws Exception {
        try (OutputStream out = new FileOutputStream(f)) { out.write(s.getBytes("UTF-8")); }
    }
}
