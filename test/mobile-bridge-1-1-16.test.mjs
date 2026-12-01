// Rukn mobile bridge tests — v1.1.16
// Run: node --test test/mobile-bridge-1-1-16.test.mjs
// Loads mobile/src/capacitor-bridge.js in a vm context with DOM /
// localStorage / fetch shims, and (when available) the REAL adhan UMD
// bundle, so prayer times are verified against the same math the desktop
// uses. The bridge's long timers are unref'd, so the process exits fast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const bridgeSrc = fs.readFileSync(path.join(repoRoot, 'mobile', 'src', 'capacitor-bridge.js'), 'utf8');

function findAdhanBundle() {
    const candidates = [
        process.env.ADHAN_BUNDLE_PATH || '',
        path.join(repoRoot, 'node_modules', 'adhan', 'lib', 'bundles', 'adhan.umd.min.js'),
        '/tmp/adhan-pkg/package/lib/bundles/adhan.umd.min.js',
    ];
    for (const p of candidates) {
        if (p && fs.existsSync(p)) return p;
    }
    return null;
}

/* ---------------- fixtures (real data shapes) ---------------- */

const META = {
    schemaVersion: 1, totalItems: 6,
    byType: { fatwa: 2, khutbahs: 1, history: 1, quiz: 2 },
};
const FATWA_INDEX = {
    summaries: [
        { id: 'binbaz-1', type: 'fatwa', title: 'حكم الوضوء', summary: 'فتوى في الوضوء والطهارة', categories: ['الطهارة'], author: 'ابن باز', dateIso: '2020-01-02' },
        { id: 'binbaz-2', type: 'fatwa', title: 'حكم الصلاة', summary: 'فتوى في الصلاة', categories: ['الصلاة'], author: 'ابن باز', dateIso: '2020-01-01' },
    ],
    popular: [1, 0],
};
const FATWA_ITEMS = [
    { id: 'binbaz-1', type: 'fatwa', title: 'حكم الوضوء', content: 'نص الفتوى كاملاً', refs: [{ label: 'المصدر', url: 'https://binbaz.org.sa/1' }], relatedIds: ['binbaz-2'] },
    { id: 'binbaz-2', type: 'fatwa', title: 'حكم الصلاة', content: 'نص الفتوى الثانية', refs: [{ label: 'المصدر', url: 'https://binbaz.org.sa/2' }], relatedIds: ['binbaz-1'] },
];
const QUIZ_INDEX = {
    summaries: [
        { id: 'quiz-fiqh-1', type: 'quiz', title: 'ما حكم الوضوء؟', summary: 'سؤال في الفقه', categories: ['الفقه'], author: 'ركن' },
        { id: 'quiz-fiqh-2', type: 'quiz', title: 'كم عدد الصلوات؟', summary: 'سؤال في الفقه', categories: ['الفقه'], author: 'ركن' },
    ],
    popular: [0, 1],
};
const QUIZ_ITEMS = [
    { id: 'quiz-fiqh-1', type: 'quiz', title: 'ما حكم الوضوء؟', quiz: { level: 'level1', answers: [{ text: 'واجب', correct: true }, { text: 'سنة', correct: false }] }, refs: [{ label: 'المصدر', url: 'https://dorar.net/1' }] },
    { id: 'quiz-fiqh-2', type: 'quiz', title: 'كم عدد الصلوات؟', quiz: { level: 'level1', answers: [{ text: 'خمس', correct: true }, { text: 'أربع', correct: false }] }, refs: [{ label: 'المصدر', url: 'https://dorar.net/2' }] },
];
const HISTORY_INDEX = {
    summaries: [
        { id: 'hist-1', type: 'history', title: 'فتح مكة', summary: 'حدث تاريخي', categories: ['السيرة'], author: 'ركن' },
    ],
    popular: [0],
};
const HISTORY_ITEMS = [
    { id: 'hist-1', type: 'history', title: 'فتح مكة', content: 'نص الحدث', refs: [] },
];
const KHUTBAHS_INDEX = {
    summaries: [
        { id: 'khut-1', type: 'khutbahs', title: 'خطبة الجمعة', summary: 'خطبة عن الصبر', categories: ['الجمعة'], author: 'ركن' },
    ],
    popular: [0],
};
const KHUTBAHS_ITEMS = [
    { id: 'khut-1', type: 'khutbahs', title: 'خطبة الجمعة', content: 'نص الخطبة', refs: [] },
];
const DATA_FIXTURES = {
    quran: { surahs: [{ number: 1, name: 'الفاتحة', englishName: 'Al-Faatiha' }] },
    books: { books: [{ id: 'b1', title: 'الأربعون النووية', author: 'النووي' }] },
    courses: { people: [{ id: 'ayman', name: 'م. أيمن عبد الرحيم', courses: [] }] },
    geo: { countries: [{ name: 'مصر', code: 'EG' }] },
    azkar: { categories: [{ id: 'morning', name: 'أذكار الصباح' }] },
    radio: { stations: [{ id: 'r1', name: 'إذاعة القرآن الكريم' }] },
    seer: { persons: [{ id: 'prophet', name: 'النبي محمد ﷺ' }] },
    tafseerMouaser: { entries: [] },
    mp3quran: { reciters: [] },
    hisnmuslim: { chapters: [] },
};

