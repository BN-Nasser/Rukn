import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const has = (p) => existsSync(new URL(`../${p}`, import.meta.url));

// Mohamed asked for the original app icon back («رجع ايكونة البرنامج
// زي ما كانت»): the pre-01719b2 leaf logo everywhere, no mihrab SVG.
test('icon: original logo on every renderer surface', () => {
    for (const file of [
        'renderer/src/components/Sidebar.jsx',
        'renderer/src/components/Titlebar.jsx',
        'renderer/src/components/MobileShell.jsx',
        'renderer/src/components/LockScreen.jsx',
    ]) {
        assert.match(read(file), /assets\/logo-2\.png/, `${file} must use the original logo-2.png`);
    }
    assert.match(read('renderer/src/pages/AboutPage.jsx'), /assets\/logo\.png/);
    assert.match(read('renderer/index.html'), /src="\/logo\.png"/, 'boot splash uses the original logo');
    for (const gone of [
        'resources/icon.svg',
        'renderer/src/assets/logo.svg',
        'renderer/public/logo.svg',
        'scripts/generate-icons.py',
    ]) {
        assert.equal(has(gone), false, `${gone} (new-icon source) must stay removed`);
    }
});

test('icon: website favicon and README use the original mark', () => {
    assert.match(read('website/assets/favicon.svg'), /#d9b45b/, 'original gold star + R favicon');
    assert.match(read('README.md'), /resources\/icon\.png/);
});

test('icon: Android adaptive icon back to the original', () => {
    for (const file of [
        'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
        'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml',
    ]) {
        assert.match(read(file), /@mipmap\/ic_launcher_foreground/);
    }
    assert.match(
        read('android/app/src/main/res/values/ic_launcher_background.xml'),
        /#FFFFFF/,
        'original adaptive background',
    );
    assert.equal(
        has('android/app/src/main/res/drawable/ic_launcher_foreground.xml'),
        false,
        'new-icon vector foreground must stay removed',
    );
});
