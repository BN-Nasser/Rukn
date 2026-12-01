/**
 * Rukn 1.1.7 — book "السير": biographies of the Prophet ﷺ and the Companions.
 * Rukn 1.1.8 — verbatim rework: every bundled section is a verbatim excerpt
 * with a full citation (book, author, volume, page); the detail view is the
 * shared SeerReader (position, bookmark, highlight pen, TOC drawer).
 *
 * Pure-logic tests only (no Electron, no DOM) + wiring assertions that
 * read the shipped sources. Run with:
 *   node --test test/seer-1-1-7.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    normalizeSeerEntry,
    normalizeSeerCitation,
    formatCitation,
    validateSeerData,
    customSeerToEntry,
    mergeCustomSeer,
    getSeerById,
    searchSeer,
    prophetEntry,
    companionEntries,
    splitParagraphs,
} from '../renderer/src/lib/seer.js';

import {
    validateCustomItem,
    createCustomItem,
    addCustomItem,
    updateCustomItem,
    removeCustomItem,
    seerItems,
    customAdhkarItems,
} from '../renderer/src/lib/custom-content.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SEER_JSON = JSON.parse(readSrc('resources/data/seer.json'));

const GOOD_ENTRY = {
    id: 'test-person',
    name: 'سعد بن معاذ',
    title: 'سيد الأوس',
    dates: '590م – 5هـ',
    category: 'companion',
    order: 99,
    sections: [{
        heading: 'إسلامه',
        text: 'أسلم على يد مصعب بن عمير رضي الله عنه.',
        verbatim: true,
        citation: { book: 'سير أعلام النبلاء', author: 'الذهبي', edition: 'ط الرسالة', volume: 1, page: 279, url: 'https://read.shamela.ws/book/10906' },
    }],
    virtues: 'اهتز لموته عرش الرحمن.',
    source: 'سير أعلام النبلاء للذهبي',
};

/* ---------- bundled data ---------- */

test('bundled seer.json: 25 people — the Prophet first, then 24 Companions', () => {
    const { ok, people, errors } = validateSeerData(SEER_JSON);
    assert.equal(ok, true, 'validation errors: ' + errors.join(', '));
    assert.equal(people.length, 25);
    assert.equal(people[0].id, 'prophet-muhammad');
    assert.equal(people[0].category, 'prophet');
    assert.equal(companionEntries(people).length, 24);
});

test('bundled seer.json: every entry has name, title, dates, sections, virtues, source', () => {
    const { people } = validateSeerData(SEER_JSON);
    for (const p of people) {
        assert.ok(p.name, p.id);
        assert.ok(p.title, p.id);
        assert.ok(p.dates, p.id);
        assert.ok(Array.isArray(p.sections) && p.sections.length > 0, p.id);
        for (const s of p.sections) {
            assert.ok(s.heading && s.text.trim().length >= 40, p.id + ' / ' + s.heading);
        }
        assert.ok(p.virtues, p.id);
        assert.ok(p.source, p.id);
    }
});

/* ---------- Rukn 1.1.8 — verbatim rework ---------- */

test('bundled seer.json: all 866 sections are verbatim full texts with a full citation', () => {
    const { people } = validateSeerData(SEER_JSON);
    let count = 0;
    for (const p of people) {
        for (const s of p.sections) {
            count++;
            assert.equal(s.verbatim, true, p.id + ' / ' + s.heading + ' — not marked verbatim');
            assert.ok(s.text && s.text.trim().length > 0, p.id + ' / ' + s.heading + ' — empty text');
            const c = s.citation;
            assert.ok(c, p.id + ' / ' + s.heading + ' — missing citation');
            assert.ok(c.book, p.id + ' / ' + s.heading + ' — citation without book');
            assert.ok(c.author, p.id + ' / ' + s.heading + ' — citation without author');
            assert.ok(Number.isFinite(c.page) && c.page >= 1, p.id + ' / ' + s.heading + ' — citation without page');
            assert.ok(c.url, p.id + ' / ' + s.heading + ' — citation without url');
        }
    }
    assert.equal(count, 866);
});

