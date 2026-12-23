/* Downloads: pure core helpers + DownloadsService state machine driven
 * by a fake engine spawn (scripted JSON lines, no real tuneget). */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    arabicError,
    buildEngineArgs,
    dedupeJobs,
    formatBytes,
    formatEta,
    formatSpeed,
    isDirectMediaUrl,
    mapEngineState,
    normalizeAudioFormat,
    normalizeQuality,
    parseEngineLine,
    sanitizeFileName,
    selectFormats,
} from '../electron/services/downloads-core.mjs';
import DownloadsService from '../electron/services/downloads.service.mjs';

/* ---------- fake engine ---------- */

class FakeChild extends EventEmitter {
    constructor() {
        super();
        this.stdout = new EventEmitter();
        this.stderr = new EventEmitter();
        this.killedWith = null;
    }
    kill(signal) {
        this.killedWith = signal;
        setImmediate(() => this.emit('close', null));
        return true;
    }
}

/* handlers: one function per expected spawn, receiving
 * { args, opts, emit, emitRaw, makeFile, close, child }.
 * Default handler: a clean successful download. */
function makeSpawn(handlers = []) {
    const calls = [];
    const queue = [...handlers];
    const spawnFn = (cmd, args, opts) => {
        const child = new FakeChild();
        const call = { cmd, args, opts, child };
        calls.push(call);
        const outIdx = args.indexOf('-o');
        const outDir = outIdx >= 0 ? args[outIdx + 1] : null;
        const ctx = {
            ...call,
            emit: (obj) => child.stdout.emit('data', JSON.stringify(obj) + '\n'),
            emitRaw: (s) => child.stdout.emit('data', s),
            makeFile: (name, content = 'media') => {
                fs.mkdirSync(outDir, { recursive: true });
                const file = path.join(outDir, name);
                fs.writeFileSync(file, content);
                return file;
            },
            close: (code) => child.emit('close', code),
        };
        const handler = queue.length ? queue.shift() : successHandler(`lesson-${calls.length}.mp4`);
        setImmediate(() => handler(ctx));
        return child;
    };
    return { spawnFn, calls };
}

function successHandler(name = 'lesson.mp4') {
    return (ctx) => {
        ctx.emit({ event: 'queued', added: [1], errors: [], skipped: [] });
        ctx.emit({ event: 'job', id: 1, state: 'downloading', pct: 50, speed: 1024, eta: 10, size: 2048 });
        const file = ctx.makeFile(name);
        ctx.emit({ event: 'job', id: 1, state: 'done', pct: 100, file, size: 5 });
        ctx.emit({ event: 'finished', jobs: [{ id: 1, state: 'done', pct: 100, file }] });
        ctx.close(0);
    };
}

/* Emits one progress line then hangs until killed (pause/cancel). */
function hangHandler(pct = 40) {
    return (ctx) => {
        ctx.emit({ event: 'queued', added: [1], errors: [], skipped: [] });
        ctx.emit({ event: 'job', id: 1, state: 'downloading', pct, speed: 2048, eta: 30 });
    };
}

async function waitFor(pred, label = 'condition') {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
        if (pred()) return;
        await new Promise((r) => setTimeout(r, 5));
    }
    assert.fail(`timed out waiting for ${label}`);
}

async function makeService(t, { handlers = [], engine, ...deps } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-downloads-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dataDir = path.join(root, 'data');
    const folder = path.join(root, 'downloads');
    const { spawnFn, calls } = makeSpawn(handlers);
    const emitted = [];
    const notified = [];
    const service = new DownloadsService({
        dataDir,
        getFolder: () => folder,
        engineResolver: engine === undefined
            ? () => ({ cmd: 'tuneget', argsPrefix: [], ffmpegPath: '/opt/ffmpeg/bin/ffmpeg' })
            : engine,
        spawnFn,
        emit: (snap) => emitted.push(snap),
        notify: (title, body) => notified.push({ title, body }),
        ...deps,
    });
    await service.init();
    return { service, calls, emitted, notified, dataDir, folder, root };
}

const item = (over = {}) => ({
    key: 'p1/c1/v1',
    title: 'المحاضرة الأولى',
    thumbnail: 'https://img.example/t.jpg',
    source: 'youtube',
    url: 'https://www.youtube.com/watch?v=v1',
    courseTitle: 'شرح كتاب',
    personName: 'الشيخ',
    ...over,
});

