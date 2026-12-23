import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs-extra';
import path from 'node:path';
import {
    createPlan, markPagesRead, homeProgress, todayStr,
} from '../renderer/src/lib/khatmah.js';

const ROOT = path.join(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ---------- 1.1.1: Home progress bar data (homeProgress) ---------- */

test('homeProgress: no plan → null', () => {
    assert.equal(homeProgress(null), null);
    assert.equal(homeProgress(undefined), null);
});

test('homeProgress: mid-plan — percent, read/total/remaining, awrad, ahead', () => {
    const plan = createPlan({ durationDays: 30, name: 'ختمتي' }); // 21 pages/day
    const advanced = markPagesRead(plan, 42);
    const hp = homeProgress(advanced);
    assert.equal(hp.percent, 7); // round(42/604*100)
    assert.equal(hp.read, 42);
    assert.equal(hp.total, 604);
    assert.equal(hp.remaining, 562);
    assert.equal(hp.previousAwrad, 2); // 42 / 21
    assert.equal(hp.futureAwrad, 27); // ceil(562 / 21)
    assert.equal(hp.aheadDays, 2); // 0 days elapsed, 42 pages read
    assert.equal(hp.behindDays, 0);
    assert.equal(hp.schedule, 'ahead');
    assert.equal(hp.done, false);
});

test('homeProgress: behind schedule when days elapsed with no reading', () => {
    const plan = createPlan({ durationDays: 30, name: 'ختمتي' });
    const fiveDaysAgo = new Date();
    fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);
    const stale = { ...plan, startDate: todayStr(fiveDaysAgo) };
    const hp = homeProgress(stale);
    assert.equal(hp.read, 0);
    assert.equal(hp.behindDays, 5); // 5 days × 21 pages missed
    assert.equal(hp.aheadDays, 0);
    assert.equal(hp.schedule, 'behind');
});

test('homeProgress: on-time at the start, 100% when completed', () => {
    const plan = createPlan({ durationDays: 30, name: 'ختمتي' });
    const hp0 = homeProgress(plan);
    assert.equal(hp0.percent, 0);
    assert.equal(hp0.schedule, 'on-time');
    const done = { ...plan, currentPage: 604, completed: true };
    const hpDone = homeProgress(done);
    assert.equal(hpDone.percent, 100);
    assert.equal(hpDone.read, 604);
    assert.equal(hpDone.remaining, 0);
    assert.equal(hpDone.done, true);
});

test('homeProgress: same numbers as the Wird page helpers (no duplicated logic)', () => {
    const plan = markPagesRead(createPlan({ durationDays: 30 }), 63);
    const hp = homeProgress(plan);
    assert.equal(hp.percent, 10); // round(63/604*100)
    assert.equal(hp.previousAwrad, 3);
    assert.equal(hp.futureAwrad, 26); // ceil(541 / 21)
});

/* ---------- 1.1.1: single page only — no two-page view ---------- */

test('single-page only: no double-view option in reader, settings UI or CSS', () => {
    for (const rel of [
        'renderer/src/pages/QuranPage.jsx',
        'renderer/src/pages/SettingsPage.jsx',
        'renderer/src/styles/theme.css',
    ]) {
        const src = read(rel);
        assert.ok(!src.includes('صفحتان'), `${rel} still mentions صفحتان`);
        assert.ok(!src.includes("'double'"), `${rel} still has a 'double' value`);
        assert.ok(!src.includes('two-col'), `${rel} still has two-col layout`);
        assert.ok(!src.includes('reader-pages.double'), `${rel} still has double layout`);
    }
});

test('single-page only: reader and Settings offer flip vs scroll, both persisted', () => {
    const reader = read('renderer/src/pages/QuranPage.jsx');
    assert.ok(reader.includes("setSetting('reading_mode', 'scroll')"));
    assert.ok(reader.includes("setSetting('reading_mode', 'flip')"));
    assert.ok(reader.includes('تمرير للأسفل'), 'reader must label the scroll choice');
    assert.ok(reader.includes('تقليب بالأسهم الجانبية'), 'reader must label the flip choice');
    assert.ok(reader.includes('صفحة واحدة'), 'reader must state single page');
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes("t('reading_mode', 'scroll')"));
    assert.ok(settings.includes("t('reading_mode', 'flip')"));
    assert.ok(settings.includes('تمرير للأسفل'));
    assert.ok(settings.includes('تقليب بالأسهم الجانبية'));
    assert.ok(!settings.includes('عرض الصفحات'), 'Settings must not have a page-view row');
});

/* ---------- 1.1.1: settings service — 'double' migrates to single ---------- */

const DEFAULT_ADHAN = 'عبدالمجيد_السريحي.mp3';
function loadDefaults() {
    const src = read('electron/services/settings.service.mjs');
    const m = src.match(/const DEFAULTS = (\{[\s\S]*?\});\n/m);
    if (!m) throw new Error('DEFAULTS block not found in settings.service.mjs');
    const cleaned = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
    // eslint-disable-next-line no-eval
    return new Function('DEFAULT_ADHAN', 'return ' + cleaned)(DEFAULT_ADHAN);
}

test('settings: reading_view is gone from defaults; reading_mode is scroll|flip', () => {
    const d = loadDefaults();
    assert.ok(!('reading_view' in d), 'reading_view must not be a setting any more');
    assert.equal(d.reading_mode, 'flip'); // Stage 2: printed-page flip is the default
});

test('settings: sanitize drops a saved reading_view=double (migration)', () => {
    const src = read('electron/services/settings.service.mjs');
    assert.ok(src.includes('delete out.reading_view'), 'sanitize must drop reading_view');
    assert.ok(!src.includes("['single', 'double']"), 'no double value may be accepted');
    assert.ok(src.includes("if (!['scroll', 'flip'].includes(out.reading_mode))"));
});
