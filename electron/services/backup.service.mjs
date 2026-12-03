/* Rukn 1.1.20 — backup folder: save everything to a user-picked folder,
 * restore after a reinstall. Same "rukn-backup" v1 format as Android
 * (mobile/src/capacitor-bridge.js), so a backup made on one platform
 * restores the shared sections on the other:
 *
 *   { format, version, appVersion, platform, savedAt,
 *     sections: { <logical name>: <parsed value> },
 *     local:    { <renderer localStorage key>: <raw string> },
 *     fileDirs: [ 'books', 'audio', 'athan', 'courses-dl' ] }
 *
 * rukn-backup.json sits in the picked folder; downloaded/user files mirror
 * under <folder>/rukn-files/<logical dir>/. Never stored: the Google
 * session (drive/token.json stays put), tokens, sync state, account data.
 *
 * Plain-node testable: every path and the folder picker are injected;
 * electron is never imported here (see test/backup-desktop-1-1-20.test.mjs). */

import fs from 'fs-extra';
import path from 'node:path';

export const BACKUP_FORMAT = 'rukn-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_FILE = 'rukn-backup.json';
export const FILES_DIR_NAME = 'rukn-files';

/* Keys that must never leave the device (same rule as Android). */
const SECRET_RE = /token|secret|session|password|passwd|supabase|api[_-]?key|^sb-/i;
/* Renderer localStorage keys that stay out: sync state, the account
 * profile, the device id — everything tied to this install's identity. */
const LOCAL_DENY_RE = /token|secret|session|password|passwd|supabase|api[_-]?key|^sb-|sync|account|device|settings-ts/i;

/* Platforms whose renderer localStorage shares the same key shapes — a
 * `local` block from any of them applies on any other. */
const DESKTOP_PLATFORMS = ['linux', 'win32', 'darwin'];

class BackupService {
    constructor({
        userDataDir,
        appVersion = '',
        platform = process.platform,
        pickDirectory = null,   // async () => ({ canceled, path }) — native dialog
        requestRendererDump = null, // async () => ({ key: rawString }) — for auto-save
        onRestored = null,      // () => void — reload in-memory services after restore
        logger = null,
    } = {}) {
        if (!userDataDir) throw new Error('backup: userDataDir required');
        this.userDataDir = userDataDir;
        this.appVersion = appVersion;
        this.platform = platform;
        this.pickDirectory = pickDirectory;
        this.requestRendererDump = requestRendererDump;
        this.onRestored = onRestored;
        this.logger = logger || { info() {}, warn() {}, error() {} };
        this.prefsFile = path.join(userDataDir, 'backup.json');
        this.undoFile = path.join(userDataDir, 'backup-undo.json');
        this._timer = null;
        this._watchers = [];
    }

    /* Logical section -> JSON store file (relative to the user data dir).
     * `settings` and `khatmah` are handled specially (secret stripping /
     * renderer dump), so they are not listed here. */
    sectionFiles() {
        return {
            bookmarks: 'library/bookmarks.json',
            readerState: 'reader-state.json',
            searchHistory: 'library/search_history.json',
            quizScores: 'quiz_scores.json',
            coursesUser: 'courses/courses-user.json',
            coursesProgress: 'courses/courses-progress.json',
            customContent: 'custom-content.json',
            hidden: 'hidden.json',
            downloadsManifest: 'downloads_manifest.json',
        };
    }

    /* Logical file dir -> absolute source dir. The same logical names are
     * used on Android, so rukn-files/<name>/ is interchangeable. */
    fileDirs() {
        return {
            books: path.join(this.userDataDir, 'books'),
            audio: path.join(this.userDataDir, 'audio'),
            athan: path.join(this.userDataDir, 'athan'),
            'courses-dl': path.join(this.userDataDir, 'courses', 'downloads'),
        };
    }

    /* Files whose mtime triggers an auto-save (every write-through store). */
    watchedFiles() {
        const out = { 'settings.json': true, 'quiz_scores.json': true, 'downloads_manifest.json': true };
        for (const rel of Object.values(this.sectionFiles())) out[path.basename(rel)] = true;
        return out;
    }

    /* ---------------- prefs ---------------- */

    prefs() {
        try { return fs.readJsonSync(this.prefsFile); } catch (_) { return {}; }
    }

    savePrefs(p) {
        try {
            fs.ensureDirSync(path.dirname(this.prefsFile));
            fs.writeJsonSync(this.prefsFile, p, { spaces: 1 });
        } catch (_) { /* best-effort */ }
    }

