import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emptyLog, recordPage, setGoal, computeStats, normalizeLog, dayStr } from '../renderer/src/lib/quran-goals.js';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const D = (y, m, d) => new Date(y, m - 1, d, 12);
test('goal is off by default and pages count once per day', () => {
  let log = emptyLog();
  assert.equal(log.goal, 0);
  log = recordPage(log, 5, D(2027, 3, 10));
  log = recordPage(log, 5, D(2027, 3, 10));
  log = recordPage(log, 6, D(2027, 3, 10));
  log = recordPage(log, 9999, D(2027, 3, 10));
  assert.deepEqual(log.days['2027-03-10'], [5, 6]);
});
test('stats: today, streak against the goal, week, distinct pages', () => {
  let log = setGoal(emptyLog(), 2);
  for (const [d, pages] of [[10, [1, 2]], [9, [3, 4, 5]], [8, [6]], [7, [7, 8]]]) for (const p of pages) log = recordPage(log, p, D(2027, 3, d));
  const s = computeStats(log, D(2027, 3, 10));
  assert.equal(s.today, 2); assert.equal(s.goalDone, true);
  assert.equal(s.streak, 2); /* day 8 read only 1 page, below the goal */
  assert.equal(s.week, 8); assert.equal(s.distinctPages, 8);
  const s2 = computeStats(log, D(2027, 3, 11)); /* today empty does not break the streak */
  assert.equal(s2.today, 0); assert.equal(s2.streak, 2);
});
test('normalize drops bad data', () => {
  const l = normalizeLog({ goal: -3, days: { bad: [1], '2027-01-01': ['x', 3, 3, 700] } });
  assert.equal(l.goal, 0); assert.deepEqual(l.days, { '2027-01-01': [3] });
  assert.equal(dayStr(D(2027, 1, 5)), '2027-01-05');
});
test('wired: route, nav entry, reader hook', () => {
  assert.match(read('renderer/src/App.jsx'), /\/quran-goals/);
  assert.match(read('renderer/src/lib/nav-items.js'), /\/quran-goals/);
  assert.match(read('renderer/src/pages/QuranPage.jsx'), /recordGoalPage/);
});
