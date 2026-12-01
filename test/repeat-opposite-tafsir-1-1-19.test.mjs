import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildRepeatPlan, flattenRange, validateAyahRef, waitMsFor,
    isAyahInRange, RepeatSession, createRepeatSession, createRepeatWizard,
    WAIT_OPTIONS, DEFAULT_PER_AYAH, DEFAULT_PASSAGE_TIMES,
} from '../renderer/src/lib/repeat-audio.js';
import {
    oppositePageOf, normalizeSpread, ayahPageInSpread,
    openTafsir, closeTafsir, prevAyahRef, nextAyahRef, tafsirPageContent,
} from '../renderer/src/lib/opposite-tafsir.js';
import { TAFSIR_OPTIONS } from '../renderer/src/lib/mushaf-fill.js';

/* Verse counts used across the tests (same shape hifz.js takes):
 * only the surahs the tests touch. 1:7, 2:286, 3:200, 113:5, 114:6. */
const COUNTS = { 1: 7, 2: 286, 3: 200, 113: 5, 114: 6 };

/* Fixed durations (ms) so wait fractions are exact. */
const durations = (surah, ayah) => {
    if (surah === 2 && ayah === 1) return 4000;
    if (surah === 2 && ayah === 2) return 2000;
    if (surah === 2 && ayah === 3) return 6000;
    return 4000;
};

/* ---------- repetition wizard: plan expansion ---------- */

test('repeat plan: 3 ayahs × perAyah 2 × passage 2 = 12 plays, in order', () => {
    const plan = buildRepeatPlan({
        start: { surah: 2, ayah: 1 },
        end: { surah: 2, ayah: 3 },
        perAyah: 2,
        wait: 'none',
        passageTimes: 2,
        verseCounts: COUNTS,
    });
    assert.equal(plan.length, 12);
    assert.deepEqual(
        plan.map((p) => `${p.surah}:${p.ayah}`),
        ['2:1', '2:1', '2:2', '2:2', '2:3', '2:3', '2:1', '2:1', '2:2', '2:2', '2:3', '2:3'],
    );
    assert.deepEqual(plan.map((p) => p.passage), [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]);
    assert.deepEqual(plan.map((p) => p.rep), [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2]);
    assert.ok(plan.every((p) => p.of === 2 && p.ofPassages === 2));
    // Default reciter is Alafasy — everyayah URL pattern, 3-digit pads.
    assert.equal(plan[0].audioUrl, 'https://everyayah.com/data/Alafasy_64kbps/002001.mp3');
    assert.equal(plan[2].audioUrl, 'https://everyayah.com/data/Alafasy_64kbps/002002.mp3');
});

test('repeat plan: defaults are perAyah 3, passage 1, wait none', () => {
    assert.equal(DEFAULT_PER_AYAH, 3);
    assert.equal(DEFAULT_PASSAGE_TIMES, 1);
    const plan = buildRepeatPlan({
        start: { surah: 2, ayah: 1 },
        end: { surah: 2, ayah: 2 },
        verseCounts: COUNTS,
    });
    assert.equal(plan.length, 6); // 2 ayahs × 3 × 1
    assert.ok(plan.every((p) => p.waitMs === 0));
    assert.ok(plan.every((p) => p.of === 3 && p.ofPassages === 1));
});

test('repeat plan: reciter without per-ayah audio → audioUrl null (UI falls back)', () => {
    const plan = buildRepeatPlan({
        start: { surah: 2, ayah: 1 },
        end: { surah: 2, ayah: 1 },
        perAyah: 1,
        verseCounts: COUNTS,
        reciterId: 999,
    });
    assert.equal(plan[0].audioUrl, null);
});

