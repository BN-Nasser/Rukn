/* Rukn 1.1.9 — Books folders + catalog expansion.
 * Verifies: hierarchical catalog (folders → author folders → books),
 * the unified system (every book inside its author's folder), the 171-book
 * Ayman list (no duplicates with the rest of the catalog), the copyright
 * rule (modern books metadata-only + buy link, never a pirated download),
 * verified download URLs + page counts for the new classical books,
 * seed books, user folders, folder/download helpers, and the PDF reader
 * user-select fix. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
    validateBooksCatalog,
    bookById,
    totalSizeMB,
    bookDownloadState,
    folderById,
    booksInFolder,
    booksByAuthor,
    isMetadataOnly,
    downloadableBooks,
    folderDownloadList,
    mergeUserBooks,
    searchBooks,
} from '../renderer/src/lib/books.js';
import {
    validateCustomItem,
    createCustomItem,
    bookFolders,
    bookItems,
} from '../renderer/src/lib/custom-content.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const CATALOG = JSON.parse(readSrc('resources/data/books.json'));
const BOOKS_PAGE = readSrc('renderer/src/pages/BooksPage.jsx');
const THEME = readSrc('renderer/src/styles/theme.css');

// ---------- structure ----------

test('catalog v2: 4 top folders, 222 books, unique ids', () => {
    assert.equal(CATALOG.version, 2);
    const v = validateBooksCatalog(CATALOG);
    assert.equal(v.ok, true, 'catalog errors: ' + v.errors.join(', '));
    assert.equal(v.books.length, 222);
    assert.deepEqual(v.folders.map((f) => f.id), ['islamic', 'contemporary', 'self-dev', 'general']);
    assert.deepEqual(v.folders.map((f) => f.title), ['كتب إسلامية', 'الفكر الإسلامي المعاصر', 'تطوير الذات', 'كتب عامة']);
    assert.equal(v.folders.find((f) => f.id === 'islamic').bookCount, 12);
    assert.equal(v.folders.find((f) => f.id === 'contemporary').bookCount, 16);
    assert.equal(v.folders.find((f) => f.id === 'self-dev').bookCount, 24);
    assert.equal(v.folders.find((f) => f.id === 'general').bookCount, 170);
    const ids = v.books.map((b) => b.id);
    assert.equal(new Set(ids).size, ids.length, 'no duplicate book ids');
});

test('unified system: every book lives inside its author folder', () => {
    const v = validateBooksCatalog(CATALOG);
    for (const b of v.books) {
        assert.ok(b.folderId, b.id + ' must have a folderId');
        assert.ok(b.folderTitle, b.id + ' must have a folderTitle');
        assert.ok(b.authorId, b.id + ' must have an authorId');
        assert.ok(b.authorName, b.id + ' must have an authorName');
    }
    /* top folders contain author folders only — no direct books */
    for (const f of CATALOG.folders) {
        assert.equal(f.books, undefined, f.id + ' must not hold books directly');
        assert.ok(Array.isArray(f.authors) || Array.isArray(f.subfolders), f.id + ' needs authors or subfolders');
        for (const a of f.authors || []) {
            assert.ok(a.books && a.books.length >= 1, a.id + ' must hold >= 1 book');
        }
        for (const s of f.subfolders || []) {
            assert.ok(Array.isArray(s.authors) && s.authors.length >= 1, s.id + ' needs author folders');
        }
    }
});

test('folder helpers: find, list, author', () => {
    const v = validateBooksCatalog(CATALOG);
    assert.equal(folderById(v.folders, 'islamic').folder.id, 'islamic');
    assert.equal(folderById(v.folders, 'islamic').subfolder, null);
    const ayman = folderById(v.folders, 'ayman-recommended');
    assert.equal(ayman.folder.id, 'general');
    assert.equal(ayman.subfolder.id, 'ayman-recommended');
    assert.equal(folderById(v.folders, 'nope').folder, null);
    assert.equal(booksInFolder(v.books, 'islamic').length, 12);
    assert.equal(booksInFolder(v.books, 'general', 'ayman-recommended').length, 170);
    assert.equal(booksInFolder(v.books, 'general').length, 170);
    assert.equal(booksByAuthor(v.books, 'nawawi').length, 2);
    assert.equal(booksByAuthor(v.books, 'al-sakran').length, 10);
    assert.equal(booksByAuthor(v.books, 'ibn-kathir').length, 2);
});

// ---------- Ayman list ----------

