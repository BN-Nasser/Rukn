/* Downloads — pure helpers for the Tuneget-powered lecture downloads.
 *
 * No bridge, no DOM: everything here is testable in plain Node
 * (test/downloads-ui.test.mjs) and shared by DownloadSheet,
 * DownloadsPanel and LocalPlayer.
 *
 * Canonical values used across the bridge contract:
 *   mode:    'video' | 'audio'
 *   quality: 'best' | <height:number>   (1080, 720, 480, …)
 *   afmt:    'mp3' | 'm4a' | 'opus'
 *   state:   'queued' | 'downloading' | 'paused' | 'done' | 'error' | 'cancelled'
 *
 * Lesson model (from lib/courses.js videoModel):
 *   { key, personId, courseId, videoId, title, thumbnail,
 *     source: 'youtube'|'soundcloud'|'telegram'|…, youtubeUrl, sourceUrl,
 *     localFile, downloadState }
 * Models may additionally carry courseTitle/personName; when they do not,
 * buildEnqueueItems(models, { courseTitle, personName }) supplies them.
 */

import { arabicNum } from './courses.js';

const asArray = (v) => (Array.isArray(v) ? v : []);
const asText = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const asFinite = (v) => {
    if (v == null || v === '' || typeof v === 'boolean') return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
};

/* ---------------- options ---------------- */

/* Mirrors the engine's VIDEO_QUALITIES (electron downloads-core):
 * offering a height the engine does not know would silently become
 * 'best', so this list must stay in lockstep with it. */
export const QUALITY_OPTIONS = [
    { value: 'best', height: null, label: 'أفضل جودة متاحة', hint: 'أعلى دقة يوفرها المصدر' },
    { value: 2160, height: 2160, label: '2160p', hint: '4K فائقة' },
    { value: 1440, height: 1440, label: '1440p', hint: '2K عالية جدًا' },
    { value: 1080, height: 1080, label: '1080p', hint: 'فائقة الدقة' },
    { value: 720, height: 720, label: '720p', hint: 'عالية الدقة' },
    { value: 480, height: 480, label: '480p', hint: 'متوازنة الحجم' },
    { value: 360, height: 360, label: '360p', hint: 'خفيفة على المساحة' },
    { value: 240, height: 240, label: '240p', hint: 'أصغر حجمًا' },
];

export const AUDIO_FORMATS = [
    { value: 'mp3', label: 'MP3', hint: 'توافق واسع مع كل المشغّلات' },
    { value: 'm4a', label: 'M4A', hint: 'جودة عالية بحجم أصغر' },
    { value: 'opus', label: 'Opus', hint: 'أصغر حجمًا للصوت' },
];

export const qualityLabelAr = (quality) => {
    if (quality == null || quality === '' || quality === 'best') return 'أفضل جودة';
    const n = asFinite(quality);
    return n ? `${n}p` : asText(quality);
};

export const modeLabelAr = (mode) => (mode === 'audio' ? 'صوت فقط' : 'فيديو');

/* Settings (courses_download_*) → sheet-ready defaults. Settings store
 * quality as a string ('720' | 'best'); the sheet compares against the
 * numeric QUALITY_OPTIONS values, so normalize once here. Anything
 * unknown falls back to the same defaults the settings service uses. */
export function normalizeDownloadDefaults(settings) {
    const s = settings && typeof settings === 'object' ? settings : {};
    const qualityRaw = s.courses_download_quality;
    const quality = qualityRaw === 'best'
        ? 'best'
        : (QUALITY_OPTIONS.some((o) => o.value === Number(qualityRaw)) ? Number(qualityRaw) : 720);
    return {
        folder: typeof s.courses_download_folder === 'string' && s.courses_download_folder
            ? s.courses_download_folder : null,
        mode: s.courses_download_mode === 'audio' ? 'audio' : 'video',
        quality,
        afmt: AUDIO_FORMATS.some((f) => f.value === s.courses_download_afmt)
            ? s.courses_download_afmt : 'mp3',
    };
}