/* ---------- core helpers ---------- */

test('normalizeQuality / normalizeAudioFormat', () => {
    assert.equal(normalizeQuality('720'), '720');
    assert.equal(normalizeQuality(1080), '1080');
    assert.equal(normalizeQuality('480p'), '480');
    assert.equal(normalizeQuality('best'), 'best');
    assert.equal(normalizeQuality('999'), 'best');
    assert.equal(normalizeQuality(undefined), 'best');
    assert.equal(normalizeAudioFormat('opus'), 'opus');
    assert.equal(normalizeAudioFormat('.M4A'), 'm4a');
    assert.equal(normalizeAudioFormat('aac'), 'm4a');
    assert.equal(normalizeAudioFormat('flac'), 'mp3');
    assert.equal(normalizeAudioFormat(undefined), 'mp3');
});

test('buildEngineArgs: video, audio, format-id, folder, again', () => {
    assert.deepEqual(
        buildEngineArgs({ url: 'U', mode: 'video', quality: '720', again: true }, { folder: '/dl' }),
        ['get', 'U', '-y', '--json-events', '-q', '720', '-o', '/dl', '--again'],
    );
    assert.deepEqual(
        buildEngineArgs({ url: 'U', mode: 'audio', afmt: 'opus', bitrate: '320' }, {}),
        ['get', 'U', '-y', '--json-events', '-a', '-f', 'opus', '-b', '320'],
    );
    assert.deepEqual(
        buildEngineArgs({ url: 'U', mode: 'video', quality: '720', formatId: '137' }, {}),
        ['get', 'U', '-y', '--json-events', '--format-id', '137'],
    );
    /* garbage quality/afmt fall back to safe defaults */
    assert.deepEqual(
        buildEngineArgs({ url: 'U', mode: 'audio', afmt: 'wav', bitrate: '999' }, {}),
        ['get', 'U', '-y', '--json-events', '-a', '-f', 'mp3', '-b', '192'],
    );
});

test('parseEngineLine / mapEngineState', () => {
    assert.deepEqual(parseEngineLine('{"event":"job","pct":5}'), { event: 'job', pct: 5 });
    assert.equal(parseEngineLine(''), null);
    assert.equal(parseEngineLine('not json'), null);
    assert.equal(parseEngineLine('[1,2]'), null);
    assert.equal(parseEngineLine(null), null);
    assert.equal(mapEngineState('downloading'), 'downloading');
    assert.equal(mapEngineState('merging'), 'downloading');
    assert.equal(mapEngineState('finished'), 'done');
    assert.equal(mapEngineState('failed'), 'error');
    assert.equal(mapEngineState('canceled'), 'cancelled');
    assert.equal(mapEngineState('paused'), 'paused');
    assert.equal(mapEngineState('???'), null);
});

test('arabicError: known causes get Arabic guidance + codes', () => {
    const cases = [
        ["Sign in to confirm you're not a bot", 'bot-check'],
        ['HTTP Error 429: Too Many Requests', 'bot-check'],
        ['Private video. Sign in if you have been granted access', 'private'],
        ['Video unavailable. This video has been removed', 'unavailable'],
        ['Unable to download webpage: <urlopen error [Errno -2] Name resolution>', 'network'],
        ['ERROR: ffmpeg not found. Please install ffmpeg', 'ffmpeg-missing'],
        ['No space left on device', 'disk-full'],
        ['something entirely unexpected', 'generic'],
    ];
    for (const [raw, code] of cases) {
        const err = arabicError(raw);
        assert.equal(err.code, code, raw);
        assert.match(err.message, /[\u0600-\u06ff]/, raw);
    }
    assert.match(arabicError("Sign in to confirm you're not a bot").message, /كوكيز/);
});

test('formatBytes / formatSpeed / formatEta', () => {
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.equal(formatBytes(5 * 1024 * 1024), '5 MB');
    assert.equal(formatBytes(null), '—');
    assert.equal(formatSpeed(2 * 1024 * 1024), '2 MB/s');
    assert.equal(formatSpeed(0), '—');
    assert.equal(formatEta(45), '45 ث');
    assert.equal(formatEta(200), '3 د 20 ث');
    assert.equal(formatEta(3900), '1 س 5 د');
    assert.equal(formatEta(null), '—');
});

