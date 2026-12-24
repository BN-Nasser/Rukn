import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    DRIVE_SECTIONS, DRIVE_CATALOG, DRIVE_SCOPE, buildDrivePayload,
    mergeDrivePayloads, mergeNotes, driveApplyPlan, validateDrivePayload,
} from '../renderer/src/lib/drive-core.js';
import {
    SYNC_SECTIONS, SYNC_TIER1_CATALOG, collectSections,
    buildSyncPayload, mergeSyncPayloads,
} from '../renderer/src/lib/sync-core.js';

const settings = {
    bg_wallpaper: 'golden-arch', theme_name: 'emerald', dark_mode: true,
    custom_tasbih: ['أستغفر الله'],
    custom_adhkar: {
        version: 1,
        groups: [{ id: 'g1', name: 'مجموعتي', scene: 'tasbih', background: 'oasis', createdAt: 1, updatedAt: 10 }],
        items: [{ id: 'i1', adhkar: 'ذكري', repetition: 7, placements: [{ category: 'morning', position: 1 }], createdAt: 1, updatedAt: 10 }],
    },
    fasting_log: { '2026-12-24': true },
    prayer_log: { '2026-12-24': { fajr: true } },
    sadaqah_log: {}, good_deeds_log: {},
    daily_intention: { date: '2026-12-24', text: 'نية' },
    backup_folder: '/home/mo/backup', courses_download_folder: '/home/mo/courses',
};
const notes = JSON.stringify({
    '2:255': { surah: 2, ayah: 255, text: 'ملاحظة آية الكرسي', updatedAt: '2026-12-24T10:00:00Z' },
    '36:1': { surah: 36, ayah: 1, text: 'يس', updatedAt: '2026-12-24T09:00:00Z' },
});

test('tier1 maximized: logs + custom adhkar sync, machine keys still excluded', () => {
    assert.ok(SYNC_SECTIONS.includes('logs'));
    const sections = collectSections({ settings, local: {}, bookmarks: [] });
    assert.equal(sections.logs.fasting_log['2026-12-24'], true);
    assert.equal(sections.adhkar.custom_adhkar.groups[0].name, 'مجموعتي');
    const text = JSON.stringify(sections);
    assert.ok(!text.includes('/home/mo') && !text.includes('backup_folder'));
    assert.equal(SYNC_TIER1_CATALOG.length, SYNC_SECTIONS.length);
});

test('tier1 merge: logs union per day, custom adhkar union by id newer wins', () => {
    const mk = (iso, mutate) => {
        const { payload } = buildSyncPayload({ settings: structuredClone(settings), local: {}, bookmarks: [], now: new Date(iso) });
        mutate(payload);
        return payload;
    };
    const a = mk('2026-12-24T10:00:00Z', () => {});
    const b = mk('2026-12-24T11:00:00Z', (p) => {
        p.sections.logs.data.fasting_log = { '2026-12-23': true };
        p.sections.logs.data.prayer_log = { '2026-12-24': { dhuhr: true } };
        p.sections.adhkar.data.custom_adhkar.items[0].adhkar = 'ذكري المعدّل';
        p.sections.adhkar.data.custom_adhkar.items[0].updatedAt = 99;
        p.sections.adhkar.data.custom_adhkar.groups.push(
            { id: 'g2', name: 'تانية', scene: 'morning', background: 'dawn-gold', createdAt: 2, updatedAt: 20 });
    });
    const merged = mergeSyncPayloads(a, b);
    assert.deepEqual(Object.keys(merged.sections.logs.data.fasting_log).sort(), ['2026-12-23', '2026-12-24']);
    assert.deepEqual(merged.sections.logs.data.prayer_log['2026-12-24'], { fajr: true, dhuhr: true });
    assert.equal(merged.sections.adhkar.data.custom_adhkar.items[0].adhkar, 'ذكري المعدّل');
    assert.equal(merged.sections.adhkar.data.custom_adhkar.groups.length, 2);
});

test('drive payload: notes/custom/backgrounds only, no machine paths', () => {
    const { payload } = buildDrivePayload({ settings, notes, deviceId: 'dev-a' });
    assert.deepEqual(Object.keys(payload.sections).sort(), [...DRIVE_SECTIONS].sort());
    const text = JSON.stringify(payload);
    assert.ok(text.includes('ملاحظة آية الكرسي'));
    assert.ok(!text.includes('/home/mo') && !text.includes('backup_folder'));
    const plan = driveApplyPlan(payload);
    assert.equal(plan.notes['2:255'].text, 'ملاحظة آية الكرسي');
    assert.equal(plan.settings.bg_wallpaper, 'golden-arch');
    assert.equal(plan.settings.custom_adhkar.items[0].adhkar, 'ذكري');
    assert.equal(DRIVE_CATALOG.length, 4); /* notes, custom, backgrounds, backup */
});