/* One honest line naming exactly what will be downloaded and where —
 * shown in the sheet before starting: «فيديو بجودة 720p — يُحفظ في …»
 * or «صوت فقط بصيغة MP3 — يُحفظ في المجلد الافتراضي للتنزيلات». */
export function downloadWhatLabelAr({ mode, quality, afmt } = {}) {
    return mode === 'audio'
        ? `صوت فقط بصيغة ${(AUDIO_FORMATS.find((f) => f.value === afmt) || AUDIO_FORMATS[0]).label}`
        : (quality == null || quality === '' || quality === 'best'
            ? 'فيديو بأفضل جودة متاحة'
            : `فيديو بجودة ${qualityLabelAr(quality)}`);
}

export function downloadChoiceLabelAr({ mode, quality, afmt, folder } = {}) {
    const where = folder ? `يُحفظ في: ${folder}` : 'يُحفظ في المجلد الافتراضي للتنزيلات';
    return `${downloadWhatLabelAr({ mode, quality, afmt })} — ${where}`;
}

/* ---------------- Arabic formatting ---------------- */

const BYTE_UNITS = ['بايت', 'كيلوبايت', 'ميجابايت', 'جيجابايت', 'تيرابايت'];

/* 0 → «٠ بايت», 1536 → «١٫٥ كيلوبايت», null/NaN/negative → «—».
 * One decimal below 10 of a unit, none above; trailing «٫٠» trimmed. */
export function formatBytesAr(bytes) {
    const n = asFinite(bytes);
    if (n == null || n < 0) return '—';
    if (n < 1024) return `${arabicNum(Math.round(n))} ${BYTE_UNITS[0]}`;
    let value = n;
    let unit = 0;
    while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
        value /= 1024;
        unit += 1;
    }
    const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
    const text = String(rounded).replace('.', '٫');
    return `${arabicNum(text)} ${BYTE_UNITS[unit]}`;
}

/* bytes/sec → «٢٫٤ ميجابايت/ثانية»; unknown → «—». */
export function formatSpeedAr(bytesPerSecond) {
    const n = asFinite(bytesPerSecond);
    if (n == null || n <= 0) return '—';
    return `${formatBytesAr(n)}/ثانية`;
}

/* Simplified Arabic count grammar: 1/2 get their dual forms, 3–10 the
 * plural, 11+ the singular accusative — enough for durations. */
