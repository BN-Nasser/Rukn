/* Stage 4 desktop widgets (brief §4.2–4.4): catalog integrity,
 * per-instance settings store, window config / bounds clamp, payload
 * shape (iqama int or honest dash), tasbih rounds, daily logs. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
    WIDGET_CATALOG, WIDGET_PRESETS, WIDGET_BACKGROUNDS, SIZE_CLASSES,
    widgetById, createInstance, emptyWidgetStore, storePut, storeGet,
    storePatch, storeRemove, storeList, clampBounds, iqamaValue,
    buildWidgetPayload, dayProgress, normalizeTasbihState, tasbihCurrent,
    tasbihStep, ayahOfDay, AYAH_REFS, toggleLogDay, logStreak,
    prayerDayDone, prayerStreak, hijriMonthGrid, normalizeInstance,
    NEXT_PRAYER_DESIGNS, nextDesignById,
} from '../renderer/src/lib/widgets.js';
import * as core from '../electron/services/widgets-core.mjs';
import { WidgetsService } from '../electron/services/widgets.service.mjs';

test('catalog: base set + wide + twelve more, unique ids, valid fields', () => {
    const ids = WIDGET_CATALOG.map((w) => w.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ['next', 'times', 'wird', 'adhkar', 'tasbih', 'ayah', 'qibla',
        'hijri', 'dhikr', 'continue', 'summary', 'wide-prayers', 'dua-day',
        'friday-kahf', 'quran-wird', 'wird-streak', 'fasting-tracker',
        'hijri-month', 'prayer-streak', 'daily-intention', 'sadaqah-reminder',
        'good-deed-checklist', 'quran-listen', 'dhikr-quick']) {
        assert.ok(ids.includes(id), `missing ${id}`);
    }
    for (const w of WIDGET_CATALOG) {
        assert.ok(w.label && /[\u0600-\u06FF]/.test(w.label), `${w.id} Arabic label`);
        assert.ok(SIZE_CLASSES[w.size], `${w.id} size class`);
        assert.ok(Array.isArray(w.data), `${w.id} data`);
        assert.ok(typeof w.tap === 'string' && w.tap.startsWith('/'), `${w.id} tap target`);
        assert.ok(['ready', 'empty'].includes(w.status), `${w.id} honest status`);
    }
    /* only quran-listen is an explicit empty state; the rest are real */
    assert.deepEqual(WIDGET_CATALOG.filter((w) => w.status === 'empty').map((w) => w.id), ['quran-listen']);
});

test('twelve presets + eight backgrounds + adhkar scenes, exact ids', () => {
    assert.deepEqual(WIDGET_PRESETS.map((p) => p.id), [
        'midnight-gold', 'emerald-mihrab', 'ivory-manuscript', 'royal-indigo',
        'turquoise-girih', 'burgundy-copper', 'desert-zellige', 'onyx-emerald',
        'moon-silver', 'warm-sand', 'dawn-rose', 'deep-teal',
    ]);
    const bg = WIDGET_BACKGROUNDS.map((b) => b.id);
    for (const id of ['midnight-gold', 'emerald-mihrab', 'ivory-manuscript', 'royal-indigo',
        'turquoise-girih', 'burgundy-copper', 'desert-zellige', 'onyx-emerald',
        'adhkar-morning', 'adhkar-evening']) assert.ok(bg.includes(id), id);
    for (const p of WIDGET_PRESETS) {
        assert.ok(p.label && p.base && p.accent && p.ink, p.id);
    }
});

test('size classes are small 2x1 / medium 2x2 / wide 4x2', () => {
    assert.deepEqual([SIZE_CLASSES.small.cols, SIZE_CLASSES.small.rows], [2, 1]);
    assert.deepEqual([SIZE_CLASSES.medium.cols, SIZE_CLASSES.medium.rows], [2, 2]);
    assert.deepEqual([SIZE_CLASSES.wide.cols, SIZE_CLASSES.wide.rows], [4, 2]);
});