    folderAccessible(dir) {
        try {
            fs.accessSync(dir, fs.constants.W_OK);
            return fs.statSync(dir).isDirectory();
        } catch (_) { return false; }
    }

    /* ---------------- errors ---------------- */

    err(code, message) {
        const e = new Error(message || code);
        e.code = code;
        return e;
    }

    /* ---------------- state ---------------- */

    getState() {
        const p = this.prefs();
        return {
            supported: typeof this.pickDirectory === 'function',
            hasFolder: !!p.folder,
            folderName: p.name || '',
            accessOk: p.folder ? this.folderAccessible(p.folder) : false,
            auto: p.auto !== false,
            lastSavedAt: p.lastSavedAt || '',
            lastError: p.lastError || '',
            version: BACKUP_VERSION,
        };
    }

    async pickFolder() {
        if (typeof this.pickDirectory !== 'function') {
            throw this.err('unsupported', 'النسخ الاحتياطي غير متاح على هذا الجهاز');
        }
        const res = await this.pickDirectory();
        if (!res || res.canceled || !res.path) throw this.err('cancelled', 'أُلغي الاختيار');
        const p = this.prefs();
        p.folder = res.path;
        p.name = res.name || path.basename(res.path);
        if (p.auto == null) p.auto = true;
        p.lastError = '';
        this.savePrefs(p);
        return this.getState();
    }

    setAuto(on) {
        const p = this.prefs();
        p.auto = !!on;
        this.savePrefs(p);
        return this.getState();
    }

    forgetFolder() {
        this.savePrefs({ auto: true });
        return this.getState();
    }

    folderReady() {
        const p = this.prefs();
        if (!p.folder) throw this.err('no-folder', 'اختر مجلد الحفظ أولاً');
        if (!this.folderAccessible(p.folder)) {
            throw this.err('no-access', 'لم يعد التطبيق قادراً على الوصول إلى المجلد، اختره من جديد');
        }
        return p;
    }

    /* ---------------- snapshot ---------------- */

