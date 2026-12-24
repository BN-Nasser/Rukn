/* Dense layouts: no large voids in any main tab (owner directive). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const css = read('renderer/src/styles/theme.css');

test('content fills the window: page/section/settings/khatmah at 1480px', () => {
    assert.ok(css.includes('.page { max-width: 1480px; width: 100%;'));
    assert.ok(css.includes('.section-bar { max-width: 1480px;'));
    assert.ok(css.includes('.settings-page, .kh-page, .about-embedded { max-width: 1480px; }'));
});

test('hero spreads across the width instead of a narrow centre column', () => {
    assert.ok(css.includes('.ph-body { text-align: start; margin-inline: 0; max-width: 780px;'));
    assert.ok(css.includes('.premium-header { min-height: 116px;'));
});

test('cards size to content in more columns (adhkar/knowledge/courses/quran index)', () => {
    assert.ok(css.includes('.adhkar-cat-grid { grid-template-columns: repeat(3, minmax(0, 1fr));'));
    assert.ok(css.includes('.knowledge-grid { flex: none; grid-auto-rows: auto; }'));
    assert.ok(css.includes('.courses-people-grid { grid-template-columns: repeat(4, 1fr);'));
    assert.ok(css.includes('.page .grid.grid-3 { grid-template-columns: repeat(5, 1fr);'));
});

test('wallpaper picker is a full-width grid that cannot clip', () => {
    assert.ok(css.includes('.wallpaper-grid { grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));'));
    assert.ok(css.includes('width: 100%; box-sizing: border-box;'));
});

test('prayer setup bottom is filled with quick links and occasions', () => {
    const page = read('renderer/src/pages/PrayerPage.jsx');
    assert.ok(page.includes('prayer-quick-grid'));
    assert.ok(page.includes('prayer-occasions'));
    for (const route of ['/imsakiya', '/fasting', '/qibla', '/maps']) assert.ok(page.includes(route), route);
});