test('repeat plan: wait fractions of the just-played ayah duration', () => {
    assert.deepEqual(WAIT_OPTIONS, ['none', 'half', 'same', 'one-and-half']);
    assert.equal(waitMsFor('none', 4000), 0);
    assert.equal(waitMsFor('half', 4000), 2000);
    assert.equal(waitMsFor('same', 4000), 4000);
    assert.equal(waitMsFor('one-and-half', 4000), 6000);
    assert.equal(waitMsFor('half', 2000), 1000);
    assert.equal(waitMsFor('same', undefined), 0); // unknown duration → no wait
    assert.equal(waitMsFor('same', 0), 0);
    assert.throws(() => waitMsFor('double', 4000), RangeError);

    const plan = buildRepeatPlan({
        start: { surah: 2, ayah: 1 },
        end: { surah: 2, ayah: 2 },
        perAyah: 1,
        wait: 'half',
        verseCounts: COUNTS,
        durationProvider: durations,
    });
    assert.equal(plan.length, 2);
    assert.equal(plan[0].waitMs, 2000); // half of 2:1's 4000ms
    assert.equal(plan[1].waitMs, 0); // last play of the plan: nothing follows
});

test('repeat plan: wait uses each ayah’s own duration, unknown → 0', () => {
    const plan = buildRepeatPlan({
        start: { surah: 2, ayah: 1 },
        end: { surah: 2, ayah: 3 },
        perAyah: 1,
        wait: 'same',
        verseCounts: COUNTS,
        durationProvider: () => undefined, // durations not loaded yet
    });
    assert.ok(plan.every((p) => p.waitMs === 0));
});

/* ---------- repetition wizard: validation + cross-surah ranges ---------- */

test('flattenRange: crosses surahs in order (1:6 → 2:2)', () => {
    assert.deepEqual(flattenRange({ surah: 1, ayah: 6 }, { surah: 2, ayah: 2 }, COUNTS), [
        { surah: 1, ayah: 6 },
        { surah: 1, ayah: 7 },
        { surah: 2, ayah: 1 },
        { surah: 2, ayah: 2 },
    ]);
    // Single ayah range.
    assert.deepEqual(flattenRange({ surah: 2, ayah: 5 }, { surah: 2, ayah: 5 }, COUNTS), [
        { surah: 2, ayah: 5 },
    ]);
});

test('validateAyahRef: surah 1–114, ayah exists in its surah', () => {
    assert.deepEqual(validateAyahRef({ surah: 1, ayah: 7 }, COUNTS), { surah: 1, ayah: 7 });
    assert.throws(() => validateAyahRef({ surah: 0, ayah: 1 }, COUNTS), RangeError);
    assert.throws(() => validateAyahRef({ surah: 115, ayah: 1 }, COUNTS), RangeError);
    assert.throws(() => validateAyahRef({ surah: 2, ayah: 0 }, COUNTS), RangeError);
    assert.throws(() => validateAyahRef({ surah: 1, ayah: 8 }, COUNTS), RangeError); // Al-Fatiha has 7
    assert.throws(() => validateAyahRef({ surah: 114, ayah: 7 }, COUNTS), RangeError);
});

test('buildRepeatPlan: rejects end before start, bad counts, bad wait', () => {
    assert.throws(
        () => buildRepeatPlan({ start: { surah: 2, ayah: 3 }, end: { surah: 2, ayah: 1 }, verseCounts: COUNTS }),
        RangeError,
    );
    assert.throws(
        () => buildRepeatPlan({ start: { surah: 3, ayah: 1 }, end: { surah: 2, ayah: 1 }, verseCounts: COUNTS }),
        RangeError,
    );
    assert.throws(
        () => buildRepeatPlan({ start: { surah: 2, ayah: 1 }, end: { surah: 2, ayah: 2 }, perAyah: 0, verseCounts: COUNTS }),
        RangeError,
    );
    assert.throws(
        () => buildRepeatPlan({ start: { surah: 2, ayah: 1 }, end: { surah: 2, ayah: 2 }, perAyah: 11, verseCounts: COUNTS }),
        RangeError,
    );
    assert.throws(
        () => buildRepeatPlan({ start: { surah: 2, ayah: 1 }, end: { surah: 2, ayah: 2 }, passageTimes: 11, verseCounts: COUNTS }),
        RangeError,
    );
    assert.throws(
        () => buildRepeatPlan({ start: { surah: 2, ayah: 1 }, end: { surah: 2, ayah: 2 }, wait: 'twice', verseCounts: COUNTS }),
        RangeError,
    );
    // Crossing surahs without counts cannot know where the surah ends.
    assert.throws(
        () => buildRepeatPlan({ start: { surah: 1, ayah: 7 }, end: { surah: 2, ayah: 1 } }),
        RangeError,
    );
});

