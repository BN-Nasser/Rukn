// Rukn mobile audio downloads tests — v1.1.17
// Run: node --test test/mobile-audio-downloads-1-1-17.test.mjs
// Loads mobile/src/capacitor-bridge.js in a vm context with DOM /
// localStorage / fetch shims plus a FAKE Capacitor Filesystem plugin
// (in-memory files) and a fake mp3quran CDN, so the whole download →
// localList → resolve (local-first) → remove loop is verified without
// a device. The bridge's long timers are unref'd, so the process exits fast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const bridgeSrc = fs.readFileSync(path.join(repoRoot, 'mobile', 'src', 'capacitor-bridge.js'), 'utf8');

const RECITER = { id: 131, name: 'مشاري العفاسي', Server: 'https://server11.mp3quran.net/afs', rewaya: 'حفص عن عاصم' };
const MP3 = new TextEncoder().encode('fake-mp3-bytes');

/* ---------------- fake Capacitor Filesystem (in-memory) ---------------- */

function makeFilesystem() {
    const files = new Map(); // relPath -> Uint8Array
    return {
        _files: files,
        async stat({ path: p }) {
            if (!files.has(p)) throw new Error('not found: ' + p);
            return { uri: 'file:///data/user/0/org.rukn.Rukn/files/' + p };
        },
        async writeFile({ path: p, data, append }) {
            const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
            if (append && files.has(p)) {
                const prev = files.get(p);
                const merged = new Uint8Array(prev.length + bytes.length);
                merged.set(prev);
                merged.set(bytes, prev.length);
                files.set(p, merged);
            } else {
                files.set(p, bytes);
            }
            return {};
        },
        async deleteFile({ path: p }) { files.delete(p); return {}; },
        async rmdir({ path: p, recursive }) {
            if (recursive) {
                for (const k of [...files.keys()]) {
                    if (k.startsWith(p + '/')) files.delete(k);
                }
            }
            return {};
        },
        async getUri({ path: p }) {
            return { uri: 'file:///data/user/0/org.rukn.Rukn/files' + (p ? '/' + p : '') };
        },
    };
}

/* ---------------- vm harness ---------------- */

function makeLocalStorage(seed = {}) {
    const store = new Map(Object.entries(seed));
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
        clear: () => store.clear(),
        _store: store,
    };
}

// fetch stub: the mp3quran CDN serves fake bytes; surah 002 fails with
// 404 when failSurah2 is set (to exercise partial failure). Everything
// else is a 404 (datasets are not needed by these tests).
function makeFetch({ failSurah2 = false } = {}) {
    let mp3Calls = 0;
    const fetchFn = (url) => {
        const u = String(url);
        if (u.startsWith(RECITER.Server + '/')) {
            mp3Calls++;
            if (failSurah2 && u.endsWith('/002.mp3')) {
                return Promise.resolve({
                    ok: false, status: 404,
                    headers: { get: () => null },
                    json: async () => { throw new Error('404'); },
                    text: async () => '',
                    arrayBuffer: async () => new ArrayBuffer(0),
                });
            }
            return Promise.resolve({
                ok: true, status: 200,
                headers: { get: (h) => (String(h).toLowerCase() === 'content-length' ? String(MP3.length) : null) },
                json: async () => ({}),
                text: async () => '',
                arrayBuffer: async () => MP3.buffer.slice(MP3.byteOffset, MP3.byteOffset + MP3.byteLength),
            });
        }
        return Promise.resolve({
            ok: false, status: 404,
            headers: { get: () => null },
            json: async () => { throw new Error('404'); },
            text: async () => '',
            arrayBuffer: async () => new ArrayBuffer(0),
        });
    };
    fetchFn.mp3Calls = () => mp3Calls;
    return fetchFn;
}

function loadBridge({ filesystem = null, fetchFn = null, seedStorage = {} } = {}) {
    const localStorage = makeLocalStorage(seedStorage);
    const fetchStub = fetchFn || makeFetch();
    const context = {
        console,
        setTimeout, clearTimeout, setInterval, clearInterval,
        URL, URLSearchParams, TextEncoder, TextDecoder, Blob, Response,
        DecompressionStream, crypto: globalThis.crypto, btoa, atob,
        navigator: { onLine: true },
        localStorage,
        fetch: fetchStub,
        location: { hash: '#/', href: 'https://localhost/' },
        history: { length: 1, back() {} },
        addEventListener() {},
        dispatchEvent() { return true; },
        document: {
            documentElement: { dataset: {}, style: { setProperty() {} } },
            addEventListener() {},
            removeEventListener() {},
            createElement: () => ({ style: {}, setAttribute() {}, click() {}, files: [] }),
            body: { appendChild() {}, removeChild() {} },
        },
        CustomEvent: class CustomEvent {
            constructor(type, opts) { this.type = type; this.detail = opts && opts.detail; }
        },
    };
    context.window = context;
    if (filesystem) {
        context.Capacitor = {
            Plugins: { Filesystem: filesystem },
            convertFileSrc: (p) => 'capacitor://localhost/_capacitor_file_' + String(p),
        };
    }
    vm.createContext(context);
    vm.runInContext(bridgeSrc, context, { filename: 'capacitor-bridge.js' });
    return { context, localStorage, fetchStub, filesystem };
}

