/* Location permission dialog — Rukn 1.1.5.
 * A premium in-app dialog, shown the first time the prayer feature needs
 * the device location (and whenever it is not yet granted). It explains
 * that the location is used only to compute correct prayer times, on the
 * device, and is never sent anywhere. [سماح] stores 'granted' and the
 * caller may then call navigator.geolocation; [رفض] stores 'denied' and
 * the prayer page falls back to manual city / coordinates. */

import React, { useEffect } from 'react';
import { MapPin } from 'lucide-react';

export default function LocationPermissionDialog({ open, busy, onAllow, onDeny }) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e) => { if (e.key === 'Escape') onDeny(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onDeny]);

    if (!open) return null;
    return (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="loc-perm-title">
            <div className="modal perm-dialog">
                <div className="modal-head">
                    <span className="perm-dialog-icon"><MapPin size={20} /></span>
                    <h2 id="loc-perm-title">السماح بتحديد الموقع؟</h2>
                </div>
                <p className="modal-desc">
                    يحتاج رُكن إلى موقعك لحساب مواقيت الصلاة بدقة حسب مدينتك.
                    يُستخدم الموقع على جهازك فقط لحساب المواقيت، ولا يُرسل إلى أي جهة.
                </p>
                <ul className="modal-list">
                    <li>يُستخدم فقط لحساب مواقيت الصلاة</li>
                    <li>يمكنك إيقافه في أي وقت من الإعدادات</li>
                    <li>أو اختر مدينتك يدوياً بدون استخدام الموقع</li>
                </ul>
                <div className="modal-actions">
                    <button className="btn btn-ghost" onClick={onDeny} disabled={busy}>رفض</button>
                    <button className="btn btn-primary" onClick={onAllow} autoFocus disabled={busy}>سماح</button>
                </div>
            </div>
        </div>
    );
}
