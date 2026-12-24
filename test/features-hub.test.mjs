import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readingInsights } from '../renderer/src/lib/reading-insights.js';
import {
    createChallenge, addMember, checkIn, challengeStandings,
    encodeChallenge, decodeChallenge, loadChallenges, saveChallenges, upsertChallenge,
} from '../renderer/src/lib/group-challenges.js';
import {
    createPlaylist, itemFromLesson, addItem, moveItem, toggleWatched,
    playlistStats, loadPlaylists, savePlaylists,
} from '../renderer/src/lib/lecture-playlists.js';
import {
    createFocusTimer, startFocus, pauseFocus, focusRemainingMs, focusProgress,
    isFocusDone, formatClock, recordSession, focusStats, loadFocusSessions, saveFocusSessions,
} from '../renderer/src/lib/focus-mode.js';
import { hubForRoute, sectionForRoute } from '../renderer/src/lib/nav-items.js';

const mem = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const NOW = new Date(2026, 11, 24, 12); // 2026-12-24 local noon

test('reading insights: totals, heatmap, juz coverage, forecast, milestones', () => {
    const goals = {
        goalPages: 5,
        log: {
            '2026-12-24': [1, 2, 3, 4, 5],
            '2026-12-23': [6, 7, 8],
            '2026-12-20': [1, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
        },
    };
    const ins = readingInsights(goals, { now: NOW, focusMinutes: 75 });
    assert.equal(ins.totalPages, 21);
    assert.equal(ins.activeDays, 3);
    assert.equal(ins.distinctPages, 20);
    assert.equal(ins.last7, 21);
    assert.equal(ins.bestDay.count, 13);
    assert.equal(ins.heatmap.length, 84);
    assert.equal(ins.heatmap[83].count, 5);
    assert.equal(ins.juzCoverage.length, 30);
    assert.equal(ins.juzCoverage[0].read, 20);
    assert.equal(ins.juzCoverage[0].pct, 100);
    assert.equal(ins.focusMinutes, 75);
    assert.ok(ins.forecastDate > '2026-12-24');
    assert.equal(ins.milestones.find((m) => m.id === 'juz').done, true);
    assert.equal(ins.hasData, true);
});

test('reading insights: empty log is honest, plan drives remaining', () => {
    const empty = readingInsights(null, { now: NOW });
    assert.equal(empty.hasData, false);
    assert.equal(empty.forecastDate, null);
    const withPlan = readingInsights({ log: { '2026-12-24': [300] } },
        { now: NOW, plan: { currentPage: 301, completed: false } });
    assert.equal(withPlan.remaining, 304);
});

test('group challenge: create, check-in, standings, pace delta', () => {
    let c = createChallenge({ name: 'ختمة الصحاب', days: 30, dailyPages: 20, memberNames: ['أنا', 'أحمد'], now: NOW });
    assert.equal(c.members.length, 2);
    c = checkIn(c, 'أنا', 25, NOW).challenge;
    c = checkIn(c, 'أحمد', 10, NOW).challenge;
    const s = challengeStandings(c, NOW);
    assert.equal(s.target, 600);
    assert.equal(s.expectedByNow, 20);
    assert.equal(s.leader.name, 'أنا');
    assert.equal(s.rows[0].delta, 5);
    assert.equal(s.rows[1].delta, -10);
    assert.equal(s.deadline, '2027-01-22');
    assert.equal(checkIn(c, 'غريب', 5, NOW).error !== '', true);
    assert.equal(addMember(c, 'أنا').error !== '', true);
    c = addMember(c, 'سارة').challenge;
    assert.equal(c.members.length, 3);
});

test('group challenge: share code round-trips Arabic, bad codes rejected', () => {
    const c = createChallenge({ name: 'تحدي العيلة', days: 15, dailyPages: 10, memberNames: ['ماما'], now: NOW });
    const code = encodeChallenge(checkIn(c, 'ماما', 12, NOW).challenge);
    assert.ok(code.startsWith('RUKN-CH1.'));
    const back = decodeChallenge(code);
    assert.equal(back.error, '');
    assert.equal(back.challenge.name, 'تحدي العيلة');
    assert.equal(back.challenge.members[0].checkins['2026-12-24'], 12);
    assert.ok(decodeChallenge('hello').error);
    assert.ok(decodeChallenge('RUKN-CH1.%%%').error);
    const storage = mem();
    saveChallenges([c], storage);
    assert.equal(loadChallenges(storage).length, 1);
    assert.equal(upsertChallenge([c], back.challenge).length, 1); // same id replaces
});

test('lecture playlists: add, dedupe, reorder, watched, next, persistence', () => {
    let p = createPlaylist('سلسلة الجمعة');
    const mk = (id, title) => itemFromLesson(
        { key: `p1/c1/${id}`, title, personId: 'p1', courseId: 'c1', sourceUrl: `https://www.youtube.com/watch?v=${id}`, thumbnail: '' },
        { personName: 'الشيخ', courseTitle: 'الدورة' });
    p = addItem(p, mk('a', 'المحاضرة الأولى')).playlist;
    p = addItem(p, mk('b', 'المحاضرة الثانية')).playlist;
    assert.ok(addItem(p, mk('a', 'المحاضرة الأولى')).error); // duplicate
    p = moveItem(p, 'p1/c1/b', -1);
    assert.equal(p.items[0].title, 'المحاضرة الثانية');
    p = toggleWatched(p, 'p1/c1/b');
    const s = playlistStats(p);
    assert.equal(s.total, 2);
    assert.equal(s.watched, 1);
    assert.equal(s.pct, 50);
    assert.equal(s.next.title, 'المحاضرة الأولى');
    const storage = mem();
    savePlaylists([p], storage);
    assert.equal(loadPlaylists(storage)[0].items.length, 2);
    assert.equal(createPlaylist('  '), null);
});

test('focus mode: timer math survives pause/resume, sessions aggregate', () => {
    let t = createFocusTimer(25, 'ورد النهاردة');
    assert.equal(formatClock(focusRemainingMs(t)), '25:00');
    t = startFocus(t, 1000);
    t = pauseFocus(t, 1000 + 10 * 60000);
    assert.equal(formatClock(focusRemainingMs(t, 999999999)), '15:00'); // paused: no drift
    t = startFocus(t, 2000000);
    assert.equal(isFocusDone(t, 2000000 + 15 * 60000), true);
    assert.equal(focusProgress(t, 2000000 + 15 * 60000), 1);
    assert.equal(createFocusTimer(999).minutes, 25); // unknown duration falls back

    let sessions = recordSession([], { date: '2026-12-24', minutes: 25, intention: 'ورد', pages: 12 });
    sessions = recordSession(sessions, { date: '2026-12-23', minutes: 15, pages: 5, completed: false });
    const stats = focusStats(sessions, NOW);
    assert.equal(stats.sessions, 2);
    assert.equal(stats.totalMinutes, 40);
    assert.equal(stats.todayMinutes, 25);
    assert.equal(stats.totalPages, 17);
    const storage = mem();
    saveFocusSessions(sessions, storage);
    assert.equal(loadFocusSessions(storage).length, 2);
});

test('features hub is wired into nav + router without new top-level tab', () => {
    assert.equal(hubForRoute('/features').to, '/khatmah');
    assert.equal(sectionForRoute('/features').label, 'رفيق القراءة');
    const app = readFileSync(new URL('../renderer/src/App.jsx', import.meta.url), 'utf8');
    assert.match(app, /FeaturesHubPage/);
    assert.match(app, /path === '\/features'/);
    const page = readFileSync(new URL('../renderer/src/pages/FeaturesHubPage.jsx', import.meta.url), 'utf8');
    for (const label of ['إحصائياتي', 'تحديات الختمة', 'قوائم المحاضرات', 'وضع التركيز']) {
        assert.ok(page.includes(label), label);
    }
});