test('dedupeJobs: done/active block, error re-queues, in-batch dupes skip', () => {
    const existing = [
        { key: 'a', state: 'done' },
        { key: 'b', state: 'downloading' },
        { key: 'c', state: 'error' },
        { key: 'd', state: 'cancelled' },
    ];
    const { added, skipped } = dedupeJobs(existing, [
        { key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' },
        { key: 'e' }, { key: 'e' },
    ]);
    assert.deepEqual(added.map((i) => i.key), ['c', 'd', 'e']);
    assert.deepEqual(skipped.map((s) => [s.key, s.reason]), [
        ['a', 'already-downloaded'],
        ['b', 'active'],
        ['e', 'duplicate'],
    ]);
});

test('selectFormats: best + deduped heights, max size per height', () => {
    const options = selectFormats({
        formats: [
            { id: '1', height: 720, size: 100 },
            { id: '2', height: 720, size: 250 },
            { id: '3', height: 1080, size: 400 },
            { id: '4', height: 360, size: null },
            { id: '5', height: null, size: 50 }, /* audio-only */
        ],
    });
    assert.deepEqual(options, [
        { quality: 'best', label: 'أفضل جودة', height: 1080, size: 400 },
        { quality: '1080', label: '1080p', height: 1080, size: 400 },
        { quality: '720', label: '720p', height: 720, size: 250 },
        { quality: '360', label: '360p', height: 360, size: null },
    ]);
    assert.deepEqual(selectFormats({}), [
        { quality: 'best', label: 'أفضل جودة', height: null, size: null },
    ]);
    assert.deepEqual(selectFormats(null), [
        { quality: 'best', label: 'أفضل جودة', height: null, size: null },
    ]);
});

test('isDirectMediaUrl / sanitizeFileName', () => {
    assert.equal(isDirectMediaUrl('https://cdn.example/a/b.mp3?x=1'), true);
    assert.equal(isDirectMediaUrl('https://cdn.example/a/b.MP4'), true);
    assert.equal(isDirectMediaUrl('https://www.youtube.com/watch?v=v1'), false);
    assert.equal(isDirectMediaUrl('file:///etc/passwd.mp3'), false);
    assert.equal(isDirectMediaUrl('not a url'), false);
    assert.equal(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j'), 'a b c d e f g h i j');
    assert.equal(sanitizeFileName('  ...  '), 'download');
    assert.equal(sanitizeFileName('CON'), 'CON_');
    assert.ok(sanitizeFileName('x'.repeat(300)).length <= 180);
});

/* ---------- service: happy path ---------- */

test('enqueue → done: index, usage, notify, persistence, engine args/env', async (t) => {
    const { service, calls, notified, dataDir, folder } = await makeService(t);
    const res = service.enqueue([item()], { quality: '720' });
    assert.equal(res.added.length, 1);
    assert.deepEqual(res.skipped, []);
    assert.deepEqual(res.rejected, []);

    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'job done');
    const snap = service.snapshot();
    const job = snap.jobs[0];
    assert.equal(job.pct, 100);
    assert.ok(job.file.startsWith(folder));
    assert.ok(fs.existsSync(job.file));
    assert.equal(snap.index['p1/c1/v1'].file, job.file);
    assert.equal(snap.index['p1/c1/v1'].quality, '720');
    assert.equal(snap.usage.count, 1);
    assert.ok(snap.usage.bytes > 0);
    assert.equal(snap.folder, folder);
    assert.equal(snap.engine.available, true);
    assert.equal(notified.length, 1);
    assert.equal(notified[0].title, 'المحاضرة الأولى');

    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, 'tuneget');
    assert.deepEqual(calls[0].args, [
        'get', 'https://www.youtube.com/watch?v=v1', '-y', '--json-events',
        '-q', '720', '-o', folder, '--again',
    ]);
    assert.equal(calls[0].opts.env.TUNEGET_HOME, path.join(dataDir, 'tuneget-home'));
    assert.ok(calls[0].opts.env.PATH.startsWith('/opt/ffmpeg/bin' + path.delimiter));

    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'downloads.json'), 'utf8'));
    assert.equal(saved.jobs[0].state, 'done');
    assert.equal(saved.index['p1/c1/v1'].file, job.file);
});

