/* Sidebar / name-list hardening: a name must take all the space its
 * row actually has — never letter-broken (My Life -> My/Life,
 * Work -> Wor/k) and never clipped while room remains. The label is
 * the flexible child (flex:1; min-width:0), ellipsis only on genuine
 * overflow, full name in the title attribute. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const css = read('renderer/src/styles/theme.css');
const block = css.slice(css.indexOf('Sidebar / name-list hardening'));
const rule = (sel) => {
    const m = block.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
    assert.ok(m, `${sel} rule missing in hardening block`);
    return m[1];
};

test('no break-all / anywhere-wrap in the name hardening block', () => {
    assert.ok(!/word-break:\s*break-all/.test(block), 'break-all must never be declared for names');
    assert.ok(!block.includes('overflow-wrap: anywhere'), 'anywhere-wrap breaks words letter by letter');
});

for (const sel of ['.nav-label', '.side-subitem-label', '.folder-chip-main b']) {
    test(`${sel}: flexible label, ellipsis only on real overflow`, () => {
        const r = rule(sel);
        assert.match(r, /flex:\s*1 1 auto/);
        assert.match(r, /min-width:\s*0/);
        assert.match(r, /white-space:\s*nowrap/);
        assert.match(r, /text-overflow:\s*ellipsis/);
        assert.match(r, /word-break:\s*normal/);
        assert.match(r, /overflow-wrap:\s*normal/);
    });
}

for (const sel of ['.sidebar-quick-label', '.m-tab-label']) {
    test(`${sel}: full cell width, no letter-breaking`, () => {
        const r = rule(sel);
        assert.match(r, /max-width:\s*100%/);
        assert.match(r, /min-width:\s*0/);
        assert.match(r, /text-overflow:\s*ellipsis/);
        assert.match(r, /word-break:\s*normal/);
    });
}

test('brand text is flexible and cannot spill from the icon rail', () => {
    assert.match(rule('.sidebar-brand-text'), /flex:\s*1 1 auto/);
    assert.match(rule('.sidebar-brand-text'), /min-width:\s*0/);
    assert.ok(block.includes('.sidebar .sidebar-brand-text, .sidebar .side-subnav { display: none; }'),
        'icon-only sidebar must hide brand text and subnav');
});

test('folder chip: name flexes, count/tools never shrink', () => {
    assert.match(rule('.folder-chip-main'), /flex:\s*1 1 auto/);
    assert.match(rule('.folder-chip-main'), /min-width:\s*0/);
    assert.match(rule('.folder-chip-tools'), /flex:\s*0 0 auto/);
});

test('full name rides in title attributes (sidebar, tabs, folders, downloads)', () => {
    const sidebar = read('renderer/src/components/Sidebar.jsx');
    for (const s of ['title={hub.label}', 'title={s.label}', 'title={q.label}',
        'className="nav-label"', 'className="side-subitem-label"', 'className="sidebar-quick-label"']) {
        assert.ok(sidebar.includes(s), `Sidebar.jsx missing ${s}`);
    }
    assert.ok(read('renderer/src/components/MobileShell.jsx').includes('title={t.label}'));
    assert.ok(read('renderer/src/pages/BooksPage.jsx').includes('title={folder.name}'));
    assert.ok(read('renderer/src/components/DownloadSheet.jsx').includes('dl-lesson-title" title='));
    assert.ok(read('renderer/src/components/DownloadsPanel.jsx').includes('dl-job-title" title='));
});