test('drive disabled sections omitted (opt-in per section)', () => {
    const { payload } = buildDrivePayload({ settings, notes, enabled: { notes: false } });
    assert.ok(!payload.sections.notes);
    assert.ok(payload.sections.customAdhkar);
});

test('notes merge: per-ayah newer wins, tombstone deletes, edit resurrects', () => {
    const a = { items: { '2:255': { surah: 2, ayah: 255, text: 'قديمة', updatedAt: '2026-12-24T10:00:00Z' } }, removed: {} };
    const b = {
        items: { '2:255': { surah: 2, ayah: 255, text: 'جديدة', updatedAt: '2026-12-24T12:00:00Z' } },
        removed: { '36:1': '2026-12-24T11:00:00Z' },
    };
    const c = { items: { '36:1': { surah: 36, ayah: 1, text: 'يس', updatedAt: '2026-12-24T09:00:00Z' } }, removed: {} };
    const merged = mergeNotes(mergeNotes(a, b), c);
    assert.equal(merged.items['2:255'].text, 'جديدة');
    assert.ok(!merged.items['36:1'], 'tombstone newer than note deletes');
    const revived = mergeNotes(merged, {
        items: { '36:1': { surah: 36, ayah: 1, text: 'يس من جديد', updatedAt: '2026-12-24T13:00:00Z' } }, removed: {},
    });
    assert.equal(revived.items['36:1'].text, 'يس من جديد');
});

test('drive merge: backgrounds LWW, custom union, hostile payload refused', () => {
    const mk = (iso, mutate) => {
        const { payload } = buildDrivePayload({ settings: structuredClone(settings), notes, now: new Date(iso) });
        mutate(payload);
        return payload;
    };
    const a = mk('2026-12-24T10:00:00Z', (p) => { p.sections.backgrounds.data.bg_wallpaper = 'royal-indigo'; });
    const b = mk('2026-12-24T11:00:00Z', (p) => {
        p.sections.backgrounds.updatedAt = '2026-12-24T09:00:00.000Z';
        p.sections.customAdhkar.data.custom_tasbih = ['سبحان الله'];
    });
    const merged = mergeDrivePayloads(a, b);
    assert.equal(merged.sections.backgrounds.data.bg_wallpaper, 'royal-indigo');
    assert.deepEqual(merged.sections.customAdhkar.data.custom_tasbih.sort(), ['أستغفر الله', 'سبحان الله'].sort());

    const hostile = structuredClone(a);
    hostile.sections.videos = { updatedAt: a.updatedAt, deviceId: 'x', data: {} };
    assert.throws(() => validateDrivePayload(hostile), /unknown drive section/);
    const secret = structuredClone(a);
    secret.sections.notes.data.items['1:1'] = { surah: 1, ayah: 1, text: 'ghp_' + 'x'.repeat(30), updatedAt: '' };
    assert.throws(() => validateDrivePayload(secret), (e) => e.code === 'secret');
});

test('drive contract: appdata scope only, catalog in UI, opt-in wording', () => {
    assert.equal(DRIVE_SCOPE, 'https://www.googleapis.com/auth/drive.appdata');
    const client = fs.readFileSync(new URL('../renderer/src/lib/drive-client.js', import.meta.url), 'utf8');
    assert.match(client, /spaces=appDataFolder/);
    assert.match(client, /parents: \['appDataFolder'\]/);
    assert.ok(!/auth\/drive['"`\s]/.test(client.replace('drive.appdata', '')), 'no broad drive scope');
    assert.ok(!/client_secret/.test(client), 'no client secret');
    const card = fs.readFileSync(new URL('../renderer/src/components/DriveSyncCard.jsx', import.meta.url), 'utf8');
    assert.match(card, /اختياري/);
    assert.match(card, /appDataFolder/);
    assert.match(card, /15GB|مساحة Google/);
    const ui = fs.readFileSync(new URL('../renderer/src/components/SyncSettings.jsx', import.meta.url), 'utf8');
    assert.match(ui, /الطبقة الأولى/);
    assert.match(ui, /DriveSyncCard/);
    assert.ok(!ui.includes('<li><Ban size={15} /> ملاحظات الآيات</li>'), 'notes no longer never-sync');
});
