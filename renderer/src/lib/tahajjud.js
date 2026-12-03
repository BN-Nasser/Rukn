/* Tahajjud / night-thirds helpers — Rukn 1.1.22.
 * The night runs from Maghrib to Fajr; its last third is the time of
 * tahajjud and the answered-dua hour. Pure math on absolute ms instants
 * from the existing prayer engine, so it works for any day and any
 * location, fully offline. */

export const NIGHT_THIRDS = 3;

/**
 * The night bounds for the night STARTING at a given maghrib.
 * `nextFajrMs` is the FOLLOWING morning's fajr. Returns null when the
 * inputs are not a sane maghrib<->fajr pair (same or next day).
 */
export function nightBounds({ maghribMs, nextFajrMs } = {}) {
    const m = Number(maghribMs);
    const f = Number(nextFajrMs);
    if (!Number.isFinite(m) || !Number.isFinite(f)) return null;
    if (f <= m) return null;
    /* A night longer than 20 h means the inputs are not neighbours. */
    if (f - m > 20 * 60 * 60 * 1000) return null;
    return { startMs: m, endMs: f, lengthMs: f - m };
}

/**
 * The three thirds of the night as absolute ms boundaries:
 * { first, second, third } each { startMs, endMs }.
 */
export function nightThirds({ maghribMs, nextFajrMs } = {}) {
    const b = nightBounds({ maghribMs, nextFajrMs });
    if (!b) return null;
    const third = b.lengthMs / NIGHT_THIRDS;
    return {
        first: { startMs: b.startMs, endMs: b.startMs + third },
        second: { startMs: b.startMs + third, endMs: b.startMs + 2 * third },
        third: { startMs: b.startMs + 2 * third, endMs: b.endMs },
    };
}

/** Start of the last third of the night (tahajjud time). */
export function tahajjudStartMs({ maghribMs, nextFajrMs } = {}) {
    const b = nightBounds({ maghribMs, nextFajrMs });
    if (!b) return null;
    return b.startMs + (2 * b.lengthMs) / NIGHT_THIRDS;
}

/** Islamic midnight: half the night (NOT 00:00 civil). */
export function islamicMidnightMs({ maghribMs, nextFajrMs } = {}) {
    const b = nightBounds({ maghribMs, nextFajrMs });
    if (!b) return null;
    return b.startMs + b.lengthMs / 2;
}

/**
 * Tonight's tahajjud window relative to `nowMs`: the last third of the
 * night that starts at today's maghrib. Returns { startMs, endMs } when
 * the window is still ahead, otherwise null (the caller then recomputes
 * with tomorrow's maghrib).
 */
export function upcomingTahajjud({ maghribMs, nextFajrMs, nowMs = Date.now() } = {}) {
    const startMs = tahajjudStartMs({ maghribMs, nextFajrMs });
    if (startMs == null) return null;
    if (startMs <= Number(nowMs)) return null;
    return { startMs, endMs: Number(nextFajrMs) };
}

/** Minutes remaining until the last third starts (for countdowns). */
export function minutesUntil(ms, nowMs = Date.now()) {
    const v = Number(ms) - Number(nowMs);
    if (!Number.isFinite(v) || v < 0) return 0;
    return Math.round(v / 60000);
}
