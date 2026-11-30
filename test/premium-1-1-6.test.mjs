/**
 * Rukn 1.1.6 — custom adhkar/du'as + pop-up notifications + per-area
 * notification settings + Surah Kahf/Mulk reminders.
 *
 * Pure-logic tests only (no Electron, no DOM) + wiring assertions that
 * read the shipped sources. Run with:
 *   node --test test/premium-1-1-6.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    CUSTOM_ADHKAR_CATEGORIES,
    ADHKAR_CATEGORY_KEYS,
    validateCustomItem,
    createCustomItem,
    addCustomItem,
    updateCustomItem,
    removeCustomItem,
    customAdhkarItems,
    customDuaItems,
    countCustomByCategory,
    mergeCustomAdhkar,
} from '../renderer/src/lib/custom-content.js';

import {
    POPUP_INTERVALS,
    normalizePopupSettings,
    normalizeAdhanRemindMinutes,
    isQuietNow,
    adhkarReminderEnabled,
    preReminderMs,
    parseHisnDuas,
    buildPopupPool,
    pickNextPopup,
} from '../renderer/src/lib/popup.js';

import {
    KAHF_SURAH,
    MULK_SURAH,
    isFriday,
    isNightTime,
    shouldShowKahfCard,
    shouldShowMulkCard,
    surahReaderRoute,
    nextWeekdayTime,
    nextDailyTime,
} from '../renderer/src/lib/surah-reminders.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const BUNDLED = [
    { key: 'morning', category: 'أذكار الصباح', icon: 'Sun', array: [
        { id: '1', title: 'آية الكرسي', adhkar: 'اللَّهُ لَا إِلَهَ إِلَّا هُوَ', description: '', source: 'رواه النسائي', repetition: '1' },
        { id: '2', title: '', adhkar: 'سُبْحَانَ اللَّهِ', description: '', source: '', repetition: '3' },
    ] },
    { key: 'evening', category: 'أذكار المساء', icon: 'Moon', array: [
        { id: '1', title: '', adhkar: 'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ', description: '', source: '', repetition: '1' },
    ] },
    { key: 'sleeping', category: 'أذكار النوم', icon: 'Bed', array: [] },
    { key: 'food', category: 'أذكار الطعام', icon: 'UtensilsCrossed', array: [] },
    { key: 'prayer', category: 'أذكار بعد الصلاة', icon: 'Landmark', array: [] },
    { key: 'tasbih', category: 'تسابيح', icon: 'CircleDot', array: [] },
];

const CUSTOM = [
    { id: 'c-1', type: 'adhkar', text: 'ذكري الخاص في الصباح', category: 'morning', repetition: 3, fadl: 'فضل عظيم', source: '', createdAt: 1, updatedAt: 1 },
    { id: 'c-2', type: 'adhkar', text: 'ذكري الخاص في المساء', category: 'evening', repetition: 1, fadl: '', source: '', createdAt: 1, updatedAt: 1 },
    { id: 'c-3', type: 'dua', text: 'اللهم ارزقني علما نافعا', category: '', repetition: 1, fadl: '', source: '', createdAt: 1, updatedAt: 1 },
];

/* ---------- custom content: validation ---------- */

test('custom: empty text is rejected, bad category is rejected, dua needs no category', () => {
    assert.equal(validateCustomItem({ type: 'adhkar', text: '  ', category: 'morning' }).ok, false);
    assert.equal(validateCustomItem({ type: 'adhkar', text: 'ذكر', category: 'nope' }).ok, false);
    assert.equal(validateCustomItem({ type: 'adhkar', text: 'ذكر' }).ok, false);
    assert.equal(validateCustomItem({ type: 'dua', text: 'دعاء جميل' }).ok, true);
    assert.equal(validateCustomItem({ type: 'adhkar', text: 'ذكر', category: 'morning' }).ok, true);
    assert.equal(validateCustomItem({ type: 'adhkar', text: 'ذكر', category: 'morning', repetition: 0 }).item.repetition, 3);
    assert.equal(validateCustomItem({ type: 'adhkar', text: 'ذكر', category: 'morning', repetition: 5000 }).item.repetition, 1000);
});

