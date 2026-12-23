import { test } from 'node:test';
import assert from 'node:assert';

import {
    AUDIO_FORMATS, QUALITY_OPTIONS, buildEnqueueItems, downloadChoiceLabelAr,
    fileExtension, fileUrlFor, formatBytesAr, formatEtaAr, formatSpeedAr,
    isDownloadable, jobErrorLabelAr, jobStateLabelAr, localEntryFor,
    mediaKindFor, mergeSnapshotIndex, normalizeDownloadDefaults,
    qualityLabelAr, qualityOptionsFromInfo,
} from '../renderer/src/lib/downloads.js';

const ytLesson = (over = {}) => ({
    key: 'person/course/abc123',
    personId: 'person',
    courseId: 'course',
    videoId: 'abc123',
    title: 'الدرس الأول',
    thumbnail: 'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
    source: 'youtube',
    youtubeUrl: 'https://www.youtube.com/watch?v=abc123',
    sourceUrl: 'https://www.youtube.com/watch?v=abc123',
    localFile: null,
    downloadState: 'none',
    ...over,
});

test('QUALITY_OPTIONS / AUDIO_FORMATS mirror the engine quality set', () => {
    assert.deepStrictEqual(
        QUALITY_OPTIONS.map((o) => o.value),
        ['best', 2160, 1440, 1080, 720, 480, 360, 240],
    );
    assert.deepStrictEqual(AUDIO_FORMATS.map((f) => f.value), ['mp3', 'm4a', 'opus']);
    assert.ok(QUALITY_OPTIONS.every((o) => o.label && o.hint));
    assert.strictEqual(qualityLabelAr('best'), 'أفضل جودة');
    assert.strictEqual(qualityLabelAr(720), '720p');
    assert.strictEqual(qualityLabelAr(null), 'أفضل جودة');
});

test('formatBytesAr / formatSpeedAr: Arabic units, honest unknown', () => {
    assert.strictEqual(formatBytesAr(0), '٠ بايت');
    assert.strictEqual(formatBytesAr(512), '٥١٢ بايت');
    assert.strictEqual(formatBytesAr(1536), '١٫٥ كيلوبايت');
    assert.strictEqual(formatBytesAr(5 * 1024 * 1024), '٥ ميجابايت');
    assert.strictEqual(formatBytesAr(2.4 * 1024 * 1024 * 1024), '٢٫٤ جيجابايت');
    assert.strictEqual(formatBytesAr(null), '—');
    assert.strictEqual(formatBytesAr(-1), '—');
    assert.strictEqual(formatBytesAr('nope'), '—');
    assert.strictEqual(formatSpeedAr(2.4 * 1024 * 1024), '٢٫٤ ميجابايت/ثانية');
    assert.strictEqual(formatSpeedAr(0), '—');
    assert.strictEqual(formatSpeedAr(undefined), '—');
});

test('formatEtaAr: seconds, minutes, hours, unknown', () => {
    assert.strictEqual(formatEtaAr(null), '—');
    assert.strictEqual(formatEtaAr(-5), '—');
    assert.strictEqual(formatEtaAr(2), 'يكاد يكتمل');
    assert.strictEqual(formatEtaAr(30), 'متبقٍّ ٣٠ ثانية');
    assert.strictEqual(formatEtaAr(60), 'متبقٍّ دقيقة واحدة');
    assert.strictEqual(formatEtaAr(300), 'متبقٍّ ٥ دقائق');
    assert.strictEqual(formatEtaAr(3600), 'متبقٍّ ساعة واحدة');
    assert.strictEqual(formatEtaAr(3720), 'متبقٍّ ساعة واحدة ودقيقتان');
    assert.strictEqual(formatEtaAr(7200), 'متبقٍّ ساعتان');
});

test('jobStateLabelAr covers every queue state', () => {
    assert.strictEqual(jobStateLabelAr('queued'), 'في الانتظار');
    assert.strictEqual(jobStateLabelAr('downloading'), 'جارٍ التنزيل');
    assert.strictEqual(jobStateLabelAr('paused'), 'متوقف مؤقتًا');
    assert.strictEqual(jobStateLabelAr('done'), 'اكتمل');
    assert.strictEqual(jobStateLabelAr('error'), 'فشل التنزيل');
    assert.strictEqual(jobStateLabelAr('cancelled'), 'أُلغي');
    assert.strictEqual(jobStateLabelAr('whatever'), 'غير معروف');
});

