/* Rukn 1.1.13 — premium downloads (Tuneget port + Seal/OVD/yt-dlp harvest).
 * Verifies the pure modules: courses-yt.mjs (args, cookies, error
 * classification, playlist parsing), courses-downloads.mjs (queue,
 * workers, pause/resume/cancel/retry, schedule, persistence,
 * auto-retry) and courses-diagnostics.mjs (health check).
 * All node-testable: no Electron, runners are fakes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    videoFormat, extractorArgs, normalizeCookiesSetting, cookiesArgs,
    cookiesEnabled, isBotCheckError, isOfflineError, cleanError,
    diagnoseErrorMessage, robustnessArgs, splitExtraArgs,
    buildStreamAttempts, buildDownloadAttempts, parseFlatPlaylist,
} from '../electron/services/courses-yt.mjs';
import {
    emptyDownloads, normalizeDownloads, loadDownloads, saveDownloads,
    createJob, jobKey, jobView, DownloadManager,
} from '../electron/services/courses-downloads.mjs';
import { runDiagnostics, PROBE_VIDEO_ID } from '../electron/services/courses-diagnostics.mjs';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-dl-test-'));

/* ---------- courses-yt: formats ---------- */
test('1.1.13 downloads: videoFormat keeps bv*+ba (never silent video)', () => {
    assert.equal(videoFormat('720', false), 'bv*[height<=720]+ba/b[height<=720]/b');
    assert.equal(videoFormat('360', false), 'bv*[height<=360]+ba/b[height<=360]/b');
    assert.equal(videoFormat('1080', false), 'bv*[height<=1080]+ba/b[height<=1080]/b');
    assert.equal(videoFormat('720', true), 'bestaudio/best');
});

test('1.1.13 downloads: extractorArgs — android first for YouTube, none elsewhere', () => {
    assert.deepEqual(extractorArgs('youtube'), ['--extractor-args', 'youtube:player_client=android']);
    assert.deepEqual(extractorArgs('soundcloud'), []);
});

/* ---------- courses-yt: cookies ---------- */
test('1.1.13 downloads: cookies setting normalizes (off by default)', () => {
    assert.deepEqual(normalizeCookiesSetting(null), { mode: 'off', file: '' });
    assert.deepEqual(normalizeCookiesSetting({ mode: 'chrome' }), { mode: 'chrome', file: '' });
    assert.deepEqual(normalizeCookiesSetting({ mode: 'firefox' }), { mode: 'firefox', file: '' });
    assert.deepEqual(normalizeCookiesSetting({ mode: 'edge' }), { mode: 'edge', file: '' });
    assert.deepEqual(normalizeCookiesSetting({ mode: 'brave' }), { mode: 'brave', file: '' });
    assert.deepEqual(normalizeCookiesSetting({ mode: 'file', file: '/tmp/c.txt' }), { mode: 'file', file: '/tmp/c.txt' });
    assert.deepEqual(normalizeCookiesSetting({ mode: 'file', file: '' }), { mode: 'off', file: '' });
    assert.deepEqual(normalizeCookiesSetting({ mode: 'safari' }), { mode: 'off', file: '' });
    assert.equal(cookiesEnabled({ mode: 'off' }), false);
    assert.equal(cookiesEnabled({ mode: 'chrome' }), true);
});

test('1.1.13 downloads: cookiesArgs builds the right yt-dlp flags', () => {
    assert.deepEqual(cookiesArgs({ mode: 'off' }), []);
    assert.deepEqual(cookiesArgs({ mode: 'chrome' }), ['--cookies-from-browser', 'chrome']);
    assert.deepEqual(cookiesArgs({ mode: 'firefox' }), ['--cookies-from-browser', 'firefox']);
    assert.deepEqual(cookiesArgs({ mode: 'file', file: '/tmp/c.txt' }), ['--cookies', '/tmp/c.txt']);
});

