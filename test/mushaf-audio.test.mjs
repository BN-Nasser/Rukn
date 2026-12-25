/* Mushaf ayah audio: selected-range playback, repeat/speed logic,
 * reciter catalog (licensed Hafs per-ayah, qiraat excluded), and the
 * wiring that fixes "selected ayahs played the whole surah". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    AYAH_COUNTS, TOTAL_AYAHS, AYAH_RECITERS, SURAH_ONLY_RIWAYAT,
    CONTENT_PACKAGES, EXCLUDED_PACKAGES, SPEEDS, expandRange, surahRange, juzRange, surahsInJuz,
    globalIndex, fromGlobal, nextAyah, prevAyah, juzOfAyah,
    createQueueState, advanceQueue, stepQueue, queueCurrent,
    ayahAudioUrl, ayahReciterById, qualityOf, ayahLocalKey,
    normalizeAudioSettings, estimateAyahBytes, formatBytes, rangeLabel,
} from '../renderer/src/lib/mushaf-audio.js';
import { highlightSpans } from '../renderer/src/lib/qcf-reader.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('ayah counts cover the whole mushaf', () => {
    assert.equal(AYAH_COUNTS.length, 114);
    assert.equal(TOTAL_AYAHS, 6236);
    assert.equal(AYAH_COUNTS[1], 286);
    assert.equal(globalIndex(2, 137), 144);
    assert.deepEqual(fromGlobal(144), { s: 2, a: 137 });
    assert.deepEqual(fromGlobal(6236), { s: 114, a: 6 });
});

test('selected range 137-138 expands to exactly those ayahs', () => {
    assert.deepEqual(expandRange({ s: 2, a: 137 }, { s: 2, a: 138 }),
        [{ s: 2, a: 137 }, { s: 2, a: 138 }]);
    /* reversed endpoints swap, cross-surah ranges walk surahs */
    assert.deepEqual(expandRange({ s: 2, a: 138 }, { s: 2, a: 137 }),
        [{ s: 2, a: 137 }, { s: 2, a: 138 }]);
    assert.deepEqual(expandRange({ s: 1, a: 6 }, { s: 2, a: 2 }),
        [{ s: 1, a: 6 }, { s: 1, a: 7 }, { s: 2, a: 1 }, { s: 2, a: 2 }]);
    assert.equal(surahRange(2).length, 286);
    assert.equal(expandRange({ s: 1, a: 1 }, { s: 114, a: 6 }).length, 6236);
});

test('juz ranges are contiguous and cover the mushaf', () => {
    let total = 0;
    for (let j = 1; j <= 30; j++) {
        const range = juzRange(j);
        total += range.length;
        assert.equal(juzOfAyah(range[0].s, range[0].a), j);
        assert.equal(juzOfAyah(range[range.length - 1].s, range[range.length - 1].a), j);
    }
    assert.equal(total, 6236);
    assert.deepEqual(juzRange(1)[0], { s: 1, a: 1 });
    assert.deepEqual(juzRange(30).at(-1), { s: 114, a: 6 });
    assert.ok(surahsInJuz(30).includes(114));
    assert.deepEqual(nextAyah({ s: 1, a: 7 }), { s: 2, a: 1 });
    assert.deepEqual(prevAyah({ s: 2, a: 1 }), { s: 1, a: 7 });
    assert.equal(nextAyah({ s: 114, a: 6 }), null);
});

test('queue plays the selected range once and stops at its end', () => {
    let st = createQueueState(expandRange({ s: 2, a: 137 }, { s: 2, a: 138 }), {});
    assert.deepEqual(queueCurrent(st), { s: 2, a: 137 });
    let r = advanceQueue(st);
    assert.equal(r.action, 'play');
    assert.deepEqual(r.ayah, { s: 2, a: 138 });
    r = advanceQueue(r.state);
    assert.equal(r.action, 'done');
    assert.equal(r.state.done, true);
});

test('repeat each ayah, then repeat the range, with rounds', () => {
    let st = createQueueState([{ s: 2, a: 137 }, { s: 2, a: 138 }],
        { repeatEach: 2, repeatRange: 3, delaySec: 2 });
    const played = [queueCurrent(st)];
    for (let i = 0; i < 20 && !st.done; i++) {
        const r = advanceQueue(st);
        st = r.state;
        if (r.action === 'play') played.push(r.ayah);
    }
    assert.equal(played.length, 2 * 2 * 3);
    assert.deepEqual(played.slice(0, 4),
        [{ s: 2, a: 137 }, { s: 2, a: 137 }, { s: 2, a: 138 }, { s: 2, a: 138 }]);
    assert.equal(st.delaySec, 2);
});

test('infinite repeat never finishes; manual step clamps', () => {
    let st = createQueueState([{ s: 112, a: 1 }], { repeatEach: 'inf' });
    for (let i = 0; i < 50; i++) st = advanceQueue(st).state;
    assert.equal(st.done, false);
    st = createQueueState(expandRange({ s: 2, a: 137 }, { s: 2, a: 138 }), {});
    assert.deepEqual(queueCurrent(stepQueue(st, -1)), { s: 2, a: 137 });
    assert.deepEqual(queueCurrent(stepQueue(stepQueue(st, 1), 1)), { s: 2, a: 138 });
});

