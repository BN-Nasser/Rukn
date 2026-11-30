/**
 * Rukn 1.1.8 — tab «كتب» + content sharing/review + reader features.
 *
 * Pure-logic tests only (no Electron, no DOM) + wiring assertions that
 * read the shipped sources. Run with:
 *   node --test test/books-1-1-8.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    validateBooksCatalog,
    bookById,
    totalSizeMB,
    formatSizeMB,
    bookDownloadState,
    downloadedFileCount,
    mergeUserBooks,
    searchBooks,
    canTransitionShareStatus,
    transitionShareStatus,
    bookLocalUrl,
    validateFileToc,
} from '../renderer/src/lib/books.js';

import {
    buildShareIssue,
    bookShareBody,
    seerShareBody,
    submitGitHubIssue,
    buildShareExport,
} from '../renderer/src/lib/share.js';

import {
    validateCustomItem,
    createCustomItem,
    addCustomItem,
    updateCustomItem,
    bookItems,
    validateTocEntries,
} from '../renderer/src/lib/custom-content.js';

import {
    normalizeHighlight,
    normalizeReaderEntry,
    getReaderEntry,
    setReaderPage,
    setReaderBookmark,
    addHighlight,
    removeHighlight,
    mergeToc,
    resumePage,
    hasSavedPosition,
} from '../renderer/src/lib/reader-state.js';

import ReaderStateService from '../electron/services/reader-state.service.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const CATALOG = JSON.parse(readSrc('resources/data/books.json'));

// ---------- catalog ----------

test('catalog: v2 hierarchical — original 5 books present, downloadable books have real https archive.org URLs', () => {
    const v = validateBooksCatalog(CATALOG);
    assert.equal(v.ok, true, 'catalog errors: ' + v.errors.join(', '));
    assert.equal(v.books.length, 222);
    const ids = v.books.map((b) => b.id);
    for (const id of ['arbaeen-nawawi', 'kitab-al-tawhid', 'riyad-salihin', 'sahih-bukhari', 'zad-al-maad']) {
        assert.ok(ids.includes(id), id + ' must still be in the catalog');
    }
    for (const b of v.books) {
        assert.ok(b.title && b.author, b.id + ' needs title+author');
        for (const f of b.files) {
            assert.match(f.url, /^https:\/\/archive\.org\/download\//, b.id + ' URL must be archive.org');
            assert.ok(Number(f.sizeMB) > 0, b.id + ' needs a size');
        }
    }
    const zad = bookById(v.books, 'zad-al-maad');
    assert.equal(zad.files.length, 6, 'Zad al-Ma\'ad ships as 6 volumes');
    assert.ok(totalSizeMB(zad) > 100, 'Zad total size is large');
    assert.equal(totalSizeMB(bookById(v.books, 'sahih-bukhari')), 48.2);
});

test('catalog: built-in TOCs come from the PDFs own outlines', () => {
    const v = validateBooksCatalog(CATALOG);
    assert.equal(v.ok, true, 'catalog errors: ' + v.errors.join(', '));
    const nawawi = bookById(v.books, 'arbaeen-nawawi');
    assert.equal(nawawi.files[0].toc.length, 6);
    assert.deepEqual(nawawi.files[0].toc[0], { title: 'الأربعون النووية للإمام محي الدين النووي مع زيادات الحافظ ابن رجب الحنبلي', page: 1 });
    assert.equal(bookById(v.books, 'riyad-salihin').files[0].toc.length, 2);
    assert.equal(bookById(v.books, 'zad-al-maad').files[0].toc.length, 9);
    assert.deepEqual(bookById(v.books, 'kitab-al-tawhid').files[0].toc, []);
    assert.deepEqual(validateFileToc([{ title: 'x', page: 0 }, { title: '', page: 3 }, { title: 'ok', page: 5 }]), [{ title: 'ok', page: 5 }]);
});

test('catalog: search + size formatting + local PDF URL', () => {
    const v = validateBooksCatalog(CATALOG);
    assert.equal(searchBooks(v.books, 'البخاري').length, 1);
    assert.ok(searchBooks(v.books, 'النووي').some((b) => b.id === 'riyad-salihin'));
    assert.ok(searchBooks(v.books, 'النووي').some((b) => b.id === 'arbaeen-nawawi'));
    assert.equal(searchBooks(v.books, '').length, 222);
    assert.equal(formatSizeMB(48.2), '48.2 ميغابايت');
    assert.equal(formatSizeMB(1500), '1.5 غيغابايت');
    /* downloads live under books/downloads/<id>/ — the URL must include it */
    assert.equal(bookLocalUrl('riyad-salihin', 'Riyad_Salihin2_text.pdf'), 'altaqwaa://books/downloads/riyad-salihin/Riyad_Salihin2_text.pdf');
});

