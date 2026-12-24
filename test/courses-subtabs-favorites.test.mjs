import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    createCustomTab, editCustomTab, approveCustomTab, rejectCustomTab,
    withdrawCustomTab, visibleCustomTabs, mergeCustomTabs,
    tabToRow, rowToTab, TAB_SCOPE_LABELS,
    normalizeFavorites, isFavorite, toggleFavorite,
} from '../renderer/src/lib/library-tabs-core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('owner tab: private (owner only) or program (every user)', () => {
    const priv = createCustomTab(
        { area: 'courses', label: 'دورات الفقه', scope: 'private', items: [{ id: 'a/b', title: 'فقه' }] },
        { owner: true, ownerId: 'owner-1' });
    assert.strictEqual(priv.scope, 'private');
    assert.strictEqual(priv.origin, 'owner');
    const prog = createCustomTab(
        { area: 'books', label: 'كتب التزكية', scope: 'program' }, { owner: true, ownerId: 'owner-1' });
    assert.strictEqual(prog.scope, 'program');
    assert.strictEqual(TAB_SCOPE_LABELS.program, 'في البرنامج — لكل المستخدمين');
    assert.strictEqual(TAB_SCOPE_LABELS.private, 'خاص — ليك انت بس');
});

test('user tab: asking for the program means pending, never program directly', () => {
    const asked = createCustomTab(
        { area: 'courses', label: 'مختاراتي', scope: 'program' }, { owner: false, ownerId: 'user-1' });
    assert.strictEqual(asked.scope, 'pending');
    assert.strictEqual(asked.origin, 'user');
    const priv = createCustomTab(
        { area: 'books', label: 'رفي', scope: 'private' }, { ownerId: 'user-1' });
    assert.strictEqual(priv.scope, 'private');
});

test('approval makes a user tab program-wide automatically', () => {
    const pending = createCustomTab(
        { area: 'courses', label: 'مختاراتي', scope: 'pending' }, { ownerId: 'user-1' });
    const approved = approveCustomTab(pending);
    assert.strictEqual(approved.scope, 'program');
    assert.ok(approved.decidedAt);
    assert.throws(() => approveCustomTab(approved), /مش قيد المراجعة/);
    const rejected = rejectCustomTab(pending, { note: 'مكرر' });
    assert.strictEqual(rejected.scope, 'rejected');
    assert.strictEqual(rejected.decisionNote, 'مكرر');
    assert.strictEqual(withdrawCustomTab(approved).scope, 'private');
});

test('visibility: program for all, private/pending only creator + owner', () => {
    const tabs = [
        createCustomTab({ area: 'courses', label: 'برنامج', scope: 'program' }, { owner: true, ownerId: 'owner-1' }),
        createCustomTab({ area: 'courses', label: 'خاص المالك', scope: 'private' }, { owner: true, ownerId: 'owner-1' }),
        createCustomTab({ area: 'courses', label: 'طلب مستخدم', scope: 'pending' }, { ownerId: 'user-1' }),
        createCustomTab({ area: 'books', label: 'كتب', scope: 'program' }, { owner: true, ownerId: 'owner-1' }),
    ];
    const stranger = visibleCustomTabs(tabs, { area: 'courses', viewerId: 'user-2' });
    assert.deepStrictEqual(stranger.map((t) => t.label), ['برنامج']);
    const creator = visibleCustomTabs(tabs, { area: 'courses', viewerId: 'user-1' });
    assert.deepStrictEqual(creator.map((t) => t.label), ['برنامج', 'طلب مستخدم']);
    const owner = visibleCustomTabs(tabs, { area: 'courses', viewerId: 'owner-1', isOwner: true });
    assert.deepStrictEqual(owner.map((t) => t.label), ['برنامج', 'خاص المالك', 'طلب مستخدم']);
});

test('edit keeps a program tab program; merge keeps server decisions', () => {
    const prog = createCustomTab(
        { area: 'books', label: 'تزكية', scope: 'program' }, { owner: true, ownerId: 'o' });
    const edited = editCustomTab(prog, { label: 'تزكية وسلوك' }, { owner: true });
    assert.strictEqual(edited.scope, 'program');
    assert.strictEqual(edited.label, 'تزكية وسلوك');
    const pendingLocal = { ...prog, scope: 'pending' };
    const merged = mergeCustomTabs([pendingLocal], [prog]);
    assert.strictEqual(merged[0].scope, 'program');
});

