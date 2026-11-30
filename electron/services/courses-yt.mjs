/* Rukn 1.1.13 — pure yt-dlp helpers (premium downloads).
 *
 * Node-only, no Electron: plain `node --test` can import this module.
 * courses.service.mjs imports these and adds the Electron paths; the
 * download manager (courses-downloads.mjs) and diagnostics
 * (courses-diagnostics.mjs) build on them.
 *
 * Harvest notes (Tuneget + Seal + Open Video Downloader + yt-dlp):
 * - android player client first, default retry (1.1.12, NEVER regress),
 *   then cookies as the third fallback (Tuneget/Seal/OVD all do this).
 * - concurrent fragments, socket timeout, extractor retries, retry
 *   sleep, skip-unavailable-fragments (yt-dlp native, Seal uses
 *   concurrent fragments + aria2c; aria2c itself is skipped — it needs
 *   a second binary, and --concurrent-fragments gives the same speed
 *   win natively).
 * - subtitles: ar/en, auto-subs, skip machine-translated subs (Seal).
 * - audio format choice (Seal: mp3/m4a/opus), embed metadata/chapters/
 *   thumbnail (Tuneget/Seal/OVD), rate limit (Tuneget/Seal).
 * - custom extra args (Seal "custom command templates", power users).
 * Skipped deliberately: SponsorBlock (lectures have no sponsor
 * segments; cutting risks real content), aria2c binary, video
 * passwords/basic auth (public lectures), custom output templates
 * (the `{videoId}.%(ext)s` name is load-bearing for localFileFor),
 * proxy, max file size, split-chapters (lectures aren't chaptered),
 * --write-info-json (extra files in the downloads dir), --no-check-
 * formats (keep the verified format-probing behaviour). */

import { execFile } from 'node:child_process';

export const VIDEO_QUALITIES = ['360', '480', '720', '1080'];
export const AUDIO_FORMATS = ['mp3', 'm4a', 'opus'];
export const COOKIE_BROWSERS = ['chrome', 'firefox', 'edge', 'brave'];
export const SUBTITLE_LANGS = ['ar', 'en'];

/* Rukn 1.1.12: `bv*+ba` everywhere — the old `b[height<=…]` could pick
 * a video-only DASH stream (silent video). `bv*+ba` always carries
 * audio (merged, or two URLs the player plays with a synced <audio>);
 * the trailing `/b` keeps a progressive single file when one exists. */
export function videoFormat(quality, audioOnly) {
    if (audioOnly) return 'bestaudio/best';
    const q = Number(quality) || 720;
    if (q <= 360) return 'bv*[height<=360]+ba/b[height<=360]/b';
    if (q <= 480) return 'bv*[height<=480]+ba/b[height<=480]/b';
    if (q <= 720) return 'bv*[height<=720]+ba/b[height<=720]/b';
    return 'bv*[height<=1080]+ba/b[height<=1080]/b';
}

/* Extra yt-dlp args per source. YouTube: android player client first
 * (avoids the web client's "Sign in to confirm you're not a bot"). */
export function extractorArgs(source) {
    if (source === 'youtube') return ['--extractor-args', 'youtube:player_client=android'];
    return [];
}

/* ---- cookies setting (opt-in only, see settings.service) ----
 * { mode: 'off' | 'chrome' | 'firefox' | 'edge' | 'brave' | 'file',
 *   file: '<path to cookies.txt>' } */
export function normalizeCookiesSetting(raw) {
    const mode = String((raw && raw.mode) || (typeof raw === 'string' ? raw : '') || 'off').toLowerCase();
    if (COOKIE_BROWSERS.includes(mode)) return { mode, file: '' };
    if (mode === 'file') {
        const file = String((raw && raw.file) || '').trim();
        return { mode: file ? 'file' : 'off', file };
    }
    return { mode: 'off', file: '' };
}

export function cookiesEnabled(cookies) {
    return normalizeCookiesSetting(cookies).mode !== 'off';
}

/* yt-dlp args that inject the user's logged-in YouTube session.
 * Empty when cookies are off (the default) or misconfigured. */
export function cookiesArgs(cookies) {
    const c = normalizeCookiesSetting(cookies);
    if (c.mode === 'file') return ['--cookies', c.file];
    if (COOKIE_BROWSERS.includes(c.mode)) return ['--cookies-from-browser', c.mode];
    return [];
}

/* ---- error classification (mirrors Tuneget's selftest._why) ---- */
const BOT_CHECK_RE = /sign in to confirm|not a bot|confirm you.?re not a bot|login required|confirm your age|po-token|account.*terminated/i;
const OFFLINE_RE = /offline|network|enotfound|econnrefused|econnreset|etimedout|timed out|timeout|dns|urlopen|resolve|no internet|name or service not known|network is unreachable/i;
const NOT_FOUND_RE = /private video|video unavailable|video.*removed|video.*deleted|this video.*not available|has been removed|no longer available|uploader.*not found/i;
const FFMPEG_RE = /ffmpeg/i;