test('ayman list: 170 books (171 minus الماجريات), 139 author folders, no duplicates', () => {
    const v = validateBooksCatalog(CATALOG);
    const ayman = booksInFolder(v.books, 'general', 'ayman-recommended');
    assert.equal(ayman.length, 170);
    assert.equal(folderById(v.folders, 'ayman-recommended').subfolder.authors.length, 139);
    /* الماجريات is already in الفكر الإسلامي المعاصر — must not repeat */
    assert.equal(ayman.some((b) => b.id === 'ayman-002'), false);
    assert.equal(ayman.some((b) => b.title === 'الماجريات'), false);
    const maj = bookById(v.books, 'al-majrayat');
    assert.equal(maj.folderId, 'contemporary');
    assert.equal(maj.authorId, 'al-sakran');
    /* no Ayman title duplicates the rest of the catalog */
    const rest = v.books.filter((b) => b.folderId !== 'general');
    const restTitles = new Set(rest.map((b) => b.title));
    for (const b of ayman) {
        assert.equal(restTitles.has(b.title), false, 'duplicate title: ' + b.title);
    }
    /* the 5 classical Ayman books with verified archive.org downloads */
    for (const id of ['ayman-003', 'ayman-004', 'ayman-029', 'ayman-090', 'ayman-123']) {
        const b = bookById(v.books, id);
        assert.ok(b && b.files.length >= 1, id + ' must be downloadable');
        assert.ok(b.files.every((f) => f.url.startsWith('https://archive.org/download/')), id + ' URL must be archive.org');
    }
    /* شعب الإيمان: the archive.org candidate was a different modern book — metadata-only */
    const shaab = ayman.find((b) => b.title === 'شعب الإيمان');
    assert.ok(shaab, 'شعب الإيمان must be in the list');
    assert.equal(isMetadataOnly(shaab), true);
});

// ---------- downloads vs metadata-only (copyright rule) ----------

test('copyright rule: 15 downloadable (public domain, archive.org), 207 metadata-only with a buy link', () => {
    const v = validateBooksCatalog(CATALOG);
    const dl = downloadableBooks(v.books);
    assert.equal(dl.length, 15);
    assert.equal(v.books.filter(isMetadataOnly).length, 207);
    for (const b of dl) {
        assert.ok(b.files.length >= 1, b.id + ' must have files');
        assert.ok(b.files.every((f) => f.url.startsWith('https://archive.org/download/')), b.id + ' URL must be archive.org');
        assert.ok(b.sourceUrl.startsWith('https://archive.org/details/'), b.id + ' sourceUrl must be archive.org');
    }
    for (const b of v.books.filter(isMetadataOnly)) {
        assert.equal(b.files.length, 0, b.id + ' must have no download files');
        assert.match(b.buyUrl, /^https:\/\/www\.amazon\.com\/s\?k=/, b.id + ' must have an Amazon search buy link');
        assert.equal(bookDownloadState(b, {}), 'metadata-only');
    }
    /* modern copyrighted books: الرحيق المختوم and الشرح الممتع — metadata-only */
    assert.equal(isMetadataOnly(bookById(v.books, 'al-rahiq-al-makhtum')), true);
    assert.equal(isMetadataOnly(bookById(v.books, 'al-sharh-al-mumti')), true);
});

test('new classical downloads: verified page counts (pdf.js, 2026-11-29)', () => {
    const v = validateBooksCatalog(CATALOG);
    const pages = (id) => bookById(v.books, id).files.reduce((s, f) => s + (Number(f.pages) || 0), 0);
    assert.equal(pages('umdat-al-tafsir'), 2519); /* 868 + 859 + 792 */
    assert.equal(bookById(v.books, 'umdat-al-tafsir').files.length, 3);
    assert.equal(pages('madarij-al-salikin'), 1201);
    assert.equal(pages('bulugh-al-maram'), 560);
    assert.equal(pages('fath-al-majid'), 672);
    assert.equal(pages('al-nihaya'), 608);
    assert.equal(pages('ayman-029'), 232);
    assert.equal(pages('ayman-090'), 216);
    assert.equal(pages('ayman-004'), 193);
    assert.equal(pages('ayman-003'), 92);
    assert.equal(pages('ayman-123'), 1736); /* 584 + 498 + 654 */
    assert.ok(totalSizeMB(bookById(v.books, 'umdat-al-tafsir')) > 100, 'عمدة التفسير is 3 volumes');
});

test('folder download lists: islamic 10 downloadable, self-dev 0, ayman 5', () => {
    const v = validateBooksCatalog(CATALOG);
    assert.equal(folderDownloadList(v.books, 'islamic').length, 10);
    assert.equal(folderDownloadList(v.books, 'self-dev').length, 0);
    assert.equal(folderDownloadList(v.books, 'general', 'ayman-recommended').length, 5);
    assert.equal(folderDownloadList(v.books, 'contemporary').length, 0);
    /* every book in the list is downloadable (no metadata-only inside) */
    assert.ok(folderDownloadList(v.books, 'islamic').every((b) => !isMetadataOnly(b)));
});

// ---------- seed books ----------

