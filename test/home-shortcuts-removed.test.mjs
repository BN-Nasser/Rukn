/* Mohamed: «شيل دول ايه لازمتهم» — the six shortcut cards
 * (الورد الحالي/التسبيح/القبلة/حصن المسلم/أوقات الصلاة/الأذكار)
 * must not render as pinned sidebar cards nor as Home browse
 * cards, while every feature stays reachable from its natural
 * hub/sub-nav and the sidebar stays balanced (no dead void). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HUBS } from '../renderer/src/lib/nav-items.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sidebar = read('renderer/src/components/Sidebar.jsx');
const home = read('renderer/src/pages/Home.jsx');
const css = read('renderer/src/styles/theme.css');

const REMOVED = [
    ['/wird', 'الورد الحالي'], ['/tasbih', 'التسبيح'], ['/qibla', 'القبلة'],
    ['/hisn', 'حصن المسلم'], ['/prayer', 'أوقات الصلاة'], ['/adhkar', 'الأذكار'],
];

test('sidebar renders no pinned shortcut cards', () => {
    assert.ok(!sidebar.includes('sidebar-quick'), 'sidebar-quick markup must be gone');
    assert.ok(!sidebar.includes('SidebarFoot'), 'SidebarFoot must be gone');
    for (const [to, label] of REMOVED) {
        assert.ok(!sidebar.includes(`to: '${to}'`), `sidebar still shortcuts to ${to} (${label})`);
    }
    assert.ok(sidebar.includes('sidebar-brand-foot'), 'quiet brand panel closes the sidebar');
    assert.ok(!css.includes('.sidebar-quick'), 'dead sidebar-quick CSS must be gone');
});

test('home browse grid has none of the six, and is a full 5x2', () => {
    const quick = home.slice(home.indexOf('const QUICK = ['), home.indexOf('];', home.indexOf('const QUICK = [')));
    for (const [to, label] of REMOVED) {
        assert.ok(!quick.includes(`to: '${to}'`), `home browse still cards ${to} (${label})`);
    }
    assert.equal((quick.match(/\{ to:/g) || []).length, 10, 'exactly 10 browse cards remain');
    assert.match(css, /\.home-quick-grid \{ grid-template-columns: repeat\(5, 1fr\)/);
});

test('features stay reachable from their natural hubs', () => {
    const sections = HUBS.flatMap((h) => h.sections.map((s) => s.to));
    for (const to of ['/wird', '/tasbih', '/qibla', '/hisn']) {
        assert.ok(sections.includes(to), `${to} must stay in a hub sub-nav`);
    }
    const hubs = HUBS.map((h) => h.to);
    assert.ok(hubs.includes('/adhkar') && hubs.includes('/prayer'), 'adhkar/prayer hubs stay');
    // Wird card + next-prayer card on Home are features, not shortcuts: kept.
    assert.ok(home.includes('CurrentWirdCard') && home.includes('NextPrayerPanel'));
});

test('sidebar balance: distributed nav rows + themed brand panel, no void', () => {
    assert.match(css, /\.sidebar \.nav-item \{ flex: 1 1 auto; min-height: 44px; max-height: 72px; \}/);
    const foot = css.match(/\.sidebar-brand-foot \{([^}]*)\}/s);
    assert.ok(foot, 'brand foot rule missing');
    assert.match(foot[1], /margin-top: auto/);
    assert.match(foot[1], /var\(--rukn-gold-border\)/);
    assert.match(foot[1], /var\(--surface\)/);
    assert.match(foot[1], /var\(--gold-soft\)/);
});
