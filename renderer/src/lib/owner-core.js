/* Owner panel — pure helpers. Authority is NEVER decided here:
 * the server (Supabase RLS + owner RPCs) is the only judge; these
 * functions only validate input and shape aggregate numbers. */

export const FLAG_KEY_RE = /^[a-z][a-z0-9_]{1,63}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateAnnouncement({ title, body = '', level = 'info', days = null } = {}) {
    const t = String(title || '').trim();
    if (!t) return { ok: false, error: 'اكتب عنوان الإعلان' };
    if (t.length > 140) return { ok: false, error: 'العنوان طويل — 140 حرف كحد أقصى' };
    const b = String(body || '').trim();
    if (b.length > 2000) return { ok: false, error: 'نص الإعلان طويل — 2000 حرف كحد أقصى' };
    if (!['info', 'success', 'warning'].includes(level)) {
        return { ok: false, error: 'نوع إعلان غير معروف' };
    }
    const d = days == null || days === '' ? null : Number(days);
    if (d != null && (!Number.isFinite(d) || d < 1 || d > 365)) {
        return { ok: false, error: 'مدة الإعلان من يوم لـ365 يوم' };
    }
    return {
        ok: true,
        value: {
            title: t, body: b, level, active: true,
            ends_at: d == null ? null
                : new Date(Date.now() + d * 86400000).toISOString(),
        },
    };
}

export function validateBan({ userId, reason = '', days = null } = {}) {
    const id = String(userId || '').trim();
    if (!UUID_RE.test(id)) return { ok: false, error: 'معرّف المستخدم (UUID) غير صحيح' };
    const r = String(reason || '').trim();
    if (r.length > 500) return { ok: false, error: 'سبب الحظر طويل — 500 حرف كحد أقصى' };
    const d = days == null || days === '' ? null : Number(days);
    if (d != null && (!Number.isFinite(d) || d < 1 || d > 3650)) {
        return { ok: false, error: 'مدة الحظر من يوم لـ3650 يوم، أو فاضية للحظر الدائم' };
    }
    return { ok: true, value: { userId: id, reason: r, days: d } };
}

export function quotaState(bytes, quotaBytes) {
    const used = Math.max(0, Number(bytes) || 0);
    const quota = Math.max(1, Number(quotaBytes) || 1);
    const pct = Math.min(100, (used / quota) * 100);
    return {
        pct,
        level: pct >= 90 ? 'critical' : pct >= 70 ? 'warning' : 'ok',
        label: pct >= 90 ? 'قربت تخلص — فعّل خطة النقل لـDrive'
            : pct >= 70 ? 'استهلاك عالي — راقبها'
                : 'في الحدود الآمنة',
    };
}

/* Sync health from aggregates only (no per-user data ever). */
export function syncHealth(overview = {}) {
    const total = Number(overview.sync_users) || 0;
    const active7 = Number(overview.sync_active_7d) || 0;
    const max = Number(overview.sync_bytes_max) || 0;
    if (!total) return { level: 'idle', label: 'لسه مفيش مستخدمين مزامنة' };
    if (max > 262144) return { level: 'critical', label: 'في صف مزامنة فوق الحد — راجع الحماية' };
    const ratio = active7 / total;
    return ratio >= 0.5
        ? { level: 'ok', label: 'المزامنة شغالة ونشيطة' }
        : { level: 'warning', label: 'نشاط مزامنة قليل آخر أسبوع' };
}

export function formatBytesAr(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} بايت`;
    if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} ك.ب`;
    if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} م.ب`;
    return `${(n / 1024 ** 3).toFixed(2)} ج.ب`;
}

export const AUDIT_ACTION_LABELS = {
    ban: 'حظر حساب',
    unban: 'رفع حظر',
    'support.access': 'وصول دعم بموافقة المستخدم',
    'rukn_announcements.insert': 'نشر إعلان',
    'rukn_announcements.update': 'تعديل إعلان',
    'rukn_announcements.delete': 'حذف إعلان',
    'rukn_feature_flags.insert': 'إضافة مفتاح ميزة',
    'rukn_feature_flags.update': 'تغيير مفتاح ميزة',
    'rukn_feature_flags.delete': 'حذف مفتاح ميزة',
};
export const auditLabel = (action) => AUDIT_ACTION_LABELS[action] || action || 'إجراء';
