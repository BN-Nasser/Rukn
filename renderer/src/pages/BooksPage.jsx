/* Rukn 1.1.9 — تب «كتب»: مكتبة هرمية (مجلدات ← مجلدات مؤلفين ← كتب)،
 * كتب إسلامية + فكر معاصر + تطوير الذات + كتب عامة (قائمة م. أيمن) + كتبي.
 * كل كتاب يعيش داخل مجلد مؤلفه، حتى لو كان الكتاب الوحيد له.
 * قراءة بملء الشاشة (pdf.js)، إضافة كتاب (اسم + غلاف + ملف PDF + فهرس
 * اختياري)، تحميل الكتب عند الطلب (زر لكل كتاب، زر لكل مجلد، تحديد
 * متعدد)، وكتب حديثة محمية بحقوق النشر: بيانات فقط + أيقونة رابط
 * لصفحة الكتاب في المتجر — لا روابط تحميل مقرصنة أبداً. بعد تحميل
 * الكتاب تختفي أيقونة الرابط (الكتاب أصبح محلياً).
 *
 * الكتب المدمجة كتالوج بيانات فقط — ملفات PDF تُحمَّل عند الطلب من
 * مصدرها العام (archive.org) وتُحفظ على جهاز المستخدم. كتابان صغيران
 * فقط يأتيان منزَّلَين مع التطبيق (الأربعون النووية + متن كتاب التوحيد).
 * كتب المستخدم تُحفظ على جهازه فقط («خاص بك»). */
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Search, Plus, Eye, EyeOff, X, Maximize, Minimize, ArrowRight, Download, Share2, Sparkles, BookMarked, FileText, ImagePlus, ListPlus, Clock, Folder, FolderPlus, ShoppingBag, CheckSquare, Square, ChevronLeft, DownloadCloud, ExternalLink, Upload } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts, useSettings } from '../lib/hooks';
import { navigate, goBack } from '../lib/router';
import { useEscape } from '../lib/escape';
import { enterFullscreen, exitFullscreen } from '../lib/fullscreen';
import EmptyState from '../components/EmptyState';
import ViewModeSwitch from '../components/ViewModeSwitch';
import { getViewMode, viewModeClass } from '../lib/view-modes';
import ShareDialog, { ShareStatusBadge } from '../components/ShareDialog';
import PdfReader from '../components/PdfReader';
import { driveMapFromManifest, applyDriveMap, isOwnerAccount, getAccountEmail } from '../lib/drive-books';
import driveBooksConfig from '../lib/drive-books.json';
import { loadProfile } from '../lib/account';
import {
    validateBooksCatalog,
    bookById,
    totalSizeMB,
    formatSizeMB,
    bookDownloadState,
    downloadedFileCount,
    bookLocalUrl,
    userBookCoverUrl,
    mergeUserBooks,
    searchBooks,
    folderById,
    booksInFolder,
    booksByAuthor,
    isMetadataOnly,
    folderDownloadList,
} from '../lib/books';
import { bookFolders } from '../lib/custom-content';
import { bookKey, bookFolderKey, isBookHidden, isFolderHidden, visibleBooks as visibleBooksOnly } from '../lib/hidden';

const EMPTY_FORM = { name: '', author: '', description: '', source: '', toc: [], folderId: 'my-books' };
const EMPTY_TOC_ROW = { title: '', page: '' };

const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

/* Hash path of a folder/author scope — used for breadcrumbs and back. */
function folderPath(folderId, subfolderId, authorId) {
    let p = '/books/f/' + encodeURIComponent(folderId || '');
    if (subfolderId) p += '/s/' + encodeURIComponent(subfolderId);
    if (authorId) p += '/a/' + encodeURIComponent(authorId);
    return p;
}

function BookCover({ book, size = 'md' }) {
    if (book._custom && book.coverFile) {
        return <img className={`book-cover-img book-cover-${size}`} src={userBookCoverUrl(book.coverFile)} alt={book.title} />;
    }
    const initial = (book.title || '؟').trim().charAt(0);
    return (
        <div className={`book-cover book-cover-${size}`}>
            <span className="book-cover-frame" />
            <span className="book-cover-initial">{initial}</span>
            <span className="book-cover-title">{book.title}</span>
            <span className="book-cover-author">{book.author || ''}</span>
        </div>
    );
}

