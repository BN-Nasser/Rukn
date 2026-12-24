/* Sync guard — quota protection, backoff/circuit-breaker, corrupt-data
 * classification and tier fallback decisions. Pure logic, no IO.
 *
 * Principles:
 *  - The app NEVER crashes or blocks because of sync. Every failure is
 *    classified, queued locally, and retried with backoff.
 *  - Quota is protected BEFORE writing: if a Drive upload would push
 *    the user over (or too close to) their quota, we refuse the upload
 *    locally instead of hammering Google/Supabase with doomed writes.
 *  - If tier 1 (free backend) is quota-blocked / down and the user has
 *    opted into Drive, light data falls back to their Drive
 *    appDataFolder so nothing is stranded.
 *  - Corrupt remote payloads are never silently overwritten by auto
 *    sync; a manual sync is the explicit recovery path.
 *  - Users with no account / no Drive are completely unaffected:
 *    every entry point resolves to a quiet status, never a throw. */

export const QUOTA_WARN_RATIO = 0.9;   /* warn + block backup uploads */
export const QUOTA_BLOCK_RATIO = 0.98; /* block all sync uploads */
export const BACKOFF_BASE_MS = 5_000;
export const BACKOFF_CAP_MS = 5 * 60_000;
export const CIRCUIT_FAILURES = 5;     /* open after this many in a row */
export const CIRCUIT_COOLDOWN_MS = 10 * 60_000;
export const MIN_SYNC_INTERVAL_MS = 10_000;

/* Classify any sync failure into a stable kind. Accepts coded errors
 * from our clients, HTTP-ish errors, fetch TypeErrors (offline), and
 * arbitrary junk (null, strings, corrupt JSON errors). Never throws. */
export function classifySyncError(e) {
    try {
        if (!e) return 'unknown';
        const code = String(e.code || '');
        const status = Number(e.status) || 0;
        const msg = String(e.message || e || '');
        if (code === 'quota' || status === 402 || status === 507
            || /storageQuotaExceeded|quota|over.?limit|payment required/i.test(msg)) return 'quota';
        if (code === 'too-large') return 'too-large';
        if (code === 'secret') return 'secret';
        if (code === 'invalid' || /not a rukn-|unknown .* section|bad sync section|JSON/i.test(msg)) return 'corrupt';
        if (code === 'auth' || status === 401) return 'auth';
        if (status === 403 && /rate|limit/i.test(msg)) return 'rate';
        if (status === 429) return 'rate';
        if (status >= 500) return 'server';
        if (code === 'unconfigured') return 'unconfigured';
        if (e instanceof TypeError || /fetch|network|offline|ENOTFOUND|ECONN|timed? ?out/i.test(msg)) return 'offline';
        if (status === 403) return 'auth';
        return 'unknown';
    } catch (_) {
        return 'unknown';
    }
}

/* Exponential backoff with full jitter, bounded. attempt is 1-based. */
export function backoffDelayMs(attempt, rand = Math.random) {
    const n = Math.max(1, Math.min(20, Math.floor(Number(attempt) || 1)));
    const ceiling = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** (n - 1));
    const r = typeof rand === 'function' ? Number(rand()) : 0.5;
    return Math.round(ceiling * (0.5 + 0.5 * Math.min(1, Math.max(0, Number.isFinite(r) ? r : 0.5))));
}

/* Circuit breaker state: {failures, openedAt}. Pure transitions. */
export function recordFailure(state, now = Date.now()) {
    const failures = (Number(state?.failures) || 0) + 1;
    return {
        failures,
        openedAt: failures >= CIRCUIT_FAILURES ? now : (state?.openedAt || 0),
        nextRetryAt: now + backoffDelayMs(failures, () => 0.5),
    };
}
export function recordSuccess() {
    return { failures: 0, openedAt: 0, nextRetryAt: 0 };
}
/* Auto sync may attempt only when the circuit is closed (or cooldown
 * passed) and the min interval elapsed. Manual sync always may. */
export function shouldAttempt(state, { now = Date.now(), manual = false, lastAttemptAt = 0 } = {}) {
    if (manual) return { ok: true, reason: 'manual' };
    if (state?.openedAt && now - state.openedAt < CIRCUIT_COOLDOWN_MS) {
        return { ok: false, reason: 'circuit-open', retryAt: state.openedAt + CIRCUIT_COOLDOWN_MS };
    }
    if (state?.nextRetryAt && now < state.nextRetryAt) {
        return { ok: false, reason: 'backoff', retryAt: state.nextRetryAt };
    }
    if (lastAttemptAt && now - lastAttemptAt < MIN_SYNC_INTERVAL_MS) {
        return { ok: false, reason: 'too-soon', retryAt: lastAttemptAt + MIN_SYNC_INTERVAL_MS };
    }
    return { ok: true, reason: 'ready' };
}