test('queue is sequential: second job starts only after first finishes', async (t) => {
    let releaseFirst;
    const first = (ctx) => {
        ctx.emit({ event: 'job', id: 1, state: 'downloading', pct: 10 });
        releaseFirst = () => {
            const file = ctx.makeFile('one.mp4');
            ctx.emit({ event: 'job', id: 1, state: 'done', pct: 100, file });
            ctx.close(0);
        };
    };
    const { service, calls } = await makeService(t, { handlers: [first, successHandler('two.mp4')] });
    service.enqueue([
        item(),
        item({ key: 'p1/c1/v2', url: 'https://www.youtube.com/watch?v=v2' }),
    ]);
    await waitFor(() => service.snapshot().jobs[0].pct === 10, 'first progress');
    assert.equal(calls.length, 1);
    assert.equal(service.snapshot().jobs[1].state, 'queued');

    releaseFirst();
    await waitFor(() => service.snapshot().jobs.every((j) => j.state === 'done'), 'both done');
    assert.equal(calls.length, 2);
    assert.equal(Object.keys(service.snapshot().index).length, 2);
});

test('dedupe: active, already-downloaded and in-batch duplicates skip', async (t) => {
    const { service } = await makeService(t, { handlers: [hangHandler(), successHandler()] });
    const first = service.enqueue([item(), item()]);
    assert.equal(first.added.length, 1);
    assert.deepEqual(first.skipped.map((s) => s.reason), ['duplicate']);

    await waitFor(() => service.snapshot().jobs[0].state === 'downloading', 'downloading');
    const again = service.enqueue([item()]);
    assert.equal(again.added.length, 0);
    assert.deepEqual(again.skipped.map((s) => s.reason), ['active']);
    assert.match(again.skipped[0].message, /[\u0600-\u06ff]/);

    service.cancel(service.snapshot().jobs[0].id);
    await waitFor(() => service.active === null, 'engine stopped');
    const retry = service.enqueue([item()]);
    assert.equal(retry.added.length, 1);
    await waitFor(() => service.snapshot().jobs.some((j) => j.state === 'done'), 'done');

    const after = service.enqueue([item()]);
    assert.equal(after.added.length, 0);
    assert.deepEqual(after.skipped.map((s) => s.reason), ['already-downloaded']);
});

test('telegram and invalid URLs are rejected in Arabic, never spawned', async (t) => {
    const { service, calls } = await makeService(t);
    const res = service.enqueue([
        item({ key: 'p/c/t1', source: 'telegram', url: 'https://t.me/channel/1' }),
        item({ key: 'p/c/t2', source: 'youtube', url: 'https://t.me/channel/2' }),
        item({ key: 'p/c/bad', url: 'not-a-url' }),
    ]);
    assert.equal(res.added.length, 0);
    assert.deepEqual(res.rejected.map((r) => r.code), ['telegram', 'telegram', 'invalid-url']);
    assert.match(res.rejected[0].reason, /تيليجرام/);
    assert.equal(calls.length, 0);
    assert.equal(service.snapshot().jobs.length, 0);
});

test('engine missing: enqueue rejected, snapshot flags it, info throws', async (t) => {
    const { service, calls } = await makeService(t, { engine: () => null });
    assert.equal(service.snapshot().engine.available, false);
    const res = service.enqueue([item()]);
    assert.equal(res.added.length, 0);
    assert.equal(res.rejected.length, 1);
    assert.equal(res.rejected[0].code, 'engine-missing');
    assert.match(res.rejected[0].reason, /[\u0600-\u06ff]/);
    assert.equal(calls.length, 0);
    await assert.rejects(() => service.info(item().url), (err) => err.code === 'engine-missing');
});

test('info: parses engine JSON and attaches qualityOptions', async (t) => {
    const payload = {
        kind: 'video', id: 'v1', title: 'T', thumbnail: 'th',
        formats: [{ id: 'a', height: 720, size: 10 }, { id: 'b', height: 360, size: 5 }],
        chapters: [], subtitles: ['ar'],
    };
    const { service, calls } = await makeService(t, {
        handlers: [(ctx) => { ctx.emitRaw(JSON.stringify(payload) + '\n'); ctx.close(0); }],
    });
    const info = await service.info(item().url);
    assert.deepEqual(calls[0].args, ['info', '--json', item().url]);
    assert.equal(info.title, 'T');
    assert.deepEqual(info.qualityOptions.map((o) => o.quality), ['best', '720', '360']);
});

