/* Rukn 1.1.13 — premium download manager (Tuneget port).
 *
 * Modelled on Tuneget's Job/Manager/Store (core.py), rewritten in JS
 * on Rukn's existing JSON-file state (same pattern as
 * courses-progress.json — no SQLite, no new runtime):
 *
 * - persistent queue: every mutation is written to disk, so the queue
 *   survives an app restart; unfinished jobs resume where they stopped
 *   (yt-dlp --continue picks up the .part file).
 * - 2 parallel workers (Tuneget uses 3; 2 is kinder to home networks
 *   and to YouTube rate limits when whole courses download).
 * - per-job progress % + speed + ETA, pause / resume / cancel / retry.
 * - skip-if-already-downloaded (Tuneget's skip_known, via the injected
 *   isDownloaded check — Rukn's localFileFor()).
 * - schedule-for-later (runAt): a job waits in 'scheduled' until its
 *   time, then joins the queue by itself.
 * - auto-retry with backoff for network errors only (15s, then 60s);
 *   bot-check / private-video failures stop at once with a clear
 *   Arabic message + a working retry button — never a dead end.
 * - a 2-second gap between jobs (yt-dlp's --sleep-interval idea, done
 *   at manager level so it works across separate yt-dlp runs) and a
 *   progress heartbeat every 2s while anything downloads, so the UI
 *   progress bar never freezes.
 *
 * Node-only, no Electron: the yt-dlp runner is injected by the IPC
 * layer (app.ipc.mjs), which wires the real courses.service
 * functions. Plain `node --test` can import this module with a fake
 * runner.
 *
 * NO-DELETE RULE: clearing finished jobs only removes queue entries —
 * downloaded FILES are never touched. */

import fs from 'node:fs';
import path from 'node:path';
import { cleanError, diagnoseErrorMessage } from './courses-yt.mjs';

export const JOB_STATES = ['queued', 'scheduled', 'downloading', 'processing', 'paused', 'done', 'error', 'cancelled'];
export const MAX_WORKERS = 2;
export const JOB_GAP_MS = 2000;
export const MAX_AUTO_RETRIES = 2;
export const AUTO_RETRY_DELAYS_MS = [15000, 60000];
export const HEARTBEAT_MS = 2000;

export function emptyDownloads() {
    return { version: 1, jobs: [], history: {} };
}

/** Normalize a downloads file loaded from disk — drops anything
 * malformed instead of crashing (old or hand-edited files). */
export function normalizeDownloads(raw) {
    const out = emptyDownloads();
    if (!raw || typeof raw !== 'object') return out;
    if (Array.isArray(raw.jobs)) {
        for (const j of raw.jobs) {
            if (!j || typeof j !== 'object' || typeof j.videoId !== 'string' || !j.videoId) continue;
            if (!JOB_STATES.includes(j.state)) continue;
            out.jobs.push({
                id: typeof j.id === 'string' ? j.id : makeJobId(),
                personId: String(j.personId || ''),
                courseId: String(j.courseId || ''),
                videoId: String(j.videoId),
                title: String(j.title || j.videoId),
                source: String(j.source || 'youtube'),
                quality: String(j.quality || '720'),
                audioOnly: j.audioOnly === true,
                group: typeof j.group === 'string' ? j.group : '',
                state: j.state,
                pct: Number.isFinite(Number(j.pct)) ? Math.min(100, Math.max(0, Number(j.pct))) : 0,
                speed: Number.isFinite(Number(j.speed)) ? Number(j.speed) : 0,
                eta: Number.isFinite(Number(j.eta)) ? Number(j.eta) : null,
                size: Number.isFinite(Number(j.size)) ? Number(j.size) : 0,
                error: typeof j.error === 'string' ? j.error : '',
                errorKind: typeof j.errorKind === 'string' ? j.errorKind : '',
                file: typeof j.file === 'string' ? j.file : '',
                attempts: Number.isFinite(Number(j.attempts)) ? Math.max(0, Math.floor(Number(j.attempts))) : 0,
                runAt: Number.isFinite(Number(j.runAt)) ? Number(j.runAt) : null,
                createdAt: Number.isFinite(Number(j.createdAt)) ? Number(j.createdAt) : Date.now(),
                updatedAt: Number.isFinite(Number(j.updatedAt)) ? Number(j.updatedAt) : Date.now(),
            });
        }
    }
    if (raw.history && typeof raw.history === 'object') {
        for (const [k, v] of Object.entries(raw.history)) {
            if (typeof k === 'string' && k && v && typeof v === 'object') out.history[k] = v;
        }
    }
    return out;
}

