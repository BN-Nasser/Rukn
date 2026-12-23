import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    TOTAL_PAGES, DAILY_AMOUNTS, dailyAmountById, pagesPerDayForAmount,
    finishDaysForAmount, amountForDuration, planSpan, startPageOfPlan,
    createPlan, dailyTarget, todaysWird, markPagesRead, completeWird,
    wirdStats, pagesRead, remainingPages, percentComplete, juzPages,
} from '../renderer/src/lib/khatmah.js';

test('daily amount units: a juz a day finishes in 30 days, a hizb in 60, a rub in 240', () => {
    assert.equal(finishDaysForAmount('juz'), 30);
    assert.equal(finishDaysForAmount('hizb2'), 30);
    assert.equal(finishDaysForAmount('hizb'), 60);
    assert.equal(finishDaysForAmount('rub'), 240);
    assert.equal(finishDaysForAmount('juz-hizb'), 20);
    assert.equal(finishDaysForAmount('juz-rub'), 27);
    assert.equal(finishDaysForAmount('juz2'), 15);
    assert.equal(finishDaysForAmount('nope'), 0);
});

test('daily amount pages: juz ≈ 20 pages/day, hizb ≈ 10, rub ≈ 2.5', () => {
    assert.ok(Math.abs(pagesPerDayForAmount('juz') - 20.13) < 0.1);
    assert.ok(Math.abs(pagesPerDayForAmount('hizb') - 10.07) < 0.1);
    assert.ok(Math.abs(pagesPerDayForAmount('rub') - 2.52) < 0.1);
    assert.equal(DAILY_AMOUNTS.length, 7);
    assert.ok(dailyAmountById('juz-rub').label.includes('ربع'));
});

test('createPlan from a daily amount calculates duration + daily pages automatically', () => {
    const p = createPlan({ dailyAmount: 'juz', name: 'ختمتي' });
    assert.equal(p.durationDays, 30);
    assert.equal(p.dailyPages, 21); // ceil(604/30)
    assert.equal(p.dailyAmount, 'juz');
    assert.equal(p.currentPage, 1);
    const p2 = createPlan({ dailyAmount: 'rub' });
    assert.equal(p2.durationDays, 240);
    assert.equal(p2.dailyPages, 3);
});

test('duration picks the nearest daily amount (30 days -> juz, 60 days -> hizb)', () => {
    assert.equal(amountForDuration(30).amount.id, 'juz');
    assert.equal(amountForDuration(60).amount.id, 'hizb');
    assert.equal(amountForDuration(240).amount.id, 'rub');
    assert.equal(amountForDuration(15).amount.id, 'juz2');
    assert.equal(amountForDuration(7).amount.id, 'juz2'); // fastest offered amount
});

test('creation from a juz start point reads from that juz to the end only', () => {
    const p = createPlan({ durationDays: 30, startJuz: 3 });
    assert.equal(p.startJuz, 3);
    assert.equal(p.startPage, juzPages(3).start);
    assert.equal(planSpan(p), TOTAL_PAGES - juzPages(3).start + 1);
    assert.equal(p.currentPage, p.startPage);
    assert.equal(startPageOfPlan(p), p.startPage);
    assert.equal(pagesRead(p), 0);
    assert.equal(remainingPages(p), planSpan(p));
    assert.equal(percentComplete(p), 0);
    const p2 = createPlan({ durationDays: 30 });
    assert.equal(p2.startPage, 1);
    assert.equal(planSpan(p2), TOTAL_PAGES);
});

test('completeWird advances exactly one daily wird and wirdStats counts awrad', () => {
    const p = createPlan({ durationDays: 30 }); // 21 pages/day
    const w = todaysWird(p);
    assert.equal(w.count, 21);
    const done = completeWird(p);
    assert.equal(pagesRead(done), 21);
    assert.equal(done.currentPage, 22);
    const stats = wirdStats(done);
    assert.equal(stats.previousAwrad, 1);
    assert.equal(stats.futureAwrad, Math.ceil((TOTAL_PAGES - 21) / 21));
    // A second completeWird on the same day still advances (explicit action).
    const done2 = completeWird(done);
    assert.equal(pagesRead(done2), 42);
});