test('custom: create/add/update/remove are pure (inputs never mutated)', () => {
    const before = JSON.parse(JSON.stringify(CUSTOM));
    const added = addCustomItem(CUSTOM, { type: 'dua', text: 'دعاء جديد' });
    assert.equal(added.length, CUSTOM.length + 1);
    assert.equal(added[added.length - 1].type, 'dua');
    const updated = updateCustomItem(added, 'c-1', { text: 'نص معدل', repetition: 7 });
    assert.equal(updated.find((x) => x.id === 'c-1').text, 'نص معدل');
    assert.equal(updated.find((x) => x.id === 'c-1').repetition, 7);
    const removed = removeCustomItem(updated, 'c-2');
    assert.equal(removed.length, updated.length - 1);
    assert.equal(removed.some((x) => x.id === 'c-2'), false);
    assert.deepEqual(CUSTOM, before);
    assert.throws(() => updateCustomItem(CUSTOM, 'c-1', { text: '' }), /invalid custom item/);
    assert.throws(() => createCustomItem({ type: 'adhkar', text: 'x', category: 'bad' }), /invalid custom item/);
});

test('custom: filters and per-category counts', () => {
    assert.equal(customAdhkarItems(CUSTOM).length, 2);
    assert.equal(customDuaItems(CUSTOM).length, 1);
    assert.deepEqual(countCustomByCategory(CUSTOM), { morning: 1, evening: 1 });
});

/* ---------- custom content: merge with bundled azkar ---------- */

test('merge: custom adhkar join their category with _custom flag; counts grow', () => {
    const merged = mergeCustomAdhkar(BUNDLED, CUSTOM);
    assert.equal(merged.find((c) => c.key === 'morning').array.length, 3);
    assert.equal(merged.find((c) => c.key === 'evening').array.length, 2);
    assert.equal(merged.find((c) => c.key === 'sleeping').array.length, 0);
    const mine = merged.find((c) => c.key === 'morning').array[2];
    assert.equal(mine._custom, true);
    assert.equal(mine.id, 'custom:c-1');
    assert.equal(mine.adhkar, 'ذكري الخاص في الصباح');
    assert.equal(mine.repetition, 3);
    /* bundled items untouched, inputs untouched */
    assert.equal(merged.find((c) => c.key === 'morning').array[0].adhkar, 'اللَّهُ لَا إِلَهَ إِلَّا هُوَ');
    assert.equal(BUNDLED[0].array.length, 2);
    /* custom duas never enter the adhkar categories */
    assert.equal(merged.flatMap((c) => c.array).some((z) => z.id === 'custom:c-3'), false);
});

/* ---------- popup settings ---------- */

test('popup settings: defaults (master OFF, content ON, 30 min, 22:00-07:00 quiet)', () => {
    const d = normalizePopupSettings(undefined);
    assert.equal(d.enabled, false);
    assert.equal(d.adhkar, true);
    assert.equal(d.duas, true);
    assert.equal(d.customAdhkar, true);
    assert.equal(d.customDuas, true);
    assert.deepEqual(d.categories, [...ADHKAR_CATEGORY_KEYS]);
    assert.equal(d.intervalMin, 30);
    assert.equal(d.quietFrom, '22:00');
    assert.equal(d.quietTo, '07:00');
});

test('popup settings: invalid interval/times/categories are repaired, never crash', () => {
    const d = normalizePopupSettings({ enabled: true, intervalMin: 45, quietFrom: '25:99', quietTo: 'x', categories: ['morning', 'nope', 'tasbih'] });
    assert.equal(d.intervalMin, 30);
    assert.equal(d.quietFrom, '22:00');
    assert.equal(d.quietTo, '07:00');
    assert.deepEqual(d.categories, ['morning', 'tasbih']);
    assert.equal(normalizePopupSettings(null).enabled, false);
    assert.deepEqual(POPUP_INTERVALS, [15, 30, 60, 120]);
    assert.equal(normalizeAdhanRemindMinutes(7), 0);
    assert.equal(normalizeAdhanRemindMinutes(10), 10);
    assert.equal(normalizeAdhanRemindMinutes('15'), 15);
});

test('quiet hours: overnight wrap 22:00-07:00, daytime off, equal times never quiet', () => {
    const s = { quietFrom: '22:00', quietTo: '07:00' };
    assert.equal(isQuietNow(s, new Date(2026, 10, 29, 23, 30)), true);
    assert.equal(isQuietNow(s, new Date(2026, 10, 29, 3, 0)), true);
    assert.equal(isQuietNow(s, new Date(2026, 10, 29, 7, 0)), false);
    assert.equal(isQuietNow(s, new Date(2026, 10, 29, 12, 0)), false);
    assert.equal(isQuietNow(s, new Date(2026, 10, 29, 21, 59)), false);
    assert.equal(isQuietNow({ quietFrom: '22:00', quietTo: '22:00' }, new Date(2026, 10, 29, 23, 0)), false);
    assert.equal(isQuietNow({ quietFrom: '01:00', quietTo: '02:00' }, new Date(2026, 10, 29, 1, 30)), true);
    assert.equal(isQuietNow({ quietFrom: '01:00', quietTo: '02:00' }, new Date(2026, 10, 29, 3, 0)), false);
});