// ---------- download states ----------

test('download state: not-downloaded / partial / downloaded', () => {
    const v = validateBooksCatalog(CATALOG);
    const zad = bookById(v.books, 'zad-al-maad');
    assert.equal(bookDownloadState(zad, {}), 'not-downloaded');
    const partial = { 'zad-al-maad': { files: [{ name: '01_37672_text.pdf', bytes: 100 }] } };
    assert.equal(bookDownloadState(zad, partial), 'partial');
    assert.equal(downloadedFileCount(zad, partial), 1);
    const full = { 'zad-al-maad': { files: zad.files.map((f) => ({ name: f.name, bytes: 100 })) } };
    assert.equal(bookDownloadState(zad, full), 'downloaded');
    const zeroBytes = { 'zad-al-maad': { files: zad.files.map((f) => ({ name: f.name, bytes: 0 })) } };
    assert.equal(bookDownloadState(zad, zeroBytes), 'not-downloaded', '0-byte files do not count');
});

// ---------- user books (custom content type 'book') ----------

const pdfItem = () => ({
    type: 'book',
    name: 'فقه السنة',
    author: 'سيد سابق',
    description: 'كتاب فقه مختصر',
    fileName: 'fiqh.pdf',
    fileSize: 123456,
    localFile: 'books/user/b-abc.pdf',
});

test('custom book: valid item passes, missing title/file fails', () => {
    const v = validateCustomItem(pdfItem());
    assert.equal(v.ok, true, v.errors.join(','));
    assert.equal(v.item.type, 'book');
    assert.equal(v.item.shareStatus, 'private', 'new books start private (local only)');
    assert.deepEqual(v.item.toc, []);
    assert.equal(validateCustomItem({ ...pdfItem(), name: '' }).ok, false);
    assert.equal(validateCustomItem({ ...pdfItem(), localFile: '' }).ok, false);
    assert.equal(validateCustomItem({ ...pdfItem(), fileSize: 0 }).ok, false);
    assert.equal(validateCustomItem({ ...pdfItem(), fileSize: 600 * 1024 * 1024 }).ok, false);
});

test('custom book: optional TOC entries are validated and kept', () => {
    assert.deepEqual(validateTocEntries([{ title: 'باب الطهارة', page: 5 }, { title: '', page: 3 }, { title: 'باب الصلاة', page: 0 }]), [{ title: 'باب الطهارة', page: 5 }]);
    assert.deepEqual(validateTocEntries('nope'), []);
    const v = validateCustomItem({ ...pdfItem(), toc: [{ title: 'المقدمة', page: 1 }, { title: 'باب الطهارة', page: 12 }] });
    assert.equal(v.ok, true);
    assert.deepEqual(v.item.toc, [{ title: 'المقدمة', page: 1 }, { title: 'باب الطهارة', page: 12 }]);
});

test('custom book: add/update/remove + merge into catalog', () => {
    let list = addCustomItem([], pdfItem());
    assert.equal(bookItems(list).length, 1);
    const id = list[0].id;
    list = updateCustomItem(list, id, { author: 'سيد سابق رحمه الله' });
    assert.equal(list[0].author, 'سيد سابق رحمه الله');
    const merged = mergeUserBooks(validateBooksCatalog(CATALOG).books, list);
    assert.equal(merged.length, 223); /* 222 catalog + 1 custom */
    const mine = merged.find((b) => b._custom);
    assert.equal(mine.title, 'فقه السنة');
    assert.equal(mine.shareStatus, 'private');
    assert.equal(mine.folderId, 'my-books');
});

// ---------- share / review ----------

