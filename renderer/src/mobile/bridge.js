/* Installs window.rukn for the Android app: the same API the Electron preload
 * exposes, backed by the device (SQLite library, local prayer times, files,
 * local notifications). Does nothing when the desktop preload is present. */
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Share } from '@capacitor/share';
import * as settings from './settings';
import * as prayer from './prayer';
import * as calendar from './calendar';
import * as lib from './library';
import { Native, fileUrl, isNative } from './native';
import { scheduleAll, fireTest } from './notifier';

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
const REPO = 'BN-Nasser/Rukn';
const listeners = { notify: new Set(), navigate: new Set(), updates: new Set(), progress: new Set(), fs: new Set() };
const emit = (k, p) => listeners[k].forEach((cb) => { try { cb(p); } catch (_) { /* ignore */ } });
const on = (k) => (cb) => { listeners[k].add(cb); return () => listeners[k].delete(cb); };

const datasetCache = new Map();
const DATA_PATH = { albitaqat_quran: 'albitaqat_quran/quran_cards.json' };
async function readData(name) {
    if (!['quran', 'azkar', 'hisnmuslim', 'mp3quran', 'tafseerMouaser', 'radio', 'geo', 'albitaqat_quran', 'qcf-lines', 'mushaf-qcf', 'courses', 'seer'].includes(name)) throw new Error('unknown dataset: ' + name);
    if (datasetCache.has(name)) return datasetCache.get(name);
    const res = await fetch('./data/' + (DATA_PATH[name] || name + '.json'));
    if (!res.ok) throw new Error('dataset missing: ' + name);
    const data = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
    datasetCache.set(name, data);
    return data;
}

/* ---- audio files (reciter downloads) ---- */
const pad3 = (n) => String(n).padStart(3, '0');
const audioDir = (id) => 'audio/' + id;
let audioCancel = false;
async function localSet(id) { try { return (await Native.fileInfo({ path: audioDir(id) })).files || []; } catch (_) { return []; } }

const AUDIO_RE = /\.(mp3|wav|ogg|m4a)$/i;
async function athanList() {
    let files = [];
    try { files = (await Native.fileInfo({ path: 'athan' })).files || []; } catch (_) { /* none */ }
    const out = [];
    for (const f of files.filter((x) => AUDIO_RE.test(x)).sort()) {
        out.push({ id: 'custom:' + f, name: f.replace(/\.[^.]+$/, '').replace(/_/g, ' '), file: f, custom: true, url: await fileUrl('athan/' + f) });
    }
    return out;
}

