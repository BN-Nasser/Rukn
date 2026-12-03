/* Preload (CJS: required by sandboxed renderers — the strongest isolation).
 * Exposes a narrow, validated `window.altaqwaa` API via contextBridge. */

const { contextBridge, ipcRenderer } = require('electron');

/* Apply the saved theme to <html> before the page's first paint so the
 * startup never flashes between themes (looks like a web page otherwise). */
try {
    const dark = ipcRenderer.sendSync('settings:dark');
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
} catch (_) { /* defaults to the dark design below */ }

contextBridge.exposeInMainWorld('altaqwaa', {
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
        /* Rukn 1.1.18: per-ayah download — one ayah only, not the surah. */
        ayahLocal: (opts) => ipcRenderer.invoke('audio:ayahLocal', opts),
        downloadAyah: (opts) => ipcRenderer.invoke('audio:downloadAyah', opts),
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

    /* Rukn 1.1.6: user-added adhkar & du'as */
    customContent: {
        list: () => ipcRenderer.invoke('custom-content:list'),
        add: (item) => ipcRenderer.invoke('custom-content:add', item),
        update: (id, patch) => ipcRenderer.invoke('custom-content:update', { id, patch }),
        remove: (id) => ipcRenderer.invoke('custom-content:remove', id),
    },

    /* Rukn 1.1.6: periodic pop-up notifications */
    popup: {
        test: () => ipcRenderer.invoke('popup:test'),
    },

    /* Rukn 1.1.13: background notifications (closed-app adhan + wird) */
    background: {
        status: () => ipcRenderer.invoke('background:status'),
        test: () => ipcRenderer.invoke('background:test'),
    },

    /* Rukn 1.1.13: mirror the khatmah plan to disk for the wird reminder */
    khatmah: {
        mirror: (plan) => ipcRenderer.invoke('khatmah:mirror', plan || null),
    },

    /* Rukn 1.1.8: books (user files + on-demand downloads).
     * 1.1.10 NO-DELETE RULE: deleteDownload is gone — hiding
     * replaces deleting (see `hidden` below). */
    books: {
        pickPdf: () => ipcRenderer.invoke('books:pick-pdf'),
        pickCover: () => ipcRenderer.invoke('books:pick-cover'),
        add: (input) => ipcRenderer.invoke('books:add', input),
        download: (book) => ipcRenderer.invoke('books:download', book),
        downloadMany: (bookList) => ipcRenderer.invoke('books:download-many', bookList),
        seed: () => ipcRenderer.invoke('books:seed'),
        state: () => ipcRenderer.invoke('books:state'),
        exportShare: (opts) => ipcRenderer.invoke('books:export-share', opts),
        onDownloadProgress: (cb) => {
            const handler = (_e, p) => cb(p);
            ipcRenderer.on('books:download-progress', handler);
            return () => ipcRenderer.removeListener('books:download-progress', handler);
        },
    },

    /* Rukn 1.1.16: Google Drive for owner-uploaded books — the owner
     * uploads to his Drive (public), everyone else downloads from it. */
    drive: {
        status: () => ipcRenderer.invoke('drive:status'),
        connect: (clientId) => ipcRenderer.invoke('drive:connect', clientId),
        disconnect: () => ipcRenderer.invoke('drive:disconnect'),
        manifest: (bundledFileId) => ipcRenderer.invoke('drive:manifest', bundledFileId || ''),
        pickFile: () => ipcRenderer.invoke('drive:pick-file'),
        uploadBook: (input) => ipcRenderer.invoke('drive:upload-book', input),
        downloadBook: (input) => ipcRenderer.invoke('drive:download-book', input),
        openDownloaded: (input) => ipcRenderer.invoke('drive:open-downloaded', input),
    },

    /* Rukn 1.1.10: hide/unhide (NO-DELETE RULE — nothing is deleted) */
    hidden: {
        get: () => ipcRenderer.invoke('hidden:get'),
        hide: (scope, key) => ipcRenderer.invoke('hidden:hide', { scope, key }),
        unhide: (scope, key) => ipcRenderer.invoke('hidden:unhide', { scope, key }),
    },

    /* Rukn 1.1.10: courses (playback + optional downloads) */
    courses: {
        ytdlpStatus: () => ipcRenderer.invoke('courses:ytdlp-status'),
        stream: (opts) => ipcRenderer.invoke('courses:stream', opts),
        verifyPlaylist: (url) => ipcRenderer.invoke('courses:verify-playlist', { url }),
        state: () => ipcRenderer.invoke('courses:state'),
        download: (opts) => ipcRenderer.invoke('courses:download', opts),
        downloadMany: (opts) => ipcRenderer.invoke('courses:download-many', opts),
        userGet: () => ipcRenderer.invoke('courses:user-get'),
        userAddPerson: (opts) => ipcRenderer.invoke('courses:user-add-person', opts),
        userAddCourse: (opts) => ipcRenderer.invoke('courses:user-add-course', opts),
        progressGet: () => ipcRenderer.invoke('courses:progress-get'),
        progressSet: (key, watched) => ipcRenderer.invoke('courses:progress-set', { key, watched }),
        /* Rukn 1.1.11: background audio — report playback state to main
         * (tray menu + close-to-tray) and receive tray controls. */
        audioState: (state) => ipcRenderer.invoke('courses:audio-state', state || {}),
        onAudioControl: (cb) => {
            const handler = (_e, a) => cb(a);
            ipcRenderer.on('courses:audio-control', handler);
            return () => ipcRenderer.removeListener('courses:audio-control', handler);
        },
        onDownloadProgress: (cb) => {
            const handler = (_e, p) => cb(p);
            ipcRenderer.on('courses:download-progress', handler);
            return () => ipcRenderer.removeListener('courses:download-progress', handler);
        },
        /* Rukn 1.1.13: premium download manager (Tuneget port) +
         * diagnostics + yt-dlp updates. */
        downloadsSnapshot: () => ipcRenderer.invoke('courses:downloads-snapshot'),
        downloadsEnqueue: (opts) => ipcRenderer.invoke('courses:downloads-enqueue', opts),
        downloadsPause: (id) => ipcRenderer.invoke('courses:downloads-pause', { id }),
        downloadsResume: (id) => ipcRenderer.invoke('courses:downloads-resume', { id }),
        downloadsCancel: (id) => ipcRenderer.invoke('courses:downloads-cancel', { id }),
        downloadsRetry: (id) => ipcRenderer.invoke('courses:downloads-retry', { id }),
        downloadsClearFinished: () => ipcRenderer.invoke('courses:downloads-clear-finished'),
        onDownloadsUpdate: (cb) => {
            const handler = (_e, s) => cb(s);
            ipcRenderer.on('courses:downloads-update', handler);
            return () => ipcRenderer.removeListener('courses:downloads-update', handler);
        },
        diagnosticsRun: () => ipcRenderer.invoke('courses:diagnostics-run'),
        ytdlpUpdateCheck: () => ipcRenderer.invoke('courses:ytdlp-update-check'),
        ytdlpUpdate: () => ipcRenderer.invoke('courses:ytdlp-update'),
    },

    /* Rukn 1.1.8: durable reader state (write-through to disk) */
    readerState: {
        get: (docId) => ipcRenderer.invoke('reader-state:get', docId),
        setPage: (docId, page) => ipcRenderer.invoke('reader-state:set-page', { docId, page }),
        setBookmark: (docId, page) => ipcRenderer.invoke('reader-state:set-bookmark', { docId, page }),
        addHighlight: (docId, highlight) => ipcRenderer.invoke('reader-state:add-highlight', { docId, highlight }),
        removeHighlight: (docId, highlightId) => ipcRenderer.invoke('reader-state:remove-highlight', { docId, highlightId }),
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

    /* updates (public releases mirror — no token needed, 1.1.13) */
    updates: {
        check: () => ipcRenderer.invoke('updates:check'),
        dismiss: (version) => ipcRenderer.invoke('updates:dismiss', version),
        /* Rukn 1.1.13: "لاحقاً" (snooze 24h) + startup snooze gate +
         * "حدّث الآن" (visible-terminal interactive update). */
        dismissLater: (version) => ipcRenderer.invoke('updates:dismiss-later', version),
        shouldShow: (version) => ipcRenderer.invoke('updates:should-show', version),
        updateNow: (opts) => ipcRenderer.invoke('updates:update-now', opts || {}),
        download: (opts) => ipcRenderer.invoke('updates:download', opts || {}),
        openDownloaded: (filePath) => ipcRenderer.invoke('updates:open-downloaded', filePath),
        visiblePlan: (opts) => ipcRenderer.invoke('updates:visible-plan', opts || {}),
        runVisible: (opts) => ipcRenderer.invoke('updates:run-visible', opts || {}),
        onAvailable: (cb) => {
            const handler = (_e, payload) => cb(payload);
            ipcRenderer.on('updates:available', handler);
            return () => ipcRenderer.removeListener('updates:available', handler);
        },
        onDownloadProgress: (cb) => {
            const handler = (_e, payload) => cb(payload);
            ipcRenderer.on('updates:download-progress', handler);
            return () => ipcRenderer.removeListener('updates:download-progress', handler);
        },
    },

    /* Rukn 1.1.13: official website — hardened open + visible-terminal
     * repair when opening fails (never fails silently). */
    website: {
        open: (url) => ipcRenderer.invoke('website:open', url),
        repair: () => ipcRenderer.invoke('website:repair'),
    },

    /* Rukn 1.1.13: system tray + background running — show/hide/quit
     * from the renderer, today's prayer times for the tray menu, and
     * re-applying the login entry when minimize-to-tray changes. */
    tray: {
        show: () => ipcRenderer.invoke('tray:show'),
        hide: () => ipcRenderer.invoke('tray:hide'),
        quit: () => ipcRenderer.invoke('tray:quit'),
        prayerToday: () => ipcRenderer.invoke('tray:prayer-today'),
        applyAutostart: () => ipcRenderer.invoke('tray:apply-autostart'),
    },

    /* Rukn 1.1.13: daily wird reminder — the renderer reports the
     * khatmah plan's reminder (time + whether today's wird is done);
     * the main process persists + schedules it so it fires from the
     * tray even when the window is closed. */
    wird: {
        reportReminder: (state) => ipcRenderer.invoke('wird:reminder-state', state || {}),
        getReminder: () => ipcRenderer.invoke('wird:reminder-get'),
    },

    /* desktop prayer mini widget (Rukn 1.1.5) — 1.1.17: many widgets */
    widget: {
        open: (opts) => ipcRenderer.invoke('widget:open', opts || {}),
        close: () => ipcRenderer.invoke('widget:close'),
        push: () => Promise.resolve({ updated: false, reason: 'desktop' }),
    },

    /* open the OS location settings panel (Rukn 1.1.5) */
    system: {
        openLocationSettings: () => ipcRenderer.invoke('system:open-location-settings'),
    },

    /* Rukn 1.1.20: backup folder — same API shape and e.code contract
     * as the Android bridge (mobile/src/capacitor-bridge.js). The main
     * process owns stores and files; the renderer's own localStorage
     * (habits, khatmah, trackers) is collected here and merged by main. */
    backup: (() => {
        const collectLocal = () => {
            const out = {};
            try {
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (!/^rukn[-_:]/.test(String(k))) continue;
                    const v = localStorage.getItem(k);
                    if (typeof v === 'string') out[k] = v;
                }
            } catch (_) { /* ignore */ }
            return out;
        };
        const rethrow = (r) => {
            if (r && r.ok === false) {
                const e = new Error(r.message || r.code || 'failed');
                e.code = r.code || 'failed';
                throw e;
            }
            return r;
        };
        /* Answer the main process when an auto-save needs a fresh dump. */
        ipcRenderer.on('backup:dump-request', () => {
            ipcRenderer.send('backup:renderer-dump', collectLocal());
        });
        return {
            supported: true,
            formatVersion: 1,
            getState: () => ipcRenderer.invoke('backup:state'),
            pickFolder: async () => rethrow(await ipcRenderer.invoke('backup:pick-folder')),
            setAuto: (on) => ipcRenderer.invoke('backup:set-auto', { on: !!on }),
            forgetFolder: () => ipcRenderer.invoke('backup:forget-folder'),
            backupNow: async () => rethrow(await ipcRenderer.invoke('backup:now', { local: collectLocal() })),
            autoSave: async () => rethrow(await ipcRenderer.invoke('backup:auto-save', { local: collectLocal() })),
            inspect: async () => rethrow(await ipcRenderer.invoke('backup:inspect')),
            restore: async () => {
                const r = rethrow(await ipcRenderer.invoke('backup:restore', { local: collectLocal() }));
                if (r && r.local && typeof r.local === 'object') {
                    try {
                        for (const k of Object.keys(r.local)) {
                            if (/^rukn[-_:]/.test(k) && typeof r.local[k] === 'string') {
                                localStorage.setItem(k, r.local[k]);
                            }
                        }
                    } catch (_) { /* ignore */ }
                }
                return r;
            },
        };
    })(),

    /* Rukn 1.1.16: Google sign-in — main opens the system browser with
     * the Google account picker (PKCE + loopback) and returns the
     * Supabase session { accessToken, refreshToken, user }. */
    auth: {
        signInWithGoogle: (config) => ipcRenderer.invoke('auth:google-signin', config || {}),
    },

    version: () => ipcRenderer.invoke('currentRelease'),
    appPath: () => ipcRenderer.invoke('App_Path'),
    copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
    openExternal: (url) => ipcRenderer.invoke('openExternal', url),
    downloadFile: (opts) => ipcRenderer.invoke('download:file', opts),
    openFile: (filePath) => ipcRenderer.invoke('openFile', filePath),
    saveFileDialog: (opts) => ipcRenderer.invoke('saveFile:dialog', opts),
});