test('share statuses: only private -> pending -> published/rejected', () => {
    assert.equal(canTransitionShareStatus('private', 'pending'), true);
    assert.equal(canTransitionShareStatus('private', 'published'), false, 'cannot self-publish');
    assert.equal(canTransitionShareStatus('pending', 'published'), true);
    assert.equal(canTransitionShareStatus('pending', 'rejected'), true);
    assert.equal(canTransitionShareStatus('published', 'pending'), false);
    assert.equal(canTransitionShareStatus('rejected', 'pending'), true, 'rejected may be re-submitted');
    const next = transitionShareStatus({ shareStatus: 'private' }, 'pending');
    assert.equal(next.shareStatus, 'pending');
    assert.throws(() => transitionShareStatus({ shareStatus: 'private' }, 'published'), /invalid share transition/);
});

test('share issue: book + seer packaging', () => {
    const book = buildShareIssue('book', { name: 'فقه السنة', author: 'سيد سابق', description: 'وصف', fileName: 'fiqh.pdf', fileSize: 1048576, source: 'مكتبتي' });
    assert.match(book.title, /فقه السنة/);
    assert.match(book.body, /مشاركة كتاب جديد/);
    assert.match(book.body, /سيد سابق/);
    assert.match(book.body, /على جهاز المستخدم فقط/);
    assert.deepEqual(book.labels, ['مشاركة محتوى']);
    const seer = buildShareIssue('seer', { name: 'سعد بن معاذ', title: 'سيد الأوس', dates: '31 ق.هـ', text: 'نص السيرة هنا', source: 'أسد الغابة' });
    assert.match(seer.title, /سعد بن معاذ/);
    assert.match(seer.body, /نص السيرة هنا/);
    assert.throws(() => buildShareIssue('nope', {}), /unknown share kind/);
    const exp = buildShareExport('book', { name: 'فقه السنة' });
    assert.match(exp.filename, /^rukn-share-book-/);
    assert.match(exp.content, /فقه السنة/);
});

test('share issue: submit posts to BN-Nasser/Rukn (stubbed fetch)', async () => {
    let seen = null;
    const stubFetch = async (url, opts) => {
        seen = { url, opts };
        return { ok: true, status: 201, json: async () => ({ number: 42, html_url: 'https://github.com/BN-Nasser/Rukn/issues/42' }) };
    };
    const res = await submitGitHubIssue({ token: 't0k', title: 'x', body: 'y', fetchImpl: stubFetch });
    assert.equal(res.number, 42);
    assert.equal(res.htmlUrl, 'https://github.com/BN-Nasser/Rukn/issues/42');
    assert.match(seen.url, /repos\/BN-Nasser\/Rukn\/issues/);
    assert.equal(seen.opts.method, 'POST');
    assert.match(seen.opts.headers.Authorization, /Bearer t0k/);
    await assert.rejects(submitGitHubIssue({ token: '', title: 'x', body: 'y', fetchImpl: stubFetch }), /سجّل دخولك/);
    const stub401 = async () => ({ ok: false, status: 401, json: async () => ({}) });
    await assert.rejects(submitGitHubIssue({ token: 'bad', title: 'x', body: 'y', fetchImpl: stub401 }), /انتهت صلاحية/);
});

// ---------- reader state (pure) ----------

test('reader state: page, bookmark, resume', () => {
    let store = {};
    assert.equal(hasSavedPosition(store, 'book:riyad-salihin'), false);
    store = setReaderPage(store, 'book:riyad-salihin', 42);
    assert.equal(getReaderEntry(store, 'book:riyad-salihin').page, 42);
    assert.equal(resumePage(store, 'book:riyad-salihin'), 42);
    assert.equal(hasSavedPosition(store, 'book:riyad-salihin'), true);
    store = setReaderBookmark(store, 'book:riyad-salihin', 10);
    assert.equal(getReaderEntry(store, 'book:riyad-salihin').bookmarkPage, 10);
    assert.equal(resumePage(store, 'book:riyad-salihin'), 10, 'bookmark wins over last page');
    store = setReaderPage(store, 'book:riyad-salihin', 0);
    assert.equal(getReaderEntry(store, 'book:riyad-salihin').page, 1, 'page clamps to >= 1');
});

