/* Downloads core: pure helpers for the Tuneget engine integration.
 * No electron, no fs, no child processes — everything here is testable
 * in isolation and shared by the service, the IPC layer and (through
 * the snapshot shape) the renderer.
 *
 * Engine contract: tuneget-app/ENGINE.md in the Tuneget repo.
 *   tuneget info --json URL
 *   tuneget get URL -y --json-events [-q QUALITY] [-a -f AFMT -b KBPS]
 *           [-o FOLDER] [--format-id ID] [--again]
 * emitting one JSON object per line ({event: queued|job|finished, ...}).
 * Exit 0 = all downloaded, 2 = some failed, 1 = nothing queued. */

export const VIDEO_QUALITIES = ['best', '2160', '1440', '1080', '720', '480', '360', '240'];
export const AUDIO_FORMATS = ['mp3', 'm4a', 'opus', 'best'];
export const AUDIO_BITRATES = ['128', '192', '256', '320'];
export const JOB_STATES = ['queued', 'downloading', 'paused', 'done', 'error', 'cancelled'];
export const ACTIVE_STATES = ['queued', 'downloading', 'paused'];

/* '720', 720, '720p', '720P' → '720'; anything unknown → 'best'. */
export function normalizeQuality(q) {
    if (q == null) return 'best';
    const s = String(q).trim().toLowerCase().replace(/p$/, '');
    if (s === 'best' || s === 'max' || s === '') return 'best';
    return VIDEO_QUALITIES.includes(s) ? s : 'best';
}

/* 'mp3' | 'm4a' | 'opus' | 'best'; 'aac' is what m4a carries → 'm4a'.
 * Anything unknown → 'mp3' (plays everywhere, incl. the in-app player). */
export function normalizeAudioFormat(f) {
    const s = String(f == null ? '' : f).trim().toLowerCase().replace(/^\./, '');
    if (s === 'aac') return 'm4a';
    return AUDIO_FORMATS.includes(s) ? s : 'mp3';
}

export function normalizeBitrate(b) {
    const s = String(b == null ? '' : b).trim();
    return AUDIO_BITRATES.includes(s) ? s : '192';
}

export function normalizeMode(m) {
    return String(m || '').trim().toLowerCase() === 'audio' ? 'audio' : 'video';
}

/* argv for one engine `get` run (without the binary / argsPrefix).
 * job: { url, mode, quality, afmt, bitrate, formatId, again }.
 * opts: { folder } — the user-chosen output folder, if any. */
export function buildEngineArgs(job, { folder } = {}) {
    const j = job || {};
    const args = ['get', String(j.url || ''), '-y', '--json-events'];
    if (normalizeMode(j.mode) === 'audio') {
        args.push('-a', '-f', normalizeAudioFormat(j.afmt), '-b', normalizeBitrate(j.bitrate));
    } else if (j.formatId) {
        /* An explicit format wins over a quality cap. */
        args.push('--format-id', String(j.formatId));
    } else {
        args.push('-q', normalizeQuality(j.quality));
    }
    const out = folder || j.folder;
    if (out) args.push('-o', String(out));
    /* Rukn's own index is the source of truth for "already downloaded",
     * so the engine must not skip on its private history (e.g. after the
     * user deleted the file) — callers pass again:true for that. */
    if (j.again) args.push('--again');
    return args;
}

/* One stdout line → parsed event object, or null for blank/garbage
 * lines (the engine promises JSON-only stdout, but never trust it). */
export function parseEngineLine(line) {
    if (typeof line !== 'string') return null;
    const s = line.trim();
    if (!s || s[0] !== '{') return null;
    try {
        const obj = JSON.parse(s);
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
    } catch (_) {
        return null;
    }
}

/* Engine job state → Rukn job state. Unknown states return null so the
 * caller keeps whatever state it already has instead of guessing. */
export function mapEngineState(state) {
    const s = String(state || '').trim().toLowerCase();
    if (['queued', 'pending', 'waiting'].includes(s)) return 'queued';
    if (['downloading', 'running', 'active', 'processing', 'merging',
        'converting', 'postprocessing', 'extracting'].includes(s)) return 'downloading';
    if (s === 'paused') return 'paused';
    if (['done', 'finished', 'completed', 'complete', 'success'].includes(s)) return 'done';
    if (['error', 'failed', 'failure'].includes(s)) return 'error';
    if (['cancelled', 'canceled'].includes(s)) return 'cancelled';
    return null;
}

