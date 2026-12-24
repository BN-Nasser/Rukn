/* Reading insights — deeper analytics over the existing goals log
 * (rukn-goals-v1: { goalPages, log: { 'YYYY-MM-DD': [pages] } }) and the
 * khatmah plan. Pure logic, injectable clock: unit-testable in Node.
 * Never touches Quranic text — only page numbers the reader dwelled on. */

import { normalizeGoals, dayKey } from './quran-goals.js';
import { juzPages, TOTAL_PAGES } from './khatmah.js';

const DAY_MS = 86400000;

function addDays(date, n) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

/* Full insight bundle for the stats tab. `plan` is the khatmah plan (or
 * null); `focusMinutes` comes from focus-mode sessions. */
export function readingInsights(goalsState, { plan = null, focusMinutes = 0, now = new Date() } = {}) {
    const s = normalizeGoals(goalsState);
    const entries = Object.entries(s.log)
        .map(([key, pages]) => ({ key, count: pages.length, pages }))
        .sort((a, b) => a.key.localeCompare(b.key));
    const totalPages = entries.reduce((sum, e) => sum + e.count, 0);
    const activeDays = entries.length;
    const distinct = new Set(entries.flatMap((e) => e.pages));
    const best = entries.reduce((b, e) => (e.count > (b ? b.count : 0) ? e : b), null);

    const countOnOffset = (offset) => {
        const key = dayKey(addDays(now, -offset));
        return (s.log[key] || []).length;
    };
    const sumLast = (days) => Array.from({ length: days }, (_, i) => countOnOffset(i))
        .reduce((a, b) => a + b, 0);
    const last7 = sumLast(7);
    const last14 = sumLast(14);
    const last30 = sumLast(30);

    /* Consistency: share of the last 30 days with any reading. */
    const activeLast30 = Array.from({ length: 30 }, (_, i) => countOnOffset(i))
        .filter((c) => c > 0).length;

    /* Weekday pattern (0=Sunday) averaged over the logged window. */
    const weekday = Array.from({ length: 7 }, () => ({ total: 0, days: 0 }));
    for (let i = 0; i < 84; i += 1) {
        const d = addDays(now, -i);
        const c = (s.log[dayKey(d)] || []).length;
        weekday[d.getDay()].total += c;
        weekday[d.getDay()].days += 1;
    }
    const weekdayAvg = weekday.map((w) => (w.days ? Math.round((w.total / w.days) * 10) / 10 : 0));
    const bestWeekday = weekdayAvg.indexOf(Math.max(...weekdayAvg));

    /* 12-week heatmap, oldest first, level 0..4 by pages that day. */
    const heatmap = Array.from({ length: 84 }, (_, i) => {
        const d = addDays(now, -(83 - i));
        const key = dayKey(d);
        const count = (s.log[key] || []).length;
        const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
        return { key, count, level, weekday: d.getDay() };
    });

    /* Juz coverage: distinct pages read inside each juz (1..30). */
    const juzCoverage = Array.from({ length: 30 }, (_, i) => {
        const { start, end } = juzPages(i + 1);
        let read = 0;
        for (let p = start; p <= end; p += 1) if (distinct.has(p)) read += 1;
        const span = end - start + 1;
        return { juz: i + 1, read, span, pct: Math.round((read / span) * 100) };
    });

    /* Forecast: at the last-14-days pace, when does the remaining reading
     * finish? Remaining = plan pages left, else unread distinct pages. */
    const remaining = plan && !plan.completed
        ? Math.max(0, TOTAL_PAGES - (Number(plan.currentPage) || 1) + 1)
        : TOTAL_PAGES - distinct.size;
    const pacePerDay = last14 / 14;
    const forecastDays = pacePerDay > 0 && remaining > 0
        ? Math.ceil(remaining / pacePerDay) : null;
    const forecastDate = forecastDays != null ? dayKey(addDays(now, forecastDays)) : null;

    const milestones = [
        { id: 'first-page', label: 'أول صفحة', done: totalPages >= 1 },
        { id: 'week', label: '٧ أيام قراءة', done: activeDays >= 7 },
        { id: 'juz', label: 'جزء كامل (صفحات مختلفة)', done: distinct.size >= 20 },
        { id: 'hundred', label: '١٠٠ صفحة', done: totalPages >= 100 },
        { id: 'month', label: '٣٠ يوم قراءة', done: activeDays >= 30 },
        { id: 'half', label: 'نصف المصحف صفحات مختلفة', done: distinct.size >= 302 },
        { id: 'khatma-pages', label: '٦٠٤ صفحات مختلفة', done: distinct.size >= TOTAL_PAGES },
    ];

    return {
        totalPages, activeDays, distinctPages: distinct.size,
        avgPerActiveDay: activeDays ? Math.round((totalPages / activeDays) * 10) / 10 : 0,
        bestDay: best ? { key: best.key, count: best.count } : null,
        last7, last14, last30,
        consistency30: Math.round((activeLast30 / 30) * 100),
        weekdayAvg, bestWeekday, heatmap, juzCoverage,
        remaining, pacePerDay: Math.round(pacePerDay * 10) / 10,
        forecastDays, forecastDate, milestones,
        focusMinutes: Math.max(0, Math.round(Number(focusMinutes) || 0)),
        hasData: totalPages > 0,
        goalPages: s.goalPages,
    };
}

export { DAY_MS };
