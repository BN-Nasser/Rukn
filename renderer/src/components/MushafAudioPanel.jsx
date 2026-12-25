import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Play, Download, Trash2, Star, Search, X, CheckCircle2, Loader2, WifiOff,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings, useToasts, useNetwork } from '../lib/hooks';
import {
    AYAH_RECITERS, SURAH_ONLY_RIWAYAT, CONTENT_PACKAGES, EXCLUDED_PACKAGES, SPEEDS,
    REPEAT_CHOICES, DELAY_CHOICES, AYAH_COUNTS, TOTAL_AYAHS,
    ayahReciterById, qualityOf, ayahLocalKey, expandRange, surahRange,
    juzRange, rangeLabel, estimateAyahBytes, formatBytes,
    normalizeAudioSettings, loadFavorites, toggleFavorite, loadRecent,
    clampSurah, clampAyah, globalIndex,
} from '../lib/mushaf-audio';
import '../styles/mushaf-audio.css';

const num = (n) => Number(n).toLocaleString('ar-EG');

/* Premium mushaf audio panel: flexible range builder (ayah / selected
 * range / page / surah / juz / wird / from-to across surahs), reciter
 * picker with riwaya + style + quality + favorites/recent, repeat and
 * speed settings, and per-ayah offline downloads with size estimate,
 * progress, cancel and resume (existing files are skipped).
 * Used inside the mushaf reader and in Settings (mode="settings"). */