/* ---------- courses-yt: error classification ---------- */
test('1.1.13 downloads: bot-check detection (the cookies fallback trigger)', () => {
    assert.equal(isBotCheckError('ERROR: Sign in to confirm you’re not a bot'), true);
    assert.equal(isBotCheckError("Sign in to confirm you're not a bot"), true);
    assert.equal(isBotCheckError('Login required'), true);
    assert.equal(isBotCheckError('ERROR: HTTP Error 403: Forbidden'), false);
    assert.equal(isBotCheckError('network unreachable'), false);
    assert.equal(isBotCheckError(''), false);
});

test('1.1.13 downloads: offline detection', () => {
    assert.equal(isOfflineError('getaddrinfo ENOTFOUND www.youtube.com'), true);
    assert.equal(isOfflineError('Network is unreachable'), true);
    assert.equal(isOfflineError('Sign in to confirm'), false);
});

test('1.1.13 downloads: diagnoseErrorMessage gives Arabic title + fix hint for every kind', () => {
    const bot = diagnoseErrorMessage('Sign in to confirm you’re not a bot');
    assert.equal(bot.kind, 'bot-check');
    assert.ok(bot.title.includes('روبوت'));
    assert.ok(bot.hint.includes('كوكيز'));
    const off = diagnoseErrorMessage('ENOTFOUND www.youtube.com');
    assert.equal(off.kind, 'offline');
    assert.ok(off.hint.includes('إعادة المحاولة') || off.hint.includes('أعد المحاولة'));
    const nf = diagnoseErrorMessage('ERROR: Private video');
    assert.equal(nf.kind, 'not-found');
    const ff = diagnoseErrorMessage('ffmpeg not found');
    assert.equal(ff.kind, 'ffmpeg');
    const un = diagnoseErrorMessage('ERROR: something weird happened');
    assert.equal(un.kind, 'unknown');
    assert.ok(un.hint.length > 0);
    assert.equal(cleanError('\x1b[31mERROR: boom\x1b[0m'), 'boom');
});

/* ---------- courses-yt: stream + download attempts ---------- */
test('1.1.13 downloads: stream attempts are android → default → cookies (never regress 1.1.12)', () => {
    const a = buildStreamAttempts({ source: 'youtube', videoId: 'abc123def45' });
    assert.equal(a.length, 2);
    assert.equal(a[0].label, 'android');
    assert.ok(a[0].args.includes('youtube:player_client=android'));
    assert.equal(a[1].label, 'default');
    assert.ok(!a[1].args.join(' ').includes('player_client'));
    const b = buildStreamAttempts({ source: 'youtube', videoId: 'abc123def45', cookies: { mode: 'chrome' } });
    assert.equal(b.length, 3);
    assert.equal(b[2].label, 'cookies');
    assert.ok(b[2].args.includes('--cookies-from-browser'));
    const sc = buildStreamAttempts({ source: 'soundcloud', videoId: '123' });
    assert.equal(sc.length, 1);
});

