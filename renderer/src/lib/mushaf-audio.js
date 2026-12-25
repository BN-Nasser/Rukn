/* Mushaf ayah audio: per-ayah recitation catalog + flexible range
 * playback logic (pure, unit-tested).
 *
 * Sources (streamed / user-downloaded on demand, never bundled):
 *  - Per-ayah MP3s: Islamic Network CDN (AlQuran Cloud terms:
 *    free non-commercial redistribution, reciter credited).
 *  - Full-surah MP3s (all riwayat incl. Qalun/Duri/Shu'bah...):
 *    mp3quran.net dataset already shipped as resources/data/mp3quran.json.
 *
 * Riwaya honesty: the printed mushaf text in Rukn is Hafs 'an 'Asim
 * (Madinah) and every pack here is Hafs. No qiraat text or audio is
 * included without a clear licence, and no AI content at all. */

export const AYAH_COUNTS = [
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128,
    111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73,
    54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60,
    49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52,
    44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19,
    26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6,
    3, 5, 4, 5, 6,
];
export const TOTAL_AYAHS = AYAH_COUNTS.reduce((a, b) => a + b, 0); // 6236

/* Juz start points (Hafs numbering), 1-based juz -> [surah, ayah]. */
export const JUZ_STARTS = [
    [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111],
    [7, 88], [8, 41], [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75],
    [21, 1], [23, 1], [25, 21], [27, 56], [29, 46], [33, 31], [36, 28],
    [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const REPEAT_CHOICES = [1, 2, 3, 5, 10, 'inf'];
export const DELAY_CHOICES = [0, 1, 2, 3, 5];

export const RIWAYA_HAFS = 'حفص عن عاصم';

const q = (bitrate, edition) => ({ bitrate, edition });
const R = (id, name, style, qualities, match = []) =>
    ({ id, name, style, riwaya: RIWAYA_HAFS, qualities, match });

/* Per-ayah reciters from the Islamic Network CDN (AlQuran Cloud),
 * whose published terms license the recitations for free
 * non-commercial redistribution and personal/educational download,
 * with the reciter credited. EveryAyah/mp3quran publish no licence,
 * so they are NOT used for new per-ayah packs, and no qiraat
 * (Warsh/Qalun/Duri...) audio or text is included without a clear
 * licence — see EXCLUDED_PACKAGES. Bitrates verified live (HEAD). */
export const AYAH_RECITERS = [
    R('alafasy', 'مشاري راشد العفاسي', 'مرتل',
        [q(64, 'ar.alafasy'), q(128, 'ar.alafasy')], ['العفاسي']),
    R('husary', 'محمود خليل الحصري', 'مرتل',
        [q(64, 'ar.husary'), q(128, 'ar.husary')], ['الحصري']),
    R('husary-mujawwad', 'محمود خليل الحصري', 'مجود',
        [q(64, 'ar.husarymujawwad'), q(128, 'ar.husarymujawwad')], ['الحصري']),
    R('minshawy-murattal', 'محمد صديق المنشاوي', 'مرتل',
        [q(128, 'ar.minshawi')], ['المنشاوي']),
    R('minshawy-mujawwad', 'محمد صديق المنشاوي', 'مجود',
        [q(64, 'ar.minshawimujawwad')], ['المنشاوي']),
    R('abdulbasit-murattal', 'عبد الباسط عبد الصمد', 'مرتل',
        [q(64, 'ar.abdulbasitmurattal')], ['عبد الباسط']),
    R('abdulbasit-mujawwad', 'عبد الباسط عبد الصمد', 'مجود',
        [q(64, 'ar.abdulsamad')], ['عبد الباسط']),
    R('sudais', 'عبد الرحمن السديس', 'مرتل',
        [q(64, 'ar.abdurrahmaansudais')], ['السديس']),
    R('shuraim', 'سعود الشريم', 'مرتل',
        [q(64, 'ar.saoodshuraym')], ['الشريم']),
    R('maher', 'ماهر المعيقلي', 'مرتل',
        [q(64, 'ar.mahermuaiqly'), q(128, 'ar.mahermuaiqly')], ['المعيقلي']),
    R('hudhaify', 'علي الحذيفي', 'مرتل',
        [q(64, 'ar.hudhaify'), q(128, 'ar.hudhaify')], ['الحذيفي']),
    R('ajamy', 'أحمد بن علي العجمي', 'مرتل',
        [q(64, 'ar.ahmedajamy'), q(128, 'ar.ahmedajamy')], ['العجمي']),
    R('shaatree', 'أبو بكر الشاطري', 'مرتل',
        [q(64, 'ar.shaatree'), q(128, 'ar.shaatree')], ['الشاطري']),
    R('rifai', 'هاني الرفاعي', 'مرتل',
        [q(64, 'ar.hanirifai')], ['الرفاعي']),
    R('ayyoub', 'محمد أيوب', 'مرتل',
        [q(128, 'ar.muhammadayyoub')], ['أيوب']),
    R('jibreel', 'محمد جبريل', 'مرتل',
        [q(128, 'ar.muhammadjibreel')], ['جبريل']),
    R('basfar', 'عبد الله بصفر', 'مرتل',
        [q(64, 'ar.abdullahbasfar')], ['بصفر']),
    R('sowaid', 'أيمن رشدي سويد', 'معلم',
        [q(64, 'ar.aymanswoaid')], ['سويد']),
];

/* No qiraat content without a clear licence: Warsh/Qalun/Duri and
 * the other riwayat are excluded from packs until a licensed source
 * exists. Listed honestly in the mushaf panel, never faked. */
export const SURAH_ONLY_RIWAYAT = [
    'ورش عن نافع', 'قالون عن نافع', 'الدوري عن أبي عمرو',
    'الدوري عن الكسائي', 'شعبة عن عاصم', 'السوسي عن أبي عمرو',
    'خلف عن حمزة', 'البزي عن ابن كثير', 'قنبل عن ابن كثير',
];

/* Downloadable content packs inside the mushaf (on demand, never
 * bundled). Source: AlQuran Cloud / Islamic Network API, whose terms
 * allow free use with the translator/author credited by name.
 * Classical tafsir authors are public domain; translations keep
 * their translators' rights and are credited in the UI. */
export const CONTENT_PACKAGES = [
    { id: 'ar.muyassar', kind: 'tafsir', name: 'التفسير الميسر', credit: 'مجمع الملك فهد لطباعة المصحف الشريف', lang: 'العربية' },
    { id: 'ar.qurtubi', kind: 'tafsir', name: 'تفسير القرطبي', credit: 'الإمام القرطبي (ت ٦٧١هـ)', lang: 'العربية' },
    { id: 'en.pickthall', kind: 'translation', name: 'English — Pickthall', credit: 'Mohammed Marmaduke William Pickthall', lang: 'English' },
    { id: 'en.yusufali', kind: 'translation', name: 'English — Yusuf Ali', credit: 'Abdullah Yusuf Ali', lang: 'English' },
    { id: 'en.sahih', kind: 'translation', name: 'English — Saheeh International', credit: 'Saheeh International', lang: 'English' },
    { id: 'en.arberry', kind: 'translation', name: 'English — Arberry', credit: 'A. J. Arberry', lang: 'English' },
    { id: 'ur.jalandhry', kind: 'translation', name: 'اردو — فتح محمد جالندھری', credit: 'Fateh Muhammad Jalandhry', lang: 'اردو' },
    { id: 'fr.hamidullah', kind: 'translation', name: 'Français — Hamidullah', credit: 'Muhammad Hamidullah', lang: 'Français' },
    { id: 'id.indonesian', kind: 'translation', name: 'Bahasa Indonesia', credit: 'Kementerian Agama RI', lang: 'Indonesia' },
    { id: 'tr.diyanet', kind: 'translation', name: 'Türkçe — Diyanet', credit: 'Diyanet İşleri Başkanlığı', lang: 'Türkçe' },
    { id: 'es.cortes', kind: 'translation', name: 'Español — Cortés', credit: 'Julio Cortés', lang: 'Español' },
    { id: 'de.aburida', kind: 'translation', name: 'Deutsch — Abu Rida', credit: 'Abu Rida Muhammad ibn Ahmad ibn Rassoul', lang: 'Deutsch' },
    { id: 'ru.kuliev', kind: 'translation', name: 'Русский — Кулиев', credit: 'Elmir Kuliev', lang: 'Русский' },
    { id: 'bn.bengali', kind: 'translation', name: 'বাংলা — মুহিউদ্দীন খান', credit: 'Muhiuddin Khan', lang: 'বাংলা' },
    { id: 'fa.ayati', kind: 'translation', name: 'فارسی — آیتی', credit: 'AbdolMohammad Ayati', lang: 'فارسی' },
    { id: 'ms.basmeih', kind: 'translation', name: 'Melayu — Basmeih', credit: 'Abdullah Muhammad Basmeih', lang: 'Melayu' },
    { id: 'hi.hindi', kind: 'translation', name: 'हिन्दी — फ़ारूक़ ख़ान', credit: 'Suhel Farooq Khan and Saifur Rahman Nadwi', lang: 'हिन्दी' },
];
export const packageById = (id) => CONTENT_PACKAGES.find((x) => x.id === id) || null;

/* Excluded on purpose (shown in the panel with the reason):
 * no AI content at all, and no unlicensed qiraat/data packs. */
export const EXCLUDED_PACKAGES = [
    { name: 'روايات وقراءات (ورش/قالون/الدوري…)', reason: 'لا مصدر مرخّص بوضوح — مستبعدة حتى يتوفر ترخيص' },
    { name: 'كلمة بكلمة وصرف (QUL/QuranWBW)', reason: 'ترخيص البيانات غير واضح' },
    { name: 'توقيتات آيات لملفات السور الكاملة', reason: 'لا ترخيص واضح لمصادر التوقيتات' },
    { name: 'محتوى ذكاء اصطناعي', reason: 'مستبعد نهائياً بقرار صاحب التطبيق' },
];

export const ayahReciterById = (id) =>
    AYAH_RECITERS.find((r) => r.id === id) || AYAH_RECITERS[0];

export function qualityOf(reciter, bitrate) {
    const qs = reciter.qualities;
    return qs.find((x) => x.bitrate === Number(bitrate)) || qs[qs.length - 1];
}

const pad3 = (n) => String(n).padStart(3, '0');
export const ayahFileName = (s, a) => `${pad3(s)}${pad3(a)}.mp3`;
export function ayahAudioUrl(reciter, bitrate, s, a) {
    const qual = qualityOf(reciter, bitrate);
    return `https://cdn.islamic.network/quran/audio/${qual.bitrate}/${qual.edition}/${globalIndex(s, a)}.mp3`;
}
/* Local copy key: one folder per reciter+quality under audio/ayah/. */
export const ayahLocalKey = (reciter, bitrate) =>
    `${reciter.id}-${qualityOf(reciter, bitrate).bitrate}`;

/* ---------------- ayah addressing / ranges ---------------- */

export const clampSurah = (s) => Math.min(114, Math.max(1, Math.round(Number(s)) || 1));
export const clampAyah = (s, a) =>
    Math.min(AYAH_COUNTS[clampSurah(s) - 1], Math.max(1, Math.round(Number(a)) || 1));
export const isValidAyah = (s, a) =>
    s >= 1 && s <= 114 && a >= 1 && a <= AYAH_COUNTS[s - 1];

export function globalIndex(s, a) {
    let n = 0;
    for (let i = 1; i < s; i++) n += AYAH_COUNTS[i - 1];
    return n + a; // 1..6236
}
export function fromGlobal(n) {
    let rest = Math.min(TOTAL_AYAHS, Math.max(1, Math.round(Number(n)) || 1));
    for (let s = 1; s <= 114; s++) {
        if (rest <= AYAH_COUNTS[s - 1]) return { s, a: rest };
        rest -= AYAH_COUNTS[s - 1];
    }
    return { s: 114, a: 6 };
}
export const nextAyah = ({ s, a }) =>
    (a < AYAH_COUNTS[s - 1] ? { s, a: a + 1 } : s < 114 ? { s: s + 1, a: 1 } : null);
export const prevAyah = ({ s, a }) =>
    (a > 1 ? { s, a: a - 1 } : s > 1 ? { s: s - 1, a: AYAH_COUNTS[s - 2] } : null);

/* Expand an inclusive from->to range (any surahs) into [{s,a}, ...].
 * Reversed endpoints are swapped. Capped at the whole mushaf. */
export function expandRange(from, to) {
    let lo = globalIndex(clampSurah(from.s), clampAyah(from.s, from.a));
    let hi = globalIndex(clampSurah(to.s), clampAyah(to.s, to.a));
    if (hi < lo) [lo, hi] = [hi, lo];
    const out = [];
    for (let n = lo; n <= hi; n++) out.push(fromGlobal(n));
    return out;
}
export const surahRange = (s) => expandRange({ s, a: 1 }, { s, a: AYAH_COUNTS[clampSurah(s) - 1] });
export function juzRange(juz) {
    const j = Math.min(30, Math.max(1, Math.round(Number(juz)) || 1));
    const [s, a] = JUZ_STARTS[j - 1];
    const end = j < 30
        ? prevAyah({ s: JUZ_STARTS[j][0], a: JUZ_STARTS[j][1] })
        : { s: 114, a: 6 };
    return expandRange({ s, a }, end);
}
export const juzOfAyah = (s, a) => {
    const g = globalIndex(s, a);
    let juz = 1;
    JUZ_STARTS.forEach(([js, ja], i) => { if (globalIndex(js, ja) <= g) juz = i + 1; });
    return juz;
};
/* Surahs overlapped by a juz (for full-surah downloads). */
export function surahsInJuz(juz) {
    const seen = [];
    for (const { s } of juzRange(juz)) if (!seen.includes(s)) seen.push(s);
    return seen;
}
/* Page range from the reader's ayatOnPage() pairs [[s,a],...]. */
export const pageRange = (pairs) => (pairs || []).map(([s, a]) => ({ s, a }));

const arNum = (n) => Number(n).toLocaleString('ar-EG');
export const rangeLabel = (ayahs, surahNameOf = (s) => `سورة ${arNum(s)}`) => {
    if (!ayahs || !ayahs.length) return '';
    const f = ayahs[0]; const l = ayahs[ayahs.length - 1];
    if (ayahs.length === 1) return `${surahNameOf(f.s)} — الآية ${arNum(f.a)}`;
    if (f.s === l.s) return `${surahNameOf(f.s)} — الآيات ${arNum(f.a)}–${arNum(l.a)}`;
    return `${surahNameOf(f.s)} ${arNum(f.a)} ← ${surahNameOf(l.s)} ${arNum(l.a)}`;
};

/* Rough download size: average ayah ≈ 13.5s of audio. Always labelled
 * as an estimate in the UI; exact size is shown after download. */
export const AVG_AYAH_SEC = 13.5;
export const estimateAyahBytes = (bitrate, count) =>
    Math.round((Number(bitrate) * 1000 / 8) * AVG_AYAH_SEC * Math.max(0, count));

export function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} بايت`;
    const units = ['كيلوبايت', 'ميجابايت', 'جيجابايت'];
    let v = b / 1024; let i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/* ---------------- settings ---------------- */

export function normalizeAudioSettings(settings = {}) {
    const repeat = (v, dflt) => (v === 'inf' ? 'inf'
        : REPEAT_CHOICES.includes(Number(v)) ? Number(v) : dflt);
    return {
        reciterId: ayahReciterById(settings.mushaf_reciter_id).id,
        bitrate: Number(settings.mushaf_audio_bitrate) || 0, // 0 = reciter default (highest)
        speed: SPEEDS.includes(Number(settings.mushaf_audio_speed))
            ? Number(settings.mushaf_audio_speed) : 1,
        repeatEach: repeat(settings.mushaf_repeat_each, 1),
        repeatRange: repeat(settings.mushaf_repeat_range, 1),
        delaySec: DELAY_CHOICES.includes(Number(settings.mushaf_audio_delay))
            ? Number(settings.mushaf_audio_delay) : 0,
        autoFollow: settings.mushaf_audio_follow !== false,
        continueNext: Boolean(settings.mushaf_audio_continue),
        stopAt: ['range', 'page', 'surah'].includes(settings.mushaf_audio_stop_at)
            ? settings.mushaf_audio_stop_at : 'range',
    };
}

/* ---------------- queue state machine ----------------
 * ayahs: [{s,a}] in play order. opts: repeatEach (plays per ayah,
 * 1 = once, 'inf'), repeatRange (rounds, 'inf'), delaySec.
 * advanceQueue() is fed each time the current ayah audio ends. */

export function createQueueState(ayahs, opts = {}) {
    const list = (ayahs || []).filter((x) => x && isValidAyah(x.s, x.a));
    return {
        ayahs: list,
        index: 0,
        eachCount: 1,
        round: 1,
        repeatEach: opts.repeatEach === 'inf' ? 'inf'
            : Math.max(1, Math.round(Number(opts.repeatEach)) || 1),
        repeatRange: opts.repeatRange === 'inf' ? 'inf'
            : Math.max(1, Math.round(Number(opts.repeatRange)) || 1),
        delaySec: Math.min(10, Math.max(0, Number(opts.delaySec) || 0)),
        done: list.length === 0,
    };
}
export const queueCurrent = (st) => (st && !st.done ? st.ayahs[st.index] || null : null);

export function advanceQueue(st) {
    if (!st || st.done) return { state: st, action: 'done', ayah: null };
    if (st.repeatEach === 'inf' || st.eachCount < st.repeatEach) {
        const next = { ...st, eachCount: st.eachCount + 1 };
        return { state: next, action: 'play', ayah: queueCurrent(next), repeated: true };
    }
    if (st.index < st.ayahs.length - 1) {
        const next = { ...st, index: st.index + 1, eachCount: 1 };
        return { state: next, action: 'play', ayah: queueCurrent(next) };
    }
    if (st.repeatRange === 'inf' || st.round < st.repeatRange) {
        const next = { ...st, index: 0, eachCount: 1, round: st.round + 1 };
        return { state: next, action: 'play', ayah: queueCurrent(next), newRound: true };
    }
    return { state: { ...st, done: true }, action: 'done', ayah: null };
}
/* Manual next/previous ayah inside the queue (resets repeat counters). */
export function stepQueue(st, dir) {
    if (!st || !st.ayahs.length) return st;
    const index = Math.min(st.ayahs.length - 1, Math.max(0, st.index + (dir > 0 ? 1 : -1)));
    return { ...st, index, eachCount: 1, done: false };
}

/* ---------------- favorites / recent (localStorage) ---------------- */

const FAV_KEY = 'rukn.reciterFavorites.v1';
const RECENT_KEY = 'rukn.reciterRecent.v1';
const readList = (key) => {
    try {
        const v = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch (_) { return []; }
};
const writeList = (key, list) => {
    try { localStorage.setItem(key, JSON.stringify(list.slice(0, 24))); } catch (_) { /* quota */ }
    return list;
};
export const loadFavorites = () => readList(FAV_KEY);
export function toggleFavorite(id) {
    const list = loadFavorites();
    return writeList(FAV_KEY, list.includes(id) ? list.filter((x) => x !== id) : [id, ...list]);
}
export const loadRecent = () => readList(RECENT_KEY);
export function pushRecent(id) {
    return writeList(RECENT_KEY, [id, ...loadRecent().filter((x) => x !== id)]);
}
