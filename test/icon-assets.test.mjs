import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const has = (p) => existsSync(new URL(`../${p}`, import.meta.url));

// The old leaf logo must never come back: one master SVG (mihrab arch +
// crescent + open mushaf on emerald/gold) feeds the UI, the website
// favicon and every generated binary (scripts/generate-icons.py).
test('icon: master SVG is the single source for UI + favicon', () => {
    const master = read('resources/icon.svg');
    assert.match(master, /#e7c46a/i, 'champagne gold identity');
    assert.match(master, /#0e4d38|#083626/i, 'emerald identity');
    for (const copy of [
        'renderer/src/assets/logo.svg',
        'renderer/public/logo.svg',
        'website/assets/favicon.svg',
    ]) {
        assert.equal(read(copy), master, `${copy} drifted from the master`);
    }
    assert.ok(has('scripts/generate-icons.py'), 'icon generator missing');
});

test('icon: no renderer surface imports the old leaf PNG logo', () => {
    for (const file of [
        'renderer/src/components/Sidebar.jsx',
        'renderer/src/components/Titlebar.jsx',
        'renderer/src/components/MobileShell.jsx',
        'renderer/src/components/LockScreen.jsx',
        'renderer/src/pages/AboutPage.jsx',
    ]) {
        const src = read(file);
        assert.match(src, /assets\/logo\.svg/, `${file} must use logo.svg`);
        assert.doesNotMatch(src, /logo-?2?\.png/, `${file} still uses leaf PNG`);
    }
    assert.match(read('renderer/index.html'), /src="\/logo\.svg"/);
});

test('icon: Android adaptive icon is the Rukn mark, not Capacitor default', () => {
    for (const file of [
        'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
        'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml',
    ]) {
        assert.match(read(file), /@drawable\/ic_launcher_foreground/);
    }
    const fg = read('android/app/src/main/res/drawable/ic_launcher_foreground.xml');
    assert.match(fg, /#E7C46A/, 'gold foreground mark');
    assert.match(
        read('android/app/src/main/res/values/ic_launcher_background.xml'),
        /#073626/,
        'emerald adaptive background',
    );
    assert.doesNotMatch(
        read('android/app/src/main/res/drawable/ic_launcher_background.xml'),
        /26A69A/,
        'Capacitor teal grid background must be gone',
    );
});