function arCount(n, [one, two, few, many]) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${arabicNum(n)} ${few}`;
    return `${arabicNum(n)} ${many}`;
}

/* seconds → «متبقٍّ ٥ دقائق» / «متبقٍّ ساعة و١٢ دقيقة»; unknown → «—». */
export function formatEtaAr(seconds) {
    const n = asFinite(seconds);
    if (n == null || n < 0) return '—';
    const total = Math.round(n);
    if (total < 5) return 'يكاد يكتمل';
    if (total < 60) return `متبقٍّ ${arCount(total, ['ثانية واحدة', 'ثانيتان', 'ثوانٍ', 'ثانية'])}`;
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    if (minutes < 60) {
        const head = arCount(minutes, ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة']);
        return secs >= 10 && minutes < 10
            ? `متبقٍّ ${head} و${arCount(secs, ['ثانية واحدة', 'ثانيتان', 'ثوانٍ', 'ثانية'])}`
            : `متبقٍّ ${head}`;
    }
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const head = arCount(hours, ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة']);
    return rest
        ? `متبقٍّ ${head} و${arCount(rest, ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'])}`
        : `متبقٍّ ${head}`;
}

const STATE_LABELS = {
    queued: 'في الانتظار',
    downloading: 'جارٍ التنزيل',
    paused: 'متوقف مؤقتًا',
    done: 'اكتمل',
    error: 'فشل التنزيل',
    cancelled: 'أُلغي',
};

export const jobStateLabelAr = (state) => STATE_LABELS[state] || 'غير معروف';

export const isActiveState = (state) => state === 'queued' || state === 'downloading' || state === 'paused';
export const isFinishedState = (state) => state === 'done' || state === 'error' || state === 'cancelled';

/* Friendly Arabic line for a failed job; the raw engine error (usually
 * English, from yt-dlp) is kept separately by the UI as small detail. */
export function jobErrorLabelAr(error) {
    const raw = asText(error).toLowerCase();
    if (!raw) return 'حدث خطأ أثناء التنزيل. تحقق من الاتصال ثم أعد المحاولة.';
    if (/private|sign in|login|age|members.only|unavailable|removed|deleted/.test(raw)) {
        return 'هذا المحتوى غير متاح للتنزيل (قد يكون خاصًا أو محذوفًا من المصدر).';
    }
    if (/network|timed? ?out|connection|dns|ssl|eof|reset|unreachable|http error 5/.test(raw)) {
        return 'انقطع الاتصال أثناء التنزيل. تحقق من الإنترنت ثم أعد المحاولة.';
    }
    if (/no space|disk|permission|read.only|errno 28|errno 13/.test(raw)) {
        return 'تعذّرت الكتابة في مجلد التنزيلات. تحقق من المساحة المتاحة وصلاحيات المجلد.';
    }
    if (/ffmpeg|postprocess|merge|convert/.test(raw)) {
        return 'اكتمل جلب الملف لكن تعذّرت معالجته وتحويله. أعد المحاولة.';
    }
    return 'حدث خطأ أثناء التنزيل. أعد المحاولة، فإن تكرر فجرّب جودة أخرى.';
}

/* ---------------- downloadable rules ---------------- */

export const lessonUrl = (model) => {
    if (!model) return null;
    return model.youtubeUrl || model.sourceUrl || null;
};

/* { ok, reason } — telegram lessons are honestly not downloadable from
 * here (the engine has no Telegram session); everything with a real
 * http(s) source URL is. Already-downloaded lessons stay downloadable:
 * re-downloading at another quality/format is a legitimate choice. */
export function isDownloadable(model) {
    if (!model || typeof model !== 'object') {
        return { ok: false, reason: 'لا توجد بيانات لهذا الدرس.' };
    }
    const source = asText(model.source || 'youtube').toLowerCase();
    if (source === 'telegram') {
        return {
            ok: false,
            reason: 'غير قابلة للتنزيل من هنا — هذا الدرس منشور على تيليجرام، افتحه هناك لحفظه.',
        };
    }
    const url = lessonUrl(model);
    if (!url || !/^https?:\/\//i.test(url)) {
        return { ok: false, reason: 'لا يوجد رابط مصدر صالح لهذا الدرس.' };
    }
    return { ok: true, reason: '' };
}

/* ---------------- exact qualities from engine info ---------------- */

const formatHeight = (f) => {
    const direct = asFinite(f && f.height);
    if (direct && direct > 0) return Math.round(direct);
    const text = asText(f && (f.quality || f.format_note || f.resolution || f.label));
    const match = text.match(/(\d{3,4})\s*p\b/i) || text.match(/\d+\s*[x×]\s*(\d{3,4})/);
    return match ? Number(match[1]) : null;
};

const formatSize = (f) => {
    const size = asFinite(f && (f.filesize ?? f.fileSize ?? f.size ?? f.filesize_approx ?? f.filesizeApprox));
    return size != null && size > 0 ? size : null;
};

const isAudioOnlyFormat = (f) => {
    if (!f) return false;
    if (f.vcodec === 'none') return true;
    if (f.acodec && f.acodec !== 'none' && !formatHeight(f)) return true;
    return false;
};

/* Turn bridge.downloads.info(url) output into picker options:
 * «أفضل جودة» first (sized as the tallest format), then one option per
 * height, tallest first, deduped — when several formats share a height
 * the largest size wins, and a video-only format's size includes the
 * best audio track it will be merged with. Accepts yt-dlp-shaped
 * { formats: [...] } and simplified { qualities: [{height,size}] }.
 * Returns [] when nothing usable is present (caller falls back to
 * QUALITY_OPTIONS). Sizes are null when the source does not report them. */
export function qualityOptionsFromInfo(info) {
    if (!info || typeof info !== 'object') return [];
    /* The service already dedupes via selectFormats and attaches
     * qualityOptions: [{ quality: 'best'|'720', label, height, size }].
     * Prefer it verbatim; a lone height-less 'best' means the source
     * reported no formats, so fall through to the raw shapes / []. */
    const prepared = asArray(info.qualityOptions).filter((o) => o && typeof o === 'object');
    if (prepared.some((o) => asFinite(o.height) > 0)) {
        return prepared.map((o) => {
            const height = asFinite(o.height);
            const isBest = o.quality === 'best' || o.value === 'best';
            return {
                value: isBest ? 'best' : (height || o.quality),
                height: height || null,
                label: isBest ? 'أفضل جودة متاحة' : (o.label || `${height}p`),
                hint: isBest && height ? `حتى ${height}p` : o.hint,
                size: formatSize(o),
                exact: true,
            };
        });
    }
    const formats = asArray(info.formats).length ? asArray(info.formats) : asArray(info.qualities);
    if (!formats.length) return [];

    const bestAudioSize = formats
        .filter(isAudioOnlyFormat)
        .reduce((max, f) => Math.max(max, formatSize(f) || 0), 0);

    const byHeight = new Map();
    for (const f of formats) {
        if (!f || typeof f !== 'object' || isAudioOnlyFormat(f)) continue;
        const height = formatHeight(f);
        if (!height) continue;
        let size = formatSize(f);
        if (size != null && f.acodec === 'none' && bestAudioSize > 0) size += bestAudioSize;
        const prev = byHeight.get(height);
        if (!prev || (size || 0) > (prev.size || 0)) {
            byHeight.set(height, { value: height, height, label: `${height}p`, size, exact: true });
        }
    }
    if (!byHeight.size) return [];

    const heights = [...byHeight.values()].sort((a, b) => b.height - a.height);
    const tallest = heights[0];
    return [
        {
            value: 'best',
            height: tallest.height,
            label: 'أفضل جودة متاحة',
            hint: `حتى ${tallest.height}p`,
            size: tallest.size,
            exact: true,
        },
        ...heights,
    ];
}

/* ---------------- enqueue items ---------------- */

/* Models → bridge.downloads.enqueue(items, opts) items. Non-downloadable
 * lessons (telegram / no URL) and duplicate keys are dropped here too, so
 * the queue can never receive them even if a caller forgets to filter. */
export function buildEnqueueItems(models, context = {}) {
    const seen = new Set();
    const items = [];
    for (const model of asArray(models)) {
        if (!isDownloadable(model).ok) continue;
        const key = asText(model.key) || lessonUrl(model);
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
            key,
            title: asText(model.title) || 'درس بلا عنوان',
            thumbnail: model.thumbnail || null,
            source: asText(model.source || 'youtube').toLowerCase() || 'youtube',
            url: lessonUrl(model),
            courseTitle: asText(model.courseTitle || context.courseTitle) || null,
            personName: asText(model.personName || context.personName) || null,
        });
    }
    return items;
}