/* Pre-write quota decision for a Drive upload.
 * kind: 'sync' (small, essential) | 'backup' (larger, deferrable).
 * Unknown quota (limit 0/absent) never blocks — the server judges. */
export function quotaDecision({ usage = 0, limit = 0, payloadBytes = 0, kind = 'sync' } = {}) {
    const u = Math.max(0, Number(usage) || 0);
    const l = Math.max(0, Number(limit) || 0);
    const p = Math.max(0, Number(payloadBytes) || 0);
    if (!l) return { action: 'allow', ratio: null, remaining: null, reason: 'quota-unknown' };
    const ratio = u / l;
    const remaining = Math.max(0, l - u);
    if (p > remaining) {
        return { action: 'block', ratio, remaining, reason: 'payload-exceeds-remaining' };
    }
    if (ratio >= QUOTA_BLOCK_RATIO) {
        return { action: 'block', ratio, remaining, reason: 'quota-full' };
    }
    if (ratio >= QUOTA_WARN_RATIO) {
        return kind === 'backup'
            ? { action: 'block', ratio, remaining, reason: 'quota-nearly-full-backup-deferred' }
            : { action: 'warn', ratio, remaining, reason: 'quota-nearly-full' };
    }
    return { action: 'allow', ratio, remaining, reason: 'ok' };
}

/* Where should light data go when tier 1 fails?
 * Only quota/server/rate/too-large failures fall back to Drive, and
 * only when the user already opted into Drive. Auth/corrupt/secret
 * never fall back silently — they need the user. */
export function fallbackPlan({ errorKind, driveConnected = false, driveEnabled = true } = {}) {
    if (['quota', 'server', 'rate', 'too-large'].includes(errorKind)) {
        if (driveConnected && driveEnabled) return { route: 'drive-fallback', queue: true };
        return { route: 'queue-only', queue: true };
    }
    if (errorKind === 'offline') return { route: 'queue-only', queue: true };
    if (errorKind === 'corrupt') return { route: 'hold-for-manual', queue: true };
    if (errorKind === 'auth' || errorKind === 'secret') return { route: 'stop', queue: false };
    return { route: 'queue-only', queue: true };
}

/* Prune per-day log maps to the most recent N day-keys so years of
 * logs can never blow the tier-1 payload cap. Returns a new object;
 * non-date keys are kept (they are not ours to drop). */
export function pruneDayMap(map, maxDays = 400) {
    if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
    const keys = Object.keys(map);
    const dayKeys = keys.filter((k) => /^\d{4}-\d{2}-\d{2}/.test(k)).sort();
    if (dayKeys.length <= maxDays) return { ...map };
    const drop = new Set(dayKeys.slice(0, dayKeys.length - maxDays));
    const out = {};
    for (const k of keys) if (!drop.has(k)) out[k] = map[k];
    return out;
}

export function pruneLogs(logs, maxDays = 400) {
    if (!logs || typeof logs !== 'object') return logs;
    const out = { ...logs };
    for (const key of ['fasting_log', 'prayer_log', 'sadaqah_log', 'good_deeds_log']) {
        if (out[key]) out[key] = pruneDayMap(out[key], maxDays);
    }
    return out;
}

/* Arabic user-facing line per failure kind (honest, no jargon). */
export function syncErrorTextAr(kind, tier = 'tier1') {
    const where = tier === 'drive' ? 'Drive' : 'الخادم المجاني';
    switch (kind) {
        case 'quota': return `مساحة ${where} وصلت لحدها — بياناتك محفوظة على الجهاز${tier === 'tier1' ? ' وهتتزامن عبر Drive لو موصّله' : '، فضّي مساحة وجرّب تاني'}`;
        case 'too-large': return 'البيانات أكبر من حد المزامنة — اتحفظت على الجهاز ومش هتضيع';
        case 'offline': return 'مفيش اتصال — التغييرات في الانتظار وهتتزامن تلقائياً لما النت يرجع';
        case 'rate': return 'محاولات كتير في وقت قصير — هنستنى شوية ونحاول تاني لوحدنا';
        case 'server': return `${where} مش بيرد دلوقتي — بياناتك على الجهاز وهنتحاول تاني تلقائياً`;
        case 'corrupt': return 'النسخة اللي على السحابة تالفة — ما لمسناهاش، وبيانات جهازك سليمة. اضغط «زامن دلوقتي» للإصلاح من جهازك';
        case 'auth': return 'انتهت الجلسة — سجّل دخولك تاني عشان المزامنة تكمل';
        case 'secret': return 'اترفضت المزامنة لحماية بياناتك (محتوى غير مسموح)';
        default: return 'تعذّرت المزامنة دلوقتي — بياناتك على الجهاز وهنتحاول تاني تلقائياً';
    }
}
