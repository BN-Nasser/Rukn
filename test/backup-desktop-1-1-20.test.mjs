/* Rukn 1.1.20: backup folder round trip (desktop main-process service),
 * run in plain Node against temp dirs with an injected folder picker.
 * The native dialog and the renderer preload are NOT exercised here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BackupService from '../electron/services/backup.service.mjs';

function makeWorld() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-backup-test-'));
    const data = path.join(root, 'data');
    const folder = path.join(root, 'picked-folder');
    fs.mkdirSync(folder, { recursive: true });
    const service = new BackupService({
        userDataDir: data,
        appVersion: '1.1.20',
        platform: 'linux',
        pickDirectory: async () => ({ canceled: false, path: folder, name: 'picked-folder' }),
    });
    return { root, data, folder, service };
}

function seedStores(data) {
    fs.mkdirSync(path.join(data, 'library'), { recursive: true });
    fs.mkdirSync(path.join(data, 'courses'), { recursive: true });
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
        Calculation: 'UmmAlQura', theme_name: 'gold-dark', dark_mode: true,
        api_token: 'SECRET-TOKEN', supabase_session: 'SECRET-SESSION',
    }));
    fs.writeFileSync(path.join(data, 'hidden.json'), JSON.stringify({ books: ['book:x'], bookFolders: [], courses: [], adhkar: [], seer: [] }));
    fs.writeFileSync(path.join(data, 'reader-state.json'), JSON.stringify({ doc1: { page: 42, bookmarks: [3] } }));
    fs.writeFileSync(path.join(data, 'library', 'bookmarks.json'), JSON.stringify(['item-1', 'item-2']));
    fs.writeFileSync(path.join(data, 'library', 'search_history.json'), JSON.stringify(['صلاة', 'زكاة']));
    fs.writeFileSync(path.join(data, 'quiz_scores.json'), JSON.stringify({ best: 9 }));
    fs.writeFileSync(path.join(data, 'courses', 'courses-user.json'), JSON.stringify({ people: [{ id: 'p1' }] }));
    fs.writeFileSync(path.join(data, 'courses', 'courses-progress.json'), JSON.stringify({ watched: { 'p1:c1:v1': true } }));
    fs.writeFileSync(path.join(data, 'custom-content.json'), JSON.stringify([{ id: 'c1', title: 'محتوى' }]));
    fs.writeFileSync(path.join(data, 'downloads_manifest.json'), JSON.stringify(['/tmp/card.pdf']));
}

const RENDERER_LOCAL = {
    'rukn-khatmah-v1': JSON.stringify({ plan: { startSurah: 1 }, reminder: '20:00' }),
    'rukn-habits-v1': JSON.stringify([{ id: 'h1', name: 'قيام' }]),
    'rukn-live-interest': '1',
    'rukn-sync-config-v1': 'SYNC-SECRET',
    'rukn-account-v1': 'ACCOUNT-PROFILE',
    'rukn-device-id-v1': 'DEVICE-ID',
    'unrelated-key': 'x',
};

test('desktop backup: snapshot carries every store, no secrets, folder picker state', async () => {
    const { data, folder, service } = makeWorld();
    seedStores(data);
    assert.equal(service.getState().hasFolder, false);
    await service.pickFolder();
    const st = service.getState();
    assert.equal(st.hasFolder, true);
    assert.equal(st.folderName, 'picked-folder');
    assert.equal(st.accessOk, true);

    const r = await service.backupNow(RENDERER_LOCAL);
    assert.equal(r.ok, true);

    const snap = JSON.parse(fs.readFileSync(path.join(folder, 'rukn-backup.json'), 'utf8'));
    assert.equal(snap.format, 'rukn-backup');
    assert.equal(snap.version, 1);
    assert.equal(snap.appVersion, '1.1.20');
    assert.equal(snap.platform, 'linux');

    // every store section
    assert.equal(snap.sections.settings.Calculation, 'UmmAlQura');
    assert.equal(snap.sections.hidden.books[0], 'book:x');
    assert.equal(snap.sections.readerState.doc1.page, 42);
    assert.deepEqual([...snap.sections.bookmarks].sort(), ['item-1', 'item-2']);
    assert.deepEqual(snap.sections.searchHistory, ['صلاة', 'زكاة']);
    assert.equal(snap.sections.quizScores.best, 9);
    assert.equal(snap.sections.coursesUser.people[0].id, 'p1');
    assert.equal(snap.sections.coursesProgress.watched['p1:c1:v1'], true);
    assert.equal(snap.sections.customContent[0].id, 'c1');
    assert.deepEqual(snap.sections.downloadsManifest, ['/tmp/card.pdf']);
    assert.equal(snap.sections.khatmah.plan.startSurah, 1);

    // no secrets anywhere
    const blob = JSON.stringify(snap);
    assert.ok(!blob.includes('SECRET-TOKEN'), 'settings token leaked');
    assert.ok(!blob.includes('SECRET-SESSION'), 'settings session leaked');
    assert.ok(!blob.includes('SYNC-SECRET'), 'sync config leaked');
    assert.ok(!blob.includes('ACCOUNT-PROFILE'), 'account profile leaked');
    assert.ok(!blob.includes('DEVICE-ID'), 'device id leaked');

    // local keeps plain user keys, drops the khatmah duplicate and non-rukn keys
    assert.equal(snap.local['rukn-habits-v1'], RENDERER_LOCAL['rukn-habits-v1']);
    assert.equal(snap.local['rukn-live-interest'], '1');
    assert.equal(snap.local['rukn-khatmah-v1'], undefined);
    assert.equal(snap.local['unrelated-key'], undefined);
});

test('desktop backup: full round trip — wipe, restore, everything back', async () => {
    const { data, folder, service } = makeWorld();
    seedStores(data);
    fs.mkdirSync(path.join(data, 'books', 'user'), { recursive: true });
    fs.writeFileSync(path.join(data, 'books', 'user', 'my-book.pdf'), 'PDF-BYTES-1');
    fs.mkdirSync(path.join(data, 'athan'), { recursive: true });
    fs.writeFileSync(path.join(data, 'athan', 'custom_adhan.mp3'), 'MP3-BYTES');
    await service.pickFolder();
    const r1 = await service.backupNow(RENDERER_LOCAL);
    assert.equal(r1.files.copied, 2);

    // wipe everything (reinstall)
    fs.rmSync(data, { recursive: true, force: true });

    let reloaded = 0;
    const service2 = new BackupService({
        userDataDir: data,
        appVersion: '1.1.20',
        platform: 'linux',
        pickDirectory: async () => ({ canceled: false, path: folder, name: 'picked-folder' }),
        onRestored: () => { reloaded++; },
    });
    await service2.pickFolder();

    const info = await service2.inspect();
    assert.equal(info.sameDevice, true);
    assert.equal(info.appVersion, '1.1.20');
    assert.ok(info.sections.includes('settings'));
    assert.ok(info.sections.includes('khatmah'));

    const r2 = await service2.restore(RENDERER_LOCAL);
    assert.equal(r2.ok, true);
    assert.equal(reloaded, 1, 'onRestored hook must fire once');

    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).theme_name, 'gold-dark');
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'hidden.json'), 'utf8')).books[0], 'book:x');
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'reader-state.json'), 'utf8')).doc1.page, 42);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'library', 'bookmarks.json'), 'utf8')), ['item-1', 'item-2']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'quiz_scores.json'), 'utf8')).best, 9);
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'courses', 'courses-user.json'), 'utf8')).people[0].id, 'p1');

    // renderer gets khatmah + desktop local keys back for application
    assert.deepEqual(JSON.parse(r2.local['rukn-khatmah-v1']), { plan: { startSurah: 1 }, reminder: '20:00' });
    assert.equal(r2.local['rukn-habits-v1'], RENDERER_LOCAL['rukn-habits-v1']);

    // files came back
    assert.equal(fs.readFileSync(path.join(data, 'books', 'user', 'my-book.pdf'), 'utf8'), 'PDF-BYTES-1');
    assert.equal(fs.readFileSync(path.join(data, 'athan', 'custom_adhan.mp3'), 'utf8'), 'MP3-BYTES');
    assert.equal(r2.files.copied, 2);

    // undo snapshot exists
    const undo = JSON.parse(fs.readFileSync(path.join(data, 'backup-undo.json'), 'utf8'));
    assert.equal(undo.format, 'rukn-backup');
});

test('desktop backup: error codes and the newer-version guard', async () => {
    const { data, folder, service } = makeWorld();
    seedStores(data);
    await assert.rejects(() => service.backupNow({}), (e) => e.code === 'no-folder');
    await service.pickFolder();
    await assert.rejects(() => service.inspect(), (e) => e.code === 'not-found');

    fs.writeFileSync(path.join(folder, 'rukn-backup.json'), '{broken');
    await assert.rejects(() => service.inspect(), (e) => e.code === 'invalid');
    fs.writeFileSync(path.join(folder, 'rukn-backup.json'), JSON.stringify({ format: 'other' }));
    await assert.rejects(() => service.inspect(), (e) => e.code === 'invalid');
    fs.writeFileSync(path.join(folder, 'rukn-backup.json'), JSON.stringify({
        format: 'rukn-backup', version: 99, sections: {},
    }));
    await assert.rejects(() => service.inspect(), (e) => e.code === 'newer');

    // cancelled picker
    const s2 = new BackupService({ userDataDir: data, pickDirectory: async () => ({ canceled: true }) });
    await assert.rejects(() => s2.pickFolder(), (e) => e.code === 'cancelled');

    // lost access
    const s3 = new BackupService({ userDataDir: data, pickDirectory: async () => ({ canceled: false, path: path.join(folder, 'gone') }) });
    await s3.pickFolder();
    await assert.rejects(() => s3.backupNow({}), (e) => e.code === 'no-access');
});

test('desktop backup: an Android backup restores shared sections only', async () => {
    const { data, folder, service } = makeWorld();
    seedStores(data);
    await service.pickFolder();
    /* Android-shaped snapshot: platform android, mobile local keys, and a
     * shared khatmah section. */
    fs.writeFileSync(path.join(folder, 'rukn-backup.json'), JSON.stringify({
        format: 'rukn-backup', version: 1, appVersion: '1.1.20', platform: 'android',
        savedAt: new Date().toISOString(),
        sections: {
            settings: { theme_name: 'light', api_token: 'LEAK-ME-NOT' },
            khatmah: { plan: { startSurah: 2 } },
            hidden: { books: ['book:android'], bookFolders: [], courses: [], adhkar: [], seer: [] },
            booksDownloads: { mobileOnly: true },
        },
        local: { 'rukn:mobile:wird:reminder': '"20:00"' },
        fileDirs: ['books', 'audio', 'athan', 'courses-dl'],
    }));

    const info = await service.inspect();
    assert.equal(info.sameDevice, false);
    assert.deepEqual([...info.sections].sort(), ['hidden', 'khatmah', 'settings']);

    const r = await service.restore({});
    assert.equal(r.ok, true);
    // shared sections applied; mobile-only sections skipped silently
    assert.deepEqual([...r.sections].sort(), ['hidden', 'khatmah', 'settings']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).theme_name, 'light');
    assert.ok(!fs.readFileSync(path.join(data, 'settings.json'), 'utf8').includes('LEAK-ME-NOT'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'hidden.json'), 'utf8')).books[0], 'book:android');
    // khatmah rides back to the renderer; the Android local block does NOT
    assert.deepEqual(JSON.parse(r.local['rukn-khatmah-v1']), { plan: { startSurah: 2 } });
    assert.equal(r.local['rukn:mobile:wird:reminder'], undefined);
    // files never move cross-platform
    assert.equal(r.files.copied, 0);
});

