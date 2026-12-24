import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    MapPin, Search, LocateFixed, MoonStar, ExternalLink, WifiOff,
    Loader2, RefreshCw, Compass, Clock, Info, AlertTriangle,
} from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings } from '../lib/hooks';
import {
    OVERPASS_ENDPOINT, buildOverpassQuery, buildNominatimUrl, parseNominatimResult,
    parseCoordsInput, looksLikeCoords, isValidCoords, parseOverpassResponse,
    summarizePlaces, filterPlaces, formatDistance, googleDirectionsUrl,
    osmDirectionsUrl, osmPlaceUrl, describeSearchError,
} from '../lib/halal-places';

/* خرائط الحلال — مساجد ومطاعم حلال في أي مكان في العالم، من بيانات
 * OpenStreetMap المفتوحة (من غير مفتاح API ومن غير خرائط مضمّنة:
 * قائمة مرتبة بالأقرب + روابط اتجاهات خارجية). البحث محتاج إنترنت،
 * وده بيتقال للمستخدم صراحة في كل حالة. */

const RADIUS_OPTIONS = [2, 5, 10, 20];
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

async function fetchJson(url, { timeoutMs = 30000, ...init } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...init, signal: ctrl.signal });
        if (!res.ok) {
            const err = new Error(`http-${res.status}`);
            err.status = res.status;
            throw err;
        }
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

function openExternal(url) {
    if (!url) return;
    try {
        const p = bridge.openExternal(url);
        if (p && p.catch) p.catch(() => window.open(url, '_blank', 'noopener'));
    } catch {
        window.open(url, '_blank', 'noopener');
    }
}

function PlaceCard({ place, origin }) {
    const mosque = place.kind === 'mosque';
    return (
        <article className="card card-hover" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                <span style={{
                    width: 44, height: 44, flex: '0 0 auto', borderRadius: 14, display: 'inline-flex',
                    alignItems: 'center', justifyContent: 'center',
                    background: mosque ? 'var(--accent-soft)' : 'var(--gold-soft)',
                    color: mosque ? 'var(--accent)' : 'var(--gold)',
                    border: `1px solid ${mosque ? 'var(--accent-border)' : 'var(--rukn-gold-border)'}`,
                }}>
                    {mosque ? <MoonStar size={21} /> : <Compass size={21} />}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                        {place.name}
                    </h3>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
                        <span className={`badge ${mosque ? 'badge-khutbah' : 'badge-fatwa'}`}>
                            {mosque ? 'مسجد' : 'مطعم حلال'}
                        </span>
                        {!mosque && place.halal ? (
                            <span className="badge ok">
                                {place.halal === 'only' ? 'كل الأكل حلال' : 'فيه اختيارات حلال'}
                            </span>
                        ) : null}
                        {place.distanceKm != null ? (
                            <span className="badge" style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}>
                                <MapPin size={12} /> على بعد {formatDistance(place.distanceKm)}
                            </span>
                        ) : null}
                    </div>
                </div>
            </div>

            <div style={{ display: 'grid', gap: 5, fontSize: 13, lineHeight: 1.8, color: 'var(--text-2)' }}>
                {place.address ? <span>{place.address}</span> : null}
                {place.cuisine ? <span>المطبخ: {place.cuisine}</span> : null}
                {place.denomination ? <span>{place.denomination}</span> : null}
                {place.openingHours ? (
                    <span className="row" style={{ gap: 6 }}>
                        <Clock size={14} color="var(--accent)" />
                        <span dir="auto">{place.openingHours}</span>
                    </span>
                ) : null}
                {place.phone ? <span dir="ltr" style={{ textAlign: 'right' }}>{place.phone}</span> : null}
                {!place.address && !place.cuisine && !place.openingHours ? (
                    <span className="text-muted">مفيش تفاصيل إضافية مسجلة للمكان ده في OpenStreetMap.</span>
                ) : null}
            </div>

            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 'auto' }}>
                <button className="btn btn-primary btn-sm" onClick={() => openExternal(googleDirectionsUrl(place, origin))}>
                    <MapPin size={14} /> الاتجاهات (Google)
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => openExternal(osmDirectionsUrl(place, origin))}>
                    <ExternalLink size={14} /> OpenStreetMap
                </button>
                <button
                    className="btn btn-ghost btn-sm"
                    title="صفحة المكان في OpenStreetMap"
                    onClick={() => openExternal(osmPlaceUrl(place))}
                >
                    المصدر
                </button>
            </div>
        </article>
    );
}