test('row mapping round-trips for rukn_custom_tabs', () => {
    const tab = createCustomTab(
        { area: 'courses', label: 'فقه', scope: 'pending', items: [{ id: 'p/c', title: 'دورة', meta: 'شيخ' }] },
        { ownerId: 'user-1', ownerName: 'طالب' });
    const row = tabToRow(tab, 'user-1');
    assert.strictEqual(row.owner_id, 'user-1');
    assert.strictEqual(row.scope, 'pending');
    const back = rowToTab({ ...row, created_at: '2026-12-24T00:00:00Z' });
    assert.strictEqual(back.label, 'فقه');
    assert.deepStrictEqual(back.items, [{ id: 'p/c', title: 'دورة', meta: 'شيخ' }]);
});

test('favorites: books + courses toggle in one list', () => {
    let favs = [];
    favs = toggleFavorite(favs, { kind: 'book', id: 'b1', title: 'كتاب', meta: 'مؤلف' });
    favs = toggleFavorite(favs, {
        kind: 'course', id: 'p/c', title: 'دورة', meta: 'شيخ', personId: 'p', courseId: 'c',
    });
    assert.strictEqual(favs.length, 2);
    assert.ok(isFavorite(favs, 'book', 'b1'));
    assert.ok(isFavorite(favs, 'course', 'p/c'));
    favs = toggleFavorite(favs, { kind: 'book', id: 'b1', title: 'كتاب' });
    assert.deepStrictEqual(favs.map((f) => f.kind), ['course']);
    assert.deepStrictEqual(normalizeFavorites([{ kind: 'nope', id: 'x' }, null]), []);
});

test('courses subtabs: program first/default, then mine, then favorites', () => {
    const src = read('renderer/src/pages/CoursesPage.jsx');
    assert.match(src, /parseHash\(\)\.query\.tab \|\| 'program'/);
    const bar = src.slice(src.indexOf('<SubTabsBar'));
    assert.ok(bar.indexOf('دورات البرنامج') > -1);
    assert.ok(bar.indexOf('دورات البرنامج') < bar.indexOf('إضافاتي'));
    assert.ok(bar.indexOf('إضافاتي') < bar.indexOf('المفضلة'));
    assert.match(src, /effectiveSubtab === 'mine'/);
    assert.match(src, /<UserCoursesPanel/);
    assert.match(src, /<FavoritesPanel/);
    assert.match(src, /customTabs=\{lib\.areaTabs\}/);
    assert.ok(!src.includes('مجتمع'));
});

test('library subtabs: program books, my books, favorites, custom tabs', () => {
    const src = read('renderer/src/pages/BooksPage.jsx');
    assert.match(src, /useState\('community'\)/);
    const bar = src.slice(src.indexOf('<SubTabsBar'));
    assert.ok(bar.indexOf('كتب البرنامج') < bar.indexOf('كتبي'));
    assert.ok(bar.indexOf('كتبي') < bar.indexOf('المفضلة'));
    assert.match(src, /tab === 'favorites'/);
    assert.match(src, /<FavoritesPanel/);
    assert.ok(!src.includes('مجتمع'));
});

test('owner controls are owner-gated in the shared tab UI', () => {
    const src = read('renderer/src/components/LibraryTabs.jsx');
    assert.match(src, /isOwner \? 'في البرنامج — لكل المستخدمين' : 'اطلب نشره في البرنامج'/);
    assert.match(src, /isOwner && tab\.scope === 'pending'/);
    assert.match(src, /اعتمد وانشر في البرنامج/);
    assert.match(src, /هيبقى في البرنامج لكل المستخدمين تلقائيًا/);
    assert.ok(!src.includes('مجتمع'));
});

test('server migration: RLS + guard refuse forged program tabs', () => {
    const sql = read('supabase/migrations/20261224030000_rukn_custom_tabs.sql');
    assert.match(sql, /create table if not exists public\.rukn_custom_tabs/);
    assert.match(sql, /area in \('books', 'courses'\)/);
    assert.match(sql, /scope in \('private', 'pending', 'program', 'rejected'\)/);
    assert.match(sql, /new\.scope = 'program' or new\.origin = 'owner'[\s\S]*not public\.rukn_is_moderator\(\)/);
    assert.match(sql, /enable row level security/);
    assert.match(sql, /scope = 'program' or owner_id = auth\.uid\(\)/);
});