/* ---------- repetition wizard: range guard + session state machine ---------- */

test('isAyahInRange: inside, outside, and across surahs', () => {
    const start = { surah: 2, ayah: 1 };
    const end = { surah: 2, ayah: 3 };
    assert.equal(isAyahInRange(2, 1, start, end), true);
    assert.equal(isAyahInRange(2, 3, start, end), true);
    assert.equal(isAyahInRange(2, 4, start, end), false);
    assert.equal(isAyahInRange(1, 7, start, end), false);
    assert.equal(isAyahInRange(3, 1, start, end), false);
    // Cross-surah range: 1:7–2:1 includes 2:1 but not 1:6.
    assert.equal(isAyahInRange(2, 1, { surah: 1, ayah: 7 }, { surah: 2, ayah: 1 }), true);
    assert.equal(isAyahInRange(1, 6, { surah: 1, ayah: 7 }, { surah: 2, ayah: 1 }), false);
    assert.equal(isAyahInRange(0, 1, start, end), false); // invalid ref: outside
});

test('RepeatSession: current/next/isFinished/progress, stop() ends it', () => {
    const plan = buildRepeatPlan({
        start: { surah: 2, ayah: 1 },
        end: { surah: 2, ayah: 2 },
        perAyah: 2,
        verseCounts: COUNTS,
    });
    assert.equal(plan.length, 4);
    const session = createRepeatSession(plan, { start: { surah: 2, ayah: 1 }, end: { surah: 2, ayah: 2 } });
    assert.ok(session instanceof RepeatSession);
    assert.equal(session.isFinished(), false);
    assert.deepEqual(session.current(), plan[0]);
    assert.deepEqual(session.progress(), { played: 0, total: 4, remaining: 4, percent: 0, finished: false, stopped: false });
    assert.deepEqual(session.next(), plan[1]);
    assert.equal(session.progress().played, 1);
    assert.equal(session.progress().percent, 25);
    assert.equal(session.isAyahInRange(2, 2), true);
    assert.equal(session.isAyahInRange(2, 3), false); // navigation outside the range is blocked
    session.next();
    session.next();
    assert.deepEqual(session.next(), null); // past the last play
    assert.equal(session.isFinished(), true);
    assert.equal(session.current(), null);
    assert.equal(session.progress().percent, 100);

    const session2 = createRepeatSession(plan, { start: { surah: 2, ayah: 1 }, end: { surah: 2, ayah: 2 } });
    session2.next();
    const stopped = session2.stop();
    assert.equal(session2.isFinished(), true);
    assert.equal(session2.isStopped(), true);
    assert.equal(session2.current(), null);
    assert.equal(stopped.stopped, true);
    assert.equal(stopped.played, 1);
});

test('createRepeatWizard: steps 1→4, build() summary, reset()', () => {
    const wizard = createRepeatWizard({ verseCounts: COUNTS, durationProvider: durations });
    assert.equal(wizard.step, 1);
    assert.throws(() => wizard.setEnd({ surah: 2, ayah: 3 }), RangeError); // step 1 first
    wizard.setStart({ surah: 2, ayah: 1 });
    assert.equal(wizard.step, 2);
    assert.throws(() => wizard.setEnd({ surah: 1, ayah: 7 }), RangeError); // before start
    wizard.setEnd({ surah: 2, ayah: 3 });
    assert.equal(wizard.step, 3);
    wizard.setOptions({ perAyah: 2, wait: 'half', passageTimes: 2 });
    assert.equal(wizard.step, 4);
    const { plan, session, summary } = wizard.build();
    assert.equal(plan.length, 12);
    assert.equal(summary.ayahCount, 3);
    assert.equal(summary.totalPlays, 12);
    assert.equal(summary.perAyah, 2);
    assert.equal(summary.passageTimes, 2);
    assert.equal(session.isFinished(), false);
    assert.equal(session.current().surah, 2);
    wizard.reset();
    assert.equal(wizard.step, 1);
    assert.equal(wizard.start, null);
    assert.throws(() => wizard.build(), RangeError);
});

