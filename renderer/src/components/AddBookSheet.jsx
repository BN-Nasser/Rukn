import React, { useEffect, useState } from 'react';

/* Add-book sheet (brief §3.6). This tree has no personal-books screen
 * yet, so the sheet is built and self-contained but not reachable until
 * that screen lands — it is NOT wired to a fake library. When the books
 * list arrives: render <AddBookSheet open onClose onSave /> behind an
 * «أضف كتابًا» button; the form must never be permanently on the page.
 * Fields: title, author, category, PDF, cover, table of contents. */

const EMPTY = { title: '', author: '', category: '', toc: '' };

export default function AddBookSheet({ open, onClose, onSave }) {
    const [form, setForm] = useState(EMPTY);
    const [pdf, setPdf] = useState(null);
    const [cover, setCover] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') onClose && onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

    const save = () => {
        if (!form.title.trim()) { setError('عنوان الكتاب مطلوب'); return; }
        if (!pdf) { setError('اختر ملف PDF للكتاب'); return; }
        setError('');
        if (onSave) onSave({ ...form, title: form.title.trim(), pdf, cover });
        setForm(EMPTY); setPdf(null); setCover(null);
        if (onClose) onClose();
    };

    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
            <div className="sheet add-book-sheet" role="dialog" aria-modal="true" aria-label="أضف كتابًا">
                <h2 className="sheet-title">أضف كتابًا</h2>
                <label className="field"><span className="label">العنوان</span>
                    <input className="input" value={form.title} onChange={set('title')} autoFocus /></label>
                <label className="field"><span className="label">المؤلف</span>
                    <input className="input" value={form.author} onChange={set('author')} /></label>
                <label className="field"><span className="label">التصنيف</span>
                    <input className="input" value={form.category} onChange={set('category')} /></label>
                <label className="field"><span className="label">ملف الكتاب (PDF)</span>
                    <input className="input" type="file" accept="application/pdf"
                        onChange={(e) => setPdf(e.target.files && e.target.files[0] ? e.target.files[0] : null)} /></label>
                <label className="field"><span className="label">الغلاف (اختياري)</span>
                    <input className="input" type="file" accept="image/*"
                        onChange={(e) => setCover(e.target.files && e.target.files[0] ? e.target.files[0] : null)} /></label>
                <label className="field"><span className="label">فهرس المحتويات (اختياري)</span>
                    <textarea className="input" rows={4} value={form.toc} onChange={set('toc')} /></label>
                {error ? <p className="sheet-error" role="alert">{error}</p> : null}
                <div className="sheet-actions">
                    <button className="btn btn-ghost" onClick={onClose}>إلغاء</button>
                    <button className="btn btn-primary" onClick={save}>حفظ الكتاب</button>
                </div>
            </div>
        </div>
    );
}
