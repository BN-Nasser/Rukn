/* Typed-ish bridge over window.rukn (exposed by preload.js) */

const api = () => window.rukn;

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

/* Never throw synchronously when the bridge is absent (plain web):
 * callers chain .then/.catch, so a sync throw blanks the page
 * instead of landing in their honest error state. */
export const data = (name) => {
    try { return Promise.resolve(api().data(name)); }
    catch (e) { return Promise.reject(e); }
};
export const calendar = () => api().calendar();
export const prayer = () => api().prayer();
export const prayerMonth = (year, month) => api().prayerMonth(year, month);
export const network = () => api().network();
export const version = () => api().version();

const audioApi = () => (api() && api().audio) || {};
const audioCall = (name, fallback) => (opts) => {
    const fn = audioApi()[name];
    return fn ? fn(opts) : Promise.resolve(fallback);
};
export const audio = {
    resolve: (opts) => api().audio.resolve(opts),
    local: (opts) => api().audio.local(opts),
    download: (opts) => api().audio.download(opts),
    onProgress: (cb) => api().audio.onProgress(cb),
    localList: (opts) => api().audio.localList(opts),
    remove: (opts) => api().audio.remove(opts),
    removeSurah: audioCall('removeSurah', true),
    cancel: audioCall('cancel', true),
    probe: audioCall('probe', { bytes: 0, known: 0, total: 0 }),
    storage: audioCall('storage', { totalBytes: 0, reciters: [] }),
    ayahResolve: audioCall('ayahResolve', { url: null, source: 'missing', local: false }),
    ayahDownload: (opts) => (audioApi().ayahDownload
        ? audioApi().ayahDownload(opts)
        : Promise.reject(new Error('تنزيل الآيات غير متاح على هذا الجهاز'))),
    ayahList: audioCall('ayahList', { files: [], bytes: 0, count: 0 }),
    ayahRemove: audioCall('ayahRemove', true),
};

const packagesApi = () => (api() && api().packages) || {};
export const packages = {
    list: () => (packagesApi().list ? packagesApi().list() : Promise.resolve({ packages: [], totalBytes: 0 })),
    download: (opts) => (packagesApi().download
        ? packagesApi().download(opts)
        : Promise.reject(new Error('تنزيل الحزم غير متاح على هذا الجهاز'))),
    read: (opts) => (packagesApi().read ? packagesApi().read(opts) : Promise.resolve(null)),
    remove: (opts) => (packagesApi().remove ? packagesApi().remove(opts) : Promise.resolve(true)),
    onProgress: (cb) => (packagesApi().onProgress ? packagesApi().onProgress(cb) : () => {}),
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
    state: () => (api().updates.state ? api().updates.state() : Promise.resolve(null)),
    download: (kind) => api().updates.download(kind),
    cancel: () => api().updates.cancel(),
    install: () => api().updates.install(),
    dismiss: (version) => api().updates.dismiss(version),
    remind: () => (api().updates.remind ? api().updates.remind() : Promise.resolve(true)),
    onAvailable: (cb) => api().updates.onAvailable(cb),
    onProgress: (cb) => (api().updates.onProgress ? api().updates.onProgress(cb) : () => {}),
    onDownloaded: (cb) => (api().updates.onDownloaded ? api().updates.onDownloaded(cb) : () => {}),
};

export const coursesImport = {
    available: () => Boolean(api() && api().courses && api().courses.fetchText),
    fetchText: (payload) => api().courses.fetchText(payload),
};

/* Course downloads are desktop-only (Tuneget sidecar). On mobile/web the
 * bridge has no downloads: resolve honestly instead of throwing sync and
 * blanking the whole app when CoursesPage mounts. */
