import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('native updater plugin is registered and restricted', () => {
  const j = read('mobile/android/app/src/main/java/org/rukn/Rukn/RuknUpdaterPlugin.java');
  assert.match(j, /ALLOWED_PREFIX = "https:\/\/github.com\/BN-Nasser\/Rukn-releases\/releases\/download\//);
  assert.match(j, /getPackageArchiveInfo/);
  assert.match(j, /canRequestPackageInstalls/);
  assert.match(read('mobile/android/app/src/main/java/org/rukn/Rukn/MainActivity.java'), /RuknUpdaterPlugin\.class/);
  assert.match(read('mobile/android/app/src/main/AndroidManifest.xml'), /REQUEST_INSTALL_PACKAGES/);
});
test('bridge downloads and installs through RuknUpdater', () => {
  const b = read('mobile/src/capacitor-bridge.js');
  assert.match(b, /capPlugin\('RuknUpdater'\)/);
  assert.match(b, /up\.install\(\)/);
  assert.match(b, /MIRROR_LATEST/);
});
