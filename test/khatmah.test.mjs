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