const downloadsApi = () => (api() && api().downloads) || null;
const noDownloads = () => Promise.reject(new Error('التنزيلات متاحة في نسخة سطح المكتب'));
export const downloads = {
    available: () => Boolean(downloadsApi()),
    list: () => (downloadsApi() ? downloadsApi().list() : Promise.resolve({ jobs: [], index: {}, folder: null, usage: { bytes: 0, count: 0 }, engine: { available: false } })),
    info: (url) => (downloadsApi() ? downloadsApi().info(url) : noDownloads()),
    enqueue: (items, opts) => (downloadsApi() ? downloadsApi().enqueue(items, opts) : noDownloads()),
    pause: (id) => (downloadsApi() ? downloadsApi().pause(id) : noDownloads()),
    resume: (id) => (downloadsApi() ? downloadsApi().resume(id) : noDownloads()),
    cancel: (id) => (downloadsApi() ? downloadsApi().cancel(id) : noDownloads()),
    retry: (id) => (downloadsApi() ? downloadsApi().retry(id) : noDownloads()),
    remove: (id, opts) => (downloadsApi() ? downloadsApi().remove(id, opts) : noDownloads()),
    clearFinished: () => (downloadsApi() ? downloadsApi().clearFinished() : noDownloads()),
    chooseFolder: () => (downloadsApi() ? downloadsApi().chooseFolder() : Promise.resolve({ canceled: true })),
    openFolder: () => (downloadsApi() ? downloadsApi().openFolder() : noDownloads()),
    reveal: (file) => (downloadsApi() ? downloadsApi().reveal(file) : noDownloads()),
    onChanged: (cb) => (downloadsApi() ? downloadsApi().onChanged(cb) : () => {}),
};

/* Desktop widgets (Stage 4). On mobile there is no window bridge:
 * every call resolves to an honest empty result and the studio says
 * placing happens on the home screen (Android providers not built). */
const widgetApi = () => (api() && api().widgets) || null;
export const widgets = {
    available: () => Boolean(widgetApi()),
    list: () => (widgetApi() ? widgetApi().list() : Promise.resolve({ instances: [], openIds: [], restoreOnLaunch: false })),
    create: (widgetId, patch) => (widgetApi() ? widgetApi().create(widgetId, patch) : Promise.resolve(null)),
    open: (id) => (widgetApi() ? widgetApi().open(id) : Promise.resolve(false)),
    close: (id) => (widgetApi() ? widgetApi().close(id) : Promise.resolve(false)),
    minimize: (id) => (widgetApi() ? widgetApi().minimize(id) : Promise.resolve(false)),
    remove: (id) => (widgetApi() ? widgetApi().remove(id) : Promise.resolve(false)),
    update: (id, patch) => (widgetApi() ? widgetApi().update(id, patch) : Promise.resolve(null)),
    get: (id) => (widgetApi() ? widgetApi().get(id) : Promise.resolve(null)),
    restore: () => (widgetApi() ? widgetApi().restore() : Promise.resolve([])),
    setRestoreOnLaunch: (on) => (widgetApi() ? widgetApi().setRestoreOnLaunch(on) : Promise.resolve(null)),
    tap: (route) => (widgetApi() ? widgetApi().tap(route) : Promise.resolve(false)),
    openStudio: () => (widgetApi() ? widgetApi().openStudio() : Promise.resolve(false)),
    onChanged: (cb) => (widgetApi() ? widgetApi().onChanged(cb) : () => {}),
    onInstanceChanged: (cb) => (widgetApi() ? widgetApi().onInstanceChanged(cb) : () => {}),
};

/* Backup folder (Stage 5 §5.1): desktop writes the file; on mobile
 * there is no folder bridge yet — calls resolve honestly and the UI
 * says so instead of pretending. */
const backupApi = () => (api() && api().backup) || null;
export const backup = {
    available: () => Boolean(backupApi()),
    status: () => (backupApi() ? backupApi().status() : Promise.resolve({ folder: '', exists: false, savedAt: null, prevExists: false, unavailable: true })),
    chooseFolder: () => (backupApi() ? backupApi().chooseFolder() : Promise.resolve({ canceled: true, unavailable: true })),
    save: (payload) => (backupApi() ? backupApi().save(payload) : Promise.reject(new Error('backup unavailable on this device'))),
    restore: () => (backupApi() ? backupApi().restore() : Promise.reject(new Error('backup unavailable on this device'))),
};

/* QCF V2 mushaf pack (desktop): Quran Foundation page fonts the user
 * downloads into userData from Settings «مصحف QCF». On mobile there is
 * no pack bridge yet — status resolves honestly as unavailable and
 * the reader stays on the bundled DigitalKhatt Madina. */
