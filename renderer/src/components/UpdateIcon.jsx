import React from 'react';
import { ArrowDownToLine } from 'lucide-react';

/* Rukn 1.1.13 — update-check indicator icon (sidebar, always visible).
 * Premium gold SVG icon (lucide — no emoji, no icon font), platform
 * independent: it only reflects the state App.jsx derives from the
 * existing token-aware update check, so it works identically on
 * Windows and Linux.
 *
 * States:
 *  - 'available'  — a newer version exists and is NOT snoozed/dismissed:
 *    gold highlight + gold dot on the icon + the new version number.
 *    The icon announces itself; the user never has to click to find out.
 *  - 'up-to-date' — the last background check found nothing new: quiet
 *    icon, no badge. Clicking shows a quiet "أنت على أحدث إصدار" toast
 *    (App.jsx) — never a popup, never a sound.
 *  - 'snoozed' / 'dismissed' — the user put this version off ("لاحقًا"
 *    for 24 h, or "لا تظهر مجدداً" forever): quiet icon, NO badge.
 *    A newer version later flips the icon back to 'available'.
 *  - 'unknown'    — no background check has reported yet: quiet icon.
 *    Clicking runs one explicit manual check (App.jsx) so the answer
 *    is real instead of a guess.
 *
 * The gold dot is an <i> element (not a <span>): the narrow-sidebar
 * rule hides every .nav-item span, so a span dot would vanish exactly
 * when the sidebar collapses — the dot must stay visible. */
export default function UpdateIcon({ status, latestVersion, onClick }) {
    const available = status === 'available';
    const label = available ? 'يتوفر تحديث' : 'التحديثات';
    const title = available
        ? `يتوفر إصدار جديد v${latestVersion || ''} — اضغط لعرض خيارات التحديث`
        : status === 'up-to-date'
            ? 'أنت على أحدث إصدار — اضغط للتحقق مجدداً'
            : status === 'snoozed' || status === 'dismissed'
                ? `تم تأجيل الإصدار v${latestVersion || ''} — اضغط للتحقق مجدداً`
                : 'التحقق من التحديثات';

    return (
        <button
            type="button"
            className="nav-item"
            onClick={onClick}
            title={title}
            aria-label={title}
            style={available ? {
                background: 'var(--gold-soft)',
                color: 'var(--gold)',
                border: '1px solid var(--gold-soft)',
            } : undefined}
        >
            <ArrowDownToLine size={17} color={available ? 'var(--gold)' : undefined} />
            {available ? (
                <i
                    aria-hidden="true"
                    style={{
                        position: 'absolute',
                        top: 7,
                        insetInlineStart: 29,
                        width: 9,
                        height: 9,
                        borderRadius: '50%',
                        background: 'var(--gold)',
                        border: '2px solid var(--surface)',
                        pointerEvents: 'none',
                    }}
                />
            ) : null}
            <span>{label}</span>
            {available && latestVersion ? (
                <span
                    dir="ltr"
                    style={{
                        marginInlineStart: 'auto',
                        fontSize: 10.5,
                        fontWeight: 800,
                        color: 'var(--gold)',
                        background: 'var(--gold-soft)',
                        border: '1px solid var(--gold-soft)',
                        borderRadius: 999,
                        padding: '1px 7px',
                        lineHeight: 1.6,
                    }}
                >
                    v{latestVersion}
                </span>
            ) : null}
        </button>
    );
}
