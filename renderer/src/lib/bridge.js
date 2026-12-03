/* Typed-ish bridge over window.altaqwaa (exposed by preload.js) */

const api = () => window.altaqwaa;

export const app = {
    version: () => api().app.version(),
    path: () => api().app.path(),
};

export const search = (q, opts = {}) => api().search(q, opts);
export const searchHistory = () => api().searchHistory();
export const clearSearchHistory = () => api().clearSearchHistory();

export const library = {
    status: () => api().library.status(),
    item: (id) => api().library.item(id),
    list: (opts) => api().library.list(opts),
    all: (type) => api().library.all(type),
    categories: (type) => api().library.categories(type),
    authors: (type) => api().library.authors(type),
    related: (id) => api().library.related(id),
};

export const bookmarks = {
    toggle: (id) => api().bookmarks.toggle(id),
    get: () => api().bookmarks.get(),
    list: () => api().bookmarks.list(),
};

export const quiz = {
    topics: () => api().quiz.topics(),
    questions: (opts) => api().quiz.questions(opts),
    save: (opts) => api().quiz.save(opts),
};

export const settings = {
    get: () => api().settings.get(),
    set: (key, value) => api().settings.set(key, value),
    reset: () => api().settings.reset(),
};

export const data = (name) => api().data(name);
export const calendar = () => api().calendar();
export const prayer = () => api().prayer();
export const network = () => api().network();
export const version = () => api().version();

export const audio = {
    resolve: (opts) => api().audio.resolve(opts),
    local: (opts) => api().audio.local(opts),
    download: (opts) => api().audio.download(opts),
    onProgress: (cb) => api().audio.onProgress(cb),
    localList: (opts) => api().audio.localList(opts),
    remove: (opts) => api().audio.remove(opts),
};

export const win = {
    minimize: () => api().win.minimize(),
    toggleMaximize: () => api().win.toggleMaximize(),
    close: () => api().win.close(),
    theme: (dark) => api().win.theme(dark),
    /* Rukn 1.1.2: true fullscreen; falls back gracefully when the bridge
     * is absent (e.g. plain browser dev) — callers catch and use CSS. */
    setFullscreen: (on) => api().win.setFullscreen(on),
    toggleFullscreen: () => api().win.toggleFullscreen(),
    isFullscreen: () => api().win.isFullscreen(),
    onFullscreenChange: (cb) => api().win.onFullscreenChange(cb),
};

export const notify = {
    on: (cb) => api().notify.on(cb),
    test: () => api().notify.test(),
};

/* Rukn 1.1.6: user-added adhkar & du'as */
export const customContent = {
    list: () => api().customContent.list(),
    add: (item) => api().customContent.add(item),
    update: (id, patch) => api().customContent.update(id, patch),
    remove: (id) => api().customContent.remove(id),
};

/* Rukn 1.1.8: books (user files + on-demand downloads) */
export const books = {
    pickPdf: () => api().books.pickPdf(),
    pickCover: () => api().books.pickCover(),
    add: (input) => api().books.add(input),
    download: (book) => api().books.download(book),
    downloadMany: (bookList) => api().books.downloadMany(bookList),
    seed: () => api().books.seed(),
    state: () => api().books.state(),
    exportShare: (opts) => api().books.exportShare(opts),
    onDownloadProgress: (cb) => api().books.onDownloadProgress(cb),
};

/* Rukn 1.1.16: Google Drive for owner-uploaded books — the owner
 * uploads to his Drive (public), everyone else downloads from it. */
export const drive = {
    status: () => api().drive.status(),
    connect: (clientId) => api().drive.connect(clientId),
    disconnect: () => api().drive.disconnect(),
    manifest: (bundledFileId) => api().drive.manifest(bundledFileId || ''),
    pickFile: () => api().drive.pickFile(),
    uploadBook: (input) => api().drive.uploadBook(input),
    downloadBook: (input) => api().drive.downloadBook(input),
    openDownloaded: (input) => api().drive.openDownloaded(input),
};