test('bundled seer.json: Prophet sections cite Ibn Hisham, companions cite Al-Dhahabi', () => {
    const { people } = validateSeerData(SEER_JSON);
    const prophet = prophetEntry(people);
    for (const s of prophet.sections) {
        assert.equal(s.citation.book, 'السيرة النبوية');
        assert.equal(s.citation.author, 'ابن هشام');
    }
    for (const p of companionEntries(people)) {
        for (const s of p.sections) {
            assert.equal(s.citation.book, 'سير أعلام النبلاء');
            assert.equal(s.citation.author, 'الذهبي');
        }
    }
});

test('bundled seer.json: no digitization markup survives in any section text', () => {
    const { people } = validateSeerData(SEER_JSON);
    const BAD = ['[PAGE', '[HEADING', '~~', '**', '__________ ', 'PageV', 'NOTMATCH', ' = '];
    for (const p of people) {
        for (const s of p.sections) {
            for (const frag of BAD) {
                assert.ok(!s.text.includes(frag), p.id + ' / ' + s.heading + ' — contains ' + JSON.stringify(frag));
            }
            /* no dangling incomplete blessing at the end of an excerpt */
            assert.ok(!/صلى الله$/.test(s.text.trim()), p.id + ' / ' + s.heading + ' — ends on an incomplete blessing');
            assert.ok(!/صلى الله عليه$/.test(s.text.trim()), p.id + ' / ' + s.heading + ' — ends on an incomplete blessing');
        }
    }
});

test('formatCitation renders Sira, Siyar-with-volume, and Rashidun citations', () => {
    assert.equal(
        formatCitation({ book: 'السيرة النبوية', author: 'ابن هشام', volume: 1, page: 294 }),
        'السيرة النبوية — ابن هشام، ج 1، ص 294',
    );
    assert.equal(
        formatCitation({ book: 'سير أعلام النبلاء', author: 'الذهبي', volume: 1, page: 24 }),
        'سير أعلام النبلاء — الذهبي، ج 1، ص 24',
    );
    assert.equal(
        formatCitation({ book: 'سير أعلام النبلاء', author: 'الذهبي', volume: null, page: 12, section: 'سير الخلفاء الراشدين' }),
        'سير أعلام النبلاء — الذهبي، سير الخلفاء الراشدين، ص 12',
    );
    assert.equal(formatCitation(null), '');
    assert.equal(normalizeSeerCitation({ book: 'x', author: 'y' }), null);
    assert.equal(normalizeSeerCitation({ book: 'x', author: 'y', page: 0 }), null);
});

test('bundled seer.json: unique ids, orders 0..24, all four caliphs + ten promised present', () => {
    const { people } = validateSeerData(SEER_JSON);
    const ids = new Set(people.map((p) => p.id));
    assert.equal(ids.size, people.length);
    assert.deepEqual(people.map((p) => p.order), people.map((_, i) => i));
    for (const id of ['abu-bakr', 'umar-ibn-al-khattab', 'uthman-ibn-affan', 'ali-ibn-abi-talib',
        'talha-ibn-ubaydullah', 'al-zubayr-ibn-al-awwam', 'abd-al-rahman-ibn-awf',
        'saad-ibn-abi-waqqas', 'said-ibn-zayd', 'abu-ubayda-ibn-al-jarrah']) {
        assert.ok(ids.has(id), 'missing ' + id);
    }
});

/* Rukn 1.1.12: the Prophet entry is now the COMPLETE Sira (Ibn Hisham,
 * vols 1-6, verbatim) — 594 sections, not the old 10-section excerpt. */
test('bundled seer.json: the Prophet entry is the flagship — 594 sections (full Sira)', () => {
    const { people } = validateSeerData(SEER_JSON);
    const prophet = prophetEntry(people);
    assert.ok(prophet);
    assert.equal(prophet.sections.length, 594);
    const headings = prophet.sections.map((s) => s.heading);
    assert.equal(headings[0], 'السيرة النبوية لابن هشام');
    assert.ok(headings[headings.length - 1].includes('الخاتمة'), 'last section is the Sira epilogue');
    assert.ok(headings.some((h) => h.includes('الهجرة')), 'the Hijra narrative is covered');
});

/* ---------- lib helpers ---------- */

test('normalizeSeerEntry rejects entries missing name, source or sections', () => {
    assert.equal(normalizeSeerEntry({ ...GOOD_ENTRY, name: '' }), null);
    assert.equal(normalizeSeerEntry({ ...GOOD_ENTRY, source: '' }), null);
    assert.equal(normalizeSeerEntry({ ...GOOD_ENTRY, sections: [] }), null);
    assert.equal(normalizeSeerEntry(null), null);
    assert.equal(normalizeSeerEntry({ ...GOOD_ENTRY }).category, 'companion');
    assert.equal(normalizeSeerEntry({ ...GOOD_ENTRY, category: 'prophet' }).category, 'prophet');
});