/* ---------- opposite-page tafsir: mapping ---------- */

test('oppositePageOf: right ↔ left, rejects anything else', () => {
    assert.equal(oppositePageOf('right'), 'left');
    assert.equal(oppositePageOf('left'), 'right');
    assert.throws(() => oppositePageOf('middle'), RangeError);
    assert.throws(() => oppositePageOf(''), RangeError);
});

test('normalizeSpread: accepts object or [right, left], rejects bad pages', () => {
    assert.deepEqual(normalizeSpread({ right: 1, left: 2 }), { right: 1, left: 2 });
    assert.deepEqual(normalizeSpread([1, 2]), { right: 1, left: 2 });
    assert.throws(() => normalizeSpread({ right: 2, left: 2 }), RangeError); // same page twice
    assert.throws(() => normalizeSpread({ right: 0, left: 2 }), RangeError);
    assert.throws(() => normalizeSpread({ right: 1, left: 605 }), RangeError);
});

test('ayahPageInSpread: page 1 is right, page 2 is left in spread 1/2', () => {
    // Page 1 starts 1:1, page 2 starts 2:1 (canonical 604-page model).
    assert.equal(ayahPageInSpread({ right: 1, left: 2 }, 1, 1), 'right');
    assert.equal(ayahPageInSpread({ right: 1, left: 2 }, 2, 1), 'left');
    assert.equal(ayahPageInSpread({ right: 1, left: 2 }, 2, 5), 'left');
    assert.equal(ayahPageInSpread({ right: 1, left: 2 }, 3, 1), null); // page 50, not in spread
});

/* ---------- opposite-page tafsir: open / close / restore ---------- */

test('openTafsir: ayah on right page → tafsir replaces LEFT page', () => {
    const state = openTafsir({ spread: { right: 1, left: 2 }, ayahSurah: 1, ayahNo: 1, tafsirId: 'mouaser' });
    assert.equal(state.ayahPage, 'right');
    assert.equal(state.ayahPageNumber, 1);
    assert.equal(state.tafsirPage, 'left');
    assert.equal(state.replacedPageNumber, 2);
    assert.deepEqual(state.ayah, { surah: 1, ayah: 1 });
    assert.equal(state.tafsirId, 'mouaser');
    // The ayah's own page stays: the replaced page is never the ayah's page.
    assert.notEqual(state.replacedPageNumber, state.ayahPageNumber);
});

test('openTafsir: ayah on left page → tafsir replaces RIGHT page', () => {
    const state = openTafsir({ spread: { right: 1, left: 2 }, ayahSurah: 2, ayahNo: 1, tafsirId: 'jalalayn' });
    assert.equal(state.ayahPage, 'left');
    assert.equal(state.ayahPageNumber, 2);
    assert.equal(state.tafsirPage, 'right');
    assert.equal(state.replacedPageNumber, 1);
    assert.equal(state.tafsirId, 'jalalayn');
});

test('openTafsir: close()/Esc restores the EXACT same page pair', () => {
    const spread = { right: 1, left: 2 };
    const state = openTafsir({ spread, ayahSurah: 1, ayahNo: 3 });
    assert.deepEqual(state.restoreSpread, spread);
    assert.deepEqual(state.close(), spread);
    assert.deepEqual(closeTafsir(state), spread);
    // Array spreads come back as arrays, in the same order.
    const arrayState = openTafsir({ spread: [1, 2], ayahSurah: 2, ayahNo: 2 });
    assert.deepEqual(arrayState.restoreSpread, [1, 2]);
    assert.deepEqual(arrayState.close(), [1, 2]);
    assert.throws(() => closeTafsir(null), RangeError);
    assert.throws(() => closeTafsir({}), RangeError);
});