/* Raw engine/yt-dlp error → { code, message } with Arabic guidance the
 * user can actually act on. Order matters: specific causes first. */
export function arabicError(rawError) {
    const raw = String(rawError == null ? '' : rawError);
    const s = raw.toLowerCase();

    if (/ffmpeg|ffprobe/.test(s) && /(not found|missing|no such|not installed|enoent)/.test(s)) {
        return {
            code: 'ffmpeg-missing',
            message: 'أداة ffmpeg غير موجودة، وهي لازمة لدمج الصوت والصورة وتحويل الصيغ. ثبّتها ثم حاول مرة أخرى.',
        };
    }
    if (/enoent|spawn .*tuneget|engine.*(missing|not found)|tuneget.*not found/.test(s)) {
        return {
            code: 'engine-missing',
            message: 'محرك التحميل (Tuneget) غير متاح في هذه النسخة من التطبيق، فلا يمكن تحميل المحاضرات الآن.',
        };
    }
    if (/sign in to confirm|not a bot|captcha|confirm you.?re not|bot check|too many requests|http error 429|rate.?limit|cookies|login required|please log in|age.restrict|confirm your age/.test(s)) {
        return {
            code: 'bot-check',
            message: 'يوتيوب طلب التحقق من أنك لست روبوتًا. افتح المحاضرة في المتصفح وسجّل الدخول، أو حدّث ملف الكوكيز (cookies) ثم حاول مرة أخرى.',
        };
    }
    if (/private video|this video is private|members.only|join this channel|video is private|premium content/.test(s)) {
        return {
            code: 'private',
            message: 'هذه المحاضرة خاصة أو للمشتركين فقط، ولا يمكن تحميلها بدون صلاحية الوصول إليها.',
        };
    }
    if (/video unavailable|unavailable|removed|deleted|no longer available|copyright|blocked.*(country|region)|not available in your|geo|account.*terminated|this video has been/.test(s)) {
        return {
            code: 'unavailable',
            message: 'هذه المحاضرة لم تعد متاحة على المصدر (حُذفت أو حُجبت)، فلا يمكن تحميلها.',
        };
    }
    if (/no space left|disk full|enospc/.test(s)) {
        return {
            code: 'disk-full',
            message: 'لا توجد مساحة كافية على القرص. حرّر مساحة أو اختر مجلد تحميل آخر ثم حاول مرة أخرى.',
        };
    }
    if (/permission denied|eacces|eperm|read.only file/.test(s)) {
        return {
            code: 'permission',
            message: 'لا توجد صلاحية للكتابة في مجلد التحميل. اختر مجلدًا آخر ثم حاول مرة أخرى.',
        };
    }
    if (/unable to download webpage|connection|timed out|timeout|getaddrinfo|name resolution|network|econnreset|econnrefused|enotfound|temporary failure|http error 5\d\d|urlopen error|ssl|certificate/.test(s)) {
        return {
            code: 'network',
            message: 'حدثت مشكلة في الاتصال بالإنترنت أثناء التحميل. تحقق من الاتصال ثم حاول مرة أخرى، وسيُستكمل التحميل من حيث توقف.',
        };
    }
    return {
        code: 'generic',
        message: 'فشل التحميل لسبب غير متوقع. حاول مرة أخرى، وإذا تكرر الخطأ جرّب جودة أقل أو صوتًا فقط.',
    };
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/* 1536 → '1.5 KB'; unknown → '—'. */
export function formatBytes(n) {
    if (n == null || n === '') return '—';
    const v = Number(n);
    if (!Number.isFinite(v) || v < 0) return '—';
    if (v === 0) return '0 B';
    let value = v;
    let unit = 0;
    while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
        value /= 1024;
        unit++;
    }
    const text = unit === 0 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, '');
    return `${text} ${BYTE_UNITS[unit]}`;
}

/* Bytes/second → '1.5 MB/s'; unknown → '—'. */
export function formatSpeed(bytesPerSec) {
    if (bytesPerSec == null || bytesPerSec === '') return '—';
    const v = Number(bytesPerSec);
    if (!Number.isFinite(v) || v <= 0) return '—';
    return `${formatBytes(v)}/s`;
}