export default function BooksPage({ bookId, folderId, subfolderId, authorId }) {
    const { settings } = useSettings();
    const viewMode = getViewMode(settings, 'books');
    const { toast } = useToasts();
    const [catalog, setCatalog] = useState(null);
    const [folders, setFolders] = useState([]);
    const [customItems, setCustomItems] = useState([]);
    const [localMap, setLocalMap] = useState({});
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('');
    const [form, setForm] = useState(EMPTY_FORM);
    const [tocRows, setTocRows] = useState([EMPTY_TOC_ROW]);
    const [pdfPick, setPdfPick] = useState(null);
    const [coverPick, setCoverPick] = useState(null);
    const [saving, setSaving] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [downloading, setDownloading] = useState(null); /* { bookId, done, total, file, received, totalBytes, bookIndex, bookTotal } */
    const [shareItem, setShareItem] = useState(null);
    /* Rukn 1.1.16: Drive-backed books — the public manifest of books the
     * owner uploaded to his Drive (bundled file id, or '' until the
     * owner's first upload ships in a release). */
    const [driveManifest, setDriveManifest] = useState(null);
    const [driveLoaded, setDriveLoaded] = useState(false);
    const [driveUploading, setDriveUploading] = useState(null); /* bookId while its file uploads to Drive */

    /* Rukn 1.1.16: Esc closes the share dialog, then leaves the reader. */
    useEscape(() => {
        if (shareItem) { setShareItem(null); return; }
        if (bookId) goBack();
    });
    const [activeFileIdx, setActiveFileIdx] = useState(0);
    const [selected, setSelected] = useState(new Set());
    const [newFolderName, setNewFolderName] = useState('');
    const [creatingFolder, setCreatingFolder] = useState(false);
    /* Rukn 1.1.10 NO-DELETE RULE: hidden books/folders (nothing is
     * deleted — hidden items appear in «كتب مخفية» and can be restored). */
    const [hiddenState, setHiddenState] = useState({ books: [], bookFolders: [], courses: [] });
    const [showHidden, setShowHidden] = useState(false);

    const load = async () => {
        const [data, customs, state, hidden, manifest] = await Promise.all([
            bridge.data('books').catch(() => null),
            bridge.customContent.list().catch(() => []),
            bridge.books.state().catch(() => ({})),
            bridge.hidden.get().catch(() => ({ books: [], bookFolders: [], courses: [] })),
            bridge.drive.manifest((driveBooksConfig && driveBooksConfig.manifestFileId) || '').catch(() => null),
        ]);
        const v = data ? validateBooksCatalog(data) : { books: [], folders: [] };
        setCatalog(v.books);
        setFolders(v.folders);
        setCustomItems(Array.isArray(customs) ? customs : []);
        setLocalMap(state || {});
        setHiddenState(hidden);
        setDriveManifest(manifest);
        setDriveLoaded(true);
        setLoading(false);
    };
    useEffect(() => {
        /* Copy the small pre-downloaded seed books once, then load. */
        bridge.books.seed().catch(() => []).then(() => load());
    }, []);

    useEffect(() => {
        const off = bridge.books.onDownloadProgress((p) => {
            setDownloading(p);
            if (p.done >= p.total && (p.bookIndex === undefined || p.bookIndex + 1 >= (p.bookTotal || 1))) {
                setTimeout(() => { setDownloading(null); load(); }, 600);
            }
        });
        return off;
    }, []);

    const books = useMemo(() => (catalog ? mergeUserBooks(catalog, customItems) : null), [catalog, customItems]);
    /* Rukn 1.1.16: Drive map (bookId → owner's public Drive file) +
     * owner gating. The map is applied to the catalog so Drive books
     * show their Drive file as a downloadable file; the upload icon
     * shows only for the owner (signed-in email === manifest owner,
     * or any signed-in user before the first upload — first upload wins). */
    const driveMap = useMemo(() => driveMapFromManifest(driveManifest), [driveManifest]);
    const booksWithDrive = useMemo(() => (books ? applyDriveMap(books, driveMap) : null), [books, driveMap]);
    const accountEmail = useMemo(() => getAccountEmail(loadProfile()), []);
    const isOwner = driveLoaded && accountEmail ? (!driveManifest || isOwnerAccount(accountEmail, driveManifest.ownerEmail)) : false;
    /* Visible books = all minus hidden (hidden ones live in «كتب مخفية»). */
    const visibleBooks = useMemo(() => visibleBooksOnly(hiddenState, booksWithDrive || []), [booksWithDrive, hiddenState]);
    const hiddenBooksList = useMemo(() => (booksWithDrive || []).filter((b) => isBookHidden(hiddenState, b)), [booksWithDrive, hiddenState]);
    /* Folder counts recomputed from visible books only. */
    const displayFolders = useMemo(() => {
        if (!folders.length) return folders;
        const countIn = (folderId, subfolderId, authorId) => visibleBooks.filter((b) =>
            b.folderId === folderId && (!subfolderId || b.subfolderId === subfolderId) && (!authorId || b.authorId === authorId)).length;
        return folders.map((f) => ({
            ...f,
            bookCount: countIn(f.id, '', ''),
            authors: (f.authors || []).map((a) => ({ ...a, bookCount: countIn(f.id, '', a.id) })),
            subfolders: (f.subfolders || []).map((s) => ({
                ...s,
                bookCount: countIn(f.id, s.id, ''),
                authors: (s.authors || []).map((a) => ({ ...a, bookCount: countIn(f.id, s.id, a.id) })),
            })),
        }));
    }, [folders, visibleBooks]);
    const userFolders = useMemo(() => bookFolders(customItems), [customItems]);
    const visibleUserFolders = useMemo(() => userFolders.filter((f) => !isFolderHidden(hiddenState, f)), [userFolders, hiddenState]);
    const hiddenUserFolders = useMemo(() => userFolders.filter((f) => isFolderHidden(hiddenState, f)), [userFolders, hiddenState]);
    const myBooks = useMemo(() => visibleBooks.filter((b) => b._custom), [visibleBooks]);
    const myCount = myBooks.length;
    const book = useMemo(() => (bookId && booksWithDrive ? bookById(booksWithDrive, bookId) : null), [bookId, booksWithDrive]);
    const filtered = useMemo(() => searchBooks(visibleBooks, filter), [visibleBooks, filter]);

    /* --- current scope (folder / subfolder / author / my-books) --- */
    const isMyBooks = folderId === 'my-books';
    const scope = useMemo(() => {
        if (!folderId) return { folder: null, subfolder: null };
        if (isMyBooks) return { folder: { id: 'my-books', title: 'كتبي', description: 'كتبك ومجلداتك الخاصة — تُحفظ على جهازك فقط', authors: [], subfolders: [] }, subfolder: null };
        return folderById(displayFolders, subfolderId || folderId);
    }, [displayFolders, folderId, subfolderId, isMyBooks]);
    const currentFolder = scope.folder;
    const currentSubfolder = scope.subfolder;
    const currentAuthors = useMemo(() => {
        if (!currentFolder) return [];
        if (isMyBooks) return visibleUserFolders.map((f) => ({ id: f.id, name: f.name, bookCount: myBooks.filter((b) => b.folderId === f.id).length, _customId: f.id, _isUserFolder: true }));
        if (currentSubfolder) return currentSubfolder.authors;
        return currentFolder.authors;
    }, [currentFolder, currentSubfolder, isMyBooks, visibleUserFolders, myBooks]);
    const currentBooks = useMemo(() => {
        if (!visibleBooks) return [];
        if (authorId) {
            if (isMyBooks) return myBooks.filter((b) => b.folderId === authorId);
            return booksByAuthor(visibleBooks, authorId);
        }
        if (!folderId) return [];
        if (isMyBooks) {
            const known = new Set(visibleUserFolders.map((f) => f.id));
            return myBooks.filter((b) => b.folderId === 'my-books' || !known.has(b.folderId));
        }
        return booksInFolder(visibleBooks, folderId, subfolderId || '');
    }, [visibleBooks, folderId, subfolderId, authorId, isMyBooks, visibleUserFolders, myBooks]);
    const currentAuthorName = useMemo(() => {
        if (!authorId) return '';
        if (isMyBooks) return (userFolders.find((f) => f.id === authorId) || {}).name || '';
        const all = [...(currentFolder ? currentFolder.authors : []), ...((currentSubfolder || {}).authors || [])];
        return (all.find((a) => a.id === authorId) || {}).name || '';
    }, [authorId, isMyBooks, userFolders, currentFolder, currentSubfolder]);

    /* folder download list for the current scope (author view / folder view) */
    const scopeDownloadable = useMemo(() => {
        if (!visibleBooks) return [];
        if (authorId) return currentBooks.filter((b) => !isMetadataOnly(b));
        if (isMyBooks) return [];
        return folderDownloadList(visibleBooks, folderId, subfolderId || '');
    }, [visibleBooks, authorId, currentBooks, isMyBooks, folderId, subfolderId]);

    const toggleFullscreen = async () => {
        if (isFullscreen) { await exitFullscreen(); setIsFullscreen(false); }
        else { const ok = await enterFullscreen(); if (ok) setIsFullscreen(true); }
    };
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && isFullscreen) exitFullscreen().then(() => setIsFullscreen(false)); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isFullscreen]);

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    const pickPdf = async () => {
        const res = await bridge.books.pickPdf().catch(() => null);
        if (res && !res.canceled && res.file) setPdfPick(res.file);
    };
    const pickCover = async () => {
        const res = await bridge.books.pickCover().catch(() => null);
        if (res && !res.canceled && res.file) setCoverPick(res.file);
    };

    const submit = async () => {
        if (!form.name.trim()) { toast('اكتب اسم الكتاب أولاً', 'err'); return; }
        if (!pdfPick) { toast('أرفق ملف الكتاب (PDF) أولاً', 'err'); return; }
        const toc = tocRows
            .map((r) => ({ title: String(r.title || '').trim(), page: Math.floor(Number(r.page)) }))
            .filter((r) => r.title && Number.isFinite(r.page) && r.page >= 1);
        setSaving(true);
        try {
            await bridge.books.add({ ...form, toc, pdfPath: pdfPick, coverPath: coverPick || '' });
            toast('تمت إضافة الكتاب');
            setForm({ ...EMPTY_FORM, folderId: form.folderId });
            setTocRows([EMPTY_TOC_ROW]);
            setPdfPick(null);
            setCoverPick(null);
            await load();
        } catch (e) {
            toast(e.message || 'تعذر إضافة الكتاب', 'err');
        } finally {
            setSaving(false);
        }
    };

    const createFolder = async () => {
        if (!newFolderName.trim()) { toast('اكتب اسم المجلد أولاً', 'err'); return; }
        setCreatingFolder(true);
        try {
            await bridge.customContent.add({ type: 'book-folder', name: newFolderName.trim() });
            toast('تم إنشاء المجلد');
            setNewFolderName('');
            await load();
        } catch (e) {
            toast(e.message || 'تعذر إنشاء المجلد', 'err');
        } finally {
            setCreatingFolder(false);
        }
    };

    /* Rukn 1.1.10 NO-DELETE RULE: hide instead of delete — the book /
     * folder stays on disk / in its data file; unhiding restores it. */
    const hideBook = async (b) => {
        try {
            const next = await bridge.hidden.hide('books', bookKey(b));
            setHiddenState(next);
            toast('تم إخفاء الكتاب — تجده في «كتب مخفية»');
        } catch { toast('تعذّر الإخفاء', 'err'); }
    };
    const unhideBook = async (b) => {
        try {
            const next = await bridge.hidden.unhide('books', bookKey(b));
            setHiddenState(next);
            toast('تمت إعادة إظهار الكتاب');
        } catch { toast('تعذّر الإظهار', 'err'); }
    };
    const hideUserFolder = async (f) => {
        try {
            const next = await bridge.hidden.hide('bookFolders', bookFolderKey(f));
            setHiddenState(next);
            toast('تم إخفاء المجلد — تجده في «كتب مخفية»');
        } catch { toast('تعذّر الإخفاء', 'err'); }
    };
    const unhideUserFolder = async (f) => {
        try {
            const next = await bridge.hidden.unhide('bookFolders', bookFolderKey(f));
            setHiddenState(next);
            toast('تمت إعادة إظهار المجلد');
        } catch { toast('تعذّر الإظهار', 'err'); }
    };

    /* Rukn 1.1.16: owner upload — pick the book file, upload it to the
     * owner's public Drive, and list it in the manifest so everyone can
     * download it. The card then shows the book as available and the
     * upload icon disappears. */
    const uploadBookToDrive = async (b) => {
        if (!isOwner) { toast('رفع الكتب متاح لحساب المالك فقط', 'err'); return; }
        try {
            const picked = await bridge.drive.pickFile().catch(() => null);
            if (!picked) return; /* user cancelled the picker */
            setDriveUploading(b.id);
            const res = await bridge.drive.uploadBook({ bookId: b.id, title: b.title, filePath: picked });
            if (res && res.ok) {
                toast('تم الرفع إلى Drive — الكتاب متاح للجميع الآن');
                await load();
            } else {
                toast('تعذّر الرفع إلى Drive — تحقق من الاتصال وحساب Drive', 'err');
            }
        } catch (e) {
            toast('تعذّر الرفع إلى Drive — تحقق من الاتصال وحساب Drive', 'err');
        } finally {
            setDriveUploading(null);
        }
    };

    const downloadBook = async (b) => {
        /* Rukn 1.1.16: Drive-backed books download from the owner's
         * public Drive link (no Drive account needed on this side). */
        const driveEntry = driveMap[b.id];
        if (driveEntry) {
            try {
                setDownloading({ bookId: b.id, done: 0, total: 1, file: driveEntry.fileName, received: 0, totalBytes: null });
                await bridge.drive.downloadBook({ bookId: b.id, driveFileId: driveEntry.driveFileId, fileName: driveEntry.fileName });
                toast('تم تحميل الكتاب — يمكنك قراءته دون اتصال');
                await load();
            } catch (e) {
                setDownloading(null);
                toast('تعذر تحميل الكتاب من Drive — تحقق من الاتصال', 'err');
            }
            return;
        }
        try {
            setDownloading({ bookId: b.id, done: 0, total: b.files.length, file: '', received: 0, totalBytes: null });
            const res = await bridge.books.download({ id: b.id, files: b.files });
            if (res && res.failed && res.failed.length) toast('تعذر تحميل بعض الملفات — تحقق من الاتصال', 'err');
            else toast('تم تحميل الكتاب — يمكنك قراءته دون اتصال');
            await load();
        } catch (e) {
            setDownloading(null);
            toast(e.message === 'offline' ? 'لا يوجد اتصال بالإنترنت' : 'تعذر تحميل الكتاب', 'err');
        }
    };

    /* Download a list of books in order (folder download / multi-select). */
    const downloadMany = async (list, label) => {
        const items = (list || []).filter((b) => !isMetadataOnly(b) || driveMap[b.id]);
        if (!items.length) { toast('لا توجد كتب قابلة للتحميل هنا', 'err'); return; }
        /* Rukn 1.1.16: Drive-backed books go through the Drive channel
         * (public link + file validation); the rest use the bulk channel. */
        const driveItems = items.filter((b) => driveMap[b.id]);
        const archiveItems = items.filter((b) => !driveMap[b.id]);
        try {
            for (let i = 0; i < driveItems.length; i++) {
                const b = driveItems[i];
                const entry = driveMap[b.id];
                setDownloading({ bookId: b.id, done: 0, total: 1, file: entry.fileName, received: 0, totalBytes: null, bookIndex: i, bookTotal: items.length });
                await bridge.drive.downloadBook({ bookId: b.id, driveFileId: entry.driveFileId, fileName: entry.fileName });
            }
            if (archiveItems.length) {
                setDownloading({ bookId: archiveItems[0].id, done: 0, total: archiveItems[0].files.length, file: '', received: 0, totalBytes: null, bookIndex: driveItems.length, bookTotal: items.length });
                const res = await bridge.books.downloadMany(archiveItems.map((b) => ({ id: b.id, files: b.files })));
                const failed = (res || []).filter((r) => r.failed && r.failed.length).length;
                if (failed) toast(`تم تحميل ${arabicNum(items.length - failed)} من ${arabicNum(items.length)} كتابًا — تحقق من الاتصال للباقي`, 'err');
                else toast(`تم تحميل ${arabicNum(items.length)} كتابًا — ${label}`);
            } else {
                toast(`تم تحميل ${arabicNum(items.length)} كتابًا — ${label}`);
            }
            await load();
        } catch (e) {
            setDownloading(null);
            toast(e.message === 'offline' ? 'لا يوجد اتصال بالإنترنت' : 'تعذر تحميل الكتب', 'err');
        }
    };

    const onShared = async (updated) => {
        await bridge.customContent.update(updated.id, {
            shareStatus: updated.shareStatus,
            shareIssueUrl: updated.shareIssueUrl,
            shareIssueNumber: updated.shareIssueNumber,
        }).catch(() => {});
        setShareItem(null);
        await load();
    };

    const toggleSelect = (id) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };
    const selectedBooks = useMemo(() => currentBooks.filter((b) => selected.has(b.id)), [currentBooks, selected]);
    const downloadSelected = () => downloadMany(selectedBooks, 'المحدد');
    const selectAllScope = () => setSelected(new Set(currentBooks.filter((b) => !isMetadataOnly(b) || driveMap[b.id]).map((b) => b.id)));

    const buyBook = (b) => {
        if (b.buyUrl) bridge.openExternal(b.buyUrl).catch(() => {});
    };

    if (loading || !books) {
        return <div className="loading-block"><div className="spinner" /><span>جارٍ تحميل الكتب…</span></div>;
    }

    /* ---------- reader view ---------- */
    if (bookId) {
        if (!book) {
            return (
                <div className="page">
                    <EmptyState title="الكتاب غير موجود" desc="ربما أُخفي من المكتبة — تجده في «كتب مخفية»" />
                    <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
                        <button className="btn btn-gold" onClick={() => navigate('/books')}>العودة إلى الكتب</button>
                    </div>
                </div>
            );
        }
        const state = book._custom ? 'downloaded' : bookDownloadState(book, localMap, driveMap);
        /* Rukn 1.1.16: a Drive-backed book has no catalog files — its
         * file is the owner's Drive file (driveFile from applyDriveMap);
         * it downloads into the same downloads dir, so the local URL
         * and the reader work unchanged. */
        const driveFile = book.driveFile || null;
        const file = book._custom
            ? { name: book.localFile.split('/').pop(), url: userBookCoverUrl(book.localFile) }
            : driveFile && !book.files.length
                ? { name: driveFile.fileName, url: '', _drive: true }
                : book.files[Math.min(activeFileIdx, book.files.length - 1)];
        const bookSizeMB = driveFile ? (Number(driveFile.sizeMB) || 0) : totalSizeMB(book);
        /* Rukn 1.1.16: Drive uploads may be ePub — PdfReader cannot open
         * them; they open in the device's ePub reader instead. */
        const isEpub = String(file && file.name || '').toLowerCase().endsWith('.epub');
        const fileUrl = book._custom ? userBookCoverUrl(book.localFile) : bookLocalUrl(book.id, file.name);
        const docId = book._custom ? 'book:custom:' + book._customId : 'book:' + book.id + ':' + file.name;
        const manualToc = book._custom
            ? (customItems.find((x) => x.id === book._customId)?.toc || [])
            : ((book.files[Math.min(activeFileIdx, book.files.length - 1)] || {}).toc || []);
        const isDl = downloading && downloading.bookId === book.id;
        const backPath = book._custom
            ? folderPath('my-books', '', book.folderId && book.folderId !== 'my-books' ? book.folderId : '')
            : folderPath(book.folderId, book.subfolderId, book.authorId);
        return (
            <div className={`page${isFullscreen ? ' reader-fullscreen-page' : ''}`}>
                {isFullscreen ? (
                    <div className="reader-fs-bar">
                        <span className="reader-fs-title">{book.title}</span>
                        <button className="btn btn-ghost btn-sm reader-fs-exit" onClick={toggleFullscreen}><Minimize size={15} /> خروج من ملء الشاشة</button>
                    </div>
                ) : (
                    <div className="page-header page-header-premium">
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => navigate(backPath)}><ArrowRight size={15} /> {book._custom ? 'كتبي' : (book.folderTitle || 'كل الكتب')}</button>
                            <span style={{ flex: 1 }} />
                            {book._custom ? (
                                <>
                                    <ShareStatusBadge status={book.shareStatus} />
                                    <button className="btn btn-ghost btn-sm" onClick={() => setShareItem(customItems.find((x) => x.id === book._customId))}><Share2 size={13} /> مشاركة</button>
                                    <button className="btn btn-ghost btn-sm" onClick={() => { hideBook(book); navigate(backPath); }}><EyeOff size={13} /> إخفاء</button>
                                </>
                            ) : null}
                            <button className="btn btn-gold btn-sm" onClick={toggleFullscreen} disabled={state !== 'downloaded'}><Maximize size={15} /> قراءة بملء الشاشة</button>
                        </div>
                        <h1 className="page-title" style={{ marginTop: 12 }}><BookOpen size={24} color="var(--accent)" /> {book.title}</h1>
                        <p className="page-sub">{book.author}{book.description ? ` — ${book.description}` : ''}</p>
                        {book._custom ? <span className="badge badge-custom"><Sparkles size={11} /> من إضافاتك</span> : null}
                    </div>
                )}

                {!book._custom && book.files.length > 1 ? (
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                        {book.files.map((f, i) => (
                            <button key={f.name} className={`btn btn-sm ${i === activeFileIdx ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setActiveFileIdx(i)}>
                                {f.label || ('الجزء ' + (i + 1))}
                            </button>
                        ))}
                    </div>
                ) : null}

                {state === 'downloaded' ? (
                    isEpub ? (
                        <div className="card" style={{ padding: 24, textAlign: 'center' }}>
                            <BookOpen size={36} color="var(--gold)" />
                            <h2 style={{ fontSize: 18, fontWeight: 800, margin: '12px 0 6px' }}>هذا الكتاب بصيغة ePub</h2>
                            <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                                الكتاب منزّل على جهازك — افتحه في قارئ ePub (مثل Calibre أو أي قارئ على جهازك).
                            </p>
                            <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
                                <button className="btn btn-gold" onClick={async () => {
                                    const res = await bridge.drive.openDownloaded({ bookId: book.id, fileName: file.name }).catch(() => null);
                                    if (!res || !res.ok) toast('تعذّر فتح الكتاب — جرّب فتحه من مجلد التنزيلات', 'err');
                                }}><BookOpen size={15} /> فتح الكتاب</button>
                            </div>
                        </div>
                    ) : (
                        <PdfReader key={fileUrl} fileUrl={fileUrl} docId={docId} manualToc={manualToc} title={book.title} />
                    )
                ) : (
                    <div className="card" style={{ padding: 24, textAlign: 'center' }}>
                        <FileText size={36} color="var(--gold)" />
                        <h2 style={{ fontSize: 18, fontWeight: 800, margin: '12px 0 6px' }}>هذا الكتاب غير منزّل بعد</h2>
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                            {bookSizeMB > 0 ? `حجم الكتاب ${formatSizeMB(bookSizeMB)} — ` : ''}حمّله مرة واحدة ليبقى على جهازك وتقرأه دون اتصال.
                            {state === 'partial' ? ` (منزّل منه ${arabicNum(downloadedFileCount(book, localMap))} من ${arabicNum(book.files.length)} ملفات)` : ''}
                        </p>
                        {isDl ? (
                            <div style={{ maxWidth: 420, margin: '14px auto 0' }}>
                                <div className="adhkar-cat-grad-bar" style={{ height: 8 }}><span style={{ width: (downloading.totalBytes ? Math.round((downloading.received / downloading.totalBytes) * 100) : Math.round((downloading.done / downloading.total) * 100)) + '%' }} /></div>
                                <p className="text-muted" style={{ fontSize: 12, marginTop: 6 }}>جارٍ التحميل… {downloading.file || ''}</p>
                            </div>
                        ) : (
                            <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
                                <button className="btn btn-gold" onClick={() => downloadBook(book)}><Download size={15} /> تحميل الكتاب{bookSizeMB > 0 ? ` (${formatSizeMB(bookSizeMB)})` : ''}</button>
                            </div>
                        )}
                    </div>
                )}
                <ShareDialog open={!!shareItem} kind="book" item={shareItem} onClose={() => setShareItem(null)} onShared={onShared} />
            </div>
        );
    }

    /* ---------- search results (flat, across all folders) ---------- */
    if (filter.trim()) {
        return (
            <div className="page">
                <div className="page-header page-header-premium">
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/books')}><ArrowRight size={15} /> كل الكتب</button>
                        <span style={{ flex: 1 }} />
                    </div>
                    <h1 className="page-title" style={{ marginTop: 12 }}><Search size={24} color="var(--accent)" /> نتائج البحث</h1>
                    <p className="page-sub">«{filter.trim()}» — {arabicNum(filtered.length)} نتيجة</p>
                </div>
                <div className="row" style={{ gap: 10, marginBottom: 16 }}>
                    <div className="search-box grow">
                        <Search size={16} />
                        <input className="input" placeholder="ابحث في الكتب… (مثال: رياض الصالحين، البخاري)" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus />
                    </div>
                </div>
                {filtered.length === 0 ? (
                    <EmptyState title="لا نتائج" desc="جرّب كلمة أخرى" />
                ) : (
                    <>
                    {/* Rukn 1.1.18: view mode (grid / list / compact), saved per section. */}
                    <div className="row mb-16" style={{ gap: 8, alignItems: 'center' }}>
                        <span className="text-muted" style={{ fontSize: 12.5, fontWeight: 700 }}>طريقة العرض:</span>
                        <ViewModeSwitch section="books" />
                    </div>
                    <div className={`books-grid ${viewModeClass(viewMode)}`}>
                        {filtered.map((b) => <BookCard key={b.id} book={b} localMap={localMap} downloading={downloading} onDownload={downloadBook} onHide={hideBook} onShare={(item) => setShareItem(item)} onBuy={buyBook} customItems={customItems} showFolder driveMap={driveMap} isOwner={isOwner} onDriveUpload={uploadBookToDrive} driveUploading={driveUploading} />)}
                    </div>
                    </>
                )}
            </div>
        );
    }

    /* ---------- root: top folders ---------- */
    if (!folderId) {
        return (
            <div className="page">
                <div className="page-header page-header-premium">
                    <h1 className="page-title"><BookMarked size={24} color="var(--accent)" /> الكتب</h1>
                    <p className="page-sub">مكتبة مرتبة في مجلدات — كل كتاب داخل مجلد مؤلفه. حمّل الكتاب مرة واحدة واقرأه دون اتصال، وأضف كتبك الخاصة</p>
                </div>

                <div className="adhkar-hero">
                    <div className="adhkar-hero-stat">
                        <span className="adhkar-hero-num">{arabicNum(visibleBooks.length)}</span>
                        <span className="adhkar-hero-label">كتاب في المكتبة</span>
                    </div>
                    <div className="adhkar-hero-stat">
                        <span className="adhkar-hero-num">{arabicNum(myCount)}</span>
                        <span className="adhkar-hero-label">كتاب أضفته</span>
                    </div>
                    <div className="adhkar-hero-verse ayah-font">﴿ اقْرَأْ بِاسْمِ رَبِّكَ الَّذِي خَلَقَ ﴾</div>
                </div>

                <div className="row" style={{ gap: 10, marginBottom: 16 }}>
                    <div className="search-box grow">
                        <Search size={16} />
                        <input className="input" placeholder="ابحث في الكتب… (مثال: رياض الصالحين، البخاري)" value={filter} onChange={(e) => setFilter(e.target.value)} />
                    </div>
                </div>

                {/* Rukn 1.1.10 NO-DELETE RULE: hidden books + folders, restorable. */}
                {hiddenBooksList.length > 0 || hiddenUserFolders.length > 0 ? (
                    <div className="card" style={{ marginBottom: 16 }}>
                        <button className="btn btn-ghost" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => setShowHidden(!showHidden)}>
                            <span><EyeOff size={15} color="var(--gold)" /> كتب مخفية ({arabicNum(hiddenBooksList.length + hiddenUserFolders.length)})</span>
                            <ChevronLeft size={15} style={{ transform: showHidden ? 'rotate(-90deg)' : 'none', transition: 'transform .15s' }} />
                        </button>
                        {showHidden ? (
                            <div style={{ marginTop: 8 }}>
                                {hiddenBooksList.map((b) => (
                                    <div key={b.id} className="row" style={{ gap: 8, alignItems: 'center', padding: '8px 4px', borderTop: '1px solid var(--border)' }}>
                                        <EyeOff size={14} color="var(--text-muted)" />
                                        <div className="grow" style={{ minWidth: 0 }}>
                                            <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.title}</div>
                                            <div className="text-muted" style={{ fontSize: 12 }}>{b.author}</div>
                                        </div>
                                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/books/' + encodeURIComponent(b.id))}><BookOpen size={13} /> فتح</button>
                                        <button className="btn btn-gold btn-sm" onClick={() => unhideBook(b)}><Eye size={13} /> إظهار</button>
                                    </div>
                                ))}
                                {hiddenUserFolders.map((f) => (
                                    <div key={f.id} className="row" style={{ gap: 8, alignItems: 'center', padding: '8px 4px', borderTop: '1px solid var(--border)' }}>
                                        <EyeOff size={14} color="var(--text-muted)" />
                                        <div className="grow" style={{ minWidth: 0 }}>
                                            <div style={{ fontWeight: 700, fontSize: 13 }}>مجلد: {f.name}</div>
                                            <div className="text-muted" style={{ fontSize: 12 }}>مجلد من مجلداتك</div>
                                        </div>
                                        <button className="btn btn-gold btn-sm" onClick={() => unhideUserFolder(f)}><Eye size={13} /> إظهار</button>
                                    </div>
                                ))}
                            </div>
                        ) : null}
                    </div>
                ) : null}

                <h2 style={{ fontSize: 17, fontWeight: 800, margin: '4px 0 10px' }}>المجلدات</h2>
                <div className="books-folders-grid">
                    {displayFolders.map((f) => (
                        <button key={f.id} className="books-folder-card" onClick={() => navigate(folderPath(f.id, '', ''))}>
                            <span className="books-folder-icon"><Folder size={34} /></span>
                            <span className="books-folder-title">{f.title}</span>
                            <span className="books-folder-meta">{arabicNum(f.bookCount)} كتابًا · {arabicNum(f.authors.length + f.subfolders.reduce((n, s) => n + s.authors.length, 0))} مؤلفًا</span>
                            {f.description ? <span className="books-folder-desc">{f.description}</span> : null}
                        </button>
                    ))}
                    <button className="books-folder-card" onClick={() => navigate(folderPath('my-books', '', ''))}>
                        <span className="books-folder-icon"><Folder size={34} /></span>
                        <span className="books-folder-title">كتبي</span>
                        <span className="books-folder-meta">{arabicNum(myCount)} كتابًا · {arabicNum(userFolders.length)} مجلدًا</span>
                        <span className="books-folder-desc">كتبك ومجلداتك الخاصة — تُحفظ على جهازك فقط</span>
                    </button>
                </div>

                <AddBookForm
                    form={form} set={set} tocRows={tocRows} setTocRows={setTocRows}
                    pdfPick={pdfPick} coverPick={coverPick} pickPdf={pickPdf} pickCover={pickCover}
                    saving={saving} submit={submit} userFolders={userFolders}
                />
                <ShareDialog open={!!shareItem} kind="book" item={shareItem} onClose={() => setShareItem(null)} onShared={onShared} />
            </div>
        );
    }

    /* ---------- folder / author view ---------- */
    if (!currentFolder) {
        return (
            <div className="page">
                <EmptyState title="المجلد غير موجود" desc="ربما أُخفي — عد إلى تب الكتب" />
                <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
                    <button className="btn btn-gold" onClick={() => navigate('/books')}>العودة إلى الكتب</button>
                </div>
            </div>
        );
    }

    const crumbs = [{ label: 'الكتب', path: '/books' }];
    crumbs.push({ label: currentFolder.title, path: folderPath(currentFolder.id, '', '') });
    if (currentSubfolder) crumbs.push({ label: currentSubfolder.title, path: folderPath(currentFolder.id, currentSubfolder.id, '') });
    if (authorId) crumbs.push({ label: currentAuthorName, path: folderPath(currentFolder.id, currentSubfolder ? currentSubfolder.id : '', authorId) });
    const title = authorId ? currentAuthorName : (currentSubfolder ? currentSubfolder.title : currentFolder.title);
    const sub = authorId
        ? `${arabicNum(currentBooks.length)} كتابًا — ${currentFolder.title}`
        : (currentSubfolder ? currentSubfolder.description : currentFolder.description) || '';
    const showAuthorGrid = !authorId;
    const folderDlCount = scopeDownloadable.length;
    const folderDlSize = scopeDownloadable.reduce((s, b) => s + totalSizeMB(b), 0);
    /* Rukn 1.1.12: footer stats — fill the void below the grids. */
    const downloadedBooks = currentBooks.filter((b) => bookDownloadState(b, localMap, driveMap) === 'downloaded');
    const downloadedSize = downloadedBooks.reduce((s, b) => s + (b.driveFile ? (Number(b.driveFile.sizeMB) || 0) : totalSizeMB(b)), 0);
    const metaOnlyCount = currentBooks.filter((b) => isMetadataOnly(b) && !driveMap[b.id]).length;

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                    {crumbs.map((c, i) => (
                        <span key={i} className="row" style={{ gap: 4, alignItems: 'center' }}>
                            {i > 0 ? <ChevronLeft size={14} color="var(--text-muted)" /> : null}
                            <button className="btn btn-ghost btn-sm" onClick={() => navigate(c.path)}>{c.label}</button>
                        </span>
                    ))}
                    <span style={{ flex: 1 }} />
                    {!isMyBooks && folderDlCount > 0 ? (
                        <button className="btn btn-gold btn-sm" onClick={() => downloadMany(scopeDownloadable, authorId ? 'المؤلف' : 'المجلد')} disabled={!!downloading}>
                            <DownloadCloud size={14} /> {authorId ? 'تحميل كتب المؤلف' : 'تحميل المجلد كاملًا'} ({arabicNum(folderDlCount)} · {formatSizeMB(folderDlSize)})
                        </button>
                    ) : null}
                </div>
                <h1 className="page-title" style={{ marginTop: 12 }}><Folder size={24} color="var(--accent)" /> {title}</h1>
                {sub ? <p className="page-sub">{sub}</p> : null}
            </div>

            <div className="row" style={{ gap: 10, marginBottom: 16 }}>
                <div className="search-box grow">
                    <Search size={16} />
                    <input className="input" placeholder="ابحث في الكتب… (مثال: رياض الصالحين، البخاري)" value={filter} onChange={(e) => setFilter(e.target.value)} />
                </div>
            </div>

            {showAuthorGrid ? (
                <>
                    {!currentSubfolder && (currentFolder.subfolders || []).length ? (
                        <>
                            <h2 style={{ fontSize: 17, fontWeight: 800, margin: '4px 0 10px' }}>المجلدات الفرعية</h2>
                            <div className="books-folders-grid">
                                {(currentFolder.subfolders || []).map((s) => (
                                    <button key={s.id} className="books-folder-card" onClick={() => navigate(folderPath(currentFolder.id, s.id, ''))}>
                                        <span className="books-folder-icon"><Folder size={34} /></span>
                                        <span className="books-folder-title">{s.title}</span>
                                        <span className="books-folder-meta">{arabicNum(s.bookCount)} كتابًا · {arabicNum(s.authors.length)} مؤلفًا</span>
                                        {s.description ? <span className="books-folder-desc">{s.description}</span> : null}
                                    </button>
                                ))}
                            </div>
                        </>
                    ) : null}

                    {isMyBooks ? (
                        <>
                            <h2 style={{ fontSize: 17, fontWeight: 800, margin: '16px 0 10px' }}>مجلداتي</h2>
                            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                                <input className="input grow" placeholder="اسم مجلد جديد (مثال: كتب الفقه)" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') createFolder(); }} />
                                <button className="btn btn-gold" onClick={createFolder} disabled={creatingFolder}><FolderPlus size={15} /> {creatingFolder ? 'جارٍ الإنشاء…' : 'إنشاء مجلد'}</button>
                            </div>
                            {currentAuthors.length === 0 ? (
                                <EmptyState title="لا مجلدات بعد" desc="أنشئ مجلدًا من الأعلى، أو أضف كتابًا وسيظهر هنا" />
                            ) : (
                                <div className="books-folders-grid">
                                    {currentAuthors.map((a) => (
                                        <div key={a.id} className="books-folder-card-wrap">
                                            <button className="books-folder-card" onClick={() => navigate(folderPath('my-books', '', a.id))}>
                                                <span className="books-folder-icon"><Folder size={34} /></span>
                                                <span className="books-folder-title">{a.name}</span>
                                                <span className="books-folder-meta">{arabicNum(a.bookCount)} كتابًا</span>
                                            </button>
                                            <button className="btn btn-ghost btn-sm books-folder-del" onClick={() => hideUserFolder(a)} title="إخفاء المجلد"><EyeOff size={13} /></button>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {currentBooks.length > 0 ? (
                                <>
                                    <h2 style={{ fontSize: 17, fontWeight: 800, margin: '20px 0 10px' }}>كتب بلا مجلد</h2>
                                    <div className="books-grid">
                                        {currentBooks.map((b) => <BookCard key={b.id} book={b} localMap={localMap} downloading={downloading} onDownload={downloadBook} onHide={hideBook} onShare={(item) => setShareItem(item)} onBuy={buyBook} customItems={customItems} driveMap={driveMap} isOwner={isOwner} onDriveUpload={uploadBookToDrive} driveUploading={driveUploading} />)}
                                    </div>
                                </>
                            ) : null}
                        </>
                    ) : (
                        <>
                            <h2 style={{ fontSize: 17, fontWeight: 800, margin: '16px 0 10px' }}>المؤلفون</h2>
                            {currentAuthors.length === 0 ? (
                                <EmptyState title="لا مؤلفين هنا" desc="هذا المجلد فارغ" />
                            ) : (
                                <div className="books-folders-grid">
                                    {currentAuthors.map((a) => (
                                        <button key={a.id} className="books-folder-card" onClick={() => navigate(folderPath(currentFolder.id, currentSubfolder ? currentSubfolder.id : '', a.id))}>
                                            <span className="books-folder-icon"><Folder size={34} /></span>
                                            <span className="books-folder-title">{a.name}</span>
                                            <span className="books-folder-meta">{arabicNum(a.bookCount)} {a.bookCount === 1 ? 'كتاب' : 'كتب'}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </>
            ) : (
                <>
                    {currentBooks.length > 1 && scopeDownloadable.length > 1 ? (
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                            <button className="btn btn-ghost btn-sm" onClick={selectAllScope}><CheckSquare size={14} /> تحديد الكل</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}><Square size={14} /> إلغاء التحديد</button>
                            {selected.size > 0 ? (
                                <button className="btn btn-gold btn-sm" onClick={downloadSelected} disabled={!!downloading}>
                                    <Download size={14} /> تحميل المحدد ({arabicNum(selected.size)})
                                </button>
                            ) : null}
                            {downloading && downloading.bookTotal > 1 ? (
                                <span className="text-muted" style={{ fontSize: 12 }}>جارٍ التحميل… كتاب {arabicNum((downloading.bookIndex || 0) + 1)} من {arabicNum(downloading.bookTotal)}</span>
                            ) : null}
                        </div>
                    ) : null}
                    {currentBooks.length === 0 ? (
                        <EmptyState title="لا كتب هنا بعد" desc="أضف كتبًا إلى هذا المؤلف" />
                    ) : (
                        <div className="books-grid">
                            {currentBooks.map((b) => (
                                <BookCard
                                    key={b.id} book={b} localMap={localMap} driveMap={driveMap} downloading={downloading}
                                    onDownload={downloadBook} onHide={hideBook}
                                    onShare={(item) => setShareItem(item)} onBuy={buyBook}
                                    customItems={customItems}
                                    isOwner={isOwner} onDriveUpload={uploadBookToDrive} driveUploading={driveUploading}
                                    selectable={!isMetadataOnly(b) || driveMap[b.id]}
                                    isSelected={selected.has(b.id)}
                                    onToggleSelect={() => toggleSelect(b.id)}
                                />
                            ))}
                        </div>
                    )}
                </>
            )}

            {currentBooks.length > 0 ? (
                <div className="books-footer card fade-in">
                    <div className="books-footer-stat">
                        <span className="books-footer-num">{arabicNum(currentBooks.length)}</span>
                        <span className="books-footer-label">كتاباً في هذا العرض</span>
                    </div>
                    <div className="books-footer-stat">
                        <span className="books-footer-num">{arabicNum(downloadedBooks.length)}</span>
                        <span className="books-footer-label">منزّلة على جهازك</span>
                    </div>
                    <div className="books-footer-stat">
                        <span className="books-footer-num">{formatSizeMB(downloadedSize)}</span>
                        <span className="books-footer-label">حجم الكتب المنزّلة</span>
                    </div>
                    <div className="books-footer-stat">
                        <span className="books-footer-num">{arabicNum(metaOnlyCount)}</span>
                        <span className="books-footer-label">محمية بحقوق النشر</span>
                    </div>
                </div>
            ) : null}

            {isMyBooks && !authorId ? (
                <AddBookForm
                    form={form} set={set} tocRows={tocRows} setTocRows={setTocRows}
                    pdfPick={pdfPick} coverPick={coverPick} pickPdf={pickPdf} pickCover={pickCover}
                    saving={saving} submit={submit} userFolders={userFolders}
                />
            ) : null}
            <ShareDialog open={!!shareItem} kind="book" item={shareItem} onClose={() => setShareItem(null)} onShared={onShared} />
        </div>
    );
}

/* ---------- one book card (shared by grid / search / my-books) ---------- */
function BookCard({ book: b, localMap, driveMap, downloading, onDownload, onHide, onShare, onBuy, customItems, showFolder, selectable, isSelected, onToggleSelect, isOwner, onDriveUpload, driveUploading }) {
    const state = b._custom ? 'downloaded' : bookDownloadState(b, localMap, driveMap);
    const isDl = downloading && downloading.bookId === b.id;
    /* Rukn 1.1.16: a Drive-backed book (driveFile from applyDriveMap)
     * is downloadable from the owner's public Drive — it is NOT a
     * metadata-only book any more, even though its catalog files are []. */
    const driveBacked = Boolean(b.driveFile);
    const metaOnly = isMetadataOnly(b) && !driveBacked;
    const canOpen = b._custom || state === 'downloaded';
    const openBook = () => { if (canOpen) navigate('/books/' + encodeURIComponent(b.id)); };
    const pages = !b._custom && !driveBacked && b.files[0] && b.files[0].pages ? ` · ${arabicNum(b.files.reduce((s, f) => s + (Number(f.pages) || 0), 0))} صفحة` : '';
    const metaSize = driveBacked
        ? (Number(b.driveFile.sizeMB) > 0 ? ` · ${formatSizeMB(Number(b.driveFile.sizeMB))}` : '')
        : ` · ${formatSizeMB(totalSizeMB(b))}${pages}`;
    return (
        <div className="book-card">
            <button className="book-card-cover" onClick={openBook} disabled={!canOpen}>
                <BookCover book={b} />
            </button>
            {selectable ? (
                <button className="book-card-select" onClick={onToggleSelect} title={isSelected ? 'إلغاء التحديد' : 'تحديد للتحميل'}>
                    {isSelected ? <CheckSquare size={20} color="var(--gold)" /> : <Square size={20} color="var(--text-muted)" />}
                </button>
            ) : null}
            <div className="book-card-body">
                <button className="book-card-title" onClick={openBook} disabled={!canOpen}>{b.title}</button>
                <span className="book-card-author">{b.author}</span>
                <span className="book-card-meta">{b.category}{!metaOnly ? metaSize : ''}</span>
                {showFolder && b.folderTitle ? <span className="book-card-meta">{b.folderTitle}{b.subfolderTitle ? ` ← ${b.subfolderTitle}` : ''}{b.authorName ? ` ← ${b.authorName}` : ''}</span> : null}
                {b._custom ? (
                    <>
                        <span className="book-card-meta">{formatSizeMB(b.fileSize / 1048576)}</span>
                        <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <ShareStatusBadge status={b.shareStatus} />
                            <span style={{ flex: 1 }} />
                            <button className="btn btn-ghost btn-sm" onClick={() => onShare(customItems.find((x) => x.id === b._customId))}><Share2 size={13} /> مشاركة</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => onHide(b)}><EyeOff size={13} /> إخفاء</button>
                        </div>
                    </>
                ) : metaOnly ? (
                    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className="badge badge-muted"><ShoppingBag size={11} /> محمي بحقوق النشر</span>
                        <span style={{ flex: 1 }} />
                        {/* Rukn 1.1.16: the owner uploads the book file
                         * himself to his public Drive — the icon shows
                         * only on his account, and disappears once the
                         * book is uploaded (it then has a file). */}
                        {isOwner ? (
                            <button className="btn btn-gold btn-sm" disabled={driveUploading === b.id} onClick={() => onDriveUpload && onDriveUpload(b)} title="رفع ملف الكتاب إلى Drive (حساب المالك)">
                                <Upload size={14} /> {driveUploading === b.id ? 'جارٍ الرفع…' : 'رفع إلى Drive'}
                            </button>
                        ) : null}
                        {/* Rukn 1.1.12: the buy button is gone — a small gold link
                         * icon opens the same store page. The icon never shows
                         * on a downloaded book (local now, no external link). */}
                        <button className="btn btn-ghost btn-sm book-card-link" onClick={() => onBuy(b)} title="فتح صفحة الكتاب في المتجر"><ExternalLink size={14} /></button>
                    </div>
                ) : state === 'downloaded' ? (
                    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                        <button className="btn btn-gold btn-sm" onClick={openBook}><BookOpen size={13} /> اقرأ الآن</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => onHide(b)}><EyeOff size={13} /> إخفاء</button>
                    </div>
                ) : isDl ? (
                    <div style={{ marginTop: 8 }}>
                        <div className="adhkar-cat-grad-bar" style={{ height: 8 }}><span style={{ width: (downloading.totalBytes ? Math.round((downloading.received / downloading.totalBytes) * 100) : Math.round((downloading.done / downloading.total) * 100)) + '%' }} /></div>
                        <span className="text-muted" style={{ fontSize: 12 }}>جارٍ التحميل… {downloading.file || ''}</span>
                    </div>
                ) : (
                    <button className="btn btn-gold btn-sm" style={{ marginTop: 8 }} onClick={() => onDownload(b)}>
                        <Download size={13} /> تحميل {state === 'partial' ? `(متبقٍ ${arabicNum(b.files.length - downloadedFileCount(b, localMap))})` : ''}
                    </button>
                )}
                {state === 'partial' ? <span className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>منزّل جزئيًا — {arabicNum(downloadedFileCount(b, localMap))} من {arabicNum(b.files.length)} ملفات</span> : null}
            </div>
        </div>
    );
}

/* ---------- add-book form (root + my-books) ---------- */
function AddBookForm({ form, set, tocRows, setTocRows, pdfPick, coverPick, pickPdf, pickCover, saving, submit, userFolders }) {
    return (
        <div className="card my-form-card" style={{ marginTop: 24 }}>
            <div className="my-form-head">
                <span className="my-form-title"><Plus size={16} color="var(--gold)" /> أضف كتابًا</span>
            </div>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <input className="input grow" placeholder="اسم الكتاب * (مثال: فقه السنة)" value={form.name} onChange={(e) => set({ name: e.target.value })} />
                <input className="input grow" placeholder="المؤلف (اختياري)" value={form.author} onChange={(e) => set({ author: e.target.value })} />
                <select className="input" value={form.folderId || 'my-books'} onChange={(e) => set({ folderId: e.target.value })} title="المجلد الذي يُحفظ فيه الكتاب">
                    <option value="my-books">كتبي (بدون مجلد)</option>
                    {(userFolders || []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
            </div>
            <textarea className="input my-textarea" placeholder="وصف قصير عن الكتاب (اختياري)" value={form.description} onChange={(e) => set({ description: e.target.value })} style={{ minHeight: 64 }} />
            <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className="btn btn-ghost" onClick={pickPdf}><FileText size={15} /> {pdfPick ? pdfPick.split('/').pop() : 'أرفق ملف الكتاب (PDF) *'}</button>
                <button className="btn btn-ghost" onClick={pickCover}><ImagePlus size={15} /> {coverPick ? coverPick.split('/').pop() : 'أرفق صورة الغلاف (اختياري)'}</button>
            </div>

            {/* optional TOC */}
            <div style={{ marginTop: 14 }}>
                <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, fontSize: 14 }}><ListPlus size={15} color="var(--gold)" /> إنشاء فهرس (اختياري)</span>
                    <span className="text-muted" style={{ fontSize: 12 }}>أضف مواضيع الكتاب ورقم الصفحة لكل موضوع — ستظهر في فهرس القارئ</span>
                </div>
                {tocRows.map((row, i) => (
                    <div key={i} className="row" style={{ gap: 8, marginTop: 8 }}>
                        <input className="input grow" placeholder="اسم الموضوع (مثال: باب الطهارة)" value={row.title} onChange={(e) => setTocRows((rows) => rows.map((r, j) => (j === i ? { ...r, title: e.target.value } : r)))} />
                        <input className="input" style={{ width: 110 }} placeholder="الصفحة" inputMode="numeric" value={row.page} onChange={(e) => setTocRows((rows) => rows.map((r, j) => (j === i ? { ...r, page: e.target.value.replace(/[^0-9]/g, '') } : r)))} />
                        {tocRows.length > 1 ? (
                            <button className="btn btn-ghost btn-sm" onClick={() => setTocRows((rows) => rows.filter((_, j) => j !== i))}><X size={13} /></button>
                        ) : null}
                    </div>
                ))}
                <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => setTocRows((rows) => [...rows, EMPTY_TOC_ROW])}><Plus size={13} /> إضافة موضوع للفهرس</button>
            </div>

            <div className="row" style={{ gap: 10, marginTop: 14 }}>
                <button className="btn btn-gold" onClick={submit} disabled={saving}>
                    {saving ? 'جارٍ الحفظ…' : 'أضف الكتاب'}
                </button>
                <span className="text-muted" style={{ fontSize: 12, fontWeight: 700, alignSelf: 'center' }}>
                    <Clock size={12} /> كتابك يُحفظ على جهازك فقط — ويمكنك مشاركته للمراجعة من بطاقته
                </span>
            </div>
        </div>
    );
}
