/* Rukn 1.1.18 — user-customizable keyboard shortcuts (الاختصارات).
 *
 * MOHAMED (2026-12-01): a Shortcuts tab in Settings where the user
 * assigns the keys for every action himself — e.g. Ctrl+F for
 * fullscreen — with lots of actions, conflict warnings, and a reset
 * to defaults. Premium, gold/dark, Arabic labels.
 *
 * The registry lives in renderer/src/lib/keyboard-shortcuts.js (pure,
 * layout-independent: letters come from event.code, so Ctrl+ف is
 * Ctrl+F); settings.keyboard_shortcuts stores OVERRIDES ONLY and syncs
 * (lib/sync.js); App.jsx runs the global actions and dispatches the
 * reading ones as `rukn:shortcut` to QuranPage / GlobalPlayer.
 * Desktop only; nothing here touches mobile or any store. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    SHORTCUT_GROUPS, SHORTCUT_ACTIONS, SHORTCUT_ACTION_IDS, DEFAULT_SHORTCUTS,
    parseBinding, bindingToString, eventToBinding, eventMatches, matchShortcut,
    formatBinding, actionLabel, defaultBinding, normalizeShortcutOverrides,
    effectiveShortcuts, findConflicts, builtinConflict, isReservedBinding,
    setShortcutCapturing, isShortcutCapturing,
} from '../renderer/src/lib/keyboard-shortcuts.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const settingsPage = read('renderer/src/pages/SettingsPage.jsx');
const appJsx = read('renderer/src/App.jsx');
const quranPage = read('renderer/src/pages/QuranPage.jsx');
const globalPlayer = read('renderer/src/components/GlobalPlayer.jsx');
const settingsService = read('electron/services/settings.service.mjs');
const syncJs = read('renderer/src/lib/sync.js');
const themeCss = read('renderer/src/styles/theme.css');

/* --- 1. the registry: 18 actions, 3 groups, unique defaults --- */

test('1.1.18 shortcuts: 18 actions in 3 groups, unique ids and defaults', () => {
    assert.equal(SHORTCUT_ACTIONS.length, 18);
    assert.equal(new Set(SHORTCUT_ACTION_IDS).size, 18);
    assert.deepEqual(SHORTCUT_GROUPS.map((g) => g.id), ['reading', 'navigation', 'general']);
    for (const a of SHORTCUT_ACTIONS) {
        assert.ok(SHORTCUT_GROUPS.some((g) => g.id === a.group), `${a.id}: unknown group`);
        assert.ok(a.label && a.desc, `${a.id}: missing Arabic label/desc`);
        assert.ok(parseBinding(a.default), `${a.id}: invalid default ${a.default}`);
    }
    const defaults = Object.values(DEFAULT_SHORTCUTS);
    assert.equal(new Set(defaults).size, defaults.length, 'two actions share a default binding');
});

test('1.1.18 shortcuts: the actions MOHAMED named all exist', () => {
    for (const id of ['toggle-fullscreen', 'next-page', 'prev-page', 'next-surah', 'prev-surah',
        'next-ayah', 'prev-ayah', 'play-pause', 'open-search', 'open-bookmarks',
        'toggle-tafsir', 'toggle-sidebar', 'zoom-in', 'zoom-out', 'go-home', 'open-settings', 'toggle-theme']) {
        assert.ok(SHORTCUT_ACTION_IDS.includes(id), `missing action ${id}`);
    }
    assert.equal(defaultBinding('toggle-fullscreen'), 'f11');
    assert.equal(actionLabel('toggle-fullscreen'), 'ملء الشاشة');
});

/* --- 2. parsing / formatting / matching --- */

