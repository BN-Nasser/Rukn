/* Rukn 1.1.10 — Courses: playback + downloads via yt-dlp.
 *
 * NO videos are bundled or downloaded by default. Playback streams
 * inside the app through Rukn's own player (a plain <video>/<audio>
 * element fed by a stream URL yt-dlp extracts), so no YouTube ads
 * appear. A plain YouTube iframe embed is ONLY the fallback when
 * stream extraction fails, and the UI says so honestly (ads may
 * appear there). SoundCloud episodes use the official SoundCloud
 * widget embed; Telegram episodes use the t.me embed / open link.
 *
 * yt-dlp is NOT bundled (the Linux binary alone is ~41 MB). It is
 * fetched ONCE on first use from GitHub releases, into
 * USER_DATA_DIR/bin/ (yt-dlp / yt-dlp.exe), verified with --version
 * and cached (on disk, and in-memory for the session so later plays
 * skip the --version check). Downloads need ffmpeg only for mp3
 * conversion; without it, audio downloads keep yt-dlp's best native
 * format (m4a/opus), which still plays in the app.
 *
 * Rukn 1.1.12 — YouTube bot-check: the default `web` player client is
 * routinely answered with "Sign in to confirm you're not a bot"
 * (verified in the VM against فن الحياة ep.1: web fails, android
 * returns a playable googlevideo URL). Every YouTube call therefore
 * uses `--extractor-args youtube:player_client=android` first and
 * retries once with the default client.
 *
 * Rukn 1.1.13 — premium downloads (Tuneget port + Seal / Open Video
 * Downloader / yt-dlp harvest): cookies as a THIRD fallback (opt-in
 * only, after android → default both fail with a bot-check), a real
 * download manager (courses-downloads.mjs), enriched playlist
 * previews, diagnostics, concurrent fragments, socket timeout,
 * extractor retries, skip-unavailable-fragments, subtitle + metadata
 * + chapter + thumbnail embeds, audio format choice, rate limit and
 * power-user extra args. The android-first order NEVER changes.
 *
 * Pure helpers (URL parsing, format strings, embed URLs) live in
 * renderer/src/lib/courses.js; yt-dlp arg building / error
 * classification / playlist parsing lives in courses-yt.mjs (pure,
 * node-testable); this service only does process I/O. */

import fs from 'fs-extra';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import logger from '../core/logger.mjs';
import { USER_DATA_DIR } from '../core/paths.mjs';
import { isOnline } from './network.service.mjs';
import { httpDownload } from './books.service.mjs';
import {
    loadProgress as loadProgressFile,
    saveProgress as saveProgressFile,
    markWatched as markWatchedFile,
    unmarkWatched as unmarkWatchedFile,
    setWatched as setWatchedFile,
} from './courses-progress.mjs';
/* Rukn 1.1.13: pure yt-dlp helpers (node-testable, see courses-yt.mjs). */
import {
    buildStreamAttempts, buildDownloadAttempts, parseFlatPlaylist,
    isBotCheckError, ffmpegAvailable, diagnoseErrorMessage,
} from './courses-yt.mjs';

export const COURSES_DIR = path.join(USER_DATA_DIR, 'courses');
export const COURSES_BIN_DIR = path.join(COURSES_DIR, 'bin');
export const COURSES_DL_DIR = path.join(COURSES_DIR, 'downloads');
export const COURSES_USER_FILE = path.join(COURSES_DIR, 'courses-user.json');

const YTDLP_TAG = '2026.11.23';
const YTDLP_BASE = `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_TAG}`;
const YTDLP_TIMEOUT_MS = 5 * 60 * 1000;

export const VIDEO_QUALITIES = ['360', '480', '720', '1080'];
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