function compareVersions(a, b) {
    const p = (v) => String(v || '').replace(/^(android-)?v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
    const x = p(a); const y = p(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1; }
    return 0;
}
async function checkUpdate() {
    try {
        const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=15`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const rel = (await res.json()).filter((r) => !r.draft && /^android-v/i.test(r.tag_name || ''));
        let best = null;
        for (const r of rel) if (!best || compareVersions(r.tag_name, best.tag_name) > 0) best = r;
        if (!best) return { updateAvailable: false, currentVersion: APP_VERSION };
        const latest = best.tag_name.replace(/^android-v/i, '');
        return { updateAvailable: compareVersions(latest, APP_VERSION) > 0, currentVersion: APP_VERSION, latestVersion: latest, url: best.html_url, notes: String(best.body || '').slice(0, 400) };
    } catch (e) { return { updateAvailable: false, currentVersion: APP_VERSION, error: e.message }; }
}

export function installBridge() {
    if (window.rukn) return false;
    const api = {
        app: { version: async () => APP_VERSION, path: async () => 'التخزين الداخلي للتطبيق' },
        search: async (q, opts = {}) => { const r = await lib.search(q, opts); lib.addSearchHistory(q); return r; },
        searchHistory: async () => lib.searchHistory(),
        clearSearchHistory: async () => lib.clearSearchHistory(),
        library: { status: lib.status, item: lib.item, list: lib.list, all: lib.all, categories: lib.categories, authors: lib.authors, related: lib.related },
        bookmarks: { toggle: async (id) => lib.toggleBookmark(id), get: async () => lib.getBookmarks(), list: lib.bookmarksList },
        quiz: { topics: lib.quizTopics, questions: lib.quizQuestions, save: async (o) => lib.quizSave(o) },
        settings: {
            get: async () => settings.get(),
            set: async (key, value) => { const s = settings.set(String(key).slice(0, 100), value); scheduleAll(s).catch(() => {}); return s; },
            reset: async () => {
                let freed = 0;
                try { freed += (await Native.deletePath({ path: 'audio' })).freed || 0; } catch (_) { /* none */ }
                let customSounds = 0;
                try { customSounds = (await athanList()).length; await Native.deletePath({ path: 'athan' }); } catch (_) { /* none */ }
                lib.clearUserData();
                const out = settings.reset();
                scheduleAll(out).catch(() => {});
                return { settings: out, freedBytes: freed, customSounds, deletedFiles: 0 };
            },
        },
        data: (name) => readData(String(name || '').slice(0, 50)),
        calendar: async () => calendar.today(),
        prayer: async () => prayer.times(settings.get()),
        prayerMonth: async (year, month) => prayer.monthTimes(settings.get(), year, month),
        network: async () => ({ online: navigator.onLine !== false, mode: 'quick' }),
        audio: {
            resolve: async ({ reciter, surah } = {}) => {
                if (!reciter || !reciter.id || !reciter.Server) throw new Error('invalid reciter');
                const n = Math.max(1, Math.min(114, Number(surah) || 1));
                const name = pad3(n) + '.mp3';
                if ((await localSet(reciter.id)).includes(name)) return { url: await fileUrl(audioDir(reciter.id) + '/' + name), source: 'local', local: true };
                if (settings.get().audio_mode === 'local') return { url: null, source: 'missing', local: false, remoteUrl: `${reciter.Server}/${name}` };
                return { url: `${reciter.Server}/${name}`, source: 'remote', local: false };
            },
            local: async ({ reciterId, surah } = {}) => {
                const name = pad3(Math.max(1, Math.min(114, Number(surah) || 1))) + '.mp3';
                const has = (await localSet(reciterId)).includes(name);
                return { has, path: has ? await fileUrl(audioDir(reciterId) + '/' + name) : null };
            },
            download: async ({ reciter, surahs } = {}) => {
                if (!reciter || !reciter.id || !reciter.Server) throw new Error('invalid reciter');
                const list = (Array.isArray(surahs) ? surahs : []).map(Number).filter((n) => n >= 1 && n <= 114);
                if (!list.length) throw new Error('no surahs');
                if (navigator.onLine === false) throw new Error('offline');
                const have = new Set(await localSet(reciter.id));
                audioCancel = false;
                let done = 0; let failed = 0;
                for (const n of list) {
                    if (audioCancel) break;
                    const name = pad3(n) + '.mp3';
                    if (!have.has(name)) {
                        try { await Native.download({ url: `${String(reciter.Server).replace(/^http:/i, 'https:')}/${name}`, dest: audioDir(reciter.id) + '/' + name }); } catch (_) { failed++; }
                    }
                    done++;
                    emit('progress', { reciterId: reciter.id, done, total: list.length, failed });
                }
                return { done, total: list.length, failed: Array.from({ length: failed }) };
            },
            onProgress: on('progress'),
            localList: async ({ reciterId } = {}) => { if (!reciterId) return { files: [], bytes: 0 }; const r = await Native.fileInfo({ path: audioDir(reciterId) }); return { files: (r.files || []).sort(), bytes: r.bytes || 0 }; },
            remove: async ({ reciterId } = {}) => { if (!reciterId) throw new Error('invalid reciterId'); await Native.deletePath({ path: audioDir(reciterId) }); return true; },
            removeSurah: async ({ reciterId, surah } = {}) => { await Native.deletePath({ path: audioDir(reciterId) + '/' + pad3(Math.max(1, Math.min(114, Number(surah) || 1))) + '.mp3' }); return true; },
            cancel: async () => { audioCancel = true; return true; },
            probe: async () => ({ bytes: 0, known: 0, total: 0 }),
            storage: async () => ({ totalBytes: 0, reciters: [] }),
            ayahResolve: async ({ key, surah, ayah } = {}) => {
                const name = pad3(surah) + pad3(ayah) + '.mp3';
                const files = await localSet('ayah/' + key);
                return files.includes(name)
                    ? { url: await fileUrl('audio/ayah/' + key + '/' + name), source: 'local', local: true }
                    : { url: null, source: 'missing', local: false };
            },
            ayahDownload: async ({ key, edition, bitrate, ayahs } = {}) => {
                if (navigator.onLine === false) throw new Error('offline');
                audioCancel = false;
                const list = Array.isArray(ayahs) ? ayahs : [];
                const have = new Set(await localSet('ayah/' + key));
                let done = 0; let failed = 0; let skipped = 0;
                for (const { s: sn, a: an, g } of list) {
                    if (audioCancel) break;
                    const name = pad3(sn) + pad3(an) + '.mp3';
                    if (have.has(name)) skipped++;
                    else {
                        try { await Native.download({ url: `https://cdn.islamic.network/quran/audio/${Number(bitrate) || 128}/${edition}/${g}.mp3`, dest: 'audio/ayah/' + key + '/' + name }); }
                        catch (_) { failed++; }
                    }
                    done++;
                    emit('progress', { ayahKey: key, done, total: list.length, failed, kind: 'ayah' });
                }
                return { done, total: list.length, failed: Array.from({ length: failed }), skipped, cancelled: audioCancel };
            },
            ayahList: async ({ key } = {}) => { const r = await Native.fileInfo({ path: 'audio/ayah/' + key }); const files = (r.files || []).filter((f) => /^\d{6}\.mp3$/.test(f)).sort(); return { files, bytes: r.bytes || 0, count: files.length }; },
            ayahRemove: async ({ key } = {}) => { await Native.deletePath({ path: 'audio/ayah/' + key }); return true; },
        },
        packages: {
            list: async () => {
                const out = []; let totalBytes = 0;
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.startsWith('rukn.pack.')) {
                        const bytes = (localStorage.getItem(k) || '').length;
                        out.push({ id: k.slice(10), bytes });
                        totalBytes += bytes;
                    }
                }
                return { packages: out, totalBytes };
            },
            download: async ({ id } = {}) => {
                if (!/^[a-z]{2}\.[a-z0-9-]+$/i.test(String(id || ''))) throw new Error('invalid package id');
                const res = await fetch(`https://api.alquran.cloud/v1/quran/${id}`);
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const payload = await res.json();
                const ayahs = {};
                for (const surah of payload.data.surahs) {
                    for (const ayah of surah.ayahs) ayahs[`${surah.number}:${ayah.numberInSurah}`] = ayah.text;
                }
                const raw = JSON.stringify({ id, ayahs });
                try { localStorage.setItem('rukn.pack.' + id, raw); }
                catch (_) { throw new Error('مساحة التخزين المحلية لا تكفي لهذه الحزمة على هذا الجهاز'); }
                return { id, bytes: raw.length, count: Object.keys(ayahs).length };
            },
            read: async ({ id } = {}) => {
                try {
                    const raw = localStorage.getItem('rukn.pack.' + id);
                    return raw ? JSON.parse(raw) : null;
                } catch (_) { return null; }
            },
            remove: async ({ id } = {}) => { localStorage.removeItem('rukn.pack.' + id); return true; },
            onProgress: () => () => {},
        },
        win: {
            minimize() {}, toggleMaximize() {}, close() { CapApp.exitApp().catch(() => {}); },
            theme: async (dark) => { try { await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }); await StatusBar.setBackgroundColor({ color: dark ? '#0c1117' : '#f6f4ee' }); } catch (_) { /* web */ } return true; },
            setFullscreen: async (on) => { try { await Native.setImmersive({ on: Boolean(on) }); } catch (_) { /* web */ } emit('fs', Boolean(on)); return Boolean(on); },
            toggleFullscreen: async () => false,
            isFullscreen: async () => false,
            onFullscreenChange: on('fs'),
        },
        notify: { on: on('notify'), test: async () => fireTest(settings.get(), (ev) => emit('notify', ev), athanList) },
        navigate: { on: on('navigate') },
        athan: {
            list: athanList,
            import: async () => {
                const r = await Native.pickAudio();
                const sounds = await athanList();
                return r.canceled ? { canceled: true, file: null, sounds } : { canceled: false, file: r.file, sounds };
            },
            remove: async (id) => { await Native.deletePath({ path: 'athan/' + String(id || '').replace(/^custom:/, '').replace(/[\\/]/g, '') }); return athanList(); },
        },
        updates: { check: checkUpdate, dismiss: async (v) => { settings.set('update_dismissed_version', v); return true; }, onAvailable: on('updates') },
        version: async () => APP_VERSION,
        appPath: async () => 'التخزين الداخلي للتطبيق',
        copyText: async (t) => { try { await navigator.clipboard.writeText(String(t ?? '')); return true; } catch (_) { return false; } },
        openExternal: async (url) => { if (/^https?:\/\//i.test(String(url))) { window.open(String(url), '_system'); return true; } return false; },
        downloadFile: async ({ url, filename } = {}) => {
            if (!/^https:\/\//i.test(String(url || ''))) throw new Error('invalid url');
            const clean = String(filename || 'file').replace(/[/\\?%*:|"<>]/g, '_');
            await Native.download({ url, dest: 'downloads/' + clean });
            return { path: 'downloads/' + clean, existed: false };
        },
        openFile: async (p) => { try { await Share.share({ url: await fileUrl(String(p)) }); } catch (_) { /* cancelled */ } return true; },
        saveFileDialog: async ({ url, filename } = {}) => {
            if (!/^https:\/\//i.test(String(url || ''))) throw new Error('invalid url');
            const clean = String(filename || 'file').replace(/[/\\?%*:|"<>]/g, '_');
            await Native.download({ url, dest: 'downloads/' + clean });
            return { path: 'downloads/' + clean, canceled: false };
        },
    };
    window.rukn = api;
    window.__RUKN_MOBILE__ = true;

    /* hardware back button: walk history, then leave the app */
    CapApp.addListener('backButton', () => {
        if (document.querySelector('.reader-fullscreen-exit')) { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
        if (window.history.length > 1 && window.location.hash && window.location.hash !== '#/') window.history.back();
        else CapApp.exitApp();
    }).catch(() => {});
    /* free-sync OAuth deep link -> sync-client */
    CapApp.addListener('appUrlOpen', ({ url }) => {
        if (url && url.startsWith('rukn://auth/callback')) {
            window.dispatchEvent(new CustomEvent('rukn:auth-callback', { detail: { url } }));
        }
    }).catch(() => {});
    CapApp.addListener('appStateChange', ({ isActive }) => { if (isActive) scheduleAll(settings.get()).catch(() => {}); }).catch(() => {});

    /* arm notifications now and check for a newer Android release in the background */
    scheduleAll(settings.get()).catch(() => {});
    setTimeout(async () => {
        const s = settings.get();
        if (!s.update_notifications || navigator.onLine === false) return;
        const r = await checkUpdate();
        if (r.updateAvailable && r.latestVersion !== s.update_dismissed_version) emit('updates', r);
    }, 6000);
    return true;
}
export { Capacitor, isNative, emit };