/** Is this failure the YouTube bot-check / login wall? (The cookies
 * fallback only helps for these.) */
export function isBotCheckError(message) {
    return BOT_CHECK_RE.test(String(message || ''));
}

/** Is this failure a network/offline problem? (Auto-retry helps.) */
export function isOfflineError(message) {
    return OFFLINE_RE.test(String(message || ''));
}

/* Clean a raw yt-dlp error into one short line (Tuneget's clean()). */
export function cleanError(message) {
    return String(message || 'download failed')
        .replace(/\x1b\[[0-9;]*m/g, '')
        .replace(/^ERROR:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300) || 'download failed';
}

/** Classify a failure into a kind + a clear Arabic message + fix hint.
 * Never a dead end: every kind carries what to do next. */
export function diagnoseErrorMessage(message) {
    const m = cleanError(message);
    if (isOfflineError(m)) {
        return {
            kind: 'offline',
            title: 'لا يوجد اتصال بالإنترنت',
            hint: 'تحقق من الاتصال ثم أعد المحاولة — سيستأنف التنزيل من حيث توقف.',
        };
    }
    if (isBotCheckError(m)) {
        return {
            kind: 'bot-check',
            title: 'يوتيوب طلب تأكيد أنك لست روبوتًا',
            hint: 'فعّل «كوكيز يوتيوب» من إعدادات الدورات (يستخدم جلسة يوتيوب المسجلة في متصفحك، وتبقى على جهازك)، ثم أعد المحاولة.',
        };
    }
    if (NOT_FOUND_RE.test(m)) {
        return {
            kind: 'not-found',
            title: 'الفيديو خاص أو محذوف',
            hint: 'هذا الفيديو غير متاح على يوتيوب الآن — لا فائدة من إعادة المحاولة.',
        };
    }
    if (FFMPEG_RE.test(m)) {
        return {
            kind: 'ffmpeg',
            title: 'مشكلة في أداة تحويل الصوت (ffmpeg)',
            hint: 'ثبّت ffmpeg من مدير حزم نظامك، أو حمّل الحلقة فيديو بدل الصوت.',
        };
    }
    return {
        kind: 'unknown',
        title: 'تعذّر التنزيل',
        hint: m + ' — جرّب إعادة المحاولة، وإن تكرر جرّب جودة أقل أو الصوت فقط.',
    };
}

/* ---- ffmpeg presence (cached per process) ---- */
let ffmpegCache = null;

export function ffmpegAvailable() {
    if (ffmpegCache !== null) return Promise.resolve(ffmpegCache);
    return new Promise((resolve) => {
        execFile('ffmpeg', ['-version'], { timeout: 10000, windowsHide: true }, (err) => {
            ffmpegCache = !err;
            resolve(ffmpegCache);
        });
    });
}

/* Test-only: drop the cached ffmpeg probe result. */
export function _resetFfmpegCache() {
    ffmpegCache = null;
}

/* ---- shared robustness flags for every download attempt ----
 * (yt-dlp native; Tuneget sets retries=5/fragment_retries=5, Seal
 * sets concurrent fragments; --skip-unavailable-fragments means one
 * bad fragment never kills a whole lecture.) */
export function robustnessArgs() {
    return [
        '--retries', '5',
        '--fragment-retries', '5',
        '--retry-sleep', 'fragment:2',
        '--extractor-retries', '3',
        '--socket-timeout', '30',
        '--skip-unavailable-fragments',
        '--concurrent-fragments', '4',
    ];
}

/* Split a free-text "extra args" setting (Seal's custom command
 * templates, power users) into an argv array. Quotes group words. */
export function splitExtraArgs(text) {
    const out = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let m;
    for (const raw of String(text || '').matchAll(re)) {
        const v = raw[1] ?? raw[2] ?? raw[3];
        if (v) out.push(v);
    }
    return out;
}

/* ---- stream attempts: [android, default, cookies?] ----
 * Each attempt is { label, args }. The caller tries them in order
 * and only reaches the cookies attempt when the failure looks like a
 * bot-check/login wall AND cookies are enabled. */
export function buildStreamAttempts({ source, videoId, quality = '720', audioOnly = false, cookies = null } = {}) {
    const url = source === 'youtube'
        ? `https://www.youtube.com/watch?v=${videoId}`
        : source === 'soundcloud'
            ? `https://soundcloud.com/tracks/${videoId}`
            : null;
    if (!url) throw new Error('unknown source');
    const baseArgs = ['-f', videoFormat(quality, audioOnly), '--get-url', '--no-warnings', '--no-playlist'];
    const attempts = [];
    if (source === 'youtube') {
        attempts.push({ label: 'android', args: [...extractorArgs('youtube'), ...baseArgs, url] });
        attempts.push({ label: 'default', args: [...baseArgs, url] });
        if (cookiesEnabled(cookies)) {
            attempts.push({ label: 'cookies', args: [...cookiesArgs(cookies), ...baseArgs, url] });
        }
    } else {
        attempts.push({ label: 'default', args: [...baseArgs, url] });
    }
    return attempts;
}

/* ---- download attempts: [android, default, cookies?] ----
 * One full argv per attempt (same suffix, different prefix). The
 * suffix carries the format, embeds, robustness flags, rate limit,
 * subtitles and any power-user extra args. Returns { attempts, outTpl }. */
export function buildDownloadAttempts({
    source, videoId, quality = '720', audioOnly = false,
    audioFormat = 'mp3', subs = false, rateLimitKbps = 0,
    cookies = null, extraArgs = '', ffmpeg = false, outTpl,
} = {}) {
    const url = source === 'youtube'
        ? `https://www.youtube.com/watch?v=${videoId}`
        : source === 'soundcloud'
            ? `https://soundcloud.com/tracks/${videoId}`
            : null;
    if (!url) throw new Error('unknown source');
    const fmt = String(audioFormat || 'mp3').toLowerCase();
    const audioFmt = AUDIO_FORMATS.includes(fmt) ? fmt : 'mp3';
    const suffix = [];
    if (audioOnly) {
        if (ffmpeg) {
            suffix.push('-f', 'bestaudio/best', '--extract-audio', '--audio-format', audioFmt, '--audio-quality', '0',
                '--embed-metadata', '--embed-thumbnail');
        } else {
            // No ffmpeg: keep yt-dlp's best native audio (m4a/opus) — it
            // still plays in the app (1.1.10 behaviour).
            suffix.push('-f', 'bestaudio/best');
        }
    } else {
        suffix.push('-f', videoFormat(quality, false), '--remux-video', 'mp4');
        if (ffmpeg) suffix.push('--embed-metadata', '--embed-chapters', '--embed-thumbnail');
    }
    if (subs && ffmpeg) {
        // Arabic + English captions, embedded; machine-translated subs
        // are skipped (Seal does the same — they read badly).
        suffix.push('--write-subs', '--write-auto-subs', '--sub-langs', SUBTITLE_LANGS.join(','),
            '--embed-subs', '--extractor-args', 'youtube:skip=translated_subs');
    }
    const rl = Number(rateLimitKbps) || 0;
    if (rl > 0) suffix.push('--limit-rate', `${Math.round(rl)}K`);
    suffix.push(...robustnessArgs());
    suffix.push('--no-warnings', '--no-playlist', '--newline', '--continue', '-o', outTpl);
    suffix.push(...splitExtraArgs(extraArgs));
    suffix.push(url);

    const prefixes = [];
    if (source === 'youtube') {
        prefixes.push({ label: 'android', prefix: extractorArgs('youtube') });
        prefixes.push({ label: 'default', prefix: [] });
        if (cookiesEnabled(cookies)) {
            prefixes.push({ label: 'cookies', prefix: cookiesArgs(cookies) });
        }
    } else {
        prefixes.push({ label: 'default', prefix: [] });
    }
    return prefixes.map(({ label, prefix }) => ({ label, args: [...prefix, ...suffix] }));
}

/* ---- playlist parsing (Tuneget's analyze() shape) ----
 * Enriched beyond 1.1.12's flat list: playlist thumbnail + uploader
 * and a thumbnail per entry (falls back to the YouTube hqdefault
 * image), so the add-course flow shows a real preview. */
export function parseFlatPlaylist(jsonText) {
    const data = JSON.parse(jsonText);
    const thumbOf = (e) => {
        if (!e) return null;
        const thumbs = Array.isArray(e.thumbnails) ? e.thumbnails : [];
        const last = thumbs.length ? thumbs[thumbs.length - 1] : null;
        if (last && last.url) return String(last.url);
        if (e.thumbnail) return String(e.thumbnail);
        if (e.id && String(e.id).length === 11) return `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`;
        return null;
    };
    const videos = (data.entries || []).filter((e) => e && e.id && e.title).map((e) => ({
        videoId: String(e.id),
        title: String(e.title),
        duration: typeof e.duration === 'number' ? e.duration : null,
        thumbnail: thumbOf(e),
    }));
    return {
        playlistId: data.id ? String(data.id) : null,
        title: data.title ? String(data.title) : '',
        count: videos.length,
        thumbnail: thumbOf(data) || (videos[0] ? videos[0].thumbnail : null),
        uploader: data.uploader ? String(data.uploader) : (data.channel ? String(data.channel) : ''),
        videos,
    };
}