test('reader state: highlights add/remove, invalid rejected', () => {
    let store = {};
    const r = addHighlight(store, 'book:riyad-salihin', { page: 3, text: 'نص مهم', rects: [{ x: 0.1, y: 0.2, w: 0.5, h: 0.05 }] });
    store = r.store;
    assert.equal(r.highlight.page, 3);
    assert.equal(getReaderEntry(store, 'book:riyad-salihin').highlights.length, 1);
    assert.throws(() => addHighlight(store, 'book:riyad-salihin', { page: 0, text: 'x', rects: [{ x: 0, y: 0, w: 1, h: 1 }] }), /invalid highlight/);
    assert.throws(() => addHighlight(store, 'book:riyad-salihin', { page: 3, text: 'x', rects: [] }), /invalid highlight/);
    const removed = removeHighlight(store, 'book:riyad-salihin', r.highlight.id);
    assert.equal(removed.removed, true);
    assert.equal(getReaderEntry(removed.store, 'book:riyad-salihin').highlights.length, 0);
    assert.equal(removeHighlight(removed.store, 'book:riyad-salihin', 'missing').removed, false);
    assert.equal(normalizeHighlight({ page: 2, text: 't', rects: [{ x: -1, y: 2, w: 0, h: 1 }] }), null, 'empty rects rejected');
});

test('reader state: TOC merge (manual first, dedup, sorted by page)', () => {
    const merged = mergeToc(
        [{ title: 'باب الطهارة', page: 12 }, { title: 'المقدمة', page: 1 }],
        [{ title: 'خطبة الإمام', page: 10 }, { title: 'المقدمة', page: 1 }],
    );
    assert.deepEqual(merged.map((e) => e.title), ['المقدمة', 'خطبة الإمام', 'باب الطهارة']);
    assert.equal(merged[0].source, 'manual');
    assert.equal(merged[1].source, 'outline');
    assert.deepEqual(mergeToc(null, null), []);
});

// ---------- reader state service: durable write-through ----------

test('reader state service: write position -> reload from disk -> still there (crash-safe)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-reader-'));
    const file = path.join(dir, 'reader-state.json');
    const svc = new ReaderStateService(file);
    svc.setPage('book:riyad-salihin', 123);
    svc.setBookmark('book:riyad-salihin', 120);
    svc.addHighlight('book:riyad-salihin', { page: 120, text: 'نص مهم', rects: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.04 }] });
    /* simulate a crash: a brand-new process reads the same file from disk */
    const svc2 = new ReaderStateService(file);
    const entry = svc2.get('book:riyad-salihin');
    assert.equal(entry.page, 123);
    assert.equal(entry.bookmarkPage, 120);
    assert.equal(entry.highlights.length, 1);
    assert.equal(entry.highlights[0].text, 'نص مهم');
    assert.equal(fs.existsSync(file), true);
    fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- wiring ----------

test('wiring: CSP allows wasm-unsafe-eval (regression: pdf.js wasm decoders blocked)', () => {
    const html = readSrc('renderer/index.html');
    assert.match(html, /script-src 'self' 'wasm-unsafe-eval'/, 'CSP must allow wasm-unsafe-eval — pdf.js decodes scanned JPX/JBIG2 pages via WebAssembly');
});

test('wiring: CSP allows remote course covers + embed iframes (regression: 1.1.10 covers never rendered)', () => {
    const html = readSrc('renderer/index.html');
    assert.match(html, /img-src 'self' data: altaqwaa: https:/, 'CSP img-src must allow https: — course covers + episode thumbnails are remote (i.ytimg.com, sndcdn)');
    assert.match(html, /frame-src[^;]*https:\/\/www\.youtube-nocookie\.com/, 'CSP frame-src must allow youtube-nocookie — the fallback player iframe');
    assert.match(html, /frame-src[^;]*https:\/\/w\.soundcloud\.com/, 'CSP frame-src must allow w.soundcloud.com — SoundCloud episode embeds');
    assert.match(html, /frame-src[^;]*https:\/\/t\.me/, 'CSP frame-src must allow t.me — Telegram episode embeds');
});