test('wirdStats: ahead/behind days follow the schedule', () => {
    // Started 10 days ago, daily target 21 pages: schedule expects 210 pages.
    const p = createPlan({ durationDays: 30 });
    const start = new Date();
    start.setDate(start.getDate() - 10);
    const y = start.getFullYear();
    const m = String(start.getMonth() + 1).padStart(2, '0');
    const d = String(start.getDate()).padStart(2, '0');
    const aged = { ...p, startDate: `${y}-${m}-${d}` };
    // Read nothing yet -> 10 days behind.
    assert.equal(wirdStats(aged).behindDays, 10);
    assert.equal(wirdStats(aged).aheadDays, 0);
    // Read the full 10-day schedule -> on time.
    const caught = markPagesRead(aged, 210);
    const s = wirdStats(caught);
    assert.equal(s.aheadDays, 0);
    assert.equal(s.behindDays, 0);
    assert.equal(s.previousAwrad, 10);
});

test('legacy duration/dailyPages creation is unchanged', () => {
    const p = createPlan({ durationDays: 7 });
    assert.equal(p.durationDays, 7);
    assert.equal(p.dailyPages, Math.ceil(TOTAL_PAGES / 7));
    assert.equal(p.dailyAmount, '');
    const p2 = createPlan({ dailyPages: 20 });
    assert.equal(p2.dailyPages, 20);
    assert.equal(p2.durationDays, Math.ceil(TOTAL_PAGES / 20));
    assert.equal(dailyTarget(p2), 20);
});

import {
    expectedFinishDate, currentStreak, readDayMap, lastNDays, juzProgress,
    pacePreview, setPace, withArchivedCompletion, todayStr, remainingDays,
} from '../renderer/src/lib/khatmah.js';

const dayStr = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return todayStr(d);
};

test('expectedFinishDate: remaining days at current pace, counting today', () => {
    const p = createPlan({ dailyPages: 20 }); // ceil(604/20) = 31 days
    assert.equal(expectedFinishDate(p), dayStr(30));
    const half = markPagesRead(p, 302); // 302 left -> 16 days -> +15
    assert.equal(remainingPages(half), 302);
    assert.equal(expectedFinishDate(half), dayStr(15));
    assert.equal(expectedFinishDate(null), null);
    const done = markPagesRead(p, TOTAL_PAGES);
    assert.equal(done.completed, true);
    assert.equal(expectedFinishDate(done), dayStr(0));
});

test('currentStreak: alive today/yesterday, broken after a longer gap', () => {
    const p = { ...createPlan({ durationDays: 30 }), streak: 6, lastReadDate: dayStr(0) };
    assert.equal(currentStreak(p), 6);
    assert.equal(currentStreak({ ...p, lastReadDate: dayStr(-1) }), 6);
    assert.equal(currentStreak({ ...p, lastReadDate: dayStr(-2) }), 0);
    assert.equal(currentStreak(createPlan({ durationDays: 30 })), 0);
    assert.equal(currentStreak(null), 0);
});

test('markPagesRead logs per-day history, merged per date', () => {
    let p = createPlan({ durationDays: 30 });
    p = markPagesRead(p, 10, dayStr(-1));
    p = markPagesRead(p, 5, dayStr(0));
    p = markPagesRead(p, 7, dayStr(0));
    assert.deepEqual(p.history, [
        { date: dayStr(-1), pages: 10 },
        { date: dayStr(0), pages: 12 },
    ]);
    const map = readDayMap(p);
    assert.deepEqual(map[dayStr(0)], { pages: 12, recorded: true });
});