function jsonResponse(obj) {
    const text = JSON.stringify(obj);
    return {
        ok: true, status: 200,
        headers: { get: () => null },
        json: async () => obj,
        text: async () => text,
        arrayBuffer: async () => new TextEncoder().encode(text).buffer,
    };
}
function gzResponse(obj) {
    const buf = zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'));
    return {
        ok: true, status: 200,
        headers: { get: () => null },
        json: async () => obj,
        text: async () => JSON.stringify(obj),
        arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
}
function notFoundResponse() {
    return {
        ok: false, status: 404,
        headers: { get: () => null },
        json: async () => { throw new Error('404'); },
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0),
    };
}

/* The bridge tries ./library/<file>.gz first, then the plain .json.
 * Serve gz for fatwa/quiz/khutbahs and plain JSON for history, so both
 * paths are exercised. */
function stubFetch(url) {
    const u = String(url);
    if (u.endsWith('library/meta.json')) return Promise.resolve(jsonResponse(META));
    if (u.endsWith('list_index_fatwa.json.gz')) return Promise.resolve(gzResponse(FATWA_INDEX));
    if (u.endsWith('list_index_fatwa.json')) return Promise.resolve(jsonResponse(FATWA_INDEX));
    if (u.endsWith('items_fatwa.json.gz')) return Promise.resolve(gzResponse(FATWA_ITEMS));
    if (u.endsWith('items_fatwa.json')) return Promise.resolve(jsonResponse(FATWA_ITEMS));
    if (u.endsWith('list_index_quiz.json.gz')) return Promise.resolve(gzResponse(QUIZ_INDEX));
    if (u.endsWith('list_index_quiz.json')) return Promise.resolve(jsonResponse(QUIZ_INDEX));
    if (u.endsWith('items_quiz.json.gz')) return Promise.resolve(gzResponse(QUIZ_ITEMS));
    if (u.endsWith('items_quiz.json')) return Promise.resolve(jsonResponse(QUIZ_ITEMS));
    if (u.endsWith('list_index_khutbahs.json.gz')) return Promise.resolve(gzResponse(KHUTBAHS_INDEX));
    if (u.endsWith('list_index_khutbahs.json')) return Promise.resolve(jsonResponse(KHUTBAHS_INDEX));
    if (u.endsWith('items_khutbahs.json.gz')) return Promise.resolve(gzResponse(KHUTBAHS_ITEMS));
    if (u.endsWith('items_khutbahs.json')) return Promise.resolve(jsonResponse(KHUTBAHS_ITEMS));
    // History: no .gz — the bridge must fall back to plain JSON.
    if (u.endsWith('list_index_history.json.gz')) return Promise.resolve(notFoundResponse());
    if (u.endsWith('list_index_history.json')) return Promise.resolve(jsonResponse(HISTORY_INDEX));
    if (u.endsWith('items_history.json.gz')) return Promise.resolve(notFoundResponse());
    if (u.endsWith('items_history.json')) return Promise.resolve(jsonResponse(HISTORY_ITEMS));
    // Datasets: quran ships gzipped (the bridge tries .json.gz first),
    // books has no .gz — the bridge must fall back to plain JSON.
    if (u.endsWith('data/quran.json.gz')) return Promise.resolve(gzResponse(DATA_FIXTURES.quran));
    const dataMatch = u.match(/data\/([a-zA-Z]+)\.json$/);
    if (dataMatch && DATA_FIXTURES[dataMatch[1]]) {
        return Promise.resolve(jsonResponse(DATA_FIXTURES[dataMatch[1]]));
    }
    if (u.includes('api.github.com/repos/BN-Nasser/Rukn-releases/releases/latest')) {
        return Promise.resolve(jsonResponse({ tag_name: 'v1.1.16', body: 'test release', assets: [] }));
    }
    return Promise.resolve(notFoundResponse());
}