test('adhkar reminder switches: legacy master gates both, each area has its own switch', () => {
    assert.equal(adhkarReminderEnabled({}, 'morning'), true);
    assert.equal(adhkarReminderEnabled({ notifications_adhkar: false }, 'morning'), false);
    assert.equal(adhkarReminderEnabled({ notifications_adhkar: true, morning_adhkar_enabled: false }, 'morning'), false);
    assert.equal(adhkarReminderEnabled({ notifications_adhkar: true, morning_adhkar_enabled: false }, 'evening'), true);
    assert.equal(adhkarReminderEnabled({ notifications_adhkar: true, evening_adhkar_enabled: false }, 'evening'), false);
});

test('pre-adhan reminder: N minutes before the prayer instant', () => {
    const prayerMs = new Date(2026, 10, 29, 12, 0).getTime();
    assert.equal(preReminderMs(prayerMs, 10), prayerMs - 10 * 60_000);
    assert.equal(preReminderMs(prayerMs, 0), prayerMs);
    assert.equal(preReminderMs(prayerMs, 7), prayerMs); /* invalid -> 0 */
});

/* ---------- Hisn duas parsing (real bundled file) ---------- */

test('hisn parser: the real hisnmuslim.json yields hundreds of duas', () => {
    const hisn = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources/data/hisnmuslim.json'), 'utf8'));
    const duas = parseHisnDuas(hisn);
    assert.ok(duas.length > 100, 'expected >100 duas, got ' + duas.length);
    assert.ok(duas.every((d) => typeof d.text === 'string' && d.text.length > 3));
    assert.ok(duas.every((d) => d.categoryId != null && d.category));
    assert.equal(parseHisnDuas(null).length, 0);
    assert.equal(parseHisnDuas([{ id: '9', category: 'X', array: 'not a python list' }]).length, 0);
});

/* ---------- popup pool + rotation ---------- */

test('pool: content toggles and category filter select exactly what is enabled', () => {
    const hisn = [{ id: '1', category: 'أذكار الصباح والمساء', array: "[{'id': 1, 'text': 'دعاء حصن أول'}, {'id': 2, 'text': 'دعاء حصن ثانٍ'}]" }];
    const base = { bundled: BUNDLED, hisn, customItems: CUSTOM, popup: {} };
    const all = buildPopupPool(base);
    /* bundled morning 2 + evening 1, hisn 2, custom adhkar 2, custom duas 1 */
    assert.equal(all.length, 8);
    assert.equal(all.filter((e) => e.kind === 'adhkar').length, 5);
    assert.equal(all.filter((e) => e.kind === 'dua').length, 3);
    assert.equal(all.filter((e) => e.custom).length, 3);
    /* only morning category */
    const morningOnly = buildPopupPool({ ...base, popup: { categories: ['morning'] } });
    assert.equal(morningOnly.filter((e) => e.kind === 'adhkar').length, 3);
    assert.equal(morningOnly.some((e) => e.categoryKey === 'evening'), false);
    /* bundled adhkar off, custom on */
    const customOnly = buildPopupPool({ ...base, popup: { adhkar: false, duas: false } });
    assert.equal(customOnly.length, 3);
    assert.ok(customOnly.every((e) => e.custom));
    /* everything off -> empty pool */
    const none = buildPopupPool({ ...base, popup: { adhkar: false, duas: false, customAdhkar: false, customDuas: false } });
    assert.equal(none.length, 0);
    /* routes: adhkar entries navigate to their category+index, duas to Hisn / my page */
    const bundledEntry = all.find((e) => e.id.startsWith('bundled:morning'));
    assert.ok(bundledEntry.route.startsWith('/adhkar?cat=morning&at='));
    const hisnEntry = all.find((e) => e.id.startsWith('hisn:'));
    assert.equal(hisnEntry.route, '/hisn/1');
    const duaEntry = all.find((e) => e.id.startsWith('dua:'));
    assert.equal(duaEntry.route, '/my-adhkar');
});

test('rotation: never repeats the previous item; single-item pool repeats itself; empty pool is null', () => {
    const pool = [
        { id: 'a', text: 'أ' }, { id: 'b', text: 'ب' }, { id: 'c', text: 'ج' },
    ];
    let last = null;
    for (let i = 0; i < 50; i++) {
        const next = pickNextPopup(pool, last, () => 0.999); /* always lands on 'c' first */
        assert.notEqual(next.id, last);
        last = next.id;
    }
    assert.equal(pickNextPopup([{ id: 'only', text: 'x' }], 'only').id, 'only');
    assert.equal(pickNextPopup([], null), null);
    assert.equal(pickNextPopup(null, null), null);
});

