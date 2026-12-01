/* Settings, data, calendar, prayer, location, network, audio IPC. */

import { handle } from './helpers.mjs';
import { app, dialog, ipcMain } from 'electron';
import { listDatasets, read } from '../services/data.service.mjs';
import * as calendar from '../services/calendar.service.mjs';
import * as prayer from '../services/prayer.service.mjs';
import * as network from '../services/network.service.mjs';
import * as audio from '../services/audio.service.mjs';
import * as athan from '../services/athan.service.mjs';
import * as tracker from '../core/downloads-tracker.mjs';
import logger from '../core/logger.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { USER_DATA_DIR } from '../core/paths.mjs';
import { applyAutostart } from '../services/autostart.service.mjs';
import * as courses from '../services/courses.service.mjs';
import { DownloadManager } from '../services/courses-downloads.mjs';
import { runDiagnostics, PROBE_VIDEO_ID } from '../services/courses-diagnostics.mjs';
import { normalizeCookiesSetting } from '../services/courses-yt.mjs';
import { spawnSync } from 'node:child_process';
/* Rukn 1.1.13: background notifications (closed-app adhan + wird). */
import {
    applyBackground,
    backgroundStatus,
    helperPathFor,
    readKhatmahMirror,
    writeKhatmahMirror,
    writeScheduleFile,
} from '../services/background.service.mjs';

/* Keys that affect the notification scheduler — changing one of these
 * re-arms the adhan/adhkar timers without touching anything else. */
const NOTIFY_KEYS = [
    'notifications_adhan', 'notifications_adhkar', 'adhan_sound', 'adhkar_sound',
    'athan', 'morning_adhkar_time', 'evening_adhkar_time', 'adhan_bells',
    'prayer_lat', 'prayer_lon', 'prayer_timezone', 'Calculation',
    /* Rukn 1.1.6: pre-adhan minutes, per-area adhkar switches, pop-ups,
     * surah reminders. */
    'adhan_remind_minutes', 'morning_adhkar_enabled', 'evening_adhkar_enabled',
    'popup_notifications', 'kahf_reminder', 'kahf_reminder_time',
    'mulk_reminder', 'mulk_reminder_time',
    /* Rukn 1.1.13: the background toggle re-arms the timers and rewrites
     * the helper's schedule file. The tray pause does the same: pausing
     * empties the helper's schedule (see background-schedule.js), so
     * nothing fires while the app is fully closed either. */
    'background_notifications', 'notifications_paused',
];

/* Changing one of these re-applies the login/autostart entry. */
const AUTOSTART_KEYS = ['autostart', 'startHidden', 'prayer_widget_autostart', 'background_notifications', 'tray_mode'];