test('1.1.18 shortcuts: parse + format round-trips', () => {
    assert.deepEqual(parseBinding('ctrl+shift+t'), { ctrl: true, alt: false, shift: true, meta: false, key: 't' });
    assert.deepEqual(parseBinding('F11'), { ctrl: false, alt: false, shift: false, meta: false, key: 'f11' });
    assert.equal(bindingToString(parseBinding('shift+ctrl+k')), 'ctrl+shift+k');
    assert.equal(formatBinding('ctrl+arrowleft'), 'Ctrl + ←');
    assert.equal(formatBinding('ctrl+arrowright'), 'Ctrl + →');
    assert.equal(formatBinding('f11'), 'F11');
    assert.equal(formatBinding('ctrl+space'), 'Ctrl + مسافة');
    assert.equal(formatBinding('ctrl+,'), 'Ctrl + ,');
    assert.equal(formatBinding('ctrl+\\'), 'Ctrl + \\');
    assert.equal(formatBinding('bogus+key'), '—');
    assert.equal(parseBinding(''), null);
    assert.equal(parseBinding('ctrl'), null); // bare modifier, no key
    assert.equal(parseBinding('ctrl+foo'), null); // unknown key
    assert.equal(parseBinding('escape'), null); // reserved
    assert.equal(isReservedBinding('escape'), true);
    assert.equal(isReservedBinding('ctrl+escape'), true);
    assert.equal(isReservedBinding('ctrl+k'), false);
});

test('1.1.18 shortcuts: event matching is layout-independent (Ctrl+ف = Ctrl+F)', () => {
    const arabicLayout = { key: 'ف', code: 'KeyF', ctrlKey: true, altKey: false, shiftKey: false, metaKey: false };
    assert.equal(eventToBinding(arabicLayout), 'ctrl+f');
    assert.equal(eventMatches(arabicLayout, 'ctrl+f'), true);
    assert.equal(eventMatches({ key: 'k', code: 'KeyK', ctrlKey: true }, 'ctrl+k'), true);
    assert.equal(eventMatches({ key: 'k', code: 'KeyK', ctrlKey: false }, 'ctrl+k'), false);
    assert.equal(eventMatches({ key: 'F11', code: 'F11' }, 'f11'), true);
    assert.equal(eventMatches({ key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }, 'alt+arrowleft'), true);
    assert.equal(matchShortcut({ key: 'k', code: 'KeyK', ctrlKey: true }, effectiveShortcuts({})), 'open-search');
    assert.equal(matchShortcut({ key: 'x', code: 'KeyX' }, effectiveShortcuts({})), null);
});

/* --- 3. overrides / effective map / conflicts --- */

test('1.1.18 shortcuts: overrides store only real changes, defaults win otherwise', () => {
    assert.deepEqual(normalizeShortcutOverrides({}), {});
    assert.deepEqual(normalizeShortcutOverrides(null), {});
    // MOHAMED's example: Ctrl+F for fullscreen
    assert.deepEqual(normalizeShortcutOverrides({ 'toggle-fullscreen': 'ctrl+f' }), { 'toggle-fullscreen': 'ctrl+f' });
    // default-equal, unknown ids and invalid bindings are dropped
    assert.deepEqual(normalizeShortcutOverrides({
        'toggle-fullscreen': 'f11', 'no-such-action': 'ctrl+z', 'open-search': 'bogus', 'go-home': 'escape',
    }), {});
    const eff = effectiveShortcuts({ 'toggle-fullscreen': 'ctrl+f' });
    assert.equal(eff['toggle-fullscreen'], 'ctrl+f');
    assert.equal(eff['open-search'], 'ctrl+k');
    assert.equal(effectiveShortcuts(null)['toggle-fullscreen'], 'f11');
});

test('1.1.18 shortcuts: conflicts are detected, built-ins warned about', () => {
    const clash = findConflicts(effectiveShortcuts({ 'open-search': 'ctrl+b' }));
    assert.equal(clash.length, 1);
    assert.equal(clash[0].binding, 'ctrl+b');
    assert.deepEqual([...clash[0].actions].sort(), ['open-bookmarks', 'open-search']);
    assert.equal(findConflicts(effectiveShortcuts({})).length, 0);
    assert.equal(builtinConflict('ctrl+f'), 'يستخدمه قارئ PDF للبحث داخل الكتاب');
    assert.equal(builtinConflict('space'), 'يستخدمه التسبيح للعدّ (مسافة)');
    assert.equal(builtinConflict('ctrl+k'), null);
    assert.equal(builtinConflict('ctrl+='), 'يستخدمه قارئ PDF للتكبير');
});

test('1.1.18 shortcuts: capture flag pauses the global handler', () => {
    assert.equal(isShortcutCapturing(), false);
    setShortcutCapturing(true);
    assert.equal(isShortcutCapturing(), true);
    setShortcutCapturing(false);
    assert.equal(isShortcutCapturing(), false);
});