test('1.1.13 downloads: download attempts carry robustness + embeds, cookies last', () => {
    const attempts = buildDownloadAttempts({
        source: 'youtube', videoId: 'abc123def45', quality: '720',
        audioOnly: false, ffmpeg: true, cookies: { mode: 'chrome' },
        outTpl: '/tmp/x/%(id)s.%(ext)s',
    });
    assert.equal(attempts.length, 3);
    const first = attempts[0].args.join(' ');
    assert.ok(first.includes('youtube:player_client=android'));
    assert.ok(first.includes('--concurrent-fragments 4'));
    assert.ok(first.includes('--socket-timeout 30'));
    assert.ok(first.includes('--skip-unavailable-fragments'));
    assert.ok(first.includes('--extractor-retries 3'));
    assert.ok(first.includes('--embed-metadata'));
    assert.ok(first.includes('--embed-chapters'));
    assert.ok(first.includes('--embed-thumbnail'));
    assert.ok(first.includes('--continue'));
    assert.ok(attempts[2].args.includes('--cookies-from-browser'));
    // No ffmpeg: no extract-audio, no embeds — downloads still work.
    const noff = buildDownloadAttempts({
        source: 'youtube', videoId: 'abc123def45', audioOnly: true, ffmpeg: false,
        outTpl: '/tmp/x/%(id)s.%(ext)s',
    });
    const nf = noff[0].args.join(' ');
    assert.ok(!nf.includes('--extract-audio'));
    assert.ok(!nf.includes('--embed-metadata'));
    assert.ok(nf.includes('bestaudio/best'));
    // Audio format choice (Seal) + rate limit + subs (ar/en, skip translated).
    const aud = buildDownloadAttempts({
        source: 'youtube', videoId: 'abc123def45', audioOnly: true, audioFormat: 'opus',
        ffmpeg: true, subs: true, rateLimitKbps: 1000, outTpl: '/tmp/x/%(id)s.%(ext)s',
    });
    const au = aud[0].args.join(' ');
    assert.ok(au.includes('--audio-format opus'));
    assert.ok(au.includes('--limit-rate 1000K'));
    assert.ok(au.includes('--sub-langs ar,en'));
    assert.ok(au.includes('--embed-subs'));
    assert.ok(au.includes('youtube:skip=translated_subs'));
    // Extra args (Seal custom commands) are appended, quotes respected.
    assert.deepEqual(splitExtraArgs('--foo bar "a b" \'c d\''), ['--foo', 'bar', 'a b', 'c d']);
    assert.deepEqual(splitExtraArgs(''), []);
});

test('1.1.13 downloads: robustnessArgs never regresses the format', () => {
    const r = robustnessArgs();
    assert.ok(r.includes('--retries'));
    assert.ok(r.includes('--fragment-retries'));
    assert.ok(!r.join(' ').includes('player_client'));
});

/* ---------- courses-yt: playlist parsing ---------- */
test('1.1.13 downloads: parseFlatPlaylist enriches (thumbnail + uploader + per-entry thumbnail)', () => {
    const parsed = parseFlatPlaylist(JSON.stringify({
        id: 'PLtest123456', title: 'دورة تجريبية', uploader: 'شيخ تجريبي',
        thumbnail: 'https://example.com/pl.jpg',
        entries: [
            { id: 'aaaaaaaaaaa', title: 'الحلقة الأولى', duration: 123, thumbnails: [{ url: 'https://example.com/a.jpg' }] },
            { id: 'bbbbbbbbbbb', title: 'الحلقة الثانية', duration: null },
            { id: null, title: 'بدون معرّف' },
        ],
    }));
    assert.equal(parsed.playlistId, 'PLtest123456');
    assert.equal(parsed.title, 'دورة تجريبية');
    assert.equal(parsed.count, 2);
    assert.equal(parsed.thumbnail, 'https://example.com/pl.jpg');
    assert.equal(parsed.uploader, 'شيخ تجريبي');
    assert.equal(parsed.videos[0].thumbnail, 'https://example.com/a.jpg');
    assert.equal(parsed.videos[0].duration, 123);
    assert.equal(parsed.videos[1].thumbnail, 'https://i.ytimg.com/vi/bbbbbbbbbbb/hqdefault.jpg');
    assert.equal(parsed.videos[1].duration, null);
});

/* ---------- downloads state file ---------- */
test('1.1.13 downloads: state file load/save round-trips, bad files fall back to empty', () => {
    const dir = tmpDir();
    const file = path.join(dir, 'courses-downloads.json');
    assert.deepEqual(loadDownloads(file), { version: 1, jobs: [], history: {} });
    const job = createJob({ personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'حلقة ١' });
    saveDownloads({ version: 1, jobs: [job], history: {} }, file);
    const back = loadDownloads(file);
    assert.equal(back.jobs.length, 1);
    assert.equal(back.jobs[0].videoId, 'aaaaaaaaaaa');
    assert.equal(back.jobs[0].state, 'queued');
    fs.writeFileSync(file, '{ broken json', 'utf8');
    assert.deepEqual(loadDownloads(file), { version: 1, jobs: [], history: {} });
    const weird = normalizeDownloads({ jobs: [{ videoId: '', state: 'bogus' }, { videoId: 'x', state: 'queued' }], history: 'nope' });
    assert.equal(weird.jobs.length, 1);
    assert.equal(weird.jobs[0].videoId, 'x');
});

