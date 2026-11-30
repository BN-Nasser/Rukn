import { test } from 'node:test';
import assert from 'node:assert';
import {
    DRIVE_MANIFEST_NAME,
    driveFileDownloadUrl, driveFileViewUrl, manifestDownloadUrl,
    validateManifest, driveMapFromManifest, applyDriveMap,
    getAccountEmail, isOwnerAccount, normalizeDriveFileName,
    isAllowedBookFile, manifestEntryForUpload,
} from '../renderer/src/lib/drive-books.js';

test('1.1.16 drive books: download URLs are public Drive links', () => {
    assert.strictEqual(driveFileDownloadUrl('abc123'), 'https://drive.usercontent.google.com/download?id=abc123&export=download&confirm=t');
    assert.strictEqual(driveFileViewUrl('abc123'), 'https://drive.google.com/file/d/abc123/view');
    assert.strictEqual(manifestDownloadUrl('m1'), driveFileDownloadUrl('m1'));
    assert.strictEqual(DRIVE_MANIFEST_NAME, 'rukn-drive-books.json');
});

test('1.1.16 drive books: manifest validation keeps good entries, drops bad ones', () => {
    const r = validateManifest({
        ownerEmail: 'Owner@Example.com',
        updatedAt: 123,
        books: [
            { bookId: 'b1', title: 'كتاب', driveFileId: 'f1', fileName: 'book.pdf', sizeMB: 2.5, uploadedAt: 1 },
            { bookId: 'b1', title: 'مكرر', driveFileId: 'f2', fileName: 'x.pdf' },
            { bookId: '', driveFileId: 'f3', fileName: 'y.pdf' },
            { bookId: 'b2', driveFileId: '', fileName: 'z.pdf' },
        ],
    });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.manifest.ownerEmail, 'owner@example.com');
    assert.strictEqual(r.manifest.books.length, 1);
    assert.strictEqual(r.manifest.books[0].bookId, 'b1');
    const clean = validateManifest({ ownerEmail: 'a@b.c', books: [] });
    assert.strictEqual(clean.ok, true);
});

test('1.1.16 drive books: drive map merges into catalog books without mutating', () => {
    const books = [{ id: 'b1', title: 'كتاب', files: [] }, { id: 'b2', title: 'آخر', files: [] }];
    const out = applyDriveMap(books, { b1: { driveFileId: 'f1', fileName: 'book.pdf', sizeMB: 2 } });
    assert.strictEqual(out[0].driveFile.driveFileId, 'f1');
    assert.strictEqual(out[1].driveFile, undefined);
    assert.strictEqual(books[0].driveFile, undefined);
    assert.deepStrictEqual(driveMapFromManifest({ books: [{ bookId: 'b1', driveFileId: 'f1', fileName: 'book.pdf' }] }), {
        b1: { driveFileId: 'f1', fileName: 'book.pdf', sizeMB: 0, title: '' },
    });
});

test('1.1.16 drive books: owner gating is strict — guests and other accounts are not owners', () => {
    assert.ok(isOwnerAccount('owner@example.com', 'Owner@Example.com'));
    assert.ok(!isOwnerAccount('', 'owner@example.com'));
    assert.ok(!isOwnerAccount('owner@example.com', ''));
    assert.ok(!isOwnerAccount('someone@example.com', 'owner@example.com'));
    assert.strictEqual(getAccountEmail({ user: { email: 'A@B.C' } }), 'a@b.c');
    assert.strictEqual(getAccountEmail(null), '');
    assert.strictEqual(getAccountEmail({}), '');
});

test('1.1.16 drive books: file names are sanitised and only PDF/ePub allowed', () => {
    assert.strictEqual(normalizeDriveFileName('a/b\\c:d.pdf'), 'c_d.pdf');
    assert.strictEqual(normalizeDriveFileName('my:book?.pdf'), 'my_book_.pdf');
    assert.ok(isAllowedBookFile('book.PDF'));
    assert.ok(isAllowedBookFile('book.epub'));
    assert.ok(!isAllowedBookFile('book.docx'));
    assert.ok(!isAllowedBookFile('book.pdf.exe'));
    const e = manifestEntryForUpload({ bookId: 'b1', title: 'كتاب', driveFileId: 'f1', fileName: 'book.pdf', sizeMB: 3 });
    assert.strictEqual(e.bookId, 'b1');
    assert.strictEqual(e.fileName, 'book.pdf');
    assert.ok(e.uploadedAt > 0);
});
