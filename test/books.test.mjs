import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import {
    READY_FOLDERS, approveBook, approveBookToFolder, buildCatalog,
    createBook, createFolder, deleteFolderPlan, diffBookStatuses,
    moveBookToFolder, moveCommunityBook, parseCatalog, publicBook,
    rejectBook, reorderFolder, reportBook, resolveReports,
    bookToRow, rowToBook, searchBooksUnified, submitForReview, updateBookMeta, updateFolder,
    validateBookMeta, withdrawBook,
} from '../renderer/src/lib/books-core.js';
import {
    ensureFolderTree, uploadBackupToDrive, uploadBookToDrive,
} from '../renderer/src/lib/rukn-drive.js';
import { BooksService, stripHtml } from '../electron/services/books.service.mjs';

const meta = (over = {}) => ({
    title: 'رياض الصالحين', author: 'النووي', category: 'حديث',
    description: 'مختارات من الأحاديث', coverColor: 'emerald',
    format: 'pdf', fileName: 'riyad.pdf', sizeBytes: 1024 * 1024, ...over,
});

test('private book defaults, share needs rights and goes pending', () => {
    const book = createBook(meta());
    assert.equal(book.status, 'private');
    assert.equal(book.visibility, 'private');
    assert.throws(() => submitForReview(book, {}), /حق نشر/);
    const pending = submitForReview(book, { rightsConfirmed: true });
    assert.equal(pending.status, 'pending');
    assert.ok(pending.submittedAt);
    const shared = createBook(meta({ visibility: 'community', rightsConfirmed: true }));
    assert.equal(shared.status, 'pending');
    assert.throws(() => createBook(meta({ visibility: 'community' })), /حق نشر/);
    assert.throws(() => createBook(meta({ format: 'docx', fileName: 'x.docx' })), /PDF أو EPUB أو TXT/);
    assert.equal(validateBookMeta(meta({ sizeBytes: 60 * 1024 * 1024 }), { share: true }).ok, false);
});

test('moderation transitions are guarded', () => {
    const pending = submitForReview(createBook(meta()), { rightsConfirmed: true });
    const approved = approveBook(pending, { by: 'محمد' });
    assert.equal(approved.status, 'approved');
    assert.throws(() => approveBook(approved), /حالته/);
    assert.equal(withdrawBook(approved).status, 'private');
    const rejected = rejectBook(pending, { note: 'حقوق نشر' });
    assert.equal(rejected.decisionNote, 'حقوق نشر');
    assert.equal(submitForReview(rejected, { rightsConfirmed: true }).status, 'pending');
});

test('reports: approved only, one open report per reporter, resolve/remove', () => {
    const approved = approveBook(submitForReview(createBook(meta()), { rightsConfirmed: true }));
    const reported = reportBook(approved, { reporterId: 'u1', reason: 'copyright', note: 'مسروق' });
    assert.equal(reported.reports.length, 1);
    assert.throws(() => reportBook(reported, { reporterId: 'u1' }), /بلّغت/);
    assert.throws(() => reportBook(createBook(meta()), { reporterId: 'u2' }), /منشور/);
    assert.equal(resolveReports(reported, { action: 'dismiss' }).status, 'approved');
    assert.equal(resolveReports(reported, { action: 'remove' }).status, 'rejected');
});

test('catalog publishes approved only and strips private fields', () => {
    const approved = approveBook(submitForReview(createBook(meta({
        localFile: 'bk-1.pdf', ownerId: 'secret-user-id',
        drive: { fileId: 'drive-secret', folderId: 'f1', uploadedAt: 'x' },
        downloadUrl: 'https://example.org/riyad.pdf',
    })), { rightsConfirmed: true }));
    const catalog = buildCatalog([approved, createBook(meta({ title: 'خاص' }))]);
    assert.equal(catalog.count, 1);
    assert.ok(catalog.folders.length >= READY_FOLDERS.length);
    const text = JSON.stringify(catalog);
    assert.ok(!text.includes('drive-secret'));
    assert.ok(!text.includes('secret-user-id'));
    assert.ok(!text.includes('bk-1.pdf'));
    const parsed = parseCatalog(text);
    assert.equal(parsed.books[0].status, 'approved');
    assert.equal(parsed.books[0].downloadUrl, 'https://example.org/riyad.pdf');
    assert.throws(() => parseCatalog('{"format":"nope"}'), /كتالوج/);
    assert.equal(publicBook(approved).localFile, undefined);
});

