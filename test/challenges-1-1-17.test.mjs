import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    emptyChallenges, createChallenge, addMember, removeMember,
    setMemberProgress, setChallengeHidden, listChallenges, listHiddenChallenges,
    targetTotal, ownerTotalInWindow, memberTotal, challengeStatus,
    leaderboard, exportChallengeJSON, parseChallengeJSON, mergeChallenges,
    normalizeChallenges,
} from '../renderer/src/lib/challenges.js';

const LOG = {
    '2026-12-01': { pages: 10, ayahs: 100, minutes: 15 },
    '2026-12-02': { pages: 10, ayahs: 100, minutes: 15 },
    '2026-12-03': { pages: 5, ayahs: 50, minutes: 0 },
};

function makeChallenge(over = {}) {
    const s = createChallenge(emptyChallenges(), {
        name: 'تحدي العائلة', kind: 'daily', unit: 'pages', amount: 10,
        durationDays: 7, startDate: '2026-12-01', ...over,
    });
    return { state: s, challenge: s.challenges[0] };
}

test('createChallenge: daily 10 pages × 7 days, end date computed', () => {
    const { challenge } = makeChallenge();
    assert.equal(challenge.kind, 'daily');
    assert.equal(challenge.unit, 'pages');
    assert.equal(challenge.amount, 10);
    assert.equal(challenge.durationDays, 7);
    assert.equal(challenge.startDate, '2026-12-01');
    assert.equal(challenge.endDate, '2026-12-07');
    assert.equal(targetTotal(challenge), 70);
    assert.equal(challenge.members.length, 1);
    assert.equal(challenge.members[0].isMe, true);
    assert.equal(challenge.hidden, false);
});

test('createChallenge: total kind target is the amount itself', () => {
    const { challenge } = makeChallenge({ kind: 'total', amount: 100, durationDays: 30 });
    assert.equal(targetTotal(challenge), 100);
    assert.equal(challenge.endDate, '2026-12-30');
});

test('ownerTotalInWindow sums only the challenge window from the habits log', () => {
    const { challenge } = makeChallenge({ durationDays: 2 }); // 2026-12-01..02
    assert.equal(ownerTotalInWindow(challenge, LOG), 20);
    const { challenge: c2 } = makeChallenge({ durationDays: 7 });
    assert.equal(ownerTotalInWindow(c2, LOG), 25);
    assert.equal(ownerTotalInWindow(challenge, {}), 0);
    assert.equal(ownerTotalInWindow(challenge, null), 0);
});

test('leaderboard: owner auto from log, others from stored progress, ranked', () => {
    let { state, challenge } = makeChallenge();
    state = addMember(state, challenge.id, 'أحمد');
    state = addMember(state, challenge.id, 'سارة');
    const ahmed = state.challenges[0].members.find((m) => m.name === 'أحمد');
    const sarah = state.challenges[0].members.find((m) => m.name === 'سارة');
    state = setMemberProgress(state, challenge.id, ahmed.id, { pages: 30 });
    state = setMemberProgress(state, challenge.id, sarah.id, { pages: 12 });
    const board = leaderboard(state.challenges[0], LOG);
    assert.equal(board.length, 3);
    assert.equal(board[0].member.name, 'أحمد');
    assert.equal(board[0].total, 30);
    assert.equal(board[0].rank, 1);
    assert.equal(board[0].auto, false);
    // Owner: 25 pages in the 7-day window (LOG has 25) -> rank 2.
    assert.equal(board[1].isMe, true);
    assert.equal(board[1].total, 25);
    assert.equal(board[1].auto, true);
    assert.equal(board[1].pct, Math.round((25 / 70) * 100));
    assert.equal(board[2].member.name, 'سارة');
    assert.equal(board[2].total, 12);
});

test('member progress is per-unit: ayahs challenge reads the ayahs counter', () => {
    let { state, challenge } = makeChallenge({ unit: 'ayahs', amount: 100 });
    state = addMember(state, challenge.id, 'أحمد');
    const ahmed = state.challenges[0].members.find((m) => m.name === 'أحمد');
    state = setMemberProgress(state, challenge.id, ahmed.id, { pages: 99, ayahs: 40 });
    const board = leaderboard(state.challenges[0], LOG);
    assert.equal(board.find((r) => r.member.name === 'أحمد').total, 40);
    assert.equal(board.find((r) => r.isMe).total, 250); // owner ayahs in window
});

test('addMember dedupes by name; removeMember cannot remove me', () => {
    let { state, challenge } = makeChallenge();
    state = addMember(state, challenge.id, 'أحمد');
    state = addMember(state, challenge.id, 'أحمد'); // duplicate ignored
    state = addMember(state, challenge.id, '  '); // blank ignored
    assert.equal(state.challenges[0].members.length, 2);
    const ahmed = state.challenges[0].members.find((m) => m.name === 'أحمد');
    const me = state.challenges[0].members.find((m) => m.isMe);
    state = removeMember(state, challenge.id, me.id);
    assert.equal(state.challenges[0].members.length, 2); // me stays
    state = removeMember(state, challenge.id, ahmed.id);
    assert.equal(state.challenges[0].members.length, 1);
    // Removing a member drops their progress too.
    state = addMember(state, challenge.id, 'أحمد');
    const ahmed2 = state.challenges[0].members.find((m) => m.name === 'أحمد');
    state = setMemberProgress(state, challenge.id, ahmed2.id, { pages: 5 });
    state = removeMember(state, challenge.id, ahmed2.id);
    assert.equal(state.challenges[0].progress[ahmed2.id], undefined);
});