test('per-instance store: two copies, different presets, delete one', () => {
    const store = emptyWidgetStore();
    const a = storePut(store, createInstance('next', { preset: 'midnight-gold', opacity: 1 }));
    const b = storePut(store, createInstance('next', { preset: 'emerald-mihrab', opacity: 0.6, locked: true }));
    assert.notEqual(a.id, b.id);
    assert.equal(storeGet(store, a.id).preset, 'midnight-gold');
    assert.equal(storeGet(store, b.id).preset, 'emerald-mihrab');
    storePatch(store, a.id, { preset: 'dawn-rose', bounds: { x: 10, y: 20 } });
    assert.equal(storeGet(store, a.id).preset, 'dawn-rose');
    assert.equal(storeGet(store, b.id).preset, 'emerald-mihrab', 'patching one never touches the other');
    assert.equal(storeRemove(store, a.id), true);
    assert.equal(storeGet(store, a.id), null);
    const survivor = storeGet(store, b.id);
    assert.equal(survivor.preset, 'emerald-mihrab');
    assert.equal(survivor.opacity, 0.6);
    assert.equal(survivor.locked, true);
    assert.equal(storeList(store).length, 1);
});

test('normalize: unknown widget rejected, values clamped, defaults sane', () => {
    assert.equal(normalizeInstance({ widgetId: 'nope' }), null);
    assert.equal(createInstance('nope'), null);
    const inst = normalizeInstance({ widgetId: 'next', opacity: 5, bgStrength: -2, preset: 'bogus', size: 'huge' });
    assert.equal(inst.opacity, 1);
    assert.equal(inst.bgStrength, 0);
    assert.equal(inst.preset, 'midnight-gold');
    assert.equal(inst.size, 'wide');
    assert.equal(inst.alwaysOnTop, true);
});

test('bounds clamp: inside work area, multi-monitor offset, defaults', () => {
    const wa = { x: 1920, y: 0, width: 1920, height: 1040 };
    const clamped = clampBounds({ x: 5000, y: -300, width: 320, height: 320 }, wa);
    assert.equal(clamped.x, 1920 + 1920 - 320);
    assert.equal(clamped.y, 0);
    const fresh = clampBounds({ x: null, y: null, width: 320, height: 168 }, { x: 0, y: 0, width: 1600, height: 1000 });
    assert.equal(fresh.x, 1600 - 320 - 24);
    assert.equal(fresh.y, 24);
    const huge = clampBounds({ x: 0, y: 0, width: 9999, height: 9999 }, wa);
    assert.equal(huge.width, 1920);
    assert.equal(huge.height, 1040);
});

test('electron core parity with renderer catalog + window options', () => {
    assert.deepEqual([...core.WIDGET_IDS].sort(), WIDGET_CATALOG.map((w) => w.id).sort());
    for (const w of WIDGET_CATALOG) assert.equal(core.DEFAULT_SIZE[w.id], w.size, w.id);
    const inst = core.createInstance('wide-prayers', { locked: true, alwaysOnTop: false, opacity: 0.8 });
    const opts = core.widgetWindowOptions(inst, { x: 0, y: 0, width: 1600, height: 1000 });
    assert.equal(opts.frame, false);
    assert.equal(opts.transparent, true);
    assert.equal(opts.skipTaskbar, true);
    assert.equal(opts.alwaysOnTop, false);
    assert.equal(opts.movable, false, 'locked position is not movable');
    assert.equal(opts.resizable, false);
    assert.equal(opts.opacity, 0.8);
    assert.equal(opts.width, 560);
    assert.equal(core.widgetWindowOptions({ widgetId: 'bogus' }), null);
});

test('widgets service persists per instance and survives reload', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-widgets-'));
    const file = path.join(dir, 'widgets.json');
    const svc = new WidgetsService(file);
    const a = svc.create('next', { preset: 'royal-indigo' });
    const b = svc.create('tasbih', { preset: 'warm-sand', bounds: { x: 40, y: 50, width: 320, height: 320 } });
    svc.patch(a.id, { open: true, bounds: { x: 900, y: 60, width: 320, height: 320 } });
    const reloaded = new WidgetsService(file);
    assert.equal(reloaded.list().length, 2);
    assert.equal(reloaded.get(a.id).preset, 'royal-indigo');
    assert.equal(reloaded.get(a.id).bounds.x, 900);
    assert.equal(reloaded.get(a.id).open, true, 'restore-on-launch reads open flag');
    assert.equal(reloaded.get(b.id).preset, 'warm-sand');
    reloaded.remove(a.id);
    const again = new WidgetsService(file);
    assert.equal(again.list().length, 1);
    assert.equal(again.get(b.id).widgetId, 'tasbih');
    fs.rmSync(dir, { recursive: true, force: true });
});