test('folders: create/edit/order/move/delete keeps books', () => {
    const a = createFolder({ name: 'فقه', color: 'teal', icon: 'scale', sortOrder: 10 });
    const b = createFolder({ name: 'سيرة', sortOrder: 20 });
    assert.throws(() => createFolder({ name: ' ' }), /اسم المجلد/);
    const renamed = updateFolder(a, { name: 'فقه وفتاوى', color: 'plum', icon: 'moon' });
    assert.equal(renamed.name, 'فقه وفتاوى');
    assert.equal(renamed.color, 'plum');
    const reordered = reorderFolder([a, b], b.id, 'up');
    assert.equal(reordered[0].id, b.id);
    assert.deepEqual(reordered.map((f) => f.sortOrder), [10, 20]);
    const book = moveBookToFolder(createBook(meta()), a.id);
    assert.equal(book.folderId, a.id);
    const plan = deleteFolderPlan([a, b], [book], a.id);
    assert.equal(plan.folders.length, 1);
    assert.equal(plan.books[0].folderId, '');
});

test('owner approval destination: user folder or ready shelf; owner moves/edits', () => {
    const folder = createFolder({ name: 'مجلدي' });
    const pending = submitForReview(
        createBook(meta({ folderId: folder.id, folderName: folder.name })),
        { rightsConfirmed: true });
    const keep = approveBookToFolder(pending, { destination: { keepUserFolder: true, folderName: folder.name } });
    assert.equal(keep.communityFolderName, 'مجلدي');
    const ready = READY_FOLDERS[0];
    const moved = approveBookToFolder(pending, { destination: { folderId: ready.id, folderName: ready.name } });
    assert.equal(moved.communityFolderId, ready.id);
    const other = moveCommunityBook(moved, READY_FOLDERS[1]);
    assert.equal(other.communityFolderName, READY_FOLDERS[1].name);
    assert.throws(() => moveCommunityBook(pending, ready), /المعتمدة/);
    const edited = updateBookMeta(moved, { title: 'عنوان جديد', downloadUrl: 'http://insecure.example/x.pdf' });
    assert.equal(edited.title, 'عنوان جديد');
    assert.equal(edited.downloadUrl, ''); /* https only */
});

test('approval notifications diff + unified search', () => {
    const book = { id: 'bk-1', title: 'كتاب', status: 'approved' };
    const first = diffBookStatuses({}, [book]);
    assert.equal(first.notifications.length, 0); /* baseline */
    const second = diffBookStatuses({ 'bk-1': 'pending' }, [book]);
    assert.equal(second.notifications[0].kind, 'approved');
    const third = diffBookStatuses({ 'bk-1': 'pending' },
        [{ ...book, status: 'rejected', decisionNote: 'حقوق' }]);
    assert.equal(third.notifications[0].kind, 'rejected');
    const mine = [createBook(meta())];
    const community = [approveBook(submitForReview(
        createBook(meta({ title: 'الأربعون النووية' })), { rightsConfirmed: true }))];
    const found = searchBooksUnified(mine, community, 'النووي');
    assert.equal(found.mine.length, 1);
    assert.equal(found.community.length, 1);
    assert.equal(found.total, 2);
});

test('supabase row mapping never self-approves', () => {
    const approved = approveBook(submitForReview(createBook(meta()), { rightsConfirmed: true }));
    assert.equal(bookToRow(approved, 'owner-1').status, 'pending');
    const back = rowToBook({
        id: 'bk-9', title: 'كتاب', format: 'epub', status: 'approved',
        owner_id: 'o1', community_folder_id: 'ready-quran',
        community_folder_name: 'قرآن وتفسير', download_url: 'https://x.example/b.epub',
    });
    assert.equal(back.communityFolderName, 'قرآن وتفسير');
    assert.equal(back.downloadUrl, 'https://x.example/b.epub');
});

/* ---- Drive fake ---- */
function fakeDrive() {
    const files = new Map();
    let seq = 0;
    const calls = [];
    const fetchImpl = async (url, opts = {}) => {
        const u = String(url);
        calls.push(`${opts.method || 'GET'} ${u}`);
        const json = (obj, status = 200, headers = {}) => ({
            ok: status < 300, status,
            headers: { get: (k) => headers[k.toLowerCase()] || null },
            json: async () => obj,
            text: async () => JSON.stringify(obj),
            arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(obj)).buffer,
        });
        if (u.includes('/drive/v3/files?q=')) {
            const query = decodeURIComponent(u.split('q=')[1].split('&')[0]);
            const name = query.match(/name='([^']+)'/)?.[1];
            const parent = query.match(/'([^']+)' in parents/)?.[1];
            const found = [...files.values()].filter((f) => f.name === name && f.parents.includes(parent));
            return json({ files: found });
        }
        if (u.endsWith('/drive/v3/files?fields=id,name') && opts.method === 'POST') {
            const body = JSON.parse(opts.body);
            const file = { id: `id-${++seq}`, name: body.name, parents: body.parents };
            files.set(file.id, file);
            return json(file);
        }
        if (u.includes('/upload/drive/v3/files')) {
            const body = JSON.parse(opts.body);
            const file = { id: `id-${++seq}`, name: body.name, parents: body.parents || [] };
            files.set(file.id, file);
            return json({}, 200, { location: `https://upload.example/${file.id}` });
        }
        if (u.startsWith('https://upload.example/')) {
            const id = u.split('/').pop();
            return json(files.get(id));
        }
        return json({}, 404);
    };
    return { fetchImpl, files, calls };
}

