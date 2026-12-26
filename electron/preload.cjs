/* Preload (CJS: required by sandboxed renderers — the strongest isolation).
 * Exposes a narrow, validated `window.rukn` API via contextBridge. */

const { contextBridge, ipcRenderer } = require('electron');

/* Apply the saved theme to <html> before the page's first paint so the
 * startup never flashes between themes (looks like a web page otherwise). */
try {
    const theme = ipcRenderer.sendSync('settings:dark');
    const names = ['charcoal-amber', 'navy-champagne', 'ivory-mushaf', 'burgundy-rose', 'royal-indigo', 'desert-terracotta', 'gold-dark', 'dark', 'light', 'emerald', 'midnight', 'teal', 'rose', 'sand'];
    if (document.documentElement) {
        document.documentElement.dataset.theme = names.includes(theme) ? theme : 'charcoal-amber';
    }
} catch (_) { /* index.html already defaults to charcoal-amber */ }

contextBridge.exposeInMainWorld('rukn', {
    /* app info */
    app: {
        version: () => ipcRenderer.invoke('app:version'),
        path: () => ipcRenderer.invoke('app:path'),
    },

    /* search */
    search: (q, opts = {}) => ipcRenderer.invoke('search:query', { q, ...opts }),
    searchHistory: () => ipcRenderer.invoke('search:history'),
    clearSearchHistory: () => ipcRenderer.invoke('search:history:clear'),

    /* library */
    library: {
        status: () => ipcRenderer.invoke('library:status'),
        item: (id) => ipcRenderer.invoke('library:item', id),
        list: (opts) => ipcRenderer.invoke('library:list', opts),
        all: (type) => ipcRenderer.invoke('library:all', type),
        categories: (type) => ipcRenderer.invoke('library:categories', type),
        authors: (type) => ipcRenderer.invoke('library:authors', type),
        related: (id) => ipcRenderer.invoke('library:related', id),
    },

    /* bookmarks */
    bookmarks: {
        toggle: (id) => ipcRenderer.invoke('bookmarks:toggle', id),
        get: () => ipcRenderer.invoke('bookmarks:get'),
        list: () => ipcRenderer.invoke('bookmarks:list'),
    },

    /* quiz */
    quiz: {
        topics: () => ipcRenderer.invoke('quiz:topics'),
        questions: (opts) => ipcRenderer.invoke('quiz:questions', opts),
        save: (opts) => ipcRenderer.invoke('quiz:save', opts),
    },

    /* settings */
    settings: {
        get: () => ipcRenderer.invoke('settings:get'),
        set: (key, value) => ipcRenderer.invoke('settings:set', { key, value }),
        reset: () => ipcRenderer.invoke('settings:reset'),
    },

    /* static data */
    data: (name) => ipcRenderer.invoke('data:read', name),

    /* calendar / prayer / network */
    calendar: () => ipcRenderer.invoke('calendar:today'),
    prayer: () => ipcRenderer.invoke('prayer:times'),
    prayerMonth: (year, month) => ipcRenderer.invoke('prayer:month', { year, month }),
    network: () => ipcRenderer.invoke('network:status'),

    /* audio (hybrid online/local) */
    audio: {
        resolve: (opts) => ipcRenderer.invoke('audio:resolve', opts),
        local: (opts) => ipcRenderer.invoke('audio:local', opts),
        download: (opts) => ipcRenderer.invoke('audio:download', opts),
        onProgress: (cb) => {
            const handler = (_e, p) => cb(p);
            ipcRenderer.on('audio:progress', handler);
            return () => ipcRenderer.removeListener('audio:progress', handler);
        },
        localList: (opts) => ipcRenderer.invoke('audio:localList', opts),
        remove: (opts) => ipcRenderer.invoke('audio:remove', opts),
        removeSurah: (opts) => ipcRenderer.invoke('audio:removeSurah', opts),
        cancel: () => ipcRenderer.invoke('audio:cancel'),
        probe: (opts) => ipcRenderer.invoke('audio:probe', opts),
        storage: () => ipcRenderer.invoke('audio:storage'),
        ayahResolve: (opts) => ipcRenderer.invoke('audio:ayahResolve', opts),
        ayahDownload: (opts) => ipcRenderer.invoke('audio:ayahDownload', opts),
        ayahList: (opts) => ipcRenderer.invoke('audio:ayahList', opts),
        ayahRemove: (opts) => ipcRenderer.invoke('audio:ayahRemove', opts),
    },
    packages: {
        list: () => ipcRenderer.invoke('packages:list'),
        download: (opts) => ipcRenderer.invoke('packages:download', opts),
        read: (opts) => ipcRenderer.invoke('packages:read', opts),
        remove: (opts) => ipcRenderer.invoke('packages:remove', opts),
        onProgress: (cb) => {
            const handler = (_e, p) => cb(p);
            ipcRenderer.on('packages:progress', handler);
            return () => ipcRenderer.removeListener('packages:progress', handler);
        },
    },

    /* window controls */
    win: {
        minimize: () => ipcRenderer.send('minimize'),
        toggleMaximize: () => ipcRenderer.send('minimizable'),
        close: () => ipcRenderer.send('closed'),
        theme: (dark) => ipcRenderer.invoke('window:theme', dark),
        /* Rukn 1.1.2: true fullscreen (Electron BrowserWindow, Windows + Linux) */
        setFullscreen: (on) => ipcRenderer.invoke('window:fullscreen:set', Boolean(on)),
        toggleFullscreen: () => ipcRenderer.invoke('window:fullscreen:toggle'),
        isFullscreen: () => ipcRenderer.invoke('window:fullscreen:get'),
        onFullscreenChange: (cb) => {
            const handler = (_e, on) => cb(Boolean(on));
            ipcRenderer.on('window:fullscreen-changed', handler);
            return () => ipcRenderer.removeListener('window:fullscreen-changed', handler);
        },
    },

    /* in-app notifications (adhan / adhkar alerts from the main process) */
    notify: {
        on: (cb) => {
            const handler = (_e, payload) => cb(payload);
            ipcRenderer.on('notify:event', handler);
            return () => ipcRenderer.removeListener('notify:event', handler);
        },
        test: () => ipcRenderer.invoke('notify:test'),
    },

    /* when the user clicks a system notification -> navigate the app */
    navigate: {
        on: (cb) => {
            const handler = (_e, route) => cb(route);
            ipcRenderer.on('navigate', handler);
            return () => ipcRenderer.removeListener('navigate', handler);
        },
    },

    /* adhan sounds (bundled + custom imports) */
    athan: {
        list: () => ipcRenderer.invoke('athan:list'),
        import: () => ipcRenderer.invoke('athan:import'),
        remove: (id) => ipcRenderer.invoke('athan:remove', id),
    },

    /* updates (GitHub releases) */
    updates: {
        check: () => ipcRenderer.invoke('updates:check'),
        state: () => ipcRenderer.invoke('updates:state'),
        download: (kind) => ipcRenderer.invoke('updates:download', kind),
        cancel: () => ipcRenderer.invoke('updates:cancel'),
        install: () => ipcRenderer.invoke('updates:install'),
        dismiss: (version) => ipcRenderer.invoke('updates:dismiss', version),
        remind: () => ipcRenderer.invoke('updates:remind'),
        onAvailable: (cb) => {
            const handler = (_e, payload) => cb(payload);
            ipcRenderer.on('updates:available', handler);
            return () => ipcRenderer.removeListener('updates:available', handler);
        },
        onProgress: (cb) => {
            const handler = (_e, payload) => cb(payload);
            ipcRenderer.on('updates:progress', handler);
            return () => ipcRenderer.removeListener('updates:progress', handler);
        },
        onDownloaded: (cb) => {
            const handler = (_e, payload) => cb(payload);
            ipcRenderer.on('updates:downloaded', handler);
            return () => ipcRenderer.removeListener('updates:downloaded', handler);
        },
    },

    /* course import metadata fetch (YouTube allowlist, main process) */
    courses: {
        fetchText: (payload) => ipcRenderer.invoke('courses:fetchText', payload),
    },
    /* course downloads (Tuneget engine sidecar) */
    downloads: {
        list: () => ipcRenderer.invoke('downloads:list'),
        info: (url) => ipcRenderer.invoke('downloads:info', url),
        enqueue: (items, opts) => ipcRenderer.invoke('downloads:enqueue', { items, opts }),
        pause: (id) => ipcRenderer.invoke('downloads:pause', id),
        resume: (id) => ipcRenderer.invoke('downloads:resume', id),
        cancel: (id) => ipcRenderer.invoke('downloads:cancel', id),
        retry: (id) => ipcRenderer.invoke('downloads:retry', id),
        remove: (id, opts) => ipcRenderer.invoke('downloads:remove', { id, ...(opts || {}) }),
        clearFinished: () => ipcRenderer.invoke('downloads:clearFinished'),
        chooseFolder: () => ipcRenderer.invoke('downloads:chooseFolder'),
        openFolder: () => ipcRenderer.invoke('downloads:openFolder'),
        reveal: (file) => ipcRenderer.invoke('downloads:reveal', file),
        onChanged: (cb) => {
            const handler = (_e, snap) => cb(snap);
            ipcRenderer.on('downloads:changed', handler);
            return () => ipcRenderer.removeListener('downloads:changed', handler);
        },
    },

    /* desktop widgets (Stage 4): per-instance floating windows */
    widgets: {
        list: () => ipcRenderer.invoke('widgets:list'),
        create: (widgetId, patch) => ipcRenderer.invoke('widgets:create', { widgetId, patch }),
        open: (id) => ipcRenderer.invoke('widgets:open', id),
        close: (id) => ipcRenderer.invoke('widgets:close', id),
        minimize: (id) => ipcRenderer.invoke('widgets:minimize', id),
        remove: (id) => ipcRenderer.invoke('widgets:remove', id),
        update: (id, patch) => ipcRenderer.invoke('widgets:update', { id, patch }),
        get: (id) => ipcRenderer.invoke('widgets:get', id),
        restore: () => ipcRenderer.invoke('widgets:restore'),
        setRestoreOnLaunch: (on) => ipcRenderer.invoke('widgets:setRestoreOnLaunch', Boolean(on)),
        tap: (route) => ipcRenderer.invoke('widgets:tap', route),
        openStudio: () => ipcRenderer.invoke('widgets:openStudio'),
        onChanged: (cb) => {
            const handler = (_e, snap) => cb(snap);
            ipcRenderer.on('widgets:changed', handler);
            return () => ipcRenderer.removeListener('widgets:changed', handler);
        },
        onInstanceChanged: (cb) => {
            const handler = (_e, inst) => cb(inst);
            ipcRenderer.on('widgets:instance-changed', handler);
            return () => ipcRenderer.removeListener('widgets:instance-changed', handler);
        },
    },

    /* backup folder (Stage 5 §5.1) */
    backup: {
        status: () => ipcRenderer.invoke('backup:status'),
        chooseFolder: () => ipcRenderer.invoke('backup:chooseFolder'),
        save: (payload) => ipcRenderer.invoke('backup:save', payload),
        restore: () => ipcRenderer.invoke('backup:restore'),
    },

    /* QCF V2 mushaf pack (Quran Foundation fonts, userData only) */
    qcf: {
        status: () => ipcRenderer.invoke('qcf:status'),
        download: () => ipcRenderer.invoke('qcf:download'),
        cancel: () => ipcRenderer.invoke('qcf:cancel'),
        remove: () => ipcRenderer.invoke('qcf:remove'),
        pageData: (page) => ipcRenderer.invoke('qcf:pageData', page),
        onProgress: (cb) => {
            const handler = (_e, p) => cb(p);
            ipcRenderer.on('qcf:progress', handler);
            return () => ipcRenderer.removeListener('qcf:progress', handler);
        },
    },

    /* user books: local store + native file picker (main process) */
    books: {
        list: () => ipcRenderer.invoke('books:list'),
        upsert: (record) => ipcRenderer.invoke('books:upsert', record),
        remove: (id) => ipcRenderer.invoke('books:remove', id),
        pick: () => ipcRenderer.invoke('books:pick'),
        importFile: (opts) => ipcRenderer.invoke('books:import', opts),
        write: (opts) => ipcRenderer.invoke('books:write', opts),
        bytes: (id) => ipcRenderer.invoke('books:bytes', id),
        text: (id) => ipcRenderer.invoke('books:text', id),
        foldersList: () => ipcRenderer.invoke('books:folders:list'),
        folderUpsert: (folder) => ipcRenderer.invoke('books:folders:upsert', folder),
        folderRemove: (id) => ipcRenderer.invoke('books:folders:remove', id),
    },

    /* free sync: loopback OAuth + encrypted session (main process) */
    sync: {
        oauth: (urlTemplate) => ipcRenderer.invoke('sync:oauth', urlTemplate),
        sessionGet: () => ipcRenderer.invoke('sync:session:get'),
        sessionSet: (session) => ipcRenderer.invoke('sync:session:set', session),
        vaultGet: (name) => ipcRenderer.invoke('sync:vault:get', name),
        vaultSet: (name, session) => ipcRenderer.invoke('sync:vault:set', name, session),
    },

    /* player <-> system tray: renderer publishes playback state, the
     * tray menu sends commands back (toggle/next/prev/stop) */
    player: {
        state: (state) => ipcRenderer.invoke('player:state', state),
        onCommand: (cb) => {
            const handler = (_e, cmd) => cb(cmd);
            ipcRenderer.on('player:command', handler);
            return () => ipcRenderer.removeListener('player:command', handler);
        },
    },

    /* recitation playlists: local audio files (pick/stat/optional copy) */
    recitation: {
        pickFiles: () => ipcRenderer.invoke('recitation:pickFiles'),
        pickFolder: () => ipcRenderer.invoke('recitation:pickFolder'),
        stat: (paths) => ipcRenderer.invoke('recitation:stat', paths),
        copyIntoLibrary: (paths) => ipcRenderer.invoke('recitation:copyIntoLibrary', paths),
    },

    version: () => ipcRenderer.invoke('currentRelease'),
    appPath: () => ipcRenderer.invoke('App_Path'),
    copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
    openExternal: (url) => ipcRenderer.invoke('openExternal', url),
    downloadFile: (opts) => ipcRenderer.invoke('download:file', opts),
    openFile: (filePath) => ipcRenderer.invoke('openFile', filePath),
    saveFileDialog: (opts) => ipcRenderer.invoke('saveFile:dialog', opts),
});
