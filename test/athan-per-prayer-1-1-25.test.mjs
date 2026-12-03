import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('per-prayer adhan voice: defaults keep the general sound, bridge and settings wired', () => {
  const b = read('mobile/src/capacitor-bridge.js');
  assert.match(b, /athan_fajr: ''/);
  assert.match(b, /function athanFileFor/);
  assert.equal((b.match(/athanFileFor\(/g) || []).length, 3);
  const s = read('renderer/src/pages/SettingsPage.jsx');
  assert.match(s, /athan_' \+ k/);
  assert.match(s, /الصوت العام/);
});