export function ytDlpBinaryPath() {
    return path.join(COURSES_BIN_DIR, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
}

export function ytDlpDownloadUrl() {
    if (process.platform === 'win32') return `${YTDLP_BASE}/yt-dlp.exe`;
    if (process.platform === 'darwin') return `${YTDLP_BASE}/yt-dlp_macos`;
    return `${YTDLP_BASE}/yt-dlp_linux`;
}

export function videoUrlFor(source, videoId) {
    if (source === 'youtube') return `https://www.youtube.com/watch?v=${videoId}`;
    if (source === 'soundcloud') return `https://soundcloud.com/tracks/${videoId}`;
    if (source === 'telegram') return `https://t.me/${videoId}`;
    return null;
}

function runExec(cmd, args, { timeoutMs = 60000 } = {}) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
            if (err) {
                const e = new Error((stderr || err.message || '').toString().trim().slice(0, 400) || 'yt-dlp failed');
                e.code = 'ytdlp-failed';
                return reject(e);
            }
            resolve(stdout.toString());
        });
    });
}

/* In-memory cache: once yt-dlp is verified in this session, later
 * plays skip the --version spawn entirely (faster, and no flakiness
 * from re-checking a binary that already works). */
let ytDlpReadyCache = false;

/* Sync check for the UI: is the binary already on disk? (Used by the
 * player so the "downloading yt-dlp for the first time" note only
 * shows when it is genuinely not cached yet.) */
export function isYtDlpCached() {
    try { return fs.existsSync(ytDlpBinaryPath()); } catch { return false; }
}

/* Fetch yt-dlp on first use, verify it runs, cache it. */
export async function ensureYtDlp(onProgress) {
    const bin = ytDlpBinaryPath();
    if (ytDlpReadyCache && fs.existsSync(bin)) return bin;
    if (fs.existsSync(bin)) {
        try {
            await runExec(bin, ['--version'], { timeoutMs: 20000 });
            ytDlpReadyCache = true;
            return bin;
        } catch {
            ytDlpReadyCache = false;
            try { fs.removeSync(bin); } catch {}
        }
    }
    if (!isOnline()) throw new Error('offline');
    fs.ensureDirSync(COURSES_BIN_DIR);
    const url = ytDlpDownloadUrl();
    logger.info('courses: downloading yt-dlp', { url });
    await httpDownload(url, bin, { onProgress, timeoutMs: YTDLP_TIMEOUT_MS });
    if (process.platform !== 'win32') {
        try { fs.chmodSync(bin, 0o755); } catch {}
    }
    await runExec(bin, ['--version'], { timeoutMs: 20000 });
    ytDlpReadyCache = true;
    return bin;
}

/* Rukn 1.1.13 — keep yt-dlp fresh (Seal + Open Video Downloader both
 * do this; an up-to-date extractor is the best bot-check defence).
 * checkYtDlpUpdate compares the cached binary's version with the
 * latest GitHub release; updateYtDlp re-downloads it in place. */
export function fetchLatestYtDlpTag() {
    return new Promise((resolve, reject) => {
        const req = https.get('https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest', {
            headers: { 'User-Agent': 'Rukn', Accept: 'application/vnd.github+json' },
            timeout: 15000,
        }, (res) => {
            let body = '';
            res.on('data', (c) => { body += c; });
            res.on('end', () => {
                try {
                    const tag = JSON.parse(body).tag_name;
                    if (!tag) throw new Error('no tag in release response');
                    resolve(String(tag));
                } catch (e) { reject(e); }
            });
        });
        req.on('timeout', () => { req.destroy(new Error('timeout')); });
        req.on('error', reject);
    });
}

export async function checkYtDlpUpdate() {
    let current = '';
    try {
        if (fs.existsSync(ytDlpBinaryPath())) {
            current = (await runExec(ytDlpBinaryPath(), ['--version'], { timeoutMs: 20000 })).trim();
        }
    } catch {}
    const latest = await fetchLatestYtDlpTag();
    return { current, latest, updateAvailable: Boolean(current) && current !== latest };
}

