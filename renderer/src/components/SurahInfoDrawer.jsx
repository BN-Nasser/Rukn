/* Surah info drawer — Rukn 1.1.17.
 * Full surah information: name meaning + naming reason, Makki/Madani,
 * virtues (with hadith references), the Prophet's guidance on it,
 * revelation reasons, topics, purposes. Text is verbatim from
 * Quranpedia's surah information (compiled from the classical sources);
 * fields the source has nothing for are simply omitted. */
import React from 'react';
import { X, BookOpenText } from 'lucide-react';
import { SURAH_INFO_FIELDS } from '../lib/tadabbur';

export default function SurahInfoDrawer({ info, surah, onClose }) {
    if (!info || !surah) return null;
    const fields = SURAH_INFO_FIELDS
        .map((f) => ({ ...f, value: info[f.key] }))
        .filter((f) => f.value);
    return (
        <div className="tafsir-panel surah-info-drawer fade-in" role="region" aria-label={`معلومات سورة ${surah.Name}`}>
            <div className="tafsir-panel-head">
                <span className="tafsir-panel-title"><BookOpenText size={15} color="var(--gold)" /> عن سورة {surah.Name}</span>
                <span className="tafsir-panel-source">معلومات السورة — المصدر: الموسوعة القرآنية (Quranpedia)</span>
                <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="إغلاق"><X size={15} /></button>
            </div>
            <div className="row wrap" style={{ gap: 6, marginBottom: 6 }}>
                <span className="chip" style={{ fontSize: 11 }}>ترتيبها {surah.Number}</span>
                {info.type ? <span className="chip" style={{ fontSize: 11 }}>{info.type}</span> : null}
                {info.descent ? <span className="chip" style={{ fontSize: 11 }}>ترتيب النزول: {info.descent}</span> : null}
                {info.words ? <span className="chip" style={{ fontSize: 11 }}>{info.words} كلمة</span> : null}
                {info.ayahs ? <span className="chip" style={{ fontSize: 11 }}>{info.ayahs} آية (العد الكوفي)</span> : null}
            </div>
            {fields.length === 0 ? (
                <p className="text-muted" style={{ fontSize: 13, lineHeight: 1.9 }}>لا توجد معلومات إضافية عن هذه السورة في المصدر.</p>
            ) : fields.map((f) => (
                <div key={f.key} className="tafsir-row">
                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>{f.title}</div>
                    <p className="tafsir-row-text" style={{ whiteSpace: 'pre-wrap' }}>{f.value}</p>
                </div>
            ))}
        </div>
    );
}