test('openTafsir: ayah outside the spread, or bad spread, throws', () => {
    assert.throws(
        () => openTafsir({ spread: { right: 1, left: 2 }, ayahSurah: 3, ayahNo: 1 }),
        RangeError,
    );
    assert.throws(
        () => openTafsir({ spread: { right: 1, left: 1 }, ayahSurah: 1, ayahNo: 1 }),
        RangeError,
    );
    assert.throws(
        () => openTafsir({ spread: { right: 1, left: 2 }, ayahSurah: 115, ayahNo: 1 }),
        RangeError,
    );
});

/* ---------- opposite-page tafsir: prev/next ayah + content ---------- */

test('prev/next ayah: cross surah boundaries, 1:1 first, 114:6 last', () => {
    assert.equal(prevAyahRef(1, 1, COUNTS), null); // first ayah of the Quran
    assert.equal(nextAyahRef(114, 6, COUNTS), null); // last ayah of the Quran
    assert.deepEqual(prevAyahRef(2, 1, COUNTS), { surah: 1, ayah: 7 });
    assert.deepEqual(nextAyahRef(2, 286, COUNTS), { surah: 3, ayah: 1 });
    assert.deepEqual(prevAyahRef(114, 1, COUNTS), { surah: 113, ayah: 5 });
    assert.deepEqual(nextAyahRef(113, 5, COUNTS), { surah: 114, ayah: 1 });
    assert.deepEqual(prevAyahRef(2, 5, COUNTS), { surah: 2, ayah: 4 });
    assert.deepEqual(nextAyahRef(2, 5, COUNTS), { surah: 2, ayah: 6 });
    // Without counts a boundary cannot be known — null, never a guess.
    assert.equal(prevAyahRef(2, 1), null);
    assert.equal(nextAyahRef(2, 286), null);
});

test('tafsirPageContent: shape, surah title, source, prev/next', () => {
    const content = tafsirPageContent({
        surah: 2,
        ayah: 1,
        ayahText: 'الم',
        tafsirText: 'تفسير الآية…',
        tafsirId: 'mouaser',
        allTafsirOptions: TAFSIR_OPTIONS,
        surahName: 'البقرة',
        verseCounts: COUNTS,
    });
    assert.equal(content.title, 'البقرة');
    assert.equal(content.ayahLabel, 'الآية 1 من البقرة');
    assert.equal(content.ayahText, 'الم');
    assert.equal(content.tafsirText, 'تفسير الآية…');
    assert.equal(content.tafsirName, 'التفسير الميسر');
    assert.ok(content.sourceName.includes('التفسير الميسر'));
    assert.deepEqual(content.prevAyah, { surah: 1, ayah: 7 });
    assert.deepEqual(content.nextAyah, { surah: 2, ayah: 2 });

    const jalalayn = tafsirPageContent({
        surah: 1, ayah: 1, ayahText: 'بسم الله', tafsirText: '…',
        tafsirId: 'jalalayn', surahName: 'الفاتحة', verseCounts: COUNTS,
    });
    assert.equal(jalalayn.tafsirName, 'تفسير الجلالين');
    assert.ok(jalalayn.sourceName.includes('الجلالين'));
    assert.equal(jalalayn.prevAyah, null); // 1:1 — first ayah
    assert.deepEqual(jalalayn.nextAyah, { surah: 1, ayah: 2 });

    const last = tafsirPageContent({
        surah: 114, ayah: 6, ayahText: '…', tafsirText: '…',
        surahName: 'الناس', verseCounts: COUNTS,
    });
    assert.equal(last.nextAyah, null); // 114:6 — last ayah
    assert.deepEqual(last.prevAyah, { surah: 114, ayah: 5 });
    // Unknown tafsir id falls back to الميسر; missing surah name falls back to «سورة <n>».
    const fallback = tafsirPageContent({ surah: 3, ayah: 1, verseCounts: COUNTS, tafsirId: 'nope' });
    assert.equal(fallback.title, 'سورة 3');
    assert.equal(fallback.tafsirName, 'التفسير الميسر');
    assert.throws(() => tafsirPageContent({ surah: 115, ayah: 1 }), RangeError);
});