export async function updateYtDlp(onProgress) {
    if (!isOnline()) throw new Error('offline');
    const { latest } = await checkYtDlpUpdate();
    const asset = process.platform === 'win32' ? 'yt-dlp.exe'
        : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp_linux';
    const url = `https://github.com/yt-dlp/yt-dlp/releases/download/${latest}/${asset}`;
    const bin = ytDlpBinaryPath();
    fs.ensureDirSync(COURSES_BIN_DIR);
    logger.info('courses: updating yt-dlp', { url });
    await httpDownload(url, bin, { onProgress, timeoutMs: YTDLP_TIMEOUT_MS });
    if (process.platform !== 'win32') {
        try { fs.chmodSync(bin, 0o755); } catch {}
    }
    await runExec(bin, ['--version'], { timeoutMs: 20000 });
    ytDlpReadyCache = true;
    return { version: latest };
}

/* Verify a YouTube playlist link + every video in it (no API key).
 * Returns { playlistId, title, count, thumbnail, uploader, videos } —
 * throws with a clear message for dead / private / empty playlists.
 * Rukn 1.1.13: the shape is enriched (thumbnail + uploader + a
 * thumbnail per entry) so the add-course flow shows a real preview. */
export async function verifyPlaylist(url) {
    if (!isOnline()) throw new Error('offline');
    const m = String(url || '').match(/[?&]list=([A-Za-z0-9_-]{10,})/) || String(url || '').match(/^(PL[A-Za-z0-9_-]{10,}|UU[A-Za-z0-9_-]{10,}|RD[A-Za-z0-9_-]{10,})$/);
    const playlistId = m ? m[1] : null;
    if (!playlistId) throw new Error('invalid playlist link');
    const bin = await ensureYtDlp();
    const out = await runExec(bin, [...extractorArgs('youtube'), '--flat-playlist', '-J', '--no-warnings', '--no-playlist', `https://www.youtube.com/playlist?list=${playlistId}`], { timeoutMs: 180000 });
    const parsed = parseFlatPlaylist(out);
    if (!parsed.videos.length) throw new Error('empty playlist');
    return parsed;
}

/* Resolve a playable stream for one episode.
 * YouTube: yt-dlp --get-url with the quality format. Returns one URL
 * (progressive file / audio-only) or two (separate video+audio
 * streams, played with a synced <audio> element).
 * SoundCloud: yt-dlp --get-url bestaudio (real HLS URL, verified).
 * Telegram: no stream to extract — the caller uses the t.me embed.
 * Rukn 1.1.12: YouTube is tried with the android player client first
 * (the web client is bot-blocked: "Sign in to confirm you're not a
 * bot"), then retried once with the default client.
 * Rukn 1.1.13: a THIRD attempt with the user's YouTube cookies —
 * only when cookies are enabled AND the failure looks like a
 * bot-check/login wall. The android-first order never changes.
 * The thrown error carries `.kind` + `.arabic` (clear Arabic message)
 * so the player never shows a dead-end English dump. */
export async function resolveStream({ source, videoId, quality = '720', audioOnly = false, cookies = null }) {
    if (source === 'telegram') return { kind: 'embed', source, videoId };
    if (!isOnline()) {
        const e = new Error('offline');
        e.kind = 'offline';
        e.arabic = 'لا يوجد اتصال بالإنترنت';
        throw e;
    }
    const bin = await ensureYtDlp();
    const attempts = buildStreamAttempts({ source, videoId, quality, audioOnly, cookies });
    let lastErr = null;
    for (const { label, args } of attempts) {
        // The cookies attempt only helps for a bot-check/login wall.
        if (label === 'cookies' && lastErr && !isBotCheckError(lastErr.message)) continue;
        try {
            const out = await runExec(bin, args, { timeoutMs: 120000 });
            const urls = out.split('\n').map((s) => s.trim()).filter((s) => s.startsWith('http'));
            if (!urls.length) throw new Error('no stream found');
            return { kind: 'native', source, videoId, audioOnly, quality, urls, attempt: label };
        } catch (e) {
            lastErr = e;
            logger.warn('courses: stream extraction attempt failed', { source, videoId, attempt: label, error: String(e && e.message || e).slice(0, 200) });
        }
    }
    const err = lastErr || new Error('no stream found');
    const d = diagnoseErrorMessage(err.message);
    err.kind = d.kind;
    err.arabic = d.title;
    throw err;
}

