import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    nextPrayer, adhkarPeriod, khatmaSummary, buildWidgetData, formatCountdown,
} from '../renderer/src/lib/home-widget-core.js';

const H = 3600e3;
const base = new Date('2026-12-26T10:00:00').getTime();
const instants = {
    fajr: base - 5 * H, sunrise: base - 3.5 * H, dhuhr: base + 2 * H,
    asr: base + 5 * H, maghrib: base + 7 * H, isha: base + 8.5 * H,
};

test('nextPrayer: picks the upcoming prayer with countdown', () => {
    const n = nextPrayer(instants, base);
    assert.equal(n.key, 'dhuhr');
    assert.equal(n.name, 'الظهر');
    assert.match(n.countdown, /بعد/);
});

test('nextPrayer: after Isha wraps to tomorrow Fajr', () => {
    const late = base + 10 * H;
    const n = nextPrayer(instants, late, base + 19 * H);
    assert.equal(n.key, 'fajr');
    assert.equal(nextPrayer(instants, late), null);
    assert.equal(nextPrayer(null, base), null);
});

test('formatCountdown: minutes, hours, now', () => {
    assert.equal(formatCountdown(30 * 60000), 'بعد 30 دقيقة');
    assert.equal(formatCountdown(60 * 60000), 'بعد ساعة');
    assert.equal(formatCountdown(90 * 60000), 'بعد 1:30');
    assert.equal(formatCountdown(0), 'الآن');
});

test('adhkarPeriod: morning before noon, evening after', () => {
    assert.equal(adhkarPeriod(new Date('2026-12-26T08:00:00').getTime()).key, 'morning');
    assert.equal(adhkarPeriod(new Date('2026-12-26T17:00:00').getTime()).key, 'evening');
});

test('khatmaSummary: percent and wird line from stored plan', () => {
    const s = khatmaSummary({ currentPage: 303, dailyPages: 20 });
    assert.equal(s.hasPlan, true);
    assert.equal(s.percent, 50);
    assert.match(s.line, /303/);
    assert.equal(khatmaSummary(null).hasPlan, false);
});

test('buildWidgetData: all native strings present', () => {
    const d = buildWidgetData({ instants, plan: { currentPage: 100, dailyPages: 10 }, now: base });
    for (const k of ['prayer_title', 'prayer_time', 'prayer_countdown', 'adhkar_title', 'adhkar_line', 'khatma_title', 'khatma_line', 'khatma_percent']) {
        assert.equal(typeof d[k], 'string', k);
        assert.ok(d[k].length > 0, k);
    }
    const noLoc = buildWidgetData({ instants: null, plan: null, now: base });
    assert.match(noLoc.prayer_time, /موقعك/);
});

/* Native registration: providers, layouts and deep links must stay wired
 * in the manifest or the widgets silently vanish from the picker. */
test('android widgets + update receiver registered in manifest', () => {
    const manifest = fs.readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
    for (const needle of [
        'RuknWidgets$PrayerWidget', 'RuknWidgets$AdhkarWidget', 'RuknWidgets$KhatmaWidget',
        '@xml/widget_prayer_info', '@xml/widget_adhkar_info', '@xml/widget_khatma_info',
        '.UpdateCheckReceiver', 'REQUEST_INSTALL_PACKAGES', 'RECEIVE_BOOT_COMPLETED',
        'android:host="update"', 'android:host="prayer"',
    ]) assert.ok(manifest.includes(needle), needle);
    for (const f of ['widget_prayer', 'widget_adhkar', 'widget_khatma']) {
        const info = fs.readFileSync(new URL(`../android/app/src/main/res/xml/${f}_info.xml`, import.meta.url), 'utf8');
        assert.match(info, /updatePeriodMillis="1800000"/);
        assert.ok(info.includes(`@layout/${f}`), f);
    }
});
