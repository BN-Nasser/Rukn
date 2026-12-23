import React, { useEffect, useState } from 'react';
import { ShieldCheck, ChevronRight, Play, Pause } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { safeMedia } from '../lib/bridge';
import { navigate } from '../lib/router';
import { useAudio } from '../lib/audio.jsx';
import EmptyState from '../components/EmptyState';

export default function HisnPage({ id }) {
    const [hisn, setHisn] = useState([]);
    const [loading, setLoading] = useState(true);
    const { play, toggle, playing, track } = useAudio();

    useEffect(() => {
        bridge.data('hisnmuslim')
            .then((h) => { setHisn(h); setLoading(false); })
            .catch(() => { setLoading(false); });
    }, []);

    if (loading) {
        return <div className="loading-block"><div className="spinner" /><span>جاري تحميل الحصن…</span></div>;
    }

    /* --- detail view for one chapter --- */
    if (id) {
        const entry = hisn.find((x) => x.id === id);
        if (!entry) return <div className="page"><EmptyState icon="search" title="الباب غير موجود" /></div>;
        return (
            <div className="page">
                <div className="row-between mb-16">
                    <button className="btn btn-ghost btn-sm" onClick={() => navigate('/adhkar?section=hisn')}><ChevronRight size={14} /> الأذكار</button>
                </div>
                <div className="hisn-hero fade-in">
                    <div className="hisn-hero-ornament">۞</div>
                    <h1>{entry.category}</h1>
                    <p>{entry.array.length} أذكار · {entry.audio ? 'مع تلاوة صوتية' : 'بدون تلاوة صوتية'}</p>
                </div>

                <div className="grid grid-2 mb-16">
                    {entry.array.map((v, i) => (
                        <div key={v.id} className="card adhkar-card">
                            <div className="row-between" style={{ gap: 8 }}>
                                <span className="adhkar-num">{String(i + 1).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d])}</span>
                                <span className="adhkar-count-pill once">حصن المسلم</span>
                            </div>
                            <p className="ayah-font" style={{ fontSize: 18, lineHeight: 2.1, userSelect: 'text' }}>{v.text}</p>
                        </div>
                    ))}
                </div>

                <div className="card fade-in hisn-audio-card">
                    <button className={`btn btn-sm ${playing && track?.key === 'hisn-' + entry.id ? 'btn-warn' : 'btn-primary'}`} onClick={() => {
                        if (playing && track?.key === 'hisn-' + entry.id) { toggle(); return; }
                        play({ src: safeMedia(entry.audio), title: `${entry.category} — تلاوة`, local: false, key: 'hisn-' + entry.id });
                    }}>
                        {playing && track?.key === 'hisn-' + entry.id ? <Pause size={15} /> : <Play size={15} />} {playing && track?.key === 'hisn-' + entry.id ? 'إيقاف مؤقت' : 'إستماع '}
                    </button>
                    <span className="text-muted" style={{ fontSize: 12, fontWeight: 600 }}>تشغيل مستمر أثناء التنقل بين الصفحات</span>
                </div>
            </div>
        );
    }

    return (
        <div className="page">
            <div className="row-between mb-16">
                <button className="btn btn-ghost btn-sm" onClick={() => navigate('/adhkar?section=hisn')}><ChevronRight size={14} /> الأذكار</button>
            </div>
            <div className="page-header page-header-premium">
                <h1 className="page-title"><ShieldCheck size={24} color="var(--gold)" /> حصن المسلم</h1>
                <p className="page-sub">{hisn.length.toLocaleString('ar-EG')} باباً من أذكار اليوم والليلة مع تلاوة صوتية لكل باب</p>
            </div>
            <div className="adhkar-hero">
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{hisn.length.toLocaleString('ar-EG')}</span>
                    <span className="adhkar-hero-label">باباً</span>
                </div>
                <div className="adhkar-hero-stat">
                    <span className="adhkar-hero-num">{hisn.reduce((n, h) => n + (h.array || []).length, 0).toLocaleString('ar-EG')}</span>
                    <span className="adhkar-hero-label">ذكراً ودعاءً</span>
                </div>
                <div className="adhkar-hero-verse ayah-font">﴿ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ ﴾</div>
            </div>
            <div className="grid grid-2">
                {hisn.map((h, i) => (
                    <button key={h.id} className="card card-hover hisn-chapter-card" onClick={() => navigate('/hisn/' + h.id)}>
                        <span className="adhkar-num">{String(i + 1).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d])}</span>
                        <div className="grow" style={{ textAlign: 'start' }}>
                            <div style={{ fontWeight: 800, fontSize: 15, lineHeight: 1.7 }}>{h.category}</div>
                            <p className="text-muted mt-8" style={{ fontSize: 12, fontWeight: 700 }}>{h.array.length} أذكار{h.audio ? ' · مع تلاوة صوتية' : ''}</p>
                        </div>
                        <ChevronRight size={16} className="text-muted" />
                    </button>
                ))}
            </div>
        </div>
    );
}
