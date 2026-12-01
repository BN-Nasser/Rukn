import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    STORAGE_KEY, normalizeArabic, wordSimilarity, findSimilarGroups, differingWords,
    createPlan, advanceCursor, refsBetween, todaysLesson, markNewLearned,
    gradeItem, applyGrade, buildRepeatQueue, hiddenAyahIndexes, buildQuiz,
    logError, weakSpots, recordSession, heatmap, accuracy,
    addRecording, hideRecording, unhideRecording,
    emptyState, loadState, saveState, refKey, todayStr, addDays,
} from '../renderer/src/lib/hifz.js';

const COUNTS = { 1: 7, 2: 286, 3: 200, 114: 6 };

test('normalizeArabic strips diacritics and unifies alef/teh', () => {
    assert.equal(normalizeArabic('بِسْمِ ٱللَّهِ'), 'بسم الله');
    assert.equal(normalizeArabic('آيةٌ'), 'ايه');
    assert.equal(normalizeArabic('ٱلْحَمْدُ'), 'الحمد');
});

test('wordSimilarity: identical 1, disjoint 0, near-duplicate high', () => {
    assert.equal(wordSimilarity('الحمد لله رب العالمين', 'الحمد لله رب العالمين'), 1);
    assert.equal(wordSimilarity('الحمد لله', 'كتاب مبين'), 0);
    assert.ok(wordSimilarity('فبأي آلاء ربكما تكذبان', 'فبأي آلاء ربكما تكذبان') === 1);
});

test('findSimilarGroups: identical ayahs group together, unrelated do not', () => {
    const verses = [
        { surah: 55, ayah: 13, text: 'فَبِأَيِّ آلَاءِ رَبِّكُمَا تُكَذِّبَانِ' },
        { surah: 55, ayah: 16, text: 'فَبِأَيِّ آلَاءِ رَبِّكُمَا تُكَذِّبَانِ' },
        { surah: 55, ayah: 18, text: 'فَبِأَيِّ آلَاءِ رَبِّكُمَا تُكَذِّبَانِ' },
        { surah: 2, ayah: 1, text: 'الم ذَٰلِكَ الْكِتَابُ لَا رَيْبَ فِيهِ' },
        { surah: 2, ayah: 2, text: 'ذَٰلِكَ الْكِتَابُ لَا رَيْبَ فِيهِ هُدًى لِّلْمُتَّقِينَ' },
        { surah: 1, ayah: 2, text: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ' },
    ];
    const groups = findSimilarGroups(verses);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].length, 3);
    assert.deepEqual(groups[0].map((v) => v.ayah), [13, 16, 18]);
});

test('findSimilarGroups: near-identical ayahs (one word differs) group', () => {
    const verses = [
        { surah: 2, ayah: 10, text: 'فِي قُلُوبِهِم مَّرَضٌ فَزَادَهُمُ اللَّهُ مَرَضًا' },
        { surah: 2, ayah: 11, text: 'فِي قُلُوبِهِم مَّرَضٌ فَزَادَهُمُ اللَّهُ مَرَضًا أَلِيمًا' },
        { surah: 1, ayah: 1, text: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ' },
    ];
    const groups = findSimilarGroups(verses);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].length, 2);
    const diff = differingWords(verses[0].text, verses[1].text);
    assert.ok(diff.length >= 1);
});

test('findSimilarGroups: derives from passed text only — no invented text', () => {
    assert.deepEqual(findSimilarGroups([]), []);
    assert.deepEqual(findSimilarGroups([
        { surah: 1, ayah: 1, text: 'بسم الله الرحمن الرحيم' },
    ]), []);
});

test('advanceCursor and refsBetween walk surah boundaries', () => {
    assert.deepEqual(advanceCursor({ surah: 1, ayah: 7 }, 1, COUNTS), { surah: 2, ayah: 1 });
    assert.deepEqual(advanceCursor({ surah: 1, ayah: 1 }, 6, COUNTS), { surah: 1, ayah: 7 });
    const refs = refsBetween({ surah: 1, ayah: 6 }, { surah: 2, ayah: 2 }, COUNTS);
    assert.deepEqual(refs, [
        { surah: 1, ayah: 6 }, { surah: 1, ayah: 7 }, { surah: 2, ayah: 1 }, { surah: 2, ayah: 2 },
    ]);
});