const qcfApi = () => (api() && api().qcf) || null;
export const qcf = {
    available: () => Boolean(qcfApi()),
    status: () => (qcfApi() ? qcfApi().status()
        : Promise.resolve({ unavailable: true, complete: false, presentFiles: 0, totalFiles: 605, bytes: 0, codeV2: { present: false, pages: 0 } })),
    download: () => (qcfApi() ? qcfApi().download() : Promise.reject(new Error('qcf pack unavailable on this device'))),
    cancel: () => (qcfApi() ? qcfApi().cancel() : Promise.resolve(null)),
    remove: () => (qcfApi() ? qcfApi().remove() : Promise.reject(new Error('qcf pack unavailable on this device'))),
    pageData: (page) => (qcfApi() ? qcfApi().pageData(page) : Promise.resolve(null)),
    onProgress: (cb) => (qcfApi() ? qcfApi().onProgress(cb) : () => {}),
};

/* Free sync desktop plumbing; absent on mobile/web (deep-link /
 * redirect flows live in sync-client.js). */
const syncApi = () => (api() && api().sync) || null;
export const sync = {
    available: () => Boolean(syncApi()),
    oauth: (urlTemplate) => syncApi().oauth(urlTemplate),
    sessionGet: () => syncApi().sessionGet(),
    sessionSet: (session) => syncApi().sessionSet(session),
    vaultGet: (name) => syncApi().vaultGet(name),
    vaultSet: (name, session) => syncApi().vaultSet(name, session),
};

/* User books (desktop store). On mobile/web there is no file store
 * yet: available() is false and books-store falls back to metadata +
 * inline TXT in localStorage, honestly labelled in the UI. */
const booksApi = () => (api() && api().books) || null;
export const books = {
    available: () => Boolean(booksApi()),
    list: () => booksApi().list(),
    upsert: (record) => booksApi().upsert(record),
    remove: (id) => booksApi().remove(id),
    pick: () => booksApi().pick(),
    importFile: (opts) => booksApi().importFile(opts),
    write: (opts) => booksApi().write(opts),
    bytes: (id) => booksApi().bytes(id),
    text: (id) => booksApi().text(id),
    foldersList: () => booksApi().foldersList(),
    folderUpsert: (folder) => booksApi().folderUpsert(folder),
    folderRemove: (id) => booksApi().folderRemove(id),
};

export const copyText = (text) => api().copyText(text);
export const openExternal = (url) => api().openExternal(url);
export const downloadFile = (opts) => api().downloadFile(opts);
export const openFile = (filePath) => api().openFile(filePath);
export const saveFileDialog = (opts) => api().saveFileDialog(opts);

/* Safe remote URL: upgrade known-insecure http hosts, fallback handled by <audio> */
export const safeMedia = (url) => String(url || '').replace(/^http:\/\//i, 'https://');

/* Player <-> system tray (desktop). On mobile/web these resolve
 * quietly: no tray exists there and playback stays in-app. */
const playerApi = () => (api() && api().player) || null;
export const player = {
    available: () => Boolean(playerApi()),
    state: (state) => (playerApi() ? playerApi().state(state) : Promise.resolve(false)),
    onCommand: (cb) => (playerApi() ? playerApi().onCommand(cb) : () => {}),
};

/* Recitation local files (desktop picker/stat/copy). Mobile/web have
 * no file-path bridge yet: available() is false and the UI says so. */
const recitationApi = () => (api() && api().recitation) || null;
export const recitation = {
    available: () => Boolean(recitationApi()),
    pickFiles: () => (recitationApi() ? recitationApi().pickFiles() : Promise.resolve({ canceled: true, files: [] })),
    pickFolder: () => (recitationApi() ? recitationApi().pickFolder() : Promise.resolve({ canceled: true, files: [] })),
    stat: (paths) => (recitationApi() ? recitationApi().stat(paths) : Promise.resolve([])),
    copyIntoLibrary: (paths) => (recitationApi()
        ? recitationApi().copyIntoLibrary(paths)
        : Promise.reject(new Error('نسخ الملفات متاح في نسخة سطح المكتب'))),
};