test('owner progress cannot be set manually (it comes from the log)', () => {
    let { state, challenge } = makeChallenge();
    const me = challenge.members[0];
    state = setMemberProgress(state, challenge.id, me.id, { pages: 999 });
    assert.deepEqual(state.challenges[0].progress, {});
});

test('hide/unhide: hidden challenges leave the list, live in the hidden list', () => {
    let { state, challenge } = makeChallenge();
    state = setChallengeHidden(state, challenge.id, true);
    assert.equal(listChallenges(state).length, 0);
    assert.equal(listHiddenChallenges(state).length, 1);
    state = setChallengeHidden(state, challenge.id, false);
    assert.equal(listChallenges(state).length, 1);
    assert.equal(listHiddenChallenges(state).length, 0);
});

test('challengeStatus: upcoming / active / ended by date', () => {
    const { challenge } = makeChallenge();
    assert.equal(challengeStatus(challenge, '2026-11-30'), 'upcoming');
    assert.equal(challengeStatus(challenge, '2026-12-03'), 'active');
    assert.equal(challengeStatus(challenge, '2026-12-07'), 'active');
    assert.equal(challengeStatus(challenge, '2026-12-08'), 'ended');
});

test('export/import JSON round-trips, bad input is rejected with an error', () => {
    const { challenge } = makeChallenge();
    const json = exportChallengeJSON(challenge);
    assert.ok(json.includes('تحدي العائلة'));
    const { challenge: back, error } = parseChallengeJSON(json);
    assert.equal(error, '');
    assert.equal(back.name, 'تحدي العائلة');
    assert.equal(back.members[0].isMe, true);
    assert.equal(parseChallengeJSON('').error.length > 0, true);
    assert.equal(parseChallengeJSON('{oops').error.length > 0, true);
    assert.equal(parseChallengeJSON('{"name":"x"}').error.length > 0, true);
    assert.equal(parseChallengeJSON('{"members":[]}').error.length > 0, true);
    assert.equal(exportChallengeJSON(null), '');
});

test('normalizeChallenges sanitises corrupt data', () => {
    const s = normalizeChallenges({
        challenges: [
            { id: 'c1', name: '  ', kind: 'weird', unit: 'nope', amount: 0, durationDays: 0, members: [], progress: {} },
            null,
            { id: 'c1', name: 'dup', members: [{ id: 'm1', name: 'أنا', isMe: true }] },
        ],
    });
    assert.equal(s.challenges.length, 1); // duplicate id dropped
    assert.equal(s.challenges[0].name, 'تحدي قراءة');
    assert.equal(s.challenges[0].kind, 'daily');
    assert.equal(s.challenges[0].unit, 'pages');
    assert.equal(s.challenges[0].members.length, 1); // empty members -> me
    assert.deepEqual(normalizeChallenges(null), emptyChallenges());
});

test('mergeChallenges: union by id, members union, progress max, never subtracts', () => {
    // Same challenge id on two devices, each with its own members/progress.
    const me = { id: 'm-me', name: 'أنا', isMe: true };
    const ahmed = { id: 'm-ah', name: 'أحمد', isMe: false };
    const sarah = { id: 'm-sa', name: 'سارة', isMe: false };
    const mk = (members, progress, updatedAt) => ({
        id: 'c1', name: 'تحدي العائلة', kind: 'daily', unit: 'pages', amount: 10,
        durationDays: 7, startDate: '2026-12-01', endDate: '2026-12-07',
        members, progress, hidden: false, createdAt: 1, updatedAt,
    });
    const L = normalizeChallenges({
        challenges: [mk([me, ahmed], { 'm-ah': { pages: 10, ayahs: 0, minutes: 0 } }, 100)],
        updatedAt: 100,
    });
    const R = normalizeChallenges({
        challenges: [
            mk([me, ahmed, sarah], { 'm-ah': { pages: 25, ayahs: 0, minutes: 0 } }, 200),
            { ...mk([me], {}, 50), id: 'c2', name: 'تحدي آخر' },
        ],
        updatedAt: 200,
    });
    const m = mergeChallenges(L, R);
    assert.equal(m.challenges.length, 2); // c1 merged + c2 kept
    const fam = m.challenges.find((c) => c.id === 'c1');
    assert.ok(fam);
    assert.deepEqual(fam.members.map((x) => x.name).sort(), ['أحمد', 'أنا', 'سارة']);
    assert.equal(fam.progress['m-ah'].pages, 25); // max wins
    assert.equal(fam.progress['m-sa'], undefined); // سارة has no progress
    assert.equal(m.challenges.find((c) => c.id === 'c2').name, 'تحدي آخر');
});
