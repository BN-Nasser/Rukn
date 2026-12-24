import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizePlan, planEstimate, createUnit, gradeUnit, hifzStats,
    todaysSession, streakOf, quizScore, clampReveal, syncSnapshot,
    assertNoAttachments, PLAN_PRESETS,
} from '../renderer/src/lib/hifz.js';
import { createRepeat, advanceRepeat, normalizeRepeat } from '../renderer/src/lib/ayah-repeat.js';
import { TAJWEED_RULES } from '../renderer/src/lib/tajweed.js';

test('plan is flexible and editable with presets', () => {
    assert.equal(PLAN_PRESETS.length, 4);
    const p = normalizePlan({ newPages: 99, daysPerWeek: 9, recordingStorage: 'supabase' });
    assert.equal(p.newPages, 10);
    assert.equal(p.daysPerWeek, 7);
    assert.equal(p.recordingStorage, 'local'); // never supabase
    const est = planEstimate({ startPage: 604, newPages: 1, daysPerWeek: 7 }, 0, '2026-01-01');
    assert.equal(est.studyDays, 1);
});

test('SRS grading moves strength and due date', () => {
    const u = createUnit({ surah: 78, fromAyah: 1, toAyah: 10, page: 582 }, '2026-01-01');
    assert.equal(u.strength, 'untested');
    const weak = gradeUnit(u, 'again', '2026-01-01');
    assert.equal(weak.strength, 'weak'); assert.equal(weak.dueKey, '2026-01-02');
    const strong = gradeUnit({ ...u, intervalDays: 10 }, 'easy', '2026-01-01');
    assert.equal(strong.strength, 'strong'); assert.ok(strong.intervalDays > 10);
});

test('stats, session, streak, quiz, reveal', () => {
    const units = [createUnit({ surah: 1, fromAyah: 1, toAyah: 7, page: 1 }, '2026-01-01')];
    assert.equal(hifzStats(units).ayahs, 7);
    const s = todaysSession({ plan: { restWeekday: 5 }, units }, '2026-01-02'); // Friday
    assert.equal(s.isRest, true); assert.equal(s.newPages, 0); assert.equal(s.due.length, 1);
    assert.equal(streakOf({ '2026-01-01': 1, '2026-01-02': 1 }, '2026-01-02'), 2);
    assert.deepEqual(quizScore([{ correct: true }, { correct: false }], 51).points, 10);
    assert.equal(clampReveal(99, 30), 30); assert.equal(clampReveal(-1, 30), 0);
});

test('sync snapshot carries no recordings or attachments', () => {
    const snap = syncSnapshot({ plan: {}, units: [], log: {},
        recordings: [{ id: 1, path: 'x.webm' }] });
    assert.equal('recordings' in snap, false);
    assert.equal(assertNoAttachments(snap), true);
    assert.equal(assertNoAttachments({ x: 'data:audio;base64,AAA' }), false);
});

test('ayah repeat range machine + tajweed legend', () => {
    let s = createRepeat({ surah: 112, fromAyah: 2, toAyah: 4, times: 3 });
    s = advanceRepeat(s); assert.equal(s.ayah, 3);
    s = advanceRepeat(advanceRepeat(s)); assert.deepEqual([s.ayah, s.round], [2, 2]);
    s = advanceRepeat(advanceRepeat(advanceRepeat(s)));
    s = advanceRepeat(advanceRepeat(advanceRepeat(s)));
    assert.equal(s.done, true);
    assert.equal(normalizeRepeat({ fromAyah: 5, toAyah: 2 }).toAyah, 5);
    assert.ok(TAJWEED_RULES.some((r) => r.id === 'qalqalah'));
});