/* ---------- surah reminders ---------- */

test('kahf: Fridays only (2026-11-27 is a Friday, 28 Sat, 29 Sun, 2026-12-04 Fri)', () => {
    assert.equal(KAHF_SURAH, 18);
    assert.equal(MULK_SURAH, 67);
    assert.equal(isFriday(new Date(2026, 10, 27)), true);
    assert.equal(isFriday(new Date(2026, 10, 28)), false);
    assert.equal(isFriday(new Date(2026, 10, 29)), false);
    assert.equal(isFriday(new Date(2026, 11, 4)), true);
    const friday = new Date(2026, 10, 27, 10, 0);
    assert.equal(shouldShowKahfCard({}, friday), true);
    assert.equal(shouldShowKahfCard({ kahf_reminder: false }, friday), false);
    assert.equal(shouldShowKahfCard({ kahf_reminder: true }, new Date(2026, 10, 28, 10, 0)), false);
    assert.equal(surahReaderRoute(18), '#/quran/18');
    assert.equal(surahReaderRoute(67), '#/quran/67');
});

test('mulk: evening/night only (hour fallback 18:00-05:00), toggle off hides it', () => {
    assert.equal(isNightTime(new Date(2026, 10, 29, 21, 0)), true);
    assert.equal(isNightTime(new Date(2026, 10, 29, 3, 30)), true);
    assert.equal(isNightTime(new Date(2026, 10, 29, 12, 0)), false);
    assert.equal(isNightTime(new Date(2026, 10, 29, 17, 59)), false);
    assert.equal(isNightTime(new Date(2026, 10, 29, 18, 0)), true);
    assert.equal(isNightTime(new Date(2026, 10, 29, 5, 0)), false);
    /* with real Maghrib/Fajr instants: night is >= Maghrib or < Fajr */
    const maghrib = new Date(2026, 10, 29, 17, 30).getTime();
    const fajr = new Date(2026, 10, 30, 5, 0).getTime();
    assert.equal(isNightTime(new Date(2026, 10, 29, 18, 0), maghrib, fajr), true);
    assert.equal(isNightTime(new Date(2026, 10, 30, 4, 0), maghrib, fajr), true);
    assert.equal(isNightTime(new Date(2026, 10, 29, 12, 0), maghrib, fajr), false);
    assert.equal(isNightTime(new Date(2026, 10, 30, 6, 0), maghrib, fajr), false);
    assert.equal(shouldShowMulkCard({}, new Date(2026, 10, 29, 21, 0)), true);
    assert.equal(shouldShowMulkCard({ mulk_reminder: false }, new Date(2026, 10, 29, 21, 0)), false);
    assert.equal(shouldShowMulkCard({ mulk_reminder: true }, new Date(2026, 10, 29, 12, 0)), false);
});

test('next friday / next daily time arithmetic', () => {
    /* Saturday 2026-11-28 10:00 -> Friday 2026-12-04 08:00 */
    const fromSat = new Date(2026, 10, 28, 10, 0);
    const next = new Date(nextWeekdayTime(5, '08:00', fromSat));
    assert.equal(next.getFullYear(), 2026);
    assert.equal(next.getMonth(), 11);
    assert.equal(next.getDate(), 4);
    assert.equal(next.getHours(), 8);
    assert.equal(next.getDay(), 5);
    /* Friday 07:00 -> same Friday 08:00; Friday 09:00 -> next Friday */
    assert.equal(new Date(nextWeekdayTime(5, '08:00', new Date(2026, 10, 27, 7, 0))).getDate(), 27);
    assert.equal(new Date(nextWeekdayTime(5, '08:00', new Date(2026, 10, 27, 9, 0))).getDate(), 4);
    /* daily: 21:00 today when still ahead, tomorrow when past */
    assert.equal(new Date(nextDailyTime('21:00', new Date(2026, 10, 29, 10, 0))).getDate(), 29);
    assert.equal(new Date(nextDailyTime('21:00', new Date(2026, 10, 29, 22, 0))).getDate(), 30);
});

/* ---------- wiring: the new pieces are actually connected ---------- */