test('readDayMap: legacy plan without history derives streak days honestly (pages unknown)', () => {
    const legacy = { ...createPlan({ durationDays: 30 }), streak: 3, lastReadDate: dayStr(-1) };
    delete legacy.history;
    const map = readDayMap(legacy);
    assert.deepEqual(Object.keys(map).sort(), [dayStr(-3), dayStr(-2), dayStr(-1)].sort());
    assert.deepEqual(map[dayStr(-1)], { pages: null, recorded: false });
    const days = lastNDays(legacy, 7);
    assert.equal(days.length, 7);
    assert.equal(days.at(-1).isToday, true);
    assert.equal(days.at(-1).read, false);
    assert.equal(days.at(-2).read, true);
    assert.equal(days.at(-2).pages, null);
});

test('juzProgress: done/current/upcoming follow currentPage', () => {
    const p = { ...createPlan({ durationDays: 30 }), currentPage: 205 }; // juz 11 (201-220)
    const map = juzProgress(p);
    assert.equal(map.length, 30);
    assert.equal(map.filter((j) => j.status === 'done').length, 10);
    assert.equal(map[10].status, 'current');
    assert.equal(map[11].status, 'upcoming');
    assert.ok(juzProgress({ ...p, completed: true }).every((j) => j.status === 'done'));
    assert.ok(juzProgress(null).every((j) => j.status === 'upcoming'));
});

test('pacePreview + setPace: presets and custom pages re-base the plan', () => {
    const p = markPagesRead(createPlan({ dailyAmount: 'juz' }), 304); // 300 left
    const preview = pacePreview(p, { dailyAmount: 'hizb' }); // ~10.07/day
    assert.equal(preview.pagesPerDay, 11);
    assert.equal(preview.days, Math.ceil(300 / (4 * 604 / 240)));
    assert.equal(preview.finishDate, dayStr(preview.days - 1));
    const custom = pacePreview(p, { dailyPages: 15 });
    assert.deepEqual([custom.pagesPerDay, custom.days], [15, 20]);

    const slowed = setPace(p, { dailyAmount: 'hizb' });
    assert.equal(slowed.dailyAmount, 'hizb');
    assert.equal(slowed.dailyPages, 11);
    assert.equal(pagesRead(slowed), 304); // progress untouched
    assert.equal(remainingDays(slowed), Math.ceil(300 / 11));

    const sped = setPace(p, { dailyPages: 30 });
    assert.equal(sped.dailyAmount, '');
    assert.equal(sped.dailyPages, 30);
    assert.equal(setPace({ ...p, completed: true }, { dailyPages: 30 }).dailyPages, p.dailyPages);
});

test('createPlan from a surah start point', () => {
    const p = createPlan({ durationDays: 30, startSurah: 36 }); // يس starts p.440
    assert.equal(p.startPage, 440);
    assert.equal(p.currentPage, 440);
    assert.equal(planSpan(p), TOTAL_PAGES - 440 + 1);
});

test('withArchivedCompletion: finished plan archived once, old state shape tolerated', () => {
    const done = { ...markPagesRead(createPlan({ durationDays: 30, name: 'ختمة رمضان' }), TOTAL_PAGES) };
    const once = withArchivedCompletion({ plan: done, groups: [], activeGroupId: null });
    assert.equal(once.completedKhatmas.length, 1);
    assert.equal(once.completedKhatmas[0].name, 'ختمة رمضان');
    assert.equal(once.completedKhatmas[0].pages, TOTAL_PAGES);
    assert.equal(once.completedKhatmas[0].finishedDate, dayStr(0));
    const twice = withArchivedCompletion(once);
    assert.equal(twice.completedKhatmas.length, 1); // idempotent by plan id
    const running = withArchivedCompletion({ plan: createPlan({ durationDays: 30 }) });
    assert.deepEqual(running.completedKhatmas, []);
});

// CI rerun marker: khatma tab