test('drive: Rukn folder tree, book upload, backup into Rukn/sync', async () => {
    globalThis.localStorage = {
        _m: new Map(),
        getItem(k) { return this._m.get(k) || null; },
        setItem(k, v) { this._m.set(k, v); },
        removeItem(k) { this._m.delete(k); },
    };
    const { fetchImpl, files } = fakeDrive();
    const folders = await ensureFolderTree({ token: 'tok', fetchImpl, useCache: false });
    const names = [...files.values()].map((f) => f.name);
    assert.deepEqual(names, ['Rukn', 'books', 'sync']);
    const book = createBook(meta());
    const ref = await uploadBookToDrive({ book, bytes: new Uint8Array([1, 2, 3]), token: 'tok', fetchImpl });
    assert.ok(ref.fileId);
    assert.equal(ref.folderId, folders.booksId);
    await uploadBackupToDrive({ payload: { format: 'rukn-backup' }, token: 'tok', fetchImpl });
    const backup = [...files.values()].find((f) => f.name === 'rukn-backup.json');
    assert.ok(backup.parents.includes(folders.syncId));
    delete globalThis.localStorage;
});

/* ---- desktop store ---- */
function makeEpub(file) {
    const entries = [
        ['mimetype', Buffer.from('application/epub+zip')],
        ['OEBPS/ch1.xhtml', Buffer.from('<html><body><h1>الباب الأول</h1><p>نص الكتاب هنا</p></body></html>')],
    ];
    const chunks = [];
    const central = [];
    let offset = 0;
    for (const [name, data] of entries) {
        const nameBuf = Buffer.from(name);
        const crc = zlib.crc32 ? zlib.crc32(data) : 0;
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt32LE(crc >>> 0, 14);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        chunks.push(local, nameBuf, data);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0);
        cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
        cen.writeUInt32LE(crc >>> 0, 16);
        cen.writeUInt32LE(data.length, 20);
        cen.writeUInt32LE(data.length, 24);
        cen.writeUInt16LE(nameBuf.length, 28);
        cen.writeUInt32LE(offset, 42);
        central.push(cen, nameBuf);
        offset += 30 + nameBuf.length + data.length;
    }
    const centralBuf = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    fs.writeFileSync(file, Buffer.concat([...chunks, centralBuf, end]));
}

test('desktop store: import txt/epub, folders persist, delete folder keeps book', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-books-'));
    try {
        const svc = new BooksService(path.join(tmp, 'user-books'));
        svc.init();
        const folder = svc.upsertFolder(createFolder({ name: 'مجلدي', sortOrder: 10 }));
        const txtSrc = path.join(tmp, 'book.txt');
        fs.writeFileSync(txtSrc, 'بسم الله الرحمن الرحيم\nنص الكتاب');
        const book = createBook(meta({ format: 'txt', fileName: 'book.txt', folderId: folder.id, folderName: folder.name }));
        const imported = svc.importFile(book.id, 'txt', txtSrc);
        assert.match(imported.sha256, /^[a-f0-9]{64}$/);
        svc.upsert({ ...book, localFile: imported.localFile, sizeBytes: imported.sizeBytes, sha256: imported.sha256 });
        assert.equal(svc.list()[0].downloaded, true);
        assert.ok((await svc.readText(book.id)).includes('بسم الله'));

        const epubSrc = path.join(tmp, 'book.epub');
        makeEpub(epubSrc);
        const epub = createBook(meta({ format: 'epub', fileName: 'book.epub' }));
        const imp2 = svc.importFile(epub.id, 'epub', epubSrc);
        svc.upsert({ ...epub, localFile: imp2.localFile });
        const text = await svc.readText(epub.id);
        assert.ok(text.includes('الباب الأول'));
        assert.ok(text.includes('نص الكتاب هنا'));

        svc.removeFolder(folder.id);
        assert.equal(svc.listFolders().length, 0);
        assert.equal(svc.get(book.id).folderId, '');
        assert.equal(stripHtml('<p>أ</p><script>x</script>'), 'أ');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
