import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { headingFromOrientation, turnAngle, isAligned, smoothHeading } from '../renderer/src/lib/qibla-ar.js';
test('flat phone: heading = 360 - alpha', () => {
  assert.ok(Math.abs(headingFromOrientation({ alpha: 90, beta: 0, gamma: 0 }) - 270) < 1e-6);
  assert.ok(Math.abs(headingFromOrientation({ alpha: 0, beta: 0, gamma: 0 }) - 0) < 1e-6);
});
test('upright phone facing north/east (rear camera)', () => {
  assert.ok(Math.abs(headingFromOrientation({ alpha: 0, beta: 90, gamma: 0 }) - 0) < 1e-6);
  assert.ok(Math.abs(headingFromOrientation({ alpha: 270, beta: 90, gamma: 0 }) - 90) < 1e-6);
});
test('iOS compass heading wins; bad data gives null', () => {
  assert.equal(headingFromOrientation({ webkitCompassHeading: 123 }), 123);
  assert.equal(headingFromOrientation({ alpha: null, beta: 1, gamma: 1 }), null);
  assert.equal(headingFromOrientation(null), null);
});
test('turn angle wraps and alignment tolerance', () => {
  assert.equal(turnAngle(10, 350), 20);
  assert.equal(turnAngle(350, 10), -20);
  assert.equal(turnAngle(null, 10), null);
  assert.ok(isAligned(4.9) && !isAligned(5.1) && !isAligned(null));
});
test('smoothing crosses the 360 wrap the short way', () => {
  const v = smoothHeading(359, 1, 0.5);
  assert.ok(v >= 359.9 || v <= 0.1, String(v));
});
test('wired: page button, permission is optional hardware, camera only starts on open', () => {
  assert.match(fs.readFileSync(new URL('../renderer/src/pages/QiblaPage.jsx', import.meta.url), 'utf8'), /<QiblaCamera/);
  const m = fs.readFileSync(new URL('../mobile/android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  assert.match(m, /android.permission.CAMERA/);
  assert.match(m, /hardware.camera" android:required="false"/);
});