/* Parse "1.23MiB/s" → bytes per second (for progress events). */
function parseSpeed(text) {
    if (!text) return 0;
    const m = String(text).match(/([\d.]+)\s*([KMG]iB)\/s/i);
    if (!m) return 0;
    const mult = { kib: 1024, mib: 1024 * 1024, gib: 1024 * 1024 * 1024 }[m[2].toLowerCase()] || 1;
    return Math.round(Number(m[1]) * mult);
}

/* One yt-dlp download with progress lines parsed from stdout.
 * Rukn 1.1.13: progress events carry percent + speed + ETA, a
 * heartbeat re-emits the last progress every 2s while yt-dlp works
 * (the bar never freezes), and `controller` lets the download
 * manager pause/cancel by killing the child (yt-dlp --continue
 * resumes the .part file later). A killed download rejects with
 * code 'cancelled' — never a silent success. */
function downloadWithProgress(bin, args, { onProgress, controller } = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(bin, args, { windowsHide: true });
        let stderr = '';
        let done = false;
        let last = null;
        const beat = setInterval(() => {
            if (last && onProgress && !done) onProgress({ ...last, heartbeat: true });
        }, 2000);
        const finish = (err) => {
            if (done) return; done = true;
            clearInterval(beat);
            if (err) return reject(err);
            resolve();
        };
        if (controller) {
            controller.kill = () => {
                controller.killed = true;
                try { child.kill('SIGTERM'); } catch {}
                setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 3000);
            };
        }
        child.stdout.on('data', (chunk) => {
            const text = chunk.toString();
            // [download]  45.2% of ~120.50MiB at 1.23MiB/s ETA 00:52
            const m = text.match(/\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?\s*([\d.]+[KMG]iB)(?:\s+at\s+([\d.]+[KMG]iB\/s))?(?:\s+ETA\s+(\d+):(\d+))?/);
            if (m && onProgress) {
                last = {
                    percent: Number(m[1]), size: m[2],
                    speed: parseSpeed(m[3]),
                    eta: m[4] !== undefined ? Number(m[4]) * 60 + Number(m[5]) : null,
                };
                onProgress({ ...last });
            } else if (/\[download\]\s+100%/.test(text) && onProgress) {
                // 100% but still running = post-processing (merge/embed).
                last = { percent: 100, processing: true };
                onProgress({ ...last });
            }
            const d = text.match(/\[download\]\s+Destination:\s+(.+)/);
            if (d && onProgress) onProgress({ file: path.basename(d[1].trim()) });
        });
        child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
        child.on('error', (e) => finish(e));
        child.on('close', (code) => {
            if (controller && controller.killed) {
                const e = new Error('cancelled');
                e.code = 'cancelled';
                return finish(e);
            }
            if (code === 0) finish(null);
            else {
                const e = new Error((stderr || `yt-dlp exited ${code}`).trim().slice(0, 400));
                e.code = 'download-failed';
                finish(e);
            }
        });
    });
}

function episodeDir(personId, courseId) {
    return path.join(COURSES_DL_DIR, personId, courseId);
}

export function localFileFor(personId, courseId, videoId) {
    const dir = episodeDir(personId, courseId);
    if (!fs.existsSync(dir)) return null;
    const files = fs.readdirSync(dir).filter((f) => f.startsWith(videoId + '.'));
    return files.length ? path.join(dir, files[0]) : null;
}

/* Download one episode. Video: chosen quality (mp4). Audio: chosen
 * format (mp3/m4a/opus) if ffmpeg exists, else best native audio.
 * Rukn 1.1.13: tries android → default → cookies (only on a bot-check
 * failure, only when enabled), with a short backoff between attempts;
 * partial files resume (--continue); embeds metadata/chapters/
 * thumbnail when ffmpeg exists; optional Arabic+English subtitles.
 * `controller` lets the download manager pause/cancel. The thrown
 * error carries `.kind` + `.arabic` (clear Arabic message). */
