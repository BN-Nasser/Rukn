/* Rukn 1.1.3 — layout gap fix: the page content was capped at 980px and
 * centred inside a ~1210px content area, leaving a wide empty black band
 * between the sidebar and the main content on a 1440px window.
 * The content must now fill the space next to the sidebar.
 * Rukn 1.1.12 (user order): the cap is gone entirely — .page is now
 * max-width: none, content flush against the sidebar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('1.1.3: .page fills the content area next to the sidebar (no 980px cap)', () => {
    const css = read('renderer/src/styles/theme.css');
    const m = css.match(/\.page\s*\{[^}]*\}/);
    assert.ok(m, '.page rule missing');
    assert.ok(m[0].includes('max-width: none'), `.page must be uncapped (max-width: none), got: ${m[0]}`);
    assert.ok(!m[0].includes('980px'), '.page must not still cap at 980px');
});

test('1.1.3: .content padding tightened (no wide empty band)', () => {
    const css = read('renderer/src/styles/theme.css');
    const m = css.match(/\.content\s*\{[^}]*\}/);
    assert.ok(m, '.content rule missing');
    assert.ok(m[0].includes('padding: 20px 24px 48px'), `.content padding must be 20px 24px 48px, got: ${m[0]}`);
});

test('1.1.3: fullscreen mushaf also widened (no 980px cap left)', () => {
    const css = read('renderer/src/styles/theme.css');
    assert.ok(!css.includes('max-width: 980px'), 'no 980px max-width cap must remain in theme.css');
    assert.ok(css.includes('.reader-fullscreen-page .mushaf-card { max-width: 1080px'), 'fullscreen mushaf must be 1080px');
});

test('1.1.3: sidebar width unchanged (only the empty band was removed)', () => {
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('--sidebar-w: 228px'), 'sidebar width must stay 228px');
});