export function loadDownloads(file) {
    try {
        if (!file || !fs.existsSync(file)) return emptyDownloads();
        return normalizeDownloads(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch (_) {
        return emptyDownloads();
    }
}

export function saveDownloads(data, file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(normalizeDownloads(data), null, 1), 'utf8');
    return data;
}

export function makeJobId() {
    return 'dl-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Stable key for one episode: 'personId:courseId:videoId'. */
export function jobKey(job) {
    return `${job.personId}:${job.courseId}:${job.videoId}`;
}

export function createJob(spec) {
    const now = Date.now();
    const runAt = Number.isFinite(Number(spec.runAt)) && Number(spec.runAt) > 0 ? Number(spec.runAt) : null;
    return {
        id: makeJobId(),
        personId: String(spec.personId || ''),
        courseId: String(spec.courseId || ''),
        videoId: String(spec.videoId || ''),
        title: String(spec.title || spec.videoId || ''),
        source: String(spec.source || 'youtube'),
        quality: String(spec.quality || '720'),
        audioOnly: spec.audioOnly === true,
        group: typeof spec.group === 'string' ? spec.group : '',
        state: runAt && runAt > now ? 'scheduled' : 'queued',
        pct: 0, speed: 0, eta: null, size: 0,
        error: '', errorKind: '', file: '',
        attempts: 0, runAt,
        createdAt: now, updatedAt: now,
    };
}

/** Public snapshot shape for one job (what the renderer sees). */
export function jobView(job) {
    const d = diagnoseErrorMessage(job.error || '');
    return {
        id: job.id, personId: job.personId, courseId: job.courseId,
        videoId: job.videoId, title: job.title, source: job.source,
        quality: job.quality, audioOnly: job.audioOnly, group: job.group,
        state: job.state, pct: Math.round(job.pct * 10) / 10,
        speed: job.speed, eta: job.eta, size: job.size,
        error: job.error, errorKind: job.errorKind,
        errorTitle: job.error ? d.title : '',
        errorHint: job.error ? d.hint : '',
        file: job.file, attempts: job.attempts, runAt: job.runAt,
        createdAt: job.createdAt, updatedAt: job.updatedAt,
    };
}

export class DownloadManager {
    /**
     * @param {object} opts
     * @param {string} opts.stateFile - JSON file for the persistent queue
     * @param {function} opts.runner - (job, { onProgress, controller }) => Promise<filePath>
     * @param {function} [opts.isDownloaded] - (job) => filePath | null (skip-known)
     * @param {function} [opts.onEvent] - (snapshot) => void, called on every change
     * @param {number} [opts.maxWorkers] - parallel downloads (default 2)
     * @param {number} [opts.jobGapMs] - pause between jobs (default 2000)
     * @param {number[]} [opts.autoRetryDelaysMs] - backoff for network errors
     * @param {function} [opts.now] - () => ms (injectable for tests)
     * @param {function} [opts.setTimeoutFn] - injectable timers (tests)
     * @param {function} [opts.clearTimeoutFn]
     */
    constructor(opts = {}) {
        if (typeof opts.runner !== 'function') throw new Error('DownloadManager needs a runner');
        this.stateFile = opts.stateFile || null;
        this.runner = opts.runner;
        this.isDownloaded = typeof opts.isDownloaded === 'function' ? opts.isDownloaded : () => null;
        this.onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : () => {};
        this.maxWorkers = Math.max(1, Number(opts.maxWorkers) || MAX_WORKERS);
        this.jobGapMs = Number.isFinite(Number(opts.jobGapMs)) ? Number(opts.jobGapMs) : JOB_GAP_MS;
        this.autoRetryDelaysMs = Array.isArray(opts.autoRetryDelaysMs) ? opts.autoRetryDelaysMs : AUTO_RETRY_DELAYS_MS;
        this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
        this._setTimeout = typeof opts.setTimeoutFn === 'function' ? opts.setTimeoutFn : setTimeout;
        this._clearTimeout = typeof opts.clearTimeoutFn === 'function' ? opts.clearTimeoutFn : clearTimeout;
        this.data = this.stateFile ? loadDownloads(this.stateFile) : emptyDownloads();
        this._restore();
        this.running = 0;
        this._timers = new Set();
        this._started = false;
        this._heartbeat = null;
        this._lastGapAt = 0;
    }

    /* On start: jobs that were mid-download when the app closed go
     * back to the queue (their .part files let yt-dlp resume); due
     * scheduled jobs join the queue too. Paused jobs stay paused. */
    _restore() {
        let changed = false;
        for (const j of this.data.jobs) {
            if (j.state === 'downloading' || j.state === 'processing') {
                j.state = 'queued'; j.pct = 0; j.speed = 0; j.eta = null; changed = true;
            } else if (j.state === 'scheduled' && j.runAt && j.runAt <= this.now()) {
                j.state = 'queued'; changed = true;
            }
        }
        if (changed) this._persist();
    }

    start() {
        if (this._started) return;
        this._started = true;
        this._scheduler = this._setInterval(() => this._schedulerTick(), 1000);
        this._pump();
    }

    stop() {
        this._started = false;
        if (this._scheduler) { this._clearTimeout(this._scheduler); this._scheduler = null; }
        this._stopHeartbeat();
        for (const t of this._timers) this._clearTimeout(t);
        this._timers.clear();
        for (const j of this.data.jobs) {
            if (j.controller) { try { j.controller.kill(); } catch {} }
        }
    }

    /* setInterval via the injectable timer (tests fake it); the handle
     * is cleared with clearTimeout — works for both in Node. */
    _setInterval(fn, ms) {
        const tick = () => {
            if (!this._started) return;
            try { fn(); } catch {}
            this._scheduler = this._setTimeout(tick, ms);
            this._timers.add(this._scheduler);
        };
        const h = this._setTimeout(tick, ms);
        this._timers.add(h);
        return h;
    }

    _persist() {
        if (!this.stateFile) return;
        try { saveDownloads(this.data, this.stateFile); } catch {}
    }

    _emit() {
        this._updateHeartbeat();
        try { this.onEvent(this.snapshot()); } catch {}
    }

    _updateHeartbeat() {
        const active = this.data.jobs.some((j) => j.state === 'downloading' || j.state === 'processing');
        if (active && !this._heartbeat) {
            this._heartbeat = this._setInterval(() => this._emit(), HEARTBEAT_MS);
        } else if (!active && this._heartbeat) {
            this._stopHeartbeat();
        }
    }

    _stopHeartbeat() {
        if (this._heartbeat) { this._clearTimeout(this._heartbeat); this._heartbeat = null; }
    }

    _setState(job, state, patch = {}) {
        Object.assign(job, patch, { state, updatedAt: this.now() });
        this._persist();
        this._emit();
    }

    snapshot() {
        const jobs = this.data.jobs.map(jobView);
        const counts = { queued: 0, scheduled: 0, downloading: 0, processing: 0, paused: 0, done: 0, error: 0, cancelled: 0 };
        for (const j of jobs) counts[j.state] = (counts[j.state] || 0) + 1;
        return { jobs, counts, active: counts.downloading + counts.processing + counts.queued + counts.scheduled };
    }

    _find(id) {
        return this.data.jobs.find((j) => j.id === id) || null;
    }

    /** Queue one or more episodes. Already-downloaded ones are skipped
     * (Tuneget's skip_known); duplicates of a live job are skipped too.
     * Returns { added: [ids], skipped: [videoIds], errors: [] }. */
    enqueue(specs) {
        const list = Array.isArray(specs) ? specs : [specs];
        const out = { added: [], skipped: [], errors: [] };
        for (const spec of list) {
            try {
                if (!spec || !spec.videoId) { out.errors.push({ videoId: String(spec?.videoId || ''), error: 'missing videoId' }); continue; }
                const key = `${spec.personId || ''}:${spec.courseId || ''}:${spec.videoId}`;
                const live = this.data.jobs.find((j) => jobKey(j) === key
                    && ['queued', 'scheduled', 'downloading', 'processing', 'paused'].includes(j.state));
                if (live) { out.skipped.push(spec.videoId); continue; }
                const job = createJob(spec);
                const existing = this.isDownloaded(job);
                if (existing) {
                    job.state = 'done'; job.file = existing; job.pct = 100;
                    this.data.jobs.push(job);
                    this.data.history[key] = { title: job.title, file: existing, at: this.now() };
                    out.skipped.push(spec.videoId);
                    continue;
                }
                this.data.jobs.push(job);
                out.added.push(job.id);
            } catch (e) {
                out.errors.push({ videoId: String(spec?.videoId || ''), error: cleanError(e.message) });
            }
        }
        this._persist();
        this._emit();
        this._pump();
        return out;
    }

    pause(id) {
        const job = this._find(id);
        if (!job) return false;
        if (job.state === 'downloading' || job.state === 'processing') {
            if (job.controller) { try { job.controller.kill(); } catch {} }
            // The runner's rejection lands in _runJob and maps a killed
            // job to 'paused'; set it here too so the UI answers at once.
            this._setState(job, 'paused', { speed: 0, eta: null });
            return true;
        }
        if (job.state === 'queued' || job.state === 'scheduled') {
            this._setState(job, 'paused');
            return true;
        }
        return false;
    }

    resume(id) {
        const job = this._find(id);
        if (!job || job.state !== 'paused') return false;
        job.controller = null;
        this._setState(job, job.runAt && job.runAt > this.now() ? 'scheduled' : 'queued', { speed: 0, eta: null });
        this._pump();
        return true;
    }

    cancel(id) {
        const job = this._find(id);
        if (!job) return false;
        if (job.state === 'downloading' || job.state === 'processing') {
            if (job.controller) { try { job.controller.kill(); } catch {} }
            this._setState(job, 'cancelled', { speed: 0, eta: null });
            return true;
        }
        if (['queued', 'scheduled', 'paused', 'error'].includes(job.state)) {
            this._setState(job, 'cancelled');
            return true;
        }
        return false;
    }

    retry(id) {
        const job = this._find(id);
        if (!job || !['error', 'cancelled'].includes(job.state)) return false;
        job.controller = null;
        this._setState(job, 'queued', { pct: 0, speed: 0, eta: null, error: '', errorKind: '', attempts: 0, runAt: null });
        this._pump();
        return true;
    }

    /** Drop finished entries (done / cancelled / error) from the queue
     * view. Downloaded FILES are never touched (no-delete rule). */
    clearFinished() {
        const before = this.data.jobs.length;
        this.data.jobs = this.data.jobs.filter((j) => ['queued', 'scheduled', 'downloading', 'processing', 'paused'].includes(j.state));
        if (this.data.jobs.length !== before) { this._persist(); this._emit(); }
        return before - this.data.jobs.length;
    }

    _schedulerTick() {
        if (!this._started) return;
        let due = false;
        for (const j of this.data.jobs) {
            if (j.state === 'scheduled' && j.runAt && j.runAt <= this.now()) {
                j.state = 'queued'; j.updatedAt = this.now(); due = true;
            }
        }
        if (due) { this._persist(); this._emit(); }
        this._pump();
    }

    _pump() {
        if (!this._started) return;
        while (this.running < this.maxWorkers) {
            const next = this.data.jobs.find((j) => j.state === 'queued');
            if (!next) return;
            const gap = this.now() - this._lastGapAt;
            if (this._lastGapAt && gap < this.jobGapMs) {
                const wait = this.jobGapMs - gap;
                const t = this._setTimeout(() => this._pump(), wait);
                this._timers.add(t);
                return;
            }
            this._lastGapAt = this.now();
            this.running++;
            this._runJob(next).finally(() => {
                this.running--;
                this._pump();
            });
        }
    }

    async _runJob(job) {
        if (job.state !== 'queued') return;
        job.attempts++;
        const controller = { killed: false, kill: null };
        job.controller = controller;
        this._setState(job, 'downloading', { speed: 0, eta: null });
        try {
            const file = await this.runner(job, {
                controller,
                onProgress: (p) => {
                    if (job.state !== 'downloading' && job.state !== 'processing') return;
                    if (p && p.processing) {
                        this._setState(job, 'processing', { pct: 100 });
                    } else if (p && Number.isFinite(Number(p.percent))) {
                        this._setState(job, 'downloading', {
                            pct: Math.min(99.9, Number(p.percent)),
                            speed: Number(p.speed) || 0,
                            eta: Number.isFinite(Number(p.eta)) ? Number(p.eta) : null,
                            size: Number(p.sizeBytes) || job.size,
                            file: typeof p.file === 'string' ? p.file : job.file,
                        });
                    }
                },
            });
            job.controller = null;
            if (controller.killed) {
                // Paused/cancelled while the runner was finishing: the
                // state was already set by pause()/cancel() — never
                // mark a killed job as done.
                if (job.state === 'downloading' || job.state === 'processing') {
                    this._setState(job, 'paused', { speed: 0, eta: null });
                }
                return;
            }
            if (file) {
                try {
                    const st = fs.statSync(file);
                    job.size = st.size;
                } catch {}
            }
            this.data.history[jobKey(job)] = { title: job.title, file: file || job.file, at: this.now() };
            this._setState(job, 'done', { pct: 100, speed: 0, eta: null, file: file || job.file });
        } catch (e) {
            job.controller = null;
            if (controller.killed || e.code === 'cancelled') {
                // Killed by pause/cancel — the state was already set by
                // pause()/cancel(); only fall back if it wasn't.
                if (job.state === 'downloading' || job.state === 'processing') {
                    this._setState(job, 'paused', { speed: 0, eta: null });
                }
                return;
            }
            const d = diagnoseErrorMessage(e.message);
            const autoRetry = (d.kind === 'offline') && job.attempts <= this.autoRetryDelaysMs.length;
            if (autoRetry) {
                const delay = this.autoRetryDelaysMs[job.attempts - 1] || 60000;
                this._setState(job, 'scheduled', {
                    error: d.title, errorKind: d.kind,
                    runAt: this.now() + delay, speed: 0, eta: null,
                });
                return;
            }
            this._setState(job, 'error', { error: cleanError(e.message), errorKind: d.kind, speed: 0, eta: null });
        }
    }
}
