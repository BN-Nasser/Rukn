import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    phaseForTime, greetingForPhase, greetingForTime,
    toArabicDigits, formatPrayerTimeAr,
} from '../renderer/src/lib/day-phase.js';
import { HOME_CARDS } from '../renderer/src/lib/home-layout.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('day phase: tied to prayer instants (fajr/duha/maghrib/night)', () => {
    const H = 3600 * 1000;
    const day = { fajr: 5 * H, sunrise: 6.5 * H, maghrib: 18 * H, isha: 19.5 * H };
    assert.equal(phaseForTime(4 * H, day), 'night');
    assert.equal(phaseForTime(5.5 * H, day), 'fajr');
    assert.equal(phaseForTime(10 * H, day), 'duha');
    assert.equal(phaseForTime(17 * H, day), 'duha');
    assert.equal(phaseForTime(18.5 * H, day), 'maghrib');
    assert.equal(phaseForTime(22 * H, day), 'night');
    /* no location -> honest hour fallback */
    assert.equal(phaseForTime(new Date(2026, 11, 24, 5, 0).getTime(), null), 'fajr');
    assert.equal(phaseForTime(new Date(2026, 11, 24, 10, 0).getTime(), null), 'duha');
    assert.equal(phaseForTime(new Date(2026, 11, 24, 18, 0).getTime(), null), 'maghrib');
    assert.equal(phaseForTime(new Date(2026, 11, 24, 23, 0).getTime(), null), 'night');
});

test('greeting matches the phase (never morning over a night sky)', () => {
    assert.equal(greetingForPhase('fajr', 5), 'صباح الخير');
    assert.equal(greetingForPhase('duha', 9), 'صباح الخير');
    assert.equal(greetingForPhase('duha', 15), 'طابت أوقاتك');
    assert.equal(greetingForPhase('maghrib', 18), 'مساء الخير');
    assert.equal(greetingForPhase('night', 23), 'طاب مساؤك');
    assert.equal(greetingForTime(new Date(2026, 11, 24, 23, 0).getTime(), null), 'طاب مساؤك');
});

test('numerals unified: Arabic-Indic everywhere on the home surface', () => {
    assert.equal(toArabicDigits('24 جمادى الآخرة 1448'), '٢٤ جمادى الآخرة ١٤٤٨');
    assert.equal(formatPrayerTimeAr('5:32 AM'), '٥:٣٢ ص');
    assert.equal(formatPrayerTimeAr('12:05 PM'), '١٢:٠٥ م');
    assert.equal(formatPrayerTimeAr('--:--'), '--:--');
    const home = read('renderer/src/pages/Home.jsx');
    assert.ok(!home.includes('35,000'), 'western numerals in search placeholder');
    /* home search bar removed at Mohamed's request — no placeholder at all */
    assert.ok(!home.includes('search-shell'), 'home search bar must not return');
    const header = read('renderer/src/components/PremiumHeader.jsx');
    assert.ok(header.includes('toArabicDigits(cal.hijri)'), 'hijri year not unified');
});

test('home: next prayer in the hero, widgets in Settings, one filled gold', () => {
    const home = read('renderer/src/pages/Home.jsx');
    assert.ok(home.includes('NextPrayerPanel'), 'next-prayer panel missing');
    assert.ok(home.includes('الصلاة التالية'), 'next-prayer label missing');
    assert.ok(home.includes('remainingSeconds'), 'live countdown missing');
    assert.ok(!home.includes('ويدجتات سطح المكتب'), 'widgets card still on home');
    assert.deepEqual(HOME_CARDS.map((c) => c.id), ['wird', 'today', 'day', 'browse']);
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes("tab === 'widgets'"), 'widgets settings tab missing');
    /* filled gold = the wird only; day card + edit toggle are outline */
    assert.ok(home.includes('btn btn-outline-gold'), 'outline gold missing');
    assert.ok(!home.includes('btn-gold'), 'a competing filled-gold button remains on home');
});

