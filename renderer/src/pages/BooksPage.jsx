import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Bell, BookOpen, Check, ChevronDown, ChevronUp, Download, Flag, Folder, FolderPlus,
    Globe2, HardDrive, Heart, Landmark, Library, Lock, Moon, Pencil, Plus,
    Scale, ScrollText, Search, ShieldCheck, Sparkles, Star, Trash2, UploadCloud, X,
    GraduationCap, Baby,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings, useToasts } from '../lib/hooks';
import AddBookSheet from '../components/AddBookSheet';
import {
    useLibraryTabs, SubTabsBar, CustomTabSheet, CustomTabPanel,
    FavoritesPanel, FavoriteButton, withdrawCustomTab,
} from '../components/LibraryTabs';
import PremiumReader from '../components/PremiumReader';
import { collectBackupPayload } from '../lib/backup-auto';
import { loadBuiltinBooks } from '../lib/program-books';
import { navigate } from '../lib/router';
import {
    BOOK_CATEGORIES, COVER_COLORS, FOLDER_ICONS, READY_FOLDERS, REPORT_REASONS,
    STATUS_LABELS, approveBookToFolder, bookStats, buildCatalog, coverOf,
    createBook, createFolder, diffBookStatuses, filterBooks, formatBytes, mergeCatalog,
    moveBookToFolder, moveCommunityBook, openReports, rejectBook,
    reorderFolder, reportBook, resolveReports, sortFolders, submitForReview,
    updateBookMeta, updateFolder, withdrawBook,
} from '../lib/books-core';
import {
    backendConfigured, cachedCatalog, catalogUrl, currentUser,
    downloadCommunityBook, fetchApprovedFromBackend, fetchCatalog,
    fetchModerationQueue, fetchMyBackendBooks, listBookNotifications,
    listCommunityFolders, listLocalBooks,
    listLocalFolders, moderateBackendBook, readBookBytes, readBookText,
    removeLocalBook, removeLocalFolder, reportToBackend, resolveBackendReport,
    saveBookNotifications, saveCommunityFolders, saveSeenBookStatuses,
    seenBookStatuses,
    saveLocalBook, saveLocalFolder, submitToBackend, writeBookBytes,
} from '../lib/books-store';
import {
    connectRuknDrive, downloadBookFromDrive, initRuknDrive, ruknDriveStatus,
    saveDriveClientConfig, uploadBackupToDrive, uploadBookToDrive, uploadBooksIndex,
} from '../lib/rukn-drive';

const FOLDER_ICON_MAP = {
    folder: Folder, book: BookOpen, moon: Moon, star: Star, heart: Heart,
    landmark: Landmark, scroll: ScrollText, graduation: GraduationCap,
    baby: Baby, scale: Scale, sparkles: Sparkles, library: Library,
};
const FolderIcon = ({ icon, size = 16 }) => {
    const Icon = FOLDER_ICON_MAP[icon] || Folder;
    return <Icon size={size} />;
};

function BookCover({ book, large = false }) {
    const [, , from, to, ink] = coverOf(book.coverColor);
    return (
        <div className={`book-cover${large ? ' large' : ''}`}
            style={{ background: `linear-gradient(160deg, ${from}, ${to})`, color: ink }}>
            <span className="book-cover-spine" />
            <BookOpen size={large ? 26 : 20} />
            <b>{book.title}</b>
            <span>{book.author || 'مؤلف غير مذكور'}</span>
            <i>{String(book.format || '').toUpperCase()}</i>
        </div>
    );
}

const statusClass = (s) => `book-status st-${s}`;

