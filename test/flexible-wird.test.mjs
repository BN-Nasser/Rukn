/* الورد المرن (2026-12-24): أي عدد من الأوراد في اليوم الواحد من
 * غير حد — بعد ورد اليوم يظهر ورد بكرة، وبعده اللي بعده، وهكذا —
 * والتراجع يرجّع آخر إكمال (وأكتر من واحد) لغير مكتمل. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    createPlan, completeWird, todaysWird, flexibleWird, wirdsDoneOn,
    canUndoWird, undoLastWird, undoLastWirdInState, withArchivedCompletion,
    markPagesRead, TOTAL_PAGES,
} from '../renderer/src/lib/khatmah.js';
import { buildKhatmaCard } from '../renderer/src/lib/khatma-card.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-24';
const fresh = () => ({ ...createPlan({ dailyPages: 20 }), startDate: TODAY });

test('unlimited awrad per day: today, tomorrow, and beyond — no cap', () => {
    let p = fresh();
    for (let i = 1; i <= 7; i++) {
        const w = todaysWird(p, TODAY);
        assert.equal(w.start, 1 + (i - 1) * 20, `wird ${i} starts where the last ended`);
        assert.equal(w.count, 20);
        p = completeWird(p, TODAY);
        const f = flexibleWird(p, TODAY);
        assert.equal(f.doneToday, i);
        assert.equal(f.pagesToday, i * 20, 'pages today are not clamped to one wird');
        assert.equal(f.extraToday, Math.max(0, i - 1));
        assert.equal(f.daysAhead, Math.max(0, i - 1));
        assert.equal(f.nextIsExtra, true);
    }
    assert.equal(p.currentPage, 141);
    assert.equal(todaysWird(p, TODAY).start, 141, 'the 8th wird is offered immediately');
});

test('extra wirds run at the normal pace, not the catch-up pace', () => {
    // Behind schedule: started 10 days ago, nothing read -> today's
    // wird is catch-up sized; the extra wird after it is a normal day.
    let p = { ...createPlan({ dailyPages: 20 }), startDate: '2026-12-14' };
    const first = todaysWird(p, TODAY);
    assert.ok(first.count > 20, `catch-up wird ${first.count} > 20`);
    p = completeWird(p, TODAY);
    assert.equal(todaysWird(p, TODAY).count, 20, 'next wird = tomorrow-sized');
    p = completeWird(p, TODAY);
    assert.equal(todaysWird(p, TODAY).count, 20);
    assert.equal(flexibleWird(p, TODAY).doneToday, 2);
});

test('undo reverts the last completion back to not-completed, repeatedly', () => {
    let p = fresh();
    p = completeWird(completeWird(completeWird(p, TODAY), TODAY), TODAY);
    assert.equal(p.currentPage, 61);
    assert.equal(canUndoWird(p, TODAY), true);
    p = undoLastWird(p, TODAY);
    assert.equal(p.currentPage, 41, 'third wird un-completed');
    assert.equal(p.pagesReadToday, 40);
    assert.equal(flexibleWird(p, TODAY).doneToday, 2);
    p = undoLastWird(undoLastWird(p, TODAY), TODAY);
    assert.equal(p.currentPage, 1);
    assert.equal(p.pagesReadToday, 0);
    assert.equal(p.lastReadDate, '', 'the day never happened');
    assert.equal(p.streak, 0);
    assert.deepEqual(p.history, []);
    assert.equal(canUndoWird(p, TODAY), false);
    assert.equal(undoLastWird(p, TODAY).currentPage, 1, 'undo with empty stack is a no-op');
});

test('undo preserves partial reading done after the completion', () => {
    let p = fresh();
    p = completeWird(p, TODAY); // 1..20 done
    p = markPagesRead(p, 5, TODAY); // partial into the next wird
    p = undoLastWird(p, TODAY);
    assert.equal(p.currentPage, 6, 'back to wird start + the 5 partial pages');
    assert.equal(p.pagesReadToday, 5);
    assert.equal(p.history[0].pages, 5);
});

test('undo after completing the whole khatma un-completes it and drops the archive', () => {
    let p = { ...fresh(), currentPage: 590 };
    p = completeWird(p, TODAY);
    assert.equal(p.completed, true);
    let state = withArchivedCompletion({ plan: p, groups: [], activeGroupId: null, completedKhatmas: [] }, TODAY);
    assert.equal(state.completedKhatmas.length, 1);
    state = undoLastWirdInState(state, TODAY);
    assert.equal(state.plan.completed, false);
    assert.equal(state.plan.currentPage, 590);
    assert.equal(state.completedKhatmas.length, 0, 'no false archive from a mistaken tap');
});

test('legacy plan (no completion stack): today undo + done count from pagesReadToday', () => {
    const legacy = {
        ...fresh(), currentPage: 41, pagesReadToday: 40,
        lastReadDate: TODAY, streak: 3, history: [{ date: TODAY, pages: 40 }],
    };
    delete legacy.completions;
    assert.equal(wirdsDoneOn(legacy, TODAY), 2);
    assert.equal(canUndoWird(legacy, TODAY), true);
    const undone = undoLastWird(legacy, TODAY);
    assert.equal(undone.currentPage, 21);
    assert.equal(undone.pagesReadToday, 20);
    assert.equal(undone.history[0].pages, 20);
});

test('card model exposes flexible state; next wird + tomorrow shift after extras', () => {
    let p = fresh();
    p = completeWird(completeWird(p, TODAY), TODAY); // today + tomorrow done
    const card = buildKhatmaCard(p, { today: TODAY });
    assert.equal(card.doneToday, 2);
    assert.equal(card.extraToday, 1);
    assert.equal(card.daysAhead, 1);
    assert.equal(card.pagesToday, 40);
    assert.equal(card.canUndo, true);
    assert.equal(card.undoable, 2);
    assert.equal(card.nextIsExtra, true);
    assert.equal(card.today.start, 41, 'next wird offered right away');
    assert.equal(card.today.leftToday, 20);
    assert.equal(card.tomorrow.start, 61);
    const back = buildKhatmaCard(undoLastWird(p, TODAY), { today: TODAY });
    assert.equal(back.doneToday, 1);
    assert.equal(back.today.start, 21);
});

test('last stretch: extra wirds stop only at the end of the mushaf', () => {
    let p = { ...fresh(), currentPage: TOTAL_PAGES - 25 };
    p = completeWird(p, TODAY);
    assert.equal(todaysWird(p, TODAY).count, 6);
    p = completeWird(p, TODAY);
    assert.equal(p.completed, true);
    assert.equal(completeWird(p, TODAY).currentPage, TOTAL_PAGES, 'no wird past the end');
});

test('UI wiring: home, wird page, khatma page and widget offer next + undo', () => {
    const home = read('renderer/src/pages/Home.jsx');
    for (const label of ['الورد التالي — كمّل براحتك', 'أنجزت اليوم', 'سابق وردك بـ',
        'WirdUndoControl', 'من غير حد', 'undoLastWirdInState']) {
        assert.ok(home.includes(label), `home missing ${label}`);
    }
    assert.ok(!home.includes('undoPlan'), 'one-shot in-memory undo replaced by persisted stack');
    const wird = read('renderer/src/pages/CurrentWirdPage.jsx');
    assert.ok(wird.includes('undoLastWirdInState') && wird.includes('أتممت هذا الورد كمان'));
    const khatma = read('renderer/src/pages/KhatmahPage.jsx');
    assert.ok(khatma.includes('completeWird(plan)') && khatma.includes('handleUndoWird'));
    assert.ok(!khatma.includes('markPagesRead(plan, wird.count)'),
        'khatma page completion must record on the undo stack');
    const view = read('renderer/src/components/WidgetView.jsx');
    assert.ok(view.includes('WirdUndoControl') && view.includes('أنجزت اليوم'));
    assert.ok(read('renderer/src/components/WirdUndoControl.jsx').includes('undoWirdLabel'));
    const data = read('renderer/src/lib/widget-data.js');
    assert.ok(data.includes('undoLastWirdInState(state)'), 'widget undo must hit the real plan');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.hkc-wird-dots') && css.includes('var(--feature-gold)'));
});
