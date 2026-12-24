import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    PRAYER_PERIODS, PERIOD_KEYS, periodForTime, greetingForPeriod,
    periodOverrideFromHash, simulatedNowForPeriod, periodMeta,
} from '../renderer/src/lib/day-phase.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const H = 3600 * 1000;
/* a Cairo winter day: fajr 5:15, sunrise 6:45, dhuhr 11:56,
 * asr 14:43, maghrib 17:01, isha 18:24 */
const day = { fajr: 5.25 * H, sunrise: 6.75 * H, dhuhr: 11.93 * H, asr: 14.72 * H, maghrib: 17.02 * H, isha: 18.4 * H };

test('dynamic hero: six prayer periods tied to the computed instants', () => {
    assert.deepEqual(PERIOD_KEYS, ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha']);
    assert.equal(periodForTime(3 * H, day), 'isha', 'before fajr is still the night');
    assert.equal(periodForTime(5.5 * H, day), 'fajr');
    assert.equal(periodForTime(8 * H, day), 'sunrise');
    assert.equal(periodForTime(12.5 * H, day), 'dhuhr');
    assert.equal(periodForTime(15.5 * H, day), 'asr');
    assert.equal(periodForTime(17.5 * H, day), 'maghrib');
    assert.equal(periodForTime(20 * H, day), 'isha');
    /* boundary: the prayer time itself starts its period */
    assert.equal(periodForTime(day.maghrib, day), 'maghrib');
    assert.equal(periodForTime(day.fajr, day), 'fajr');
    /* no location -> honest hour fallback, still six periods */
    const at = (h) => periodForTime(new Date(2026, 11, 24, h, 0).getTime(), null);
    assert.equal(at(5), 'fajr'); assert.equal(at(8), 'sunrise');
    assert.equal(at(12), 'dhuhr'); assert.equal(at(16), 'asr');
    assert.equal(at(18), 'maghrib'); assert.equal(at(23), 'isha'); assert.equal(at(2), 'isha');
});

test('dynamic hero: greeting follows the period (never morning at night)', () => {
    assert.equal(greetingForPeriod('fajr'), 'صباح الخير');
    assert.equal(greetingForPeriod('sunrise'), 'صباح الخير');
    assert.equal(greetingForPeriod('dhuhr'), 'طاب نهارك');
    assert.equal(greetingForPeriod('asr'), 'طابت أوقاتك');
    assert.equal(greetingForPeriod('maghrib'), 'مساء الخير');
    assert.equal(greetingForPeriod('isha'), 'طاب مساؤك');
    for (const p of PRAYER_PERIODS) {
        assert.ok(p.label && p.hint, `${p.key} missing label/hint`);
        assert.equal(periodMeta(p.key), p);
    }
});

test('dynamic hero: preview override pins one period, unknown ignored', () => {
    assert.equal(periodOverrideFromHash('#/?period=fajr'), 'fajr');
    assert.equal(periodOverrideFromHash('#/?period=isha'), 'isha');
    assert.equal(periodOverrideFromHash('#/?period=bogus'), null);
    assert.equal(periodOverrideFromHash('#/'), null);
    assert.equal(periodOverrideFromHash(''), null);
    const sim = simulatedNowForPeriod('maghrib', day);
    assert.equal(periodForTime(sim, day), 'maghrib', 'simulated now lands inside its period');
    assert.equal(simulatedNowForPeriod('fajr', null), null);
});

test('dynamic hero: wired into Home + header, theme still recolors it', () => {
    const home = read('renderer/src/pages/Home.jsx');
    assert.ok(home.includes('periodForTime(clock, instants)'), 'period not tied to prayer instants');
    assert.ok(home.includes('greetingForPeriod(period)'), 'greeting not period-driven');
    assert.ok(home.includes('period={period}'), 'period not passed to the hero header');
    assert.ok(!home.includes('HeroBackgroundPicker'), 'hero picker must stay in Settings only');
    assert.ok(!home.includes('search-shell'), 'home search bar must not return');
    const header = read('renderer/src/components/PremiumHeader.jsx');
    assert.ok(header.includes('data-period'), 'hero data-period missing');
    assert.ok(header.includes('PeriodSky'), 'period sky scene missing');
    assert.ok(header.includes('ph-period-pill'), 'period pill missing');
    const css = read('renderer/src/styles/theme.css');
    for (const k of PERIOD_KEYS) {
        assert.ok(css.includes(`[data-period="${k}"]`), `period palette missing for ${k}`);
    }
    /* period colours blend with theme tokens, never a fixed slab */
    const block = css.slice(css.indexOf('Dynamic home hero: prayer-period sky'));
    assert.ok(block.includes('color-mix(in srgb, var(--period-0)'), 'period sky not blended');
    assert.ok(block.includes('var(--sky-0'), 'theme sky token not in the blend');
    assert.ok(block.includes('var(--feature-gold)'), 'theme gold token not in the blend');
    /* light themes get pale versions of every period sky */
    for (const k of PERIOD_KEYS) {
        assert.ok(block.includes(`[data-theme="ivory-mushaf"]`) && block.includes(`[data-period="${k}"]`),
            `light period sky missing for ${k}`);
    }
    /* balanced hero, reference next-prayer card untouched in shape */
    assert.match(block, /\.premium-header--hero \{ min-height: 0; \}/);
    assert.ok(home.includes('الصلاة التالية') && home.includes('كل المواقيت') && home.includes('hnp-chip'));
    assert.ok(!home.includes('TodayTimesPanel') && !home.includes('hnp-progress'));
});

test('home: no search bar in the titlebar on Home, search stays elsewhere', () => {
    const titlebar = read('renderer/src/components/Titlebar.jsx');
    assert.ok(titlebar.includes("route.path === '/' ? null"), 'titlebar search must hide on Home');
    assert.ok(titlebar.includes('titlebar-search'), 'search must stay on other pages');
});

test('default theme stays charcoal-amber with all six premium themes in settings', () => {
    const settings = read('electron/services/settings.service.mjs');
    assert.ok(settings.includes("theme_name: 'charcoal-amber'"), 'charcoal-amber must stay the default');
    for (const t of ['charcoal-amber', 'navy-champagne', 'ivory-mushaf', 'burgundy-rose', 'royal-indigo', 'desert-terracotta']) {
        assert.ok(settings.includes(`'${t}'`), `${t} missing from theme allowlist`);
    }
});