export async function downloadEpisode({
    personId, courseId, source, videoId, title,
    quality = '720', audioOnly = false, audioFormat = 'mp3',
    subs = false, rateLimitKbps = 0, cookies = null, extraArgs = '',
    onProgress, controller,
} = {}) {
    if (!isOnline()) {
        const e = new Error('offline');
        e.kind = 'offline';
        e.arabic = 'لا يوجد اتصال بالإنترنت';
        throw e;
    }
    const bin = await ensureYtDlp();
    const dir = episodeDir(personId, courseId);
    fs.ensureDirSync(dir);
    const url = videoUrlFor(source, videoId);
    if (!url) throw new Error('unknown source');
    const hasFfmpeg = await ffmpegAvailable();
    const outTpl = path.join(dir, `${videoId}.%(ext)s`);
    const attempts = buildDownloadAttempts({
        source, videoId, quality, audioOnly, audioFormat, subs,
        rateLimitKbps, cookies, extraArgs, ffmpeg: hasFfmpeg, outTpl,
    });
    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
        const { label, args } = attempts[i];
        if (label === 'cookies' && lastErr && !isBotCheckError(lastErr.message)) continue;
        if (controller && controller.killed) {
            const e = new Error('cancelled');
            e.code = 'cancelled';
            throw e;
        }
        try {
            await downloadWithProgress(bin, args, { onProgress, controller });
            return localFileFor(personId, courseId, videoId);
        } catch (e) {
            if (e.code === 'cancelled') throw e;
            lastErr = e;
            logger.warn('courses: download attempt failed', { source, videoId, attempt: label, error: String(e && e.message || e).slice(0, 200) });
            if (i < attempts.length - 1) await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
        }
    }
    const err = lastErr || new Error('no stream found');
    const d = diagnoseErrorMessage(err.message);
    err.kind = d.kind;
    err.arabic = d.title;
    throw err;
}

/* Scan the downloads dir → { '<personId>:<courseId>:<videoId>': { path, size } }. */
export function localState() {
    const state = {};
    if (!fs.existsSync(COURSES_DL_DIR)) return state;
    for (const personId of fs.readdirSync(COURSES_DL_DIR)) {
        const pDir = path.join(COURSES_DL_DIR, personId);
        if (!fs.statSync(pDir).isDirectory()) continue;
        for (const courseId of fs.readdirSync(pDir)) {
            const cDir = path.join(pDir, courseId);
            if (!fs.statSync(cDir).isDirectory()) continue;
            for (const f of fs.readdirSync(cDir)) {
                const m = f.match(/^(.+)\.([^.]+)$/);
                if (!m) continue;
                const full = path.join(cDir, f);
                try {
                    state[`${personId}:${courseId}:${m[1]}`] = { path: full, size: fs.statSync(full).size };
                } catch {}
            }
        }
    }
    return state;
}

export function storageUsedBytes() {
    let total = 0;
    const state = localState();
    for (const k of Object.keys(state)) total += state[k].size || 0;
    return total;
}

/* ---- Rukn 1.1.11: watched tracking ----
 * Stored in USER_DATA_DIR/courses/courses-progress.json:
 *   { watched: { "<personId>:<courseId>:<videoId>": <unix ms> } }
 * Local only, survives restarts. Pure file I/O lives in
 * courses-progress.mjs (node-testable); these wrappers only supply
 * the real user-data default path. `file` is injectable so tests can
 * use a temp path instead of the real user-data file. */
export const COURSES_PROGRESS_FILE = path.join(COURSES_DIR, 'courses-progress.json');

export function loadProgress(file = COURSES_PROGRESS_FILE) {
    return loadProgressFile(file);
}

export function saveProgress(data, file = COURSES_PROGRESS_FILE) {
    return saveProgressFile(data, file);
}

export function markWatched(key, file = COURSES_PROGRESS_FILE) {
    return markWatchedFile(key, file);
}