test('catalog: licensed Hafs per-ayah only, no unlicensed qiraat', () => {
    assert.ok(AYAH_RECITERS.length >= 15);
    assert.ok(AYAH_RECITERS.every((r) => r.riwaya === 'حفص عن عاصم'));
    const styles = new Set(AYAH_RECITERS.map((r) => r.style));
    assert.ok(styles.has('مرتل') && styles.has('مجود') && styles.has('معلم'));
    const alafasy = ayahReciterById('alafasy');
    assert.equal(ayahAudioUrl(alafasy, 128, 2, 137),
        'https://cdn.islamic.network/quran/audio/128/ar.alafasy/144.mp3');
    assert.equal(qualityOf(alafasy, 0).bitrate, 128); // default = highest
    assert.equal(qualityOf(alafasy, 64).edition, 'ar.alafasy');
    assert.equal(ayahLocalKey(alafasy, 128), 'alafasy-128');
    /* Warsh/Qalun/Duri excluded: no clearly licensed source */
    assert.ok(SURAH_ONLY_RIWAYAT.some((x) => x.includes('ورش')));
    assert.ok(!AYAH_RECITERS.some((r) => r.riwaya !== 'حفص عن عاصم'));
    for (const r of AYAH_RECITERS) {
        for (const q of r.qualities) assert.match(q.edition, /^ar\.[a-z0-9-]+$/);
    }
    /* content packs: credited tafsir/translations; AI + qiraat excluded */
    assert.ok(CONTENT_PACKAGES.length >= 15);
    assert.ok(CONTENT_PACKAGES.every((x) => x.credit && x.name));
    assert.ok(EXCLUDED_PACKAGES.some((x) => x.name.includes('ذكاء اصطناعي')));
    assert.ok(EXCLUDED_PACKAGES.some((x) => x.name.includes('قراءات')));
});

test('settings normalize: speed ladder, repeats, stop-at, defaults', () => {
    assert.deepEqual(SPEEDS, [0.5, 0.75, 1, 1.25, 1.5, 2]);
    const cfg = normalizeAudioSettings({
        mushaf_audio_speed: 1.5, mushaf_repeat_each: 'inf',
        mushaf_repeat_range: 3, mushaf_audio_delay: 2,
        mushaf_audio_stop_at: 'page', mushaf_audio_follow: false,
    });
    assert.equal(cfg.speed, 1.5);
    assert.equal(cfg.repeatEach, 'inf');
    assert.equal(cfg.repeatRange, 3);
    assert.equal(cfg.delaySec, 2);
    assert.equal(cfg.stopAt, 'page');
    assert.equal(cfg.autoFollow, false);
    const bad = normalizeAudioSettings({ mushaf_audio_speed: 9, mushaf_repeat_each: 7 });
    assert.equal(bad.speed, 1);
    assert.equal(bad.repeatEach, 1);
    assert.equal(bad.reciterId, 'alafasy');
});

test('size estimate and labels are sane', () => {
    const whole128 = estimateAyahBytes(128, 6236);
    assert.ok(whole128 > 1e9 && whole128 < 2e9, `whole mushaf ~1.3GB, got ${whole128}`);
    assert.match(formatBytes(whole128), /جيجابايت/);
    assert.match(rangeLabel([{ s: 2, a: 137 }, { s: 2, a: 138 }], () => 'سورة البقرة'),
        /137–138|١٣٧/);
});

test('QCF highlight spans accept a whole selected range', () => {
    const lines = [{ words: [
        { verse_key: '2:137' }, { verse_key: '2:137' },
        { verse_key: '2:138' }, { verse_key: '2:139' },
    ] }];
    assert.deepEqual(highlightSpans(lines, ['2:137', '2:138']), [{ first: 0, last: 2 }]);
    assert.deepEqual(highlightSpans(lines, '2:138'), [{ first: 2, last: 2 }]);
    assert.deepEqual(highlightSpans(lines, []), [null]);
});

test('wiring: mushaf play is per-ayah queue, not whole-surah stream', () => {
    const quran = read('renderer/src/pages/QuranPage.jsx');
    assert.match(quran, /playQueue\(/);
    assert.match(quran, /selectedRange/);
    assert.match(quran, /e\.shiftKey/);
    assert.match(quran, /MushafAudioPanel/);
    assert.doesNotMatch(quran, /بدأت تلاوة السورة/);
    const player = read('renderer/src/components/GlobalPlayer.jsx');
    for (const label of ['الآية السابقة', 'الآية التالية', 'إيقاف نهائي',
        'سرعة التشغيل', 'تكرار كل آية', 'تكرار النطاق', 'وقفة بين التكرار']) {
        assert.ok(player.includes(label), `player has ${label}`);
    }
    const audio = read('renderer/src/lib/audio.jsx');
    assert.match(audio, /playbackRate/);
    assert.match(audio, /rukn:ayah-playing/);
    const service = read('electron/services/audio.service.mjs');
    for (const fn of ['downloadAyahs', 'cancelDownloads', 'probeSizes',
        'storageSummary', 'removeSurah', 'resolveAyah']) {
        assert.ok(service.includes(fn), `audio service has ${fn}`);
    }
});