export default function MapsPage() {
    const { settings } = useSettings();
    const savedOrigin = useMemo(() => {
        const lat = Number(settings?.prayer_lat);
        const lon = Number(settings?.prayer_lon);
        if (!isValidCoords(lat, lon)) return null;
        return { lat, lon, label: settings?.prayer_location_name || 'موقعك المحفوظ في الصلاة', source: 'saved' };
    }, [settings?.prayer_lat, settings?.prayer_lon, settings?.prayer_location_name]);

    const [query, setQuery] = useState('');
    const [radiusKm, setRadiusKm] = useState(5);
    const [kind, setKind] = useState('all'); /* all | mosque | restaurant */
    const [filterText, setFilterText] = useState('');
    const [origin, setOrigin] = useState(null); /* {lat, lon, label, source} */
    const [places, setPlaces] = useState([]);
    const [status, setStatus] = useState('idle'); /* idle | loading | ok | error */
    const [phase, setPhase] = useState('');
    const [error, setError] = useState(null);
    const [searched, setSearched] = useState(null); /* {label, radiusKm} of last success */
    const [gpsState, setGpsState] = useState('idle'); /* idle | locating */
    const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
    const seqRef = useRef(0);

    useEffect(() => {
        const on = () => setOnline(true);
        const off = () => setOnline(false);
        window.addEventListener('online', on);
        window.addEventListener('offline', off);
        return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
    }, []);

    const effectiveOrigin = origin || savedOrigin;
    const summary = useMemo(() => summarizePlaces(places), [places]);
    const visible = useMemo(() => filterPlaces(places, { kind, query: filterText }), [places, kind, filterText]);

    const fail = useCallback((info) => {
        setError(describeSearchError({ online: navigator.onLine !== false, ...info }));
        setStatus('error');
        setPhase('');
    }, []);

    const runSearch = useCallback(async (explicitOrigin, radiusOverride) => {
        const searchRadiusKm = radiusOverride || radiusKm;
        const seq = ++seqRef.current;
        const stale = () => seq !== seqRef.current;
        setError(null);
        if (navigator.onLine === false) { fail({ code: 'offline' }); return; }

        let target = explicitOrigin || null;
        const text = query.trim();
        if (!target && text) {
            const coords = parseCoordsInput(text);
            if (coords) {
                target = { ...coords, label: `إحداثيات ${coords.lat}, ${coords.lon}`, source: 'coords' };
            } else if (looksLikeCoords(text)) {
                fail({ code: 'invalid-coordinates' });
                return;
            } else {
                setStatus('loading');
                setPhase(`بندور على «${text}» في OpenStreetMap…`);
                try {
                    const json = await fetchJson(buildNominatimUrl(text), { timeoutMs: 15000 });
                    if (stale()) return;
                    const hit = parseNominatimResult(json);
                    if (!hit) { fail({ code: 'city-not-found' }); return; }
                    target = { ...hit, label: hit.label || text, source: 'city' };
                } catch (e) {
                    if (!stale()) fail({ status: e.status || null, name: e.name });
                    return;
                }
            }
        }
        if (!target) target = effectiveOrigin;
        if (!target) { fail({ code: 'no-location' }); return; }

        setStatus('loading');
        setPhase(`بنجيب المساجد والمطاعم الحلال حوالين ${target.label}…`);
        try {
            const body = new URLSearchParams({
                data: buildOverpassQuery({ lat: target.lat, lon: target.lon, radiusKm: searchRadiusKm }),
            });
            const json = await fetchJson(OVERPASS_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body.toString(),
                timeoutMs: 40000,
            });
            if (stale()) return;
            setPlaces(parseOverpassResponse(json, target, { radiusKm: searchRadiusKm }));
            setOrigin(target);
            setSearched({ label: target.label, radiusKm: searchRadiusKm });
            setKind('all');
            setFilterText('');
            setStatus('ok');
            setPhase('');
        } catch (e) {
            if (!stale()) fail({ status: e.status || null, name: e.name });
        }
    }, [query, radiusKm, effectiveOrigin, fail]);

    const useGps = useCallback(() => {
        if (!navigator.geolocation) { fail({ code: 'geolocation-unsupported' }); return; }
        setGpsState('locating');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setGpsState('idle');
                setQuery('');
                runSearch({
                    lat: pos.coords.latitude, lon: pos.coords.longitude,
                    label: 'موقعك الحالي', source: 'gps',
                });
            },
            () => { setGpsState('idle'); fail({ code: 'geolocation-denied' }); },
            { timeout: 12000, maximumAge: 600000 },
        );
    }, [runSearch, fail]);

    const loading = status === 'loading';

    return (
        <div className="page" dir="rtl">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><MapPin size={24} color="var(--accent)" /> خرائط الحلال</h1>
                <p className="page-sub">
                    أقرب مساجد ومطاعم حلال ليك في أي مدينة في العالم — من بيانات OpenStreetMap المفتوحة،
                    مرتبة بالأقرب، والاتجاهات بتفتح بره التطبيق.
                </p>
            </div>

            {!online ? (
                <div className="card" role="alert" style={{
                    padding: '12px 16px', marginBottom: 14, display: 'flex', gap: 10, alignItems: 'center',
                    borderColor: 'var(--danger)', color: 'var(--text)',
                }}>
                    <WifiOff size={18} color="var(--danger)" />
                    <span style={{ fontSize: 13.5, lineHeight: 1.8 }}>
                        إنت أوفلاين دلوقتي. البحث هنا محتاج إنترنت لأنه بيجيب الأماكن لحظتها من OpenStreetMap
                        {places.length ? ' — النتائج اللي تحت دي من آخر بحث ناجح وممكن متكونش محدثة.' : '.'}
                    </span>
                </div>
            ) : null}

            <section className="card" style={{ padding: 18, marginBottom: 16 }}>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }}>
                    <div className="search-shell" style={{ flex: '1 1 320px' }}>
                        <Search size={16} className="search-icon" />
                        <input
                            className="input"
                            dir="auto"
                            placeholder="اكتب مدينة (مثال: لندن، إسطنبول) أو إحداثيات: 30.0444, 31.2357"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !loading) runSearch(); }}
                            aria-label="المدينة أو الإحداثيات"
                        />
                    </div>
                    <button className="btn btn-primary" disabled={loading} onClick={() => runSearch()}>
                        {loading ? <Loader2 size={16} className="spinner" /> : <Search size={16} />}
                        ابحث
                    </button>
                    <button className="btn btn-ghost" disabled={loading || gpsState === 'locating'} onClick={useGps}>
                        {gpsState === 'locating' ? <Loader2 size={16} className="spinner" /> : <LocateFixed size={16} />}
                        موقعي الحالي
                    </button>
                    {savedOrigin ? (
                        <button
                            className="btn btn-ghost"
                            disabled={loading}
                            title="البحث حوالين الموقع المحفوظ في صفحة الصلاة"
                            onClick={() => { setQuery(''); runSearch(savedOrigin); }}
                        >
                            <MapPin size={16} /> {savedOrigin.label}
                        </button>
                    ) : null}
                </div>

                <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
                    <span style={{ fontWeight: 800, fontSize: 13, color: 'var(--text-2)' }}>نطاق البحث:</span>
                    {RADIUS_OPTIONS.map((r) => (
                        <button
                            key={r}
                            className={`chip${radiusKm === r ? ' active' : ''}`}
                            onClick={() => setRadiusKm(r)}
                            aria-pressed={radiusKm === r}
                        >
                            {fmt(r)} كم
                        </button>
                    ))}
                    <span className="text-muted" style={{ fontSize: 12.5 }}>
                        {effectiveOrigin && !query.trim()
                            ? `البحث هيكون حوالين: ${effectiveOrigin.label}`
                            : 'سيب الخانة فاضية وابحث بموقعك المحفوظ أو الحالي.'}
                    </span>
                </div>
            </section>

            {loading ? (
                <div className="card" style={{ padding: 28, textAlign: 'center', marginBottom: 16 }} role="status">
                    <Loader2 size={28} className="spinner" color="var(--accent)" />
                    <p style={{ fontWeight: 800, margin: '10px 0 4px' }}>{phase || 'جاري البحث…'}</p>
                    <p className="text-muted" style={{ fontSize: 13, margin: 0 }}>
                        بنسأل OpenStreetMap دلوقتي — ممكن ياخد ثواني حسب ضغط الخادم.
                    </p>
                </div>
            ) : null}

            {status === 'error' && error ? (
                <div className="card" role="alert" style={{ padding: 20, marginBottom: 16, textAlign: 'center' }}>
                    {error.code === 'offline'
                        ? <WifiOff size={26} color="var(--danger)" />
                        : <AlertTriangle size={26} color="var(--danger)" />}
                    <p style={{ fontWeight: 800, lineHeight: 1.9, margin: '10px auto', maxWidth: 560 }}>{error.message}</p>
                    <button className="btn btn-primary btn-sm" onClick={() => runSearch()}>
                        <RefreshCw size={14} /> جرّب تاني
                    </button>
                    {places.length ? (
                        <p className="text-muted" style={{ fontSize: 12.5, marginTop: 10 }}>
                            النتائج اللي تحت من آخر بحث ناجح{searched ? ` حوالين ${searched.label}` : ''}.
                        </p>
                    ) : null}
                </div>
            ) : null}

            {status === 'idle' ? (
                <div className="grid grid-3" style={{ marginBottom: 16 }}>
                    {[
                        { icon: <MoonStar size={20} />, title: 'مساجد قريبة', body: 'كل أماكن العبادة المسجلة كمساجد (religion=muslim) في النطاق اللي تختاره، بالأقرب الأول.' },
                        { icon: <Compass size={20} />, title: 'مطاعم حلال', body: 'المطاعم المسجلة بعلامة diet:halal — وبنفرّق بين «كل الأكل حلال» و«فيه اختيارات حلال».' },
                        { icon: <MapPin size={20} />, title: 'في أي مكان', body: 'مدينة بالاسم، أو إحداثيات، أو موقعك الحالي، أو موقعك المحفوظ في الصلاة. مفيد جداً في السفر.' },
                    ].map((c) => (
                        <div key={c.title} className="card" style={{ padding: 16 }}>
                            <span style={{ color: 'var(--accent)' }}>{c.icon}</span>
                            <h3 style={{ margin: '8px 0 6px', fontSize: 15, fontWeight: 900 }}>{c.title}</h3>
                            <p className="text-muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.9 }}>{c.body}</p>
                        </div>
                    ))}
                </div>
            ) : null}

            {places.length || status === 'ok' ? (
                <>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
                        <strong style={{ fontSize: 15 }}>
                            {searched ? `حوالين ${searched.label} · نطاق ${fmt(searched.radiusKm)} كم` : 'النتائج'}
                        </strong>
                        <span className="badge badge-khutbah">{fmt(summary.mosques)} مسجد</span>
                        <span className="badge badge-fatwa">{fmt(summary.restaurants)} مطعم حلال</span>
                        {summary.nearestKm != null ? (
                            <span className="badge" style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}>
                                الأقرب على بعد {formatDistance(summary.nearestKm)}
                            </span>
                        ) : null}
                        <span style={{ flex: 1 }} />
                        <div className="search-shell" style={{ flex: '0 1 240px' }}>
                            <Search size={15} className="search-icon" />
                            <input
                                className="input"
                                style={{ paddingTop: 7, paddingBottom: 7 }}
                                placeholder="فلتر بالاسم أو العنوان…"
                                value={filterText}
                                onChange={(e) => setFilterText(e.target.value)}
                                aria-label="فلترة النتائج"
                            />
                        </div>
                    </div>

                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                        {[
                            { id: 'all', label: `الكل (${fmt(summary.total)})` },
                            { id: 'mosque', label: `مساجد (${fmt(summary.mosques)})` },
                            { id: 'restaurant', label: `مطاعم حلال (${fmt(summary.restaurants)})` },
                        ].map((t) => (
                            <button
                                key={t.id}
                                className={`chip${kind === t.id ? ' active' : ''}`}
                                onClick={() => setKind(t.id)}
                                aria-pressed={kind === t.id}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    {visible.length ? (
                        <div className="grid grid-2" style={{ marginBottom: 16 }}>
                            {visible.map((p) => <PlaceCard key={p.id} place={p} origin={origin || effectiveOrigin} />)}
                        </div>
                    ) : (
                        <div className="card" style={{ padding: 24, textAlign: 'center', marginBottom: 16 }}>
                            <MapPin size={26} color="var(--muted)" />
                            <p style={{ fontWeight: 800, lineHeight: 1.9, margin: '10px auto 4px', maxWidth: 580 }}>
                                {places.length
                                    ? 'مفيش نتائج مطابقة للفلتر ده. جرّب تمسح الفلتر أو تغيّر النوع.'
                                    : 'ملقيناش مساجد أو مطاعم حلال مسجلة في النطاق ده.'}
                            </p>
                            <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9, margin: '0 auto', maxWidth: 580 }}>
                                ده مش معناه إن مفيش أماكن على الحقيقة — بيانات OpenStreetMap بيكتبها متطوعون،
                                وعلامة «حلال» بالذات ناقصة في مطاعم كتير. جرّب توسّع نطاق البحث.
                            </p>
                            {!places.length && radiusKm < 20 ? (
                                <button
                                    className="btn btn-primary btn-sm"
                                    style={{ marginTop: 12 }}
                                    onClick={() => { setRadiusKm(20); runSearch(origin || effectiveOrigin, 20); }}
                                >
                                    وسّع النطاق لـ{fmt(20)} كم وابحث تاني
                                </button>
                            ) : null}
                        </div>
                    )}
                </>
            ) : null}

            <div className="card" style={{ padding: '14px 16px', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <Info size={17} color="var(--accent)" style={{ flex: '0 0 auto', marginTop: 3 }} />
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.95, color: 'var(--text-2)' }}>
                    المصدر: <strong>OpenStreetMap</strong> (بيانات مفتوحة بيحررها متطوعون حول العالم) عبر Overpass — من غير حساب
                    ولا مفتاح API، وموقعك مش بيتحفظ ولا بيتبعت لأي مكان غير طلب البحث نفسه.
                    علامة «حلال» جاية من تسجيل المكان في الخريطة، فاتأكد بنفسك قبل ما تعتمد عليها،
                    ولو لقيت مكان ناقص تقدر تضيفه على OpenStreetMap وهيفيد غيرك.
                </p>
            </div>
        </div>
    );
}