/* ---------------- vm harness ---------------- */

function makeLocalStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
        clear: () => store.clear(),
        _store: store,
    };
}

function loadBridge({ adhan = false } = {}) {
    const localStorage = makeLocalStorage();
    const context = {
        console,
        setTimeout, clearTimeout, setInterval, clearInterval,
        URL, URLSearchParams, TextEncoder, TextDecoder, Blob, Response,
        DecompressionStream, crypto: globalThis.crypto, btoa, atob,
        navigator: { onLine: true },
        localStorage,
        fetch: stubFetch,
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
    vm.createContext(context);
    let adhanLoaded = false;
    if (adhan) {
        const bundlePath = findAdhanBundle();
        if (bundlePath) {
            vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), context, { filename: 'adhan.umd.min.js' });
            adhanLoaded = !!context.adhan;
        }
    }
    vm.runInContext(bridgeSrc, context, { filename: 'capacitor-bridge.js' });
    return { context, localStorage, adhanLoaded };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Objects built inside the vm context carry that realm's prototypes, so
// deepStrictEqual rejects them — normalize through JSON first.
const plain = (v) => JSON.parse(JSON.stringify(v));

/* ---------------- tests ---------------- */

test('bridge installs window.altaqwaa with the full desktop API surface', () => {
    const { context } = loadBridge();
    const api = context.altaqwaa;
    assert.ok(api, 'window.altaqwaa exists');
    assert.equal(context.__ruknMobile, true);
    assert.equal(context.__ruknMobileBridge.version, '1.1.16-mobile');
    for (const ns of ['app', 'settings', 'data', 'calendar', 'prayer', 'search',
        'library', 'quiz', 'bookmarks', 'hidden', 'customContent', 'readerState',
        'audio', 'books', 'drive', 'auth', 'background', 'khatmah', 'wird',
        'courses', 'athan', 'updates', 'notify', 'popup', 'navigate', 'win',
        'tray', 'widget', 'system', 'website']) {
        assert.ok(api[ns], `namespace ${ns} exists`);
    }
    assert.equal(typeof api.courses.stream, 'function');
    assert.equal(typeof api.courses.downloadsSnapshot, 'function');
    assert.equal(typeof api.updates.check, 'function');
    assert.equal(typeof api.auth.signInWithGoogle, 'function');
});

test('settings: defaults mirror the desktop, set(key, value) works', async () => {
    const { context } = loadBridge();
    const settings = await context.altaqwaa.settings.get();
    assert.equal(settings.Calculation, 'UmmAlQura');
    assert.equal(settings.dark_mode, true);
    assert.equal(settings.theme_name, 'gold-dark');
    assert.equal(settings.background_notifications, false);
    assert.equal(settings.athan, 'عبدالمجيد_السريحي.mp3');
    assert.equal(settings.morning_adhkar_time, '06:00');
    assert.deepEqual(plain(settings.adhan_bells), { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true });
    // Two-arg form (the shape the renderer actually calls).
    await context.altaqwaa.settings.set('prayer_lat', '30.0444');
    await context.altaqwaa.settings.set('prayer_lon', '31.2357');
    const after = await context.altaqwaa.settings.get();
    assert.equal(after.prayer_lat, '30.0444');
    assert.equal(after.prayer_lon, '31.2357');
    // Patch-object form still works.
    await context.altaqwaa.settings.set({ Calculation: 'Egyptian' });
    assert.equal((await context.altaqwaa.settings.get()).Calculation, 'Egyptian');
});

