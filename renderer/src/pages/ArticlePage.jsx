import React, { useEffect, useState } from 'react';
import { ChevronRight, Share2, Clock, User } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useToasts } from '../lib/hooks';
import { TYPE_META, readingTime } from '../lib/format';
import { navigate, goBack } from '../lib/router';
import { copyText } from '../lib/clipboard';
import EmptyState from '../components/EmptyState';
import PremiumReader from '../components/PremiumReader';

/* Every article/biography entry opens in the paginated premium reader:
 * full pages (left/right turn) or vertical scroll, TOC, search, pen,
 * notes and resume — the page fills the viewport, nothing is clipped. */
export default function ArticlePage({ id }) {
    const [item, setItem] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const { toast } = useToasts();

    useEffect(() => {
        setLoading(true);
        setError(false);
        bridge.library.item(id)
            .then((it) => {
                if (!it) { setError(true); setLoading(false); return; }
                setItem(it);
                setLoading(false);
            })
            .catch(() => { setError(true); setLoading(false); });
    }, [id]);

    if (loading) {
        return (
            <div className="loading-block">
                <div className="spinner" />
                <span>جاري تحميل المحتوى…</span>
            </div>
        );
    }

    if (error || !item) {
        return (
            <div className="page">
                <EmptyState icon="search" title="المحتوى غير متوفر" desc="ربما أُزيل أو لم يكتمل تحميل المكتبة بعد.">
                    <button className="btn btn-ghost" onClick={() => navigate('/')}>العودة للرئيسية</button>
                </EmptyState>
            </div>
        );
    }

    const meta = TYPE_META[item.type] || TYPE_META.khutbahs;
    const crumbs = item.breadcrumbs || [];

    const copyArticle = async () => {
        const ok = await copyText(item.title + '\n\n' + item.content);
        if (ok) toast('نُسخ المحتوى');
        else toast('تعذر النسخ', 'err');
    };

    const quizAnswer = item.type === 'quiz' && item.quiz
        ? (item.quiz.answers || []).filter((a) => a.correct).map((a) => a.text).join('، ')
        : '';

    return (
        <div className="page reader-page">
            <div className="reader-bar">
                <button className="btn btn-ghost btn-sm" onClick={goBack}>
                    <ChevronRight size={14} /> رجوع
                </button>
                <span className={`badge ${meta.badge}`}>{meta.label}</span>
                <span className="reader-bar-title" title={item.title}>{item.title}</span>
                {crumbs.slice(0, 2).map((c) => <span key={c.label} className="chip">{c.label}</span>)}
                {item.author ? <span className="chip"><User size={12} /> {item.author}</span> : null}
                {item.dateText ? <span className="chip">{item.dateText}</span> : null}
                {item.readingTime ? <span className="chip"><Clock size={12} /> {readingTime(item.readingTime)}</span> : null}
                {(item.categories || []).slice(0, 3).map((c) => <span key={c} className="chip">{c}</span>)}
                <button className="btn btn-ghost btn-sm" onClick={copyArticle}>
                    <Share2 size={15} /> نسخ
                </button>
            </div>

            <PremiumReader embedded
                id={`article:${item.id || id}`}
                title={item.title}
                subtitle={[item.author, meta.label].filter(Boolean).join(' · ')}
                text={quizAnswer ? `${item.content}\n\n## إجابة مختصرة\n\n${quizAnswer}` : item.content} />
        </div>
    );
}