test('jobErrorLabelAr maps engine errors to Arabic, never echoes raw text', () => {
    assert.match(jobErrorLabelAr('ERROR: Private video'), /غير متاح/);
    assert.match(jobErrorLabelAr('Connection timed out'), /انقطع الاتصال/);
    assert.match(jobErrorLabelAr('No space left on device'), /المساحة/);
    assert.match(jobErrorLabelAr('ffmpeg postprocess failed'), /معالجته/);
    assert.match(jobErrorLabelAr('something else entirely'), /حدث خطأ/);
    assert.match(jobErrorLabelAr(''), /حدث خطأ/);
});

test('isDownloadable: youtube/soundcloud yes, telegram and URL-less no', () => {
    assert.deepStrictEqual(isDownloadable(ytLesson()), { ok: true, reason: '' });

    const soundcloud = ytLesson({
        source: 'soundcloud', youtubeUrl: null,
        sourceUrl: 'https://soundcloud.com/x/y',
    });
    assert.strictEqual(isDownloadable(soundcloud).ok, true);

    const telegram = ytLesson({
        source: 'telegram', youtubeUrl: null, sourceUrl: 'https://t.me/channel/42',
    });
    const verdict = isDownloadable(telegram);
    assert.strictEqual(verdict.ok, false);
    assert.match(verdict.reason, /غير قابلة للتنزيل من هنا/);
    assert.match(verdict.reason, /تيليجرام/);

    assert.strictEqual(isDownloadable(ytLesson({ youtubeUrl: null, sourceUrl: null })).ok, false);
    assert.strictEqual(isDownloadable(ytLesson({ youtubeUrl: 'not a url', sourceUrl: null })).ok, false);
    assert.strictEqual(isDownloadable(null).ok, false);
    /* Already on disk stays downloadable (another quality/format). */
    assert.strictEqual(isDownloadable(ytLesson({ localFile: '/tmp/a.mp4' })).ok, true);
});

test('qualityOptionsFromInfo: best + deduped heights with merged sizes', () => {
    const info = {
        title: 'درس',
        duration: 1800,
        formats: [
            { format_id: '140', vcodec: 'none', acodec: 'mp4a', filesize: 10_000_000 },
            { format_id: '137', height: 1080, vcodec: 'avc1', acodec: 'none', filesize: 90_000_000 },
            { format_id: '248', height: 1080, vcodec: 'vp9', acodec: 'none', filesize: 70_000_000 },
            { format_id: '136', height: 720, vcodec: 'avc1', acodec: 'none', filesize_approx: 40_000_000 },
            { format_id: '18', height: 360, vcodec: 'avc1', acodec: 'mp4a', filesize: 20_000_000 },
            { format_id: 'sb0', vcodec: 'none', acodec: 'none' },
        ],
    };
    const options = qualityOptionsFromInfo(info);
    assert.deepStrictEqual(options.map((o) => o.value), ['best', 1080, 720, 360]);
    /* 1080 keeps the larger video track + best audio it merges with. */
    assert.strictEqual(options[1].size, 100_000_000);
    assert.strictEqual(options[0].size, 100_000_000, 'best is sized as the tallest');
    assert.strictEqual(options[0].height, 1080);
    assert.strictEqual(options[2].size, 50_000_000, 'approx size + audio');
    assert.strictEqual(options[3].size, 20_000_000, 'progressive format already has audio');
    assert.ok(options.every((o) => o.exact && o.label));
});

test('qualityOptionsFromInfo: simplified shapes and empty inputs', () => {
    const simple = qualityOptionsFromInfo({
        qualities: [
            { height: 480, size: 30_000_000 },
            { quality: '720p', size: 50_000_000 },
            { height: 720, size: 45_000_000 },
        ],
    });
    assert.deepStrictEqual(simple.map((o) => o.value), ['best', 720, 480]);
    assert.strictEqual(simple[1].size, 50_000_000, 'deduped height keeps largest size');

    const noSizes = qualityOptionsFromInfo({ formats: [{ height: 720, vcodec: 'avc1', acodec: 'mp4a' }] });
    assert.deepStrictEqual(noSizes.map((o) => o.value), ['best', 720]);
    assert.strictEqual(noSizes[1].size, null, 'unknown size stays null, never invented');

    /* Service-prepared qualityOptions (selectFormats) win verbatim. */
    const prepared = qualityOptionsFromInfo({
        formats: [{ height: 360, size: 5 }],
        qualityOptions: [
            { quality: 'best', label: 'أفضل جودة', height: 720, size: 50_000_000 },
            { quality: '720', label: '720p', height: 720, size: 50_000_000 },
            { quality: '360', label: '360p', height: 360, size: null },
        ],
    });
    assert.deepStrictEqual(prepared.map((o) => o.value), ['best', 720, 360]);
    assert.strictEqual(prepared[0].hint, 'حتى 720p');
    assert.strictEqual(prepared[2].size, null);
    /* A lone height-less best = no formats reported → standard fallback. */
    assert.deepStrictEqual(
        qualityOptionsFromInfo({ qualityOptions: [{ quality: 'best', height: null, size: null }] }),
        [],
    );

    assert.deepStrictEqual(qualityOptionsFromInfo(null), []);
    assert.deepStrictEqual(qualityOptionsFromInfo({}), []);
    assert.deepStrictEqual(qualityOptionsFromInfo({ formats: [{ vcodec: 'none', acodec: 'opus' }] }), []);
});