test('prayer: Cairo times from the real adhan lib match a direct computation', async () => {
    const { context, adhanLoaded } = loadBridge({ adhan: true });
    if (!adhanLoaded) {
        // No adhan bundle in this checkout — the bridge must fail honestly.
        const res = await context.altaqwaa.prayer();
        assert.equal(res.error, 'no_location');
        return;
    }
    await context.altaqwaa.settings.set('prayer_lat', '30.0444');
    await context.altaqwaa.settings.set('prayer_lon', '31.2357');
    await context.altaqwaa.settings.set('prayer_timezone', 'Africa/Cairo');
    await context.altaqwaa.settings.set('Calculation', 'Egyptian');
    const res = await context.altaqwaa.prayer();
    assert.ok(!res.error, 'no error: ' + res.error);
    assert.ok(res.fajr && res.sunrise && res.dhuhr && res.asr && res.maghrib && res.isha);
    assert.ok(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].includes(res.nextPrayer));
    assert.match(res.remainingNext, /^\d{2}:\d{2}:\d{2}$/);

    // Independent check with the same lib, computed directly in this file.
    const adhan = context.adhan;
    const params = adhan.CalculationMethod.Egyptian();
    const times = new adhan.PrayerTimes(
        new adhan.Coordinates(30.0444, 31.2357),
        new Date(2026, 11, 1),
        params);
    const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hour12: true,
    });
    assert.equal(res.fajr, fmt.format(times.fajr));
    assert.equal(res.isha, fmt.format(times.isha));
    // Sanity: fajr before sunrise before dhuhr.
    assert.ok(res.instants.fajr < res.instants.sunrise);
    assert.ok(res.instants.sunrise < res.instants.dhuhr);
    assert.ok(res.instants.dhuhr < res.instants.asr);
    assert.ok(res.instants.asr < res.instants.maghrib);
    assert.ok(res.instants.maghrib < res.instants.isha);
});

test('prayer: no location returns the no_location error (not a crash)', async () => {
    const { context } = loadBridge({ adhan: true });
    const res = await context.altaqwaa.prayer();
    assert.equal(res.error, 'no_location');
});

test('qibla: Cairo bearing is ~136.5°', async () => {
    const { context } = loadBridge();
    await context.altaqwaa.settings.set('prayer_lat', '30.0444');
    await context.altaqwaa.settings.set('prayer_lon', '31.2357');
    const res = await context.altaqwaa.qibla();
    assert.ok(Math.abs(res.bearing - 136.5) < 1, 'bearing ' + res.bearing);
});

test('calendar: returns Hijri + Gregorian parts', async () => {
    const { context } = loadBridge();
    const cal = await context.altaqwaa.calendar();
    assert.ok(cal.hijri.day >= 1 && cal.hijri.day <= 30);
    assert.ok(cal.hijri.year > 1400);
    assert.ok(cal.gregorian.year >= 2026);
    assert.ok(cal.hijriAr.includes('هـ'));
});

test('library: list / categories / item / related over gz + plain-JSON fallback', async () => {
    const { context } = loadBridge();
    const status = await context.altaqwaa.library.status();
    assert.equal(status.totalItems, 6);
    assert.equal(status.ok, true);

    const list = await context.altaqwaa.library.list({ type: 'fatwa', page: 1, perPage: 20 });
    assert.equal(list.total, 2);
    assert.equal(list.items.length, 2);
    assert.equal(list.totalPages, 1);
    // Newest-first is the fixture order (binbaz-1 first).
    assert.equal(list.items[0].id, 'binbaz-1');

    const popular = await context.altaqwaa.library.list({ type: 'fatwa', sort: 'popular' });
    assert.equal(popular.items[0].id, 'binbaz-2', 'popular order follows the index');

    const byCat = await context.altaqwaa.library.list({ type: 'fatwa', category: 'الطهارة' });
    assert.equal(byCat.total, 1);
    assert.equal(byCat.items[0].id, 'binbaz-1');

    const cats = await context.altaqwaa.library.categories('fatwa');
    assert.deepEqual(plain(cats.map((c) => c.name).sort()), ['الصلاة', 'الطهارة']);

    const item = await context.altaqwaa.library.item('binbaz-1');
    assert.equal(item.title, 'حكم الوضوء');
    assert.equal(item.content, 'نص الفتوى كاملاً');

    const related = await context.altaqwaa.library.related('binbaz-1');
    assert.equal(related.length, 1);
    assert.equal(related[0].id, 'binbaz-2');

    // History has no .gz fixture — the plain-JSON fallback must work.
    const hist = await context.altaqwaa.library.item('hist-1');
    assert.equal(hist.title, 'فتح مكة');
    const histList = await context.altaqwaa.library.list({ type: 'history' });
    assert.equal(histList.total, 1);
});

test('library: search across types + dataset search', async () => {
    const { context } = loadBridge();
    const res = await context.altaqwaa.search('الوضوء');
    assert.ok(res.total >= 1);
    assert.ok(res.results.some((r) => r.id === 'binbaz-1'));
    const quran = await context.altaqwaa.search('الفاتحة');
    assert.ok(quran.results.some((r) => r.type === 'quran'));
    const empty = await context.altaqwaa.search('');
    assert.equal(empty.total, 0);
});