test('seed books: الأربعون النووية + متن كتاب التوحيد ship pre-downloaded with real PDFs', async () => {
    const v = validateBooksCatalog(CATALOG);
    const seeds = [
        ['arbaeen-nawawi', 'الأربعون النووية بتحقيق الشربيني_text.pdf', 128],
        ['kitab-al-tawhid', 'ilide.info-pr_0adfdc2c1caf8a966d89828e8e865298.pdf', 32],
    ];
    for (const [id, name, pages] of seeds) {
        const book = bookById(v.books, id);
        assert.equal(book.files[0].name, name, id + ' catalog file name must match the seed file');
        const p = path.join(SRC, 'resources/books-seed', id, name);
        assert.ok(fs.existsSync(p), 'seed file missing: ' + p);
        const head = fs.readFileSync(p).subarray(0, 5).toString('latin1');
        assert.equal(head, '%PDF-', id + ' seed must be a real PDF');
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(fs.readFileSync(p)), verbosity: 0 }).promise;
        assert.equal(doc.numPages, pages, id + ' seed page count');
    }
    /* the package must ship the seed dir (extraResources) */
    const pkg = JSON.parse(readSrc('package.json'));
    assert.ok(pkg.build.extraResources.some((r) => r.from === 'resources/books-seed' && r.to === 'books-seed'));
});

// ---------- user folders (custom content) ----------

test('user folders: book-folder type validates with a name only', () => {
    const v = validateCustomItem({ type: 'book-folder', name: 'كتب الفقه' });
    assert.equal(v.ok, true, 'errors: ' + (v.errors || []).join(', '));
    assert.equal(v.item.type, 'book-folder');
    assert.equal(v.item.name, 'كتب الفقه');
    assert.equal(validateCustomItem({ type: 'book-folder', name: '' }).ok, false);
    assert.equal(validateCustomItem({ type: 'book-folder' }).ok, false);
    const item = createCustomItem({ type: 'book-folder', name: 'مجلدي' });
    assert.equal(item.type, 'book-folder');
});

test('user folders: bookFolders() lists them; books keep their folderId', () => {
    const list = [
        createCustomItem({ type: 'book-folder', name: 'فقه' }),
        createCustomItem({ type: 'book', name: 'كتابي', author: 'أنا', fileName: 'x.pdf', fileSize: 100, localFile: 'books/user/x.pdf' }),
    ];
    assert.equal(bookFolders(list).length, 1);
    assert.equal(bookItems(list).length, 1);
    /* a user book created inside a folder keeps that folderId */
    const folder = bookFolders(list)[0];
    const inFolder = createCustomItem({ type: 'book', name: 'كتاب في مجلد', author: 'أنا', fileName: 'y.pdf', fileSize: 100, localFile: 'books/user/y.pdf', folderId: folder.id });
    assert.equal(inFolder.folderId, folder.id);
    const merged = mergeUserBooks([], [...list, inFolder]);
    assert.equal(merged.find((b) => b.title === 'كتاب في مجلد').folderId, folder.id);
    assert.equal(merged.find((b) => b.title === 'كتابي').folderId, 'my-books');
});

// ---------- reader fix + icons ----------

test('pdf reader: user-select re-enabled on .pdf-pages (highlight pen fix)', () => {
    assert.match(THEME, /\.pdf-pages\s*\{[^}]*user-select:\s*text;/s, '.pdf-pages must re-enable text selection');
    assert.match(THEME, /\.seer-pages\s*\{[^}]*user-select:\s*text;/s, '.seer-pages keeps its fix');
});

test('new books UI: SVG icons only (lucide), no emoji in BooksPage', () => {
    assert.ok(BOOKS_PAGE.includes('lucide-react'), 'BooksPage must use lucide-react (SVG)');
    const emoji = BOOKS_PAGE.match(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    assert.equal(emoji, null, 'BooksPage must not contain emoji icons: ' + (emoji || ''));
    /* Rukn 1.1.12 (user order): the gold "اشترِ الكتاب" button is gone —
     * the store URL now opens from a small SVG link icon (book-card-link).
     * The other labels stay. */
    assert.ok(!BOOKS_PAGE.includes('اشترِ الكتاب'), 'buy button must be gone (1.1.12)');
    assert.ok(BOOKS_PAGE.includes('book-card-link'), 'link icon replaces the buy button');
    assert.ok(BOOKS_PAGE.includes('فتح صفحة الكتاب في المتجر'), 'link icon tooltip');
    for (const label of ['تحميل المجلد كاملًا', 'تحميل المحدد', 'إنشاء مجلد', 'المجلدات']) {
        assert.ok(BOOKS_PAGE.includes(label), 'BooksPage must show: ' + label);
    }
});

test('search reaches folder and author names', () => {
    const v = validateBooksCatalog(CATALOG);
    assert.ok(searchBooks(v.books, 'السكران').length >= 10, 'search by author name finds السكران books');
    assert.ok(searchBooks(v.books, 'كتب عامة').length >= 170, 'search by folder name finds the Ayman list');
    /* 165 of the 170 carry "أيمن" in their category; the 5 classical
     * downloadable ones carry a subject category instead */
    assert.ok(searchBooks(v.books, 'أيمن').length >= 165, 'search by list name finds the Ayman list');
    assert.ok(searchBooks(v.books, 'أيمن').some((b) => b.id === 'ayman-001'));
});
