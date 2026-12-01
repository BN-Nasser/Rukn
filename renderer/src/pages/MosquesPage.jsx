/* Nearby mosques (المساجد القريبة) — Rukn 1.1.17.
 * Mobile-first: device location when granted, else the saved prayer
 * location, else manual city search. Desktop: manual city search.
 * Data: OpenStreetMap via the Overpass API — free, no key (see
 * lib/mosques.js). When the service fails or finds nothing, the page
 * says so honestly instead of inventing mosques. */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, Navigation, Search, LocateFixed, ExternalLink, Loader } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings, useToasts } from '../lib/hooks';
import { normalizeLocationPermission } from '../lib/location';
import { searchMosques, geocodeCity, DEFAULT_RADIUS_M } from '../lib/mosques';

const RADII = [2000, 5000, 10000, 20000];

const ERROR_TEXT = {
    'no-location': 'حدّد موقعاً أولاً — استخدم موقعك المحفوظ أو ابحث عن مدينة.',
    network: 'تعذّر الاتصال بخدمة الخرائط — تحقق من الإنترنت وحاول مجدداً.',
    service: 'خدمة الخرائط لا تجيب الآن — حاول بعد قليل.',
    empty: 'لا توجد مساجد مسجلة في OpenStreetMap ضمن هذا النطاق — جرّب نطاقاً أوسع أو مدينة أخرى.',
};

