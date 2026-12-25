import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Play, Pause, Plus, Trash2, Copy, Pencil, Check, X, Search, Download,
    Wifi, HardDriveDownload, FolderOpen, FileAudio, Link2, ListMusic,
    ChevronUp, ChevronDown, Shuffle, RotateCcw, AlertTriangle, Loader2,
    LibraryBig, RefreshCw, Ban,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useAudio } from '../lib/audio.jsx';
import { useNetwork, useToasts } from '../lib/hooks';
import { formatBytes } from '../lib/mushaf-audio';
import { fileUrlFor } from '../lib/downloads';
import ReciterAvatar from '../components/ReciterAvatar';
import {
    loadStore, saveStore, createPlaylist, renamePlaylist, deletePlaylist,
    duplicatePlaylist, setPlaylistSource, addItems, removeItem, moveItem,
    patchItem, itemAvailability, visibleItems, newId,
} from '../lib/recitation-playlists';
import '../styles/recitation.css';

const PENDING_KEY = 'rukn.recitation-pending-downloads.v1';
const num = (n) => Number(n || 0).toLocaleString('ar-EG');
const loadPending = () => {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') || {}; } catch (_) { return {}; }
};
const savePending = (v) => {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(v)); } catch (_) { /* quota */ }
};

export default function RecitationPage() {
    const { toast } = useToasts();
    const online = useNetwork();
    const audio = useAudio();
    const [store, setStore] = useState(() => loadStore());
    const [reciters, setReciters] = useState([]);
    const [surahs, setSurahs] = useState([]);
    const [downloaded, setDownloaded] = useState(() => new Set()); // "reciterId:surah"
    const [missingPaths, setMissingPaths] = useState(() => new Set());
    const [addTab, setAddTab] = useState('reciters');
    const [reciterQuery, setReciterQuery] = useState('');
    const [itemQuery, setItemQuery] = useState('');
    const [pickedReciter, setPickedReciter] = useState(null);
    const [pickedSurahs, setPickedSurahs] = useState(() => new Set());
    const [renaming, setRenaming] = useState('');
    const [renameText, setRenameText] = useState('');
    const [confirmDelete, setConfirmDelete] = useState('');
    const [copyIntoLibrary, setCopyIntoLibrary] = useState(false);
    const [url, setUrl] = useState('');
    const [urlInfo, setUrlInfo] = useState(null);
    const [urlBusy, setUrlBusy] = useState(false);
    const [afmt, setAfmt] = useState('mp3');
    const [bitrate, setBitrate] = useState('192');
    const [dlSnapshot, setDlSnapshot] = useState(null);
    const [downloadingSurah, setDownloadingSurah] = useState('');
    const storeRef = useRef(store);
    storeRef.current = store;

    const update = useCallback((next) => {
        const clean = saveStore(typeof next === 'function' ? next(storeRef.current) : next);
        storeRef.current = clean;
        setStore(clean);
        return clean;
    }, []);

    const active = store.playlists.find((p) => p.id === store.activeId) || store.playlists[0] || null;

    /* ---- catalogs ---- */
    useEffect(() => {
        let alive = true;
        bridge.data('mp3quran').then((d) => { if (alive && Array.isArray(d)) setReciters(d); }).catch(() => {});
        bridge.data('quran').then((d) => {
            if (alive && Array.isArray(d)) {
                setSurahs(d.map((s) => ({ n: s.Number, name: s.Name, verses: s.Number_Verses })));
            }
        }).catch(() => {});
        return () => { alive = false; };
    }, []);

    const surahName = useCallback((n) => {
        const s = surahs.find((x) => x.n === n);
        return s ? `سورة ${s.name}` : `سورة ${num(n)}`;
    }, [surahs]);

    /* ---- downloaded surahs for every reciter used in playlists ---- */
    const refreshDownloaded = useCallback(async (currentStore) => {
        const ids = new Set();
        for (const p of (currentStore || storeRef.current).playlists) {
            for (const item of p.items) if (item.kind === 'surah') ids.add(item.reciterId);
        }
        if (pickedReciter) ids.add(pickedReciter.id);
        const next = new Set();
        await Promise.all([...ids].map(async (id) => {
            try {
                const r = await bridge.audio.localList({ reciterId: id });
                for (const f of r.files || []) next.add(`${id}:${Number(String(f).replace('.mp3', ''))}`);
            } catch (_) { /* desktop only */ }
        }));
        setDownloaded(next);
        return next;
    }, [pickedReciter]);

    useEffect(() => { refreshDownloaded(); }, [store.playlists.length, pickedReciter]); // eslint-disable-line

    /* ---- missing local files ---- */
    useEffect(() => {
        const paths = [];
        for (const p of store.playlists) {
            for (const item of p.items) {
                if ((item.kind === 'local' || item.kind === 'download') && item.path) paths.push(item.path);
            }
        }
        if (!paths.length || !bridge.recitation.available()) return;
        let alive = true;
        bridge.recitation.stat([...new Set(paths)]).then((rows) => {
            if (!alive) return;
            setMissingPaths(new Set((rows || []).filter((r) => !r.exists).map((r) => r.path)));
        }).catch(() => {});
        return () => { alive = false; };
    }, [store]);

    const availabilityOf = useCallback((item) => {
        if ((item.kind === 'local' || item.kind === 'download') && item.path && missingPaths.has(item.path)) {
            return 'missing';
        }
        return itemAvailability(item, downloaded);
    }, [downloaded, missingPaths]);

    /* ---- downloads snapshot: progress + auto-add finished URL items ---- */
    useEffect(() => {
        if (!bridge.downloads.available()) return undefined;
        let alive = true;
        const applySnapshot = (snap) => {
            if (!alive || !snap) return;
            setDlSnapshot(snap);
            const pending = loadPending();
            let changed = false;
            for (const [key, meta] of Object.entries(pending)) {
                const entry = snap.index && snap.index[key];
                const job = (snap.jobs || []).find((j) => j.key === key);
                if (entry && entry.file) {
                    update((s) => addItems(s, meta.playlistId, [{
                        id: newId('it'), kind: 'download',
                        title: entry.title || meta.title || 'صوت منزّل',
                        sub: 'منزّل عبر Tuneget', path: entry.file,
                        url: meta.url || '', size: entry.size || 0, addedAt: Date.now(),
                    }]));
                    delete pending[key];
                    changed = true;
                    toast('اكتمل التنزيل وأُضيف إلى القائمة', 'ok');
                } else if (job && (job.state === 'error' || job.state === 'cancelled')) {
                    /* keep pending so retry can still auto-add */
                }
            }
            if (changed) savePending(pending);
        };
        bridge.downloads.list().then(applySnapshot).catch(() => {});
        const off = bridge.downloads.onChanged(applySnapshot);
        return () => { alive = false; if (off) off(); };
    }, [update, toast]);

    /* ---- playback ---- */
    const resolveItem = useCallback((item) => {
        const availability = availabilityOf(item);
        if (availability === 'missing') return null;
        if (item.kind === 'surah') {
            const reciter = reciters.find((r) => String(r.id) === String(item.reciterId));
            const pad = String(item.surah).padStart(3, '0');
            if (availability === 'downloaded') {
                return {
                    itemId: item.id, src: `rukn://audio/${item.reciterId}/${pad}.mp3`,
                    title: surahName(item.surah), sub: item.reciterName, local: true,
                    avatarName: item.reciterName, sourceLabel: 'منزّل',
                };
            }
            if (!reciter || !reciter.Server) return null;
            return {
                itemId: item.id, src: `${String(reciter.Server).replace(/\/$/, '')}/${pad}.mp3`,
                title: surahName(item.surah), sub: item.reciterName, local: false,
                avatarName: item.reciterName, sourceLabel: 'من الإنترنت',
            };
        }
        return {
            itemId: item.id, src: fileUrlFor(item.path),
            title: item.title, sub: item.sub || (item.kind === 'download' ? 'منزّل عبر Tuneget' : 'ملف محلي'),
            local: true, avatarName: item.title, sourceLabel: 'ملف محلي',
        };
    }, [availabilityOf, reciters, surahName]);

    const playFrom = useCallback((playlist, startItemId, position = 0) => {
        if (!playlist) return;
        const items = visibleItems(playlist, availabilityOf)
            .map(resolveItem).filter(Boolean);
        if (!items.length) {
            toast(playlist.source === 'downloaded'
                ? 'لا يوجد عنصر منزّل على الجهاز في هذه القائمة بعد'
                : 'القائمة فارغة أو عناصرها غير متاحة', 'err');
            return;
        }
        let startIndex = items.findIndex((i) => i.itemId === startItemId);
        if (startIndex < 0) startIndex = 0;
        audio.playList({
            playlistId: playlist.id, items, startIndex, position,
            source: playlist.source,
            onState: (last) => update((s) => ({ ...s, last })),
        });
    }, [audio, availabilityOf, resolveItem, toast, update]);

    const playItem = (item) => {
        if (!active) return;
        if (audio.list && audio.list.playlistId === active.id && audio.list.itemId === item.id && audio.track) {
            audio.toggle();
            return;
        }
        if (availabilityOf(item) === 'missing') {
            toast('هذا الملف غير متاح على هذا الجهاز — أعد ربطه أو احذفه من القائمة', 'err');
            return;
        }
        if (active.source === 'downloaded' && availabilityOf(item) !== 'downloaded') {
            toast('وضع «المنزّل فقط»: هذا العنصر يحتاج إنترنت ولن يُشغّل', 'err');
            return;
        }
        playFrom(active, item.id);
    };

    /* ---- playlist CRUD ---- */
    const newPlaylist = () => {
        const { store: next } = createPlaylist(storeRef.current);
        update(next);
    };

    /* ---- add surahs ---- */
    const reciterSurahs = useMemo(() => {
        if (!pickedReciter) return [];
        return String(pickedReciter.suras || '').split(',').filter(Boolean).map(Number);
    }, [pickedReciter]);

    const addSurahs = (list) => {
        if (!active || !pickedReciter || !list.length) return;
        const items = list.map((n) => ({
            id: newId('it'), kind: 'surah', surah: n,
            reciterId: pickedReciter.id, reciterName: pickedReciter.name,
            rewaya: pickedReciter.rewaya || '',
            title: surahName(n), sub: pickedReciter.name, addedAt: Date.now(),
        }));
        update((s) => addItems(s, active.id, items));
        toast(`أُضيفت ${num(items.length)} سورة بصوت ${pickedReciter.name} إلى «${active.name}»`, 'ok');
        setPickedSurahs(new Set());
    };

    const downloadSurah = async (item) => {
        const reciter = reciters.find((r) => String(r.id) === String(item.reciterId));
        if (!reciter) { toast('القارئ غير موجود في الكتالوج', 'err'); return; }
        if (online === false) { toast('لا يوجد اتصال بالإنترنت', 'err'); return; }
        setDownloadingSurah(item.id);
        try {
            await bridge.audio.download({ reciter, surahs: [item.surah] });
            await refreshDownloaded();
            toast(`نُزّلت ${surahName(item.surah)} على الجهاز`, 'ok');
        } catch (e) {
            toast(String(e.message || 'فشل التنزيل'), 'err');
        } finally {
            setDownloadingSurah('');
        }
    };

    /* ---- local files ---- */
    const addLocalFiles = async (picker) => {
        if (!active) return;
        if (!bridge.recitation.available()) {
            toast('إضافة ملفات من الجهاز متاحة في نسخة سطح المكتب', 'err');
            return;
        }
        try {
            const res = await picker();
            if (!res || res.canceled || !res.files?.length) return;
            let files = res.files;
            if (copyIntoLibrary) {
                const copied = await bridge.recitation.copyIntoLibrary(files.map((f) => f.path));
                files = copied.files;
                toast(`نُسخت الملفات داخل مكتبة رُكن (${formatBytes(copied.bytes)})`, 'ok');
            }
            const items = files.map((f) => ({
                id: newId('it'), kind: 'local', title: f.name, sub: 'ملف محلي',
                path: f.path, size: f.size || 0, addedAt: Date.now(),
            }));
            update((s) => addItems(s, active.id, items));
            toast(`أُضيف ${num(items.length)} ملف صوتي إلى «${active.name}»`, 'ok');
        } catch (e) {
            toast(String(e.message || 'تعذرت إضافة الملفات'), 'err');
        }
    };

    const relinkItem = async (item) => {
        if (!active || !bridge.recitation.available()) return;
        const res = await bridge.recitation.pickFiles().catch(() => null);
        if (!res || res.canceled || !res.files?.length) return;
        const file = res.files[0];
        update((s) => patchItem(s, active.id, item.id, {
            path: file.path, size: file.size || 0, unavailable: false,
        }));
        setMissingPaths((prev) => { const next = new Set(prev); next.delete(item.path); return next; });
        toast('أُعيد ربط الملف بنجاح', 'ok');
    };

    /* ---- URL download via Tuneget engine ---- */
    const checkUrl = async () => {
        const value = url.trim();
        if (!value) return;
        if (!bridge.downloads.available()) { toast('التنزيل متاح في نسخة سطح المكتب', 'err'); return; }
        setUrlBusy(true);
        setUrlInfo(null);
        try {
            const info = await bridge.downloads.info(value);
            setUrlInfo(info);
        } catch (e) {
            toast(String(e.message || 'تعذر قراءة الرابط — قد يكون غير مدعوم'), 'err');
        } finally {
            setUrlBusy(false);
        }
    };

    const enqueueUrl = async () => {
        const value = url.trim();
        if (!active || !value) return;
        if (!/^https?:\/\//i.test(value)) { toast('الصق رابطًا صحيحًا يبدأ بـ http', 'err'); return; }
        setUrlBusy(true);
        try {
            const entries = urlInfo && Array.isArray(urlInfo.entries) && urlInfo.entries.length
                ? urlInfo.entries.slice(0, 100)
                : [{ url: value, title: (urlInfo && urlInfo.title) || value }];
            const pending = loadPending();
            const items = entries.map((entry) => {
                const key = `recitation:${active.id}:${newId('dl')}`;
                pending[key] = { playlistId: active.id, title: entry.title || value, url: entry.url || value };
                return {
                    key, title: entry.title || value, url: entry.url || value,
                    source: 'recitation', mode: 'audio', afmt, bitrate,
                };
            });
            savePending(pending);
            const res = await bridge.downloads.enqueue(items, { mode: 'audio', afmt, bitrate });
            if (res.rejected?.length && !res.added?.length) {
                for (const item of items) delete pending[item.key];
                savePending(pending);
                toast(res.rejected[0].reason || 'تعذر بدء التنزيل', 'err');
                return;
            }
            toast('بدأ التنزيل عبر Tuneget — سيُضاف الصوت إلى القائمة تلقائيًا عند اكتماله', 'ok');
            setUrl('');
            setUrlInfo(null);
            const snap = await bridge.downloads.list().catch(() => null);
            if (snap) setDlSnapshot(snap);
        } catch (e) {
            toast(String(e.message || 'تعذر بدء التنزيل'), 'err');
        } finally {
            setUrlBusy(false);
        }
    };

    const recitationJobs = useMemo(() => (dlSnapshot?.jobs || [])
        .filter((j) => String(j.key).startsWith('recitation:'))
        .slice(-6).reverse(), [dlSnapshot]);

    const filteredReciters = useMemo(() => {
        const q = reciterQuery.trim();
        const list = q ? reciters.filter((r) => r.name.includes(q) || String(r.rewaya || '').includes(q)) : reciters;
        return list.slice(0, 60);
    }, [reciters, reciterQuery]);

    const shownItems = useMemo(() => {
        if (!active) return [];
        let items = visibleItems(active, availabilityOf);
        const q = itemQuery.trim();
        if (q) items = items.filter((i) => `${i.title} ${i.sub}`.includes(q));
        return items;
    }, [active, availabilityOf, itemQuery]);

    const counts = useMemo(() => {
        if (!active) return { total: 0, downloaded: 0, online: 0, missing: 0 };
        const c = { total: active.items.length, downloaded: 0, online: 0, missing: 0 };
        for (const item of active.items) c[availabilityOf(item)] += 1;
        return c;
    }, [active, availabilityOf]);

    const last = store.last;
    const lastPlaylist = last ? store.playlists.find((p) => p.id === last.playlistId) : null;

    return (
        <div className="page recitation-page">
            <div className="rec-head">
                <div>
                    <h1><ListMusic size={22} /> التلاوة</h1>
                    <p>قوائمك الخاصة: اخلط سورًا من قراء مختلفين وملفات من جهازك وأصواتًا منزّلة من روابط — في قائمة واحدة.</p>
                </div>
                {lastPlaylist && last.itemId ? (
                    <button className="btn btn-primary rec-resume"
                        onClick={() => { update((s) => ({ ...s, activeId: lastPlaylist.id })); playFrom(lastPlaylist, last.itemId, last.position || 0); }}>
                        <RotateCcw size={15} /> استئناف آخر تشغيل
                    </button>
                ) : null}
            </div>

            <div className="rec-grid">
                {/* playlists column */}
                <section className="card rec-col rec-playlists" aria-label="قوائم التلاوة">
                    <div className="rec-col-head">
                        <b>قوائمي ({num(store.playlists.length)})</b>
                        <button className="btn btn-primary btn-sm" onClick={newPlaylist}>
                            <Plus size={14} /> قائمة جديدة
                        </button>
                    </div>
                    {store.playlists.length === 0 ? (
                        <div className="rec-empty">
                            <ListMusic size={30} />
                            <b>لا قوائم بعد</b>
                            <span>أنشئ أول قائمة، ثم أضف سورًا من أي قارئ أو ملفات من جهازك.</span>
                            <button className="btn btn-primary btn-sm" onClick={newPlaylist}>إنشاء قائمة</button>
                        </div>
                    ) : store.playlists.map((p) => (
                        <div key={p.id} className={`rec-playlist${active && p.id === active.id ? ' on' : ''}`}>
                            <button className="rec-playlist-main" onClick={() => update((s) => ({ ...s, activeId: p.id }))}>
                                <span className="rec-playlist-ico"><ListMusic size={16} /></span>
                                <span className="grow">
                                    <b>{p.name}</b>
                                    <small>{num(p.items.length)} عنصر · {p.source === 'downloaded' ? 'المنزّل فقط' : 'من الإنترنت'}</small>
                                </span>
                            </button>
                            <span className="rec-playlist-actions">
                                <button title="تكرار القائمة" aria-label="تكرار القائمة"
                                    onClick={() => update(duplicatePlaylist(storeRef.current, p.id).store)}><Copy size={13} /></button>
                                <button title="حذف القائمة" aria-label="حذف القائمة"
                                    onClick={() => setConfirmDelete(p.id)}><Trash2 size={13} /></button>
                            </span>
                            {confirmDelete === p.id ? (
                                <span className="rec-confirm">
                                    حذف «{p.name}»؟
                                    <button onClick={() => { update((s) => deletePlaylist(s, p.id)); setConfirmDelete(''); }}>حذف</button>
                                    <button onClick={() => setConfirmDelete('')}>إلغاء</button>
                                </span>
                            ) : null}
                        </div>
                    ))}
                    <p className="rec-note">
                        تُزامَن أسماء القوائم وترتيب عناصر القراء/السور فقط — لا ملفات صوت ولا مسارات جهازك.
                    </p>
                </section>

                {/* active playlist column */}
                <section className="card rec-col rec-items" aria-label="عناصر القائمة">
                    {!active ? (
                        <div className="rec-empty"><b>أنشئ قائمة لتبدأ</b></div>
                    ) : (
                        <>
                            <div className="rec-active-head">
                                {renaming === active.id ? (
                                    <span className="rec-rename">
                                        <input value={renameText} autoFocus
                                            onChange={(e) => setRenameText(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') { update((s) => renamePlaylist(s, active.id, renameText)); setRenaming(''); }
                                            }} aria-label="اسم القائمة" />
                                        <button aria-label="حفظ الاسم" onClick={() => { update((s) => renamePlaylist(s, active.id, renameText)); setRenaming(''); }}><Check size={15} /></button>
                                        <button aria-label="إلغاء" onClick={() => setRenaming('')}><X size={15} /></button>
                                    </span>
                                ) : (
                                    <h2>{active.name}
                                        <button className="rec-icon-btn" title="إعادة تسمية" aria-label="إعادة تسمية"
                                            onClick={() => { setRenaming(active.id); setRenameText(active.name); }}>
                                            <Pencil size={13} />
                                        </button>
                                    </h2>
                                )}
                                <span className="rec-counts">
                                    {num(counts.total)} عنصر · {num(counts.downloaded)} منزّل · {num(counts.online)} يحتاج نت
                                    {counts.missing ? ` · ${num(counts.missing)} غير متاح` : ''}
                                </span>
                            </div>

                            <div className="rec-source" role="group" aria-label="مصدر التشغيل">
                                <button className={active.source === 'online' ? 'on' : ''}
                                    onClick={() => update((s) => setPlaylistSource(s, active.id, 'online'))}>
                                    <Wifi size={14} /> من الإنترنت
                                    <small>يظهر الكل ويشغّل online</small>
                                </button>
                                <button className={active.source === 'downloaded' ? 'on' : ''}
                                    onClick={() => update((s) => setPlaylistSource(s, active.id, 'downloaded'))}>
                                    <HardDriveDownload size={14} /> المنزّل فقط
                                    <small>فقط ما على الجهاز — بلا نت</small>
                                </button>
                            </div>

                            <div className="rec-toolbar">
                                <button className="btn btn-primary btn-sm" onClick={() => playFrom(active)}>
                                    <Play size={14} /> تشغيل الكل
                                </button>
                                <button className="btn btn-ghost btn-sm" onClick={() => {
                                    audio.setShuffle(true);
                                    const items = visibleItems(active, availabilityOf);
                                    if (items.length) playFrom(active, items[Math.floor(Math.random() * items.length)].id);
                                }}>
                                    <Shuffle size={14} /> عشوائي
                                </button>
                                <label className="rec-search">
                                    <Search size={14} />
                                    <input value={itemQuery} onChange={(e) => setItemQuery(e.target.value)}
                                        placeholder="بحث في القائمة…" aria-label="بحث في القائمة" />
                                </label>
                            </div>

                            <div className="rec-item-list">
                                {shownItems.length === 0 ? (
                                    <div className="rec-empty">
                                        <b>{active.source === 'downloaded' ? 'لا عناصر منزّلة على الجهاز بعد' : 'القائمة فارغة'}</b>
                                        <span>{active.source === 'downloaded'
                                            ? 'نزّل سورًا أو أضف ملفات محلية، أو بدّل إلى «من الإنترنت».'
                                            : 'أضف من عمود الإضافة: سور قارئ، ملف من جهازك، أو رابط.'}</span>
                                    </div>
                                ) : shownItems.map((item, idx) => {
                                    const availability = availabilityOf(item);
                                    const isCurrent = audio.list && audio.list.playlistId === active.id
                                        && audio.list.itemId === item.id;
                                    return (
                                        <div key={item.id}
                                            className={`rec-item${isCurrent ? ' current' : ''}${availability === 'missing' ? ' missing' : ''}`}>
                                            <span className="rec-item-num">{num(idx + 1)}</span>
                                            <ReciterAvatar size={38}
                                                name={item.kind === 'surah' ? item.reciterName : item.title}
                                                kind={item.kind === 'surah' ? 'surah' : 'file'} />
                                            <span className="grow rec-item-meta">
                                                <b>{item.kind === 'surah' ? surahName(item.surah) : item.title}</b>
                                                <small>
                                                    {item.kind === 'surah' ? `${item.reciterName}${item.rewaya ? ` · ${item.rewaya}` : ''}` : item.sub}
                                                    {item.size ? ` · ${formatBytes(item.size)}` : ''}
                                                </small>
                                            </span>
                                            {availability === 'downloaded'
                                                ? <span className="gp-badge ok">منزّل</span>
                                                : availability === 'online'
                                                    ? <span className="gp-badge net">يحتاج نت</span>
                                                    : <span className="gp-badge bad">غير متاح على هذا الجهاز</span>}
                                            {item.kind === 'surah' && availability === 'online' ? (
                                                <button className="rec-icon-btn" title="تنزيل على الجهاز" aria-label="تنزيل على الجهاز"
                                                    disabled={downloadingSurah === item.id}
                                                    onClick={() => downloadSurah(item)}>
                                                    {downloadingSurah === item.id
                                                        ? <Loader2 size={14} className="spinner" /> : <Download size={14} />}
                                                </button>
                                            ) : null}
                                            {availability === 'missing' && item.kind !== 'external' ? (
                                                <button className="btn btn-ghost btn-sm" onClick={() => relinkItem(item)}>
                                                    <RefreshCw size={13} /> إعادة ربط
                                                </button>
                                            ) : null}
                                            <button className="rec-play-btn" onClick={() => playItem(item)}
                                                aria-label={isCurrent && audio.playing ? 'إيقاف مؤقت' : 'تشغيل'}
                                                title={isCurrent && audio.playing ? 'إيقاف مؤقت' : 'تشغيل'}>
                                                {isCurrent && audio.playing ? <Pause size={15} /> : <Play size={15} />}
                                            </button>
                                            <span className="rec-item-actions">
                                                <button title="نقل لأعلى" aria-label="نقل لأعلى"
                                                    onClick={() => update((s) => moveItem(s, active.id, item.id, -1))}><ChevronUp size={13} /></button>
                                                <button title="نقل لأسفل" aria-label="نقل لأسفل"
                                                    onClick={() => update((s) => moveItem(s, active.id, item.id, 1))}><ChevronDown size={13} /></button>
                                                <button title="إزالة من القائمة" aria-label="إزالة من القائمة"
                                                    onClick={() => update((s) => removeItem(s, active.id, item.id))}><Trash2 size={13} /></button>
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </section>

                {/* add column */}
                <section className="card rec-col rec-add" aria-label="إضافة إلى القائمة">
                    <div className="rec-add-tabs" role="tablist" aria-label="طريقة الإضافة">
                        <button role="tab" aria-selected={addTab === 'reciters'}
                            className={addTab === 'reciters' ? 'on' : ''} onClick={() => setAddTab('reciters')}>
                            قراء وسور
                        </button>
                        <button role="tab" aria-selected={addTab === 'local'}
                            className={addTab === 'local' ? 'on' : ''} onClick={() => setAddTab('local')}>
                            ملف من جهازي
                        </button>
                        <button role="tab" aria-selected={addTab === 'url'}
                            className={addTab === 'url' ? 'on' : ''} onClick={() => setAddTab('url')}>
                            رابط
                        </button>
                    </div>

                    {addTab === 'reciters' ? (
                        <div className="rec-add-body">
                            <label className="rec-search wide">
                                <Search size={14} />
                                <input value={reciterQuery} onChange={(e) => setReciterQuery(e.target.value)}
                                    placeholder="ابحث عن قارئ…" aria-label="بحث عن قارئ" />
                            </label>
                            <div className="rec-reciters">
                                {filteredReciters.map((r) => (
                                    <button key={r.id}
                                        className={`rec-reciter${pickedReciter && pickedReciter.id === r.id ? ' on' : ''}`}
                                        onClick={() => { setPickedReciter(r); setPickedSurahs(new Set()); }}>
                                        <ReciterAvatar name={r.name} size={34} />
                                        <span className="grow">
                                            <b>{r.name}</b>
                                            <small>{r.rewaya} · {num(String(r.suras || '').split(',').filter(Boolean).length)} سورة</small>
                                        </span>
                                    </button>
                                ))}
                                {filteredReciters.length === 0 ? <p className="rec-note">لا قارئ بهذا الاسم.</p> : null}
                            </div>
                            {pickedReciter ? (
                                <div className="rec-surah-pick">
                                    <div className="rec-surah-head">
                                        <b>{pickedReciter.name}</b>
                                        <span>
                                            <button className="btn btn-ghost btn-sm"
                                                onClick={() => addSurahs(reciterSurahs)}>
                                                <LibraryBig size={13} /> إضافة القرآن كله
                                            </button>
                                            <button className="btn btn-primary btn-sm" disabled={!pickedSurahs.size}
                                                onClick={() => addSurahs([...pickedSurahs].sort((a, b) => a - b))}>
                                                إضافة المحدد ({num(pickedSurahs.size)})
                                            </button>
                                        </span>
                                    </div>
                                    <div className="rec-surah-grid">
                                        {reciterSurahs.map((n) => {
                                            const on = pickedSurahs.has(n);
                                            const isDownloaded = downloaded.has(`${pickedReciter.id}:${n}`);
                                            return (
                                                <button key={n} className={`rec-surah${on ? ' on' : ''}`}
                                                    aria-pressed={on}
                                                    onClick={() => setPickedSurahs((prev) => {
                                                        const next = new Set(prev);
                                                        if (next.has(n)) next.delete(n); else next.add(n);
                                                        return next;
                                                    })}>
                                                    <span>{surahName(n).replace('سورة ', '')}</span>
                                                    <small>{num(n)}{isDownloaded ? ' · منزّلة' : ''}</small>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <p className="rec-note">تقدر تخلط: أضف سورًا من هذا القارئ، ثم اختر قارئًا آخر وأضف سورًا أخرى لنفس القائمة.</p>
                                </div>
                            ) : <p className="rec-note">اختر قارئًا لتحديد سوره أو إضافة القرآن كله بصوته.</p>}
                        </div>
                    ) : null}

                    {addTab === 'local' ? (
                        <div className="rec-add-body">
                            <p className="rec-note">
                                أضف ملفات صوت من جهازك (تلاوات، محاضرات…) وتختلط في نفس القائمة وتشتغل دون نت.
                                افتراضيًا نحفظ مرجع الملف فقط دون نسخه؛ لو نقلته أو حذفته سيظهر «غير متاح» ويمكنك إعادة ربطه.
                            </p>
                            <label className="gp-check rec-copy-check">
                                <input type="checkbox" checked={copyIntoLibrary}
                                    onChange={(e) => setCopyIntoLibrary(e.target.checked)} />
                                انسخ الملفات داخل مكتبة رُكن (تأخذ مساحة إضافية بحجم الملفات، لكنها تبقى حتى لو نُقل الأصل)
                            </label>
                            <div className="rec-local-actions">
                                <button className="btn btn-primary btn-sm"
                                    onClick={() => addLocalFiles(() => bridge.recitation.pickFiles())}>
                                    <FileAudio size={14} /> اختيار ملف / ملفات
                                </button>
                                <button className="btn btn-ghost btn-sm"
                                    onClick={() => addLocalFiles(() => bridge.recitation.pickFolder())}>
                                    <FolderOpen size={14} /> اختيار مجلد
                                </button>
                            </div>
                            {!bridge.recitation.available() ? (
                                <p className="rec-warn"><AlertTriangle size={13} /> إضافة ملفات الجهاز متاحة في نسخة سطح المكتب.</p>
                            ) : null}
                        </div>
                    ) : null}

                    {addTab === 'url' ? (
                        <div className="rec-add-body">
                            <p className="rec-note">
                                الصق رابط فيديو/قائمة (YouTube وغيره) أو رابط صوت مباشر، وسيُنزّله محرك Tuneget
                                صوتًا فقط ويضيفه تلقائيًا إلى «{active ? active.name : 'القائمة'}».
                            </p>
                            <label className="rec-search wide">
                                <Link2 size={14} />
                                <input value={url} onChange={(e) => { setUrl(e.target.value); setUrlInfo(null); }}
                                    placeholder="https://…" aria-label="رابط التنزيل" dir="ltr" />
                            </label>
                            <div className="rec-url-opts">
                                <label>الصيغة
                                    <select value={afmt} onChange={(e) => setAfmt(e.target.value)} aria-label="صيغة الصوت">
                                        <option value="mp3">MP3</option>
                                        <option value="m4a">M4A</option>
                                        <option value="opus">Opus</option>
                                        <option value="best">الأفضل</option>
                                    </select>
                                </label>
                                <label>الجودة
                                    <select value={bitrate} onChange={(e) => setBitrate(e.target.value)} aria-label="جودة الصوت">
                                        {['128', '192', '256', '320'].map((b) => (
                                            <option key={b} value={b}>{num(b)} kbps</option>
                                        ))}
                                    </select>
                                </label>
                                <button className="btn btn-ghost btn-sm" disabled={urlBusy || !url.trim()} onClick={checkUrl}>
                                    {urlBusy ? <Loader2 size={13} className="spinner" /> : <Search size={13} />} فحص الرابط
                                </button>
                            </div>
                            {urlInfo ? (
                                <p className="rec-url-info">
                                    <Check size={13} /> {urlInfo.title || 'رابط صالح'}
                                    {Array.isArray(urlInfo.entries) && urlInfo.entries.length
                                        ? ` · قائمة فيها ${num(urlInfo.entries.length)} عنصر` : ''}
                                </p>
                            ) : null}
                            <div className="rec-url-actions">
                                <button className="btn btn-primary btn-sm" disabled={urlBusy || !url.trim() || !active}
                                    onClick={enqueueUrl}>
                                    <Download size={14} /> تنزيل صوتًا وإضافة للقائمة
                                </button>
                                <button className="btn btn-ghost btn-sm"
                                    onClick={async () => {
                                        const res = await bridge.downloads.chooseFolder().catch(() => null);
                                        if (res && !res.canceled) {
                                            toast('حُفظ مجلد التنزيل', 'ok');
                                            if (res.snapshot) setDlSnapshot(res.snapshot);
                                        }
                                    }}>
                                    <FolderOpen size={14} /> مجلد الحفظ
                                </button>
                            </div>
                            {dlSnapshot && dlSnapshot.folder ? (
                                <p className="rec-note" dir="ltr">{dlSnapshot.folder}</p>
                            ) : null}
                            {dlSnapshot && dlSnapshot.engine && !dlSnapshot.engine.available ? (
                                <p className="rec-warn"><AlertTriangle size={13} /> محرك Tuneget غير متاح في هذه النسخة، فلا يمكن تنزيل الروابط الآن.</p>
                            ) : null}
                            {recitationJobs.length ? (
                                <div className="rec-jobs">
                                    {recitationJobs.map((job) => (
                                        <div key={job.id} className="rec-job">
                                            <span className="grow">
                                                <b>{job.title}</b>
                                                <small>
                                                    {job.state === 'done' ? 'اكتمل'
                                                        : job.state === 'error' ? (job.error || 'فشل التنزيل')
                                                            : job.state === 'cancelled' ? 'أُلغي'
                                                                : job.state === 'paused' ? 'متوقف مؤقتًا'
                                                                    : job.state === 'queued' ? 'في الانتظار'
                                                                        : `جاري التنزيل ${num(Math.round(job.pct || 0))}٪`}
                                                </small>
                                                {['downloading', 'queued'].includes(job.state) ? (
                                                    <span className="rec-job-bar"><span style={{ width: `${job.pct || 0}%` }} /></span>
                                                ) : null}
                                            </span>
                                            {['downloading', 'queued', 'paused'].includes(job.state) ? (
                                                <button className="rec-icon-btn" title="إلغاء التنزيل" aria-label="إلغاء التنزيل"
                                                    onClick={() => bridge.downloads.cancel(job.id).then(setDlSnapshot).catch(() => {})}>
                                                    <Ban size={14} />
                                                </button>
                                            ) : null}
                                            {['error', 'cancelled', 'paused'].includes(job.state) ? (
                                                <button className="rec-icon-btn" title="إعادة المحاولة" aria-label="إعادة المحاولة"
                                                    onClick={() => bridge.downloads.retry(job.id).then(setDlSnapshot).catch(() => {})}>
                                                    <RefreshCw size={14} />
                                                </button>
                                            ) : null}
                                        </div>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </section>
            </div>
        </div>
    );
}
