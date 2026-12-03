import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, MapPin, Moon, Sun, SunDim, Sunset, Sunrise, Save, LocateFixed, Search, X, ArrowRight, Bell, BellOff, Monitor, CalendarDays } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useNow, useSettings } from '../lib/hooks';
import { PRAYER_NAMES_AR, formatHMS, remainingSecUntil, normalizeAdhanBells, ADHAN_MODES } from '../lib/prayer-time';
import { PRAYER_METHODS, methodLabel } from '../lib/prayer-methods';
import { normalizeLocationPermission, detectLocationByIp, isRealLocation } from '../lib/location';
import LocationPermissionDialog from '../components/LocationPermissionDialog';
import { dayTimes } from '../lib/prayer-times-calc';
import { loadIqama, selectedMosque, iqamaTimes } from '../lib/iqama';
import { tahajjudStartMs } from '../lib/tahajjud';
import { navigate } from '../lib/router';
import { calText } from '../lib/cal-text';

const PRAYER_ICONS = { Fajr: Sunrise, Dhuhr: Sun, Asr: SunDim, Maghrib: Sunset, Isha: Moon, Sunrise: Sun };
const PRAYER_NAMES = PRAYER_NAMES_AR;
const capKey = (k) => (k ? k.charAt(0).toUpperCase() + k.slice(1) : '');

/* Arabic-aware normalization for city search: strip diacritics, unify alef/taa/yaa */
function normalize(s) {
    return String(s || '').toLowerCase()
        .replace(/[\u064B-\u0652\u0640\u200E\u200F\u061C]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/[ىئ]/g, 'ي')
        .trim();
}

/* Searchable city picker backed by the local geo dataset (offline). */
function CityPicker({ cities, placeholder, onSelect }) {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [sel, setSel] = useState(null);
    const root = useRef(null);

    useEffect(() => {
        const onDoc = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, []);

    /* reset when the country changes (new cities array) */
    useEffect(() => { setSel(null); setQuery(''); }, [cities]);

    const list = useMemo(() => {
        const q = normalize(query);
        const base = q
            ? cities.filter((c) => normalize(c[0]).includes(q) || normalize(c[1]).includes(q))
            : cities;
        return base.slice(0, 60);
    }, [cities, query]);

    const pick = (c) => {
        setSel(c[0]);
        setQuery('');
        setOpen(false);
        if (onSelect) onSelect(c);
    };

    return (
        <div className="combobox" ref={root}>
            <div className="search-shell">
                <Search size={15} className="search-icon" />
                <input
                    className="input"
                    dir="auto"
                    placeholder={placeholder}
                    value={sel || query}
                    onFocus={() => setOpen(true)}
                    onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') setOpen(false);
                        if (e.key === 'Enter' && list.length) pick(list[0]);
                    }}
                />
                {sel ? (
                    <button className="combobox-clear" onClick={() => { setSel(null); setQuery(''); if (onSelect) onSelect(null); }} title="مسح">
                        <X size={14} />
                    </button>
                ) : null}
            </div>
            {open ? (
                <ul className="combobox-list">
                    {list.map((c) => (
                        <li key={`${c[1]}${c[2]}`} className="combobox-item" onMouseDown={(e) => { e.preventDefault(); pick(c); }}>
                            <span>{c[0]}</span>
                            {c[1] !== c[0] ? <span className="combobox-en" dir="ltr">{c[1]}</span> : null}
                        </li>
                    ))}
                    {!list.length ? <li className="combobox-empty">لا توجد مدن مطابقة</li> : null}
                </ul>
            ) : null}
        </div>
    );
}

const PRAYER_ROWS = [
    { key: 'fajr', name: 'الفجر' },
    { key: 'sunrise', name: 'الشروق' },
    { key: 'dhuhr', name: 'الظهر' },
    { key: 'asr', name: 'العصر' },
    { key: 'maghrib', name: 'المغرب' },
    { key: 'isha', name: 'العشاء' },
];

