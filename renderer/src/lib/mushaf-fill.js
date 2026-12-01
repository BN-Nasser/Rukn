/* Mushaf fill mode (إكمال الصفحة) + tafsir options + per-ayah audio —
 * Rukn 1.1.17 (unreleased, on main).
 *
 * FILL MODE — DYNAMIC pagination (NOT the fixed 604-page Madinah model):
 * the reader flows ayah after ayah and breaks into screens sized to the
 * live viewport + font size, so the page count changes as the window or
 * the font changes. The classic 604-page mode is untouched (see
 * mushaf-pages.js — PAGE_STARTS stays canonical) and the two modes share
 * ONE anchor: the ayah. Classic → fill lands on the same ayah; fill →
 * classic returns to that ayah's real Madinah page via pageOfVerse().
 * Khatmah progress in fill mode is tracked by AYAH/SURAH POSITION
 * (ayah index inside the surah), never by a fixed page number — see
 * wirdProgressByAyah().
 *
 * TAFSIR — the per-ayah structured datasets the app actually ships
 * (Rukn 1.1.19 — seven sources, all verbatim from their source):
 * التفسير الميسر (tafseerMouaser)، تفسير الجلالين (tafseerJalalayn،
 * verbatim from alquran.cloud edition ar.jalalayn — Jalal ad-Din
 * al-Mahalli & Jalal ad-Din as-Suyuti)، تفسير السعدي (tafseerSaadi)،
 * تفسير البغوي (tafseerBaghawi)، تفسير ابن كثير (tafseerIbnKathir)،
 * تفسير القرطبي (tafseerQurtubi)، تفسير الطبري (tafseerTabari).
 * All tafsir text is verbatim from its source — nothing is written
 * by the app.
 *
 * PER-AYAH AUDIO — mp3quran reciters serve one MP3 per SURAH only, so a
 * single ayah cannot be played from those files. Per-ayah MP3s come
 * from everyayah.com, pattern
 *   https://everyayah.com/data/<FOLDER>/<SSS><AAA>.mp3
 * (surah + ayah, zero-padded to 3 digits). Only the reciters below
 * were VERIFIED live (HTTP 200 on 002007.mp3, 2026-12-01); any other
 * reciter falls back to playing the whole surah via bridge.audio.
 *
 * Pure JS, no imports of React/DOM — unit-testable in plain Node. */

import { pageOfVerse, TOTAL_MUSHAF_PAGES } from './mushaf-pages.js';
import { wirdReadingProgress } from './khatmah.js';

export { TOTAL_MUSHAF_PAGES };

/* ---------- tafsir selector ---------- */

export const TAFSIR_OPTIONS = [
    {
        id: 'mouaser',
        dataset: 'tafseerMouaser',
        name: 'التفسير الميسر',
        source: 'التفسير الميسر — إعداد نخبة من العلماء بإشراف الشيخ صالح بن عبد الله بن حميد (مجمّع الملك فهد)',
    },
    {
        id: 'jalalayn',
        dataset: 'tafseerJalalayn',
        name: 'تفسير الجلالين',
        source: 'تفسير الجلالين — جلال الدين المحلي وجلال الدين السيوطي (alquran.cloud، الطبعة ar.jalalayn)',
    },
    {
        id: 'saadi',
        dataset: 'tafseerSaadi',
        name: 'تفسير السعدي',
        source: 'تفسير السعدي (تيسير الكريم الرحمن) — عبد الرحمن بن ناصر السعدي (quran.com، التفسير رقم 91)',
    },
    {
        id: 'baghawi',
        dataset: 'tafseerBaghawi',
        name: 'تفسير البغوي',
        source: 'تفسير البغوي (معالم التنزيل) — الحسين بن مسعود البغوي (alquran.cloud، الطبعة ar.baghawi)',
    },
    {
        id: 'ibnkathir',
        dataset: 'tafseerIbnKathir',
        name: 'تفسير ابن كثير',
        source: 'تفسير ابن كثير (تفسير القرآن العظيم) — عماد الدين ابن كثير (quran.com، التفسير رقم 14)',
    },
    {
        id: 'qurtubi',
        dataset: 'tafseerQurtubi',
        name: 'تفسير القرطبي',
        source: 'تفسير القرطبي (الجامع لأحكام القرآن) — محمد بن أحمد القرطبي (alquran.cloud، الطبعة ar.qurtubi)',
    },
    {
        id: 'tabari',
        dataset: 'tafseerTabari',
        name: 'تفسير الطبري',
        source: 'تفسير الطبري (جامع البيان) — محمد بن جرير الطبري (quran.com، التفسير رقم 15)',
    },
];

/* The tafsir options the app actually has as per-ayah data. A dataset
 * id is offered only when its data is present — callers pass the loaded
 * dataset ids so a missing/failed dataset simply drops out of the list
 * instead of showing an empty choice. */
