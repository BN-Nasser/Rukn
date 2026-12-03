import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (r) => fs.readFileSync(new URL('../' + r, import.meta.url), 'utf8');
const b = read('mobile/src/capacitor-bridge.js');
test('Drive backup: off by default, least-privilege scope, secrets never in backups', () => {
  assert.match(b, /auth\/drive\.file'/);
  assert.doesNotMatch(b, /auth\/drive'/);
  assert.match(b, /GD_KEY = 'rukn:mobile:backup:gdrive'/); /* backup prefix is excluded by backupKeyAllowed */
  assert.match(b, /st\.enabled === true/);
  assert.match(b, /return \{ ok: true \};|ok: true, sections/);
});
test('Drive backup: device flow, no client id shipped in the app', () => {
  assert.match(b, /oauth2\.googleapis\.com\/device\/code/);
  assert.match(b, /grant-type:device_code/);
  assert.doesNotMatch(b, /\d{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com/);
});
test('Settings shows the Drive group only when the bridge exposes it', () => {
  const s = read('renderer/src/pages/SettingsPage.jsx');
  assert.match(s, /backup\.drive \? <DriveBackupSection/);
  assert.match(s, /نسخ Google Drive الاحتياطي/);
});
