/* Asma Allah al-Husna (أسماء الله الحسنى) — Rukn 1.1.17.
 * The 99 names with Arabic + meaning + audio.
 * Names + transliteration: AlAdhan API (api.aladhan.com/v1/asmaAlHusna),
 * the standard enumeration as in Jami` at-Tirmidhi 3507.
 * Audio: one full recitation stream (islam.hasnats.com) played through
 * the app's global player. Per-name audio: NO reliable free source with
 * clear rights was found (checked 2026-12-01: the only free per-name
 * sets are bundled inside other apps or on YouTube) — the page says so
 * honestly instead of linking dead files. */

import React, { useMemo, useState } from 'react';
import { Search, Play, Pause, Star, Volume2 } from 'lucide-react';
import { ASMA_HUSNA, ASMA_AUDIO_URL, ASMA_AUDIO_NOTE, searchNames, nameOfDay } from '../lib/asma-husna';
import { useAudio } from '../lib/audio';

export default function AsmaHusnaPage() {
    const [query, setQuery] = useState('');
    const { play, toggle, playing, track } = useAudio();
    const ofDay = useMemo(() => nameOfDay(new Date()), []);
    const results = useMemo(() => searchNames(query), [query]);
    const isPlayingFull = playing && track && track.key === 'asma-husna-full';

    const playFull = () => {
        if (isPlayingFull) { toggle(); return; }
        play({
            src: ASMA_AUDIO_URL,
            title: 'أسماء الله الحسنى — التسجيل الكامل',
            sub: 'الأسماء التسعة والتسعون',
            local: false,
            key: 'asma-husna-full',
        });
    };

    return (
        <div className="ah-page">
            <div className="page-header page-header-premium">
                <h1 className="page-title">أسماء الله الحسنى</h1>
                <p className="page-sub">الأسماء التسعة والتسعون — كما وردت في حديث الترمذي (3507)</p>
            </div>

            <div className="card ah-day">
                <div className="ah-day-label"><Star size={15} /> اسم اليوم</div>
                <div className="ah-day-name">{ofDay.name}</div>
                <div className="ah-day-trans">{ofDay.transliteration}</div>
                <div className="ah-day-meaning">{ofDay.meaning}</div>
            </div>

            <div className="card ah-audio">
                <Volume2 size={18} />
                <div>
                    <b>استمع إلى الأسماء كاملة</b>
                    <p className="ph-hint">{ASMA_AUDIO_NOTE} — يحتاج اتصالاً بالإنترنت.</p>
                </div>
                <button className="btn btn-gold btn-sm" onClick={playFull}>
                    {isPlayingFull ? <Pause size={14} /> : <Play size={14} />} {isPlayingFull ? 'إيقاف مؤقت' : 'تشغيل'}
                </button>
            </div>
            <p className="ph-hint ah-audio-note">تشغيل كل اسم على حدة غير متاح بعد — لا يوجد مصدر مجاني موثوق لملفات صوتية منفصلة لكل اسم؛ التسجيل الكامل أعلاه هو المتاح.</p>

            <div className="search-shell ah-search">
                <Search size={15} className="search-icon" />
                <input
                    className="input"
                    dir="auto"
                    placeholder="ابحث بالاسم أو المعنى… (مثال: الرحمن)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
            </div>

            <p className="ph-hint">{results.length} من 99 اسماً</p>
            <div className="ah-grid">
                {results.map((e) => (
                    <div key={e.number} className="card ah-card">
                        <span className="ah-num">{e.number}</span>
                        <span className="ah-name">{e.name}</span>
                        <span className="ah-trans">{e.transliteration}</span>
                        <span className="ah-meaning">{e.meaning}</span>
                    </div>
                ))}
            </div>
            {!results.length ? <p className="ph-hint">لا نتائج مطابقة — جرّب كلمة أخرى.</p> : null}
        </div>
    );
}
