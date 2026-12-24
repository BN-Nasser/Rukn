import React, { useEffect, useState } from 'react';
import { BookOpen, Globe2, Lock, UploadCloud } from 'lucide-react';
import {
    BOOK_CATEGORIES, COVER_COLORS, COMMUNITY_MAX_BYTES, formatBytes, formatOfFileName,
} from '../lib/books-core';
import * as bridge from '../lib/bridge';

/* Add-book sheet (premium): metadata + cover color + file + visibility.
 * Private = device + own Drive only. Community = pending the owner's
 * approval queue; nothing is public until Mohamed approves it. */
const EMPTY = { title: '', author: '', category: 'أخرى', description: '', coverColor: 'emerald' };

export default function AddBookSheet({ open, onClose, onSave, driveReady = false, onConnectDrive = null, folders = [], onCreateFolder = null }) {
    const [form, setForm] = useState(EMPTY);
    const [file, setFile] = useState(null);
    const [visibility, setVisibility] = useState('private');
    const [rights, setRights] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [folderId, setFolderId] = useState('');
    const [newFolder, setNewFolder] = useState('');

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') onClose && onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

    const pickDesktop = async () => {
        try {
            const picked = await bridge.books.pick();
            if (picked?.canceled) return;
            if (!picked.format) { setError('صيغة الملف لازم تكون PDF أو EPUB أو TXT'); return; }
            setError('');
            setFile(picked);
            if (!form.title) {
                setForm((f) => ({ ...f, title: picked.fileName.replace(/\.(pdf|epub|txt)$/i, '').replace(/[-_]+/g, ' ') }));
            }
        } catch (e) { setError(e.message || 'تعذر اختيار الملف'); }
    };

    const pickWeb = (e) => {
        const blob = e.target.files?.[0];
        if (!blob) return;
        const format = formatOfFileName(blob.name);
        if (!format) { setError('صيغة الملف لازم تكون PDF أو EPUB أو TXT'); return; }
        setError('');
        setFile({ blob, fileName: blob.name, format, sizeBytes: blob.size });
        if (!form.title) setForm((f) => ({ ...f, title: blob.name.replace(/\.(pdf|epub|txt)$/i, '') }));
    };

    const save = async () => {
        if (!form.title.trim()) { setError('عنوان الكتاب مطلوب'); return; }
        if (!file) { setError('اختر ملف الكتاب (PDF أو EPUB أو TXT)'); return; }
        if (visibility === 'community' && !rights) {
            setError('لازم تأكد إن عندك حق نشر الكتاب قبل مشاركته');
            return;
        }
        if (visibility === 'community' && file.sizeBytes > COMMUNITY_MAX_BYTES) {
            setError(`كتاب البرنامج أقصى حجم له ${formatBytes(COMMUNITY_MAX_BYTES)} عشان الاستضافة المجانية`);
            return;
        }
        setError('');
        setBusy(true);
        try {
            let chosenFolderId = folderId;
            if (newFolder.trim() && onCreateFolder) {
                const created = await onCreateFolder(newFolder.trim());
                chosenFolderId = created?.id || '';
            }
            const chosen = folders.find((f) => f.id === chosenFolderId);
            await onSave({
                ...form, title: form.title.trim(), visibility, rightsConfirmed: rights, file,
                folderId: chosenFolderId, folderName: chosen?.name || newFolder.trim(),
            });
            setForm(EMPTY); setFile(null); setVisibility('private'); setRights(false); setFolderId(''); setNewFolder('');
            onClose && onClose();
        } catch (e) {
            setError(e.message || 'تعذر حفظ الكتاب');
        } finally { setBusy(false); }
    };

    const cover = COVER_COLORS.find((c) => c[0] === form.coverColor) || COVER_COLORS[0];

    return (
        <div className="sheet-overlay" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
            <div className="sheet add-book-sheet" role="dialog" aria-modal="true" aria-label="أضف كتابًا">
                <h2 className="sheet-title">أضف كتابًا</h2>
                <div className="add-book-grid">
                    <div className="add-book-cover-preview" style={{
                        background: `linear-gradient(160deg, ${cover[2]}, ${cover[3]})`, color: cover[4],
                    }}>
                        <BookOpen size={22} />
                        <b>{form.title.trim() || 'عنوان الكتاب'}</b>
                        <span>{form.author.trim() || 'اسم المؤلف'}</span>
                        <i>{file ? file.format.toUpperCase() : 'PDF · EPUB · TXT'}</i>
                    </div>
                    <div className="add-book-fields">
                        <label className="field"><span className="label">العنوان *</span>
                            <input className="input" value={form.title} onChange={set('title')} autoFocus /></label>
                        <label className="field"><span className="label">المؤلف</span>
                            <input className="input" value={form.author} onChange={set('author')} /></label>
                        <label className="field"><span className="label">التصنيف</span>
                            <select className="input" value={form.category} onChange={set('category')}>
                                {BOOK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select></label>
                    </div>
                </div>
                <label className="field"><span className="label">نبذة عن الكتاب</span>
                    <textarea className="input" rows={3} value={form.description} onChange={set('description')}
                        placeholder="سطرين يعرّفوا القارئ بالكتاب…" /></label>
                <div className="field"><span className="label">لون الغلاف</span>
                    <div className="cover-swatches">
                        {COVER_COLORS.map(([id, label, from, to]) => (
                            <button key={id} type="button" title={label} aria-label={label}
                                className={`cover-swatch${form.coverColor === id ? ' on' : ''}`}
                                style={{ background: `linear-gradient(150deg, ${from}, ${to})` }}
                                onClick={() => setForm((f) => ({ ...f, coverColor: id }))} />
                        ))}
                    </div>
                </div>
                <div className="field"><span className="label">ملف الكتاب (PDF / EPUB / TXT) *</span>
                    {bridge.books?.available() ? (
                        <button type="button" className="btn btn-ghost add-book-pick" onClick={pickDesktop}>
                            <UploadCloud size={17} />
                            {file ? `${file.fileName} · ${formatBytes(file.sizeBytes)}` : 'اختر ملف من الجهاز'}
                        </button>
                    ) : (
                        <input className="input" type="file" accept=".pdf,.epub,.txt,application/pdf,application/epub+zip,text/plain"
                            onChange={pickWeb} />
                    )}
                </div>
                <div className="field"><span className="label">المجلد</span>
                    <div className="add-book-folder-row">
                        <select className="input" value={folderId} onChange={(e) => { setFolderId(e.target.value); setNewFolder(''); }}>
                            <option value="">بدون مجلد</option>
                            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                        <input className="input" value={newFolder} placeholder="أو مجلد جديد…"
                            onChange={(e) => { setNewFolder(e.target.value); if (e.target.value) setFolderId(''); }} />
                    </div>
                </div>
                <div className="field"><span className="label">مين يقدر يشوف الكتاب؟</span>
                    <div className="visibility-cards">
                        <button type="button" className={`visibility-card${visibility === 'private' ? ' on' : ''}`}
                            onClick={() => setVisibility('private')}>
                            <Lock size={18} />
                            <b>خاص بيّا</b>
                            <span>{driveReady
                                ? 'على جهازك وبيترفع تلقائياً لمجلد Rukn/books في Drive بتاعك — محدش غيرك يشوفه'
                                : 'على جهازك بس، ومحدش غيرك يشوفه. وصّل Drive عشان يترفع لمجلد Rukn بتاعك'}</span>
                        </button>
                        <button type="button" className={`visibility-card${visibility === 'community' ? ' on' : ''}`}
                            onClick={() => setVisibility('community')}>
                            <Globe2 size={18} />
                            <b>شاركه في البرنامج</b>
                            <span>بيروح قائمة مراجعة صاحب التطبيق (محمد) الأول، وبعد الاعتماد بس بيظهر في كتب البرنامج للتنزيل والقراءة</span>
                        </button>
                    </div>
                </div>
                {visibility === 'private' && !driveReady && onConnectDrive ? (
                    <button type="button" className="btn btn-gold" onClick={onConnectDrive}>
                        وصّل Google Drive عشان الكتاب يترفع لمجلد Rukn بتاعك
                    </button>
                ) : null}
                {visibility === 'community' ? (
                    <label className="rights-check">
                        <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
                        <span>أؤكد إن عندي حق نشر الكتاب ده ومشاركته مجاناً</span>
                    </label>
                ) : null}
                {error ? <p className="sheet-error" role="alert">{error}</p> : null}
                <div className="sheet-actions">
                    <button className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
                    <button className="btn btn-primary" onClick={save} disabled={busy}>
                        {busy ? 'بيتحفظ…' : visibility === 'community' ? 'ابعت للمراجعة' : 'حفظ الكتاب'}
                    </button>
                </div>
            </div>
        </div>
    );
}
