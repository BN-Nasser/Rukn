import React, { useMemo, useState } from 'react';
import { Compass, MapPin, Camera } from 'lucide-react';
import QiblaCamera from '../components/QiblaCamera';
import { useSettings } from '../lib/hooks';
import { qiblaBearing, distanceKm, compassPoint } from '../lib/qibla';

const DEFAULT_LAT = '30.0444'; /* القاهرة */
const DEFAULT_LON = '31.2357';

const fmt = (n) => Number(n || 0).toLocaleString('ar-EG');

export default function QiblaPage() {
    const { settings } = useSettings();
    const savedLat = settings?.prayer_lat ? String(settings.prayer_lat) : '';
    const savedLon = settings?.prayer_lon ? String(settings.prayer_lon) : '';
    const hasSavedLoc = Boolean(savedLat && savedLon);

    /* Manual coordinates — prefilled from the saved prayer location when one
     * exists, otherwise from Cairo as the default. */
    const [lat, setLat] = useState('');
    const [lon, setLon] = useState('');
    const [manual, setManual] = useState(false);
    const [camOpen, setCamOpen] = useState(false);

    const activeLat = manual ? lat : (savedLat || DEFAULT_LAT);
    const activeLon = manual ? lon : (savedLon || DEFAULT_LON);
    const usingSaved = !manual && hasSavedLoc;
    const usingDefault = !manual && !hasSavedLoc;

    const bearing = useMemo(() => qiblaBearing(activeLat, activeLon), [activeLat, activeLon]);
    const dist = useMemo(() => distanceKm(activeLat, activeLon), [activeLat, activeLon]);
    const point = bearing == null ? null : compassPoint(bearing);

    const locationLabel = usingSaved
        ? (settings?.prayer_location_name || `${savedLat}, ${savedLon}`)
        : usingDefault
            ? 'القاهرة (افتراضي — لم يتم حفظ موقع بعد)'
            : `${activeLat}, ${activeLon}`;

    const valid = bearing != null && dist != null;

    const openManual = () => {
        setLat(savedLat || DEFAULT_LAT);
        setLon(savedLon || DEFAULT_LON);
        setManual(true);
    };

    return (
        <div className="page">
            <div className="page-header">
                <h1 className="page-title"><Compass size={24} color="var(--accent)" /> اتجاه القبلة</h1>
                <p className="page-sub">اتجاه الكعبة المشرفة من موقعك — يُحسب محلياً على جهازك</p>
            </div>

            {/* Rukn 1.1.12: full-width card (was a 560px centered card with
             * big voids around it) — the dial stays centered inside. */}
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
                <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 16 }}>
                    <MapPin size={17} color="var(--accent)" />
                    <span style={{ fontWeight: 800, fontSize: 14 }}>
                        {usingSaved ? `الموقع المحفوظ: ${locationLabel}` : locationLabel}
                    </span>
                </div>

                {valid ? (
                    <>
                        {/* Compass dial — needle rotates to the bearing (0° = north at top). */}
                        <div
                            style={{
                                position: 'relative', width: 240, height: 240, margin: '0 auto 16px',
                                borderRadius: '50%', border: '3px solid var(--accent)',
                                background: 'var(--card, transparent)',
                                boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
                            }}
                        >
                            <span style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', fontWeight: 900, fontSize: 18, color: 'var(--accent)' }}>ش</span>
                            <span style={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', fontWeight: 800, fontSize: 15 }}>ج</span>
                            <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontWeight: 800, fontSize: 15 }}>شرق</span>
                            <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontWeight: 800, fontSize: 15 }}>غرب</span>
                            <div
                                style={{
                                    position: 'absolute', left: '50%', top: '50%',
                                    width: 4, height: 96, marginLeft: -2, marginTop: -92,
                                    transformOrigin: '50% 92px',
                                    transform: `rotate(${bearing}deg)`,
                                    transition: 'transform 0.4s ease',
                                }}
                            >
                                <div style={{ width: 0, height: 0, margin: '0 auto', borderLeft: '10px solid transparent', borderRight: '10px solid transparent', borderBottom: '34px solid var(--accent)' }} />
                                <div style={{ width: 4, height: 58, margin: '0 auto', background: 'var(--accent)' }} />
                            </div>
                            <div style={{
                                position: 'absolute', left: '50%', top: '50%', width: 14, height: 14,
                                marginLeft: -7, marginTop: -7, borderRadius: '50%',
                                background: 'var(--accent)', border: '2px solid #fff',
                            }} />
                        </div>

                        <p style={{ textAlign: 'center', fontSize: 30, fontWeight: 900, margin: '4px 0' }}>
                            {fmt(Math.round(bearing * 10) / 10)}°
                        </p>
                        <p style={{ textAlign: 'center', fontSize: 17, fontWeight: 800, margin: '0 0 4px' }}>
                            {point} من الشمال
                        </p>
                        <p className="text-muted" style={{ textAlign: 'center', fontSize: 13, margin: '0 0 16px' }}>
                            المسافة إلى مكة المكرمة: حوالي {fmt(Math.round(dist))} كم
                        </p>

                        <div className="card" style={{ padding: '12px 16px', marginBottom: 0 }}>
                            <p style={{ fontSize: 13, lineHeight: 1.9, margin: 0 }}>
                                ملاحظة: جهاز الحاسوب لا يحتوي على بوصلة، لذلك الاتجاه المعروض هنا
                                مقاس من الشمال الحقيقي. لاستخدامه: وجّه البوصلة (أو هاتفك) نحو
                                الشمال، ثم استدر نحو الزاوية المعروضة ({fmt(Math.round(bearing))}°)
                                باتجاه عقارب الساعة لتستقبل القبلة.
                            </p>
                        </div>
                    </>
                ) : (
                    <p style={{ textAlign: 'center', fontWeight: 700 }}>أدخل إحداثيات صحيحة: خط العرض بين -90 و 90، وخط الطول بين -180 و 180</p>
                )}

                {valid ? (
                    <div style={{ textAlign: 'center', marginBottom: 12 }}>
                        <button className="btn btn-gold" onClick={() => setCamOpen(true)}><Camera size={16} /> القبلة بالكاميرا</button>
                    </div>
                ) : null}
                {camOpen && valid ? <QiblaCamera bearing={bearing} onClose={() => setCamOpen(false)} /> : null}

                <div className="divider" style={{ textAlign: 'center' }}>
                    <button className="btn ghost btn-sm" onClick={manual ? () => setManual(false) : openManual}>
                        {manual ? 'إلغاء الإدخال اليدوي' : 'إدخال إحداثيات يدوياً'}
                    </button>
                </div>

                {manual ? (
                    <div className="grid-2">
                        <label className="field">
                            <span className="label">خط العرض (Latitude)</span>
                            <input className="input" dir="ltr" placeholder="مثال: 30.0444" value={lat} onChange={(e) => setLat(e.target.value)} />
                        </label>
                        <label className="field">
                            <span className="label">خط الطول (Longitude)</span>
                            <input className="input" dir="ltr" placeholder="مثال: 31.2357" value={lon} onChange={(e) => setLon(e.target.value)} />
                        </label>
                    </div>
                ) : null}

                {!hasSavedLoc ? (
                    <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9, marginTop: 14, textAlign: 'center' }}>
                        لم يتم حفظ موقعك بعد — يُستخدم موقع القاهرة افتراضياً أعلاه.
                        لحفظ مدينتك نهائياً اذهب إلى{' '}
                        <a href="#/prayer" style={{ color: 'var(--accent)', fontWeight: 800 }}>أوقات الصلاة</a>
                        {' '}وحدّد موقعك هناك، أو من{' '}
                        <a href="#/settings/prayer" style={{ color: 'var(--accent)', fontWeight: 800 }}>الإعدادات</a>.
                    </p>
                ) : null}
            </div>
        </div>
    );
}