export default function BooksPage() {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    /* «كتب البرنامج» first and by default; «كتبي» after it. The
     * internal tab id stays 'community' (stored data/keys unchanged). */
    const [tab, setTab] = useState('community');
    const [books, setBooks] = useState([]);
    const [folders, setFolders] = useState([]);
    const [communityFolders, setCommunityFolders] = useState(() => sortFolders(listCommunityFolders(READY_FOLDERS)));
    const [catalogBooks, setCatalogBooks] = useState([]);
    const [builtin, setBuiltin] = useState({ books: [], folders: [] });
    const [backendBooks, setBackendBooks] = useState([]);
    const [queue, setQueue] = useState({ isModerator: false, pending: [], reports: [] });
    const [drive, setDrive] = useState(() => ruknDriveStatus());
    const [addOpen, setAddOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('');
    const [folderFilter, setFolderFilter] = useState('all');
    const [communityFolderFilter, setCommunityFolderFilter] = useState('all');
    const [reader, setReader] = useState(null); /* {book, text?, pdfUrl?} */
    const [reportTarget, setReportTarget] = useState(null);
    const [folderEdit, setFolderEdit] = useState(null); /* {folder|null, community} */
    const [bookEdit, setBookEdit] = useState(null);
    const [busy, setBusy] = useState('');
    const [clientId, setClientId] = useState('');
    const [catalogInput, setCatalogInput] = useState('');
    const [notifications, setNotifications] = useState(() => listBookNotifications());
    const guest = !currentUser()?.id;
    const dragBook = useRef(null);

    const localOwner = settings?.books_owner_mode === true;
    const ownerControls = queue.isModerator || localOwner;
    const [tabSheet, setTabSheet] = useState(null); /* custom tab sheet {initial|null} */
    const lib = useLibraryTabs('books', { ownerControls: localOwner, toast });
    const stats = useMemo(() => bookStats(books), [books]);
    const pendingLocal = useMemo(() => books.filter((b) => b.status === 'pending'), [books]);
    const reportedLocal = useMemo(() => books.filter((b) => openReports(b).length), [books]);

    const load = useCallback(async () => {
        const [local, localFolders] = await Promise.all([
            listLocalBooks().catch(() => []),
            listLocalFolders().catch(() => []),
        ]);
        setBooks(local);
        setFolders(sortFolders(localFolders));
        const url = catalogUrl(settings);
        if (url) {
            const cached = cachedCatalog(url);
            if (cached) {
                setCatalogBooks(cached.books || []);
                if (cached.folders?.length && !localOwner) setCommunityFolders(sortFolders(cached.folders));
            }
            fetchCatalog(url).then((parsed) => {
                setCatalogBooks(parsed.books);
                if (parsed.folders?.length && !localOwner) setCommunityFolders(sortFolders(parsed.folders));
            }).catch(() => { /* cached/offline is fine, UI notes the source */ });
        }
        if (backendConfigured()) {
            fetchApprovedFromBackend().then(setBackendBooks).catch(() => {});
            fetchModerationQueue().then(setQueue).catch(() => {});
            /* approval notifications: pull my submissions' fresh
             * statuses, fold them into the local records, and notify
             * on pending -> approved/rejected transitions */
            fetchMyBackendBooks().then(async (mine) => {
                if (!mine.length) return;
                const merged = local.map((b) => {
                    const remote = mine.find((r) => r.id === b.id);
                    return remote && remote.status !== b.status
                        ? { ...b, status: remote.status, decisionNote: remote.decisionNote,
                            communityFolderId: remote.communityFolderId,
                            communityFolderName: remote.communityFolderName,
                            downloadUrl: remote.downloadUrl || b.downloadUrl }
                        : b;
                });
                for (const b of merged) {
                    const before = local.find((x) => x.id === b.id);
                    if (before && before.status !== b.status) await saveLocalBook(b).catch(() => {});
                }
                setBooks(merged);
                const { notifications: fresh, seen } = diffBookStatuses(seenBookStatuses(), merged);
                saveSeenBookStatuses(seen);
                if (fresh.length) {
                    const next = [...fresh, ...listBookNotifications()].slice(0, 50);
                    saveBookNotifications(next);
                    setNotifications(next);
                    fresh.forEach((n) => toast(n.message, n.kind === 'approved' ? 'ok' : 'err'));
                }
            }).catch(() => {});
        } else {
            const { seen } = diffBookStatuses(seenBookStatuses(), local);
            saveSeenBookStatuses(seen);
        }
    }, [settings, localOwner]);

    useEffect(() => { load(); }, [load]);
    /* Built-in program books (222 in resources/data/books.json) —
     * shipped with the app; without this load the tab showed 0. */
    useEffect(() => {
        let alive = true;
        loadBuiltinBooks().then((out) => { if (alive) setBuiltin(out); }).catch(() => {});
        return () => { alive = false; };
    }, []);
    useEffect(() => {
        initRuknDrive().then(setDrive).catch(() => {});
        const onDrive = (e) => setDrive(e.detail || ruknDriveStatus());
        window.addEventListener('rukn:drive-books-status', onDrive);
        return () => window.removeEventListener('rukn:drive-books-status', onDrive);
    }, []);
    useEffect(() => () => { if (reader?.pdfUrl) URL.revokeObjectURL(reader.pdfUrl); }, [reader]);

    /* Auto-backup to Rukn/sync on Drive: debounced after book/folder
     * changes, only when connected and the toggle is on. Quiet on
     * failure — the manual button in the Drive card reports errors. */
    const backupTimer = useRef(null);
    const firstBackupRun = useRef(true);
    useEffect(() => {
        if (firstBackupRun.current) { firstBackupRun.current = false; return undefined; }
        if (!drive.connected || !drive.booksReady || settings?.books_drive_backup_auto === false) return undefined;
        if (backupTimer.current) clearTimeout(backupTimer.current);
        backupTimer.current = setTimeout(() => {
            collectBackupPayload()
                .then((payload) => uploadBackupToDrive({ payload }))
                .then(() => uploadBooksIndex({ books }).catch(() => {}))
                .catch(() => {});
        }, 20_000);
        return () => { if (backupTimer.current) clearTimeout(backupTimer.current); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [books, folders, drive.connected, drive.booksReady, settings?.books_drive_backup_auto]);

    const patchBook = async (book) => {
        await saveLocalBook(book);
        setBooks((list) => {
            const at = list.findIndex((b) => b.id === book.id);
            if (at < 0) return [book, ...list];
            const next = [...list]; next[at] = { ...next[at], ...book };
            return next;
        });
        return book;
    };

    /* ---- Drive ---- */
    const connectDrive = async () => {
        setBusy('drive');
        try {
            const out = await connectRuknDrive();
            setDrive(out);
            toast('اتوصّل Google Drive واتعمل مجلد Rukn/books و Rukn/sync في Drive بتاعك');
        } catch (e) {
            toast(e.code === 'unconfigured'
                ? 'لسه محتاج إعداد OAuth مرة واحدة (docs/BOOKS.md) — الكتب شغالة محلياً دلوقتي'
                : (e.message || 'تعذر توصيل Drive'), 'err');
        } finally { setBusy(''); }
    };

    const uploadToDrive = async (book, { quiet = false } = {}) => {
        const bytes = await readBookBytes(book);
        const ref = await uploadBookToDrive({ book, bytes });
        const saved = await patchBook({ ...book, drive: ref });
        uploadBooksIndex({ books: books.map((b) => (b.id === saved.id ? saved : b)) }).catch(() => {});
        if (!quiet) toast(`اترفع «${book.title}» لمجلد Rukn/books في Drive بتاعك`);
        return saved;
    };

    /* ---- add / share / withdraw / delete ---- */
    const addBook = async (form) => {
        const user = currentUser();
        let book = createBook({
            ...form,
            fileName: form.file.fileName,
            format: form.file.format,
            sizeBytes: form.file.sizeBytes,
            ownerId: user?.id || '',
            ownerName: user?.name || '',
        });
        if (bridge.books?.available() && form.file.path) {
            const imported = await bridge.books.importFile({ id: book.id, format: book.format, path: form.file.path });
            book = { ...book, localFile: imported.localFile, sizeBytes: imported.sizeBytes, sha256: imported.sha256, downloaded: true };
        } else if (form.file.blob) {
            const bytes = new Uint8Array(await form.file.blob.arrayBuffer());
            book = { ...(await writeBookBytes(book, bytes)), downloaded: true };
        }
        await patchBook(book);
        if (book.status === 'pending') {
            if (backendConfigured() && user?.id) {
                try {
                    await submitToBackend(book);
                    toast('الكتاب اتبعت لقائمة مراجعة صاحب التطبيق — هيظهر في كتب البرنامج بعد الاعتماد بس');
                } catch (e) {
                    toast(`اتحفظ محلياً قيد المراجعة، بس البعت للخادم فشل: ${e.message}`, 'err');
                }
            } else {
                toast('الكتاب قيد المراجعة محلياً — النشر في كتب البرنامج محتاج إعداد الخادم المجاني مرة واحدة (docs/BOOKS.md)', 'info');
            }
        } else {
            toast('اتحفظ الكتاب في مكتبتك الخاصة');
            if (drive.connected && drive.booksReady && settings?.books_drive_auto_upload !== false) {
                uploadToDrive(book, { quiet: true })
                    .then(() => toast('واترفع تلقائياً لمجلد Rukn/books في Drive بتاعك'))
                    .catch((e) => toast(`الكتاب محفوظ محلياً، والرفع لـ Drive فشل: ${e.message}`, 'err'));
            }
        }
    };

    const shareBook = async (book) => {
        try {
            const next = submitForReview(book, { rightsConfirmed: window.confirm(
                `مشاركة «${book.title}» مع الكل؟\nهيروح قائمة مراجعة صاحب التطبيق الأول، وبعد الاعتماد بس هيظهر في كتب البرنامج.\nبتأكيدك انت بتقر إن عندك حق نشر الكتاب.`) });
            await patchBook(next);
            if (backendConfigured() && currentUser()?.id) await submitToBackend(next).catch((e) => toast(e.message, 'err'));
            toast('الكتاب بقى قيد المراجعة');
        } catch (e) { if (e.code !== 'rights') toast(e.message, 'err'); }
    };

    const withdraw = async (book) => {
        await patchBook(withdrawBook(book));
        toast('رجع الكتاب خاص بيك');
    };

    const deleteBook = async (book) => {
        if (!window.confirm(`حذف «${book.title}» من جهازك؟${book.drive?.fileId ? '\nنسخة Drive هتفضل موجودة في مجلد Rukn/books.' : ''}`)) return;
        await removeLocalBook(book.id);
        setBooks((list) => list.filter((b) => b.id !== book.id));
        toast('اتحذف الكتاب من الجهاز');
    };

    /* ---- reading / downloading ---- */
    const openReader = async (book) => {
        setBusy(`read-${book.id}`);
        try {
            let local = books.find((b) => b.id === book.id) || book;
            if (!local.downloaded && !local.localFile) {
                if (local.drive?.fileId && drive.connected) {
                    const bytes = await downloadBookFromDrive({ book: local });
                    local = await patchBook({ ...(await writeBookBytes(local, bytes)), downloaded: true });
                } else if (book.downloadUrl && !bridge.books?.available() && book.format === 'pdf') {
                    /* Mobile/web has no PDF file store: fetch and read
                     * in place instead of downloading then failing. */
                    const res = await fetch(book.downloadUrl);
                    if (!res.ok) throw new Error(`تنزيل الكتاب رجّع HTTP ${res.status}`);
                    const pdfUrl = URL.createObjectURL(
                        new Blob([await res.arrayBuffer()], { type: 'application/pdf' }));
                    setReader({ book, pdfUrl });
                    return;
                } else if (book.downloadUrl) {
                    local = await downloadCommunityBook(book);
                    await patchBook(local);
                } else {
                    toast('ملف الكتاب مش على الجهاز ده ولسه مفيش رابط تنزيل له', 'err');
                    return;
                }
            }
            if (local.format === 'pdf') {
                const bytes = await readBookBytes(local);
                const pdfUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
                setReader({ book: local, pdfUrl });
            } else {
                setReader({ book: local, text: await readBookText(local) });
            }
        } catch (e) { toast(e.message || 'تعذر فتح الكتاب', 'err'); }
        finally { setBusy(''); }
    };

    const downloadCommunity = async (book) => {
        setBusy(`dl-${book.id}`);
        try {
            const saved = await downloadCommunityBook(book);
            await patchBook(saved);
            toast(`نزل «${book.title}» وبقى في مكتبتك`);
        } catch (e) { toast(e.message, 'err'); }
        finally { setBusy(''); }
    };

    /* ---- folders (user) ---- */
    const createUserFolder = async (name) => {
        const folder = createFolder({ name, sortOrder: (folders.length + 1) * 10 });
        await saveLocalFolder(folder);
        setFolders((list) => sortFolders([...list, folder]));
        return folder;
    };

    const saveFolder = async (folder, community) => {
        if (community) {
            const next = sortFolders(communityFolders.some((f) => f.id === folder.id)
                ? communityFolders.map((f) => (f.id === folder.id ? folder : f))
                : [...communityFolders, folder]);
            setCommunityFolders(next);
            saveCommunityFolders(next);
        } else {
            await saveLocalFolder(folder);
            setFolders((list) => sortFolders(list.some((f) => f.id === folder.id)
                ? list.map((f) => (f.id === folder.id ? folder : f)) : [...list, folder]));
            /* keep denormalized folderName on books in step */
            const affected = books.filter((b) => b.folderId === folder.id && b.folderName !== folder.name);
            for (const b of affected) await patchBook({ ...b, folderName: folder.name });
        }
        setFolderEdit(null);
        toast('اتحفظ المجلد');
    };

    const deleteFolder = async (folder, community) => {
        if (!window.confirm(`حذف مجلد «${folder.name}»؟ الكتب اللي فيه مش هتتحذف، هترجع «بدون مجلد».`)) return;
        if (community) {
            const next = communityFolders.filter((f) => f.id !== folder.id);
            setCommunityFolders(next);
            saveCommunityFolders(next);
        } else {
            await removeLocalFolder(folder.id);
            setFolders((list) => list.filter((f) => f.id !== folder.id));
            setBooks((list) => list.map((b) => (b.folderId === folder.id ? { ...b, folderId: '', folderName: '' } : b)));
            if (folderFilter === folder.id) setFolderFilter('all');
        }
        setFolderEdit(null);
    };

    const moveFolderOrder = async (folder, direction, community) => {
        const reordered = reorderFolder(community ? communityFolders : folders, folder.id, direction);
        if (community) { setCommunityFolders(reordered); saveCommunityFolders(reordered); }
        else {
            setFolders(reordered);
            for (const f of reordered) await saveLocalFolder(f);
        }
    };

    const moveBook = async (book, folderId) => {
        const folder = folders.find((f) => f.id === folderId);
        await patchBook({ ...moveBookToFolder(book, folderId), folderName: folder?.name || '' });
        toast(folder ? `اتنقل «${book.title}» لمجلد «${folder.name}»` : `رجع «${book.title}» بدون مجلد`);
    };

    /* ---- moderation (owner only) ---- */
    const [destination, setDestination] = useState({}); /* bookId -> folderId|'user' */
    const approve = async (book) => {
        const choice = destination[book.id] || 'user';
        const dest = choice === 'user'
            ? { keepUserFolder: true, folderName: book.folderName || '' }
            : (() => { const f = communityFolders.find((x) => x.id === choice); return { folderId: f?.id || '', folderName: f?.name || '' }; })();
        const approved = approveBookToFolder(book, { by: currentUser()?.name || 'صاحب التطبيق', destination: dest });
        if (books.some((b) => b.id === book.id)) await patchBook(approved);
        if (backendConfigured() && queue.isModerator) {
            await moderateBackendBook(book.id, 'approved', {
                destination: { folderId: approved.communityFolderId, folderName: approved.communityFolderName },
            }).catch((e) => toast(e.message, 'err'));
            fetchModerationQueue().then(setQueue).catch(() => {});
            fetchApprovedFromBackend().then(setBackendBooks).catch(() => {});
        }
        toast(`اعتمدت «${book.title}»${approved.communityFolderName ? ` في مجلد «${approved.communityFolderName}»` : ''} — بقى ظاهر في كتب البرنامج`);
    };

    const reject = async (book) => {
        const note = window.prompt(`سبب رفض «${book.title}» (هيوصل لصاحب الكتاب):`, '') ?? '';
        const rejected = rejectBook(book, { by: currentUser()?.name || 'صاحب التطبيق', note });
        if (books.some((b) => b.id === book.id)) await patchBook(rejected);
        if (backendConfigured() && queue.isModerator) {
            await moderateBackendBook(book.id, 'rejected', { note }).catch((e) => toast(e.message, 'err'));
            fetchModerationQueue().then(setQueue).catch(() => {});
        }
        toast('اترفض الكتاب');
    };

    const exportCatalog = () => {
        const approved = [...books.filter((b) => b.status === 'approved'),
            ...backendBooks.filter((b) => !books.some((x) => x.id === b.id))];
        const catalog = buildCatalog(approved, { folders: communityFolders });
        const blob = new Blob([JSON.stringify(catalog, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'rukn-program-books.json';
        a.click();
        URL.revokeObjectURL(a.href);
        toast('نزل كتالوج البرنامج — ارفعه على GitHub Pages أو Drive وحط رابطه في الإعدادات عشان يوصل لكل المستخدمين');
    };

    /* ---- community list: catalog + backend + locally approved ---- */
    const communityBooks = useMemo(() => {
        const byId = new Map();
        for (const b of builtin.books) byId.set(b.id, b);
        for (const b of mergeCatalog(books, catalogBooks)) byId.set(b.id, b);
        for (const b of mergeCatalog(books, backendBooks)) if (!byId.has(b.id)) byId.set(b.id, b);
        for (const b of books.filter((x) => x.status === 'approved')) {
            if (!byId.has(b.id)) byId.set(b.id, { ...b, downloaded: Boolean(b.localFile) });
            else byId.set(b.id, { ...byId.get(b.id), ...b, downloaded: Boolean(b.localFile || b.downloaded) });
        }
        /* Ready-to-read (downloadable/downloaded) first. */
        return [...byId.values()].sort((a, b) =>
            Number(Boolean(b.downloadUrl || b.downloaded)) - Number(Boolean(a.downloadUrl || a.downloaded)));
    }, [books, catalogBooks, backendBooks, builtin]);

    const allCommunityFolders = useMemo(() => {
        const byId = new Map();
        for (const f of builtin.folders) byId.set(f.id, f);
        for (const f of communityFolders) if (!byId.has(f.id)) byId.set(f.id, f);
        return [...byId.values()];
    }, [builtin, communityFolders]);

    const categoryOptions = useMemo(() => [...new Set([
        ...BOOK_CATEGORIES,
        ...communityBooks.map((b) => b.category).filter(Boolean),
        ...books.map((b) => b.category).filter(Boolean),
    ])], [communityBooks, books]);

    const myFiltered = filterBooks(
        folderFilter === 'all' ? books : books.filter((b) => (folderFilter === '' ? !b.folderId : b.folderId === folderFilter)),
        { q: query, category });
    const communityFiltered = filterBooks(
        communityFolderFilter === 'all' ? communityBooks
            : communityBooks.filter((b) => b.communityFolderId === communityFolderFilter
                || b.communityFolderName === communityFolders.find((f) => f.id === communityFolderFilter)?.name),
        { q: query, category });

    const folderChip = (folder, community = false) => {
        const count = community
            ? communityBooks.filter((b) => b.communityFolderId === folder.id || b.communityFolderName === folder.name).length
            : books.filter((b) => b.folderId === folder.id).length;
        const active = (community ? communityFolderFilter : folderFilter) === folder.id;
        const [, , from, to, ink] = coverOf(folder.color);
        return (
            <div key={folder.id} className={`folder-chip${active ? ' on' : ''}`}
                style={{ '--folder-from': from, '--folder-to': to, '--folder-ink': ink }}
                onDragOver={(e) => { if (!community) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); if (!community && dragBook.current) moveBook(dragBook.current, folder.id); }}>
                <button type="button" className="folder-chip-main" title={folder.name}
                    onClick={() => (community ? setCommunityFolderFilter : setFolderFilter)(active ? 'all' : folder.id)}>
                    <FolderIcon icon={folder.icon} />
                    <b>{folder.name}</b>
                    <span>{count.toLocaleString('ar-EG')}</span>
                </button>
                {(!community || (ownerControls && !folder.builtin)) ? (
                    <span className="folder-chip-tools">
                        <button type="button" title="فوق" onClick={() => moveFolderOrder(folder, 'up', community)}><ChevronUp size={13} /></button>
                        <button type="button" title="تحت" onClick={() => moveFolderOrder(folder, 'down', community)}><ChevronDown size={13} /></button>
                        <button type="button" title="تعديل المجلد" onClick={() => setFolderEdit({ folder, community })}><Pencil size={13} /></button>
                    </span>
                ) : null}
            </div>
        );
    };

    const bookCard = (book, { community = false } = {}) => (
        <article key={book.id} className="book-card" draggable={!community}
            onDragStart={() => { dragBook.current = book; }}
            onDragEnd={() => { dragBook.current = null; }}>
            <BookCover book={book} />
            <div className="book-card-body">
                <b className="book-card-title">{book.title}</b>
                <span className="book-card-meta">{book.author || 'مؤلف غير مذكور'} · {book.category}</span>
                <span className="book-card-meta">
                    {formatBytes(book.sizeBytes)}
                    {community && book.communityFolderName ? ` · مجلد «${book.communityFolderName}»` : ''}
                    {!community && book.folderName ? ` · مجلد «${book.folderName}»` : ''}
                    {book.drive?.fileId ? ' · على Drive' : ''}
                </span>
                {book.description ? <p className="book-card-desc">{book.description}</p> : null}
                {!community ? (
                    <span className={statusClass(book.status)}>{STATUS_LABELS[book.status] || book.status}</span>
                ) : null}
                {!community && book.status === 'rejected' && book.decisionNote ? (
                    <span className="book-decision-note">سبب الرفض: {book.decisionNote}</span>
                ) : null}
                <div className="book-card-actions">
                    <FavoriteButton
                        active={lib.isFav('book', book.id)} title={book.title}
                        onToggle={() => lib.toggleFav({
                            kind: 'book', id: book.id, title: book.title,
                            meta: book.author || 'مؤلف غير مذكور',
                        })} />
                    {(!community || book.downloadUrl || book.downloaded) ? (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy === `read-${book.id}`}
                            onClick={() => openReader(book)}>
                            <BookOpen size={15} /> اقرأ
                        </button>
                    ) : null}
                    {community && book.buyUrl && !book.downloadUrl ? (
                        <button type="button" className="btn btn-primary btn-sm"
                            onClick={() => window.open(book.buyUrl, '_blank', 'noopener')}>
                            رابط الشراء
                        </button>
                    ) : null}
                    {community && !book.downloaded && book.downloadUrl ? (
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy === `dl-${book.id}`}
                            onClick={() => downloadCommunity(book)}>
                            <Download size={15} /> نزّل
                        </button>
                    ) : null}
                    {community && !book.builtin ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReportTarget(book)}>
                            <Flag size={15} /> بلّغ
                        </button>
                    ) : null}
                    {!community && book.status === 'private' ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => shareBook(book)}>
                            <Globe2 size={15} /> شارك
                        </button>
                    ) : null}
                    {!community && ['pending', 'approved', 'rejected'].includes(book.status) ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => withdraw(book)}>
                            <Lock size={15} /> خلّيه خاص
                        </button>
                    ) : null}
                    {!community && drive.connected && drive.booksReady && !book.drive?.fileId ? (
                        <button type="button" className="btn btn-ghost btn-sm"
                            onClick={() => uploadToDrive(book).catch((e) => toast(e.message, 'err'))}>
                            <UploadCloud size={15} /> ارفع Drive
                        </button>
                    ) : null}
                    {ownerControls && !book.builtin ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBookEdit(book)}>
                            <Pencil size={15} /> تعديل
                        </button>
                    ) : null}
                    {!community ? (
                        <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => deleteBook(book)}>
                            <Trash2 size={15} />
                        </button>
                    ) : null}
                </div>
                {!community ? (
                    <label className="book-move">
                        <span>انقل لمجلد</span>
                        <select className="input" value={book.folderId || ''}
                            onChange={(e) => moveBook(book, e.target.value)}>
                            <option value="">بدون مجلد</option>
                            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                    </label>
                ) : null}
                {community && ownerControls && !book.builtin ? (
                    <label className="book-move">
                        <span>رف البرنامج (مالك)</span>
                        <select className="input" value={book.communityFolderId || ''}
                            onChange={async (e) => {
                                const folder = communityFolders.find((f) => f.id === e.target.value) || null;
                                const moved = moveCommunityBook(book, folder);
                                if (books.some((b) => b.id === book.id)) await patchBook(moved);
                                setCatalogBooks((list) => list.map((b) => (b.id === book.id ? moved : b)));
                                setBackendBooks((list) => list.map((b) => (b.id === book.id ? moved : b)));
                                if (backendConfigured() && queue.isModerator) {
                                    moderateBackendBook(book.id, 'approved', {
                                        destination: { folderId: moved.communityFolderId, folderName: moved.communityFolderName },
                                    }).catch((err) => toast(err.message, 'err'));
                                }
                                toast(folder ? `اتنقل «${book.title}» لمجلد «${folder.name}»` : 'اتشال من رفوف البرنامج');
                            }}>
                            <option value="">بدون مجلد</option>
                            {communityFolders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                    </label>
                ) : null}
            </div>
        </article>
    );

    const reviewPending = [
        ...pendingLocal,
        ...queue.pending.filter((b) => !pendingLocal.some((x) => x.id === b.id)),
    ];

    return (
        <div className="page books-page">
            <div className="page-header page-header-premium books-header">
                <div>
                    <h1 className="page-title">المكتبة</h1>
                    <p className="page-sub">
                        كتب البرنامج الأول — الكتب اللي بيقدمها البرنامج جاهزة للقراءة والتنزيل،
                        وبعدها كتبي: كتبك الخاصة على جهازك وفي مجلد Rukn في Drive بتاعك
                    </p>
                </div>
                <button type="button" className="btn btn-gold btn-lg" onClick={() => setAddOpen(true)}>
                    <Plus size={18} /> أضف كتابًا
                </button>
            </div>

            <div className="books-stats">
                <div><b>{communityBooks.length.toLocaleString('ar-EG')}</b><span>في كتب البرنامج</span></div>
                <div><b>{stats.total.toLocaleString('ar-EG')}</b><span>كتاب عندي</span></div>
                <div><b>{stats.private.toLocaleString('ar-EG')}</b><span>خاص</span></div>
                <div><b>{stats.pending.toLocaleString('ar-EG')}</b><span>قيد المراجعة</span></div>
                <div><b>{formatBytes(stats.bytes)}</b><span>حجم كتبي</span></div>
            </div>

            {guest ? (
                <div className="books-guest-bar">
                    <span><b>وضع الضيف</b> — تقدر تتصفح وتقرأ وتنزّل كتب البرنامج العامة من غير حساب.
                        الإضافة الخاصة شغالة على جهازك، والمشاركة والبلاغات ومزامنة Drive محتاجة تسجيل دخول.</span>
                    <button type="button" className="btn btn-ghost btn-sm"
                        onClick={() => navigate('/settings?tab=account')}>سجّل دخول</button>
                </div>
            ) : null}

            {notifications.length ? (
                <div className="books-notifications">
                    {notifications.slice(0, 4).map((n) => (
                        <div key={n.id} className={`books-notification ${n.kind}`}>
                            <Bell size={16} />
                            <span>{n.message}</span>
                            <button type="button" aria-label="إخفاء" onClick={() => {
                                const next = notifications.filter((x) => x.id !== n.id);
                                setNotifications(next);
                                saveBookNotifications(next);
                            }}><X size={14} /></button>
                        </div>
                    ))}
                </div>
            ) : null}

            <SubTabsBar
                builtins={[
                    { id: 'community', label: 'كتب البرنامج', icon: Globe2, count: communityBooks.length },
                    { id: 'mine', label: 'كتبي', icon: Library, count: books.length },
                    { id: 'favorites', label: 'المفضلة', icon: Heart, count: lib.favorites.length },
                ]}
                customTabs={lib.areaTabs}
                trailing={ownerControls ? [{
                    id: 'review', label: 'قائمة المراجعة', icon: ShieldCheck,
                    badge: (reviewPending.length + reportedLocal.length + queue.reports.length) > 0
                        ? String(reviewPending.length + reportedLocal.length + queue.reports.length) : null,
                }] : []}
                active={tab}
                onChange={setTab}
                onAddTab={() => setTabSheet({ initial: null })}
            />
            <CustomTabSheet
                open={Boolean(tabSheet)} area="books"
                initial={tabSheet?.initial || null}
                items={[...new Map([...communityBooks, ...books].map((b) => [b.id, {
                    id: b.id, title: b.title, meta: b.author || 'مؤلف غير مذكور',
                }])).values()]}
                isOwner={lib.isOwner}
                onClose={() => setTabSheet(null)}
                onSave={async (t) => { await lib.saveTab(t); setTab(`tab:${t.id}`); }}
            />

            <div className="books-toolbar">
                <label className="search-shell books-search">
                    <Search size={16} />
                    <input className="input" placeholder="دوّر بعنوان أو مؤلف أو تصنيف…"
                        value={query} onChange={(e) => setQuery(e.target.value)} />
                </label>
                <select className="input books-category" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">كل التصنيفات</option>
                    {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
            </div>

            {tab === 'mine' ? (
                <>
                    <div className="folder-rail">
                        <button type="button" className={`folder-all${folderFilter === 'all' ? ' on' : ''}`}
                            onClick={() => setFolderFilter('all')}>كل الكتب</button>
                        <button type="button" className={`folder-all${folderFilter === '' ? ' on' : ''}`}
                            onClick={() => setFolderFilter('')}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => { e.preventDefault(); if (dragBook.current) moveBook(dragBook.current, ''); }}>
                            بدون مجلد
                        </button>
                        {folders.map((f) => folderChip(f))}
                        <button type="button" className="folder-add"
                            onClick={() => setFolderEdit({ folder: null, community: false })}>
                            <FolderPlus size={16} /> مجلد جديد
                        </button>
                    </div>
                    {folders.length ? <p className="books-hint">اسحب كتاب على أي مجلد عشان تنقله، أو استخدم «انقل لمجلد» في الكارت.</p> : null}
                    {myFiltered.length ? (
                        <div className="books-grid">{myFiltered.map((b) => bookCard(b))}</div>
                    ) : (
                        <div className="card books-empty">
                            <BookOpen size={34} />
                            <b>{books.length ? 'مفيش كتب مطابقة للبحث أو المجلد ده' : 'لسه ما ضفتش كتب'}</b>
                            <p>أضف أول كتاب PDF أو EPUB أو TXT — خاص بيك على جهازك وDrive، أو شاركه بعد مراجعة صاحب التطبيق.</p>
                            <button type="button" className="btn btn-gold" onClick={() => setAddOpen(true)}>
                                <Plus size={16} /> أضف كتابًا
                            </button>
                        </div>
                    )}
                </>
            ) : null}

            {tab === 'community' ? (
                <>
                    <div className="folder-rail">
                        <button type="button" className={`folder-all${communityFolderFilter === 'all' ? ' on' : ''}`}
                            onClick={() => setCommunityFolderFilter('all')}>كل الرفوف</button>
                        {allCommunityFolders.map((f) => folderChip(f, true))}
                        {ownerControls ? (
                            <button type="button" className="folder-add"
                                onClick={() => setFolderEdit({ folder: null, community: true })}>
                                <FolderPlus size={16} /> رف جديد (مالك)
                            </button>
                        ) : null}
                    </div>
                    <p className="books-hint">
                        {builtin.books.length
                            ? `كتب البرنامج المدمجة (${builtin.books.length.toLocaleString('ar-EG')} كتاب) جاهزة هنا: اللي له ملف بيتنزّل ويتقرأ، والباقي تعريف ورابط شراء.`
                            : 'كتب البرنامج: اللي اعتمده صاحب التطبيق ونشره للكل بس هو اللي بيظهر هنا للتنزيل والقراءة.'}
                    </p>
                    {ownerControls ? (
                        <div className="books-owner-bar">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={exportCatalog}>
                                <Download size={15} /> صدّر كتالوج البرنامج JSON
                            </button>
                            <span className="books-clientid">
                                <input className="input" placeholder="رابط كتالوج البرنامج (https)"
                                    value={catalogInput} onChange={(e) => setCatalogInput(e.target.value)} />
                                <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
                                    await setSetting('books_catalog_url', catalogInput.trim());
                                    toast('اتحفظ رابط الكتالوج');
                                    load();
                                }}>حفظ الرابط</button>
                            </span>
                        </div>
                    ) : null}
                    {communityFiltered.length ? (
                        <div className="books-grid">{communityFiltered.map((b) => bookCard(b, { community: true }))}</div>
                    ) : (
                        <div className="card books-empty">
                            <Globe2 size={34} />
                            <b>كتب البرنامج لسه فاضية هنا</b>
                            <p>أول ما صاحب التطبيق يعتمد كتب وينشرها في البرنامج هتظهر هنا جاهزة للتنزيل والقراءة. كتبك الخاصة موجودة في تبويب «كتبي».</p>
                        </div>
                    )}
                </>
            ) : null}

            {tab === 'favorites' ? (
                <FavoritesPanel
                    favorites={lib.favorites}
                    onOpenBook={(f) => {
                        const book = [...books, ...communityBooks].find((b) => b.id === f.id);
                        if (book) openReader(book);
                        else toast('الكتاب ده مش موجود في مكتبتك الحالية', 'err');
                    }}
                    onOpenCourse={(f) => navigate(f.personId && f.courseId
                        ? `/courses/${f.personId}/${f.courseId}` : '/courses')}
                    onRemove={(f) => lib.toggleFav(f)}
                    onBrowse={() => setTab('community')}
                />
            ) : null}

            {tab.startsWith('tab:') ? (() => {
                const custom = lib.areaTabs.find((t) => `tab:${t.id}` === tab);
                if (!custom) return null;
                const byId = new Map([...communityBooks, ...books].map((b) => [b.id, b]));
                return (
                    <CustomTabPanel
                        tab={custom} isOwner={lib.isOwner} viewerId={lib.viewerId}
                        onEdit={(t) => setTabSheet({ initial: t })}
                        onDelete={async (t) => { await lib.removeTab(t); setTab('community'); }}
                        onModerate={lib.moderateTab}
                        onWithdraw={async (t) => { await lib.saveTab(withdrawCustomTab(t)); }}
                    >
                        <div className="books-grid">
                            {custom.items.map((ref) => {
                                const book = byId.get(ref.id);
                                return book ? bookCard(book, { community: communityBooks.some((b) => b.id === book.id) && !books.some((b) => b.id === book.id) }) : (
                                    <article key={ref.id} className="book-card">
                                        <div className="book-card-body">
                                            <b className="book-card-title">{ref.title}</b>
                                            <span className="book-card-meta">{ref.meta ? `${ref.meta} · ` : ''}مش موجود في المكتبة الحالية</span>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </CustomTabPanel>
                );
            })() : null}

            {tab === 'review' && ownerControls ? (
                <section className="books-review">
                    <h2>كتب مستنية اعتمادك ({reviewPending.length.toLocaleString('ar-EG')})</h2>
                    {reviewPending.length ? reviewPending.map((book) => (
                        <article key={book.id} className="card review-card">
                            <BookCover book={book} />
                            <div className="review-body">
                                <b>{book.title}</b>
                                <span className="book-card-meta">
                                    {book.author || 'مؤلف غير مذكور'} · {book.category} · {formatBytes(book.sizeBytes)}
                                    {book.ownerName ? ` · من ${book.ownerName}` : ''}
                                    {book.folderName ? ` · مجلد المستخدم «${book.folderName}»` : ''}
                                </span>
                                {book.description ? <p className="book-card-desc">{book.description}</p> : null}
                                <label className="book-move">
                                    <span>اعتمد في</span>
                                    <select className="input" value={destination[book.id] || 'user'}
                                        onChange={(e) => setDestination((d) => ({ ...d, [book.id]: e.target.value }))}>
                                        <option value="user">
                                            {book.folderName ? `مجلد المستخدم «${book.folderName}»` : 'من غير مجلد (زي ما بعته)'}
                                        </option>
                                        {communityFolders.map((f) => (
                                            <option key={f.id} value={f.id}>رف جاهز: {f.name}</option>
                                        ))}
                                    </select>
                                </label>
                                <div className="book-card-actions">
                                    <button type="button" className="btn btn-primary btn-sm" onClick={() => approve(book)}>
                                        <Check size={15} /> اعتمد وانشر
                                    </button>
                                    <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => reject(book)}>
                                        <X size={15} /> ارفض
                                    </button>
                                    {books.some((b) => b.id === book.id) ? (
                                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openReader(book)}>
                                            <BookOpen size={15} /> عاين الكتاب
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        </article>
                    )) : <p className="books-hint">مفيش كتب مستنية مراجعة دلوقتي.</p>}

                    <h2>بلاغات مفتوحة ({(reportedLocal.length + queue.reports.length).toLocaleString('ar-EG')})</h2>
                    {reportedLocal.map((book) => (
                        <article key={book.id} className="card review-card">
                            <BookCover book={book} />
                            <div className="review-body">
                                <b>{book.title}</b>
                                {openReports(book).map((r) => (
                                    <span key={r.id} className="book-card-meta">
                                        بلاغ: {REPORT_REASONS.find(([id]) => id === r.reason)?.[1] || r.reason}
                                        {r.note ? ` — ${r.note}` : ''}
                                    </span>
                                ))}
                                <div className="book-card-actions">
                                    <button type="button" className="btn btn-ghost btn-sm"
                                        onClick={async () => { await patchBook(resolveReports(book, { action: 'dismiss' })); toast('اتقفلت البلاغات والكتاب فضل منشور'); }}>
                                        تجاهل البلاغات
                                    </button>
                                    <button type="button" className="btn btn-ghost btn-sm danger"
                                        onClick={async () => { await patchBook(resolveReports(book, { action: 'remove' })); toast('اتشال الكتاب من كتب البرنامج'); }}>
                                        شيل الكتاب من كتب البرنامج
                                    </button>
                                </div>
                            </div>
                        </article>
                    ))}
                    {queue.reports.map((r) => {
                        const target = [...backendBooks, ...books].find((b) => b.id === r.book_id);
                        return (
                            <article key={r.id} className="card review-card">
                                {target ? <BookCover book={target} /> : null}
                                <div className="review-body">
                                    <b>{target?.title || `كتاب ${r.book_id}`}</b>
                                    <span className="book-card-meta">
                                        بلاغ: {REPORT_REASONS.find(([id]) => id === r.reason)?.[1] || r.reason}
                                        {r.note ? ` — ${r.note}` : ''}
                                    </span>
                                    <div className="book-card-actions">
                                        <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
                                            await resolveBackendReport(r.id, 'dismissed').catch((e) => toast(e.message, 'err'));
                                            setQueue((q) => ({ ...q, reports: q.reports.filter((x) => x.id !== r.id) }));
                                            toast('اتقفل البلاغ والكتاب فضل منشور');
                                        }}>تجاهل البلاغ</button>
                                        <button type="button" className="btn btn-ghost btn-sm danger" onClick={async () => {
                                            await moderateBackendBook(r.book_id, 'rejected', { note: 'اتشال بعد بلاغ' })
                                                .catch((e) => toast(e.message, 'err'));
                                            await resolveBackendReport(r.id, 'actioned').catch(() => {});
                                            setQueue((q) => ({ ...q, reports: q.reports.filter((x) => x.id !== r.id) }));
                                            setBackendBooks((list) => list.filter((b) => b.id !== r.book_id));
                                            toast('اتشال الكتاب من كتب البرنامج');
                                        }}>شيل الكتاب من كتب البرنامج</button>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                    {!reportedLocal.length && !queue.reports.length
                        ? <p className="books-hint">مفيش بلاغات مفتوحة.</p> : null}
                </section>
            ) : null}

            {/* Drive card */}
            <section className="card books-drive-card">
                <div className="books-drive-head">
                    <span className="library-card-ico"><HardDrive size={22} /></span>
                    <div>
                        <b>Google Drive — مجلد Rukn بتاعك</b>
                        <p>
                            {drive.connected && drive.booksReady
                                ? `متصل${drive.email ? ` بـ ${drive.email}` : ''} — كتبك الخاصة بتترفع تلقائياً لـ Rukn/books، وبيانات المزامنة في Rukn/sync`
                                : drive.connected
                                    ? 'متصل للمزامنة المخفية بس — وصّل تاني وعلّم على صلاحية الملفات عشان مجلد Rukn الظاهر وكتبك تترفع له'
                                    : drive.configured
                                        ? 'وصّل Drive وهنعملك مجلد Rukn في Drive بتاعك تلقائياً: كتبك في Rukn/books والمزامنة في Rukn/sync'
                                        : 'محتاج إعداد OAuth مجاني مرة واحدة من صاحب التطبيق (docs/BOOKS.md). لحد ما يجهز، كتبك محفوظة على جهازك وبتتقرأ عادي'}
                        </p>
                    </div>
                </div>
                <div className="books-drive-actions">
                    {drive.configured && (!drive.connected || !drive.booksReady) ? (
                        <button type="button" className="btn btn-gold" disabled={busy === 'drive'} onClick={connectDrive}>
                            <UploadCloud size={16} /> {busy === 'drive' ? 'بيوصّل…' : 'وصّل Google Drive'}
                        </button>
                    ) : null}
                    {!drive.configured ? (
                        <span className="books-clientid">
                            <input className="input" placeholder="Google OAuth Client ID (لصاحب التطبيق)"
                                value={clientId} onChange={(e) => setClientId(e.target.value)} />
                            <button type="button" className="btn btn-ghost" onClick={() => {
                                const out = saveDriveClientConfig(clientId);
                                if (out.ok) { setDrive(ruknDriveStatus()); toast('اتحفظ Client ID على الجهاز ده — دلوقتي وصّل Drive'); }
                                else toast(out.error, 'err');
                            }}>حفظ</button>
                        </span>
                    ) : null}
                    <label className="rights-check">
                        <input type="checkbox" checked={settings?.books_drive_auto_upload !== false}
                            onChange={(e) => setSetting('books_drive_auto_upload', e.target.checked)} />
                        <span>رفع الكتب الخاصة لـ Drive تلقائياً</span>
                    </label>
                    <label className="rights-check">
                        <input type="checkbox" checked={settings?.books_drive_backup_auto !== false}
                            onChange={(e) => setSetting('books_drive_backup_auto', e.target.checked)} />
                        <span>نسخ احتياطي تلقائي لمجلد Rukn/sync</span>
                    </label>
                    {drive.connected && drive.booksReady ? (
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy === 'backup'}
                            onClick={async () => {
                                setBusy('backup');
                                try {
                                    const payload = await collectBackupPayload();
                                    await uploadBackupToDrive({ payload });
                                    await uploadBooksIndex({ books }).catch(() => {});
                                    toast('اتعمل نسخ احتياطي في Rukn/sync على Drive بتاعك');
                                } catch (e) { toast(e.message, 'err'); }
                                finally { setBusy(''); }
                            }}>
                            <HardDrive size={15} /> {busy === 'backup' ? 'بينسخ…' : 'انسخ احتياطي دلوقتي'}
                        </button>
                    ) : null}
                    <label className="rights-check" title="بيظهر أدوات المالك على الجهاز ده بس؛ الاعتماد الحقيقي على الخادم محمي بجدول المشرفين">
                        <input type="checkbox" checked={localOwner}
                            onChange={(e) => setSetting('books_owner_mode', e.target.checked)} />
                        <span><ShieldCheck size={14} /> وضع المالك على الجهاز ده</span>
                    </label>
                </div>
            </section>

            <AddBookSheet open={addOpen} onClose={() => setAddOpen(false)} onSave={addBook}
                driveReady={drive.connected && drive.booksReady}
                onConnectDrive={drive.configured ? connectDrive : null}
                folders={folders} onCreateFolder={createUserFolder} />

            {folderEdit ? (
                <FolderEditor key={`${folderEdit.community}-${folderEdit.folder?.id || 'new'}`}
                    initial={folderEdit.folder} community={folderEdit.community}
                    onClose={() => setFolderEdit(null)}
                    onSave={(folder) => saveFolder(folder, folderEdit.community)}
                    onDelete={folderEdit.folder ? () => deleteFolder(folderEdit.folder, folderEdit.community) : null} />
            ) : null}

            {bookEdit ? (
                <BookEditor key={bookEdit.id} book={bookEdit} onClose={() => setBookEdit(null)}
                    onSave={async (patch) => {
                        const next = updateBookMeta(bookEdit, patch);
                        if (books.some((b) => b.id === next.id)) await patchBook(next);
                        setCatalogBooks((list) => list.map((b) => (b.id === next.id ? { ...b, ...next } : b)));
                        setBackendBooks((list) => list.map((b) => (b.id === next.id ? { ...b, ...next } : b)));
                        setBookEdit(null);
                        toast('اتحفظ تعديل الكتاب');
                    }} />
            ) : null}

            {reportTarget ? (
                <ReportSheet book={reportTarget} onClose={() => setReportTarget(null)}
                    onSubmit={async ({ reason, note }) => {
                        const user = currentUser();
                        if (backendConfigured() && user?.id) {
                            await reportToBackend(reportTarget, { reason, note });
                        } else if (books.some((b) => b.id === reportTarget.id)) {
                            const local = books.find((b) => b.id === reportTarget.id);
                            await patchBook(reportBook(local, { reporterId: user?.id || 'local', reason, note }));
                        } else {
                            throw new Error('البلاغات محتاجة تسجيل دخول وخادم مهيّأ (docs/BOOKS.md)');
                        }
                        setReportTarget(null);
                        toast('وصل بلاغك لصاحب التطبيق للمراجعة');
                    }} />
            ) : null}

            {reader ? (
                <PremiumReader
                    id={`book:${reader.book.id}`}
                    title={reader.book.title}
                    subtitle={[reader.book.author, reader.book.category].filter(Boolean).join(' · ')}
                    text={reader.text}
                    pdfUrl={reader.pdfUrl}
                    cover={<BookCover book={reader.book} />}
                    onClose={() => setReader(null)} />
            ) : null}
        </div>
    );
}

function FolderEditor({ initial, community, onClose, onSave, onDelete }) {
    const [name, setName] = useState(initial?.name || '');
    const [color, setColor] = useState(initial?.color || 'emerald');
    const [icon, setIcon] = useState(initial?.icon || 'folder');
    const [error, setError] = useState('');
    const save = () => {
        try {
            const folder = initial
                ? updateFolder(initial, { name, color, icon })
                : createFolder({ name, color, icon, ready: community, sortOrder: 999 });
            onSave(folder);
        } catch (e) { setError(e.message); }
    };
    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="sheet folder-editor" role="dialog" aria-modal="true">
                <h2 className="sheet-title">{initial ? 'تعديل المجلد' : community ? 'رف جديد في كتب البرنامج' : 'مجلد جديد'}</h2>
                <label className="field"><span className="label">اسم المجلد</span>
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus
                        onKeyDown={(e) => { if (e.key === 'Enter') save(); }} /></label>
                <div className="field"><span className="label">اللون</span>
                    <div className="cover-swatches">
                        {COVER_COLORS.map(([id, label, from, to]) => (
                            <button key={id} type="button" title={label} aria-label={label}
                                className={`cover-swatch${color === id ? ' on' : ''}`}
                                style={{ background: `linear-gradient(150deg, ${from}, ${to})` }}
                                onClick={() => setColor(id)} />
                        ))}
                    </div>
                </div>
                <div className="field"><span className="label">الأيقونة</span>
                    <div className="folder-icon-picker">
                        {FOLDER_ICONS.map((id) => (
                            <button key={id} type="button" aria-label={id}
                                className={icon === id ? 'on' : ''} onClick={() => setIcon(id)}>
                                <FolderIcon icon={id} size={19} />
                            </button>
                        ))}
                    </div>
                </div>
                {error ? <p className="sheet-error">{error}</p> : null}
                <div className="sheet-actions">
                    {onDelete ? (
                        <button type="button" className="btn btn-ghost danger" onClick={onDelete}>
                            <Trash2 size={15} /> احذف المجلد
                        </button>
                    ) : null}
                    <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
                    <button type="button" className="btn btn-primary" onClick={save}>حفظ</button>
                </div>
            </div>
        </div>
    );
}

function BookEditor({ book, onClose, onSave }) {
    const [form, setForm] = useState({
        title: book.title || '', author: book.author || '', category: book.category || 'أخرى',
        description: book.description || '', coverColor: book.coverColor || 'emerald',
        downloadUrl: book.downloadUrl || '',
    });
    const [error, setError] = useState('');
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="sheet folder-editor" role="dialog" aria-modal="true">
                <h2 className="sheet-title">تعديل الكتاب (مالك)</h2>
                <label className="field"><span className="label">العنوان</span>
                    <input className="input" value={form.title} onChange={set('title')} /></label>
                <label className="field"><span className="label">المؤلف</span>
                    <input className="input" value={form.author} onChange={set('author')} /></label>
                <label className="field"><span className="label">التصنيف</span>
                    <select className="input" value={form.category} onChange={set('category')}>
                        {BOOK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select></label>
                <label className="field"><span className="label">النبذة</span>
                    <textarea className="input" rows={3} value={form.description} onChange={set('description')} /></label>
                <label className="field"><span className="label">رابط التنزيل العام (https)</span>
                    <input className="input" dir="ltr" value={form.downloadUrl} onChange={set('downloadUrl')}
                        placeholder="https://…" /></label>
                <div className="field"><span className="label">لون الغلاف</span>
                    <div className="cover-swatches">
                        {COVER_COLORS.map(([id, label, from, to]) => (
                            <button key={id} type="button" title={label} aria-label={label}
                                className={`cover-swatch${form.coverColor === id ? ' on' : ''}`}
                                style={{ background: `linear-gradient(150deg, ${from}, ${to})` }}
                                onClick={() => setForm((f) => ({ ...f, coverColor: id }))} />
                        ))}
                    </div>
                </div>
                {error ? <p className="sheet-error">{error}</p> : null}
                <div className="sheet-actions">
                    <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
                    <button type="button" className="btn btn-primary" onClick={() => {
                        try { onSave(form); } catch (e) { setError(e.message); }
                    }}>حفظ</button>
                </div>
            </div>
        </div>
    );
}

function ReportSheet({ book, onClose, onSubmit }) {
    const [reason, setReason] = useState('copyright');
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="sheet folder-editor" role="dialog" aria-modal="true">
                <h2 className="sheet-title">بلاغ عن «{book.title}»</h2>
                <p className="books-hint">البلاغ بيروح لصاحب التطبيق للمراجعة، ومش بيظهر لباقي المستخدمين.</p>
                <label className="field"><span className="label">السبب</span>
                    <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
                        {REPORT_REASONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select></label>
                <label className="field"><span className="label">تفاصيل (اختياري)</span>
                    <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
                {error ? <p className="sheet-error">{error}</p> : null}
                <div className="sheet-actions">
                    <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={async () => {
                        setBusy(true);
                        try { await onSubmit({ reason, note }); }
                        catch (e) { setError(e.message); setBusy(false); }
                    }}>{busy ? 'بيتبعت…' : 'ابعت البلاغ'}</button>
                </div>
            </div>
        </div>
    );
}