/* Rukn 1.1.10: hide/unhide (NO-DELETE RULE) */
export const hidden = {
    get: () => api().hidden.get(),
    hide: (scope, key) => api().hidden.hide(scope, key),
    unhide: (scope, key) => api().hidden.unhide(scope, key),
};

/* Rukn 1.1.10: courses (playback + optional downloads) */
export const courses = {
    ytdlpStatus: () => api().courses.ytdlpStatus(),
    stream: (opts) => api().courses.stream(opts),
    verifyPlaylist: (url) => api().courses.verifyPlaylist(url),
    state: () => api().courses.state(),
    download: (opts) => api().courses.download(opts),
    downloadMany: (opts) => api().courses.downloadMany(opts),
    userGet: () => api().courses.userGet(),
    userAddPerson: (opts) => api().courses.userAddPerson(opts),
    userAddCourse: (opts) => api().courses.userAddCourse(opts),
    progressGet: () => api().courses.progressGet(),
    progressSet: (key, watched) => api().courses.progressSet(key, watched),
    /* Rukn 1.1.11: background audio — report playback state to main
     * (tray menu + close-to-tray) and receive tray controls. */
    audioState: (state) => api().courses.audioState(state),
    onAudioControl: (cb) => api().courses.onAudioControl(cb),
    onDownloadProgress: (cb) => api().courses.onDownloadProgress(cb),
    /* Rukn 1.1.13: premium download manager + diagnostics + updates. */
    downloadsSnapshot: () => api().courses.downloadsSnapshot(),
    downloadsEnqueue: (opts) => api().courses.downloadsEnqueue(opts),
    downloadsPause: (id) => api().courses.downloadsPause(id),
    downloadsResume: (id) => api().courses.downloadsResume(id),
    downloadsCancel: (id) => api().courses.downloadsCancel(id),
    downloadsRetry: (id) => api().courses.downloadsRetry(id),
    downloadsClearFinished: () => api().courses.downloadsClearFinished(),
    onDownloadsUpdate: (cb) => api().courses.onDownloadsUpdate(cb),
    diagnosticsRun: () => api().courses.diagnosticsRun(),
    ytdlpUpdateCheck: () => api().courses.ytdlpUpdateCheck(),
    ytdlpUpdate: () => api().courses.ytdlpUpdate(),
};

/* Rukn 1.1.8: durable reader state (write-through to disk) */
export const readerState = {
    get: (docId) => api().readerState.get(docId),
    setPage: (docId, page) => api().readerState.setPage(docId, page),
    setBookmark: (docId, page) => api().readerState.setBookmark(docId, page),
    addHighlight: (docId, highlight) => api().readerState.addHighlight(docId, highlight),
    removeHighlight: (docId, highlightId) => api().readerState.removeHighlight(docId, highlightId),
};

/* Rukn 1.1.6: periodic pop-up notifications */
export const popup = {
    test: () => api().popup.test(),
};

/* Rukn 1.1.13: background notifications (closed-app adhan + wird) */
export const background = {
    status: () => api().background.status(),
    test: () => api().background.test(),
};

/* Rukn 1.1.13: mirror the khatmah plan to disk for the wird reminder */
export const khatmah = {
    mirror: (plan) => api().khatmah.mirror(plan || null),
};

export const navigateBus = {
    on: (cb) => api().navigate.on(cb),
};

export const athan = {
    list: () => api().athan.list(),
    import: () => api().athan.import(),
    remove: (id) => api().athan.remove(id),
};

export const updates = {
    check: () => api().updates.check(),
    dismiss: (version) => api().updates.dismiss(version),
    /* Rukn 1.1.13: "لاحقاً" (snooze 24h), startup snooze gate, and
     * "حدّث الآن" (visible-terminal interactive update). */
    dismissLater: (version) => api().updates.dismissLater(version),
    shouldShow: (version) => api().updates.shouldShow(version),
    updateNow: (opts) => api().updates.updateNow(opts),
    download: (opts) => api().updates.download(opts),
    openDownloaded: (filePath) => api().updates.openDownloaded(filePath),
    visiblePlan: (opts) => api().updates.visiblePlan(opts),
    runVisible: (opts) => api().updates.runVisible(opts),
    onAvailable: (cb) => api().updates.onAvailable(cb),
    onDownloadProgress: (cb) => api().updates.onDownloadProgress(cb),
};

