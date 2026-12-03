/* Monthly prayer timetable (imsakiya) — Rukn 1.1.22.
 * Builds the table model for any Gregorian month from the existing
 * offline prayer engine (prayer-times-calc.monthTimes). The page renders
 * the rows and draws the same model to a canvas for the share image;
 * this lib stays pure so it is testable in plain node. */

import { monthTimes } from './prayer-times-calc.js';
import { imsakMs } from './ramadan.js';
import { hijriParts, HIJRI_MONTHS, WEEKDAYS_AR } from './hijri-calendar.js';

export const IMSAKIYA_COLUMNS = [
    { key: 'imsak', label: 'الإمساك' },
    { key: 'fajr', label: 'الفجر' },
    { key: 'sunrise', label: 'الشروق' },
    { key: 'dhuhr', label: 'الظهر' },
    { key: 'asr', label: 'العصر' },
    { key: 'maghrib', label: 'المغرب' },
    { key: 'isha', label: 'العشاء' },
];

/** HH:MM (24 h) from a ms instant, '' when missing. */
export function formatHM(ms) {
    if (ms == null) return '';
    const v = Number(ms);
    if (!Number.isFinite(v)) return '';
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
}

/**
 * One table row for a day:
 * { dateStr, day, weekday, hijriLabel, cells: { imsak, fajr, ... }, isToday }.
 */
export function imsakiyaRow({ dateStr, times }, todayDateStr = null) {
    const [y, m, dd] = String(dateStr).split('-').map(Number);
    const date = new Date(y, m - 1, dd, 12, 0, 0);
    const h = hijriParts(date);
    const hijriLabel = h ? `${h.day} ${HIJRI_MONTHS[h.month - 1] || ''}` : '';
    const cells = {};
    const t = times || {};
    cells.imsak = formatHM(imsakMs(t.fajr));
    for (const c of IMSAKIYA_COLUMNS) {
        if (c.key === 'imsak') continue;
        cells[c.key] = formatHM(t[c.key]);
    }
    return {
        dateStr,
        day: dd,
        weekday: WEEKDAYS_AR[date.getDay()] || '',
        hijriLabel,
        cells,
        isToday: dateStr === todayDateStr,
    };
}

/**
 * The full month model: { year, month, rows: [...] }.
 * `todayDateStr` marks the current row (YYYY-MM-DD, local).
 */
export function imsakiyaMonth({ lat, lon, method = 'UmmAlQura', year, month, todayDateStr = null } = {}) {
    const days = monthTimes({ lat, lon, method, year, month });
    return {
        year: Number(year),
        month: Number(month),
        rows: days.map((d) => imsakiyaRow(d, todayDateStr)),
    };
}

/** Plain-text share of the month (used for the clipboard + tests). */
export function imsakiyaText(model, { locationName = '' } = {}) {
    if (!model || !Array.isArray(model.rows)) return '';
    const head = ['اليوم', 'التاريخ', ...IMSAKIYA_COLUMNS.map((c) => c.label)].join(' | ');
    const lines = model.rows.map((r) =>
        [r.weekday, `${r.day} (${r.hijriLabel})`, ...IMSAKIYA_COLUMNS.map((c) => r.cells[c.key] || '-')].join(' | '),
    );
    const title = `إمساكية ${model.month}/${model.year}${locationName ? ' — ' + locationName : ''}`;
    return [title, head, ...lines].join('\n');
}