export default function MushafAudioPanel({ context = null, onPlay = null }) {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const online = useNetwork();
    const cfg = normalizeAudioSettings(settings || {});
    const reciter = ayahReciterById(cfg.reciterId);
    const quality = qualityOf(reciter, cfg.bitrate);
    const localKey = ayahLocalKey(reciter, cfg.bitrate);

    const [preset, setPreset] = useState(context?.rangeAyahs?.length > 1 ? 'selected' : 'ayah');
    const [from, setFrom] = useState(context?.selected || { s: 2, a: 137 });
    const [to, setTo] = useState(context?.selected || { s: 2, a: 138 });
    const [search, setSearch] = useState('');
    const [favorites, setFavorites] = useState(() => loadFavorites());
    const [recent] = useState(() => loadRecent());
    const [localInfo, setLocalInfo] = useState({ count: 0, bytes: 0 });
    const [downloading, setDownloading] = useState(null);
    const [progress, setProgress] = useState(null);
    const [confirmDl, setConfirmDl] = useState(null); // {label, ayahs}
    const [storage, setStorage] = useState(null);
    const [packs, setPacks] = useState({});
    const [packsBytes, setPacksBytes] = useState(0);
    const [packBusy, setPackBusy] = useState(null);
    const mounted = useRef(true);
    useEffect(() => () => { mounted.current = false; }, []);

    const surahNameOf = useCallback(
        (s) => (context?.surahNames?.[s - 1] ? `سورة ${context.surahNames[s - 1]}` : `سورة ${num(s)}`),
        [context],
    );

    const refreshLocal = useCallback(() => {
        bridge.audio.ayahList({ key: localKey })
            .then((r) => { if (mounted.current) setLocalInfo(r || { count: 0, bytes: 0 }); })
            .catch(() => {});
        bridge.audio.storage()
            .then((r) => { if (mounted.current) setStorage(r); })
            .catch(() => {});
        bridge.packages.list()
            .then((r) => {
                if (!mounted.current) return;
                const map = {};
                for (const x of r.packages || []) map[x.id] = x.bytes;
                setPacks(map);
                setPacksBytes(r.totalBytes || 0);
            })
            .catch(() => {});
    }, [localKey]);
    useEffect(() => { refreshLocal(); }, [refreshLocal]);

    useEffect(() => bridge.audio.onProgress((p) => {
        if (p && p.kind === 'ayah' && mounted.current) setProgress(p);
    }), []);

    const ayahs = useMemo(() => {
        if (!context) return expandRange(from, to);
        switch (preset) {
            case 'ayah': return context.selected ? [context.selected] : [];
            case 'selected': return context.rangeAyahs?.length ? context.rangeAyahs
                : (context.selected ? [context.selected] : []);
            case 'page': return context.pageAyahs || [];
            case 'surah': return surahRange(context.surah || 1);
            case 'juz': return juzRange(context.juz || 1);
            case 'wird': return context.wirdAyahs || [];
            case 'custom': return expandRange(from, to);
            default: return [];
        }
    }, [preset, context, from, to]);

    const presets = [
        ['ayah', 'الآية المحددة'],
        ['selected', 'النطاق المحدد'],
        ['page', 'الصفحة'],
        ['surah', 'السورة'],
        ['juz', `الجزء ${num(context?.juz || 1)}`],
        ...(context?.wirdAyahs?.length ? [['wird', 'الورد']] : []),
        ['custom', 'من — إلى'],
    ];

    const reciters = useMemo(() => {
        const q = search.trim();
        let list = AYAH_RECITERS.filter((r) =>
            (!q || r.name.includes(q) || r.style.includes(q)));
        const rank = (r) => (favorites.includes(r.id) ? 0 : recent.includes(r.id) ? 1 : 2);
        list = [...list].sort((a, b) => rank(a) - rank(b));
        return list;
    }, [search, favorites, recent]);

    const startDownload = async (label, list) => {
        if (online === false) { toast('لا يوجد اتصال بالإنترنت', 'err'); return; }
        setConfirmDl(null);
        setDownloading(label);
        setProgress({ done: 0, total: list.length, failed: 0, bytes: 0 });
        try {
            const r = await bridge.audio.ayahDownload({
                key: localKey, edition: quality.edition, bitrate: quality.bitrate,
                ayahs: list.map((x) => ({ ...x, g: globalIndex(x.s, x.a) })),
            });
            const failed = Array.isArray(r.failed) ? r.failed.length : Number(r.failed) || 0;
            toast(r.cancelled ? 'أُلغي التنزيل — ما نُزّل محفوظ ويمكن الاستئناف'
                : failed ? `اكتمل التنزيل مع فشل ${num(failed)} آية`
                    : `تم تنزيل ${label} محلياً (${num(r.done)} آية)`,
            r.cancelled || failed ? 'info' : 'ok');
        } catch (e) {
            toast(String(e.message || 'فشل التنزيل'), 'err');
        } finally {
            if (mounted.current) { setDownloading(null); setProgress(null); refreshLocal(); }
        }
    };

    const askDownload = (label, list) => {
        if (!list.length) return;
        setConfirmDl({ label, ayahs: list });
    };

    const dlButtons = [
        ['النطاق الحالي', ayahs],
        [`سورة ${context?.surahNames?.[(context?.surah || 1) - 1] || num(context?.surah || 1)}`,
            surahRange(context?.surah || 1)],
        [`الجزء ${num(context?.juz || 1)}`, juzRange(context?.juz || 1)],
        ['المصحف كاملاً', expandRange({ s: 1, a: 1 }, { s: 114, a: 6 })],
    ];

    return (
        <div className="ma-panel">
            {context ? (
                <div className="ma-group">
                    <p className="ma-label">نطاق التشغيل — يقف عند نهايته</p>
                    <div className="ma-chips" role="group" aria-label="نطاق التشغيل">
                        {presets.map(([v, label]) => (
                            <button key={v} className={`ma-chip${preset === v ? ' on' : ''}`}
                                onClick={() => setPreset(v)}>{label}</button>
                        ))}
                    </div>
                    {preset === 'custom' ? (
                        <div className="ma-grid2">
                            {[['من', from, setFrom], ['إلى', to, setTo]].map(([label, val, set]) => (
                                <div key={label} className="ma-field">{label}
                                    <select value={val.s} aria-label={`${label} سورة`}
                                        onChange={(e) => set({ s: clampSurah(e.target.value), a: 1 })}>
                                        {Array.from({ length: 114 }, (_, i) => i + 1).map((s) => (
                                            <option key={s} value={s}>
                                                {num(s)}. {context.surahNames?.[s - 1] || `سورة ${num(s)}`}
                                            </option>
                                        ))}
                                    </select>
                                    <input type="number" min="1" max={AYAH_COUNTS[val.s - 1]} value={val.a}
                                        aria-label={`${label} آية`}
                                        onChange={(e) => set({ s: val.s, a: clampAyah(val.s, e.target.value) })} />
                                </div>
                            ))}
                        </div>
                    ) : null}
                    <p className="ma-note">
                        {ayahs.length
                            ? `${rangeLabel(ayahs, (s) => surahNameOf(s))} · ${num(ayahs.length)} آية`
                            : 'حدّد آية أولاً'}
                        {' — '}لتحديد نطاق: اضغط آية ثم Shift+اضغط آية أخرى.
                    </p>
                    <button className="ma-btn primary" disabled={!ayahs.length}
                        onClick={() => onPlay && onPlay(ayahs)}>
                        <Play size={15} /> تشغيل {preset === 'ayah' ? 'الآية' : 'النطاق'} فقط
                    </button>
                </div>
            ) : null}

            <div className="ma-group">
                <p className="ma-label">القارئ — حفص عن عاصم</p>
                <div style={{ position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', insetInlineStart: 9, top: 10, opacity: .55 }} />
                    <input className="ma-search" style={{ paddingInlineStart: 30 }}
                        placeholder="ابحث عن قارئ…" value={search}
                        onChange={(e) => setSearch(e.target.value)} aria-label="بحث عن قارئ" />
                </div>
                <div className="ma-reciters">
                    {reciters.map((r) => (
                        <div key={r.id} className={`ma-reciter${r.id === reciter.id ? ' on' : ''}`}
                            role="button" tabIndex={0}
                            onClick={() => setSetting('mushaf_reciter_id', r.id)}
                            onKeyDown={(e) => { if (e.key === 'Enter') setSetting('mushaf_reciter_id', r.id); }}>
                            <span className="ma-avatar">{r.name.replace(/^ال/, '').charAt(0)}</span>
                            <span style={{ flex: 1, minWidth: 0 }}>
                                <span className="ma-reciter-name">{r.name}</span>
                                <span className="ma-reciter-meta" style={{ display: 'block' }}>
                                    {r.riwaya} · {r.style} · {r.qualities.map((x) => `${num(x.bitrate)}`).join('/')} kbps
                                </span>
                            </span>
                            {recent.includes(r.id) && r.id !== reciter.id
                                ? <span className="ma-badge">أخيراً</span> : null}
                            <button className="ma-fav" aria-label="مفضل"
                                onClick={(e) => { e.stopPropagation(); setFavorites(toggleFavorite(r.id)); }}>
                                <Star size={15} fill={favorites.includes(r.id) ? 'currentColor' : 'none'} />
                            </button>
                        </div>
                    ))}
                    {!reciters.length ? <p className="ma-note">لا قراء مطابقون.</p> : null}
                </div>
                <p className="ma-note">
                    كل التلاوات هنا بحفص عن عاصم من شبكة Islamic Network
                    (AlQuran Cloud) بشروطها: استخدام مجاني غير تجاري مع ذكر القارئ.
                    القراءات الأخرى ({SURAH_ONLY_RIWAYAT.slice(0, 3).join('، ')}…)
                    غير مضافة لعدم وجود مصدر مرخّص بوضوح.
                </p>
                <div className="ma-field">جودة الصوت
                    <select value={quality.bitrate} aria-label="جودة الصوت"
                        onChange={(e) => setSetting('mushaf_audio_bitrate', Number(e.target.value))}>
                        {reciter.qualities.map((x) => (
                            <option key={x.bitrate} value={x.bitrate}>{num(x.bitrate)} kbps</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="ma-group">
                <p className="ma-label">التكرار والسرعة والوقفة</p>
                <div className="ma-grid2">
                    <div className="ma-field">السرعة
                        <select value={cfg.speed} aria-label="سرعة التشغيل"
                            onChange={(e) => setSetting('mushaf_audio_speed', Number(e.target.value))}>
                            {SPEEDS.map((s) => <option key={s} value={s}>{String(s).replace('.', '٫')}×</option>)}
                        </select>
                    </div>
                    <div className="ma-field">وقفة بين التكرار
                        <select value={cfg.delaySec} aria-label="وقفة بين التكرار"
                            onChange={(e) => setSetting('mushaf_audio_delay', Number(e.target.value))}>
                            {DELAY_CHOICES.map((v) => (
                                <option key={v} value={v}>{v === 0 ? 'بدون' : `${num(v)} ثوانٍ`}</option>))}
                        </select>
                    </div>
                    <div className="ma-field">تكرار كل آية
                        <select value={cfg.repeatEach} aria-label="تكرار كل آية"
                            onChange={(e) => setSetting('mushaf_repeat_each',
                                e.target.value === 'inf' ? 'inf' : Number(e.target.value))}>
                            {REPEAT_CHOICES.map((v) => (
                                <option key={v} value={v}>{v === 1 ? 'مرة واحدة' : v === 'inf' ? 'بلا نهاية ∞' : `${num(v)} مرات`}</option>))}
                        </select>
                    </div>
                    <div className="ma-field">تكرار النطاق
                        <select value={cfg.repeatRange} aria-label="تكرار النطاق"
                            onChange={(e) => setSetting('mushaf_repeat_range',
                                e.target.value === 'inf' ? 'inf' : Number(e.target.value))}>
                            {REPEAT_CHOICES.map((v) => (
                                <option key={v} value={v}>{v === 1 ? 'مرة واحدة' : v === 'inf' ? 'بلا نهاية ∞' : `${num(v)} مرات`}</option>))}
                        </select>
                    </div>
                </div>
                <div className="ma-toggle-row">
                    <span>متابعة الآية الجارية وتقليب الصفحة تلقائياً</span>
                    <button className={`ma-chip${cfg.autoFollow ? ' on' : ''}`}
                        onClick={() => setSetting('mushaf_audio_follow', !cfg.autoFollow)}>
                        {cfg.autoFollow ? 'مفعّل' : 'متوقف'}
                    </button>
                </div>
                <div className="ma-toggle-row">
                    <span>المتابعة للسورة التالية بعد نهاية النطاق</span>
                    <button className={`ma-chip${cfg.continueNext ? ' on' : ''}`}
                        onClick={() => setSetting('mushaf_audio_continue', !cfg.continueNext)}>
                        {cfg.continueNext ? 'مفعّل' : 'متوقف — يقف عند النهاية'}
                    </button>
                </div>
                <div className="ma-field">الوقوف عند
                    <select value={cfg.stopAt} aria-label="الوقوف عند"
                        onChange={(e) => setSetting('mushaf_audio_stop_at', e.target.value)}>
                        <option value="range">نهاية النطاق المحدد</option>
                        <option value="page">نهاية الصفحة</option>
                        <option value="surah">نهاية السورة</option>
                    </select>
                </div>
            </div>

            <div className="ma-group">
                <p className="ma-label">التنزيل للاستماع دون إنترنت</p>
                <p className="ma-note">
                    {localInfo.count
                        ? <><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> منزّل محلياً: {num(localInfo.count)} من {num(TOTAL_AYAHS)} آية ({formatBytes(localInfo.bytes)}) — التشغيل يفضّل المحلي دائماً.</>
                        : 'لا آيات منزّلة لهذا القارئ بعد. التنزيل عند الطلب فقط ولا يُرفق مع البرنامج.'}
                </p>
                {online === false ? (
                    <p className="ma-warn"><WifiOff size={13} style={{ verticalAlign: -2 }} /> وضع عدم الاتصال — التنزيل يحتاج إنترنت، والمنزّل يعمل.</p>
                ) : null}
                {downloading ? (
                    <>
                        <div className="ma-progress">
                            <div style={{ width: `${Math.round(((progress?.done || 0) / Math.max(1, progress?.total || 1)) * 100)}%` }} />
                        </div>
                        <div className="ma-actions">
                            <span className="ma-note">
                                <Loader2 size={13} className="spin" style={{ verticalAlign: -2 }} />
                                {' '}جارٍ تنزيل {downloading}: {num(progress?.done || 0)}/{num(progress?.total || 0)}
                                {progress?.bytes ? ` · ${formatBytes(progress.bytes)}` : ''}
                                {progress?.failed ? ` · فشل ${num(progress.failed)}` : ''}
                            </span>
                            <button className="ma-btn" onClick={() => bridge.audio.cancel()}>
                                <X size={13} /> إلغاء
                            </button>
                        </div>
                    </>
                ) : confirmDl ? (
                    <div className="ma-warn">
                        تنزيل {confirmDl.label} بصوت {reciter.name} ({num(quality.bitrate)} kbps):
                        {' '}{num(confirmDl.ayahs.length)} آية، الحجم التقريبي{' '}
                        {formatBytes(estimateAyahBytes(quality.bitrate, confirmDl.ayahs.length))}.
                        ما نُزّل قبلاً يُتخطى (استئناف).
                        <div className="ma-actions" style={{ marginTop: 8 }}>
                            <button className="ma-btn primary"
                                onClick={() => startDownload(confirmDl.label, confirmDl.ayahs)}>
                                <Download size={13} /> تأكيد التنزيل
                            </button>
                            <button className="ma-btn" onClick={() => setConfirmDl(null)}>إلغاء</button>
                        </div>
                    </div>
                ) : (
                    <div className="ma-actions">
                        {dlButtons.map(([label, list]) => (
                            <button key={label} className="ma-btn" disabled={online === false || !list.length}
                                onClick={() => askDownload(label, list)}>
                                <Download size={13} /> {label}
                            </button>
                        ))}
                        {localInfo.count ? (
                            <button className="ma-btn" onClick={async () => {
                                await bridge.audio.ayahRemove({ key: localKey });
                                toast('حُذفت آيات هذا القارئ المحلية', 'ok');
                                refreshLocal();
                            }}>
                                <Trash2 size={13} /> حذف المنزّل
                            </button>
                        ) : null}
                    </div>
                )}
                {storage ? (
                    <p className="ma-note">
                        إجمالي مساحة الصوتيات المنزّلة: {formatBytes(storage.totalBytes)}
                        {storage.reciters?.length
                            ? ` · ${num(storage.reciters.length)} مجموعة منزّلة (سور كاملة وآيات)`
                            : ''}
                    </p>
                ) : null}
            </div>

            <div className="ma-group">
                <p className="ma-label">حزم التفسير والترجمة داخل المصحف</p>
                <p className="ma-note">
                    حزم تُنزّل عند الطلب من AlQuran Cloud (Islamic Network) بشروطها
                    مع ذكر المؤلف/المترجم، وتظهر في لوحة التفسير عند تحديد آية.
                    {packsBytes ? ` المنزّل الآن: ${formatBytes(packsBytes)}.` : ''}
                </p>
                <div className="ma-reciters" style={{ maxHeight: 260 }}>
                    {CONTENT_PACKAGES.map((pack) => {
                        const have = packs[pack.id];
                        const active = settings?.mushaf_pack_id === pack.id;
                        return (
                            <div key={pack.id} className={`ma-reciter${active ? ' on' : ''}`}>
                                <span className="ma-avatar">{pack.kind === 'tafsir' ? 'ت' : 'تر'}</span>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                    <span className="ma-reciter-name">{pack.name}</span>
                                    <span className="ma-reciter-meta" style={{ display: 'block' }}>
                                        {pack.kind === 'tafsir' ? 'تفسير' : 'ترجمة'} · {pack.lang} · {pack.credit}
                                        {have ? ` · منزّلة (${formatBytes(have)})` : ''}
                                    </span>
                                </span>
                                {have ? (
                                    <>
                                        <button className={`ma-chip${active ? ' on' : ''}`}
                                            onClick={() => setSetting('mushaf_pack_id', active ? '' : pack.id)}>
                                            {active ? 'مفعّلة' : 'تفعيل'}
                                        </button>
                                        <button className="ma-fav" aria-label={`حذف ${pack.name}`}
                                            onClick={async () => {
                                                await bridge.packages.remove({ id: pack.id });
                                                if (active) setSetting('mushaf_pack_id', '');
                                                toast('حُذفت الحزمة', 'ok');
                                                refreshLocal();
                                            }}>
                                            <Trash2 size={14} />
                                        </button>
                                    </>
                                ) : (
                                    <button className="ma-btn" disabled={online === false || packBusy === pack.id}
                                        onClick={async () => {
                                            setPackBusy(pack.id);
                                            try {
                                                const r = await bridge.packages.download({ id: pack.id });
                                                toast(`تم تنزيل ${pack.name} (${formatBytes(r.bytes)})`, 'ok');
                                                setSetting('mushaf_pack_id', pack.id);
                                            } catch (e) {
                                                toast(String(e.message || 'فشل تنزيل الحزمة'), 'err');
                                            } finally {
                                                if (mounted.current) { setPackBusy(null); refreshLocal(); }
                                            }
                                        }}>
                                        {packBusy === pack.id
                                            ? <Loader2 size={13} className="spin" />
                                            : <Download size={13} />} تنزيل
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
                <p className="ma-note">
                    مستبعد عمداً: {EXCLUDED_PACKAGES.map((x) => `${x.name} (${x.reason})`).join('؛ ')}.
                </p>
            </div>
        </div>
    );
}