test('normalizeSeerEntry rejects a section without a verbatim flag or a full citation', () => {
    const noVerbatim = { ...GOOD_ENTRY, sections: [{ ...GOOD_ENTRY.sections[0], verbatim: false }] };
    assert.equal(normalizeSeerEntry(noVerbatim), null);
    const noCitation = { ...GOOD_ENTRY, sections: [{ heading: 'إسلامه', text: 'نص.', verbatim: true }] };
    assert.equal(normalizeSeerEntry(noCitation), null);
    const noPage = { ...GOOD_ENTRY, sections: [{ ...GOOD_ENTRY.sections[0], citation: { book: 'سير أعلام النبلاء', author: 'الذهبي' } }] };
    assert.equal(normalizeSeerEntry(noPage), null);
    /* a front-section citation without a volume is fine (Rashidun pagination) */
    const noVolume = { ...GOOD_ENTRY, sections: [{ ...GOOD_ENTRY.sections[0], citation: { book: 'سير أعلام النبلاء', author: 'الذهبي', volume: null, page: 12, section: 'سير الخلفاء الراشدين' } }] };
    assert.notEqual(normalizeSeerEntry(noVolume), null);
    assert.equal(normalizeSeerEntry(noVolume).sections[0].citation.volume, null);
});

test('validateSeerData flags duplicate ids and empty data', () => {
    assert.deepEqual(validateSeerData({ people: [GOOD_ENTRY, GOOD_ENTRY] }).errors, ['duplicate:test-person']);
    assert.equal(validateSeerData({ people: [] }).ok, false);
    assert.equal(validateSeerData(null).ok, false);
});

test('splitParagraphs splits on blank lines', () => {
    assert.deepEqual(splitParagraphs('أول فقرة.\n\nثانية فقرة.'), ['أول فقرة.', 'ثانية فقرة.']);
    assert.deepEqual(splitParagraphs('  \n\n '), []);
    assert.deepEqual(splitParagraphs('فقرة واحدة'), ['فقرة واحدة']);
});

test('searchSeer matches name and title, empty query returns all', () => {
    const { people } = validateSeerData(SEER_JSON);
    assert.equal(searchSeer(people, '').length, 25);
    const omar = searchSeer(people, 'عمر');
    assert.ok(omar.some((p) => p.id === 'umar-ibn-al-khattab'));
    assert.ok(searchSeer(people, 'الفاروق').some((p) => p.id === 'umar-ibn-al-khattab'));
    assert.deepEqual(searchSeer(people, 'اسم غير موجود'), []);
});

test('getSeerById finds the Prophet and returns null for unknown ids', () => {
    const { people } = validateSeerData(SEER_JSON);
    assert.equal(getSeerById(people, 'prophet-muhammad').name, 'محمد ﷺ');
    assert.equal(getSeerById(people, 'no-such-id'), null);
});

/* ---------- user-added biographies ---------- */

test("custom-content 'seer' type: validates name + text, rejects missing name", () => {
    const ok = validateCustomItem({ type: 'seer', name: 'سعد بن معاذ', text: 'سيرة مختصرة.' });
    assert.equal(ok.ok, true);
    assert.equal(ok.item.name, 'سعد بن معاذ');
    assert.equal(validateCustomItem({ type: 'seer', text: 'بلا اسم' }).ok, false);
    assert.equal(validateCustomItem({ type: 'seer', name: 'اسم بلا نص', text: '' }).ok, false);
});

test('custom seer CRUD round-trips through the shared store', () => {
    let list = [];
    const item = createCustomItem({ type: 'seer', name: 'سعد بن معاذ', title: 'سيد الأوس', dates: '590م – 5هـ', text: 'سيرة مختصرة.', source: 'أسد الغابة' });
    list = addCustomItem(list, item);
    assert.equal(seerItems(list).length, 1);
    assert.equal(customAdhkarItems(list).length, 0);
    list = updateCustomItem(list, item.id, { title: 'سيد الأوس رضي الله عنه' });
    assert.equal(seerItems(list)[0].title, 'سيد الأوس رضي الله عنه');
    list = removeCustomItem(list, item.id);
    assert.equal(seerItems(list).length, 0);
});

