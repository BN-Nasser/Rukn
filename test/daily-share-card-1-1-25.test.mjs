import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cardRows, wrapLines } from '../renderer/src/lib/daily-share-card.js';
test('cardRows keeps valid times only and never invents one', () => {
  const r = cardRows({ fajr: '04:55', sunrise: '', dhuhr: '11:58', asr: undefined, maghrib: '17:01', isha: 'bad' });
  assert.deepEqual(r.map((x) => x.key), ['fajr', 'dhuhr', 'maghrib']);
});
test('wrapLines does not alter the words', () => {
  const t = 'a b c d e f g';
  assert.equal(wrapLines((s) => s.length * 10, t, 40).join(' '), t);
});
test('PrayerHome opens the daily share card', () => {
  const h = fs.readFileSync(new URL('../renderer/src/pages/PrayerHomePage.jsx', import.meta.url), 'utf8');
  assert.match(h, /<DailyShareCard/);
});