test('wiring: JPX wasm shipped + passed to pdf.js (regression: scanned pages blank)', () => {
    assert.ok(fs.existsSync(path.join(SRC, 'renderer/public/pdfjs/openjpeg.wasm')), 'openjpeg.wasm must ship in public/pdfjs');
    assert.ok(fs.existsSync(path.join(SRC, 'renderer/public/pdfjs/openjpeg_nowasm_fallback.js')), 'openjpeg fallback must ship in public/pdfjs');
    assert.ok(fs.existsSync(path.join(SRC, 'renderer/public/pdfjs/jbig2.wasm')), 'jbig2.wasm must ship in public/pdfjs (scanned books use JBIG2 masks)');
    assert.ok(fs.existsSync(path.join(SRC, 'renderer/public/pdfjs/qcms_bg.wasm')), 'qcms_bg.wasm must ship in public/pdfjs (colour management)');
    const reader = readSrc('renderer/src/components/PdfReader.jsx');
    assert.match(reader, /wasmUrl/, 'PdfReader must pass wasmUrl to getDocument');
    assert.match(reader, /containerRef\.current\?\.clientWidth/, 'page width must come from the scroll container, not the holder');
    assert.match(reader, /renderQueueRef/, 'page renders must be serialized through a queue (single pdf.js worker)');
    assert.doesNotMatch(reader, /TEMP-DIAG/, 'no temporary diagnostics in the shipped reader');
});

test('wiring: altaqwaa scheme must be CORS-enabled (regression: reader fetch blocked)', () => {
    const proto = readSrc('electron/window/protocol.mjs');
    assert.ok(proto.includes('corsEnabled: true'), 'protocol.mjs must set corsEnabled: true — the reader fetches altaqwaa://books from the altaqwaa://app origin');
});

test('wiring: main.mjs imports USER_DATA_DIR (regression: missing import broke all IPC)', () => {
    const main = readSrc('electron/main.mjs');
    assert.ok(main.includes('USER_DATA_DIR'), 'main.mjs must use USER_DATA_DIR for the reader-state file');
    assert.match(main, /import \{[^}]*USER_DATA_DIR[^}]*\} from '\.\/core\/paths\.mjs'/, 'main.mjs must import USER_DATA_DIR from paths.mjs');
    assert.ok(main.includes('new ReaderStateService(path.join(USER_DATA_DIR'), 'reader state must live under the real user data dir');
});

test('wiring: version is 1.1.15, /books route + sidebar + protocol host', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    assert.equal(pkg.version, '1.1.15'); /* Rukn 1.1.15: the tree is already 1.1.15 */
    const app = readSrc('renderer/src/App.jsx');
    assert.ok(app.includes("path === '/books'"), 'App.jsx must route #/books');
    assert.ok(app.includes('BooksPage'), 'App.jsx must import BooksPage');
    const sidebar = readSrc('renderer/src/components/Sidebar.jsx');
    assert.ok(sidebar.includes("'/books'"), 'Sidebar must link to #/books');
    assert.ok(sidebar.includes('الكتب'), 'Sidebar label must be الكتب');
    const mainWin = readSrc('electron/window/main-window.mjs');
    assert.ok(mainWin.includes("host === 'books'"), 'protocol must serve altaqwaa://books');
    assert.ok(mainWin.includes("'.pdf': 'application/pdf'"), 'protocol must map .pdf MIME');
    const data = readSrc('electron/services/data.service.mjs');
    assert.ok(data.includes("'books'"), 'data service must allow the books dataset');
    const page = readSrc('renderer/src/pages/BooksPage.jsx');
    assert.match(page, /أضف كتابًا/);
    assert.match(page, /إنشاء فهرس/);
    assert.match(page, /مشاركة/);
    const reader = readSrc('renderer/src/components/PdfReader.jsx');
    assert.match(reader, /متابعة من حيث توقفت/);
    assert.match(reader, /قلم التظليل/);
    assert.match(reader, /تظليلاتي/);
    assert.match(reader, /الفهرس/);
    const css = readSrc('renderer/src/styles/theme.css');
    for (const cls of ['.books-grid', '.book-card', '.book-cover', '.pdf-reader', '.pdf-highlight', '.badge-pending']) {
        assert.ok(css.includes(cls), 'theme.css missing ' + cls);
    }
});