/* ---------------- local index ---------------- */

const normalizeEntry = (entry) => {
    if (!entry) return null;
    if (typeof entry === 'string') {
        return entry ? { file: entry, quality: null, mode: null, size: null, downloadedAt: null } : null;
    }
    if (typeof entry !== 'object') return null;
    const file = entry.file || entry.path || entry.localFile || null;
    if (!file) return null;
    return {
        file,
        quality: entry.quality ?? null,
        mode: entry.mode || null,
        size: asFinite(entry.size),
        downloadedAt: entry.downloadedAt ?? null,
    };
};

/* The downloaded-file entry for one lesson, or null when it is online-only. */
export function localEntryFor(index, model) {
    if (!index || typeof index !== 'object' || !model) return null;
    return normalizeEntry(index[model.key]);
}

/* Merge a downloads snapshot into a local index (new object; inputs are
 * never mutated). Accepts the full snapshot { index, jobs } or a bare
 * jobs array. Snapshot index entries win over the base index; done jobs
 * with a file fill any remaining gaps, so a lesson flips to local-first
 * playback as soon as its job completes. */
export function mergeSnapshotIndex(index, snapshot) {
    const out = {};
    if (index && typeof index === 'object') {
        for (const [key, entry] of Object.entries(index)) {
            const normalized = normalizeEntry(entry);
            if (normalized) out[key] = normalized;
        }
    }
    const snap = Array.isArray(snapshot) ? { jobs: snapshot } : snapshot || {};
    if (snap.index && typeof snap.index === 'object') {
        for (const [key, entry] of Object.entries(snap.index)) {
            const normalized = normalizeEntry(entry);
            if (normalized) out[key] = normalized;
        }
    }
    for (const job of asArray(snap.jobs)) {
        if (!job || job.state !== 'done' || !job.key || !job.file) continue;
        if (!out[job.key]) {
            out[job.key] = {
                file: job.file,
                quality: job.quality ?? null,
                mode: job.mode || null,
                size: asFinite(job.size),
                downloadedAt: job.createdAt ?? null,
            };
        }
    }
    return out;
}