test('direct-media audio URL defaults to audio mode through the engine', async (t) => {
    const { service, calls } = await makeService(t, { handlers: [successHandler('lecture.mp3')] });
    service.enqueue([item({
        key: 'p/c/a1', source: 'soundcloud', url: 'https://cdn.example/lecture.mp3',
    })], { afmt: 'opus' });
    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'done');
    assert.equal(service.snapshot().jobs[0].mode, 'audio');
    assert.deepEqual(calls[0].args.slice(4, 10), ['-a', '-f', 'opus', '-b', '192', '-o']);
});

/* ---------- service: pause / resume / cancel / retry ---------- */

test('pause kills the engine and keeps pct; resume re-runs to done', async (t) => {
    const { service, calls } = await makeService(t, {
        handlers: [hangHandler(40), successHandler()],
    });
    service.enqueue([item()]);
    await waitFor(() => service.snapshot().jobs[0].pct === 40, 'progress');
    const id = service.snapshot().jobs[0].id;

    service.pause(id);
    assert.equal(service.snapshot().jobs[0].state, 'paused');
    assert.equal(calls[0].child.killedWith, 'SIGTERM');
    await waitFor(() => service.active === null, 'engine exited');
    assert.equal(service.snapshot().jobs[0].pct, 40);

    service.resume(id);
    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'done after resume');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].args[1], item().url);
});

test('cancel a queued job, then retry it', async (t) => {
    const { service } = await makeService(t, {
        handlers: [hangHandler(), successHandler('one.mp4'), successHandler('two.mp4')],
    });
    service.enqueue([
        item(),
        item({ key: 'p1/c1/v2', url: 'https://www.youtube.com/watch?v=v2' }),
    ]);
    await waitFor(() => service.snapshot().jobs[0].state === 'downloading', 'first downloading');
    const [first, second] = service.snapshot().jobs;
    service.cancel(second.id);
    assert.equal(service.snapshot().jobs[1].state, 'cancelled');

    service.pause(first.id);
    await waitFor(() => service.active === null, 'first stopped');
    service.resume(first.id);
    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'first done');
    assert.equal(service.snapshot().jobs[1].state, 'cancelled');

    service.retry(second.id);
    await waitFor(() => service.snapshot().jobs[1].state === 'done', 'second done after retry');
});

test('engine error → Arabic error state; retry succeeds', async (t) => {
    const failing = (ctx) => {
        ctx.emit({ event: 'queued', added: [1], errors: [], skipped: [] });
        ctx.emit({
            event: 'job', id: 1, state: 'error',
            error: "ERROR: [youtube] v1: Sign in to confirm you're not a bot",
        });
        ctx.emit({ event: 'finished', jobs: [{ id: 1, state: 'error' }] });
        ctx.close(2);
    };
    const { service } = await makeService(t, { handlers: [failing, successHandler()] });
    service.enqueue([item()]);
    await waitFor(() => service.snapshot().jobs[0].state === 'error', 'error state');
    const job = service.snapshot().jobs[0];
    assert.equal(job.errorCode, 'bot-check');
    assert.match(job.error, /كوكيز/);
    assert.equal(service.snapshot().index['p1/c1/v1'], undefined);

    service.retry(job.id);
    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'done after retry');
    assert.equal(service.snapshot().jobs[0].error, null);
});

test('stderr-only failure maps to a network error', async (t) => {
    const failing = (ctx) => {
        ctx.child.stderr.emit('data', 'ERROR: Unable to download webpage: connection timed out\n');
        ctx.close(1);
    };
    const { service } = await makeService(t, { handlers: [failing] });
    service.enqueue([item()]);
    await waitFor(() => service.snapshot().jobs[0].state === 'error', 'error state');
    assert.equal(service.snapshot().jobs[0].errorCode, 'network');
});

/* ---------- service: remove / clear / folder ---------- */

