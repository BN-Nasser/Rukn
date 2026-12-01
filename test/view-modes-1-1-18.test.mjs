/* Rukn 1.1.18 — multiple display modes per section.
 *
 * Research first (MOHAMED, 2026-12-01): quran.com shows tafsir under
 * each ayah + a side card "opened right at your ayah"; Ayat (KSU)
 * opens the tapped ayah's tafsir in a separate view; QuraniX has
 * "Tafsir mode" (interpretation under each verse) and "Paper mode";
 * Ayaty shows tafsir without leaving the page; altafsir.com shows
 * the tafsir as continuous book text. Rukn has all five tafsir modes,
 * a verse-by-verse Quran mode, and grid/list/compact modes in every
 * main section — each saved per section. Desktop only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TAFSEER_MODES, TAFSEER_MODE_IDS, normalizeTafseerMode, tafseerMode } from '../renderer/src/lib/tafseer-modes.js';
import { GENERIC_VIEW_MODES, GENERIC_VIEW_MODE_IDS, SECTION_VIEW_MODES, SECTION_VIEW_LABELS, viewModeOptions, normalizeViewMode, getViewMode, viewModeClass } from '../renderer/src/lib/view-modes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

/* ---------- tafsir modes ---------- */

test('tafseer modes: five distinct modes, cards is the default', () => {
    assert.equal(TAFSEER_MODES.length, 5);
    assert.deepEqual([...TAFSEER_MODE_IDS].sort(), ['book', 'cards', 'flow', 'panel', 'side']);
    assert.equal(new Set(TAFSEER_MODE_IDS).size, 5);
    for (const m of TAFSEER_MODES) {
        assert.ok(m.name && m.name.length > 1, `mode ${m.id} needs an Arabic name`);
        assert.ok(m.desc && m.desc.length > 10, `mode ${m.id} needs a description`);
    }
    assert.equal(normalizeTafseerMode(undefined), 'cards');
    assert.equal(normalizeTafseerMode('bogus'), 'cards');
    assert.equal(normalizeTafseerMode('panel'), 'panel');
    assert.equal(tafseerMode('book').name, 'نص متصل');
    assert.equal(tafseerMode('side').name, 'جنباً إلى جنب');
});

test('TafseerPage renders all five modes + all seven tafsir sources', () => {
    const src = read('renderer/src/pages/TafseerPage.jsx');
    for (const id of TAFSEER_MODE_IDS) assert.ok(src.includes(`mode === '${id}'`), `TafseerPage must render mode ${id}`);
    assert.ok(src.includes('tafseer_display_mode'), 'mode choice is saved in settings');
    assert.ok(src.includes('TAFSIR_OPTIONS'), 'all seven tafsir sources are offered');
    /* Rukn 1.1.19: all seven datasets load via the one TAFSIR_OPTIONS
     * list (not a hardcoded pair) — see data.service DATASETS. */
    assert.ok(src.includes('TAFSIR_OPTIONS.map((o) => bridge.data(o.dataset))'), 'all seven tafsir datasets are loaded');
    assert.ok(src.includes('ayahText'), 'ayah text is reused for Jalalayn entries (they carry no aya_text)');
});

/* ---------- generic section view modes ---------- */

test('generic view modes: grid/list/compact, per-section saved mode', () => {
    assert.deepEqual(GENERIC_VIEW_MODE_IDS, ['grid', 'list', 'compact']);
    for (const section of ['books', 'adhkar', 'courses', 'seer', 'fatwas', 'khutbahs', 'questions']) {
        assert.ok(SECTION_VIEW_MODES[section], `${section} must declare its modes`);
        assert.ok(SECTION_VIEW_LABELS[section], `${section} must have a settings label`);
        assert.equal(normalizeViewMode(section, 'list'), 'list');
        assert.equal(normalizeViewMode(section, 'bogus'), 'grid');
        assert.equal(getViewMode({ view_modes: { [section]: 'compact' } }, section), 'compact');
        assert.equal(getViewMode({}, section), 'grid');
        assert.equal(getViewMode({ view_modes: { [section]: 'bogus' } }, section), 'grid');
        assert.equal(viewModeOptions(section).length, 3);
    }
    assert.equal(viewModeClass('list'), 'vm-list');
    assert.equal(viewModeClass('compact'), 'vm-compact');
    assert.equal(viewModeClass('grid'), '');
});

test('every main section wires the switch + its saved mode', () => {
    const wiring = [
        ['renderer/src/pages/BooksPage.jsx', 'books'],
        ['renderer/src/pages/AdhkarPage.jsx', 'adhkar'],
        ['renderer/src/pages/CoursesPage.jsx', 'courses'],
        ['renderer/src/pages/SeerPage.jsx', 'seer'],
        ['renderer/src/pages/FatwasPage.jsx', 'fatwas'],
        ['renderer/src/pages/KhutbahsPage.jsx', 'khutbahs'],
        ['renderer/src/pages/QuestionsPage.jsx', 'questions'],
    ];
    for (const [file, section] of wiring) {
        const src = read(file);
        assert.ok(src.includes('ViewModeSwitch'), `${file} must use ViewModeSwitch`);
        assert.ok(src.includes(`section="${section}"`), `${file} must switch section ${section}`);
        assert.ok(src.includes('viewModeClass(viewMode)') || src.includes('viewModeClass(coursesViewMode)'), `${file} must apply the mode class`);
    }
    const sw = read('renderer/src/components/ViewModeSwitch.jsx');
    assert.ok(sw.includes("setSetting('view_modes'"), 'the switch persists into settings.view_modes');
});

/* ---------- Quran verse-by-verse mode ---------- */

test('QuranPage offers scroll / flip / verse-by-verse reading', () => {
    const src = read('renderer/src/pages/QuranPage.jsx');
    assert.ok(src.includes("['scroll', 'flip', 'verse'].includes(settings?.reading_mode)"), 'reading_mode normalizes three modes');
    assert.ok(src.includes('آية ورا آية'), 'the verse mode button exists in the toolbars');
    assert.ok(src.includes('function VerseByVerse'), 'VerseByVerse component exists');
    assert.ok(src.includes('<VerseByVerse'), 'verse mode is rendered');
    assert.ok(src.includes('goVerse'), 'verse navigation exists');
    assert.ok(src.includes("navigate('/quran/' + (surah.Number + 1))"), 'verse mode continues into the next surah');
});

/* ---------- settings + styles ---------- */

test('Settings exposes the tafsir mode row and the per-section modes section', () => {
    const src = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(src.includes('طريقة عرض التفسير'), 'Settings has the tafsir mode row');
    assert.ok(src.includes('TAFSEER_MODES'), 'Settings lists the five tafsir modes');
    assert.ok(src.includes('طرق عرض الأقسام'), 'Settings has the per-section modes section');
    assert.ok(src.includes('SECTION_VIEW_LABELS'), 'Settings lists every section');
});

test('theme.css carries the new mode styles', () => {
    const css = read('renderer/src/styles/theme.css');
    for (const cls of ['.tafseer-flow-item', '.tafseer-side-grid', '.tafseer-panel-layout', '.tafseer-book-item', '.verse-mode-card', '.verse-mode-nav', '.grid.vm-list', '.grid.vm-compact', '.books-grid.vm-list']) {
        assert.ok(css.includes(cls), `theme.css must define ${cls}`);
    }
});