test('quiz: topics + questions shape', async () => {
    const { context } = loadBridge();
    const questions = await context.altaqwaa.quiz.questions({ count: 2 });
    assert.equal(questions.length, 2);
    for (const q of questions) {
        assert.ok(q.id && q.question && Array.isArray(q.answers) && q.answers.length >= 2);
        assert.ok(q.answers.some((a) => a.correct === true));
        assert.ok(q.explanation.startsWith('https://'));
    }
    const saved = await context.altaqwaa.quiz.save({ score: 2, total: 2 });
    assert.equal(saved.ok, true);
});

test('PKCE: challenge is base64url(SHA-256(verifier))', async () => {
    const { context } = loadBridge();
    const internals = context.__ruknMobileBridge._internals;
    const pair = await internals.createPkcePair();
    assert.ok(pair.verifier.length >= 32);
    assert.ok(pair.challenge.length >= 32);
    const expected = createHash('sha256').update(pair.verifier).digest('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    assert.equal(pair.challenge, expected);
});

test('version compare + update dismiss / snooze rules', async () => {
    const { context } = loadBridge();
    const cmp = context.__ruknMobileBridge._internals.compareVersions;
    assert.equal(cmp('1.1.16', '1.1.15'), 1);
    assert.equal(cmp('1.1.15', '1.1.16'), -1);
    assert.equal(cmp('1.1.16', '1.1.16'), 0);
    assert.equal(cmp('1.2.0', '1.1.16'), 1);
    assert.equal(cmp('2.0.0', '1.9.9'), 1);

    const updates = context.altaqwaa.updates;
    assert.equal(await updates.shouldShow('1.1.17'), true);
    await updates.dismiss('1.1.17');
    assert.equal(await updates.shouldShow('1.1.17'), false);
    assert.equal(await updates.shouldShow('1.1.18'), true);
    await updates.dismissLater('1.1.18');
    assert.equal(await updates.shouldShow('1.1.18'), false, 'snoozed for 24h');
});

test('downloads manager: a YouTube job fails fast with a clear Arabic reason', async () => {
    const { context } = loadBridge();
    const courses = context.altaqwaa.courses;
    const enqueued = await courses.download({
        personId: 'ayman', courseId: 'c1', videoId: 'abc123',
        title: 'الحلقة الأولى', source: 'youtube', quality: '720',
    });
    assert.equal(enqueued.ok, true);
    let snap = await courses.downloadsSnapshot();
    assert.equal(snap.jobs.length, 1);
    assert.equal(snap.jobs[0].state, 'queued');
    await sleep(700);
    snap = await courses.downloadsSnapshot();
    assert.equal(snap.jobs[0].state, 'error');
    assert.equal(snap.jobs[0].errorKind, 'youtube_not_supported');
    assert.ok(snap.jobs[0].errorTitle.includes('الهاتف'));
    assert.ok(snap.jobs[0].errorHint.includes('الحاسوب'));
    assert.equal(snap.counts.error, 1);
    // Retry re-queues it, then it fails again (same reason).
    await courses.downloadsRetry(snap.jobs[0].id);
    snap = await courses.downloadsSnapshot();
    assert.equal(snap.jobs[0].state, 'queued');
    await sleep(700);
    snap = await courses.downloadsSnapshot();
    assert.equal(snap.jobs[0].state, 'error');
    await courses.downloadsClearFinished();
    snap = await courses.downloadsSnapshot();
    assert.equal(snap.jobs.length, 0);
});

test('downloads manager: onDownloadsUpdate fires on every change', async () => {
    const { context } = loadBridge();
    const events = [];
    const unsub = context.altaqwaa.courses.onDownloadsUpdate((snap) => events.push(snap));
    await context.altaqwaa.courses.downloadsEnqueue({ videoId: 'x1', title: 't', source: 'youtube' });
    await sleep(700);
    unsub();
    assert.ok(events.length >= 2, 'enqueue + fail events fired, got ' + events.length);
    assert.equal(events[events.length - 1].jobs[0].state, 'error');
});

test('khatmah mirror + wird reminder feed the background schedule', async () => {
    const { context } = loadBridge();
    const internals = context.__ruknMobileBridge._internals;
    await context.altaqwaa.khatmah.mirror({
        id: 'p1', reminderEnabled: true, reminderTime: '21:30',
        pagesReadToday: 0, lastReadDate: '2026-12-01',
    });
    await context.altaqwaa.wird.reportReminder({
        enabled: true, time: '21:30', doneToday: false, date: '2026-12-01',
    });
    const reminder = await context.altaqwaa.wird.getReminder();
    assert.equal(reminder.enabled, true);
    assert.equal(reminder.time, '21:30');
    const settings = await context.altaqwaa.settings.get();
    const events = internals.buildScheduleEvents(settings, new Date('2026-12-01T12:00:00+02:00').getTime());
    assert.ok(events.some((e) => e.title === 'وردك اليومي'), 'wird event scheduled');
    assert.ok(events.some((e) => e.kind === 'adhkar' && e.title === 'أذكار الصباح'));
});

test('background: schedule has 5 adhan events per day + adhkar', async () => {
    const { context } = loadBridge({ adhan: true });
    const internals = context.__ruknMobileBridge._internals;
    await context.altaqwaa.settings.set('prayer_lat', '30.0444');
    await context.altaqwaa.settings.set('prayer_lon', '31.2357');
    await context.altaqwaa.settings.set('prayer_timezone', 'Africa/Cairo');
    const settings = await context.altaqwaa.settings.get();
    const events = internals.buildScheduleEvents(settings, new Date('2026-12-01T00:30:00+02:00').getTime());
    const adhanEvents = events.filter((e) => e.kind === 'adhan' && !e.remind);
    // Today (5 prayers) + tomorrow (5 prayers) = 10 adhan events.
    assert.equal(adhanEvents.length, 10);
    assert.ok(adhanEvents.every((e) => e.title.startsWith('حان الآن وقت صلاة')));
});

test('courses.stream rejects (the player falls back to the embed)', async () => {
    const { context } = loadBridge();
    await assert.rejects(
        () => context.altaqwaa.courses.stream({ source: 'youtube', videoId: 'abc' }),
        /غير متاحة/,
    );
    const diag = await context.altaqwaa.courses.diagnosticsRun();
    assert.equal(diag.ytdlpAvailable, false);
    assert.equal(diag.platform, 'android');
});

test('bookmarks / hidden / custom content / reader state round-trip', async () => {
    const { context } = loadBridge();
    const api = context.altaqwaa;
    const t1 = await api.bookmarks.toggle('binbaz-1');
    assert.equal(t1.bookmarked, true);
    assert.deepEqual(plain(await api.bookmarks.list()), ['binbaz-1']);
    const t2 = await api.bookmarks.toggle('binbaz-1');
    assert.equal(t2.bookmarked, false);

    await api.hidden.hide('books', 'b1');
    assert.deepEqual(plain(await api.hidden.get()), { books: ['b1'] });
    await api.hidden.unhide('books', 'b1');
    assert.deepEqual(plain(await api.hidden.get()), { books: [] });

    const added = await api.customContent.add({ title: 'ذكري الخاص', text: '...' });
    assert.ok(added.id);
    assert.equal((await api.customContent.list()).length, 1);
    await api.customContent.remove(added.id);
    assert.equal((await api.customContent.list()).length, 0);

    await api.readerState.setPage('seer-prophet', 12);
    const state = await api.readerState.get('seer-prophet');
    assert.equal(state.page, 12);
});

test('data(): bundled datasets load by name', async () => {
    const { context } = loadBridge();
    const books = await context.altaqwaa.data('books');
    assert.equal(books.books[0].title, 'الأربعون النووية');
    const quran = await context.altaqwaa.data('quran');
    assert.equal(quran.surahs[0].name, 'الفاتحة');
});

test('data(): gzipped first, plain-JSON fallback (1.1.16 mobile startup fix)', async () => {
    const { context } = loadBridge();
    // quran has a .gz route in the stub: must load through gunzip.
    const quran = await context.altaqwaa.data('quran');
    assert.equal(quran.surahs[0].englishName, 'Al-Faatiha');
    // books has no .gz route: the bridge must fall back to plain JSON.
    const books = await context.altaqwaa.data('books');
    assert.equal(books.books[0].author, 'النووي');
    // A missing dataset still rejects clearly (no silent blank screen).
    await assert.rejects(() => context.altaqwaa.data('nope'), /dataset missing/);
});

test('auth: sign-in without config rejects with a clear message', async () => {
    const { context } = loadBridge();
    await assert.rejects(
        () => context.altaqwaa.auth.signInWithGoogle({}),
        /غير جاهزة/,
    );
    assert.equal(await context.altaqwaa.auth.getUser(), null);
});
