import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyLayout, moveCard, toggleHidden, normalizeLayout } from '../renderer/src/lib/home-layout.js';
const items = [{ to: '/a' }, { to: '/b' }, { to: '/c' }, { to: '/settings' }];
test('default layout keeps the built-in order and shows everything', () => {
  assert.deepEqual(applyLayout(items, undefined).map((i) => i.to), ['/a', '/b', '/c', '/settings']);
});
test('move, hide, and new cards go to the end', () => {
  let l = moveCard(items, null, '/c', -1);
  assert.deepEqual(applyLayout(items, l).map((i) => i.to), ['/a', '/c', '/b', '/settings']);
  l = toggleHidden(l, '/a');
  assert.deepEqual(applyLayout(items, l).map((i) => i.to), ['/c', '/b', '/settings']);
  assert.deepEqual(applyLayout(items, l, true).length, 4);
  assert.deepEqual(applyLayout([...items, { to: '/new' }], l).map((i) => i.to).slice(-1), ['/new']);
});
test('settings card cannot be hidden; bad input is ignored', () => {
  assert.deepEqual(toggleHidden(null, '/settings').hidden, []);
  assert.deepEqual(normalizeLayout({ order: ['x', '/a', '/a'], hidden: ['/settings', 5] }), { order: ['/a'], hidden: [] });
});
test('Home is wired to the layout helpers', () => {
  const h = fs.readFileSync(new URL('../renderer/src/pages/Home.jsx', import.meta.url), 'utf8');
  assert.match(h, /applyLayout\(QUICK/);
  assert.match(h, /home_layout/);
});