export function availableTafsirOptions(loadedDatasetIds) {
    if (!loadedDatasetIds) return TAFSIR_OPTIONS.slice();
    const have = new Set(loadedDatasetIds);
    return TAFSIR_OPTIONS.filter((o) => have.has(o.dataset));
}

export function normalizeTafsirId(id) {
    return TAFSIR_OPTIONS.some((o) => o.id === id) ? id : 'mouaser';
}

export function tafsirOption(id) {
    return TAFSIR_OPTIONS.find((o) => o.id === normalizeTafsirId(id));
}

/* Index a loaded per-ayah tafsir array into a Map keyed "surah:ayah".
 * Entries carry aya_tafseer (+ page/jozz); aya_text is NOT stored for
 * الجلالين — the reader already has the ayah text from quran.json. */
export function indexTafsir(entries) {
    const map = new Map();
    for (const e of entries || []) {
        if (e && e.sura_no != null && e.aya_no != null && typeof e.aya_tafseer === 'string') {
            map.set(`${Number(e.sura_no)}:${Number(e.aya_no)}`, e.aya_tafseer);
        }
    }
    return map;
}

/* ---------- fill flow: ayahs tagged with their real Madinah page ---------- */

/* Flat flow of one surah's ayahs, each tagged with the real Madinah
 * page it belongs to (pageOfVerse — the 604-page model, read-only).
 * The flow is the shared anchor between classic and fill mode. */
export function buildFillFlow(verses, surahNo) {
    return (verses || []).map((v) => ({
        surah: Number(surahNo),
        ayah: Number(v.id),
        page: pageOfVerse(surahNo, v.id),
        text: v.ar,
    }));
}

/* Estimate how many ayah-text characters fit on one screen, from the
 * live viewport + font size. Arabic Quran font: ~0.62 × fontSize px
 * per character on average, line-height 2.9 (see theme.css .mushaf-text).
 * The estimate only sizes the dynamic pages — the ayahs themselves are
 * never split, so a wrong estimate only changes the page count, never
 * the text or the order. */
export function estimateCharsPerScreen({ viewportHeight, viewportWidth, fontSize }) {
    const fs = Math.min(64, Math.max(18, Number(fontSize) || 30));
    const h = Math.max(320, Number(viewportHeight) || 800);
    const w = Math.max(320, Number(viewportWidth) || 900);
    const lineHeight = fs * 2.9;
    const usableHeight = h - 260; // card padding + header + page ornament
    const lines = Math.max(3, Math.floor(usableHeight / lineHeight));
    const usableWidth = Math.min(w - 120, 1080);
    const charsPerLine = Math.max(12, Math.floor(usableWidth / (fs * 0.62)));
    return Math.max(60, lines * charsPerLine);
}

/* Break a fill flow into dynamic pages. An ayah is never split across
 * pages; a page is closed once adding the next ayah would overflow the
 * screen budget. Returns [{ startIndex, endIndex, ayahs, mushafPages,
 * firstPage, lastPage }] — mushafPages lists every REAL Madinah page
 * the dynamic page spans, so the page marker stays truthful. */
export function paginateFillFlow(flow, charsPerScreen) {
    const budget = Math.max(60, Number(charsPerScreen) || 600);
    const pages = [];
    let cur = [];
    let curLen = 0;
    const flush = () => {
        if (!cur.length) return;
        const mushafPages = [...new Set(cur.map((a) => a.page))];
        pages.push({
            startIndex: pages.reduce((n, p) => n + p.ayahs.length, 0),
            endIndex: 0, // filled below
            ayahs: cur,
            mushafPages,
            firstPage: mushafPages[0],
            lastPage: mushafPages[mushafPages.length - 1],
        });
        pages[pages.length - 1].endIndex = pages[pages.length - 1].startIndex + cur.length - 1;
        cur = [];
        curLen = 0;
    };
    for (const a of flow || []) {
        const cost = (a.text || '').length + 6; // ayah text + end-marker
        if (cur.length && curLen + cost > budget) flush();
        cur.push(a);
        curLen += cost;
    }
    flush();
    return pages;
}

/* Which dynamic page holds ayah index i (clamped). */
export function fillPageIndexForAyah(pages, ayahIndex) {
    if (!pages || !pages.length) return 0;
    const i = Math.min(Math.max(0, Number(ayahIndex) || 0), pages[pages.length - 1].endIndex);
    for (let p = 0; p < pages.length; p++) {
        if (i <= pages[p].endIndex) return p;
    }
    return pages.length - 1;
}

/* First ayah index of dynamic page p (clamped). */
export function fillAyahIndexForPage(pages, pageIdx) {
    if (!pages || !pages.length) return 0;
    const p = Math.min(Math.max(0, Number(pageIdx) || 0), pages.length - 1);
    return pages[p].startIndex;
}

/* How far through the surah the ayah at index i is (0..1), by AYAH
 * position — the fill-mode replacement for a page fraction. */