test('1.1.13 downloads: jobKey + jobView shape', () => {
    const job = createJob({ personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'ت' });
    assert.equal(jobKey(job), 'ayman:c1:aaaaaaaaaaa');
    const v = jobView({ ...job, error: 'Sign in to confirm you’re not a bot' });
    assert.equal(v.errorKind, '');
    assert.ok(v.errorTitle.includes('روبوت'));
    assert.ok(v.errorHint.includes('كوكيز'));
});

/* ---------- manager: queue, workers, skip-known ---------- */
function fakeRunnerFactory(behavior) {
    return async (job, { onProgress, controller }) => {
        controller.kill = () => { controller.killed = true; };
        if (behavior === 'progress') {
            onProgress({ percent: 50, speed: 1000, eta: 10 });
            onProgress({ percent: 100, processing: true });
            return '/tmp/fake.mp4';
        }
        if (behavior === 'network-fail') throw new Error('getaddrinfo ENOTFOUND www.youtube.com');
        if (behavior === 'bot-fail') throw new Error('Sign in to confirm you’re not a bot');
        return '/tmp/fake.mp4';
    };
}

function waitFor(fn, timeoutMs = 3000) {
    const start = Date.now();
    return new Promise((resolve, reject) => {
        const tick = () => {
            try {
                if (fn()) return resolve(true);
            } catch (e) { return reject(e); }
            if (Date.now() - start > timeoutMs) return reject(new Error('waitFor timed out'));
            setTimeout(tick, 10);
        };
        tick();
    });
}

test('1.1.13 downloads: manager enqueues, runs with progress, marks done', async () => {
    const dir = tmpDir();
    const mgr = new DownloadManager({
        stateFile: path.join(dir, 'dl.json'),
        runner: fakeRunnerFactory('progress'),
        jobGapMs: 0,
    });
    try {
        mgr.start();
        const res = mgr.enqueue({ personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'حلقة ١' });
        assert.equal(res.added.length, 1);
        assert.equal(res.skipped.length, 0);
        await waitFor(() => mgr.snapshot().counts.done === 1);
        const job = mgr.snapshot().jobs[0];
        assert.equal(job.state, 'done');
        assert.equal(job.pct, 100);
        assert.equal(job.file, '/tmp/fake.mp4');
        // Persisted: a fresh manager restores the done job.
        const mgr2 = new DownloadManager({ stateFile: path.join(dir, 'dl.json'), runner: fakeRunnerFactory('progress'), jobGapMs: 0 });
        try {
            assert.equal(mgr2.snapshot().jobs[0].state, 'done');
        } finally { mgr2.stop(); }
    } finally { mgr.stop(); }
});

test('1.1.13 downloads: manager skips already-downloaded + live duplicates', () => {
    const dir = tmpDir();
    const mgr = new DownloadManager({
        stateFile: path.join(dir, 'dl.json'),
        runner: fakeRunnerFactory('progress'),
        isDownloaded: (job) => (job.videoId === 'ddddddddddd' ? '/tmp/existing.mp4' : null),
        jobGapMs: 0,
    });
    try {
        mgr.start();
        const res = mgr.enqueue([
            { personId: 'ayman', courseId: 'c1', videoId: 'ddddddddddd', title: 'موجودة' },
            { personId: 'ayman', courseId: 'c1', videoId: 'eeeeeeeeeee', title: 'جديدة' },
            { personId: 'ayman', courseId: 'c1', videoId: 'eeeeeeeeeee', title: 'مكررة' },
        ]);
        assert.equal(res.added.length, 1);
        assert.deepEqual(res.skipped.sort(), ['ddddddddddd', 'eeeeeeeeeee']);
        assert.equal(mgr.snapshot().jobs.find((j) => j.videoId === 'ddddddddddd').state, 'done');
    } finally { mgr.stop(); }
});

