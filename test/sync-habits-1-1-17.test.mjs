import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    emptySnapshot, buildSnapshot, mergeSnapshots, diffSnapshots,
    isValidSnapshot, CONFLICT_SECTIONS, CONFLICT_SECTION_LABELS,
} from '../renderer/src/lib/sync.js';

test('snapshot v1 now carries habits + challenges sections (backward compatible)', () => {
    const s = emptySnapshot('dev-a');
    assert.deepEqual(s.habits, { updatedAt: 0, goal: { type: 'pages', amount: 10 }, log: {} });
    assert.deepEqual(s.challenges, { updatedAt: 0, items: [] });
    assert.ok(isValidSnapshot(s));
    // Old snapshots without the new sections are still valid.
    const old = emptySnapshot('dev-a');
    delete old.habits;
    delete old.challenges;
    assert.ok(isValidSnapshot(old));
});

test('buildSnapshot collects habits + challenges from local stores', () => {
    const s = buildSnapshot({
        khatmah: { plan: null, groups: [], activeGroupId: null, updatedAt: 5 },
        habits: {
            goal: { type: 'ayahs', amount: 50 },
            log: { '2026-12-01': { pages: 10, ayahs: 100, minutes: 0 } },
            updatedAt: 42,
        },
        habitsUpdatedAt: 42,
        challenges: {
            challenges: [{ id: 'c1', name: 'تحدي', kind: 'daily', unit: 'pages', amount: 10, durationDays: 7, startDate: '2026-12-01', endDate: '2026-12-07', members: [{ id: 'm1', name: 'أنا', isMe: true }], progress: {}, hidden: false, createdAt: 1, updatedAt: 7 }],
            updatedAt: 7,
        },
        challengesUpdatedAt: 7,
    }, 'dev-a', 1000);
    assert.deepEqual(s.habits.goal, { type: 'ayahs', amount: 50 });
    assert.equal(s.habits.log['2026-12-01'].ayahs, 100);
    assert.equal(s.habits.updatedAt, 42);
    assert.equal(s.challenges.items.length, 1);
    assert.equal(s.challenges.items[0].name, 'تحدي');
    assert.equal(s.challenges.updatedAt, 7);
});

test('buildSnapshot without habits/challenges yields empty sections', () => {
    const s = buildSnapshot({ khatmah: {} }, 'dev-a', 1000);
    assert.deepEqual(s.habits.goal, { type: 'pages', amount: 10 });
    assert.deepEqual(s.habits.log, {});
    assert.deepEqual(s.challenges.items, []);
});

test('mergeSnapshots: habits log unions by max, goal latest-wins', () => {
    const L = buildSnapshot({
        habits: { goal: { type: 'pages', amount: 10 }, log: { '2026-12-01': { pages: 10, ayahs: 100, minutes: 0 } }, updatedAt: 100 },
    }, 'dev-a', 1000);
    const R = buildSnapshot({
        habits: { goal: { type: 'ayahs', amount: 50 }, log: { '2026-12-01': { pages: 5, ayahs: 150, minutes: 10 } }, updatedAt: 200 },
    }, 'dev-b', 1000);
    const m = mergeSnapshots(L, R, 'dev-a');
    assert.deepEqual(m.habits.goal, { type: 'ayahs', amount: 50 });
    assert.deepEqual(m.habits.log['2026-12-01'], { pages: 10, ayahs: 150, minutes: 10 });
    // Merging with an old snapshot (no habits section) keeps local data.
    const old = emptySnapshot('dev-b');
    delete old.habits;
    delete old.challenges;
    const m2 = mergeSnapshots(L, old, 'dev-a');
    assert.deepEqual(m2.habits.log['2026-12-01'], { pages: 10, ayahs: 100, minutes: 0 });
});

test('mergeSnapshots: challenges union by id, never subtracts', () => {
    const mk = (id, name) => ({
        id, name, kind: 'daily', unit: 'pages', amount: 10, durationDays: 7,
        startDate: '2026-12-01', endDate: '2026-12-07',
        members: [{ id: 'm1', name: 'أنا', isMe: true }], progress: {},
        hidden: false, createdAt: 1, updatedAt: 5,
    });
    const L = buildSnapshot({ challenges: { challenges: [mk('c1', 'أ')], updatedAt: 5 } }, 'dev-a', 1000);
    const R = buildSnapshot({ challenges: { challenges: [mk('c2', 'ب')] , updatedAt: 6 } }, 'dev-b', 1000);
    const m = mergeSnapshots(L, R, 'dev-a');
    assert.equal(m.challenges.items.length, 2);
    assert.deepEqual(m.challenges.items.map((c) => c.name).sort(), ['أ', 'ب']);
});

test('diffSnapshots reports habits + challenges changes', () => {
    const a = emptySnapshot('dev-a');
    const b = buildSnapshot({
        habits: { goal: { type: 'pages', amount: 20 }, log: {}, updatedAt: 9 },
    }, 'dev-a', 1000);
    const d = diffSnapshots(a, b);
    assert.equal(d.habits, true);
    assert.equal(d.challenges, false);
    assert.equal(diffSnapshots(a, a).habits, false);
});

test('conflict sections include the new sections with Arabic labels', () => {
    assert.ok(CONFLICT_SECTIONS.includes('habits'));
    assert.ok(CONFLICT_SECTIONS.includes('challenges'));
    assert.equal(CONFLICT_SECTION_LABELS.habits, 'العادات');
    assert.equal(CONFLICT_SECTION_LABELS.challenges, 'التحديات');
});
