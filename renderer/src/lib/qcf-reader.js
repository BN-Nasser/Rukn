/* QCF V2 interactive mushaf reader — pure logic (no React, no DOM).
 *
 * Rendering model (Quran Foundation): each Madani page has its own
 * glyph font (p1..p604.woff2, downloaded by the user into userData —
 * never bundled, see electron/services/qcf-pack-core.mjs) and each
 * word carries a `code_v2` glyph string for that page's font, a
 * `verse_key` ("2:255") for tap/highlight/tafsir/audio, and a line
 * number (`line_v2`, falling back to `line_number`) that groups words
 * into the printed page's lines. Words are rendered exactly as the
 * data gives them — glyph codes are never typed, edited, justified
 * with letter-spacing, or scaled horizontally.
 *
 * Until code_v2 data is synced (Content API / Content Sync needs
 * Developer Console credentials; a backend secret must never ship in
 * the app), qcfRenderMode() keeps the reader on the bundled
 * DigitalKhatt Madina rendering and the UI states that plainly. */

export const QCF_PAGE_COUNT = 604;
export const QCF_CREDIT = 'Quran Foundation';
export const QCF_TERMS_URL = 'https://api-docs.quran.com/legal/developer-terms/';
export const QCF_DEV_CONSOLE_URL = 'https://dev-console.quran.foundation';

/** Font family name for a page's downloaded QCF V2 font. */
export function qcfFontFamily(page) {
    const p = Math.min(QCF_PAGE_COUNT, Math.max(1, Math.trunc(Number(page)) || 1));
    return `QCF V2 p${p}`;
}

/** userData font URL served by the main process (whitelist-checked). */
export function qcfFontUrl(page) {
    const p = Math.min(QCF_PAGE_COUNT, Math.max(1, Math.trunc(Number(page)) || 1));
    return `rukn://app/qcf-fonts/p${p}.woff2`;
}

export const QCF_SURAH_NAMES_FAMILY = 'QCF Surah Names';
export const QCF_SURAH_NAMES_URL = 'rukn://app/qcf-fonts/sura_names.woff2';

const VERSE_KEY_RE = /^(\d{1,3}):(\d{1,3})$/;
export function parseVerseKey(key) {
    const m = VERSE_KEY_RE.exec(String(key || ''));
    if (!m) return null;
    const surah = Number(m[1]);
    const ayah = Number(m[2]);
    if (surah < 1 || surah > 114 || ayah < 1) return null;
    return { surah, ayah };
}

/**
 * Which renderer a page uses, from pack status + this page's data:
 *   'qcf'          fonts complete AND validated code_v2 words present
 *   'pending-data' fonts downloaded, code_v2 sync still pending
 *   'digitalkhatt' no complete pack — bundled fallback
 * A page with invalid/missing words never renders glyphs.
 */
export function qcfRenderMode(status, pageWords) {
    if (!status || status.unavailable || !status.complete) return 'digitalkhatt';
    return Array.isArray(pageWords) && pageWords.length > 0 ? 'qcf' : 'pending-data';
}

/**
 * Group validated words into printed lines by line number, keeping
 * reading order inside each line and lines in ascending order.
 * Returns [{ line, words: [{ verse_key, surah, ayah, position,
 * code_v2, char_type_name, isEnd }] }] or null when any word is
 * invalid (caller falls back for the whole page — never partial
 * glyphs). Ayah-end markers (char_type_name 'end') stay in flow so
 * the printed line breaks match; they are tappable like words.
 */
export function groupWordsByLine(words, linesMeta = null) {
    if (!Array.isArray(words) || words.length === 0) return null;
    const byLine = new Map();
    for (const w of words) {
        const ref = w && parseVerseKey(w.verse_key);
        const line = Number(w && (w.line_v2 ?? w.line_number));
        const code = w && typeof w.code_v2 === 'string' ? w.code_v2 : '';
        if (!ref || !code || !Number.isInteger(line) || line < 1 || line > 30) return null;
        if (!byLine.has(line)) byLine.set(line, []);
        byLine.get(line).push({
            verse_key: w.verse_key,
            surah: ref.surah,
            ayah: ref.ayah,
            position: Number.isInteger(Number(w.position)) ? Number(w.position) : null,
            code_v2: code,
            char_type_name: typeof w.char_type_name === 'string' ? w.char_type_name : 'word',
            isEnd: w.char_type_name === 'end',
        });
    }
    const meta = new Map((Array.isArray(linesMeta) ? linesMeta : [])
        .filter((l) => l && Number.isInteger(Number(l.line)))
        .map((l) => [Number(l.line), l]));
    const lineNos = new Set([...byLine.keys(), ...meta.keys()]);
    return [...lineNos].sort((a, b) => a - b).map((line) => {
        const m = meta.get(line) || {};
        return {
            line,
            type: m.type || 'ayah',
            centered: Boolean(m.centered),
            surah: Number.isInteger(Number(m.surah)) ? Number(m.surah) : null,
            words: byLine.get(line) || [],
        };
    });
}

/** Distinct verse_keys on grouped lines, in reading order. */
export function verseKeysOnLines(lines) {
    const seen = [];
    for (const { words } of lines || []) {
        for (const w of words) {
            if (!seen.includes(w.verse_key)) seen.push(w.verse_key);
        }
    }
    return seen;
}

/**
 * Highlight spans for the selected verse_key across grouped lines:
 * per line, the [first, last] word indexes belonging to the verse
 * (for rounded highlight ends), or null when the verse is not on
 * that line. Selection is by verse_key only — tapping any word of an
 * ayah highlights the whole ayah, across line breaks.
 */
export function highlightSpans(lines, selectedVerseKey) {
    const keys = new Set([].concat(selectedVerseKey || []).filter(Boolean));
    if (!keys.size) return (lines || []).map(() => null);
    return (lines || []).map(({ words }) => {
        const idx = words
            .map((w, i) => (keys.has(w.verse_key) ? i : -1))
            .filter((i) => i >= 0);
        return idx.length ? { first: idx[0], last: idx[idx.length - 1] } : null;
    });
}

/** Arabic status line for Settings «مصحف QCF» (honest states only). */
export function qcfStatusTextAr(status) {
    if (!status) return 'جارٍ قراءة حالة حزمة QCF…';
    if (status.unavailable) return 'حزمة QCF متاحة على سطح المكتب حاليًا — المصحف يعمل بخط DigitalKhatt المدينة المرفق';
    if (status.downloading) return 'جارٍ تنزيل خطوط QCF V2 من Quran Foundation…';
    if (!status.complete) {
        return status.presentFiles > 0
            ? `الحزمة غير مكتملة (${status.presentFiles} من ${status.totalFiles} ملفًا) — أكمل التنزيل أو احذفها، والمصحف يعمل حاليًا بخط DigitalKhatt المدينة`
            : 'الحزمة غير منزّلة — المصحف يعمل بخط DigitalKhatt المدينة المرفق';
    }
    return status.codeV2 && status.codeV2.present
        ? 'خطوط QCF V2 وبيانات code_v2 جاهزة — المصحف يُعرض بخطوط الصفحات الأصلية'
        : 'خطوط QCF V2 منزّلة ومُتحقق منها — بيانات code_v2 بانتظار مزامنة Content Sync ببيانات اعتماد Quran Foundation، والمصحف يعمل مؤقتًا بخط DigitalKhatt المدينة';
}