test('1.1.13 downloads: bot-check failure stops at once with Arabic error (no auto-retry)', async () => {
    const dir = tmpDir();
    const mgr = new DownloadManager({
        stateFile: path.join(dir, 'dl.json'),
        runner: fakeRunnerFactory('bot-fail'),
        jobGapMs: 0,
    });
    try {
        mgr.start();
        mgr.enqueue({ personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'ت' });
        await waitFor(() => mgr.snapshot().counts.error === 1);
        const job = mgr.snapshot().jobs[0];
        assert.equal(job.state, 'error');
        assert.equal(job.errorKind, 'bot-check');
        assert.ok(job.errorTitle.includes('روبوت'));
        assert.equal(job.attempts, 1);
        // Retry button works: the job goes back to the queue and fails again
        // (the fake still bot-blocks); attempts restart from 1 because a
        // manual retry is a fresh start.
        assert.equal(mgr.retry(job.id), true);
        await waitFor(() => mgr.snapshot().counts.error === 1 && mgr.snapshot().jobs[0].attempts === 1);
    } finally { mgr.stop(); }
});

test('1.1.13 downloads: network failure auto-retries with backoff, then errors', async () => {
    const dir = tmpDir();
    const mgr = new DownloadManager({
        stateFile: path.join(dir, 'dl.json'),
        runner: fakeRunnerFactory('network-fail'),
        jobGapMs: 0,
        autoRetryDelaysMs: [20, 40],
    });
    try {
        mgr.start();
        mgr.enqueue({ personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'ت' });
        // First failure → scheduled (auto-retry), not error yet.
        await waitFor(() => mgr.snapshot().jobs[0].state === 'scheduled');
        assert.equal(mgr.snapshot().jobs[0].errorKind, 'offline');
        // After the backoff windows it runs out of retries and lands in error.
        await waitFor(() => mgr.snapshot().counts.error === 1, 5000);
        assert.equal(mgr.snapshot().jobs[0].attempts, 3);
    } finally { mgr.stop(); }
});

test('1.1.13 downloads: pause / resume / cancel work on a running job', async () => {
    const dir = tmpDir();
    let release;
    const gate = new Promise((r) => { release = r; });
    const runner = async (job, { controller }) => {
        controller.kill = () => { controller.killed = true; };
        await gate;
        return '/tmp/fake.mp4';
    };
    const mgr = new DownloadManager({ stateFile: path.join(dir, 'dl.json'), runner, jobGapMs: 0 });
    try {
        mgr.start();
        const { added } = mgr.enqueue({ personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'ت' });
        const id = added[0];
        await waitFor(() => mgr.snapshot().jobs[0].state === 'downloading');
        assert.equal(mgr.pause(id), true);
        assert.equal(mgr.snapshot().jobs[0].state, 'paused');
        release();
        await new Promise((r) => setTimeout(r, 50));
        // A killed job is never marked done.
        assert.equal(mgr.snapshot().jobs[0].state, 'paused');
        assert.equal(mgr.resume(id), true);
        // Resume puts it back to work (queued → downloading immediately)
        // and it finishes this time instead of being lost.
        await waitFor(() => mgr.snapshot().jobs[0].state === 'done');
        assert.equal(mgr.snapshot().jobs[0].state, 'done');
    } finally { mgr.stop(); }
});

test('1.1.13 downloads: scheduled jobs join the queue when due', async () => {
    const dir = tmpDir();
    let fakeNow = Date.now();
    const mgr = new DownloadManager({
        stateFile: path.join(dir, 'dl.json'),
        runner: fakeRunnerFactory('progress'),
        jobGapMs: 0,
        now: () => fakeNow,
    });
    try {
        mgr.start();
        const { added } = mgr.enqueue({
            personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'ت',
            runAt: fakeNow + 5000,
        });
        assert.equal(mgr.snapshot().jobs[0].state, 'scheduled');
        fakeNow += 6000;
        mgr._schedulerTick();
        await waitFor(() => mgr.snapshot().counts.done === 1);
        assert.equal(mgr.snapshot().jobs.find((j) => j.id === added[0]).state, 'done');
    } finally { mgr.stop(); }
});