/* --- 4. wiring: settings tab + capture UI --- */

test('1.1.18 shortcuts: Settings has an الاختصارات tab with capture UI', () => {
    assert.ok(settingsPage.includes(`{ id: 'shortcuts', label: 'الاختصارات', icon: Keyboard }`), 'no shortcuts tab');
    assert.ok(settingsPage.includes(`{activeTab === 'shortcuts' && (`), 'no shortcuts panel');
    assert.ok(settingsPage.includes('<Section title="الاختصارات">'), 'no shortcuts section');
    assert.ok(settingsPage.includes('اضغط المفاتيح…'), 'no capturing prompt');
    assert.ok(settingsPage.includes('استعادة الافتراضي للكل'), 'no reset-all button');
    assert.ok(settingsPage.includes('نفس الاختصار مستخدم في:'), 'no conflict warning');
    assert.ok(settingsPage.includes(`className={\`kbd-key`), 'no kbd-key chip');
    assert.ok(settingsPage.includes('setShortcutCapturing'), 'capture flag not set');
    assert.ok(settingsPage.includes("save('keyboard_shortcuts'"), 'overrides not saved');
});

/* --- 5. wiring: global handler, pages, persistence, sync --- */

test('1.1.18 shortcuts: App.jsx runs global actions and dispatches reading ones', () => {
    assert.ok(appJsx.includes('matchShortcut'), 'no global match call');
    assert.ok(appJsx.includes('dispatchShortcutAction'), 'reading actions not dispatched');
    assert.ok(appJsx.includes('isShortcutCapturing'), 'capture not respected');
    assert.ok(appJsx.includes('toggle-fullscreen'), 'no fullscreen action');
    assert.ok(appJsx.includes('toggle-sidebar'), 'no sidebar action');
    assert.ok(appJsx.includes('toggle-theme'), 'no theme-cycle action');
    assert.ok(appJsx.includes('sidebarHidden'), 'no sidebar-hidden state');
    assert.ok(appJsx.includes("window.location.hash = '#/search'"), 'no search navigation');
    assert.ok(appJsx.includes("window.location.hash = '#/quran/' + next"), 'no surah navigation');
});

test('1.1.18 shortcuts: QuranPage handles reading actions, GlobalPlayer handles play/pause', () => {
    assert.ok(quranPage.includes("window.addEventListener('rukn:shortcut'"), 'QuranPage: no shortcut listener');
    for (const a of ['next-page', 'prev-page', 'next-ayah', 'prev-ayah', 'play-pause', 'toggle-tafsir', 'zoom-in', 'zoom-out']) {
        assert.ok(quranPage.includes(`'${a}'`), `QuranPage: no ${a} handling`);
    }
    assert.ok(!quranPage.includes("e.key === 'F11'"), 'QuranPage: hardcoded F11 still present (would double-toggle)');
    assert.ok(globalPlayer.includes("window.addEventListener('rukn:shortcut'"), 'GlobalPlayer: no shortcut listener');
    assert.ok(globalPlayer.includes("'play-pause'"), 'GlobalPlayer: no play-pause handling');
});

test('1.1.18 shortcuts: persisted in settings defaults + sanitize, and synced', () => {
    assert.ok(settingsService.includes('keyboard_shortcuts: {}'), 'not in settings DEFAULTS');
    assert.ok(settingsService.includes('normalizeShortcutOverrides(out.keyboard_shortcuts)'), 'not sanitized');
    assert.ok(settingsService.includes("from '../../renderer/src/lib/keyboard-shortcuts.js'"), 'lib not imported in settings service');
    assert.ok(syncJs.includes("'keyboard_shortcuts'"), 'not in SYNCABLE_SETTING_KEYS');
});

/* --- 6. styling --- */

test('1.1.18 shortcuts: gold key-chip styles exist', () => {
    assert.ok(themeCss.includes('.kbd-key'), 'no .kbd-key style');
    assert.ok(themeCss.includes('.kbd-key.capturing'), 'no capturing pulse style');
    assert.ok(themeCss.includes('.shortcut-warn'), 'no .shortcut-warn style');
});