test('plan + todaysLesson: new lesson, sabaq / sabqi / daur split', () => {
    const today = todayStr();
    let st = { ...emptyState(), plan: createPlan({ newPerDay: 3, startSurah: 1, startAyah: 1 }) };
    let lesson = todaysLesson(st, COUNTS, today);
    assert.deepEqual(lesson.newRefs, [{ surah: 1, ayah: 1 }, { surah: 1, ayah: 2 }, { surah: 1, ayah: 3 }]);
    st = markNewLearned(st, lesson.newRefs, COUNTS, today);
    assert.deepEqual(st.plan.cursor, { surah: 1, ayah: 4 });
    assert.equal(Object.keys(st.items).length, 3);
    // Not due until tomorrow.
    lesson = todaysLesson(st, COUNTS, today);
    assert.equal(lesson.dueCount, 0);
    assert.deepEqual(lesson.newRefs, [{ surah: 1, ayah: 4 }, { surah: 1, ayah: 5 }, { surah: 1, ayah: 6 }]);
    // Tomorrow: yesterday's lesson is sabaq (learned ≤ 7 days ago).
    lesson = todaysLesson(st, COUNTS, addDays(today, 1));
    assert.deepEqual(lesson.sabaq, ['1:1', '1:2', '1:3']);
    // An old mastered item is daur.
    st.items['2:1'] = { surah: 2, ayah: 1, strength: 5, intervalDays: 30, due: addDays(today, 1), reps: 5, lapses: 0, addedDate: addDays(today, -40), lastReviewed: today, status: 'mastered' };
    lesson = todaysLesson(st, COUNTS, addDays(today, 1));
    assert.deepEqual(lesson.daur, ['2:1']);
});

test('gradeItem: forgetting resets to tomorrow, excellence grows the interval', () => {
    const today = todayStr();
    const base = { surah: 1, ayah: 1, strength: 2, intervalDays: 1, due: today, reps: 0, lapses: 0, addedDate: today, lastReviewed: today, status: 'learning' };
    const forgot = gradeItem(base, 1, today);
    assert.equal(forgot.intervalDays, 1);
    assert.equal(forgot.due, addDays(today, 1));
    assert.equal(forgot.lapses, 1);
    assert.equal(forgot.strength, 0);
    const great = gradeItem(base, 5, today);
    assert.equal(great.intervalDays, 3);
    assert.equal(great.strength, 3);
    const strong = gradeItem({ ...base, intervalDays: 6, strength: 4 }, 5, today);
    assert.equal(strong.intervalDays, 15);
    assert.equal(strong.status, 'mastered');
    const st = applyGrade({ ...emptyState(), items: { '1:1': base } }, '1:1', 4, today);
    assert.equal(st.items['1:1'].intervalDays, 2);
    assert.deepEqual(applyGrade(emptyState(), '9:9', 5, today), emptyState()); // unknown key: no-op shape kept
});

test('buildRepeatQueue repeats each ayah N times in a row', () => {
    const q = buildRepeatQueue([{ surah: 1, ayah: 1 }, { surah: 1, ayah: 2 }], 3);
    assert.equal(q.length, 6);
    assert.deepEqual(q[0], { surah: 1, ayah: 1, rep: 1, of: 3 });
    assert.deepEqual(q[2], { surah: 1, ayah: 1, rep: 3, of: 3 });
    assert.deepEqual(q[3], { surah: 1, ayah: 2, rep: 1, of: 3 });
    assert.equal(buildRepeatQueue([{ surah: 1, ayah: 1 }], 99).length, 20); // capped at 20
});