// Objects built inside the vm context carry that realm's prototypes, so
// deepStrictEqual rejects them — normalize through JSON first.
const plain = (v) => JSON.parse(JSON.stringify(v));

/* ---------------- tests ---------------- */

test('settings: mushaf defaults mirror the desktop (1.1.17)', async () => {
    const { context } = loadBridge();
    const settings = await context.altaqwaa.settings.get();
    assert.equal(settings.mushaf_color, 'dark');
    assert.equal(settings.mushaf_fill_page, false);
    assert.equal(settings.mushaf_tafsir, 'mouaser');
    assert.equal(settings.mushaf_reciter, 0);
    // A valid value round-trips through set().
    await context.altaqwaa.settings.set('mushaf_color', 'cream');
    assert.equal((await context.altaqwaa.settings.get()).mushaf_color, 'cream');
    // A stored invalid value normalizes to 'dark' on a fresh load
    // (desktop sanitize() parity).
    const seeded = loadBridge({
        seedStorage: { settings: JSON.stringify({ mushaf_color: 'pink', mushaf_tafsir: 'ibn-kathir', mushaf_reciter: -3 }) },
    });
    const reloaded = await seeded.context.altaqwaa.settings.get();
    assert.equal(reloaded.mushaf_color, 'dark');
    assert.equal(reloaded.mushaf_tafsir, 'mouaser');
    assert.equal(reloaded.mushaf_reciter, 0);
});

test('audio.download({ surahs }) loops, records the map, localList shape { files }', async () => {
    const { context, filesystem, fetchStub } = loadBridge({ filesystem: makeFilesystem() });
    const audio = context.altaqwaa.audio;

    // Capital `Server` (the real mp3quran.json shape) must build the URL.
    const res = await audio.download({ reciter: RECITER, surahs: [1, 2, 3] });
    assert.deepEqual(plain(res), { done: 3, total: 3, failed: [] });
    assert.equal(fetchStub.mp3Calls(), 3);
    assert.ok(filesystem._files.has('audio/131/001.mp3'));
    assert.ok(filesystem._files.has('audio/131/002.mp3'));
    assert.ok(filesystem._files.has('audio/131/003.mp3'));

    // Desktop shape: { files: [...] } for one reciter…
    assert.deepEqual(plain(await audio.localList({ reciterId: 131 })), { files: ['001.mp3', '002.mp3', '003.mp3'] });
    // …and the whole map with no reciterId (backward-compat).
    assert.deepEqual(plain(await audio.localList()), { 131: ['001.mp3', '002.mp3', '003.mp3'] });

    // A second download skips already-local surahs (no new fetches).
    const again = await audio.download({ reciter: RECITER, surahs: [1, 2, 3] });
    assert.deepEqual(plain(again), { done: 3, total: 3, failed: [] });
    assert.equal(fetchStub.mp3Calls(), 3, 'no re-download of local surahs');
});

test('audio.download: single { surah } still works (backward-compat)', async () => {
    const { context, filesystem } = loadBridge({ filesystem: makeFilesystem() });
    const audio = context.altaqwaa.audio;
    const res = await audio.download({ reciter: RECITER, surah: 5 });
    assert.deepEqual(plain(res), { done: 1, total: 1, failed: [] });
    assert.ok(filesystem._files.has('audio/131/005.mp3'));
    assert.deepEqual(plain(await audio.localList({ reciterId: 131 })), { files: ['005.mp3'] });
});

test('audio.download: partial failure keeps progress and records only the good files', async () => {
    const { context, filesystem } = loadBridge({
        filesystem: makeFilesystem(),
        fetchFn: makeFetch({ failSurah2: true }),
    });
    const audio = context.altaqwaa.audio;
    const seen = [];
    const unsub = audio.onProgress((p) => seen.push(plain(p)));
    const res = await audio.download({ reciter: RECITER, surahs: [1, 2, 3] });
    unsub();
    assert.equal(res.done, 2);
    assert.equal(res.total, 3);
    assert.deepEqual(plain(res.failed), [2]);
    assert.deepEqual(plain(await audio.localList({ reciterId: 131 })), { files: ['001.mp3', '003.mp3'] });
    assert.ok(!filesystem._files.has('audio/131/002.mp3'));
    // The global progress listener saw every step, ending failed: 1.
    assert.ok(seen.length >= 3, 'progress events fired, got ' + seen.length);
    assert.equal(seen[seen.length - 1].done, 2);
    assert.equal(seen[seen.length - 1].failed, 1);
    assert.equal(seen[seen.length - 1].reciterId, 131);
});