test('desktop backup: a Windows backup restores local keys on Linux', async () => {
    const { data, folder, service } = makeWorld();
    seedStores(data);
    await service.pickFolder();
    fs.writeFileSync(path.join(folder, 'rukn-backup.json'), JSON.stringify({
        format: 'rukn-backup', version: 1, appVersion: '1.1.20', platform: 'win32',
        savedAt: new Date().toISOString(),
        sections: { hidden: { books: ['book:win'], bookFolders: [], courses: [], adhkar: [], seer: [] } },
        local: { 'rukn-habits-v1': '[{"id":"win-habit"}]', 'rukn-sync-queue-v1': 'SYNC-SECRET' },
        fileDirs: [],
    }));
    const r = await service.restore({});
    assert.equal(r.local['rukn-habits-v1'], '[{"id":"win-habit"}]');
    assert.equal(r.local['rukn-sync-queue-v1'], undefined, 'sync keys never restore');
    // cross-OS desktop: sections yes, files no
    assert.equal(r.files.copied, 0);
});

test('desktop backup: auto-save is light and honors the auto toggle', async () => {
    const { data, folder, service } = makeWorld();
    seedStores(data);
    await service.pickFolder();
    const r = await service.autoSave(RENDERER_LOCAL);
    assert.equal(r.ok, true);
    assert.ok(fs.existsSync(path.join(folder, 'rukn-backup.json')));
    assert.ok(!fs.existsSync(path.join(folder, 'rukn-files')), 'auto-save never syncs files');
    assert.ok(service.getState().lastSavedAt);
    service.setAuto(false);
    assert.equal(service.getState().auto, false);
    service.setAuto(true);
});
