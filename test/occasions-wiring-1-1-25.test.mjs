import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OCCASION_ALERT_KEYS } from '../renderer/src/lib/hijri-occasions.js';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('bridge occasion table has the same keys as the lib', () => {
  const b = read('mobile/src/capacitor-bridge.js');
  const keys = [...b.slice(b.indexOf('var OCCASION_ITEMS'), b.indexOf('function hijriMonthDay')).matchAll(/key: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(keys, [...OCCASION_ALERT_KEYS]);
});
test('occasion alerts are opt-in and wired in bridge and settings', () => {
  const b = read('mobile/src/capacitor-bridge.js');
  assert.match(b, /hijri_occasion_alerts: false/);
  assert.match(b, /settings\.hijri_occasion_alerts === true/);
  const s = read('renderer/src/pages/SettingsPage.jsx');
  assert.match(s, /hijri_occasion_alerts === true/);
  assert.match(s, /hijri_occasion_list/);
});