test('remove deletes job + index (+file on request); clearFinished keeps index', async (t) => {
    const { service } = await makeService(t, {
        handlers: [successHandler('one.mp4'), successHandler('two.mp4')],
    });
    service.enqueue([
        item(),
        item({ key: 'p1/c1/v2', url: 'https://www.youtube.com/watch?v=v2' }),
    ]);
    await waitFor(() => service.snapshot().jobs.every((j) => j.state === 'done'), 'both done');
    const [one, two] = service.snapshot().jobs;

    service.remove(one.id, { deleteFile: true });
    assert.equal(fs.existsSync(one.file), false);
    assert.equal(service.snapshot().index['p1/c1/v1'], undefined);
    assert.equal(service.snapshot().jobs.length, 1);

    service.clearFinished();
    assert.equal(service.snapshot().jobs.length, 0);
    assert.equal(service.snapshot().index['p1/c1/v2'].file, two.file);
    assert.ok(fs.existsSync(two.file));
});

test('setFolderPath persists via setFolder and steers new jobs', async (t) => {
    const chosen = [];
    const { service, calls, root } = await makeService(t, {
        setFolder: (p) => chosen.push(p),
    });
    const newFolder = path.join(root, 'elsewhere');
    const snap = service.setFolderPath(newFolder);
    assert.equal(snap.folder, newFolder);
    assert.deepEqual(chosen, [newFolder]);

    service.enqueue([item()]);
    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'done');
    assert.ok(calls[0].args.includes(newFolder));
    assert.ok(service.snapshot().jobs[0].file.startsWith(newFolder));
});

/* ---------- service: persistence across restarts ---------- */

test('init: downloading→paused, vanished index files dropped, queue kept', async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rukn-downloads-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dataDir = path.join(root, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    const keptFile = path.join(root, 'kept.mp4');
    fs.writeFileSync(keptFile, 'media');
    fs.writeFileSync(path.join(dataDir, 'downloads.json'), JSON.stringify({
        jobs: [
            { id: 'j1', key: 'p/c/v1', title: 'A', url: 'https://youtu.be/v1', state: 'downloading', pct: 55 },
            { id: 'j2', key: 'p/c/v2', title: 'B', url: 'https://youtu.be/v2', state: 'queued', pct: 0 },
        ],
        index: {
            'p/c/kept': { key: 'p/c/kept', file: keptFile, size: 5, title: 'K' },
            'p/c/gone': { key: 'p/c/gone', file: path.join(root, 'gone.mp4'), size: 5, title: 'G' },
        },
    }));

    const { spawnFn, calls } = makeSpawn([]);
    const service = new DownloadsService({
        dataDir,
        getFolder: () => root,
        engineResolver: () => null, /* no engine: queued job must stay queued */
        spawnFn,
    });
    const snap = await service.init();
    assert.equal(snap.jobs.find((j) => j.id === 'j1').state, 'paused');
    assert.equal(snap.jobs.find((j) => j.id === 'j1').pct, 55);
    assert.equal(snap.jobs.find((j) => j.id === 'j2').state, 'queued');
    assert.deepEqual(Object.keys(snap.index), ['p/c/kept']);
    assert.equal(calls.length, 0);
});

test('index survives a restart and still dedupes', async (t) => {
    const { service, dataDir, folder } = await makeService(t);
    service.enqueue([item()]);
    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'done');

    const { spawnFn, calls } = makeSpawn([]);
    const restarted = new DownloadsService({
        dataDir,
        getFolder: () => folder,
        engineResolver: () => ({ cmd: 'tuneget', argsPrefix: [] }),
        spawnFn,
    });
    await restarted.init();
    assert.equal(restarted.snapshot().usage.count, 1);
    const res = restarted.enqueue([item()]);
    assert.equal(res.added.length, 0);
    assert.deepEqual(res.skipped.map((s) => s.reason), ['already-downloaded']);
    assert.equal(calls.length, 0);
});

test('emit fires with snapshots on enqueue, progress and completion', async (t) => {
    const { service, emitted } = await makeService(t);
    emitted.length = 0;
    service.enqueue([item()]);
    await waitFor(() => service.snapshot().jobs[0].state === 'done', 'done');
    const states = emitted.map((s) => s.jobs[0] && s.jobs[0].state);
    assert.ok(states.includes('queued'));
    assert.ok(states.includes('downloading'));
    assert.equal(states[states.length - 1], 'done');
});
