/* Pure countdown maths for the prayer hero (brief §3.4).
 * The hero always derives the remaining time from the absolute
 * next-prayer instant (nextPrayerAt) minus `now`, never by decrementing
 * a counter, so it cannot drift across re-renders or sleep/wake. */

const pad2 = (n) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

export function formatCountdown(totalSeconds) {
    const t = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    return { h: pad2(h), m: pad2(m), s: pad2(s), text: `${pad2(h)}:${pad2(m)}:${pad2(s)}`, total: t };
}

export function remainingSeconds(nextPrayerAt, now = Date.now()) {
    const at = Number(nextPrayerAt);
    if (!Number.isFinite(at) || at <= 0) return null;
    return Math.max(0, Math.round((at - now) / 1000));
}

/* Pick the next prayer from today's instants.
 * entries: [{ key, at }] with `at` in ms, in day order.
 * If every instant has passed (after Isha), the next prayer is the first
 * entry rolled to tomorrow (+24h) — the day-boundary case. */
export function selectNextPrayer(entries, now = Date.now()) {
    const list = (Array.isArray(entries) ? entries : [])
        .filter((e) => e && Number.isFinite(Number(e.at)))
        .map((e) => ({ key: e.key, at: Number(e.at) }));
    if (!list.length) return null;
    for (const e of list) {
        if (e.at > now) return { ...e, tomorrow: false };
    }
    const first = list[0];
    return { key: first.key, at: first.at + 24 * 3600 * 1000, tomorrow: true };
}