test('audio.download: opts.onProgress receives { done, total, failed } per surah', async () => {
    const { context } = loadBridge({ filesystem: makeFilesystem() });
    const progress = [];
    const res = await context.altaqwaa.audio.download({
        reciter: RECITER, surahs: [1, 2],
        onProgress: (p) => progress.push(plain(p)),
    });
    assert.equal(res.done, 2);
    assert.deepEqual(progress, [
        { reciterId: 131, done: 1, total: 2, failed: 0 },
        { reciterId: 131, done: 2, total: 2, failed: 0 },
    ]);
});

test('audio.resolve prefers local when downloaded, remote otherwise', async () => {
    const { context } = loadBridge({ filesystem: makeFilesystem() });
    const audio = context.altaqwaa.audio;
    await audio.download({ reciter: RECITER, surahs: [1] });

    const local = await audio.resolve({ reciter: RECITER, surah: 1 });
    assert.equal(local.source, 'local');
    assert.equal(local.local, true);
    assert.ok(local.url.includes('audio/131/001.mp3'), 'local url: ' + local.url);

    const remote = await audio.resolve({ reciter: RECITER, surah: 4 });
    assert.equal(remote.source, 'remote');
    assert.equal(remote.local, false);
    assert.equal(remote.url, 'https://server11.mp3quran.net/afs/004.mp3');

    // No server at all and nothing local: a clear rejection, not a crash.
    await assert.rejects(() => audio.resolve({ reciter: { id: 999 }, surah: 1 }), /لا يوجد رابط صوتي/);
});

test('audio.remove clears the map and the files (whole reciter + one surah)', async () => {
    const { context, filesystem } = loadBridge({ filesystem: makeFilesystem() });
    const audio = context.altaqwaa.audio;
    await audio.download({ reciter: RECITER, surahs: [1, 2, 3] });

    // One surah: only that file + map entry go.
    await audio.remove({ reciterId: 131, surah: 2 });
    assert.deepEqual(plain(await audio.localList({ reciterId: 131 })), { files: ['001.mp3', '003.mp3'] });
    assert.ok(!filesystem._files.has('audio/131/002.mp3'));
    assert.ok(filesystem._files.has('audio/131/001.mp3'));

    // Whole reciter: every file + the map entry go.
    await audio.remove({ reciterId: 131 });
    assert.deepEqual(plain(await audio.localList({ reciterId: 131 })), { files: [] });
    assert.deepEqual(plain(await audio.localList()), {});
    assert.equal(filesystem._files.size, 0);

    // The old positional form remove(reciterId, surah) still works.
    await audio.download({ reciter: RECITER, surahs: [7] });
    await audio.remove(131, 7);
    assert.deepEqual(plain(await audio.localList({ reciterId: 131 })), { files: [] });
});

test('audio.localList: old raw-map shape is understood, stale entries are pruned', async () => {
    // No Filesystem plugin: the stored map is returned as-is.
    const seeded = loadBridge({
        seedStorage: { 'rukn:mobile:audio:local': JSON.stringify({ 131: ['001.mp3', '002.mp3'] }) },
    });
    assert.deepEqual(
        plain(await seeded.context.altaqwaa.audio.localList({ reciterId: 131 })),
        { files: ['001.mp3', '002.mp3'] },
    );

    // With a Filesystem plugin, an entry whose file is gone is pruned.
    const withFs = loadBridge({
        filesystem: makeFilesystem(),
        seedStorage: { 'rukn:mobile:audio:local': JSON.stringify({ 131: ['001.mp3'] }) },
    });
    assert.deepEqual(
        plain(await withFs.context.altaqwaa.audio.localList({ reciterId: 131 })),
        { files: [] },
    );
    assert.deepEqual(plain(await withFs.context.altaqwaa.audio.localList()), {});
});

test('audio.local accepts the renderer object shape { reciterId, surah }', async () => {
    const { context } = loadBridge({ filesystem: makeFilesystem() });
    const audio = context.altaqwaa.audio;
    await audio.download({ reciter: RECITER, surahs: [1] });
    const hit = await audio.local({ reciterId: 131, surah: 1 });
    assert.equal(hit.exists, true);
    assert.ok(hit.url.includes('audio/131/001.mp3'));
    const miss = await audio.local({ reciterId: 131, surah: 9 });
    assert.equal(miss.exists, false);
});