test('payload: iqama integer when configured, honest dash otherwise', () => {
    assert.equal(iqamaValue({ iqama_minutes: 20 }), 20);
    assert.equal(iqamaValue({ iqama_minutes: '15' }), 15);
    assert.equal(iqamaValue({ iqama_minutes: null }), '—');
    assert.equal(iqamaValue({}), '—');
    assert.equal(iqamaValue({ iqama_minutes: 999 }), '—');
    const payload = buildWidgetPayload({
        prayer: { fajr: '5:00 AM', nextPrayer: 'dhuhr', nextPrayerAt: 123 },
        calendar: { hijri: '١ رجب ١٤٤٨', weekday: 'الأربعاء' },
        settings: { iqama_minutes: null },
        now: 999,
    });
    assert.equal(payload.iqamaMinutes, '—');
    assert.equal(payload.times.fajr, '5:00 AM');
    assert.equal(payload.times.isha, '--:--');
    assert.equal(payload.updatedAt, 999);
    assert.equal(payload.hijri, '١ رجب ١٤٤٨');
});

test('day progress between fajr and isha instants', () => {
    const instants = { fajr: 0, isha: 1000 };
    assert.equal(dayProgress(instants, 500), 0.5);
    assert.equal(dayProgress(instants, -50), 0);
    assert.equal(dayProgress(instants, 5000), 1);
    assert.equal(dayProgress(null, 0), null);
    assert.equal(dayProgress({ fajr: 10, isha: 10 }, 10), null);
});

test('tasbih rounds 33/33/34 step, back-step, completion', () => {
    let s = normalizeTasbihState(null, '2026-12-23');
    assert.deepEqual(s.counts, [0, 0, 0]);
    for (let i = 0; i < 33; i += 1) s = tasbihStep(s, 1, '2026-12-23');
    assert.equal(tasbihCurrent(s).name, 'الحمد لله');
    assert.equal(tasbihCurrent(s).doneTotal, 33);
    s = tasbihStep(s, -1, '2026-12-23');
    assert.deepEqual(s.counts, [32, 0, 0]);
    let full = { counts: [33, 33, 34], date: '2026-12-23' };
    assert.equal(tasbihCurrent(full).done, true);
    full = tasbihStep(full, 1, '2026-12-23');
    assert.deepEqual(full.counts, [33, 33, 34], 'never overflows past 100');
    assert.deepEqual(normalizeTasbihState({ counts: [99, -1, 'x'] }).counts, [33, 0, 0]);
});

test('ayah of day is a reference into the bundled dataset, rotates daily', () => {
    const a = ayahOfDay(new Date(2026, 0, 1));
    const b = ayahOfDay(new Date(2026, 0, 2));
    assert.ok(AYAH_REFS.some((r) => r.surah === a.surah && r.ayah === a.ayah));
    assert.notDeepEqual(a, b);
    for (const r of AYAH_REFS) {
        assert.ok(r.surah >= 1 && r.surah <= 114 && r.ayah >= 1);
        assert.equal(r.text, undefined, 'no religious text in the catalog file');
    }
});

