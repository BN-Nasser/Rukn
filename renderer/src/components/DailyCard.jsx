import React, { useState } from 'react';
import { BookOpen, Quote, Copy, Check, Share2, ChevronRight } from 'lucide-react';
import { copyText } from '../lib/clipboard';
import { useToasts } from '../lib/hooks';
import { shareTextForAyah, shareTextForHadith } from '../lib/daily';

/* Rukn 1.1.17 — آية اليوم / حديث اليوم: THE shared daily cards.
 *
 * Every surface that shows today's ayah or hadith renders THESE cards
 * (Adhkar page daily section, Home screen card) and reads its data from
 * renderer/src/lib/daily.js — one source, one rotation, one notification.
 * Props: { ayah, hadith, onOpenAyah, compact }
 *   ayah   — { surah, surahName, ayah, text } from getDailyAyah()
 *   hadith — { narrator, text, source, grade } from getDailyHadith()
 *   onOpenAyah — optional: called with the ayah to open it in the mushaf
 *   compact — smaller card (Home screen); default is the full card.
 * Share: navigator.share when the platform has it (mobile), otherwise
 * copy-to-clipboard with a toast — the user pastes it anywhere. */

async function shareOrCopy(text, toast) {
    try {
        if (typeof navigator !== 'undefined' && navigator.share) {
            await navigator.share({ text });
            return true;
        }
    } catch (_) { /* share cancelled/failed — fall through to copy */ }
    const ok = await copyText(text);
    if (ok && toast) toast('تم النسخ — الصقه في أي تطبيق للمشاركة');
    else if (toast) toast('تعذرت المشاركة', 'err');
    return ok;
}

export function AyahOfTheDayCard({ ayah, onOpenAyah, compact }) {
    const { toast } = useToasts();
    const [copied, setCopied] = useState(false);
    if (!ayah) return null;
    const doCopy = async () => {
        const ok = await copyText(shareTextForAyah(ayah));
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1400); }
        else toast('تعذر النسخ', 'err');
    };
    return (
        <div className="adhkar-daily-card">
            <span className="adhkar-daily-label"><BookOpen size={14} /> آية اليوم</span>
            <p className="adhkar-daily-text ayah-font">﴿{ayah.text}﴾</p>
            <span className="adhkar-daily-meta">سورة {ayah.surahName} — الآية {ayah.ayah}</span>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {onOpenAyah ? (
                    <button className="btn btn-gold btn-sm" onClick={() => onOpenAyah(ayah)}>
                        <BookOpen size={13} /> افتح في المصحف <ChevronRight size={13} />
                    </button>
                ) : null}
                <button className="btn btn-ghost btn-sm" onClick={doCopy}>
                    {copied ? <Check size={13} color="var(--success)" /> : <Copy size={13} />} {copied ? 'تم النسخ' : 'نسخ'}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => shareOrCopy(shareTextForAyah(ayah), toast)}>
                    <Share2 size={13} /> مشاركة
                </button>
            </div>
            {compact ? null : (
                <span className="adhkar-daily-meta">آية جديدة كل يوم — نفس الآية على كل أجهزتك</span>
            )}
        </div>
    );
}

export function HadithOfTheDayCard({ hadith, compact }) {
    const { toast } = useToasts();
    const [copied, setCopied] = useState(false);
    if (!hadith) return null;
    const doCopy = async () => {
        const ok = await copyText(shareTextForHadith(hadith));
        if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1400); }
        else toast('تعذر النسخ', 'err');
    };
    return (
        <div className="adhkar-daily-card">
            <span className="adhkar-daily-label"><Quote size={14} /> حديث اليوم</span>
            <p className="adhkar-daily-text" style={{ fontSize: 19, lineHeight: 2 }}>قال رسول الله ﷺ: «{hadith.text}»</p>
            <span className="adhkar-daily-meta">
                {hadith.narrator ? `عن ${hadith.narrator} · ` : ''}{hadith.source || ''}
                {hadith.grade ? ` (${hadith.grade})` : ''}
                {hadith.nawawi ? ` · الأربعون النووية — الحديث ${hadith.nawawi}` : ''}
            </span>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-ghost btn-sm" onClick={doCopy}>
                    {copied ? <Check size={13} color="var(--success)" /> : <Copy size={13} />} {copied ? 'تم النسخ' : 'نسخ'}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => shareOrCopy(shareTextForHadith(hadith), toast)}>
                    <Share2 size={13} /> مشاركة
                </button>
            </div>
            {compact ? null : (
                <span className="adhkar-daily-meta">حديث جديد كل يوم من الأربعين النووية — نص حرفي مع التخريج</span>
            )}
        </div>
    );
}

/* Both cards side by side (the Adhkar daily section). */
export default function DailyCards({ ayah, hadith, onOpenAyah }) {
    return (
        <div className="adhkar-daily-grid">
            <AyahOfTheDayCard ayah={ayah} onOpenAyah={onOpenAyah} />
            <HadithOfTheDayCard hadith={hadith} />
        </div>
    );
}
