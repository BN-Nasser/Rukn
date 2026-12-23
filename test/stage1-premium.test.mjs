import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeBottomItems, bottomNavItems, MAX_BOTTOM_ITEMS } from '../renderer/src/lib/nav-items.js';
import { resolveWallpaper, normalizeWallpaper, DEFAULT_WALLPAPER } from '../renderer/src/lib/wallpapers.js';
import { formatCountdown, remainingSeconds, selectNextPrayer } from '../renderer/src/lib/prayer-countdown.js';
import { percentComplete, remainingPages, homeProgress } from '../renderer/src/lib/khatmah.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* §3.2 nav config */
test('bottom nav: defaults when empty, max five, unknown routes rejected', () => {
    assert.deepEqual(normalizeBottomItems([]), ['/', '/quran', '/adhkar', '/prayer', '/khutbah']);
    assert.deepEqual(normalizeBottomItems(null), ['/', '/quran', '/adhkar', '/prayer', '/khutbah']);
    assert.deepEqual(normalizeBottomItems(['/nope', 42, '/prayer', '/prayer']), ['/prayer']);
    const many = normalizeBottomItems(['/', '/quran', '/adhkar', '/prayer', '/khutbah', '/hisn', '/tasbih']);
    assert.equal(many.length, MAX_BOTTOM_ITEMS);
    const items = bottomNavItems(['/quran', '/prayer']);
    assert.equal(items.at(-1).label, 'القائمة');
    assert.equal(items[0].label, 'القرآن');
    assert.equal(items[1].label, 'الصلاة');
});

/* §3.4 countdown */
test('countdown formatter and remaining from absolute instant (no drift)', () => {
    assert.equal(formatCountdown(0).text, '00:00:00');
    assert.equal(formatCountdown(3661).text, '01:01:01');
    assert.equal(formatCountdown(-50).text, '00:00:00');
    const at = 1_700_000_000_000;
    assert.equal(remainingSeconds(at, at - 90_000), 90);
    assert.equal(remainingSeconds(at, at + 5_000), 0);
    assert.equal(remainingSeconds(null), null);
});

test('next prayer selection across the day boundary (after Isha -> tomorrow Fajr)', () => {
    const day = new Date('2026-12-23T00:00:00').getTime();
    const h = 3600_000;
    const entries = [
        { key: 'fajr', at: day + 5 * h },
        { key: 'dhuhr', at: day + 12 * h },
        { key: 'isha', at: day + 19 * h },
    ];
    assert.equal(selectNextPrayer(entries, day + 4 * h).key, 'fajr');
    assert.equal(selectNextPrayer(entries, day + 13 * h).key, 'isha');
    const afterIsha = selectNextPrayer(entries, day + 20 * h);
    assert.equal(afterIsha.key, 'fajr');
    assert.equal(afterIsha.tomorrow, true);
    assert.equal(afterIsha.at, day + 5 * h + 24 * h);
    assert.equal(selectNextPrayer([], day), null);
});

/* §3.5 khatma ring maths: ahead / on time / behind */
function planAt(currentPage, startDaysAgo, durationDays = 60) {
    const start = new Date(Date.now() - startDaysAgo * 86400000);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
        id: 't', name: 'ختمة', type: 'personal', durationDays, dailyPages: 11,
        startDate: iso(start), currentPage, pagesReadToday: 0,
        lastReadDate: iso(new Date()), streak: 0, completed: false,
    };
}
test('khatma percent/remaining and schedule states', () => {
    const mid = planAt(303, 30); /* read 302 of 604 = 50% */
    assert.equal(percentComplete(mid), 50);
    assert.equal(remainingPages(mid), 302);
    assert.equal(homeProgress(planAt(500, 10)).schedule, 'ahead');
    assert.equal(homeProgress(planAt(50, 50)).schedule, 'behind');
    const hp = homeProgress(mid);
    assert.equal(hp.read + hp.remaining, hp.total);
});

