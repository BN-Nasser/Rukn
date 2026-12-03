/* Rukn 1.1.20: backup folder round trip (phone bridge), run in a Node vm
 * with a fake localStorage and a fake RuknBackup native plugin. The real
 * folder picker and file copy are native Java and are NOT exercised here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../mobile/src/capacitor-bridge.js', import.meta.url), 'utf8');

function makeLocalStorage(init = {}) {
    const m = new Map(Object.entries(init));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
        key: (i) => [...m.keys()][i] ?? null,
        get length() { return m.size; },
        _m: m,
    };
}
function makeFolder() {
    const folder = { texts: {}, synced: [], access: true };
    folder.plugin = {
        pickFolder: async () => ({ uri: 'content://tree/backup', name: 'RuknBackup' }),
        hasAccess: async () => ({ ok: folder.access }),
        saveText: async ({ name, text }) => { folder.texts[name] = text; },
        readText: async ({ name }) => (name in folder.texts ? { found: true, text: folder.texts[name] } : { found: false }),
        syncFiles: async ({ direction, dirs }) => { folder.synced.push({ direction, dirs }); return { copied: 2, skipped: 1 }; },
    };
    return folder;
}
function boot(localStorage, folder) {
    const win = { addEventListener() {}, dispatchEvent() {}, Capacitor: { Plugins: { RuknBackup: folder.plugin } } };
    const ctx = {
        window: win, localStorage, console, Intl, URL, URLSearchParams, TextDecoder, TextEncoder, Promise, JSON, Date, Math,
        document: { addEventListener() {}, body: {}, getElementById() { return null; }, createElement() { return { style: {} }; } },
        navigator: { userAgent: 'x', language: 'ar' }, location: { href: 'http://localhost/' },
        setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {},
        fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
        Blob: class {}, Response: class {}, crypto: {}, atob, btoa,
    };
    ctx.self = ctx.globalThis = ctx; Object.assign(win, ctx); win.window = win;
    vm.createContext(ctx);
    vm.runInContext(SRC, ctx);
    return win.altaqwaa.backup;
}

const DATA = {
    settings: { Calculation: 'UmmAlQura', theme_name: 'gold', api_token: 'SECRET-TOKEN' },
    'rukn:mobile:khatmah:plan': { startedAt: 'x', pagesPerDay: 5 },
    'rukn:mobile:bookmarks': ['1:1', '2:255'],
    'rukn:mobile:readerState': { surah: 18, ayah: 10 },
    'rukn:mobile:search:history': ['رحمة'],
    'rukn:mobile:quiz:scores': { fiqh: 8 },
    'rukn:mobile:courses:user': [{ id: 'c1' }],
    'rukn:mobile:courses:progress': { c1: 0.5 },
    'rukn:mobile:courses:audioState': { c1: 12 },
    'rukn:mobile:customContent': { adhkar: [{ t: 'ذكر' }] },
    'rukn:mobile:hidden': { books: ['b1'] },
    'rukn:mobile:wird:reminder': { on: true, at: '05:00' },
    'rukn:mobile:athan:custom': [{ file: 'a.mp3' }],
    'rukn:mobile:books:custom': [{ id: 'bk' }],
    'rukn:mobile:books:downloads': { x: { files: ['f.pdf'] } },
    'rukn:mobile:audio:local': { r1: ['1.mp3'] },
};
function seed() {
    const init = {};
    for (const [k, v] of Object.entries(DATA)) init[k] = JSON.stringify(v);
    init['rukn:mobile:auth:session'] = JSON.stringify({ access_token: 'GOOGLE-SESSION' });
    init['rukn:mobile:dl:jobs'] = '[]';
    init['rukn-live-interest'] = '"yes"';
    init['some-other-app-key'] = 'nope';
    return makeLocalStorage(init);
}

test('backup now writes a tagged file without any secret or session', async () => {
    const folder = makeFolder();
    const b = boot(seed(), folder);
    await b.pickFolder();
    const r = await b.backupNow();
    assert.equal(r.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(r.files)), { copied: 2, skipped: 1 });
    assert.deepEqual([...folder.synced[0].dirs], ['books', 'audio', 'athan', 'courses-dl']);
    const text = folder.texts['rukn-backup.json'];
    const snap = JSON.parse(text);
    assert.equal(snap.format, 'rukn-backup');
    assert.equal(snap.version, 1);
    assert.equal(snap.platform, 'android');
    assert.ok(snap.appVersion);
    assert.equal(Object.keys(snap.sections).length, 16);
    assert.equal(snap.sections.settings.api_token, undefined);
    assert.ok(!/SECRET-TOKEN|GOOGLE-SESSION|access_token/.test(text));
    assert.ok(!('rukn:mobile:auth:session' in snap.local));
    assert.ok(!('rukn:mobile:dl:jobs' in snap.local));
    assert.ok(!('some-other-app-key' in snap.local));
    assert.equal(snap.local['rukn-live-interest'], '"yes"');
});

test('round trip: save, wipe (reinstall), pick the same folder, restore', async () => {
    const folder = makeFolder();
    const b1 = boot(seed(), folder);
    await b1.pickFolder();
    await b1.backupNow();

    const fresh = makeLocalStorage();               // reinstall: nothing left
    const b2 = boot(fresh, folder);
    assert.equal((await b2.getState()).hasFolder, false);
    await b2.pickFolder();
    const info = await b2.inspect();
    assert.equal(info.platform, 'android');
    assert.equal(info.sameDevice, true);
    assert.equal(info.sections.length, 16);
    const res = await b2.restore();
    assert.equal(res.ok, true);
    assert.equal(res.sections.length, 16);
    assert.deepEqual(folder.synced.at(-1).direction, 'fromFolder');
    for (const [k, v] of Object.entries(DATA)) {
        const got = JSON.parse(fresh.getItem(k));
        if (k === 'settings') {
            assert.equal(got.theme_name, 'gold');
            assert.equal(got.api_token, undefined);
        } else {
            assert.deepEqual(got, v, k);
        }
    }
    assert.equal(fresh.getItem('rukn:mobile:auth:session'), null);
    assert.equal(fresh.getItem('rukn-live-interest'), '"yes"');
    assert.ok(fresh.getItem('rukn:mobile:backup:undo'));
});

test('restore refuses a foreign file, a newer format, a missing file and a lost folder', async () => {
    const folder = makeFolder();
    const b = boot(makeLocalStorage(), folder);
    await b.pickFolder();
    await assert.rejects(b.inspect(), (e) => e.code === 'not-found');
    folder.texts['rukn-backup.json'] = '{"hello":1}';
    await assert.rejects(b.inspect(), (e) => e.code === 'invalid');
    folder.texts['rukn-backup.json'] = 'not json';
    await assert.rejects(b.restore(), (e) => e.code === 'invalid');
    folder.texts['rukn-backup.json'] = JSON.stringify({ format: 'rukn-backup', version: 99, sections: {} });
    await assert.rejects(b.restore(), (e) => e.code === 'newer');
    folder.access = false;
    await assert.rejects(b.backupNow(), (e) => e.code === 'no-access');
    const noFolder = boot(makeLocalStorage(), makeFolder());
    await assert.rejects(noFolder.backupNow(), (e) => e.code === 'no-folder');
});

test('a desktop backup restores the shared sections, not phone-only keys or files', async () => {
    const folder = makeFolder();
    folder.texts['rukn-backup.json'] = JSON.stringify({
        format: 'rukn-backup', version: 1, appVersion: '1.1.20', platform: 'linux', savedAt: 'x',
        sections: { bookmarks: ['3:3'], settings: { theme_name: 'night' }, notASection: { a: 1 } },
        local: { 'rukn:mobile:hidden': '{"evil":true}' },
    });
    const ls = makeLocalStorage({ settings: JSON.stringify({ volume: 7 }) });
    const b = boot(ls, folder);
    await b.pickFolder();
    const info = await b.inspect();
    assert.equal(info.sameDevice, false);
    assert.deepEqual([...info.sections].sort(), ['bookmarks', 'settings']);
    const res = await b.restore();
    assert.deepEqual([...res.sections].sort(), ['bookmarks', 'settings']);
    assert.deepEqual(JSON.parse(ls.getItem('rukn:mobile:bookmarks')), ['3:3']);
    assert.deepEqual(JSON.parse(ls.getItem('settings')), { volume: 7, theme_name: 'night' });
    assert.equal(ls.getItem('rukn:mobile:hidden'), null);
    assert.equal(folder.synced.length, 0);
});
