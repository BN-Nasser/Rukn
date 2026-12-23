/* Downloads service: course downloads through the Tuneget engine.
 *
 * Rukn reuses Tuneget's features, not the whole app: this service owns
 * the queue, the persisted job list and the local-file index, and runs
 * the `tuneget` sidecar CLI (one process at a time, so progress events
 * map to exactly one job):
 *   tuneget info --json URL
 *   tuneget get URL -y --json-events [-q Q | -a -f F -b B] [-o FOLDER] [--again]
 *
 * No electron import — every dependency is injected, so the whole
 * state machine is unit-testable with a fake spawn:
 *   new DownloadsService({
 *     dataDir,                    // downloads.json + tuneget-home live here
 *     getFolder, setFolder,       // user-chosen folder (settings-backed)
 *     engineResolver,             // () → { cmd, argsPrefix, ffmpegPath } | null
 *     spawnFn,                    // child_process.spawn-compatible
 *     emit,                       // (snapshot) on every change
 *     notify,                     // (title, body) on completion, optional
 *     fsImpl,                     // sync fs subset, optional (tests)
 *   })
 *
 * Persisted shape (dataDir/downloads.json, written tmp+rename):
 *   { jobs: [job...], index: { key: { key, file, quality, mode, afmt,
 *                                     size, downloadedAt, title } } }
 * `key` is the lesson key (`personId/courseId/videoId` from courses.js);
 * the renderer resolves local playback through index[key].file.
 *
 * Job: { id, key, title, thumbnail, source, url, courseTitle, personName,
 *        mode, quality, afmt, bitrate, state, pct, speed, eta, size,
 *        file, error, errorCode, createdAt, folder }
 * States: queued | downloading | paused | done | error | cancelled.
 * Pause kills the engine process; the .part file stays in the folder
 * and resume re-runs the same job — yt-dlp continues the partial. */

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import logger from '../core/logger.mjs';
import {
    ACTIVE_STATES,
    arabicError,
    buildEngineArgs,
    dedupeJobs,
    isDirectMediaUrl,
    mapEngineState,
    normalizeAudioFormat,
    normalizeBitrate,
    normalizeMode,
    normalizeQuality,
    parseEngineLine,
    selectFormats,
} from './downloads-core.mjs';

const TELEGRAM_MESSAGE = 'محاضرات تيليجرام لا يمكن تحميلها من داخل رُكن؛ افتحها في تيليجرام وحمّلها من هناك.';
const INVALID_URL_MESSAGE = 'رابط هذه المحاضرة غير صالح للتحميل.';
const ENGINE_MISSING_MESSAGE = arabicError('tuneget not found').message;
const SKIPPED_MESSAGES = {
    'already-downloaded': 'هذه المحاضرة محمّلة بالفعل على الجهاز.',
    active: 'هذه المحاضرة موجودة بالفعل في قائمة التحميل.',
    duplicate: 'هذه المحاضرة مكررة في نفس الطلب.',
};

function isTelegramItem(item) {
    if (String(item.source || '').toLowerCase() === 'telegram') return true;
    try {
        const host = new URL(String(item.url || '')).hostname.toLowerCase();
        return host === 't.me' || host === 'telegram.me' || host === 'telegram.org';
    } catch (_) {
        return false;
    }
}

