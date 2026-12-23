/* Last third of the night / qiyam (Stage 5 §5.5): the night runs from
 * maghrib to the next fajr; its last third begins at
 * maghrib + 2/3 * (fajr - maghrib). Pure maths, always strictly
 * between maghrib and fajr for any sane night length. */

export function lastThirdStart(maghribMs, fajrMs) {
    const m = Number(maghribMs); const f = Number(fajrMs);
    if (!Number.isFinite(m) || !Number.isFinite(f) || f <= m) return null;
    return Math.round(m + (2 / 3) * (f - m));
}

export function nightParts(maghribMs, fajrMs) {
    const start = lastThirdStart(maghribMs, fajrMs);
    if (start == null) return null;
    return {
        maghrib: Number(maghribMs),
        fajr: Number(fajrMs),
        midnight: Math.round((Number(maghribMs) + Number(fajrMs)) / 2),
        lastThird: start,
        nightMinutes: Math.round((Number(fajrMs) - Number(maghribMs)) / 60_000),
    };
}

/* Which night are we in / heading into?
 * instants: today's prayer instants; tomorrowFajrMs + yesterdayMaghribMs
 * cover the after-midnight case. Returns nightParts + phase:
 * 'before' (daytime, tonight upcoming) | 'night' (maghrib..lastThird)
 * | 'last-third' (inside it now). */
export function qiyamTonight({ instants, tomorrowFajrMs, yesterdayMaghribMs, now = Date.now() } = {}) {
    if (!instants) return null;
    const maghrib = Number(instants.maghrib);
    const fajr = Number(instants.fajr);
    if (Number.isFinite(fajr) && now < fajr && Number.isFinite(Number(yesterdayMaghribMs))) {
        const parts = nightParts(Number(yesterdayMaghribMs), fajr);
        if (parts) return { ...parts, phase: now >= parts.lastThird ? 'last-third' : 'night' };
    }
    if (Number.isFinite(maghrib) && Number.isFinite(Number(tomorrowFajrMs))) {
        const parts = nightParts(maghrib, Number(tomorrowFajrMs));
        if (parts) {
            return { ...parts, phase: now >= parts.lastThird ? 'last-third' : now >= maghrib ? 'night' : 'before' };
        }
    }
    return null;
}