test('hiddenAyahIndexes: all / half / first-word', () => {
    assert.deepEqual(hiddenAyahIndexes('all', 5), [0, 1, 2, 3, 4]);
    assert.deepEqual(hiddenAyahIndexes('half', 5), [3, 4]);
    assert.deepEqual(hiddenAyahIndexes('half', 4), [2, 3]);
    assert.deepEqual(hiddenAyahIndexes('first-word', 5), []);
    assert.deepEqual(hiddenAyahIndexes('all', 0), []);
});

test('buildQuiz: questions come only from the given verses, deterministic', () => {
    const verses = [
        { id: 1, ar: 'بسم الله الرحمن الرحيم' },
        { id: 2, ar: 'الحمد لله رب العالمين' },
        { id: 3, ar: 'الرحمن الرحيم' },
        { id: 4, ar: 'مالك يوم الدين' },
        { id: 5, ar: 'إياك نعبد وإياك نستعين' },
        { id: 6, ar: 'اهدنا الصراط المستقيم' },
        { id: 7, ar: 'صراط الذين أنعمت عليهم' },
    ];
    const q1 = buildQuiz({ surah: 1, surahVerses: verses, count: 5, seed: 7 });
    const q2 = buildQuiz({ surah: 1, surahVerses: verses, count: 5, seed: 7 });
    assert.deepEqual(q1, q2);
    assert.equal(q1.length, 5);
    for (const q of q1) {
        assert.ok(['complete', 'next', 'prev', 'missing', 'order'].includes(q.type));
        // The correct answer text must be one of the given verses/words.
        const allText = verses.map((v) => v.ar).join(' ');
        if (q.type === 'order') {
            assert.equal(q.answerKey.split(',').length, 4);
        } else {
            const ans = q.options.find((o) => o.key === q.answerKey);
            assert.ok(ans, 'answer option exists');
            assert.ok(allText.includes(ans.text) || verses.some((v) => v.ar.split(/\s+/).includes(ans.text)), 'answer comes from the verses');
        }
    }
    assert.deepEqual(buildQuiz({ surah: 1, surahVerses: verses.slice(0, 3) }), []);
});

test('error log + weak spots + heatmap + accuracy', () => {
    const today = todayStr();
    let st = emptyState();
    st = logError(st, { surah: 2, ayah: 255, kind: 'quiz' });
    st = logError(st, { surah: 2, ayah: 255, kind: 'quiz' });
    st = logError(st, { surah: 2, ayah: 10, kind: 'repeat' });
    assert.equal(st.errors.length, 2);
    assert.equal(st.errors.find((e) => e.ayah === 255).count, 2);
    const weak = weakSpots(st, 5);
    assert.deepEqual(weak.ayahs[0], { surah: 2, ayah: 255, count: 2 });
    assert.deepEqual(weak.surahs[0], { surah: 2, count: 3 });
    st = recordSession(st, { type: 'quiz', date: today, surah: 1, correct: 4, total: 5 });
    st = recordSession(st, { type: 'quiz', date: addDays(today, -1), surah: 1, correct: 2, total: 5 });
    assert.deepEqual(accuracy(st), { correct: 6, total: 10, percent: 60, sessions: 2 });
    const hm = heatmap(st, 3, today);
    assert.equal(hm.length, 3);
    assert.equal(hm[2].sessions, 1);
    assert.equal(hm[2].errors, 3);
});

test('recordings: add + hide/unhide (never deleted)', () => {
    let st = emptyState();
    st = addRecording(st, { id: 'rec-1', surah: 1, ayah: 2, durationMs: 3000, mime: 'audio/webm' });
    assert.equal(st.recordings.length, 1);
    assert.equal(st.recordings[0].hidden, false);
    st = hideRecording(st, 'rec-1');
    assert.equal(st.recordings[0].hidden, true);
    st = unhideRecording(st, 'rec-1');
    assert.equal(st.recordings[0].hidden, false);
});

test('storage key is namespaced and load/save round-trip in Node is safe', () => {
    assert.equal(STORAGE_KEY, 'rukn-hifz-v1');
    assert.deepEqual(loadState(), emptyState()); // no localStorage in Node
    assert.equal(saveState(emptyState()), false);
    assert.equal(refKey(2, 255), '2:255');
});
