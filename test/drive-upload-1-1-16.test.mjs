/* Rukn 1.1.16 — Drive-backed book uploads (MOHAMED's order).
 * The owner uploads a book file himself to his public Google Drive;
 * everyone else downloads it from Drive. Owner-only Settings section
 * + upload icon on metadata-only cards (owner only). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { bookDownloadState, downloadedFileCount } = await import('../renderer/src/lib/books.js');
const { driveMapFromManifest, applyDriveMap, isOwnerAccount } = await import('../renderer/src/lib/drive-books.js');

test('1.1.16 drive service: PKCE + loopback OAuth, public upload, manifest', () => {
    const svc = read('electron/services/drive.service.mjs');
    assert.ok(svc.includes('code_challenge'), 'PKCE challenge');
    assert.ok(svc.includes('code_verifier'), 'PKCE verifier');
    assert.ok(svc.includes('127.0.0.1'), 'loopback server');
    assert.ok(svc.includes('drive.file'), 'least-privilege drive.file scope');
    assert.ok(svc.includes('setPublic') || svc.includes("role: 'reader'"), 'files are set public');
    assert.ok(svc.includes('uploadBook'), 'owner upload');
    assert.ok(svc.includes('downloadBook'), 'anyone downloads from Drive');
    assert.ok(svc.includes('fetchManifest'), 'public manifest fetch');
    assert.ok(svc.includes('safeStorage'), 'token encrypted when available');
    assert.ok(svc.includes('not-connected'), 'upload/download require a connection');
    assert.ok(!svc.includes('client_secret'), 'no client secret (public PKCE client)');
});

test('1.1.16 drive wiring: ipc + main + preload + bridge', () => {
    const ipc = read('electron/ipc/drive.ipc.mjs');
    for (const ch of ['drive:status', 'drive:connect', 'drive:disconnect', 'drive:manifest', 'drive:pick-file', 'drive:upload-book', 'drive:download-book', 'drive:open-downloaded']) {
        assert.ok(ipc.includes(`'${ch}'`), `ipc registers ${ch}`);
    }
    assert.ok(ipc.includes("extensions: ['pdf', 'epub']"), 'picker is PDF/ePub only');
    const index = read('electron/ipc/index.mjs');
    assert.ok(index.includes('registerDriveIpc'), 'index registers the drive ipc');
    assert.ok(index.includes('drive'), 'index passes drive through');
    const main = read('electron/main.mjs');
    assert.ok(main.includes('DriveService'), 'main imports DriveService');
    assert.ok(main.includes('new DriveService'), 'main constructs it');
    assert.ok(main.includes('drive }'), 'main passes drive to registerIpc');
    const preload = read('electron/preload.cjs');
    assert.ok(preload.includes('drive: {') || preload.includes('drive:'), 'preload exposes drive');
    for (const m of ['status', 'connect', 'manifest', 'pickFile', 'uploadBook', 'downloadBook', 'openDownloaded']) {
        assert.ok(preload.includes(m), `preload exposes drive.${m}`);
    }
    const bridge = read('renderer/src/lib/bridge.js');
    assert.ok(bridge.includes('export const drive'), 'bridge exposes drive');
});

test('1.1.16 drive books: metadata-only book with a Drive entry is downloadable', () => {
    const metaOnly = { id: 'how-to-win-friends', title: 'كيف تكسب الأصدقاء', files: [] };
    assert.equal(bookDownloadState(metaOnly, {}), 'metadata-only', 'no Drive entry: metadata-only');
    const driveMap = { 'how-to-win-friends': { bookId: 'how-to-win-friends', driveFileId: 'abc123', fileName: 'book.pdf', sizeMB: 2 } };
    assert.equal(bookDownloadState(metaOnly, {}, driveMap), 'not-downloaded', 'Drive entry: downloadable, not yet local');
    const localMap = { 'how-to-win-friends': { files: [{ name: 'book.pdf', bytes: 2048 }] } };
    assert.equal(bookDownloadState(metaOnly, localMap, driveMap), 'downloaded', 'Drive file local: downloaded');
    assert.equal(downloadedFileCount(metaOnly, localMap, driveMap), 1, 'Drive file counted when local');
    assert.equal(downloadedFileCount(metaOnly, {}, driveMap), 0, 'Drive file not counted when absent');
    /* applyDriveMap attaches the Drive file as `driveFile` (the catalog
     * files array is untouched — a Drive book stays metadata-only in
     * the catalog and bookDownloadState reads the driveMap). */
    const applied = applyDriveMap([{ ...metaOnly }], driveMap);
    assert.ok(applied[0].driveFile, 'Drive file attached');
    assert.equal(applied[0].driveFile.driveFileId, 'abc123', 'Drive file id attached');
    assert.equal(applied[0].driveFile.fileName, 'book.pdf', 'Drive file name attached');
    assert.equal(applied[0].files.length, 0, 'catalog files untouched (Drive file lives in driveFile)');
    /* Owner gating is fail-closed: empty on either side is NOT the
     * owner. The first-upload-wins bootstrap (no manifest yet + signed
     * in) is a page-level policy in BooksPage/SettingsPage, not this
     * strict helper. */
    assert.ok(!isOwnerAccount('mohamed@example.com', ''), 'no owner recorded yet: strict check says not owner');
    assert.ok(!isOwnerAccount('', 'mohamed@example.com'), 'signed out is not the owner');
    assert.ok(isOwnerAccount('mohamed@example.com', 'mohamed@example.com'), 'owner email matches');
    assert.ok(isOwnerAccount('Mohamed@Example.com', 'mohamed@example.com'), 'owner match is case-insensitive');
    assert.ok(!isOwnerAccount('someone@example.com', 'mohamed@example.com'), 'other user is not the owner');
    /* Manifest round-trip. */
    const map = driveMapFromManifest({ ownerEmail: 'mohamed@example.com', updatedAt: '2026-11-30', books: [{ bookId: 'how-to-win-friends', title: 'x', driveFileId: 'abc123', fileName: 'book.pdf', sizeMB: 2, uploadedAt: '2026-11-30' }] });
    assert.equal(map['how-to-win-friends'].driveFileId, 'abc123', 'manifest maps the book');
});

