/* Tadabbur word panel — Rukn 1.1.17.
 * Opens when the reader taps a word in «كلمة بكلمة» mode. Tabs:
 *  - المعنى: the word's Arabic meaning (السراج في بيان غريب القرآن),
 *    root + lemma, part of speech, English meaning, transliteration.
 *  - الإعراب: the ayah's i'rab from «الجدول في إعراب القرآن الكريم»
 *    (محمود صافي) — verbatim, attributed.
 *  - سبب النزول: the ayah's reason for revelation from «أسباب نزول
 *    القرآن» (الواحدي) — verbatim, attributed; shown only when the
 *    source has one for this ayah (564 ayahs).
 * All religious text is verbatim from its source — nothing is written
 * by the app. */
import React, { useState } from 'react';
import { BookOpenText, X, Sparkles, Info } from 'lucide-react';

export default function TadabburPanel({ word, ayahLabel, irab, irabLoading, asbab, asbabLoading, onClose }) {
    const [tab, setTab] = useState('meaning');
    if (!word) return null;
    const tabs = [
        { id: 'meaning', label: 'معنى الكلمة' },
        { id: 'irab', label: 'الإعراب' },
        { id: 'asbab', label: 'سبب النزول' },
    ];
    return (
        <div className="tafsir-panel tadabbur-panel fade-in" role="region" aria-label="تدبر الكلمة">
            <div className="tafsir-panel-head">
                <span className="tafsir-panel-title"><Sparkles size={15} color="var(--gold)" /> تدبّر — {ayahLabel}</span>
                <span className="tafsir-panel-source">اضغط أي كلمة في المصحف لترى معناها وجذرها وإعرابها</span>
                <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق"><X size={15} /></button>
            </div>
            <div className="tadabbur-word ayah-font" lang="ar" dir="rtl">{word.text}</div>
            <div className="seg" role="group" aria-label="أقسام التدبر" style={{ marginTop: 10 }}>
                {tabs.map((t) => (
                    <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
                ))}
            </div>
            {tab === 'meaning' ? (
                <div className="tadabbur-meaning">
                    {word.meaning ? (
                        <p className="tadabbur-meaning-text">{word.meaning}</p>
                    ) : (
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                            لا يوجد معنى خاص لهذه الكلمة في «السراج في بيان غريب القرآن» — الكلمة من الألفاظ المألوفة.
                        </p>
                    )}
                    <div className="tadabbur-grid">
                        {word.root ? (<div><span>الجذر</span><b className="ayah-font">{word.root}</b></div>) : null}
                        {word.lemma ? (<div><span>المصدر / الاسم</span><b className="ayah-font">{word.lemma}</b></div>) : null}
                        {word.pos ? (<div><span>نوع الكلمة</span><b>{word.pos}{word.inflection ? ` — ${word.inflection}` : ''}</b></div>) : null}
                        {word.phonetic ? (<div><span>النطق</span><b dir="ltr">{word.phonetic}</b></div>) : null}
                        {word.en ? (<div><span>المعنى بالإنجليزية</span><b dir="ltr">{word.en}</b></div>) : null}
                    </div>
                    <p className="tadabbur-source">
                        المعنى: «السراج في بيان غريب القرآن» — محمد بن عبد العزيز الخضيري ·
                        الصرف والجذر: Quranic Arabic Corpus (corpus.quran.com)
                    </p>
                </div>
            ) : null}
            {tab === 'irab' ? (
                <div>
                    {irabLoading ? (
                        <p className="text-muted" style={{ fontSize: 13 }}>جاري تحميل الإعراب…</p>
                    ) : irab ? (
                        <>
                            <p className="tafsir-row-text" style={{ whiteSpace: 'pre-wrap' }}>{irab}</p>
                            <p className="tadabbur-source">«الجدول في إعراب القرآن الكريم» — محمود بن عبد الرحيم صافي (دار الرشيد، 1418هـ)</p>
                        </>
                    ) : (
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>لا يوجد إعراب لهذه الآية في «الجدول في إعراب القرآن».</p>
                    )}
                </div>
            ) : null}
            {tab === 'asbab' ? (
                <div>
                    {asbabLoading ? (
                        <p className="text-muted" style={{ fontSize: 13 }}>جاري تحميل سبب النزول…</p>
                    ) : asbab ? (
                        <>
                            <p className="tafsir-row-text" style={{ whiteSpace: 'pre-wrap' }}>{asbab}</p>
                            <p className="tadabbur-source">«أسباب نزول القرآن» — الواحدي</p>
                        </>
                    ) : (
                        <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                            <Info size={13} style={{ verticalAlign: -2 }} /> لم يرد سبب نزول خاص بهذه الآية في كتاب الواحدي — أكثر الآيات ليس لها سبب نزول مروي.
                        </p>
                    )}
                </div>
            ) : null}
            <p className="tadabbur-hint"><BookOpenText size={13} color="var(--gold)" /> الإعراب وسبب النزول للآية كاملة — اضغط كلمة أخرى من نفس الآية لترى معناها.</p>
        </div>
    );
}

export function TadabburWordFallback({ words, onPick }) {
    /* Ayahs where the corpus word count differs from the mushaf's
     * (9 ayahs) — show the corpus words as their own list. */
    if (!words || !words.length) return null;
    return (
        <div className="tadabbur-fallback">
            <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.9 }}>
                تقسيم كلمات هذه الآية في مصدر الصرف يختلف قليلاً عن المصحف — اختر الكلمة من القائمة:
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {words.map((w, i) => (
                    <button key={i} className="chip" onClick={() => onPick(i)}>
                        <span className="ayah-font">{w[0]}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}