export default function PrayerPage() {
    const { settings, setSetting } = useSettings();
    const [data, setData] = useState(null);
    const [cal, setCal] = useState(null);
    const [geo, setGeo] = useState(null);
    const [countryIso, setCountryIso] = useState('');
    const [gpsState, setGpsState] = useState('idle'); /* idle | locating | ip | ok | error | unsupported */
    const [lat, setLat] = useState(settings?.prayer_lat || '');
    const [lon, setLon] = useState(settings?.prayer_lon || '');
    const [saving, setSaving] = useState(false);
    const [permOpen, setPermOpen] = useState(false);
    const [permBusy, setPermBusy] = useState(false);
    const [widgetOpening, setWidgetOpening] = useState(false);
    const refPicked = useRef(false); /* user explicitly chose a location — GPS must not overwrite it */
    const permAutoShown = useRef(false);
    const now = useNow(1000);

    /* (0, 0) is not a location — a stale saved (0, 0) must behave like
     * no location at all (setup card, not prayer times for the ocean). */
    const hasLoc = isRealLocation(settings?.prayer_lat, settings?.prayer_lon);
    const permission = normalizeLocationPermission(settings?.location_permission);

    const fetchTimes = useCallback(() => {
        bridge.prayer().then((d) => {
            setData(d && d.error ? null : d);
        }).catch(() => setData(null));
    }, []);

    const loadGeo = useCallback(() => {
        if (!geo) bridge.data('geo').then(setGeo).catch(() => {});
    }, [geo]);

    useEffect(() => { if (!data) loadGeo(); }, [data, loadGeo]);
    useEffect(() => { bridge.calendar().then(setCal).catch(() => {}); }, []);

    /* Rukn 1.1.5: the first time the prayer feature needs the location and
     * the user has not decided yet, ask in our own premium dialog — never
     * a bare Chromium prompt, and never a silent GPS attempt. */
    useEffect(() => {
        if (!data && !hasLoc && permission === 'unset' && !permAutoShown.current) {
            permAutoShown.current = true;
            setPermOpen(true);
        }
    }, [data, hasLoc, permission]);

    /* Rukn 1.1.12 — IP fallback: GPS on Linux (Ubuntu) usually fails
     * because Electron has no OS location service. When GPS fails (or
     * the device has no GPS at all) we automatically try IP geolocation
     * (only the public IP is sent to the provider), so the user still
     * gets prayer times without picking a city by hand. */
    const detectIp = useCallback(async () => {
        setGpsState('ip');
        const loc = await detectLocationByIp().catch(() => null);
        if (!loc) { setGpsState('error'); return; }
        const v = (x) => Number(x).toFixed(6);
        const la = v(loc.lat), lo = v(loc.lon);
        setLat(la);
        setLon(lo);
        await setSetting('prayer_lat', la);
        await setSetting('prayer_lon', lo);
        await setSetting('prayer_location_name', [loc.city, loc.country].filter(Boolean).join('، ') || '');
        if (loc.timezone) await setSetting('prayer_timezone', loc.timezone);
        setGpsState('ok');
        fetchTimes();
    }, [setSetting, fetchTimes]);

    /* GPS is attempted ONLY after the user allowed it in our dialog. */
    const detectGps = useCallback(() => {
        if (permission !== 'granted') { setPermOpen(true); return; }
        if (!navigator.geolocation) { detectIp(); return; }
        refPicked.current = false;
        setGpsState('locating');
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                if (refPicked.current) { setGpsState('idle'); return; }
                /* A GPS stack that cannot locate the device sometimes
                 * answers (0, 0) — that is not a location, fall back
                 * to IP instead of saving it. */
                if (!isRealLocation(pos.coords.latitude, pos.coords.longitude)) { detectIp(); return; }
                const v = (x) => x.toFixed(6);
                const la = v(pos.coords.latitude), lo = v(pos.coords.longitude);
                setLat(la);
                setLon(lo);
                await setSetting('prayer_lat', la);
                await setSetting('prayer_lon', lo);
                await setSetting('prayer_location_name', '');
                setGpsState('ok');
                fetchTimes();
            },
            /* GPS failed on this machine (common on Ubuntu) — fall back
             * to IP geolocation automatically instead of giving up. */
            () => detectIp(),
            { timeout: 12000, maximumAge: 600000 },
        );
    }, [setSetting, fetchTimes, permission, detectIp]);

    const allowLocation = async () => {
        setPermBusy(true);
        await setSetting('location_permission', 'granted');
        setPermBusy(false);
        setPermOpen(false);
        /* the user just allowed it — go straight to GPS detection */
        setTimeout(() => detectGps(), 50);
    };

    const denyLocation = async () => {
        setPermBusy(true);
        await setSetting('location_permission', 'denied');
        setPermBusy(false);
        setPermOpen(false);
    };

    /* first visit without a saved location: show the setup card (GPS is tried
     * only on demand) — times appear only after the user picks a location */
    useEffect(() => {
        if (hasLoc) fetchTimes();
        /* eslint-disable-next-line react-hooks/exhaustive-deps */
    }, []);

    /* When an adhan fires (exact prayer time), refresh the schedule so the
     * elapsed-since-adhan counter starts right away. */
    useEffect(() => {
        if (!data) return;
        return bridge.notify.on((ev) => { if (ev && ev.kind === 'adhan') fetchTimes(); });
    }, [data, fetchTimes]);

    const goBack = () => {
        if (window.history.length > 1) window.history.back();
        else window.location.hash = '#/';
    };

    /* Live countdown from the absolute next-adhan instant; refetch the
     * schedule the moment it reaches zero (prayer rolled over). */
    const nextAt = data && data.nextPrayerAt;
    const remaining = nextAt ? remainingSecUntil(nextAt, now) : null;
    useEffect(() => {
        if (data && remaining === 0) fetchTimes();
    }, [data, remaining, fetchTimes]);

    const chooseCity = async (entry) => {
        if (!entry) return;
        refPicked.current = true;
        const cc = (geo?.countries || []).find((x) => x.c === countryIso);
        setSaving(true);
        await setSetting('prayer_lat', String(entry[2]));
        await setSetting('prayer_lon', String(entry[3]));
        await setSetting('prayer_location_name', entry[0]);
        await setSetting('prayer_timezone', cc?.tz || '');
        setSaving(false);
        setCountryIso('');
        setGpsState('idle');
        fetchTimes();
    };

    const saveManual = async () => {
        const l1 = Number(lat), l2 = Number(lon);
        if (!isRealLocation(l1, l2)) {
            alert(l1 === 0 && l2 === 0
                ? 'الإحداثيات (0، 0) ليست موقعاً حقيقياً — أدخل إحداثيات صحيحة'
                : 'أدخل إحداثيات صحيحة: خط العرض بين -90 و 90، وخط الطول بين -180 و 180');
            return;
        }
        refPicked.current = true;
        setSaving(true);
        await setSetting('prayer_lat', lat);
        await setSetting('prayer_lon', lon);
        await setSetting('prayer_location_name', '');
        setSaving(false);
        setGpsState('idle');
        fetchTimes();
    };

    const changeMethod = (method) => {
        setSetting('Calculation', method).then(fetchTimes);
    };

    const toggleBell = (key) => {
        const bells = normalizeAdhanBells(settings?.adhan_bells);
        setSetting('adhan_bells', { ...bells, [key]: !bells[key] });
    };

    const openWidget = async () => {
        setWidgetOpening(true);
        try { await bridge.widget.open(); } catch (_) { /* widget unavailable */ }
        setWidgetOpening(false);
    };

    const nextPrayerKey = String(data?.nextPrayer || 'fajr').toLowerCase();
    const nextPrayerName = PRAYER_NAMES[capKey(nextPrayerKey)] || PRAYER_NAMES.Fajr;
    const cd = formatHMS(remaining || 0);

    /* Elapsed-since-adhan counter: shows how long it's been since the most
     * recent prayer adhan, counting up to 30 minutes then disappearing. */
    const ELAPSED_WINDOW_SEC = 30 * 60;
    const currentAt = data?.currentPrayerAt;
    const currentName = PRAYER_NAMES[capKey(data?.currentPrayer)] || PRAYER_NAMES.Fajr;
    const elapsedSec = (data && currentAt != null) ? Math.max(0, Math.floor((now - currentAt) / 1000)) : null;
    const showElapsed = elapsedSec != null && elapsedSec <= ELAPSED_WINDOW_SEC;
    const elapsed = formatHMS(elapsedSec || 0);

    const bells = normalizeAdhanBells(settings?.adhan_bells);
    /* Rukn 1.1.22: tonight's last-third (tahajjud) line. Maghrib comes from
     * the bridge instants; tomorrow's fajr from the renderer engine. */
    const qiyamLine = useMemo(() => {
        const inst = (data && data.instants) || {};
        const maghrib = Number(inst.maghrib);
        const lat = Number(settings?.prayer_lat);
        const lon = Number(settings?.prayer_lon);
        if (!Number.isFinite(maghrib) || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        const method = settings?.Calculation || 'UmmAlQura';
        const tomorrow = dayTimes({ lat, lon, method, date: new Date(Date.now() + 86400000) });
        const start = tomorrow && tahajjudStartMs({ maghribMs: maghrib, nextFajrMs: tomorrow.fajr });
        if (start == null) return null;
        let hm = '';
        try { hm = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(start)); } catch (_) { hm = ''; }
        return Date.now() < start ? `يبدأ الثلث الأخير من الليل ${hm}` : 'الثلث الأخير من الليل قائم الآن حتى الفجر';
    }, [data, settings]);
    /* Rukn 1.1.22: selected mosque iqama times under each adhan. */
    const iqama = useMemo(() => {
        const inst = (data && data.instants) || null;
        if (!inst) return null;
        const m = selectedMosque(loadIqama());
        if (!m) return null;
        const times = iqamaTimes(m, inst);
        const fmt = (ms) => {
            if (ms == null) return null;
            try { return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(ms)); } catch (_) { return null; }
        };
        return { name: m.name, times: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, fmt(v)])) };
    }, [data]);
    const rows = data
        ? PRAYER_ROWS.map((p) => ({
            ...p,
            time: data[p.key] || '--:--',
            isNext: p.key === nextPrayerKey,
            hasBell: p.key !== 'sunrise',
            bellOn: bells[p.key] !== false,
        }))
        : [];

    const countries = useMemo(
        () => (geo?.countries || []).filter((c) => (c.cities || []).length > 0),
        [geo],
    );
    const currentCountry = countries.find((c) => c.c === countryIso);

    const locationLabel = settings?.prayer_location_name
        || (settings?.prayer_lat ? `${settings.prayer_lat}, ${settings.prayer_lon}` : '');

    return (
        <div className="page">
            <LocationPermissionDialog open={permOpen} busy={permBusy} onAllow={allowLocation} onDeny={denyLocation} />

            <div className="page-header page-header-premium">
                <h1 className="page-title"><Clock size={24} color="var(--accent)" /> أوقات الصلاة</h1>
                <p className="page-sub">محسوبة محلياً على جهازك · طريقة {methodLabel(settings?.Calculation || 'UmmAlQura')}</p>
            </div>

            {!data ? (
                <div className="fade-in">
                    {/* Rukn 1.1.12: full-width hero-style setup — three methods
                     * side by side, no narrow centered card, no dead space. */}
                    <div className="card prayer-setup-hero">
                        <button className="setup-back" onClick={goBack} title="رجوع"><ArrowRight size={18} /></button>
                        <div className="empty-icon" style={{ margin: '0 auto 14px' }}><MapPin size={26} /></div>
                        <h3 style={{ fontWeight: 800, textAlign: 'center' }}>حدِّد موقعك أولاً</h3>
                        <p className="text-2 mt-8" style={{ fontSize: 13, lineHeight: 1.9, textAlign: 'center', maxWidth: 720, marginInline: 'auto' }}>
                            لمعرفة أوقات الصلاة اختر إحدى الطرق الثلاث أدناه. أوقات الصلاة نفسها تُحسب محلياً على جهازك؛ والتحديد التلقائي فقط يرسل عنوان IP إلى خدمة تحديد الموقع (بدون أي بيانات أخرى)، فإن تعذّر كل شيء اختر مدينتك يدوياً.
                        </p>
                        {gpsState === 'locating' ? (
                            <p className="gps-note" role="status">جارٍ تحديد موقعك عبر GPS…</p>
                        ) : null}
                        {gpsState === 'ip' ? (
                            <p className="gps-note" role="status">تعذّر GPS على هذا الجهاز — نحدد موقعك الآن من الشبكة (عنوان IP فقط)…</p>
                        ) : null}
                    </div>

                    <div className="prayer-setup-grid">
                        <div className="card prayer-setup-step">
                            <div className="prayer-setup-num">١</div>
                            <h4>تحديد تلقائي</h4>
                            <p className="text-2">GPS أولاً، وإن تعذّر على لينكس نحدد موقعك من الشبكة تلقائياً.</p>
                            <button className="btn primary w-100 mt-16" onClick={detectGps} disabled={gpsState === 'locating' || gpsState === 'ip'}>
                                <LocateFixed size={16} />
                                {gpsState === 'locating' ? 'جارٍ تحديد الموقع…' : gpsState === 'ip' ? 'جارٍ التحديد من الشبكة…' : 'تحديد موقعي تلقائياً'}
                            </button>
                            {permission === 'denied' ? (
                                <p className="gps-note" role="alert">الموقع متوقف لديك — يمكنك السماح به من جديد بالضغط على الزر أعلاه، أو اختيار مدينتك من الخطوة ٢.</p>
                            ) : null}
                            {gpsState === 'error' ? (
                                <p className="gps-note" role="alert">تعذّر التحديد التلقائي (GPS والشبكة معاً) — اختر مدينتك من الخطوة ٢ أو أدخل الإحداثيات في الخطوة ٣.</p>
                            ) : null}
                        </div>
                        <div className="card prayer-setup-step">
                            <div className="prayer-setup-num">٢</div>
                            <h4>اختر من القائمة</h4>
                            <p className="text-2">دولتك ومدينتك من قائمة محفوظة على جهازك — تعمل دون اتصال.</p>

                            {geo ? (
                                <div className="grid-1" style={{ display: 'grid', gap: 12 }}>
                                    <label className="field">
                                        <span className="label">الدولة</span>
                                        <select className="select w-100" value={countryIso} onChange={(e) => setCountryIso(e.target.value)}>
                                            <option value="">— اختر الدولة —</option>
                                            {countries.map((c) => (
                                                <option key={c.c} value={c.c}>{c.n}</option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="field">
                                        <span className="label">المدينة</span>
                                        <CityPicker
                                            key={countryIso || 'none'}
                                            cities={currentCountry ? currentCountry.cities : []}
                                            placeholder={currentCountry ? 'اكتب اسم المدينة للبحث…' : 'اختر الدولة أولاً'}
                                            onSelect={saving ? null : chooseCity}
                                        />
                                    </label>
                                    {saving ? (
                                        <p className="text-muted" style={{ fontSize: 12, fontWeight: 700, textAlign: 'center' }}>جارٍ الحفظ…</p>
                                    ) : null}
                                </div>
                            ) : (
                                <p className="text-muted" style={{ fontSize: 12, textAlign: 'center' }}>جارٍ تحميل قائمة المدن…</p>
                            )}
                        </div>
                        <div className="card prayer-setup-step">
                            <div className="prayer-setup-num">٣</div>
                            <h4>إحداثيات يدوية</h4>
                            <p className="text-2">أدخل خط العرض وخط الطول بنفسك — يعمل دائماً، دون أي اتصال.</p>
                            <div className="grid-2" style={{ marginTop: 12 }}>
                                <label className="field">
                                    <span className="label">خط العرض (Latitude)</span>
                                    <input className="input" dir="ltr" placeholder="مثال: 21.5169" value={lat} onChange={(e) => setLat(e.target.value)} />
                                </label>
                                <label className="field">
                                    <span className="label">خط الطول (Longitude)</span>
                                    <input className="input" dir="ltr" placeholder="مثال: 39.2192" value={lon} onChange={(e) => setLon(e.target.value)} />
                                </label>
                            </div>
                            <button className="btn primary w-100 mt-16" onClick={saveManual} disabled={saving}>
                                <Save size={16} /> {saving ? 'جارٍ الحفظ...' : 'حفظ الموقع'}
                            </button>
                        </div>
                    </div>

                    <div className="card prayer-setup-note">
                        <Clock size={16} color="var(--gold)" />
                        <span>بعد حفظ موقعك تظهر مواقيت اليوم كاملة مع عدّاد حي للصلاة القادمة — ويمكنك تغيير الموقع أو طريقة الحساب في أي وقت من هذه الصفحة.</span>
                    </div>
                </div>
            ) : (
                <>
                    {/* Premium countdown hero — big live timer, Hijri + Gregorian date */}
                    <div className="prayer-hero fade-in">
                        <div className="prayer-hero-top">
                            <div className="prayer-hero-date">
                                <CalendarDays size={15} />
                                <span>{cal ? `${calText(cal.weekday)}، ${calText(cal.gregorian)}` : ''}</span>
                                {cal ? <span className="prayer-hero-hijri">{calText(cal.hijri)} هـ</span> : null}
                            </div>
                            <div className="prayer-hero-loc"><MapPin size={13} /> {locationLabel || '--'}</div>
                        </div>
                        <div className="prayer-hero-label">باقي على أذان {nextPrayerName}</div>
                        <div className="prayer-hero-count" dir="ltr">
                            <span className="ph-cell"><b>{cd.h}</b><i>ساعة</i></span>
                            <span className="ph-sep">:</span>
                            <span className="ph-cell"><b>{cd.m}</b><i>دقيقة</i></span>
                            <span className="ph-sep">:</span>
                            <span className="ph-cell"><b>{cd.s}</b><i>ثانية</i></span>
                        </div>
                        <div className="prayer-hero-next">الصلاة القادمة: {nextPrayerName} · {data[nextPrayerKey] || ''}</div>
                        <button className="btn btn-gold prayer-hero-widget" onClick={openWidget} disabled={widgetOpening}>
                            <Monitor size={15} /> {widgetOpening ? 'جارٍ الفتح…' : 'اعرض على سطح المكتب'}
                        </button>
                    </div>

                    {showElapsed ? (
                        <div className="countdown countdown--elapsed mb-24 fade-in">
                            <Clock size={26} />
                            <div className="cd-body">
                                <div className="cd-label">عدا على أذان صلاة {currentName}</div>
                                <div className="cd-digits">
                                    <span className="cd-cell"><b>{elapsed.h}</b><i>ساعة</i></span>
                                    <span className="cd-sep">:</span>
                                    <span className="cd-cell"><b>{elapsed.m}</b><i>دقيقة</i></span>
                                    <span className="cd-sep">:</span>
                                    <span className="cd-cell"><b>{elapsed.s}</b><i>ثانية</i></span>
                                </div>
                            </div>
                            <div className="cd-loc">ينقفل تلقائياً بعد ٣٠ دقيقة</div>
                        </div>
                    ) : null}

                    {/* Prayer list — one row per prayer, bell toggle, next highlighted */}
                    <div className="prayer-rows mb-24">
                        {rows.map((p) => {
                            const Icon = PRAYER_ICONS[capKey(p.key)] || Clock;
                            return (
                                <div key={p.key} className={`prayer-row ${p.isNext ? 'next' : ''}`}>
                                    <span className="pr-icon"><Icon size={20} /></span>
                                    <span className="pr-name">{p.name}</span>
                                    {p.isNext ? <span className="pr-next-chip">الصلاة التالية</span> : null}
                                    <span className="pr-time" dir="ltr">{p.time}</span>
                                    {iqama && iqama.times[p.key] ? (
                                        <span className="pr-iqama text-muted" dir="ltr" style={{ fontSize: 11, fontWeight: 700 }} title={`إقامة ${iqama.name}`}>
                                            إقامة {iqama.times[p.key]}
                                        </span>
                                    ) : null}
                                    {p.hasBell ? (
                                        <button
                                            className={`pr-bell ${p.bellOn ? 'on' : 'off'}`}
                                            title={p.bellOn ? `إيقاف تنبيه أذان ${p.name}` : `تشغيل تنبيه أذان ${p.name}`}
                                            aria-pressed={p.bellOn}
                                            onClick={() => toggleBell(p.key)}
                                        >
                                            {p.bellOn ? <Bell size={17} /> : <BellOff size={17} />}
                                        </button>
                                    ) : (
                                        <span className="pr-bell pr-bell--na" title="الشروق ليس صلاة — لا أذان له">—</span>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {/* Rukn 1.1.22: qiyam / tahajjud + monthly imsakiya link. */}
                    {qiyamLine ? (
                        <div className="card" style={{ padding: '16px 20px', marginBottom: 16 }}>
                            <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                                <div>
                                    <div style={{ fontWeight: 800, fontSize: 14 }}>قيام الليل</div>
                                    <div className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>{qiyamLine}</div>
                                </div>
                                <button className="btn ghost" onClick={() => navigate('/imsakiya')}><CalendarDays size={15} /> الإمساكية الشهرية</button>
                            </div>
                        </div>
                    ) : null}

                    {/* Rukn 1.1.11: adhan mode selector (same setting as Settings). */}
                    <div className="card" style={{ padding: '16px 20px', marginBottom: 16 }}>
                        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                            <div>
                                <div style={{ fontWeight: 800, fontSize: 14 }}>نمط الأذان</div>
                                <div className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>{(ADHAN_MODES.find((m) => m.key === settings?.adhan_mode) || ADHAN_MODES[0]).desc}</div>
                            </div>
                            <div className="course-player-toggle" role="group" aria-label="نمط الأذان">
                                {ADHAN_MODES.map((m) => (
                                    <button key={m.key} className={`btn btn-sm ${settings?.adhan_mode === m.key ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setSetting('adhan_mode', m.key)} title={m.desc}>{m.label}</button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="card" style={{ padding: '16px 20px', marginBottom: 16 }}>
                        <div className="row-between">
                            <div>
                                <div style={{ fontWeight: 800, fontSize: 14 }}>طريقة حساب المواقيت</div>
                                <div className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>تؤثر على دقة المواقيت حسب المنطقة</div>
                            </div>
                            <select className="select" value={settings?.Calculation || 'UmmAlQura'} onChange={(e) => changeMethod(e.target.value)}>
                                {PRAYER_METHODS.map((m) => (
                                    <option key={m.key} value={m.key}>{m.label}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="card" style={{ padding: '16px 20px' }}>
                        <div className="row-between">
                            <div>
                                <div style={{ fontWeight: 800, fontSize: 14 }}>تغيير الموقع</div>
                                <div className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>يُحفظ محلياً فقط</div>
                            </div>
                            <button className="btn ghost" onClick={() => setData(null)}>تعديل الموقع</button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}


