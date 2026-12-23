/* Voluntary fasting tracker (Stage 5 §5.6): a tap logs today, a month
 * view shows what was logged. Stored in settings.fasting_log
 * ({ 'YYYY-MM-DD': true }) so widgets and the backup see the same log.
 * Never assumes a day was fasted; a future day can never be logged.
 * Pure logic over the log object. */

export const dayKey = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const clean = (log) => (log && typeof log === 'object' && !Array.isArray(log) ? { ...log } : {});

export function isFasted(log, key) {
    return Boolean(log && log[key]);
}

/* Toggle one day. Future days (key > today) are refused unchanged. */
export function toggleFastDay(log, key, today = dayKey()) {
    const out = clean(log);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ''))) return out;
    if (key > today) return out;
    if (out[key]) delete out[key];
    else out[key] = true;
    return out;
}

export function setFastDay(log, key, on, today = dayKey()) {
    const out = clean(log);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || '')) || key > today) return out;
    if (on) out[key] = true;
    else delete out[key];
    return out;
}

/* Month grid: weeks of {key, day, fasted, today, future} or null pads. */
export function fastingMonth(log, year, month, today = new Date()) {
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayK = dayKey(today);
    const cells = [];
    for (let i = 0; i < first.getDay(); i += 1) cells.push(null);
    let count = 0;
    for (let d = 1; d <= daysInMonth; d += 1) {
        const key = dayKey(new Date(year, month, d));
        const fasted = isFasted(log, key);
        if (fasted) count += 1;
        cells.push({ key, day: d, fasted, today: key === todayK, future: key > todayK, weekday: new Date(year, month, d).getDay() });
    }
    while (cells.length % 7) cells.push(null);
    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return { year, month, daysInMonth, count, weeks };
}

export function fastingStats(log, today = new Date()) {
    const out = clean(log);
    const keys = Object.keys(out).filter((k) => out[k] && k <= dayKey(today)).sort();
    const prefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-`;
    const yearPrefix = `${today.getFullYear()}-`;
    /* Monday/Thursday voluntary fasts this month, for a gentle hint. */
    return {
        total: keys.length,
        thisMonth: keys.filter((k) => k.startsWith(prefix)).length,
        thisYear: keys.filter((k) => k.startsWith(yearPrefix)).length,
        last: keys.length ? keys[keys.length - 1] : null,
        today: isFasted(out, dayKey(today)),
    };
}

/* Suggested voluntary days in a month (Mon/Thu + white days are Hijri,
 * handled by occasions; here only Mon/Thu) — marked, never auto-logged. */
export function suggestedDays(year, month) {
    const out = [];
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d += 1) {
        const wd = new Date(year, month, d).getDay();
        if (wd === 1 || wd === 4) out.push(dayKey(new Date(year, month, d)));
    }
    return out;
}