/* ---------------- local playback ---------------- */

const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'm4v'];
const AUDIO_EXTS = ['mp3', 'm4a', 'opus', 'ogg', 'oga', 'wav', 'flac', 'aac'];
/* Containers Chromium cannot be trusted to play inline — the player
 * offers the external player instead of a black rectangle. */
const EXTERNAL_EXTS = ['mkv', 'avi', 'wmv', 'flv', 'ts', 'm2ts'];

export const fileExtension = (file) => {
    const clean = asText(file).split(/[?#]/)[0];
    const match = clean.match(/\.([A-Za-z0-9]+)$/);
    return match ? match[1].toLowerCase() : '';
};

/* 'video' | 'audio' | 'external' — extension decides; mode is only a
 * hint for extension-less files. */
export function mediaKindFor(file, mode) {
    const ext = fileExtension(file);
    if (VIDEO_EXTS.includes(ext)) return 'video';
    if (AUDIO_EXTS.includes(ext)) return 'audio';
    if (EXTERNAL_EXTS.includes(ext)) return 'external';
    return mode === 'audio' ? 'audio' : 'video';
}

/* Absolute path → file:// URL with every segment percent-encoded, so
 * Arabic titles, spaces, # and % in folder/file names survive. Handles
 * POSIX paths, Windows drive paths (C:\…) and UNC shares (\\host\…). */
export function fileUrlFor(file) {
    /* Served by the Electron rukn://local-media protocol handler (media
     * extensions only) — file:// is blocked from a rukn:// page. */
    const raw = asText(file).trim();
    if (!raw) return '';
    if (/^rukn:\/\/local-media\//i.test(raw)) return raw;
    const encodePath = (p) => p.split('/').map((seg) => encodeURIComponent(seg)).join('/');
    const posix = raw.replace(/\\/g, '/').replace(/^file:\/\//i, '');
    if (/^[A-Za-z]:\//.test(posix)) return `rukn://local-media/${posix.slice(0, 2)}${encodePath(posix.slice(2))}`;
    const abs = '/' + posix.replace(/^\/+/, '');
    return `rukn://local-media${encodePath(abs)}`;
}