test('wiring: settings defaults + sanitize cover the new keys', () => {
    const s = readSrc('electron/services/settings.service.mjs');
    for (const key of ['popup_notifications', 'adhan_remind_minutes', 'morning_adhkar_enabled',
        'evening_adhkar_enabled', 'kahf_reminder', 'kahf_reminder_time', 'mulk_reminder', 'mulk_reminder_time']) {
        assert.ok(s.includes(key), 'settings.service missing ' + key);
    }
    assert.ok(s.includes("morning_adhkar_time: '06:00'"));
    assert.ok(s.includes("evening_adhkar_time: '16:30'"));
    assert.ok(s.includes('normalizePopupSettings'));
    assert.ok(s.includes('normalizeAdhanRemindMinutes'));
});

test('wiring: notification service arms pre-adhan + surah events', () => {
    const s = readSrc('electron/services/notifications.service.mjs');
    assert.ok(s.includes("'prayer-pre:'"));
    assert.ok(s.includes("'surah:kahf'"));
    assert.ok(s.includes("'surah:mulk'"));
    assert.ok(s.includes('nextWeekdayTime'));
    assert.ok(s.includes('adhkarReminderEnabled'));
    assert.ok(s.includes('_fireSurah'));
    assert.ok(s.includes('_firePrayerPre'));
});

test('wiring: main + IPC + preload + bridge expose custom content and popups', () => {
    const main = readSrc('electron/main.mjs');
    assert.ok(main.includes('PopupService'));
    assert.ok(main.includes('CustomContentService'));
    assert.ok(main.includes('popup.start()'));
    const ipc = readSrc('electron/ipc/app.ipc.mjs');
    for (const ch of ['custom-content:list', 'custom-content:add', 'custom-content:update', 'custom-content:remove', 'popup:test']) {
        assert.ok(ipc.includes(ch), 'ipc missing ' + ch);
    }
    assert.ok(ipc.includes("'popup_notifications'"));
    const preload = readSrc('electron/preload.cjs');
    assert.ok(preload.includes('customContent'));
    assert.ok(preload.includes("popup:"));
    const bridge = readSrc('renderer/src/lib/bridge.js');
    assert.ok(bridge.includes('customContent'));
    assert.ok(bridge.includes('export const popup'));
});

test('wiring: pages, routes and sidebar entry exist', () => {
    const app = readSrc('renderer/src/App.jsx');
    /* Rukn 1.1.16: /my-adhkar and /tasbih still route — into the
     * unified Adhkar tab (AdhkarPage with initialSection), not a
     * separate page. */
    assert.ok(app.includes("'/my-adhkar'"));
    assert.ok(app.includes("'/tasbih'"));
    assert.ok(app.includes('initialSection'));
    const sidebar = readSrc('renderer/src/components/Sidebar.jsx');
    /* Rukn 1.1.16: the sidebar lists ONE adhkar entry — the merged
     * sections live inside the tab, so /my-adhkar, /hisn and /tasbih
     * are gone from the sidebar (Tasbih joined the tab too). */
    assert.ok(sidebar.includes("'/adhkar'"));
    assert.ok(sidebar.includes('الأذكار'));
    assert.ok(!sidebar.includes("'/my-adhkar'"), 'my-adhkar left the sidebar (merged into the tab)');
    assert.ok(!sidebar.includes("'/hisn'"), 'hisn left the sidebar (merged into the tab)');
    assert.ok(!sidebar.includes("'/tasbih'"), 'tasbih left the sidebar (merged into the tab)');
    const home = readSrc('renderer/src/pages/Home.jsx');
    assert.ok(home.includes('shouldShowKahfCard'));
    assert.ok(home.includes('shouldShowMulkCard'));
    assert.ok(home.includes('requestFullscreenOnNextReader'));
    assert.ok(home.includes('surah-reminder-card'));
    const settings = readSrc('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes('التنبيهات'));
    assert.ok(settings.includes('الرسائل المنبثقة الدورية'));
    assert.ok(settings.includes('تذكير سورة الكهف'));
    assert.ok(settings.includes('تذكير سورة الملك'));
    assert.ok(settings.includes('testPopup'));
    const adhkar = readSrc('renderer/src/pages/AdhkarPage.jsx');
    assert.ok(adhkar.includes('mergeCustomAdhkar'));
    assert.ok(adhkar.includes('من إضافاتك'));
    const css = readSrc('renderer/src/styles/theme.css');
    for (const cls of ['.notif-group', '.badge-custom', '.my-form-card', '.surah-reminder-card']) {
        assert.ok(css.includes(cls), 'theme.css missing ' + cls);
    }
});

test('packaging: version is 1.1.16 and the new libs are packaged', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    assert.equal(pkg.version, '1.1.16'); /* Rukn 1.1.16: the tree is already 1.1.16 */
    assert.ok(Array.isArray(pkg.build.files));
    assert.ok(pkg.build.files.some((f) => String(f).includes('renderer/src/lib')));
});