test('1.1.13 downloads: clearFinished drops queue entries only (files untouched)', async () => {
    const dir = tmpDir();
    const mgr = new DownloadManager({
        stateFile: path.join(dir, 'dl.json'),
        runner: fakeRunnerFactory('progress'),
        jobGapMs: 0,
    });
    try {
        mgr.start();
        mgr.enqueue({ personId: 'ayman', courseId: 'c1', videoId: 'aaaaaaaaaaa', title: 'ت' });
        await waitFor(() => mgr.snapshot().counts.done === 1);
        assert.equal(mgr.clearFinished(), 1);
        assert.equal(mgr.snapshot().jobs.length, 0);
    } finally { mgr.stop(); }
});

test('1.1.13 downloads: restore — a job mid-download at restart goes back to the queue', () => {
    const dir = tmpDir();
    const file = path.join(dir, 'dl.json');
    saveDownloads({
        version: 1,
        jobs: [{ ...createJob({ personId: 'a', courseId: 'c', videoId: 'aaaaaaaaaaa' }), state: 'downloading', pct: 42 }],
        history: {},
    }, file);
    const mgr = new DownloadManager({ stateFile: file, runner: fakeRunnerFactory('progress'), jobGapMs: 0 });
    assert.equal(mgr.snapshot().jobs[0].state, 'queued');
    mgr.stop();
});

/* ---------- diagnostics ---------- */
test('1.1.13 downloads: diagnostics all-pass shape + probe video id', async () => {
    assert.equal(PROBE_VIDEO_ID, 'jNQXAC9IVRw');
    const res = await runDiagnostics({
        getYtDlpVersion: async () => '2026.11.23',
        hasFfmpeg: async () => true,
        isOnline: () => true,
        probeStream: async () => ({ ok: true, label: 'android' }),
        cookiesMode: 'off',
        checkYtDlpUpdate: async () => ({ current: '2026.11.23', latest: '2026.11.23', updateAvailable: false }),
    });
    assert.equal(res.ok, true);
    assert.equal(res.checks.length, 6);
    assert.ok(res.checks.every((c) => c.status === 'pass' || c.status === 'info'));
});

test('1.1.13 downloads: diagnostics maps a bot-check probe to a fail with the cookies hint', async () => {
    const res = await runDiagnostics({
        getYtDlpVersion: async () => '2026.11.23',
        hasFfmpeg: async () => false,
        isOnline: () => true,
        probeStream: async () => { throw new Error('Sign in to confirm you’re not a bot'); },
        cookiesMode: 'off',
    });
    assert.equal(res.ok, false);
    const stream = res.checks.find((c) => c.id === 'stream');
    assert.equal(stream.status, 'fail');
    assert.ok(stream.hint.includes('كوكيز'));
    const ff = res.checks.find((c) => c.id === 'ffmpeg');
    assert.equal(ff.status, 'fail');
    assert.ok(ff.hint.includes('ffmpeg'));
});

test('1.1.13 downloads: diagnostics offline skips the probe, update check reports newer', async () => {
    const res = await runDiagnostics({
        getYtDlpVersion: async () => '2026.11.23',
        hasFfmpeg: async () => true,
        isOnline: () => false,
        probeStream: async () => ({ ok: true }),
        cookiesMode: 'chrome',
        checkYtDlpUpdate: async () => ({ current: '2026.11.23', latest: '2026.12.01', updateAvailable: true }),
    });
    assert.equal(res.ok, false);
    const stream = res.checks.find((c) => c.id === 'stream');
    assert.ok(stream.detail.includes('لا يوجد اتصال'));
    const upd = res.checks.find((c) => c.id === 'ytdlp-update');
    assert.equal(upd.updateAvailable, true);
    assert.ok(upd.detail.includes('2026.12.01'));
    const ck = res.checks.find((c) => c.id === 'cookies');
    assert.equal(ck.status, 'info');
    assert.ok(ck.detail.includes('chrome'));
});