test('buildEnqueueItems: filters telegram/dupes, carries course context', () => {
    const items = buildEnqueueItems([
        ytLesson(),
        ytLesson({ key: 'person/course/tg1', source: 'telegram', youtubeUrl: null, sourceUrl: 'https://t.me/c/1' }),
        ytLesson(), /* duplicate key */
        ytLesson({
            key: 'person/course/sc1', source: 'soundcloud', youtubeUrl: null,
            sourceUrl: 'https://soundcloud.com/x/y', title: 'درس صوتي',
        }),
        null,
    ], { courseTitle: 'الدورة الأولى', personName: 'الشيخ فلان' });

    assert.strictEqual(items.length, 2);
    assert.deepStrictEqual(items[0], {
        key: 'person/course/abc123',
        title: 'الدرس الأول',
        thumbnail: 'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
        source: 'youtube',
        url: 'https://www.youtube.com/watch?v=abc123',
        courseTitle: 'الدورة الأولى',
        personName: 'الشيخ فلان',
    });
    assert.strictEqual(items[1].url, 'https://soundcloud.com/x/y');

    /* Model-carried names win over the shared context. */
    const own = buildEnqueueItems([ytLesson({ courseTitle: 'دورة الدرس' })], { courseTitle: 'أخرى' });
    assert.strictEqual(own[0].courseTitle, 'دورة الدرس');
    assert.deepStrictEqual(buildEnqueueItems(null), []);
});

test('localEntryFor normalizes string/object entries, null when online', () => {
    const model = ytLesson();
    assert.strictEqual(localEntryFor({}, model), null);
    assert.strictEqual(localEntryFor(null, model), null);
    assert.deepStrictEqual(
        localEntryFor({ [model.key]: '/home/user/درس.mp4' }, model),
        { file: '/home/user/درس.mp4', quality: null, mode: null, size: null, downloadedAt: null },
    );
    assert.deepStrictEqual(
        localEntryFor({ [model.key]: { file: '/tmp/a.mp3', quality: null, mode: 'audio', size: 123, downloadedAt: 42 } }, model),
        { file: '/tmp/a.mp3', quality: null, mode: 'audio', size: 123, downloadedAt: 42 },
    );
    assert.strictEqual(localEntryFor({ [model.key]: { quality: 720 } }, model), null, 'no file → not local');
});

test('mergeSnapshotIndex: snapshot index wins, done jobs fill gaps, no mutation', () => {
    const base = {
        'p/c/old': '/tmp/old.mp4',
        'p/c/keep': { file: '/tmp/keep.mp4', quality: 360, mode: 'video', size: 10, downloadedAt: 1 },
    };
    const snapshot = {
        index: { 'p/c/old': { file: '/tmp/old-720.mp4', quality: 720, mode: 'video', size: 20, downloadedAt: 2 } },
        jobs: [
            { key: 'p/c/new', state: 'done', file: '/tmp/new.mp3', mode: 'audio', size: 30, createdAt: 3 },
            { key: 'p/c/keep', state: 'done', file: '/tmp/keep-other.mp4', mode: 'video', size: 99 },
            { key: 'p/c/busy', state: 'downloading', file: '/tmp/partial.mp4' },
            { key: 'p/c/failed', state: 'error', file: null },
        ],
    };
    const merged = mergeSnapshotIndex(base, snapshot);
    assert.strictEqual(merged['p/c/old'].file, '/tmp/old-720.mp4');
    assert.strictEqual(merged['p/c/old'].quality, 720);
    assert.strictEqual(merged['p/c/keep'].file, '/tmp/keep.mp4', 'existing entry not clobbered by a job');
    assert.deepStrictEqual(merged['p/c/new'], {
        file: '/tmp/new.mp3', quality: null, mode: 'audio', size: 30, downloadedAt: 3,
    });
    assert.strictEqual(merged['p/c/busy'], undefined, 'in-progress job is not local yet');
    assert.strictEqual(merged['p/c/failed'], undefined);
    assert.strictEqual(base['p/c/old'], '/tmp/old.mp4', 'inputs not mutated');

    /* Bare jobs array is accepted too. */
    const fromJobs = mergeSnapshotIndex(null, snapshot.jobs);
    assert.strictEqual(fromJobs['p/c/new'].file, '/tmp/new.mp3');
    assert.deepStrictEqual(mergeSnapshotIndex(null, null), {});
});

