import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
let css = fs.readFileSync(new URL('../renderer/src/styles/theme.css', import.meta.url), 'utf8');
css = css.replace(/\/\*[\s\S]*?\*\//g, '');
const jsx = fs.readFileSync(new URL('../renderer/src/components/Titlebar.jsx', import.meta.url), 'utf8');
test('window buttons: no-drag, visible hover, no titlebar blur repaint', () => {
  const bar = css.match(/\.titlebar \{([^}]*)\}/)[1];
  assert.doesNotMatch(bar, /backdrop-filter:/);
  const btn = css.match(/\.win-btn \{([^}]*)\}/)[1];
  assert.match(btn, /-webkit-app-region: no-drag/);
  assert.match(btn, /pointer-events: auto/);
  assert.match(css, /\.win-btn:hover \{[^}]*color-mix/);
  assert.match(css, /\.win-btn\.close:hover \{[^}]*--danger/);
  assert.match(css, /\.win-btn svg \{ pointer-events: none; \}/);
  assert.equal((jsx.match(/type="button" className="win-btn/g) || []).length, 3);
});

test('adhkar reader: windowed by default, exit + maximize buttons', () => {
  const page = fs.readFileSync(new URL('../renderer/src/pages/AdhkarPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /useState\(false\)/);
  assert.match(page, /adhkar-reader-exit/);
  assert.match(page, /خروج/);
  assert.match(page, /setReaderMax/);
  assert.match(css, /\.adhkar-reader \{[^}]*inset:calc\(var\(--titlebar-h/);
  assert.match(css, /\.adhkar-reader\.is-maximized \{ inset:0/);
});

test('adhkar counter: badge is a button, fast-tap drift tolerated', () => {
  const page = fs.readFileSync(new URL('../renderer/src/pages/AdhkarPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /createTapGuard\(28\)/);
  assert.match(page, /adhkar-reader-count[^>]*onClick=\{tapCount\}/);
});