export function unmarkWatched(key, file = COURSES_PROGRESS_FILE) {
    return unmarkWatchedFile(key, file);
}

export function setWatched(key, watched, file = COURSES_PROGRESS_FILE) {
    return setWatchedFile(key, watched, file);
}

/* ---- user-added people / courses (overlay over the bundled catalog) ---- */
function emptyUserCatalog() {
    return { people: [] };
}

export function loadUserCatalog() {
    try {
        if (!fs.existsSync(COURSES_USER_FILE)) return emptyUserCatalog();
        const raw = JSON.parse(fs.readFileSync(COURSES_USER_FILE, 'utf8'));
        if (!raw || !Array.isArray(raw.people)) return emptyUserCatalog();
        return raw;
    } catch (e) {
        logger.warn('courses user catalog load failed', { error: String(e) });
        return emptyUserCatalog();
    }
}

export function saveUserCatalog(data) {
    fs.ensureDirSync(path.dirname(COURSES_USER_FILE));
    fs.writeFileSync(COURSES_USER_FILE, JSON.stringify(data, null, 1), 'utf8');
    return data;
}

export function addUserPerson({ name, title, bio, avatarUrl }) {
    if (!name || !String(name).trim()) throw new Error('name required');
    const data = loadUserCatalog();
    const id = 'user-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const person = {
        id,
        name: String(name).trim(),
        title: String(title || '').trim(),
        bio: String(bio || '').trim(),
        avatar: String(avatarUrl || '').trim(),
        custom: true,
        courses: [],
    };
    data.people.push(person);
    saveUserCatalog(data);
    return person;
}

export function addUserCourse(personId, verifiedPlaylist) {
    if (!verifiedPlaylist || !verifiedPlaylist.playlistId || !verifiedPlaylist.videos || !verifiedPlaylist.videos.length) {
        throw new Error('invalid playlist');
    }
    const data = loadUserCatalog();
    const person = data.people.find((p) => p.id === personId);
    if (!person) throw new Error('person not found');
    const courseId = 'c-' + verifiedPlaylist.playlistId.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
    if (person.courses.some((c) => c.id === courseId)) throw new Error('course already added');
    const course = {
        id: courseId,
        title: verifiedPlaylist.title || 'دورة بدون عنوان',
        source: 'youtube',
        playlistId: verifiedPlaylist.playlistId,
        custom: true,
        episodes: verifiedPlaylist.videos.map((v, i) => ({
            videoId: v.videoId,
            title: v.title,
            order: i + 1,
            duration: v.duration ?? null,
            source: 'youtube',
            thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        })),
    };
    person.courses.push(course);
    saveUserCatalog(data);
    return course;
}

/* The three bundled people also live in resources/data/courses.json
 * (loaded via data.service). A user-added course for a BUNDLED person
 * is stored in the user file under the same person id and merged in
 * the renderer (lib/courses.js mergeUserCourses). */
export function addUserCourseToBundledPerson(personId, verifiedPlaylist) {
    if (!verifiedPlaylist || !verifiedPlaylist.playlistId || !verifiedPlaylist.videos || !verifiedPlaylist.videos.length) {
        throw new Error('invalid playlist');
    }
    const data = loadUserCatalog();
    let person = data.people.find((p) => p.id === personId);
    if (!person) {
        person = { id: personId, name: '', custom: false, courses: [] };
        data.people.push(person);
    }
    const courseId = 'c-' + verifiedPlaylist.playlistId.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
    if (person.courses.some((c) => c.id === courseId)) throw new Error('course already added');
    const course = {
        id: courseId,
        title: verifiedPlaylist.title || 'دورة بدون عنوان',
        source: 'youtube',
        playlistId: verifiedPlaylist.playlistId,
        custom: true,
        episodes: verifiedPlaylist.videos.map((v, i) => ({
            videoId: v.videoId,
            title: v.title,
            order: i + 1,
            duration: v.duration ?? null,
            source: 'youtube',
            thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        })),
    };
    person.courses.push(course);
    saveUserCatalog(data);
    return course;
}
