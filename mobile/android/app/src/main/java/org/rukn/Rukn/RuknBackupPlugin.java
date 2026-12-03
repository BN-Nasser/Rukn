package org.rukn.Rukn;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * RuknBackup Capacitor plugin.
 *
 * Folder access uses the Android Storage Access Framework: the user picks a
 * folder once (ACTION_OPEN_DOCUMENT_TREE) and the permission is persisted, so
 * the app can write there without any storage permission. Files written into
 * that folder stay on the phone after an uninstall, so a reinstall can pick
 * the same folder and restore.
 *
 * Methods: pickFolder, hasAccess, saveText, readText, syncFiles.
 */
@CapacitorPlugin(name = "RuknBackup")
public class RuknBackupPlugin extends Plugin {

    private static final String FILES_DIR_NAME = "rukn-files";

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, intent, "pickFolderResult");
    }

    @ActivityCallback
    private void pickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null
                || result.getData().getData() == null) {
            call.reject("cancelled");
            return;
        }
        Uri tree = result.getData().getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(tree,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (Exception e) {
            call.reject("could not keep access to the folder: " + e.getMessage());
            return;
        }
        JSObject out = new JSObject();
        out.put("uri", tree.toString());
        out.put("name", folderName(tree));
        call.resolve(out);
    }

    @PluginMethod
    public void hasAccess(PluginCall call) {
        String uri = call.getString("uri");
        JSObject out = new JSObject();
        boolean ok = false;
        try {
            if (uri != null) {
                Uri tree = Uri.parse(uri);
                for (android.content.UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
                    if (p.getUri().equals(tree) && p.isReadPermission() && p.isWritePermission()) { ok = true; break; }
                }
                if (ok) {
                    // the folder may have been deleted since
                    Uri root = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                    Cursor c = getContext().getContentResolver().query(root,
                            new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID}, null, null, null);
                    if (c == null) ok = false; else c.close();
                }
            }
        } catch (Exception e) {
            ok = false;
        }
        out.put("ok", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void saveText(PluginCall call) {
        final String uri = call.getString("uri");
        final String name = call.getString("name");
        final String text = call.getString("text");
        if (uri == null || name == null || text == null) { call.reject("uri, name and text are required"); return; }
        getBridge().execute(() -> {
            try {
                Uri tree = Uri.parse(uri);
                String rootId = DocumentsContract.getTreeDocumentId(tree);
                Uri file = findChild(tree, rootId, name);
                if (file == null) {
                    Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, rootId);
                    file = DocumentsContract.createDocument(getContext().getContentResolver(), parent,
                            "application/json", name);
                }
                if (file == null) { call.reject("could not create " + name); return; }
                OutputStream os = getContext().getContentResolver().openOutputStream(file, "wt");
                if (os == null) { call.reject("could not open " + name); return; }
                try { os.write(text.getBytes(StandardCharsets.UTF_8)); } finally { os.close(); }
                call.resolve();
            } catch (Exception e) {
                call.reject("save failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void readText(PluginCall call) {
        final String uri = call.getString("uri");
        final String name = call.getString("name");
        if (uri == null || name == null) { call.reject("uri and name are required"); return; }
        getBridge().execute(() -> {
            try {
                Uri tree = Uri.parse(uri);
                Uri file = findChild(tree, DocumentsContract.getTreeDocumentId(tree), name);
                JSObject out = new JSObject();
                if (file == null) { out.put("found", false); call.resolve(out); return; }
                InputStream is = getContext().getContentResolver().openInputStream(file);
                if (is == null) { out.put("found", false); call.resolve(out); return; }
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                try {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
                } finally { is.close(); }
                out.put("found", true);
                out.put("text", new String(bos.toByteArray(), StandardCharsets.UTF_8));
                call.resolve(out);
            } catch (Exception e) {
                call.reject("read failed: " + e.getMessage());
            }
        });
    }

    /**
     * Copies whole directories between the app's private files dir and the
     * picked folder. direction "toFolder" saves, "fromFolder" restores.
     * A file is copied only when it is missing on the other side or its size
     * differs, so repeating the call is cheap.
     */
    @PluginMethod
    public void syncFiles(PluginCall call) {
        final String uri = call.getString("uri");
        final String direction = call.getString("direction");
        final JSArray dirs = call.getArray("dirs");
        if (uri == null || direction == null || dirs == null) { call.reject("uri, direction and dirs are required"); return; }
        getBridge().execute(() -> {
            try {
                Uri tree = Uri.parse(uri);
                String rootId = DocumentsContract.getTreeDocumentId(tree);
                boolean toFolder = "toFolder".equals(direction);
                Uri filesRoot = toFolder
                        ? ensureDir(tree, rootId, FILES_DIR_NAME)
                        : findChild(tree, rootId, FILES_DIR_NAME);
                int[] counts = new int[]{0, 0};
                if (filesRoot != null) {
                    String filesRootId = DocumentsContract.getDocumentId(filesRoot);
                    for (int i = 0; i < dirs.length(); i++) {
                        String dir = dirs.getString(i);
                        if (dir == null || dir.isEmpty() || dir.contains("..") || dir.startsWith("/")) continue;
                        File local = new File(getContext().getFilesDir(), dir);
                        if (toFolder) {
                            if (local.isDirectory()) copyToFolder(tree, filesRootId, dir, local, counts);
                        } else {
                            Uri remote = findPath(tree, filesRootId, dir);
                            if (remote != null) copyFromFolder(tree, DocumentsContract.getDocumentId(remote), local, counts);
                        }
                    }
                }
                JSObject out = new JSObject();
                out.put("copied", counts[0]);
                out.put("skipped", counts[1]);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("file sync failed: " + e.getMessage());
            }
        });
    }

    // ---- helpers -------------------------------------------------------

    private String folderName(Uri tree) {
        try {
            String id = DocumentsContract.getTreeDocumentId(tree);
            int i = id.lastIndexOf(':');
            String name = i >= 0 ? id.substring(i + 1) : id;
            if (name.isEmpty()) return id;
            int s = name.lastIndexOf('/');
            return s >= 0 ? name.substring(s + 1) : name;
        } catch (Exception e) {
            return "";
        }
    }

    private Uri findChild(Uri tree, String parentId, String name) {
        ContentResolver cr = getContext().getContentResolver();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        Cursor c = cr.query(children, new String[]{
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
        if (c == null) return null;
        try {
            while (c.moveToNext()) {
                if (name.equals(c.getString(1))) {
                    return DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                }
            }
        } finally { c.close(); }
        return null;
    }

    private Uri findPath(Uri tree, String parentId, String path) {
        String curId = parentId;
        Uri cur = null;
        for (String part : path.split("/")) {
            if (part.isEmpty()) continue;
            cur = findChild(tree, curId, part);
            if (cur == null) return null;
            curId = DocumentsContract.getDocumentId(cur);
        }
        return cur;
    }

    private Uri ensureDir(Uri tree, String parentId, String name) throws Exception {
        Uri existing = findChild(tree, parentId, name);
        if (existing != null) return existing;
        Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
        Uri made = DocumentsContract.createDocument(getContext().getContentResolver(), parent,
                DocumentsContract.Document.MIME_TYPE_DIR, name);
        if (made == null) throw new Exception("could not create folder " + name);
        return made;
    }

    private Uri ensurePath(Uri tree, String parentId, String path) throws Exception {
        String curId = parentId;
        Uri cur = DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
        for (String part : path.split("/")) {
            if (part.isEmpty()) continue;
            cur = ensureDir(tree, curId, part);
            curId = DocumentsContract.getDocumentId(cur);
        }
        return cur;
    }

    private long remoteSize(Uri tree, String parentId, String name) {
        ContentResolver cr = getContext().getContentResolver();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        Cursor c = cr.query(children, new String[]{
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_SIZE}, null, null, null);
        if (c == null) return -1;
        try {
            while (c.moveToNext()) {
                if (name.equals(c.getString(0))) return c.isNull(1) ? -1 : c.getLong(1);
            }
        } finally { c.close(); }
        return -1;
    }

    private void copyToFolder(Uri tree, String rootId, String relPath, File dir, int[] counts) throws Exception {
        Uri destDir = ensurePath(tree, rootId, relPath);
        String destId = DocumentsContract.getDocumentId(destDir);
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (f.isDirectory()) {
                copyToFolder(tree, rootId, relPath + "/" + f.getName(), f, counts);
            } else if (f.getName().endsWith(".part")) {
                continue;
            } else {
                if (remoteSize(tree, destId, f.getName()) == f.length()) { counts[1]++; continue; }
                Uri target = findChild(tree, destId, f.getName());
                if (target == null) {
                    target = DocumentsContract.createDocument(getContext().getContentResolver(), destDir,
                            "application/octet-stream", f.getName());
                }
                if (target == null) throw new Exception("could not create " + f.getName());
                try (InputStream in = new FileInputStream(f);
                     OutputStream out = getContext().getContentResolver().openOutputStream(target, "wt")) {
                    if (out == null) throw new Exception("could not open " + f.getName());
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                }
                counts[0]++;
            }
        }
    }

    private void copyFromFolder(Uri tree, String remoteDirId, File localDir, int[] counts) throws Exception {
        ContentResolver cr = getContext().getContentResolver();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, remoteDirId);
        Cursor c = cr.query(children, new String[]{
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE}, null, null, null);
        if (c == null) return;
        java.util.List<String[]> items = new java.util.ArrayList<>();
        try {
            while (c.moveToNext()) {
                items.add(new String[]{c.getString(0), c.getString(1), c.getString(2),
                        c.isNull(3) ? "-1" : String.valueOf(c.getLong(3))});
            }
        } finally { c.close(); }
        if (!localDir.exists() && !localDir.mkdirs()) throw new Exception("could not create " + localDir);
        for (String[] it : items) {
            String name = it[1];
            if (name == null || name.contains("/") || name.equals("..")) continue;
            if (DocumentsContract.Document.MIME_TYPE_DIR.equals(it[2])) {
                copyFromFolder(tree, it[0], new File(localDir, name), counts);
            } else {
                File dest = new File(localDir, name);
                long size = Long.parseLong(it[3]);
                if (dest.exists() && size >= 0 && dest.length() == size) { counts[1]++; continue; }
                Uri src = DocumentsContract.buildDocumentUriUsingTree(tree, it[0]);
                File tmp = new File(localDir, name + ".part");
                try (InputStream in = cr.openInputStream(src);
                     OutputStream out = new FileOutputStream(tmp)) {
                    if (in == null) throw new Exception("could not read " + name);
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                }
                if (dest.exists() && !dest.delete()) throw new Exception("could not replace " + name);
                if (!tmp.renameTo(dest)) throw new Exception("could not finish " + name);
                counts[0]++;
            }
        }
    }
}