/* Seconds → '45 ث' | '3 د 20 ث' | '1 س 5 د'; unknown → '—'. */
export function formatEta(seconds) {
    if (seconds == null || seconds === '') return '—';
    const v = Number(seconds);
    if (!Number.isFinite(v) || v < 0) return '—';
    const total = Math.round(v);
    if (total < 60) return `${total} ث`;
    const minutes = Math.floor(total / 60);
    if (minutes < 60) {
        const rest = total % 60;
        return rest ? `${minutes} د ${rest} ث` : `${minutes} د`;
    }
    const hours = Math.floor(minutes / 60);
    const restMin = minutes % 60;
    return restMin ? `${hours} س ${restMin} د` : `${hours} س`;
}

/* Split `items` into what may be queued vs what is already known.
 * `existing` is an array of jobs (or index entries shaped like
 * { key, state }) — an active (queued/downloading/paused) or done key
 * blocks re-queueing; error/cancelled keys may be queued again.
 * Duplicates inside `items` itself are skipped too.
 * → { added: [item...], skipped: [{ key, reason, item }] }
 * reason: 'already-downloaded' | 'active' | 'duplicate'. */
export function dedupeJobs(existing, items) {
    const known = new Map();
    for (const job of Array.isArray(existing) ? existing : []) {
        if (!job || !job.key) continue;
        const state = mapEngineState(job.state) || job.state;
        if (state === 'done') known.set(job.key, 'already-downloaded');
        else if (ACTIVE_STATES.includes(state)) known.set(job.key, 'active');
    }
    const added = [];
    const skipped = [];
    const seen = new Set();
    for (const item of Array.isArray(items) ? items : []) {
        const key = item && item.key;
        if (key && seen.has(key)) {
            skipped.push({ key, reason: 'duplicate', item });
            continue;
        }
        if (key) seen.add(key);
        const reason = key ? known.get(key) : null;
        if (reason) skipped.push({ key, reason, item });
        else added.push(item);
    }
    return { added, skipped };
}

/* info.formats → quality picker options: 'best' first, then one entry
 * per height actually present (descending), size = largest size seen
 * at that height (video+audio merged estimate), null when unknown.
 * → [{ quality, label, height, size }] */
export function selectFormats(info) {
    const formats = info && Array.isArray(info.formats) ? info.formats : [];
    const byHeight = new Map();
    for (const f of formats) {
        const height = Number(f && f.height);
        if (!Number.isFinite(height) || height <= 0) continue;
        const size = Number(f.size);
        const prev = byHeight.get(height);
        byHeight.set(height, Math.max(prev || 0, Number.isFinite(size) && size > 0 ? size : 0));
    }
    const heights = [...byHeight.keys()].sort((a, b) => b - a);
    const options = [{
        quality: 'best',
        label: 'أفضل جودة',
        height: heights.length ? heights[0] : null,
        size: heights.length && byHeight.get(heights[0]) ? byHeight.get(heights[0]) : null,
    }];
    for (const height of heights) {
        options.push({
            quality: String(height),
            label: `${height}p`,
            height,
            size: byHeight.get(height) || null,
        });
    }
    return options;
}

const DIRECT_MEDIA_EXTS = new Set([
    'mp3', 'm4a', 'opus', 'ogg', 'oga', 'wav', 'flac', 'aac',
    'mp4', 'm4v', 'mkv', 'webm', 'mov',
]);

/* True for a direct http(s) link to a media file (query string ignored).
 * Such URLs still go through the engine's generic extractor — this is
 * only for mode/label decisions in the UI and service. */
export function isDirectMediaUrl(url) {
    try {
        const u = new URL(String(url || ''));
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
        const ext = u.pathname.split('.').pop().toLowerCase();
        return DIRECT_MEDIA_EXTS.has(ext);
    } catch (_) {
        return false;
    }
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/* A filesystem-safe file name (no directories): strips path separators
 * and Windows-illegal characters, collapses whitespace, caps length. */
export function sanitizeFileName(name) {
    let s = String(name == null ? '' : name)
        .replace(/[/\\?%*:|"<>]/g, ' ')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^\.+|\.+$/g, '')
        .trim();
    if (!s) return 'download';
    if (s.length > 180) s = s.slice(0, 180).trim();
    if (WINDOWS_RESERVED.test(s)) s += '_';
    return s;
}
