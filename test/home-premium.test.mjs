import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    HOME_CARDS, DEFAULT_HOME_LAYOUT, normalizeHomeLayout,
    visibleHomeCards, homeExtraEnabled, homeLayoutReducer,
} from '../renderer/src/lib/home-layout.js';
import { createPlan, todaysWird, tomorrowsWird } from '../renderer/src/lib/khatmah.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('default home: purposeful sections only, browse opt-in hidden, shortcuts gone', () => {
    assert.deepEqual(visibleHomeCards(null), ['wird', 'today', 'day']);
    assert.deepEqual(DEFAULT_HOME_LAYOUT.hidden, ['browse']);
    assert.equal(homeExtraEnabled(null, 'browse'), false);
    /* a layout saved before the opt-in change migrates to hidden */
    const legacy = normalizeHomeLayout({ order: ['wird', 'day', 'browse'], hidden: [] });
    assert.deepEqual(visibleHomeCards(legacy), ['wird', 'today', 'day']);
    /* an explicit Settings opt-in (v2) is respected and persists */
    const optedIn = homeLayoutReducer(null, { type: 'setHidden', id: 'browse', hidden: false });
    assert.equal(optedIn.v, 2);
    assert.equal(homeExtraEnabled(optedIn, 'browse'), true);
    assert.equal(homeExtraEnabled(normalizeHomeLayout(optedIn), 'browse'), true);
    /* reset returns to the premium default */
    assert.deepEqual(homeLayoutReducer(optedIn, { type: 'reset' }).hidden, ['browse']);
    assert.deepEqual(HOME_CARDS.filter((c) => c.optIn).map((c) => c.id), ['browse']);
});

test('tomorrow wird: starts right after today wird, at the daily pace', () => {
    const plan = { ...createPlan({ dailyPages: 20 }), currentPage: 101, startDate: '2026-12-01' };
    const today = todaysWird(plan, '2026-12-24');
    const tomorrow = tomorrowsWird(plan, '2026-12-24');
    assert.equal(today.start, 101);
    assert.equal(tomorrow.start, today.end + 1, 'tomorrow starts where today ends');
    assert.equal(tomorrow.count, 20);
    assert.equal(tomorrow.end, tomorrow.start + 19);
    assert.equal(tomorrow.done, false);
    /* last stretch: tomorrow clamps to the final page */
    const nearEnd = { ...plan, currentPage: 580 };
    const t2 = tomorrowsWird(nearEnd, '2026-12-24');
    assert.equal(t2.end, 604);
    /* today reaching 604 / completed / no plan: no tomorrow wird */
    assert.equal(tomorrowsWird({ ...plan, currentPage: 600 }, '2026-12-24').done, true);
    assert.equal(tomorrowsWird({ ...plan, completed: true }, '2026-12-24').done, true);
    assert.equal(tomorrowsWird(null).done, true);
});

test('home surface: tomorrow wird + khatma progress + adhkar of time, opt-ins gated', () => {
    const home = read('renderer/src/pages/Home.jsx');
    for (const label of ['ورد اليوم', 'ورد بكرة — يبدأ غداً', 'تقدم الختمة', 'أذكار الوقت', 'متابعة القراءة']) {
        assert.ok(home.includes(label), `${label} missing on home`);
    }
    assert.ok(home.includes('buildKhatmaCard'), 'khatma card model not wired on home');
    assert.ok(read('renderer/src/lib/khatma-card.js').includes('tomorrowsWird'), 'tomorrow wird not wired in card model');
    const sidebar = read('renderer/src/components/Sidebar.jsx');
    assert.ok(!sidebar.includes('sidebar-quick'), 'sidebar shortcut cards must stay removed');
    assert.ok(sidebar.includes('sidebar-brand-foot') && sidebar.includes('sidebar-day'),
        'brand panel + khatma summary missing from sidebar foot');
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes('أقسام الرئيسية'), 'settings opt-in section missing');
    assert.ok(settings.includes("type: 'setHidden'"), 'settings toggles not persisted to home_layout');
    /* v2 marker survives both settings sanitizers */
    for (const p of ['electron/services/settings.service.mjs', 'renderer/src/mobile/settings.js']) {
        assert.ok(read(p).includes('v: out.home_layout.v === 2 ? 2 : undefined'), `${p} drops home_layout v`);
    }
    /* new home surfaces are theme-token based (theme recolors all) */
    const css = read('renderer/src/styles/theme.css');
    for (const sel of ['.home-wird-grid', '.home-today-grid', '.sidebar-day']) {
        assert.ok(css.includes(sel), `${sel} css missing`);
    }
    const block = css.slice(css.indexOf('Premium default home'), css.indexOf('sidebar without shortcut cards'));
    assert.ok(!/#[0-9a-fA-F]{6}/.test(block), 'hard-coded hex in new home css breaks theme recolor');
});