test('1.1.16 drive books page: owner-only upload icon, Drive download, ePub', () => {
    const page = read('renderer/src/pages/BooksPage.jsx');
    assert.ok(page.includes('رفع إلى Drive'), 'upload button exists');
    assert.ok(page.includes('isOwner'), 'upload is owner-gated');
    assert.ok(page.includes('uploadBookToDrive'), 'upload flow exists');
    assert.ok(page.includes('bridge.drive.pickFile'), 'picker opens from the card');
    assert.ok(page.includes('bridge.drive.uploadBook'), 'upload goes to Drive');
    assert.ok(page.includes('bridge.drive.downloadBook'), 'Drive books download from Drive');
    assert.ok(page.includes('driveMap'), 'page loads the Drive manifest map');
    assert.ok(page.includes('driveFile'), 'page reads the attached Drive file (applyDriveMap shape)');
    assert.ok(page.includes('driveBacked'), 'Drive-backed books are not treated as metadata-only');
    assert.ok(page.includes('isEpub'), 'ePub files are handled');
    assert.ok(page.includes('openDownloaded'), 'ePub opens in the device reader');
    assert.ok(page.includes('applyDriveMap'), 'catalog gets Drive files');
    const svc = read('electron/services/books.service.mjs');
    assert.ok(svc.includes('.epub'), 'localState counts ePub downloads');
});

test('1.1.16 drive settings: owner-only section with client id + uploaded list', () => {
    const page = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(page.includes('مكتبة Drive'), 'Drive section exists');
    assert.ok(page.includes('isDriveOwner'), 'section is owner-only');
    assert.ok(page.includes('Client ID') || page.includes('معرّف عميل'), 'client id field exists');
    assert.ok(page.includes('bridge.drive.connect'), 'connect goes through the Drive bridge');
    assert.ok(page.includes('الكتب المرفوعة'), 'uploaded books list exists');
    assert.ok(page.includes('معرّف ملف الفهرس'), 'manifest file id is shown for the one-time handoff');
    assert.ok(page.includes('drive_client_id'), 'client id is stored in settings');
});