/* Rukn 1.1.13: official website. */
export const WEBSITE_URL = 'https://rukn-monasser.vercel.app/';
export const website = {
    open: (url) => api().website.open(url || WEBSITE_URL),
    repair: () => api().website.repair(),
};

/* Rukn 1.1.13: renderer-side hardening of every in-app external link.
 * Only http(s) URLs with no embedded credentials pass through to main;
 * anything else resolves to false (the same falsy shape the main
 * `openExternal` channel already returns for non-http URLs) instead of
 * reaching the OS. Mirrors validateExternalUrl() in
 * electron/services/update-terminal.mjs — keep the two in sync. */
export function isSafeExternalUrl(raw) {
    const s = typeof raw === 'string' ? raw.trim() : '';
    if (!s || s.length > 2048) return false;
    let u;
    try { u = new URL(s); } catch (_) { return false; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    return Boolean(u.hostname);
}

export const openExternal = (url) => {
    if (!isSafeExternalUrl(url)) return Promise.resolve(false);
    return api().openExternal(url);
};

/* Rukn 1.1.16: Google sign-in — main opens the system browser with the
 * Google account picker (PKCE + loopback) and returns the Supabase
 * session { accessToken, refreshToken, user }. `config` is the bundled
 * Supabase config (public URL + anon key) from loadSyncConfig(). */
export const auth = {
    signInWithGoogle: (config) => api().auth.signInWithGoogle(config || {}),
};

/* Rukn 1.1.5: desktop prayer mini widget.
 * Rukn 1.1.17: many widgets — open({ templateId, type }) opens that
 * template in its own small window; push(data) sends the latest data
 * to the Android home-screen widget (no-op on desktop). */
export const widget = {
    open: (opts) => api().widget.open(opts || {}),
    close: () => api().widget.close(),
    push: (data) => (api().widget.push ? api().widget.push(data || {}) : Promise.resolve({ updated: false, reason: 'desktop' })),
};

/* Rukn 1.1.5: OS location settings panel */
export const system = {
    openLocationSettings: () => api().system.openLocationSettings(),
};

/* Rukn 1.1.22: persistent next-prayer alert + auto-silent (Android only;
 * the desktop preload has no prayerTools, so every call is a safe no-op). */
export const prayerTools = {
    syncAlert: (opts) => (api().prayerTools ? api().prayerTools.syncAlert(opts || {}) : Promise.resolve({ ok: false, reason: 'desktop' })),
    syncAutoSilent: (opts) => (api().prayerTools ? api().prayerTools.syncAutoSilent(opts || {}) : Promise.resolve({ ok: false, reason: 'desktop' })),
    hasDndAccess: () => (api().prayerTools ? api().prayerTools.hasDndAccess() : Promise.resolve({ granted: true })),
    requestDndAccess: () => (api().prayerTools ? api().prayerTools.requestDndAccess() : Promise.resolve({ ok: false })),
};
export const downloadFile = (opts) => api().downloadFile(opts);
export const openFile = (filePath) => api().openFile(filePath);
export const saveFileDialog = (opts) => api().saveFileDialog(opts);

/* Safe remote URL: upgrade known-insecure http hosts, fallback handled by <audio> */
export const safeMedia = (url) => String(url || '').replace(/^http:\/\//i, 'https://');

/* Rukn 1.1.13: system tray + background running */
export const tray = {
    show: () => api().tray.show(),
    hide: () => api().tray.hide(),
    quit: () => api().tray.quit(),
    prayerToday: () => api().tray.prayerToday(),
    applyAutostart: () => api().tray.applyAutostart(),
};

/* Rukn 1.1.13: daily wird reminder — report the khatmah plan's
 * reminder to the main process so it fires from the tray even when
 * the window is closed. State: { enabled, time ('HH:MM'), doneToday,
 * date ('YYYY-MM-DD') }. */
export const wird = {
    reportReminder: (state) => api().wird.reportReminder(state || {}),
    getReminder: () => api().wird.getReminder(),
};