test('daily logs: fasting/sadaqah toggle, streaks, prayer log', () => {
    const today = new Date(2026, 11, 23);
    let log = toggleLogDay({}, '2026-12-23', true);
    log = toggleLogDay(log, '2026-12-22', true);
    log = toggleLogDay(log, '2026-12-21', true);
    assert.equal(logStreak(log, today), 3);
    log = toggleLogDay(log, '2026-12-23', false);
    assert.equal(logStreak(log, today), 2, 'streak survives until today is marked');
    const prayers = {
        '2026-12-23': { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
        '2026-12-22': { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
        '2026-12-21': { fajr: true },
    };
    assert.equal(prayerDayDone(prayers, '2026-12-23'), 5);
    assert.equal(prayerStreak(prayers, today), 2);
});

test('hijri month grid has 29 or 30 days and marks today', () => {
    const grid = hijriMonthGrid(new Date(2026, 11, 23));
    if (!grid) return; // ICU islamic calendar unavailable: empty state path
    assert.ok(grid.days.length === 29 || grid.days.length === 30, String(grid.days.length));
    assert.equal(grid.days.filter((d) => d.today).length, 1);
    assert.equal(grid.days[0].hijriDay, 1);
});

test('nav stays 7 hubs, studio is not a main tab', () => {
    const nav = fs.readFileSync(new URL('../renderer/src/lib/nav-items.js', import.meta.url), 'utf8');
    assert.ok(!nav.includes("to: '/widgets'"), 'no new main tab for widgets');
    const app = fs.readFileSync(new URL('../renderer/src/App.jsx', import.meta.url), 'utf8');
    assert.ok(app.includes("path === '/widgets'"));
    assert.ok(app.includes("route.path === '/widget-view'"));
});

test('desktop + mobile settings defaults carry the widget/log keys', () => {
    for (const rel of ['../electron/services/settings.service.mjs', '../renderer/src/mobile/settings.js']) {
        const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
        for (const key of ['widgets_restore_on_launch', 'iqama_minutes', 'tasbih_state',
            'free_dhikr', 'adhkar_done', 'fasting_log', 'daily_intention',
            'sadaqah_log', 'good_deeds_log', 'prayer_log']) {
            assert.ok(src.includes(key), `${rel} missing ${key}`);
        }
    }
});

test('widgetById resolves catalog entries only', () => {
    assert.equal(widgetById('next').label, 'الصلاة التالية');
    assert.equal(widgetById('bogus'), null);
});

test('next-prayer designs: two premium presets, per-instance, parity', () => {
    assert.deepEqual(NEXT_PRAYER_DESIGNS.map((d) => d.id), ['mihrab', 'mihrab-all']);
    assert.deepEqual([...core.NEXT_PRAYER_DESIGNS], ['mihrab', 'mihrab-all']);
    for (const d of NEXT_PRAYER_DESIGNS) {
        assert.ok(/[\u0600-\u06FF]/.test(d.label), d.id);
        assert.ok(SIZE_CLASSES[d.size], `${d.id} recommended size`);
    }
    assert.equal(nextDesignById('mihrab-all').size, 'wide');
    assert.equal(nextDesignById('bogus').id, 'mihrab');
    /* default + invalid values normalize to mihrab, in both layers */
    assert.equal(createInstance('next').options.nextDesign, 'mihrab');
    assert.equal(normalizeInstance({ widgetId: 'next', options: { nextDesign: 'mihrab-all' } }).options.nextDesign, 'mihrab-all');
    assert.equal(normalizeInstance({ widgetId: 'next', options: { nextDesign: 'bogus' } }).options.nextDesign, 'mihrab');
    assert.equal(core.createInstance('next', { options: { nextDesign: 'orbit' } }).options.nextDesign, 'mihrab-all', 'legacy orbit migrates to all-prayers variant');
    assert.equal(core.normalizeInstance({ widgetId: 'next', options: { nextDesign: 42 } }).options.nextDesign, 'mihrab');
    /* two copies keep independent designs through the store */
    const store = emptyWidgetStore();
    const a = storePut(store, createInstance('next', { options: { nextDesign: 'mihrab' } }));
    const b = storePut(store, createInstance('next', { size: 'wide', options: { nextDesign: 'mihrab-all' } }));
    storePatch(store, a.id, { options: { nextDesign: 'mihrab-all' } });
    assert.equal(storeGet(store, a.id).options.nextDesign, 'mihrab-all');
    assert.equal(storeGet(store, b.id).options.nextDesign, 'mihrab-all');
    storePatch(store, b.id, { options: { nextDesign: 'mihrab' } });
    assert.equal(storeGet(store, a.id).options.nextDesign, 'mihrab-all', 'patching one never touches the other');
    /* v3: painted scene backgrounds (generated, text-free, optimized
       webp) with glass UI overlay — no gibberish, assets stay small */
    const src = fs.readFileSync(new URL('../renderer/src/components/NextPrayerWidget.jsx', import.meta.url), 'utf8');
    assert.ok(src.includes('MihrabScene') && src.includes('OrbitScene'));
    for (const asset of ['next-scene-fajr.webp','next-scene-sunrise.webp','next-scene-dhuhr.webp','next-scene-asr.webp','next-scene-maghrib.webp','next-scene-isha.webp','next-orbit-scene.webp']) {
        assert.ok(src.includes(asset), asset);
        const size = fs.statSync(new URL(`../renderer/src/assets/${asset}`, import.meta.url)).size;
        assert.ok(size > 10000 && size < 150000, `${asset} optimized (${size}B)`);
    }
    assert.ok(!src.includes('SALUU') && !src.includes('BGHEM'));
    const view = fs.readFileSync(new URL('../renderer/src/components/WidgetView.jsx', import.meta.url), 'utf8');
    assert.ok(view.includes('NextPrayerWidget'));
    const studio = fs.readFileSync(new URL('../renderer/src/pages/WidgetStudioPage.jsx', import.meta.url), 'utf8');
    assert.ok(studio.includes('NEXT_PRAYER_DESIGNS'));
});