export default function MosquesPage() {
    const { settings } = useSettings();
    const { toast } = useToasts();
    const [center, setCenter] = useState(null); // { lat, lon, label }
    const [radius, setRadius] = useState(DEFAULT_RADIUS_M);
    const [results, setResults] = useState(null); // { mosques } | { error }
    const [loading, setLoading] = useState(false);
    const [locating, setLocating] = useState(false);
    const [query, setQuery] = useState('');
    const [places, setPlaces] = useState([]);
    const [searching, setSearching] = useState(false);
    const seqRef = useRef(0);

    const permission = normalizeLocationPermission(settings?.location_permission);

    const runSearch = useCallback(async (c, r) => {
        if (!c) return;
        const seq = ++seqRef.current;
        setLoading(true);
        const res = await searchMosques({ lat: c.lat, lon: c.lon, radiusM: r });
        if (seq !== seqRef.current) return;
        setResults(res);
        setLoading(false);
    }, []);

    /* Start from the saved prayer location when present. */
    useEffect(() => {
        const lat = Number(settings?.prayer_lat);
        const lon = Number(settings?.prayer_lon);
        if (Number.isFinite(lat) && Number.isFinite(lon) && !center) {
            const c = { lat, lon, label: settings?.prayer_location_name || 'موقعي المحفوظ' };
            setCenter(c);
            runSearch(c, radius);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings?.prayer_lat, settings?.prayer_lon]);

    useEffect(() => {
        if (center) runSearch(center, radius);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [radius]);

    const useDeviceLocation = () => {
        if (permission === 'denied') {
            toast('الموقع مرفوض من الإعدادات — استخدم البحث عن مدينة', 'info');
            return;
        }
        if (!navigator.geolocation) {
            toast('المتصفح لا يدعم تحديد الموقع — ابحث عن مدينة', 'err');
            return;
        }
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setLocating(false);
                const c = { lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'موقعي الحالي' };
                setCenter(c);
                runSearch(c, radius);
            },
            () => {
                setLocating(false);
                toast('تعذّر تحديد موقعك — ابحث عن مدينة', 'err');
            },
            { timeout: 15000 },
        );
    };

    const searchCity = async () => {
        const q = query.trim();
        if (!q) return;
        setSearching(true);
        const res = await geocodeCity(q);
        setSearching(false);
        if (res.error || !res.places || !res.places.length) {
            setPlaces([]);
            toast(ERROR_TEXT[res.error] || 'لا نتائج', 'info');
            return;
        }
        setPlaces(res.places);
    };

    const pickPlace = (p) => {
        const c = { lat: p.lat, lon: p.lon, label: p.name };
        setCenter(c);
        setPlaces([]);
        setQuery(p.name);
        runSearch(c, radius);
    };

    const openDirections = (m) => {
        const url = `https://www.google.com/maps/dir/?api=1&destination=${m.lat},${m.lon}`;
        bridge.openExternal(url).catch(() => {});
    };

    return (
        <div className="mq-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">المساجد القريبة</h1>
                <p className="page-sub">مساجد حولك من خريطة OpenStreetMap — مجانية وبدون حساب</p>
            </div>

            <div className="card mq-controls">
                <div className="mq-row">
                    <button className="btn btn-gold btn-sm" onClick={useDeviceLocation} disabled={locating}>
                        <LocateFixed size={14} /> {locating ? 'جارٍ تحديد موقعك…' : 'استخدم موقعي الحالي'}
                    </button>
                    <span className="mq-center">
                        {center ? <><MapPin size={14} /> {center.label} ({center.lat.toFixed(3)}، {center.lon.toFixed(3)})</> : 'لم يُحدد موقع بعد'}
                    </span>
                </div>
                <div className="mq-row">
                    <div className="search-shell mq-search">
                        <Search size={15} className="search-icon" />
                        <input
                            className="input"
                            dir="auto"
                            placeholder="ابحث عن مدينة… (مثال: القاهرة)"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') searchCity(); }}
                        />
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={searchCity} disabled={searching}>
                        {searching ? <Loader size={14} /> : <Search size={14} />} بحث
                    </button>
                </div>
                {places.length ? (
                    <div className="mq-places">
                        {places.map((p) => (
                            <button key={`${p.lat},${p.lon}`} className="mq-place" onClick={() => pickPlace(p)}>
                                <MapPin size={14} /> {p.name} <span className="ph-hint">{p.displayName}</span>
                            </button>
                        ))}
                    </div>
                ) : null}
                <div className="mq-row">
                    <span>النطاق:</span>
                    {RADII.map((r) => (
                        <button key={r} className={`btn btn-sm ${radius === r ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setRadius(r)}>
                            {r >= 1000 ? `${r / 1000} كم` : `${r} م`}
                        </button>
                    ))}
                </div>
            </div>

            {loading ? (
                <div className="card mq-empty"><Loader size={20} /> جارٍ البحث عن المساجد…</div>
            ) : !results ? (
                <div className="card mq-empty">
                    <MapPin size={22} />
                    <p>اختر موقعاً لعرض المساجد القريبة منه.</p>
                </div>
            ) : results.error ? (
                <div className="card mq-empty">
                    <Navigation size={22} />
                    <p>{ERROR_TEXT[results.error] || 'تعذّر البحث.'}</p>
                    {center ? <button className="btn btn-gold btn-sm" onClick={() => runSearch(center, radius)}>إعادة المحاولة</button> : null}
                </div>
            ) : (
                <div className="card mq-list">
                    <div className="ph-list-title">{results.mosques.length} مسجداً حول {center?.label || 'موقعك'}</div>
                    {results.mosques.map((m) => (
                        <div key={m.id} className="mq-item">
                            <span className="mq-item-icon"><MapPin size={16} /></span>
                            <span className="mq-item-body">
                                <span className="mq-item-name">{m.name}</span>
                                {m.address ? <span className="mq-item-addr">{m.address}</span> : null}
                            </span>
                            <span className="mq-item-dist">{m.distanceKm} كم</span>
                            <button className="btn btn-ghost btn-sm" onClick={() => openDirections(m)} title="الاتجاهات">
                                <Navigation size={14} /> الاتجاهات <ExternalLink size={12} />
                            </button>
                        </div>
                    ))}
                    <p className="ph-hint">البيانات من OpenStreetMap — قد تكون بعض المساجد غير مسجلة فيها.</p>
                </div>
            )}
        </div>
    );
}
