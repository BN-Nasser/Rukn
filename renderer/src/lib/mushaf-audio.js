/* Mushaf ayah audio: per-ayah recitation catalog + flexible range
 * playback logic (pure, unit-tested).
 *
 * Sources (streamed / user-downloaded on demand, never bundled):
 *  - Per-ayah MP3s: EveryAyah.com  https://everyayah.com/data/{folder}/{SSS}{AAA}.mp3
 *    Folder names verified live against everyayah.com/data/recitations.js.
 *  - Full-surah MP3s (all riwayat incl. Qalun/Duri/Shu'bah...):
 *    mp3quran.net dataset already shipped as resources/data/mp3quran.json.
 *
 * Riwaya honesty: the printed mushaf text in Rukn is Hafs 'an 'Asim
 * (Madinah). Warsh per-ayah audio exists on EveryAyah and is offered
 * with a clear label; Warsh ayah numbering differs from Hafs in a few
 * places, so the highlight is approximate for Warsh and the UI says so.
 * Qalun / al-Duri per-ayah audio has no reliable free source, so those
 * riwayat are available as full-surah listening in the Reciters page
 * (mp3quran) and are marked as such — never faked as per-ayah. */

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

const q = (bitrate, folder) => ({ bitrate, folder });
const R = (id, name, style, riwaya, qualities, match = []) =>
    ({ id, name, style, riwaya, qualities, match });

export const RIWAYA_HAFS = 'حفص عن عاصم';
export const RIWAYA_WARSH = 'ورش عن نافع';