export function fillReadFraction(flowLength, ayahIndex) {
    const n = Number(flowLength) || 0;
    if (n <= 1) return 0;
    return Math.min(1, Math.max(0, (Number(ayahIndex) || 0) / (n - 1)));
}

/* ---------- khatmah progress by ayah position (fill mode) ---------- */

/* Fill-mode wird position: the fraction through the surah comes from
 * the AYAH index (not a page index), and the current page shown is the
 * EXACT Madinah page of the current ayah (pageOfVerse), clamped into
 * today's wird range. Classic mode keeps using wirdReadingProgress()
 * with its flip/scroll fraction unchanged. Returns the same shape as
 * wirdReadingProgress() or null when this surah is outside today's wird. */
export function wirdProgressByAyah(wird, surahNo, ayahNo, totalAyahs) {
    if (!wird || wird.done || !wird.count) return null;
    const f = fillReadFraction(totalAyahs, (Number(ayahNo) || 1) - 1);
    const p = wirdReadingProgress(wird, surahNo, f);
    if (!p) return null;
    const exactPage = pageOfVerse(surahNo, ayahNo);
    return { ...p, currentPage: Math.min(Math.max(exactPage, wird.start), wird.end) };
}

/* ---------- per-ayah audio ---------- */

/* mp3quran reciter id → everyayah.com folder. VERIFIED 2026-12-01
 * (HTTP 200 on <folder>/002007.mp3). Only these reciters can start
 * playback at a single ayah; every other reciter falls back to the
 * whole-surah MP3. */
export const EVERYAYAH_RECITERS = [
    { id: 51, name: 'أبو بكر الشاطري', folder: 'Abu_Bakr_Ash-Shaatree_64kbps' },
    { id: 66, name: 'عبدالباسط عبدالصمد', folder: 'Abdul_Basit_Murattal_64kbps' },
    { id: 104, name: 'محمد أيوب', folder: 'Muhammad_Ayyoub_64kbps' },
    { id: 112, name: 'محمد صديق المنشاوي', folder: 'Minshawy_Murattal_128kbps' },
    { id: 113, name: 'محمد صديق المنشاوي (مجوّد)', folder: 'Minshawy_Mujawwad_64kbps' },
    { id: 122, name: 'محمود خليل الحصري (مجوّد)', folder: 'Husary_Mujawwad_64kbps' },
    { id: 126, name: 'محمود خليل الحصري', folder: 'Husary_64kbps' },
    { id: 131, name: 'مشاري العفاسي', folder: 'Alafasy_64kbps' },
];

/* Default reciter for tap-to-play: مشاري العفاسي — chosen among the
 * per-ayah-capable reciters because he is the most widely known, so
 * tapping an ayah works out of the box. The user can change it in the
 * playing strip; the choice is saved in settings (mushaf_reciter). */
export const DEFAULT_AYAH_RECITER_ID = 131;

export function everyayahFolder(reciterId) {
    const r = EVERYAYAH_RECITERS.find((x) => x.id === Number(reciterId));
    return r ? r.folder : null;
}

export function hasPerAyahAudio(reciterId) {
    return everyayahFolder(reciterId) != null;
}

/* Per-ayah MP3 URL, or null when the reciter has no per-ayah files.
 * Pattern: everyayah.com/data/<folder>/<SSS><AAA>.mp3 (3 digits each). */
export function ayahAudioUrl(reciterId, surah, ayah) {
    const folder = everyayahFolder(reciterId);
    if (!folder) return null;
    const s = String(Number(surah)).padStart(3, '0');
    const a = String(Number(ayah)).padStart(3, '0');
    return `https://everyayah.com/data/${folder}/${s}${a}.mp3`;
}

/* Local per-ayah download file name (one ayah only, not the surah):
 * <SSS><AAA>.mp3 — the same name everyayah.com uses, so the cached
 * file maps 1:1 to its remote URL. Stored under audio/<id>/ayah/. */
export function ayahLocalFileName(surah, ayah) {
    const s = String(Number(surah)).padStart(3, '0');
    const a = String(Number(ayah)).padStart(3, '0');
    return `${s}${a}.mp3`;
}

/* Next ayah in the chain after (surah, ayah) within one surah's flow:
 * { surah, ayah } or null at the last ayah (the chain stops — it does
 * not jump surahs on its own). */
export function nextAyahInSurah(flow, ayah) {
    const idx = (flow || []).findIndex((a) => a.ayah === Number(ayah));
    if (idx < 0 || idx + 1 >= (flow || []).length) return null;
    const n = flow[idx + 1];
    return { surah: n.surah, ayah: n.ayah };
}

/* Resolve which reciter tap-to-play uses: the saved setting when it
 * names a real reciter, else the default above. Returns a reciter id. */
export function resolveAyahReciterId(savedId, reciters) {
    const list = reciters || [];
    if (savedId && list.some((r) => Number(r.id) === Number(savedId))) return Number(savedId);
    return DEFAULT_AYAH_RECITER_ID;
}