test('home quick cards: differentiated icons, purpose hints, all gold', () => {
    const home = read('renderer/src/pages/Home.jsx');
    for (const icon of ['BookOpen }', 'BookmarkCheck', 'Target']) {
        assert.ok(home.includes(icon), `${icon} missing`);
    }
    assert.ok(home.includes('تصفح السور والقراءة'), 'mushaf purpose hint missing');
    /* الورد الحالي browse card removed at Mohamed's request
     * («شيل دول ايه لازمتهم») — see home-shortcuts-removed.test. */
    assert.ok(!home.includes('ورد اليوم وتقدمه'), 'removed wird shortcut card is back');
    assert.ok(home.includes('الخطة والتقدم الكلي'), 'khatmah purpose hint missing');
    for (const off of ['#8b5cf6', '#ea580c', '#3b82f6', '124,58,237', '234,88,12', '37,99,235']) {
        assert.ok(!home.includes(off), `off-identity color ${off} remains`);
    }
    const css = read('renderer/src/styles/theme.css');
    assert.match(css, /\.home-quick-ico \{[^}]*color: var\(--gold\)/s);
});

test('hijri date shown once (hero), not in titlebar/sidebar/mobile bar', () => {
    for (const p of ['renderer/src/components/Titlebar.jsx',
        'renderer/src/components/Sidebar.jsx',
        'renderer/src/components/MobileShell.jsx']) {
        assert.ok(!read(p).includes('cal.hijri'), `${p} still shows the hijri date`);
        assert.ok(!read(p).includes('sidebar-date'), `${p} still has the date block`);
    }
    assert.ok(read('renderer/src/components/PremiumHeader.jsx').includes('ph-hijri'));
});

test('shell: bottom padding, sidebar wide / bottom nav mobile-only, calm default', () => {
    const css = read('renderer/src/styles/theme.css');
    assert.match(css, /\.content \{ padding-bottom: 72px; \}/);
    assert.match(css, /body\.has-player \.content \{ padding-bottom: 148px; \}/);
    assert.match(css, /\.m-tabs \{ display: none; \}/);
    assert.match(css, /html\.is-mobile \.m-tabs \{ display: grid; \}/);
    assert.match(css, /@media \(min-width: 861px\)/);
    const app = read('renderer/src/App.jsx');
    assert.ok(app.includes('mobile && !readerFullscreen ? <BottomNav />'), 'bottom nav not mobile-gated');
    assert.ok(app.includes('phase={dayPhase}'), 'calm-time phase not wired');
    /* mosque only in the hero card, not the page background scene */
    const scenes = read('renderer/src/components/WallpaperScenes.jsx');
    const calmTime = scenes.slice(scenes.indexOf('function SceneCalmTime'), scenes.indexOf('const SCENES'));
    assert.ok(!calmTime.includes('<Stars'), 'calm-time has a star field');
    assert.ok(calmTime.includes('star8'), '8-point star lattice missing');
    assert.ok(read('renderer/src/components/PremiumHeader.jsx').includes('ph-mosque'));
    /* light theme is warm cream; small text is larger */
    assert.ok(css.includes('--bg: #f7efdc'), 'cream light bg missing');
    assert.ok(css.includes('--font-xs: 12px'), 'small text not enlarged');
    assert.ok(css.includes('--font-sm: 13.5px'), 'small text not enlarged');
});

test('settings: calm-time default + one-time migration off the night skyline', () => {
    for (const p of ['electron/services/settings.service.mjs', 'renderer/src/mobile/settings.js']) {
        const src = read(p);
        assert.ok(src.includes("bg_wallpaper: 'calm-time'"), `${p} default not calm-time`);
        assert.ok(src.includes("'calm-time'"), `${p} allowlist missing calm-time`);
        assert.ok(src.includes('bg_wallpaper_v2'), `${p} migration flag missing`);
        assert.ok(src.includes("out.bg_wallpaper === 'midnight-geometric'"), `${p} migration missing`);
    }
});