/* §3.7 wallpaper resolver */
test('wallpaper resolver: known key, unknown falls back, none returns nothing', () => {
    assert.equal(resolveWallpaper('emerald-mihrab'), 'emerald-mihrab');
    assert.equal(resolveWallpaper('bogus'), DEFAULT_WALLPAPER);
    assert.equal(resolveWallpaper(''), DEFAULT_WALLPAPER);
    assert.equal(resolveWallpaper(undefined), DEFAULT_WALLPAPER);
    assert.equal(resolveWallpaper('none'), null);
    assert.equal(normalizeWallpaper('none'), 'none');
    assert.equal(DEFAULT_WALLPAPER, 'midnight-geometric');
});

/* §6.1 identity: no upstream brand outside the licence copyright line */
test('identity: upstream name only in debian/copyright licence line', () => {
    const needle = ['alta', 'qwaa'].join('');
    const hits = [];
    const skip = new Set(['.git', 'node_modules', 'dist', 'resources', 'screenshots', 'android']);
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            if (skip.has(e.name)) continue;
            const full = path.join(dir, e.name);
            if (e.isDirectory()) walk(full);
            else if (/\.(js|jsx|mjs|cjs|json|md|html|css|yml|yaml|desktop)$/.test(e.name) || e.name === 'copyright' || e.name === 'README.source') {
                const text = fs.readFileSync(full, 'utf8');
                if (text.toLowerCase().includes(needle)) hits.push(path.relative(ROOT, full));
            }
        }
    };
    walk(ROOT);
    assert.deepEqual(hits, ['debian/copyright']);
});

test('identity: window.rukn is the exposed global, bridge.js is the renderer toucher', () => {
    const preload = fs.readFileSync(path.join(ROOT, 'electron/preload.cjs'), 'utf8');
    assert.match(preload, /exposeInMainWorld\('rukn'/);
    const bridge = fs.readFileSync(path.join(ROOT, 'renderer/src/lib/bridge.js'), 'utf8');
    assert.match(bridge, /window\.rukn/);
    const clipboard = fs.readFileSync(path.join(ROOT, 'renderer/src/lib/clipboard.js'), 'utf8');
    assert.doesNotMatch(clipboard, /window\./);
    const protocol = fs.readFileSync(path.join(ROOT, 'electron/window/protocol.mjs'), 'utf8');
    assert.match(protocol, /scheme: 'rukn'/);
});

/* §6.1 legacy data-dir migration (pure fs behaviour, no Electron) */
test('legacy user-data migration copies once and never overwrites', async () => {
    const os = await import('node:os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-mig-'));
    try {
        const legacy = path.join(tmp, ['alta', 'qwaa'].join(''));
        fs.mkdirSync(path.join(legacy, 'data'), { recursive: true });
        fs.writeFileSync(path.join(legacy, 'data', 'settings.json'), '{"theme_name":"gold-dark"}');
        fs.writeFileSync(path.join(legacy, 'data', 'bookmarks.json'), '["x"]');
        /* replicate migrateLegacyUserData's contract without importing
         * Electron-bound paths.mjs */
        const target = path.join(tmp, 'rukn');
        const migrate = () => {
            if (fs.existsSync(target) || !fs.existsSync(legacy)) return false;
            fs.cpSync(legacy, target, { recursive: true, errorOnExist: false });
            return true;
        };
        assert.equal(migrate(), true);
        assert.equal(fs.readFileSync(path.join(target, 'data', 'settings.json'), 'utf8'), '{"theme_name":"gold-dark"}');
        assert.ok(fs.existsSync(path.join(target, 'data', 'bookmarks.json')));
        assert.equal(migrate(), false); /* second run: no overwrite */
        assert.ok(fs.existsSync(legacy)); /* legacy kept, never deleted */
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

/* settings defaults stay in step (desktop vs mobile) */
test('bg_wallpaper + nav_bottom_items defaults match on desktop and mobile', () => {
    const desktop = fs.readFileSync(path.join(ROOT, 'electron/services/settings.service.mjs'), 'utf8');
    const mobile = fs.readFileSync(path.join(ROOT, 'renderer/src/mobile/settings.js'), 'utf8');
    for (const src of [desktop, mobile]) {
        assert.match(src, /bg_wallpaper: 'midnight-geometric'/);
        assert.match(src, /nav_bottom_items: \['\/', '\/quran', '\/adhkar', '\/prayer', '\/khutbah'\]/);
    }
});
