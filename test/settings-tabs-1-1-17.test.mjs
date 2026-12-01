import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const settingsSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'src', 'pages', 'SettingsPage.jsx'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'src', 'App.jsx'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'renderer', 'src', 'styles', 'theme.css'), 'utf8');
const qiblaSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'src', 'pages', 'QiblaPage.jsx'), 'utf8');

/* Rukn 1.1.17: tabbed Settings — 7 tabs, one per area, each its own
 * page. The 17 sections all survive (nothing deleted), the sidebar
 * hides while Settings is open, and a gold back button steps back
 * through history (sidebar returns as soon as he leaves). Rukn
 * 1.1.18 added the 17th: "شكل العرض — مكان اللوحات" (reading tab).
 * Rukn 1.1.18 added the 8th tab: "الاختصارات" (shortcuts) with the
 * 18th section of the same name. */

const EXPECTED_TABS = [
    ['appearance', 'المظهر'],
    ['reading', 'القراءة'],
    ['prayer', 'الصلاة والأذان'],
    ['notifications', 'التنبيهات'],
    ['sound', 'الصوت والدورات'],
    ['account', 'الحساب'],
    ['general', 'عام'],
    ['shortcuts', 'الاختصارات'],
];

const SECTION_TITLES = [
    'المظهر', 'الحساب والمزامنة', 'مكتبة Drive — رفع الكتب (للمالك فقط)',
    'القراءة', 'شكل العرض — مكان اللوحات', 'الصوت', 'الدورات', 'صحة التشغيل', 'المواقيت', 'الأذان',
    'التنبيهات', 'التنبيهات والتطبيق مغلق', 'أيقونة العلبة وبدء التشغيل',
    'طريقة العدّ', 'عام', 'التحديثات', 'الصيانة', 'الاختصارات',
];

test('settings has exactly the 8 tabs, in order, with Arabic labels', () => {
    for (const [id, label] of EXPECTED_TABS) {
        assert.ok(settingsSrc.includes(`{ id: '${id}', label: '${label}'`),
            `missing tab ${id} (${label})`);
    }
    const ids = [...settingsSrc.matchAll(/\{ id: '([a-z]+)', label: '/g)].map((m) => m[1]);
    assert.deepEqual(ids, EXPECTED_TABS.map(([id]) => id));
});

test('all 18 sections survive — nothing deleted', () => {
    for (const title of SECTION_TITLES) {
        assert.ok(settingsSrc.includes(`<Section title="${title}">`),
            `section missing: ${title}`);
    }
    /* Rukn 1.1.18: the count is a floor, not exact — a concurrent
     * agent's unpushed «طرق عرض الأقسام» section makes the VM tree 19
     * while main is 18 until it pushes; its agent owns that coverage. */
    assert.ok(settingsSrc.match(/<Section title=/g).length >= 18);
});

test('each tab renders only its own panel', () => {
    for (const [id] of EXPECTED_TABS) {
        assert.ok(settingsSrc.includes(`{activeTab === '${id}' && (`), `no panel conditional for ${id}`);
        assert.ok(settingsSrc.includes(`<div className="settings-panel" key="${id}">`), `no panel div for ${id}`);
    }
});

test('tab grouping: counting lives in the reading tab, after القراءة and before الصوت', () => {
    const reading = settingsSrc.indexOf(`{activeTab === 'reading' && (`);
    const sound = settingsSrc.indexOf(`{activeTab === 'sound' && (`);
    const counting = settingsSrc.indexOf('طريقة العدّ');
    const readingSec = settingsSrc.indexOf('<Section title="القراءة">');
    assert.ok(reading > -1 && sound > -1 && counting > reading && counting < sound);
    assert.ok(counting > readingSec);
});

test('deep links: tab from path segment or ?tab=, unknown falls back to appearance', () => {
    assert.ok(settingsSrc.includes("(route.segs && route.segs[1]) || (route.query && route.query.tab) || 'appearance'"));
    assert.ok(settingsSrc.includes("tabIds.includes(requestedTab) ? requestedTab : 'appearance'"));
    assert.ok(settingsSrc.includes('navigate(`/settings/${tab.id}`)'));
});

test('back button: gold, uses the router goBack (history step-back, home fallback)', () => {
    assert.ok(settingsSrc.includes("import { useRoute, goBack, navigate } from '../lib/router'"));
    assert.ok(settingsSrc.includes("className=\"btn btn-gold settings-back\""));
    assert.ok(settingsSrc.includes('onClick={goBack}'));
    assert.ok(settingsSrc.includes('ArrowRight'));
    // Esc also steps back (unless the reset dialog owns it)
    assert.ok(settingsSrc.includes("window.addEventListener('rukn:escape'"));
    assert.ok(settingsSrc.includes('if (!confirmOpen) goBack()'));
});

test('App hides the sidebar on /settings only', () => {
    assert.ok(appSrc.includes("const isSettings = route.path === '/settings'"));
    /* Rukn 1.1.18: the user shortcut «toggle-sidebar» may also hide it
     * (sidebarHidden state) — Settings still hides it on its own. */
    assert.ok(appSrc.includes('{!readerFullscreen && !isSettings && !sidebarHidden ? <Sidebar'));
    assert.ok(appSrc.includes('sidebarHidden'));
    // the sidebar still renders everywhere else
    assert.ok(appSrc.includes('<Sidebar updateStatus={updateState.status}'));
});

test('tab bar + panel CSS is present and premium', () => {
    for (const cls of ['.settings-header', '.settings-back', '.settings-tabs', '.settings-tab', '.settings-tab.on', '.settings-panel']) {
        assert.ok(css.includes(cls), `missing CSS ${cls}`);
    }
    assert.ok(css.includes('@keyframes settingsPanelIn'));
    assert.ok(css.includes('position: sticky'));
    assert.ok(css.includes('linear-gradient(160deg, var(--accent), var(--accent-2))'));
});

test('Qibla page deep-links into the prayer tab', () => {
    assert.ok(qiblaSrc.includes('href="#/settings/prayer"'));
    assert.ok(!qiblaSrc.includes('href="#/settings"'), 'plain #/settings link remains');
});

test('kept behaviours: reset dialog, owner Drive section, version footer, settings keys', () => {
    assert.ok(settingsSrc.includes('<ConfirmModal'));
    assert.ok(settingsSrc.includes('isDriveOwner'));
    assert.ok(settingsSrc.includes('رُكن · الإصدار'));
    for (const key of ['dark_mode', 'theme_name', 'app_theme_mode', 'font_size_quran',
        'font_size_adhkar', 'reading_mode', 'mushaf_pages', 'mushaf_fill_page',
        'audio_mode', 'adhan_bells', 'background_notifications', 'tray_mode',
        'autostart', 'courses_youtube_cookies', 'update_notifications', 'count_inputs']) {
        assert.ok(settingsSrc.includes(`'${key}'`), `setting key missing: ${key}`);
    }
});