export const AYAH_RECITERS = [
    R('alafasy', 'مشاري راشد العفاسي', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Alafasy_64kbps'), q(128, 'Alafasy_128kbps')], ['العفاسي']),
    R('husary', 'محمود خليل الحصري', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Husary_64kbps'), q(128, 'Husary_128kbps')], ['الحصري']),
    R('husary-muallim', 'محمود خليل الحصري', 'معلم', RIWAYA_HAFS,
        [q(128, 'Husary_Muallim_128kbps')], ['الحصري']),
    R('husary-mujawwad', 'محمود خليل الحصري', 'مجود', RIWAYA_HAFS,
        [q(64, 'Husary_Mujawwad_64kbps'), q(128, 'Husary_128kbps_Mujawwad')], ['الحصري']),
    R('minshawy-murattal', 'محمد صديق المنشاوي', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Minshawy_Murattal_128kbps')], ['المنشاوي']),
    R('minshawy-mujawwad', 'محمد صديق المنشاوي', 'مجود', RIWAYA_HAFS,
        [q(64, 'Minshawy_Mujawwad_64kbps'), q(192, 'Minshawy_Mujawwad_192kbps')], ['المنشاوي']),
    R('abdulbasit-murattal', 'عبد الباسط عبد الصمد', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Abdul_Basit_Murattal_64kbps'), q(192, 'Abdul_Basit_Murattal_192kbps')], ['عبد الباسط']),
    R('abdulbasit-mujawwad', 'عبد الباسط عبد الصمد', 'مجود', RIWAYA_HAFS,
        [q(128, 'Abdul_Basit_Mujawwad_128kbps')], ['عبد الباسط']),
    R('sudais', 'عبد الرحمن السديس', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Abdurrahmaan_As-Sudais_64kbps'), q(192, 'Abdurrahmaan_As-Sudais_192kbps')], ['السديس']),
    R('shuraim', 'سعود الشريم', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Saood_ash-Shuraym_128kbps')], ['الشريم']),
    R('maher', 'ماهر المعيقلي', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Maher_AlMuaiqly_64kbps'), q(128, 'MaherAlMuaiqly128kbps')], ['المعيقلي']),
    R('hudhaify', 'علي الحذيفي', 'مرتل', RIWAYA_HAFS,
        [q(32, 'Hudhaify_32kbps'), q(64, 'Hudhaify_64kbps'), q(128, 'Hudhaify_128kbps')], ['الحذيفي']),
    R('dussary', 'ياسر الدوسري', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Yasser_Ad-Dussary_128kbps')], ['الدوسري']),
    R('qatami', 'ناصر القطامي', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Nasser_Alqatami_128kbps')], ['القطامي']),
    R('qahtani', 'خالد عبد الله القحطاني', 'مرتل', RIWAYA_HAFS,
        [q(192, 'Khaalid_Abdullaah_al-Qahtaanee_192kbps')], ['القحطاني']),
    R('ajamy', 'أحمد بن علي العجمي', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Ahmed_ibn_Ali_al-Ajamy_64kbps_QuranExplorer.Com'),
         q(128, 'Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net')], ['العجمي']),
    R('shaatree', 'أبو بكر الشاطري', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Abu_Bakr_Ash-Shaatree_64kbps'), q(128, 'Abu_Bakr_Ash-Shaatree_128kbps')], ['الشاطري']),
    R('neana', 'أحمد نعينع', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Ahmed_Neana_128kbps')], ['نعينع']),
    R('sowaid', 'أيمن رشدي سويد', 'معلم', RIWAYA_HAFS,
        [q(64, 'Ayman_Sowaid_64kbps')], ['سويد']),
    R('jibreel', 'محمد جبريل', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Muhammad_Jibreel_64kbps'), q(128, 'Muhammad_Jibreel_128kbps')], ['جبريل']),
    R('fares', 'فارس عباد', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Fares_Abbad_64kbps')], ['عباد']),
    R('tunaiji', 'خليفة الطنيجي', 'مرتل', RIWAYA_HAFS,
        [q(64, 'khalefa_al_tunaiji_64kbps')], ['الطنيجي']),
    R('sahl', 'سهل ياسين', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Sahl_Yassin_128kbps')], ['سهل']),
    R('akram', 'أكرم العلاقمي', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Akram_AlAlaqimy_128kbps')], ['العلاقمي']),
    R('aziz', 'عزيز عليلي', 'مرتل', RIWAYA_HAFS,
        [q(128, 'aziz_alili_128kbps')], ['عليلي']),
    R('ali-jaber', 'علي جابر', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Ali_Jaber_64kbps')], ['علي جابر']),
    R('akhdar', 'إبراهيم الأخضر', 'مرتل', RIWAYA_HAFS,
        [q(32, 'Ibrahim_Akhdar_32kbps'), q(64, 'Ibrahim_Akhdar_64kbps')], ['الأخضر']),
    R('basfar', 'عبد الله بصفر', 'مرتل', RIWAYA_HAFS,
        [q(32, 'Abdullah_Basfar_32kbps'), q(64, 'Abdullah_Basfar_64kbps'),
         q(192, 'Abdullah_Basfar_192kbps')], ['بصفر']),
    R('ayyoub', 'محمد أيوب', 'مرتل', RIWAYA_HAFS,
        [q(32, 'Muhammad_Ayyoub_32kbps'), q(64, 'Muhammad_Ayyoub_64kbps'),
         q(128, 'Muhammad_Ayyoub_128kbps')], ['أيوب']),
    R('budair', 'صلاح البدير', 'مرتل', RIWAYA_HAFS,
        [q(128, 'Salah_Al_Budair_128kbps')], ['البدير']),
    R('rifai', 'هاني الرفاعي', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Hani_Rifai_64kbps'), q(192, 'Hani_Rifai_192kbps')], ['الرفاعي']),
    R('ghamadi', 'سعد الغامدي', 'مرتل', RIWAYA_HAFS,
        [q(40, 'Ghamadi_40kbps')], ['الغامدي']),
    R('tablaway', 'محمد الطبلاوي', 'مرتل', RIWAYA_HAFS,
        [q(64, 'Mohammad_al_Tablaway_64kbps'), q(128, 'Mohammad_al_Tablaway_128kbps')], ['الطبلاوي']),
    /* Warsh 'an Nafi' — real per-ayah source (EveryAyah warsh/ folders,
     * verified live). Numbering may differ from the Hafs mushaf text. */
    R('abdulbasit-warsh', 'عبد الباسط عبد الصمد', 'مرتل', RIWAYA_WARSH,
        [q(128, 'warsh/warsh_Abdul_Basit_128kbps')], ['عبد الباسط']),
    R('dosary-warsh', 'إبراهيم الدوسري', 'مرتل', RIWAYA_WARSH,
        [q(128, 'warsh/warsh_ibrahim_aldosary_128kbps')], ['الدوسري']),
    R('yassin-warsh', 'ياسين الجزائري', 'مرتل', RIWAYA_WARSH,
        [q(64, 'warsh/warsh_yassin_al_jazaery_64kbps')], ['الجزائري']),
];

/* Riwayat with no reliable per-ayah source: full-surah listening only
 * (Reciters page, mp3quran). Shown honestly in the picker. */
export const SURAH_ONLY_RIWAYAT = [
    'قالون عن نافع', 'الدوري عن أبي عمرو', 'الدوري عن الكسائي',
    'شعبة عن عاصم', 'السوسي عن أبي عمرو', 'خلف عن حمزة',
    'البزي عن ابن كثير', 'قنبل عن ابن كثير', 'ابن ذكوان عن ابن عامر',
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
    return `https://everyayah.com/data/${qualityOf(reciter, bitrate).folder}/${ayahFileName(s, a)}`;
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