test('mediaKindFor / fileExtension: playable, audio, honest external', () => {
    assert.strictEqual(mediaKindFor('/tmp/a.mp4'), 'video');
    assert.strictEqual(mediaKindFor('/tmp/a.WEBM'), 'video');
    assert.strictEqual(mediaKindFor('/tmp/a.mp3'), 'audio');
    assert.strictEqual(mediaKindFor('/tmp/a.opus'), 'audio');
    assert.strictEqual(mediaKindFor('/tmp/a.mkv'), 'external');
    assert.strictEqual(mediaKindFor('/tmp/noext', 'audio'), 'audio');
    assert.strictEqual(mediaKindFor('/tmp/noext'), 'video');
    assert.strictEqual(fileExtension('/tmp/درس.M4A'), 'm4a');
    assert.strictEqual(fileExtension('/tmp/noext'), '');
});

test('fileUrlFor encodes Arabic/spaces/# and handles Windows + UNC paths', () => {
    assert.strictEqual(
        fileUrlFor('/home/user/تنزيلات/الدرس #1.mp4'),
        'rukn://local-media/home/user/%D8%AA%D9%86%D8%B2%D9%8A%D9%84%D8%A7%D8%AA/%D8%A7%D9%84%D8%AF%D8%B1%D8%B3%20%231.mp4',
    );
    assert.strictEqual(fileUrlFor('C:\\Users\\mo\\My Courses\\a b.mp3'), 'rukn://local-media/C:/Users/mo/My%20Courses/a%20b.mp3');
    assert.strictEqual(fileUrlFor('\\\\nas\\share\\a.mp4'), 'rukn://local-media/nas/share/a.mp4');
    assert.strictEqual(fileUrlFor('file:///tmp/a.mp4'), 'rukn://local-media/tmp/a.mp4');
    assert.strictEqual(fileUrlFor(''), '');
    assert.strictEqual(fileUrlFor(null), '');
});

test('normalizeDownloadDefaults: settings strings → sheet values, honest fallbacks', () => {
    assert.deepStrictEqual(
        normalizeDownloadDefaults({
            courses_download_folder: '/home/mo/محاضرات',
            courses_download_mode: 'audio',
            courses_download_quality: '480',
            courses_download_afmt: 'opus',
        }),
        { folder: '/home/mo/محاضرات', mode: 'audio', quality: 480, afmt: 'opus' },
    );
    assert.deepStrictEqual(
        normalizeDownloadDefaults({ courses_download_quality: 'best' }),
        { folder: null, mode: 'video', quality: 'best', afmt: 'mp3' },
    );
    /* Garbage / missing settings land on the settings-service defaults. */
    assert.deepStrictEqual(
        normalizeDownloadDefaults({
            courses_download_folder: 42,
            courses_download_mode: 'weird',
            courses_download_quality: '9999',
            courses_download_afmt: 'flac',
        }),
        { folder: null, mode: 'video', quality: 720, afmt: 'mp3' },
    );
    assert.deepStrictEqual(
        normalizeDownloadDefaults(null),
        { folder: null, mode: 'video', quality: 720, afmt: 'mp3' },
    );
    /* Numeric quality (already-normalized defaults) round-trips. */
    assert.strictEqual(normalizeDownloadDefaults({ courses_download_quality: 360 }).quality, 360);
});

test('downloadChoiceLabelAr names type, quality/format and folder before starting', () => {
    assert.strictEqual(
        downloadChoiceLabelAr({ mode: 'video', quality: 720, folder: '/home/mo/محاضرات' }),
        'فيديو بجودة 720p — يُحفظ في: /home/mo/محاضرات',
    );
    assert.strictEqual(
        downloadChoiceLabelAr({ mode: 'video', quality: 'best', folder: null }),
        'فيديو بأفضل جودة متاحة — يُحفظ في المجلد الافتراضي للتنزيلات',
    );
    assert.strictEqual(
        downloadChoiceLabelAr({ mode: 'audio', afmt: 'm4a', folder: '/tmp/x' }),
        'صوت فقط بصيغة M4A — يُحفظ في: /tmp/x',
    );
    assert.match(downloadChoiceLabelAr({ mode: 'audio', afmt: 'nope' }), /صوت فقط بصيغة MP3/);
});
