import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';

import { flattenBuiltinBooks, loadBuiltinBooks } from '../renderer/src/lib/program-books.js';

/* Regression: resources/data/books.json shipped 222 built-in books
 * but nothing loaded it, so «كتب البرنامج» always showed 0. */
test('built-in catalog flattens to real program books, never zero', () => {
    const raw = JSON.parse(fs.readFileSync('resources/data/books.json', 'utf8'));
    const { books, folders } = flattenBuiltinBooks(raw);
    assert.ok(books.length >= 200, `expected 200+ built-in books, got ${books.length}`);
    assert.ok(folders.length >= 4);
    assert.equal(new Set(books.map((b) => b.id)).size, books.length, 'ids unique');
    const downloadable = books.filter((b) => b.downloadUrl);
    assert.ok(downloadable.length >= 10, 'public-domain books downloadable');
    for (const b of downloadable) {
        assert.match(b.downloadUrl, /^https:\/\//);
        assert.equal(b.format, 'pdf');
        assert.ok(b.sizeBytes > 0);
    }
    /* Metadata-only books keep a buy link and no fabricated download. */
    const metadataOnly = books.filter((b) => !b.downloadUrl);
    assert.ok(metadataOnly.length > 0);
    for (const b of metadataOnly) assert.equal(b.downloadUrl, '');
    assert.ok(metadataOnly.some((b) => b.buyUrl.startsWith('https://')));
    /* Downloadable first, every book on a named shelf. */
    assert.ok(books[0].downloadUrl);
    for (const b of books) assert.ok(b.communityFolderName && b.title && b.builtin);
    for (const f of folders) {
        assert.ok(books.some((b) => b.communityFolderId === f.id), `shelf ${f.name} not empty`);
    }
});

test('loadBuiltinBooks reads the shipped asset path', async () => {
    const raw = JSON.parse(fs.readFileSync('resources/data/books.json', 'utf8'));
    const seen = [];
    const out = await loadBuiltinBooks(async (url) => {
        seen.push(url);
        return { ok: true, json: async () => raw };
    });
    assert.equal(seen[0], './data/books.json');
    assert.ok(out.books.length >= 200);
    const empty = await loadBuiltinBooks(async () => ({ ok: false, json: async () => ({}) }));
    assert.deepEqual(empty, { books: [], folders: [] });
});
