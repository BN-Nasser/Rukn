import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const res = new URL('../mobile/android/app/src/main/res/', import.meta.url).pathname;
test('adaptive icon has a monochrome layer for themed icons', () => {
  for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const x = fs.readFileSync(res + 'mipmap-anydpi-v26/' + f, 'utf8');
    assert.match(x, /<monochrome android:drawable="@mipmap\/ic_launcher_monochrome"/);
  }
  for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) assert.ok(fs.existsSync(`${res}mipmap-${d}/ic_launcher_monochrome.png`));
});
test('splash icon is a transparent PNG (no boxed background)', () => {
  const b = fs.readFileSync(res + 'drawable/rukn_splash_icon.png');
  assert.equal(b[25], 6); // PNG colour type 6 = RGBA
});