export function registerAppIpc({ settings, library, getWin, notifications, popup, customContent, books, readerState, hidden, audioPlayback, onTrayRefresh }) {
    /* Rukn 1.1.13: rebuild the helper's 48 h schedule from the current
     * settings + mirrored khatmah plan. Never throws. */
    const refreshBackgroundSchedule = () => {
        try {
            const s = settings.get();
            const tomorrow = new Date(Date.now() + 86_400_000);
            const days = [];
            for (const at of [undefined, tomorrow]) {
                const instants = prayer.targets(s, at);
                if (instants && !instants.error) days.push({ instants });
            }
            writeScheduleFile({ settings: s, plan: readKhatmahMirror(USER_DATA_DIR), days, userDataDir: USER_DATA_DIR });
        } catch (e) {
            logger.warn('background schedule refresh failed', { error: e.message });
        }
    };
    /* Rukn 1.1.13: deps for installing/removing the background helper. */
    const backgroundDeps = () => ({
        userDataDir: USER_DATA_DIR,
        execPath: process.execPath,
        helperPath: helperPathFor({ packaged: app.isPackaged, resourcesPath: process.resourcesPath }),
    });
    /* --- app info --- */
    handle('app:version', () => app.getVersion());
    handle('app:path', () => app.getPath('userData'));

    /* --- settings --- */
    handle('settings:get', () => settings.get());
    handle('settings:set', (opts = {}) => {
        const key = String(opts.key || '').slice(0, 100);
        if (!key) throw new Error('missing key');
        const out = settings.set(key, opts.value);
        /* Rukn 1.1.13 (tray): apply the pause FIRST, so the reload below
         * (which respects the pause) does not re-arm the timers. */
        if (key === 'notifications_paused') {
            const paused = out.notifications_paused === true;
            if (notifications && typeof notifications.setPaused === 'function') notifications.setPaused(paused);
            if (popup && typeof popup.setPaused === 'function') popup.setPaused(paused);
        }
        if (notifications && NOTIFY_KEYS.includes(key)) notifications.reload(key);
        /* Rukn 1.1.6: pop-up settings re-arm the rotation scheduler. */
        if (key === 'popup_notifications' && popup) popup.reload();
        /* Rukn 1.1.13: notification settings rewrite the helper schedule;
         * the background toggle also installs/removes the helper. */
        if (NOTIFY_KEYS.includes(key)) refreshBackgroundSchedule();
        if (key === 'background_notifications') {
            try {
                const res = applyBackground(out, backgroundDeps());
                if (!res.ok) logger.warn('background apply failed', { error: res.error });
            } catch (e) {
                logger.warn('background apply failed', { error: e.message });
            }
        }
        /* Rukn 1.1.5: autostart / widget-autostart changes rewrite the
         * login entry (XDG .desktop on Linux, login item elsewhere). */
        if (AUTOSTART_KEYS.includes(key)) {
            try {
                applyAutostart(out, { setLoginItem: (o) => app.setLoginItemSettings(o) });
            } catch (e) {
                logger.warn('autostart apply failed', { error: e.message });
            }
        }
        /* Rukn 1.1.13 (tray): the tooltip + menu show live state — a
         * settings change (pause, prayer location, adhan mode, ...) is
         * reflected in the tray immediately, not at the next 30 s tick. */
        if (typeof onTrayRefresh === 'function') {
            try { onTrayRefresh(); } catch (_) { /* tray may be absent */ }
        }
        return out;
    });

    /* synchronous theme lookup — used by the preload before the first paint
     * so the UI never flashes between themes on startup */
    ipcMain.on('settings:dark', (event) => {
        event.returnValue = settings.get().dark_mode === true;
    });

    /* Factory reset: wipe user data (search history, bookmarks, downloads,
     * custom adhan sounds, tracked files, quiz scores) and restore settings
     * to their bundled defaults. */
    handle('settings:reset', () => {
        let freedBytes = 0;
        let customSounds = 0;
        let deletedFiles = 0;

        /* 1. Reciter audio (entire audio/ directory) */
        try { freedBytes = audio.removeAllLocal(); } catch (e) { logger.warn('reset: audio cleanup failed', { error: e.message }); }

        /* 2. Custom adhan sounds */
        try { customSounds = athan.removeAllCustom(); } catch (e) { logger.warn('reset: adhan cleanup failed', { error: e.message }); }

        /* 3. Tracked downloads (Quran Cards audio/PDF, etc.) */
        try {
            const files = tracker.list();
            for (const fp of files) {
                try {
                    if (fs.existsSync(fp)) {
                        fs.unlinkSync(fp);
                        deletedFiles++;
                    }
                } catch (_) { /* skip individual failures */ }
            }
            tracker.clear();
        } catch (e) { logger.warn('reset: tracked downloads cleanup failed', { error: e.message }); }

        /* 4. Quiz scores */
        try {
            const quizFile = path.join(USER_DATA_DIR, 'quiz_scores.json');
            if (fs.existsSync(quizFile)) {
                fs.unlinkSync(quizFile);
                deletedFiles++;
            }
        } catch (e) { logger.warn('reset: quiz scores cleanup failed', { error: e.message }); }

        /* 5. Search history + bookmarks */
        try { library.clearUserData(); } catch (e) { logger.warn('reset: user data cleanup failed', { error: e.message }); }

        /* 6. Restore default settings */
        const out = settings.reset();
        if (notifications) notifications.reload();

        logger.info('Factory reset completed', { freedBytes, customSounds, deletedFiles });
        return { settings: out, freedBytes, customSounds, deletedFiles };
    });

    /* --- static data (allowlist, bundled locally) --- */
    handle('data:read', async (name) => read(String(name || '').slice(0, 50)), { rateLimit: false });

    /* --- calendar / prayer --- */
    handle('calendar:today', () => calendar.today());
    handle('prayer:times', () => prayer.times(settings.get()));

    /* --- network --- */
    handle('network:status', async () => {
        const quick = network.isOnline();
        if (quick) return { online: true, mode: 'quick' };
        return network.probe();
    });

    /* --- audio (hybrid online/local) --- */
    handle('audio:resolve', (opts = {}) => {
        const reciter = opts.reciter;
        if (!reciter || !reciter.id || !reciter.Server) throw new Error('invalid reciter');
        const n = Math.max(1, Math.min(114, Number(opts.surah) || 1));
        return audio.resolve(reciter, n, { audio_mode: settings.get().audio_mode });
    });
    handle('audio:local', (opts = {}) => {
        const id = Number(opts.reciterId);
        const n = Math.max(1, Math.min(114, Number(opts.surah) || 1));
        if (!id) return { has: false };
        return {
            has: audio.hasLocal(id, n),
            path: audio.hasLocal(id, n) ? `altaqwaa://audio/${id}/${String(n).padStart(3, '0')}.mp3` : null,
        };
    });
    handle('audio:download', async (opts = {}) => {
        const reciter = opts.reciter;
        if (!reciter || !reciter.id || !reciter.Server) throw new Error('invalid reciter');
        const surahs = Array.isArray(opts.surahs) ? opts.surahs.map((n) => Number(n)).filter((n) => n >= 1 && n <= 114) : [];
        if (!surahs.length) throw new Error('no surahs');
        const win = getWin();
        const result = await audio.downloadMany(reciter, surahs, {
            onProgress: (p) => {
                if (win && !win.isDestroyed() && win.webContents) {
                    win.webContents.send('audio:progress', { reciterId: reciter.id, ...p });
                }
            },
        });
        return result;
    }, { rateLimit: false });
    handle('audio:localList', (opts = {}) => {
        const id = Number(opts.reciterId);
        if (!id) return { files: [], bytes: 0 };
        return { files: audio.listLocal(id), bytes: audio.localBytes(id) };
    });
    /* Rukn 1.1.18: per-ayah download — one ayah only, not the surah. */
    handle('audio:ayahLocal', (opts = {}) => {
        const id = Number(opts.reciterId);
        const s = Math.max(1, Math.min(114, Number(opts.surah) || 1));
        const a = Math.max(1, Number(opts.ayah) || 1);
        if (!id) return { has: false };
        return {
            has: audio.hasAyahLocal(id, s, a),
            path: audio.hasAyahLocal(id, s, a) ? `altaqwaa://audio/${id}/ayah/${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3` : null,
        };
    });
    handle('audio:downloadAyah', async (opts = {}) => {
        const id = Number(opts.reciterId);
        const s = Math.max(1, Math.min(114, Number(opts.surah) || 1));
        const a = Math.max(1, Number(opts.ayah) || 1);
        if (!id) throw new Error('invalid reciterId');
        await audio.downloadAyah(id, s, a);
        return { path: `altaqwaa://audio/${id}/ayah/${String(s).padStart(3, '0')}${String(a).padStart(3, '0')}.mp3` };
    }, { rateLimit: false });
    handle('audio:remove', (opts = {}) => {
        const id = Number(opts.reciterId);
        if (!id) throw new Error('invalid reciterId');
        audio.removeLocal(id);
        return true;
    });

    /* --- adhan sounds (bundled + custom imports) --- */
    handle('athan:list', () => athan.listAll());
    handle('athan:import', async () => {
        const win = getWin();
        const opts = {
            title: 'اختر ملف الأذان',
            filters: [
                { name: 'الصوتيات', extensions: ['mp3', 'wav', 'ogg', 'm4a'] },
            ],
            properties: ['openFile'],
        };
        const res = win && !win.isDestroyed()
            ? await dialog.showOpenDialog(win, opts)
            : await dialog.showOpenDialog(opts);
        if (res.canceled || !res.filePaths.length) return { canceled: true, file: null, sounds: athan.listAll() };
        const file = await athan.importSound(res.filePaths[0]);
        return { canceled: false, file, sounds: athan.listAll() };
    }, { rateLimit: false });
    handle('athan:remove', (id) => {
        athan.removeSound(id);
        return athan.listAll();
    });

    /* --- notifications --- */
    handle('notify:test', () => {
        if (!notifications) throw new Error('notification service unavailable');
        return notifications.test();
    });

    /* --- Rukn 1.1.13: background notifications (closed-app adhan + wird) --- */
    handle('background:status', () => backgroundStatus(settings.get(), backgroundDeps()));
    handle('background:test', () => {
        /* Run the helper once with --test: it sends a single OS
         * notification through the same path the closed-app reminders
         * use, then exits. Blocking, with a timeout, so the Settings
         * button gets a straight answer. */
        const helper = backgroundDeps().helperPath;
        try {
            const r = spawnSync(process.execPath, [helper, '--test'], {
                encoding: 'utf8',
                timeout: 20000,
                env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', RUKN_USER_DATA: USER_DATA_DIR },
            });
            if (r.error) return { ok: false, error: String(r.error.message || r.error) };
            return { ok: r.status === 0, code: r.status, output: (r.stderr || r.stdout || '').trim().slice(-500) };
        } catch (e) {
            return { ok: false, error: String(e && e.message || e) };
        }
    });
    /* Mirror the khatmah plan from renderer localStorage to disk so the
     * background schedule can include today's wird. The renderer calls
     * this whenever the plan is saved; a missing/invalid plan clears
     * the mirror (no wird event) instead of failing. */
    handle('khatmah:mirror', (plan) => {
        const res = writeKhatmahMirror(USER_DATA_DIR, plan || null);
        if (res.ok) refreshBackgroundSchedule();
        /* Rukn 1.1.13 (tray): today's wird just changed — the tooltip's
         * wird progress updates now, not at the next 30 s tick. */
        if (typeof onTrayRefresh === 'function') {
            try { onTrayRefresh(); } catch (_) { /* tray may be absent */ }
        }
        return res;
    });

    /* --- Rukn 1.1.6: custom adhkar & du'as (stored in userData, never
     * in the bundled azkar.json) --- */
    handle('custom-content:list', () => (customContent ? customContent.list() : []));
    handle('custom-content:add', (input = {}) => {
        if (!customContent) throw new Error('custom content unavailable');
        const item = customContent.add(input);
        if (popup) popup.reload();
        return item;
    });
    handle('custom-content:update', (opts = {}) => {
        if (!customContent) throw new Error('custom content unavailable');
        const item = customContent.update(opts.id, opts.patch || {});
        if (item && popup) popup.reload();
        return item;
    });
    handle('custom-content:remove', (id) => {
        if (!customContent) throw new Error('custom content unavailable');
        const ok = customContent.remove(id);
        if (ok && popup) popup.reload();
        return ok;
    });

    /* --- Rukn 1.1.6: periodic pop-up notifications (manual test) --- */
    handle('popup:test', () => {
        if (!popup) throw new Error('popup service unavailable');
        return popup.test();
    });

    /* --- Rukn 1.1.8: books (user files + on-demand downloads) --- */
    handle('books:pick-pdf', async () => {
        const win = getWin();
        const res = win && !win.isDestroyed()
            ? await dialog.showOpenDialog(win, { title: 'اختر ملف الكتاب (PDF)', filters: [{ name: 'PDF', extensions: ['pdf'] }], properties: ['openFile'] })
            : await dialog.showOpenDialog({ title: 'اختر ملف الكتاب (PDF)', filters: [{ name: 'PDF', extensions: ['pdf'] }], properties: ['openFile'] });
        if (res.canceled || !res.filePaths.length) return { canceled: true, file: null };
        return { canceled: false, file: res.filePaths[0] };
    }, { rateLimit: false });
    handle('books:pick-cover', async () => {
        const win = getWin();
        const res = win && !win.isDestroyed()
            ? await dialog.showOpenDialog(win, { title: 'اختر صورة الغلاف', filters: [{ name: 'الصور', extensions: ['jpg', 'jpeg', 'png', 'webp'] }], properties: ['openFile'] })
            : await dialog.showOpenDialog({ title: 'اختر صورة الغلاف', filters: [{ name: 'الصور', extensions: ['jpg', 'jpeg', 'png', 'webp'] }], properties: ['openFile'] });
        if (res.canceled || !res.filePaths.length) return { canceled: true, file: null };
        return { canceled: false, file: res.filePaths[0] };
    }, { rateLimit: false });
    handle('books:add', (input = {}) => {
        if (!books) throw new Error('books service unavailable');
        return books.addUserBook(input);
    });
    handle('books:download', async (book = {}) => {
        if (!books) throw new Error('books service unavailable');
        const win = getWin();
        const result = await books.downloadBook(book, {
            onProgress: (p) => {
                if (win && !win.isDestroyed() && win.webContents) {
                    win.webContents.send('books:download-progress', { bookId: String(book.id || ''), ...p });
                }
            },
        });
        return result;
    }, { rateLimit: false });
    handle('books:state', () => (books ? books.localState() : {}));
    /* Rukn 1.1.9: copy the small pre-downloaded seed books into the
     * downloads dir (first run only). Call once at startup. */
    handle('books:seed', () => (books ? books.seedBooks() : []));
    /* Rukn 1.1.9: download several books in order (folder download /
     * multi-select). Metadata-only books are skipped by the service. */
    handle('books:download-many', async (bookList = []) => {
        if (!books) throw new Error('books service unavailable');
        const win = getWin();
        const result = await books.downloadBooks(bookList, {
            onProgress: (p) => {
                if (win && !win.isDestroyed() && win.webContents) {
                    win.webContents.send('books:download-progress', p);
                }
            },
        });
        return result;
    }, { rateLimit: false });
    /* Rukn 1.1.10 — NO-DELETE RULE: the delete-download channel is
     * gone. Hiding replaces deleting (hidden service, books + courses). */
    handle('hidden:get', () => (hidden ? hidden.get() : { books: [], bookFolders: [], courses: [], adhkar: [], seer: [] }));
    handle('hidden:hide', (opts = {}) => {
        if (!hidden) throw new Error('hidden service unavailable');
        return hidden.hide(String(opts.scope || ''), String(opts.key || ''));
    });
    handle('hidden:unhide', (opts = {}) => {
        if (!hidden) throw new Error('hidden service unavailable');
        return hidden.unhide(String(opts.scope || ''), String(opts.key || ''));
    });

    /* --- Rukn 1.1.10: courses (playback + optional downloads) --- */
    /* Rukn 1.1.12: is yt-dlp already cached? The player asks first so
     * the "downloading yt-dlp for the first time" note only shows when
     * the binary genuinely is not on disk yet. */
    handle('courses:ytdlp-status', async () => {
        return { ready: courses.isYtDlpCached() };
    }, { rateLimit: false });
    /* Rukn 1.1.13 — premium download manager (Tuneget port) + yt-dlp
     * update check (Seal/OVD). One manager for the app lifetime; the
     * queue is persistent (courses-downloads.json) and resumes after
     * a restart. The runner wires the real courses.service download
     * with the user's download settings (cookies, rate limit, subs,
     * audio format, extra args). */
    const downloadSettings = () => {
        const s = settings.get();
        return {
            cookies: normalizeCookiesSetting({ mode: s.courses_youtube_cookies, file: s.courses_youtube_cookies_file }),
            rateLimitKbps: Number(s.courses_download_ratelimit_kbps) || 0,
            subs: s.courses_download_subs === true,
            audioFormat: ['mp3', 'm4a', 'opus'].includes(String(s.courses_audio_format)) ? String(s.courses_audio_format) : 'mp3',
            extraArgs: typeof s.courses_ytdlp_extra_args === 'string' ? s.courses_ytdlp_extra_args : '',
        };
    };
    const emitDownloads = (snapshot) => {
        const win = getWin();
        if (!win || win.isDestroyed() || !win.webContents) return;
        win.webContents.send('courses:downloads-update', snapshot);
        // Legacy per-episode progress event (EpisodeRow/Card listen).
        for (const j of snapshot.jobs) {
            if (j.state === 'downloading' || j.state === 'processing') {
                win.webContents.send('courses:download-progress', {
                    personId: j.personId, courseId: j.courseId, videoId: j.videoId,
                    percent: j.pct, file: j.file || '',
                });
            }
        }
    };
    const downloads = new DownloadManager({
        stateFile: path.join(courses.COURSES_DIR, 'courses-downloads.json'),
        runner: async (job, { onProgress, controller }) => {
            const ds = downloadSettings();
            return courses.downloadEpisode({
                personId: job.personId, courseId: job.courseId,
                source: job.source, videoId: job.videoId, title: job.title,
                quality: job.quality, audioOnly: job.audioOnly,
                audioFormat: ds.audioFormat, subs: ds.subs,
                rateLimitKbps: ds.rateLimitKbps, cookies: ds.cookies,
                extraArgs: ds.extraArgs, onProgress, controller,
            });
        },
        isDownloaded: (job) => courses.localFileFor(job.personId, job.courseId, job.videoId),
        onEvent: emitDownloads,
    });
    downloads.start();
    /* Rukn 1.1.13 — weekly yt-dlp auto-update (Seal/OVD keep yt-dlp
     * fresh; an up-to-date extractor is the best bot-check defence).
     * Only when enabled, online, and a week since the last check.
     * Fire-and-forget, never blocks startup. */
    try {
        const s = settings.get();
        const lastCheck = Number(s.courses_ytdlp_last_update_check) || 0;
        if (s.courses_ytdlp_auto_update && Date.now() - lastCheck > 7 * 24 * 3600 * 1000 && network.isOnline()) {
            settings.set('courses_ytdlp_last_update_check', Date.now());
            courses.checkYtDlpUpdate().then(async (upd) => {
                if (upd.updateAvailable) {
                    try {
                        await courses.updateYtDlp();
                        logger.info('courses: yt-dlp auto-updated', upd);
                    } catch (e) {
                        logger.warn('courses: yt-dlp auto-update failed', { error: String(e.message || e) });
                    }
                }
            }).catch(() => {});
        }
    } catch {}
    handle('courses:stream', async (opts = {}) => {
        try {
            return await courses.resolveStream({
                source: opts.source,
                videoId: String(opts.videoId || ''),
                quality: String(opts.quality || '720'),
                audioOnly: opts.audioOnly === true,
                cookies: downloadSettings().cookies,
            });
        } catch (e) {
            /* IPC only carries the error message to the renderer: send
             * the clear Arabic title when the service classified it
             * (the player shows the bot-check hint for 'روبوت'). */
            if (e && e.kind && e.arabic && e.message !== 'offline') throw new Error(e.arabic);
            throw e;
        }
    }, { rateLimit: false });
    handle('courses:verify-playlist', async (opts = {}) => {
        return courses.verifyPlaylist(String(opts.url || ''));
    }, { rateLimit: false });
    handle('courses:state', async () => {
        return { local: courses.localState(), bytes: courses.storageUsedBytes() };
    });
    /* Rukn 1.1.13: downloads go through the persistent manager now —
     * the call returns at once ({ added, skipped, errors }) and the
     * renderer follows progress on 'courses:downloads-update'. */
    handle('courses:download', async (opts = {}) => {
        return downloads.enqueue({
            personId: String(opts.personId || ''),
            courseId: String(opts.courseId || ''),
            source: opts.source,
            videoId: String(opts.videoId || ''),
            title: String(opts.title || ''),
            quality: String(opts.quality || '720'),
            audioOnly: opts.audioOnly === true,
            group: String(opts.group || ''),
            runAt: Number(opts.runAt) || null,
        });
    }, { rateLimit: false });
    handle('courses:download-many', async (opts = {}) => {
        const list = Array.isArray(opts.episodes) ? opts.episodes : [];
        return downloads.enqueue(list.map((ep) => ({
            personId: String(opts.personId || ''),
            courseId: String(opts.courseId || ''),
            source: ep.source,
            videoId: String(ep.videoId || ''),
            title: String(ep.title || ''),
            quality: String(opts.quality || '720'),
            audioOnly: opts.audioOnly === true,
            group: String(opts.group || ''),
            runAt: Number(opts.runAt) || null,
        })));
    }, { rateLimit: false });
    handle('courses:downloads-snapshot', async () => downloads.snapshot());
    handle('courses:downloads-enqueue', async (opts = {}) => {
        const list = Array.isArray(opts.episodes) ? opts.episodes : [];
        return downloads.enqueue(list.map((ep) => ({
            personId: String(opts.personId || ''),
            courseId: String(opts.courseId || ''),
            source: ep.source,
            videoId: String(ep.videoId || ''),
            title: String(ep.title || ''),
            quality: String(opts.quality || '720'),
            audioOnly: opts.audioOnly === true,
            group: String(opts.group || ''),
            runAt: Number(opts.runAt) || null,
        })));
    }, { rateLimit: false });
    handle('courses:downloads-pause', async (opts = {}) => ({ ok: downloads.pause(String(opts.id || '')) }));
    handle('courses:downloads-resume', async (opts = {}) => ({ ok: downloads.resume(String(opts.id || '')) }));
    handle('courses:downloads-cancel', async (opts = {}) => ({ ok: downloads.cancel(String(opts.id || '')) }));
    handle('courses:downloads-retry', async (opts = {}) => ({ ok: downloads.retry(String(opts.id || '')) }));
    handle('courses:downloads-clear-finished', async () => ({ cleared: downloads.clearFinished() }));
    /* Rukn 1.1.13: «فحص صحة التشغيل» — yt-dlp + ffmpeg + network +
     * a real stream probe through Rukn's own code paths. */
    handle('courses:diagnostics-run', async () => {
        const ds = downloadSettings();
        return runDiagnostics({
            getYtDlpVersion: async () => {
                if (!courses.isYtDlpCached()) throw new Error('not cached');
                const r = spawnSync(courses.ytDlpBinaryPath(), ['--version'], { encoding: 'utf8', timeout: 20000 });
                if (r.error || r.status !== 0) throw new Error('version check failed');
                return String(r.stdout || '').trim();
            },
            hasFfmpeg: async () => {
                const r = spawnSync('ffmpeg', ['-version'], { timeout: 10000 });
                return !r.error && r.status === 0;
            },
            isOnline: () => network.isOnline(),
            probeStream: async () => courses.resolveStream({
                source: 'youtube', videoId: PROBE_VIDEO_ID,
                quality: '360', audioOnly: true, cookies: ds.cookies,
            }),
            cookiesMode: ds.cookies.mode,
            checkYtDlpUpdate: async () => courses.checkYtDlpUpdate(),
        });
    }, { rateLimit: false });
    handle('courses:ytdlp-update-check', async () => courses.checkYtDlpUpdate(), { rateLimit: false });
    handle('courses:ytdlp-update', async () => courses.updateYtDlp(), { rateLimit: false });
    handle('courses:user-get', async () => {
        return courses.loadUserCatalog();
    });
    /* Rukn 1.1.11: watched tracking — { watched: { key: ms } }, local only. */
    handle('courses:progress-get', async () => {
        return courses.loadProgress();
    });
    handle('courses:progress-set', async (opts = {}) => {
        return courses.setWatched(String(opts.key || ''), opts.watched === true);
    });
    /* Rukn 1.1.11: background audio — the player reports its playback
     * state so main can keep the app in the tray while audio plays
     * (and rebuild the tray menu). No-op when the service is absent
     * (older main paths / tests). */
    handle('courses:audio-state', async (opts = {}) => {
        if (!audioPlayback) return { playing: false };
        return audioPlayback.setState(opts || {});
    });
    handle('courses:user-add-person', async (opts = {}) => {
        return courses.addUserPerson(opts);
    });
    handle('courses:user-add-course', async (opts = {}) => {
        const verified = await courses.verifyPlaylist(String(opts.url || ''));
        const bundled = ['ayman', 'abdulrahman', 'amjad'].includes(String(opts.personId || ''));
        const course = bundled
            ? courses.addUserCourseToBundledPerson(String(opts.personId), verified)
            : courses.addUserCourse(String(opts.personId), verified);
        return { course, verified };
    }, { rateLimit: false });
    handle('books:export-share', async (opts = {}) => {
        const win = getWin();
        const filename = String(opts.filename || 'rukn-share.json').replace(/[/\\?%*:|"<>]/g, '_');
        const content = String(opts.content || '');
        const res = win && !win.isDestroyed()
            ? await dialog.showSaveDialog(win, { defaultPath: filename, filters: [{ name: 'JSON', extensions: ['json'] }] })
            : await dialog.showSaveDialog({ defaultPath: filename, filters: [{ name: 'JSON', extensions: ['json'] }] });
        if (res.canceled || !res.filePath) return { canceled: true, path: null };
        fs.writeFileSync(res.filePath, content, 'utf8');
        return { canceled: false, path: res.filePath };
    }, { rateLimit: false });

    /* --- Rukn 1.1.8: durable reader state (write-through to disk) --- */
    handle('reader-state:get', (docId) => (readerState ? readerState.get(String(docId || '')) : { page: 1, bookmarkPage: null, updatedAt: 0, highlights: [] }));
    handle('reader-state:set-page', (opts = {}) => {
        if (!readerState) throw new Error('reader state unavailable');
        return readerState.setPage(String(opts.docId || ''), Number(opts.page));
    });
    handle('reader-state:set-bookmark', (opts = {}) => {
        if (!readerState) throw new Error('reader state unavailable');
        return readerState.setBookmark(String(opts.docId || ''), Number(opts.page));
    });
    handle('reader-state:add-highlight', (opts = {}) => {
        if (!readerState) throw new Error('reader state unavailable');
        return readerState.addHighlight(String(opts.docId || ''), opts.highlight || {});
    });
    handle('reader-state:remove-highlight', (opts = {}) => {
        if (!readerState) throw new Error('reader state unavailable');
        return readerState.removeHighlight(String(opts.docId || ''), String(opts.highlightId || ''));
    });
}