test("custom seer TOC: optional manual TOC survives validation and reaches the entry", () => {
    const item = createCustomItem({
        type: 'seer', name: 'سعد بن معاذ', text: 'سيرة مختصرة.',
        toc: [{ title: 'إسلامه', page: 1 }, { title: '', page: 2 }, { title: 'وفاته', page: 0 }],
    });
    assert.deepEqual(item.toc, [{ title: 'إسلامه', page: 1 }]);
    const entry = customSeerToEntry(item);
    assert.deepEqual(entry.toc, [{ title: 'إسلامه', page: 1 }]);
    assert.deepEqual(customSeerToEntry({ type: 'seer', name: 'x', text: 'y' }).toc, []);
});

test('mergeCustomSeer appends user biographies after bundled ones, inputs untouched', () => {
    const { people } = validateSeerData(SEER_JSON);
    const custom = [createCustomItem({ type: 'seer', name: 'سعد بن معاذ', text: 'سيرة مختصرة.' })];
    const merged = mergeCustomSeer(people, custom);
    assert.equal(merged.length, 26);
    assert.equal(merged[25]._custom, true);
    assert.equal(merged[25].id, 'custom:' + custom[0].id);
    assert.equal(merged[25].sections[0].heading, 'السيرة');
    assert.equal(merged[0].id, 'prophet-muhammad');
    assert.equal(people.length, 25);
    assert.equal(customSeerToEntry({ type: 'adhkar', name: 'x', text: 'y' }), null);
});

/* ---------- wiring ---------- */

test('wiring: dataset registered, sidebar entry, routes, fullscreen reading', () => {
    assert.match(readSrc('electron/services/data.service.mjs'), /'seer'/);
    const sidebar = readSrc('renderer/src/components/Sidebar.jsx');
    assert.match(sidebar, /\/seer/);
    assert.match(sidebar, /السير/);
    const app = readSrc('renderer/src/App.jsx');
    assert.match(app, /SeerPage/);
    assert.match(app, /path === '\/seer'/);
    assert.match(app, /personId=\{decodeURIComponent\(segs\[1\]\)\}/);
    const page = readSrc('renderer/src/pages/SeerPage.jsx');
    assert.match(page, /bridge\.data\('seer'\)/);
    /* Rukn 1.1.12: fullscreen now goes through the shared hook
     * (useReaderFullscreen) — the old local enterFullscreen is gone. */
    assert.match(page, /useReaderFullscreen/);
    assert.match(page, /قراءة بملء الشاشة/);
    assert.match(page, /من إضافاتك/);
    assert.match(page, /أضف سيرة جديدة/);
    assert.match(page, /SeerReader/);
    assert.match(page, /إنشاء فهرس/);
    assert.match(page, /نصوص كاملة حرفية/);
});

/* Rukn 1.1.8: the Seer reader reuses the shared reader store + IPC. */
test('wiring: SeerReader uses the shared reader state (position, bookmark, highlights, TOC)', () => {
    const reader = readSrc('renderer/src/components/SeerReader.jsx');
    assert.match(reader, /bridge\.readerState\.get/);
    assert.match(reader, /bridge\.readerState\.setPage/);
    assert.match(reader, /bridge\.readerState\.setBookmark/);
    assert.match(reader, /bridge\.readerState\.addHighlight/);
    assert.match(reader, /bridge\.readerState\.removeHighlight/);
    assert.match(reader, /mergeToc/);
    assert.match(reader, /resumePage/);
    assert.match(reader, /hasSavedPosition/);
    assert.match(reader, /متابعة من حيث توقفت/);
    assert.match(reader, /احفظ موضعي/);
    assert.match(reader, /تظليلاتي/);
    assert.match(reader, /الفهرس/);
    assert.match(reader, /قلم التظليل/);
    assert.match(reader, /مقتطف حرفي/);
    assert.match(reader, /formatCitation/);
    assert.match(reader, /'seer:' \+ person\.id/);
    assert.match(reader, /data-section/);
    /* no emoji icons — SVG (lucide) only */
    assert.doesNotMatch(reader, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    const page = readSrc('renderer/src/pages/SeerPage.jsx');
    assert.doesNotMatch(page, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});

test('wiring: version is 1.1.17', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    assert.equal(pkg.version, '1.1.18'); /* Rukn 1.1.16: the tree is already 1.1.16 */
});