function isHttpUrl(url) {
    try {
        const u = new URL(String(url || ''));
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (_) {
        return false;
    }
}

class DownloadsService {
    constructor({ dataDir, getFolder, setFolder, engineResolver, spawnFn, emit, notify, fsImpl } = {}) {
        if (!dataDir) throw new Error('DownloadsService: dataDir is required');
        this.dataDir = dataDir;
        this.file = path.join(dataDir, 'downloads.json');
        this.getFolder = typeof getFolder === 'function' ? getFolder : null;
        this.setFolder = typeof setFolder === 'function' ? setFolder : null;
        this.engineResolver = typeof engineResolver === 'function' ? engineResolver : () => null;
        this.spawnFn = typeof spawnFn === 'function' ? spawnFn : spawn;
        this.emitFn = typeof emit === 'function' ? emit : null;
        this.notify = typeof notify === 'function' ? notify : null;
        this.fs = fsImpl || fs;

        this.jobs = [];
        this.index = {};
        this.folder = null;
        try { this.folder = (this.getFolder && this.getFolder()) || null; } catch (_) { /* settings not ready */ }
        this.active = null; /* { jobId, child, stop: null|'pause'|'cancel'|'remove', ... } */
        this._saveTimer = null;
        this._initialized = false;
    }

    /* The IPC layer wires renderer push here after construction. */
    setEmitter(fn) { this.emitFn = typeof fn === 'function' ? fn : null; }
    setOnChange(fn) { this.setEmitter(fn); }

    /* Load persisted state. A job that was downloading when the app
     * closed becomes paused (its .part is still on disk); index entries
     * whose file vanished are dropped so the lesson can re-download.
     * Queued jobs resume automatically. */
    async init() {
        let saved = null;
        try {
            saved = JSON.parse(this.fs.readFileSync(this.file, 'utf8'));
        } catch (_) { /* first run / corrupt → start empty */ }
        const jobs = saved && Array.isArray(saved.jobs) ? saved.jobs : [];
        this.jobs = jobs.filter((j) => j && j.id && j.key).map((j) => this._normalizeJob(j));
        for (const job of this.jobs) {
            if (job.state === 'downloading') {
                job.state = 'paused';
                job.speed = null;
                job.eta = null;
            }
        }
        const index = saved && saved.index && typeof saved.index === 'object' ? saved.index : {};
        this.index = {};
        for (const [key, entry] of Object.entries(index)) {
            if (entry && entry.file && this._fileExists(entry.file)) {
                this.index[key] = { ...entry, key };
            }
        }
        if (!this.folder && this.getFolder) {
            try { this.folder = this.getFolder() || null; } catch (_) { /* ignore */ }
        }
        this._initialized = true;
        this._save();
        this._emit();
        this._pump();
        return this.snapshot();
    }

    snapshot() {
        let bytes = 0;
        for (const entry of Object.values(this.index)) {
            const size = Number(entry.size);
            if (Number.isFinite(size) && size > 0) { bytes += size; continue; }
            try { bytes += this.fs.statSync(entry.file).size || 0; } catch (_) { /* vanished */ }
        }
        return {
            jobs: this.jobs.map((j) => ({ ...j })),
            index: Object.fromEntries(Object.entries(this.index).map(([k, v]) => [k, { ...v }])),
            folder: this.folder,
            usage: { bytes, count: Object.keys(this.index).length },
            engine: { available: Boolean(this._engine()) },
        };
    }

    /* Formats/chapters preview for one URL via `tuneget info --json`.
     * Resolves the engine payload plus `qualityOptions` (selectFormats).
     * Rejects with an Arabic message (err.code set) on any failure. */
    async info(url) {
        const engine = this._engine();
        if (!engine) throw this._error('engine-missing', ENGINE_MISSING_MESSAGE);
        if (!isHttpUrl(url)) throw this._error('invalid-url', INVALID_URL_MESSAGE);
        const { stdout, stderr, code } = await this._capture(engine, ['info', '--json', String(url)]);
        let parsed = null;
        try { parsed = JSON.parse(stdout.trim()); } catch (_) { /* try last line below */ }
        if (!parsed) {
            for (const line of stdout.split('\n').reverse()) {
                parsed = parseEngineLine(line);
                if (parsed) break;
            }
        }
        if (!parsed || code !== 0) {
            const { code: errCode, message } = arabicError(stderr || stdout || `exit ${code}`);
            throw this._error(errCode, message);
        }
        return { ...parsed, qualityOptions: selectFormats(parsed) };
    }

    /* Queue lessons for download.
     * items: [{ key, title, thumbnail, source, url, courseTitle,
     *           personName, mode?, quality?, afmt?, bitrate? }]
     * opts:  { mode, quality, afmt, bitrate, folder, again }
     * → { added: [job...],
     *     skipped:  [{ key, reason, message }],   // already here / active
     *     rejected: [{ key, code, reason }] }     // telegram / bad url / no engine
     * `reason` in rejected is the Arabic user-facing message. */
    enqueue(items, opts = {}) {
        const list = (Array.isArray(items) ? items : [items]).filter(Boolean);
        const added = [];
        const skipped = [];
        const rejected = [];
        const candidates = [];

        for (const raw of list) {
            const item = { ...raw, key: raw.key || raw.url || '' };
            if (isTelegramItem(item)) {
                rejected.push({ key: item.key, code: 'telegram', reason: TELEGRAM_MESSAGE });
            } else if (!isHttpUrl(item.url)) {
                rejected.push({ key: item.key, code: 'invalid-url', reason: INVALID_URL_MESSAGE });
            } else {
                candidates.push(item);
            }
        }

        if (candidates.length && !this._engine()) {
            for (const item of candidates) {
                rejected.push({ key: item.key, code: 'engine-missing', reason: ENGINE_MISSING_MESSAGE });
            }
            return { added, skipped, rejected };
        }

        /* Dedupe against live reality: index entries whose file still
         * exists, plus active jobs. A done job whose file was deleted
         * must not block a fresh download. */
        const existing = [
            ...this.jobs.filter((j) => ACTIVE_STATES.includes(j.state)),
            ...Object.values(this.index)
                .filter((e) => this._fileExists(e.file))
                .map((e) => ({ key: e.key, state: 'done' })),
        ];
        const { added: toAdd, skipped: dupes } = dedupeJobs(existing, candidates);
        for (const dupe of dupes) {
            skipped.push({ key: dupe.key, reason: dupe.reason, message: SKIPPED_MESSAGES[dupe.reason] || '' });
        }

        for (const item of toAdd) {
            const job = this._normalizeJob({
                id: randomUUID(),
                key: item.key,
                title: item.title || item.url,
                thumbnail: item.thumbnail || null,
                source: item.source || (isDirectMediaUrl(item.url) ? 'direct' : 'youtube'),
                url: item.url,
                courseTitle: item.courseTitle || '',
                personName: item.personName || '',
                mode: normalizeMode(item.mode || opts.mode
                    || (isDirectMediaUrl(item.url) && /\.(mp3|m4a|opus|ogg|oga|wav|flac|aac)(\?|$)/i.test(item.url) ? 'audio' : 'video')),
                quality: normalizeQuality(item.quality || opts.quality),
                afmt: normalizeAudioFormat(item.afmt || opts.afmt),
                bitrate: normalizeBitrate(item.bitrate || opts.bitrate),
                formatId: item.formatId || opts.formatId || null,
                again: opts.again !== false,
                state: 'queued',
                pct: 0,
                createdAt: new Date().toISOString(),
                folder: opts.folder || this.folder || null,
            });
            this.jobs.push(job);
            added.push({ ...job });
        }

        if (added.length) {
            this._save();
            this._emit();
            this._pump();
        }
        return { added, skipped, rejected };
    }

    /* Pause: kill the engine process (the .part remains for resume).
     * A queued job simply stops being picked up. Returns the snapshot. */
    pause(id) {
        const job = this._job(id);
        if (!job) return this.snapshot();
        if (this.active && this.active.jobId === id) {
            this.active.stop = 'pause';
            job.state = 'paused';
            job.speed = null;
            job.eta = null;
            this._kill(this.active.child);
        } else if (job.state === 'queued' || job.state === 'downloading') {
            job.state = 'paused';
            job.speed = null;
            job.eta = null;
        }
        this._save();
        this._emit();
        return this.snapshot();
    }

    /* Resume a paused job (re-runs the engine; yt-dlp continues .part). */
    resume(id) {
        const job = this._job(id);
        if (job && ['paused', 'error', 'cancelled'].includes(job.state)) {
            job.state = 'queued';
            job.error = null;
            job.errorCode = null;
            this._save();
            this._emit();
            this._pump();
        }
        return this.snapshot();
    }

    cancel(id) {
        const job = this._job(id);
        if (!job) return this.snapshot();
        if (this.active && this.active.jobId === id) {
            this.active.stop = 'cancel';
            this._kill(this.active.child);
        }
        if (job.state !== 'done') {
            job.state = 'cancelled';
            job.speed = null;
            job.eta = null;
        }
        this._save();
        this._emit();
        return this.snapshot();
    }

    /* Retry a failed/cancelled/paused job from the queue. */
    retry(id) {
        return this.resume(id);
    }

    /* Remove a job and its index entry; optionally delete the file. */
    remove(id, { deleteFile = false } = {}) {
        const job = this._job(id);
        if (!job) return this.snapshot();
        if (this.active && this.active.jobId === id) {
            this.active.stop = 'remove';
            this._kill(this.active.child);
        }
        const entry = this.index[job.key];
        const file = job.file || (entry && entry.file) || null;
        this.jobs = this.jobs.filter((j) => j.id !== id);
        delete this.index[job.key];
        if (deleteFile && file) {
            try { this.fs.unlinkSync(file); } catch (_) { /* already gone */ }
        }
        this._save();
        this._emit();
        return this.snapshot();
    }

    /* Drop done/error/cancelled jobs from the list (index untouched,
     * so downloaded lessons stay playable). */
    clearFinished() {
        this.jobs = this.jobs.filter((j) => ACTIVE_STATES.includes(j.state));
        this._save();
        this._emit();
        return this.snapshot();
    }

    setFolderPath(folderPath) {
        this.folder = folderPath || null;
        if (this.setFolder) {
            try { this.setFolder(this.folder); } catch (e) {
                logger.warn('downloads: setFolder failed', { error: e.message });
            }
        }
        this._emit();
        return this.snapshot();
    }

    /* App shutdown: stop the engine, leave the job paused for next run. */
    shutdown() {
        if (this.active) {
            const job = this._job(this.active.jobId);
            this.active.stop = 'pause';
            if (job && job.state === 'downloading') job.state = 'paused';
            this._kill(this.active.child);
            this.active = null;
        }
        this._save();
    }

    /* ---- internals ---- */

    _job(id) {
        return this.jobs.find((j) => j.id === id) || null;
    }

    _normalizeJob(j) {
        return {
            id: j.id,
            key: j.key,
            title: j.title || '',
            thumbnail: j.thumbnail || null,
            source: j.source || 'youtube',
            url: j.url || '',
            courseTitle: j.courseTitle || '',
            personName: j.personName || '',
            mode: normalizeMode(j.mode),
            quality: normalizeQuality(j.quality),
            afmt: normalizeAudioFormat(j.afmt),
            bitrate: normalizeBitrate(j.bitrate),
            formatId: j.formatId || null,
            again: j.again !== false,
            state: ['queued', 'downloading', 'paused', 'done', 'error', 'cancelled'].includes(j.state)
                ? j.state : 'queued',
            pct: Number.isFinite(Number(j.pct)) ? Math.min(100, Math.max(0, Number(j.pct))) : 0,
            speed: Number.isFinite(Number(j.speed)) && j.speed != null ? Number(j.speed) : null,
            eta: Number.isFinite(Number(j.eta)) && j.eta != null ? Number(j.eta) : null,
            size: Number.isFinite(Number(j.size)) && j.size != null ? Number(j.size) : null,
            file: j.file || null,
            error: j.error || null,
            errorCode: j.errorCode || null,
            createdAt: j.createdAt || new Date().toISOString(),
            folder: j.folder || null,
        };
    }

    _engine() {
        try {
            const engine = this.engineResolver();
            if (!engine || !engine.cmd) return null;
            return {
                cmd: engine.cmd,
                argsPrefix: Array.isArray(engine.argsPrefix) ? engine.argsPrefix : [],
                ffmpegPath: engine.ffmpegPath || null,
            };
        } catch (_) {
            return null;
        }
    }

    _env(engine) {
        const env = { ...process.env, TUNEGET_HOME: path.join(this.dataDir, 'tuneget-home') };
        if (engine.ffmpegPath) {
            const base = path.basename(engine.ffmpegPath).toLowerCase();
            const dir = base.startsWith('ffmpeg') ? path.dirname(engine.ffmpegPath) : engine.ffmpegPath;
            env.PATH = dir + path.delimiter + (env.PATH || '');
        }
        return env;
    }

    _fileExists(file) {
        try { return Boolean(file) && this.fs.existsSync(file); } catch (_) { return false; }
    }

    _error(code, message) {
        const err = new Error(message);
        err.code = code;
        return err;
    }

    _emit() {
        if (!this.emitFn) return;
        try { this.emitFn(this.snapshot()); } catch (e) {
            logger.warn('downloads: emit failed', { error: e.message });
        }
    }

    _save() {
        if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
        try {
            this.fs.mkdirSync(this.dataDir, { recursive: true });
            const tmp = this.file + '.tmp';
            this.fs.writeFileSync(tmp, JSON.stringify({ jobs: this.jobs, index: this.index }, null, '\t'));
            this.fs.renameSync(tmp, this.file);
        } catch (e) {
            logger.error('downloads: failed to persist', { error: e.message });
        }
    }

    /* Progress ticks: persist at most every 2s (state transitions save
     * immediately through _save). */
    _saveSoon() {
        if (this._saveTimer) return;
        this._saveTimer = setTimeout(() => { this._saveTimer = null; this._save(); }, 2000);
        if (this._saveTimer.unref) this._saveTimer.unref();
    }

    _kill(child) {
        if (!child || typeof child.kill !== 'function') return;
        try { child.kill('SIGTERM'); } catch (_) { /* already dead */ }
        const timer = setTimeout(() => {
            try { child.kill('SIGKILL'); } catch (_) { /* already dead */ }
        }, 5000);
        if (timer.unref) timer.unref();
    }

    /* Run an engine command to completion, capturing stdout/stderr. */
    _capture(engine, args) {
        return new Promise((resolve) => {
            let child;
            try {
                child = this.spawnFn(engine.cmd, [...engine.argsPrefix, ...args], {
                    env: this._env(engine),
                    windowsHide: true,
                });
            } catch (e) {
                resolve({ stdout: '', stderr: e.message, code: 1 });
                return;
            }
            let stdout = '';
            let stderr = '';
            let settled = false;
            const done = (code) => {
                if (settled) return;
                settled = true;
                resolve({ stdout, stderr, code });
            };
            if (child.stdout) child.stdout.on('data', (d) => { stdout += d.toString(); });
            if (child.stderr) child.stderr.on('data', (d) => { stderr = (stderr + d.toString()).slice(-8192); });
            child.on('error', (e) => { stderr += e.message; done(1); });
            child.on('close', (code) => done(code == null ? 1 : code));
        });
    }

    /* Sequential queue: exactly one engine process at a time. */
    _pump() {
        if (this.active || !this._initialized) return;
        const job = this.jobs.find((j) => j.state === 'queued');
        if (!job) return;
        const engine = this._engine();
        if (!engine) return; /* stays queued; snapshot.engine says why */
        this._run(job, engine);
    }

    _run(job, engine) {
        const folder = job.folder || this.folder;
        if (folder) {
            try { this.fs.mkdirSync(folder, { recursive: true }); } catch (_) { /* engine will report */ }
        }
        let child;
        try {
            child = this.spawnFn(engine.cmd, [...engine.argsPrefix, ...buildEngineArgs(job, { folder })], {
                env: this._env(engine),
                windowsHide: true,
            });
        } catch (e) {
            this._fail(job, e.message);
            this._pump();
            return;
        }

        job.state = 'downloading';
        job.error = null;
        job.errorCode = null;
        job.speed = null;
        job.eta = null;
        const run = {
            jobId: job.id,
            child,
            stop: null,
            buffer: '',
            stderr: '',
            engineError: null,
            sawDone: false,
            settled: false,
        };
        this.active = run;
        this._save();
        this._emit();

        if (child.stdout) {
            child.stdout.on('data', (chunk) => {
                run.buffer += chunk.toString();
                let nl;
                while ((nl = run.buffer.indexOf('\n')) >= 0) {
                    const line = run.buffer.slice(0, nl);
                    run.buffer = run.buffer.slice(nl + 1);
                    const event = parseEngineLine(line);
                    if (event) this._onEngineEvent(job, run, event);
                }
            });
        }
        if (child.stderr) {
            child.stderr.on('data', (d) => { run.stderr = (run.stderr + d.toString()).slice(-8192); });
        }
        child.on('error', (e) => this._finishRun(job, run, { spawnError: e.message }));
        child.on('close', (code) => {
            if (run.buffer.trim()) {
                const event = parseEngineLine(run.buffer);
                if (event) this._onEngineEvent(job, run, event);
                run.buffer = '';
            }
            this._finishRun(job, run, { code });
        });
    }

    _onEngineEvent(job, run, event) {
        if (event.event === 'queued') {
            const errors = Array.isArray(event.errors) ? event.errors.filter(Boolean) : [];
            if (errors.length) run.engineError = String(errors[0]);
            return;
        }
        const engineJob = event.event === 'finished'
            ? (Array.isArray(event.jobs) ? event.jobs[0] : null)
            : event.event === 'job' ? event : null;
        if (!engineJob) return;

        if (engineJob.title && (!job.title || job.title === job.url)) job.title = String(engineJob.title);
        if (Number.isFinite(Number(engineJob.pct))) {
            job.pct = Math.min(100, Math.max(0, Number(engineJob.pct)));
        }
        if (engineJob.speed != null && Number.isFinite(Number(engineJob.speed))) job.speed = Number(engineJob.speed);
        if (engineJob.eta != null && Number.isFinite(Number(engineJob.eta))) job.eta = Number(engineJob.eta);
        if (engineJob.size != null && Number.isFinite(Number(engineJob.size))) job.size = Number(engineJob.size);
        if (engineJob.file) job.file = String(engineJob.file);
        if (engineJob.error) run.engineError = String(engineJob.error);

        const state = mapEngineState(engineJob.state);
        if (state === 'done') run.sawDone = true;
        if (state === 'error' && !run.engineError) run.engineError = 'download failed';
        this._saveSoon();
        this._emit();
    }

    _finishRun(job, run, { code = null, spawnError = null } = {}) {
        if (run.settled) return;
        run.settled = true;
        if (this.active === run) this.active = null;

        const stillThere = this._job(job.id) === job;
        if (stillThere && run.stop && job.state === 'queued') {
            /* Resumed/retried while the killed process was still
             * exiting — keep it queued; _pump below restarts it. */
        } else if (stillThere && run.stop === 'pause') {
            job.state = 'paused';
            job.speed = null;
            job.eta = null;
        } else if (stillThere && run.stop === 'cancel') {
            job.state = 'cancelled';
            job.speed = null;
            job.eta = null;
        } else if (stillThere && run.stop !== 'remove') {
            if ((run.sawDone || code === 0) && job.file && this._fileExists(job.file)) {
                this._complete(job);
            } else if (run.engineError || spawnError || run.stderr.trim()) {
                this._fail(job, run.engineError || spawnError || run.stderr);
            } else if (code === 0) {
                /* Engine claims success but produced no file we can see. */
                this._fail(job, 'engine finished without a file');
            } else {
                this._fail(job, `engine exited with code ${code}`);
            }
        }
        this._save();
        this._emit();
        this._pump();
    }

    _complete(job) {
        job.state = 'done';
        job.pct = 100;
        job.speed = null;
        job.eta = null;
        job.error = null;
        job.errorCode = null;
        let size = job.size;
        try { size = this.fs.statSync(job.file).size; } catch (_) { /* keep engine size */ }
        job.size = size;
        this.index[job.key] = {
            key: job.key,
            file: job.file,
            quality: job.quality,
            mode: job.mode,
            afmt: job.afmt,
            size,
            downloadedAt: new Date().toISOString(),
            title: job.title,
        };
        if (this.notify) {
            try { this.notify(job.title, job.file); } catch (_) { /* notification is best-effort */ }
        }
    }

    _fail(job, rawError) {
        const { code, message } = arabicError(rawError);
        job.state = 'error';
        job.error = message;
        job.errorCode = code;
        job.speed = null;
        job.eta = null;
        logger.warn('downloads: job failed', { key: job.key, code, raw: String(rawError).slice(0, 300) });
    }
}

export default DownloadsService;