    stripSecrets(v) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
        const out = {};
        for (const k of Object.keys(v)) if (!SECRET_RE.test(k)) out[k] = v[k];
        return out;
    }

    readJsonSafe(file) {
        try { return fs.readJsonSync(file); } catch (_) { return undefined; }
    }

    localKeyAllowed(k) {
        if (!k || typeof k !== 'string') return false;
        if (k.indexOf('rukn-') !== 0 && k.indexOf('rukn_') !== 0) return false;
        if (LOCAL_DENY_RE.test(k)) return false;
        return true;
    }

    /* rendererLocal: { key: rawString } collected in the preload. */
    buildSnapshot(rendererLocal = {}) {
        const sections = {};
        const settings = this.readJsonSafe(path.join(this.userDataDir, 'settings.json'));
        if (settings && typeof settings === 'object') sections.settings = this.stripSecrets(settings);
        for (const [name, rel] of Object.entries(this.sectionFiles())) {
            const v = this.readJsonSafe(path.join(this.userDataDir, rel));
            if (v !== undefined) sections[name] = v;
        }
        /* khatmah lives in renderer localStorage on desktop (mirrored to
         * disk only for the background helper) — promote it to a named
         * section so it round-trips with Android. */
        const khatmahRaw = rendererLocal['rukn-khatmah-v1'];
        if (typeof khatmahRaw === 'string') {
            try { sections.khatmah = JSON.parse(khatmahRaw); } catch (_) { /* keep raw out */ }
        }
        const local = {};
        for (const k of Object.keys(rendererLocal || {})) {
            if (k === 'rukn-khatmah-v1') continue;
            if (!this.localKeyAllowed(k)) continue;
            if (typeof rendererLocal[k] === 'string') local[k] = rendererLocal[k];
        }
        return {
            format: BACKUP_FORMAT,
            version: BACKUP_VERSION,
            appVersion: this.appVersion,
            platform: this.platform,
            savedAt: new Date().toISOString(),
            sections,
            local,
            fileDirs: Object.keys(this.fileDirs()),
        };
    }

    parseSnapshot(text) {
        let snap;
        try { snap = JSON.parse(text); } catch (_) { throw this.err('invalid', 'ملف النسخة الاحتياطية تالف'); }
        if (!snap || snap.format !== BACKUP_FORMAT || typeof snap.version !== 'number'
            || !snap.sections || typeof snap.sections !== 'object') {
            throw this.err('invalid', 'هذا الملف ليس نسخة احتياطية من رُكن');
        }
        if (snap.version > BACKUP_VERSION) {
            throw this.err('newer', 'النسخة الاحتياطية من إصدار أحدث من التطبيق، حدّث التطبيق أولاً');
        }
        return snap;
    }

    describe(snap) {
        const known = new Set([...Object.keys(this.sectionFiles()), 'settings', 'khatmah']);
        return {
            version: snap.version,
            appVersion: snap.appVersion || '',
            platform: snap.platform || '',
            savedAt: snap.savedAt || '',
            sections: Object.keys(snap.sections || {}).filter((n) => known.has(n)),
            sameDevice: snap.platform === this.platform,
        };
    }

    /* ---------------- save ---------------- */

    writeSnapshot(folder, snap) {
        fs.ensureDirSync(folder);
        const file = path.join(folder, BACKUP_FILE);
        const tmp = file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(snap), 'utf8');
        fs.renameSync(tmp, file);
    }

    async backupNow(rendererLocal = {}) {
        const p = this.folderReady();
        this.writeSnapshot(p.folder, this.buildSnapshot(rendererLocal));
        const files = this.syncFiles('toFolder');
        const next = this.prefs();
        next.lastSavedAt = new Date().toISOString();
        next.lastError = '';
        this.savePrefs(next);
        return { ok: true, files };
    }

    /* Light auto-save: JSON only (files sync stays on "احفظ الآن"), the
     * same contract as Android. The renderer dump keeps the snapshot
     * complete even when the trigger was a main-process store write. */
    async autoSave(rendererLocal = {}) {
        try {
            const p = this.folderReady();
            this.writeSnapshot(p.folder, this.buildSnapshot(rendererLocal));
            const next = this.prefs();
            next.lastSavedAt = new Date().toISOString();
            next.lastError = '';
            this.savePrefs(next);
            return { ok: true };
        } catch (e) {
            const next = this.prefs();
            next.lastError = (e && e.code) || 'failed';
            this.savePrefs(next);
            return { ok: false, code: (e && e.code) || 'failed' };
        }
    }

    /* Debounced auto-save entry point for store writes (fs.watch) and the
     * renderer localStorage hook. Pulls a fresh renderer dump through the
     * preload so `local` and khatmah stay current. */
    noteChange() {
        const p = this.prefs();
        if (!p.folder || p.auto === false) return;
        if (this._timer) clearTimeout(this._timer);
        this._timer = setTimeout(async () => {
            this._timer = null;
            let dump = {};
            if (typeof this.requestRendererDump === 'function') {
                try { dump = (await this.requestRendererDump()) || {}; } catch (_) { dump = {}; }
            }
            await this.autoSave(dump);
        }, 20000);
        if (this._timer.unref) this._timer.unref();
    }

    /* Watch the write-through stores; any write schedules an auto-save. */
    startWatching() {
        this.stopWatching();
        const names = this.watchedFiles();
        const dirs = new Set([this.userDataDir]);
        for (const rel of Object.values(this.sectionFiles())) {
            dirs.add(path.dirname(path.join(this.userDataDir, rel)));
        }
        for (const dir of dirs) {
            try {
                fs.ensureDirSync(dir);
                const w = fs.watch(dir, (event, filename) => {
                    if (!filename) return;
                    const base = String(filename).replace(/\.tmp$/, '');
                    if (!names[base]) return;
                    if (base === 'backup.json' || base === 'backup-undo.json') return;
                    this.noteChange();
                });
                w.on('error', () => {});
                this._watchers.push(w);
            } catch (_) { /* watch is best-effort */ }
        }
    }

    stopWatching() {
        for (const w of this._watchers) { try { w.close(); } catch (_) {} }
        this._watchers = [];
    }

    /* ---------------- files sync ---------------- */

    walk(dir) {
        const out = [];
        if (!fs.existsSync(dir)) return out;
        const stack = [''];
        while (stack.length) {
            const rel = stack.pop();
            const abs = path.join(dir, rel);
            for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
                const childRel = rel ? path.join(rel, entry.name) : entry.name;
                if (entry.isDirectory()) { stack.push(childRel); continue; }
                if (entry.name.endsWith('.part')) continue;
                let size = 0;
                try { size = fs.statSync(path.join(dir, childRel)).size; } catch (_) { continue; }
                out.push({ rel: childRel, size });
            }
        }
        return out;
    }

    copyDirChanged(src, dst) {
        let copied = 0;
        let skipped = 0;
        for (const f of this.walk(src)) {
            const to = path.join(dst, f.rel);
            let same = false;
            try { same = fs.existsSync(to) && fs.statSync(to).size === f.size; } catch (_) {}
            if (same) { skipped++; continue; }
            try {
                fs.ensureDirSync(path.dirname(to));
                fs.copySync(path.join(src, f.rel), to);
                copied++;
            } catch (e) { this.logger.warn('backup file copy failed', { file: f.rel, error: String(e) }); }
        }
        return { copied, skipped };
    }

    syncFiles(direction, folder) {
        const root = folder || (this.prefs().folder || '');
        let copied = 0;
        let skipped = 0;
        if (!root) return { copied, skipped };
        for (const [name, absDir] of Object.entries(this.fileDirs())) {
            const mirror = path.join(root, FILES_DIR_NAME, name);
            const r = direction === 'toFolder'
                ? this.copyDirChanged(absDir, mirror)
                : this.copyDirChanged(mirror, absDir);
            copied += r.copied;
            skipped += r.skipped;
        }
        return { copied, skipped };
    }

    /* ---------------- inspect / restore ---------------- */

    readSnapshotFromFolder() {
        const p = this.folderReady();
        const file = path.join(p.folder, BACKUP_FILE);
        if (!fs.existsSync(file)) throw this.err('not-found', 'لا توجد نسخة احتياطية من رُكن في هذا المجلد');
        return { snap: this.parseSnapshot(fs.readFileSync(file, 'utf8')), folder: p.folder };
    }

    async inspect() {
        const { snap } = this.readSnapshotFromFolder();
        return this.describe(snap);
    }

    applySections(snap) {
        const applied = [];
        const files = this.sectionFiles();
        for (const name of Object.keys(snap.sections || {})) {
            const value = snap.sections[name];
            if (name === 'settings') {
                if (!value || typeof value !== 'object') continue;
                const current = this.readJsonSafe(path.join(this.userDataDir, 'settings.json')) || {};
                const merged = { ...current, ...this.stripSecrets(value) };
                const file = path.join(this.userDataDir, 'settings.json');
                const tmp = file + '.tmp';
                fs.writeJsonSync(tmp, merged);
                fs.renameSync(tmp, file);
                applied.push(name);
                continue;
            }
            if (name === 'khatmah') { applied.push(name); continue; } // applied via `local` below
            const rel = files[name];
            if (!rel || value === undefined) continue;
            const file = path.join(this.userDataDir, rel);
            const tmp = file + '.tmp';
            fs.ensureDirSync(path.dirname(file));
            fs.writeJsonSync(tmp, value);
            fs.renameSync(tmp, file);
            applied.push(name);
        }
        return applied;
    }

    async restore(rendererLocal = {}) {
        const { snap, folder } = this.readSnapshotFromFolder();
        /* Keep what is being replaced so a bad restore can be undone by hand. */
        try {
            fs.ensureDirSync(path.dirname(this.undoFile));
            const tmp = this.undoFile + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(this.buildSnapshot(rendererLocal)), 'utf8');
            fs.renameSync(tmp, this.undoFile);
        } catch (_) { /* best-effort */ }

        const applied = this.applySections(snap);

        /* Renderer-local keys apply between desktops (same key shapes on
         * linux/win32/darwin); an Android `local` block never applies here. */
        const local = {};
        if (DESKTOP_PLATFORMS.includes(snap.platform)) {
            for (const k of Object.keys(snap.local || {})) {
                if (!this.localKeyAllowed(k)) continue;
                if (typeof snap.local[k] === 'string') local[k] = snap.local[k];
            }
        }
        if (snap.sections && snap.sections.khatmah !== undefined) {
            try { local['rukn-khatmah-v1'] = JSON.stringify(snap.sections.khatmah); } catch (_) {}
        }

        let files = { copied: 0, skipped: 0 };
        if (snap.platform === this.platform) {
            try { files = this.syncFiles('fromFolder', folder); }
            catch (e) { files = { copied: 0, skipped: 0, error: String(e && e.message || e) }; }
        }

        if (typeof this.onRestored === 'function') {
            try { this.onRestored(); } catch (e) { this.logger.warn('backup onRestored failed', { error: String(e) }); }
        }
        return { ok: true, sections: applied, files, local };
    }
}

export default BackupService;
