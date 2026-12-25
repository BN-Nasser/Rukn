import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeStore, createPlaylist, renamePlaylist, deletePlaylist,
    duplicatePlaylist, setPlaylistSource, addItems, removeItem, moveItem,
    itemAvailability, visibleItems, playableItems, nextIndex, prevIndex,
    normalizePlayerSettings, syncProjection, mergeRecitation, boundedProjection,
} from '../renderer/src/lib/recitation-playlists.js';
import {
    collectSections, buildSyncPayload, mergeSyncPayloads, validateSyncPayload,
    SYNC_SECTIONS, SYNC_NEVER_KEYS, SYNC_SETTINGS_KEYS,
} from '../renderer/src/lib/sync-core.js';

const surah = (id, reciterId, n, name = 'قارئ') => ({
    id, kind: 'surah', surah: n, reciterId, reciterName: name,
    title: `سورة ${n}`, sub: name, addedAt: 1,
});
const local = (id, path) => ({
    id, kind: 'local', title: 'ملف محلي', sub: 'ملف محلي', path, size: 10, addedAt: 1,
});

function mixedStore() {
    let { store, playlist } = createPlaylist(normalizeStore(null), 'مختلطة', 1000);
    store = addItems(store, playlist.id, [
        surah('a', 10, 36, 'العفاسي'),
        surah('b', 20, 18, 'الحصري'),
        local('c', '/home/user/secret-recitation.mp3'),
        { id: 'd', kind: 'download', title: 'من رابط', sub: 'Tuneget', path: '/home/user/dl.mp3', url: 'https://example.com/private', size: 5 },
    ], 1001);
    return { store, id: playlist.id };
}

test('multiple playlists: create, rename, duplicate, delete with tombstone', () => {
    let { store, playlist: one } = createPlaylist(normalizeStore(null), 'الأولى', 1);
    ({ store } = createPlaylist(store, 'الثانية', 2));
    assert.equal(store.playlists.length, 2);
    store = renamePlaylist(store, one.id, 'صباحية', 3);
    assert.equal(store.playlists[0].name, 'صباحية');
    const dup = duplicatePlaylist(store, one.id, 4);
    store = dup.store;
    assert.equal(store.playlists.length, 3);
    assert.match(dup.playlist.name, /نسخة/);
    store = deletePlaylist(store, one.id, 5);
    assert.equal(store.playlists.length, 2);
    assert.equal(store.deleted[one.id], 5);
});

test('mixed playlist: surahs from two reciters + local + downloaded URL', () => {
    const { store, id } = mixedStore();
    const playlist = store.playlists.find((p) => p.id === id);
    assert.deepEqual(playlist.items.map((i) => i.kind), ['surah', 'surah', 'local', 'download']);
    assert.notEqual(playlist.items[0].reciterId, playlist.items[1].reciterId);
    const moved = moveItem(store, id, 'c', -1, 2000);
    assert.deepEqual(moved.playlists[0].items.map((i) => i.id), ['a', 'c', 'b', 'd']);
    const removed = removeItem(moved, id, 'b', 2001);
    assert.deepEqual(removed.playlists[0].items.map((i) => i.id), ['a', 'c', 'd']);
});

test('downloaded-only mode never shows or plays online items', () => {
    const { store, id } = mixedStore();
    const downloaded = new Set(['10:36']); // only Alafasy Yasin on device
    const availabilityOf = (item) => itemAvailability(item, downloaded);
    let playlist = store.playlists[0];
    assert.equal(visibleItems(playlist, availabilityOf).length, 4); // online mode: all
    const localOnly = setPlaylistSource(store, id, 'downloaded', 3000);
    playlist = localOnly.playlists[0];
    assert.deepEqual(visibleItems(playlist, availabilityOf).map((i) => i.id), ['a', 'c', 'd']);
    assert.deepEqual(playableItems(playlist, availabilityOf).map((i) => i.id), ['a', 'c', 'd']);
    assert.equal(itemAvailability(playlist.items[1], downloaded), 'online');
    assert.equal(itemAvailability({ kind: 'external', id: 'x', title: 't' }, downloaded), 'missing');
    assert.equal(itemAvailability(local('z', ''), downloaded), 'missing');
});

test('queue stepping: repeat off/all/one, shuffle, previous', () => {
    const order = ['a', 'b', 'c'];
    assert.equal(nextIndex({ order, index: 0 }), 1);
    assert.equal(nextIndex({ order, index: 2 }), -1);
    assert.equal(nextIndex({ order, index: 2, repeat: 'all' }), 0);
    assert.equal(nextIndex({ order, index: 1, repeat: 'one' }), 1);
    assert.equal(nextIndex({ order, index: 1, repeat: 'one', manual: true }), 2);
    assert.equal(nextIndex({ order, index: 2, repeat: 'one', manual: true }), 0);
    const shuffled = nextIndex({ order, index: 1, shuffle: true, random: () => 0 });
    assert.notEqual(shuffled, 1);
    assert.equal(prevIndex({ order, index: 0 }), 0);
    assert.equal(prevIndex({ order, index: 0, repeat: 'all' }), 2);
    assert.equal(prevIndex({ order, index: 2 }), 1);
});

test('player settings normalize with safe defaults', () => {
    const d = normalizePlayerSettings({});
    assert.equal(d.closeToTray, true);
    assert.equal(d.seekStep, 10);
    assert.equal(d.repeat, 'off');
    const custom = normalizePlayerSettings({
        player_seek_step: 15, player_repeat: 'all', player_shuffle: true,
        player_close_to_tray: false, mushaf_audio_speed: 1.25,
    });
    assert.equal(custom.seekStep, 15);
    assert.equal(custom.repeat, 'all');
    assert.equal(custom.shuffle, true);
    assert.equal(custom.closeToTray, false);
    assert.equal(custom.speed, 1.25);
    assert.equal(normalizePlayerSettings({ player_seek_step: 7 }).seekStep, 10);
});

test('sync projection: metadata only, never paths, URLs or files', () => {
    const { store } = mixedStore();
    const projection = syncProjection(store);
    const text = JSON.stringify(projection);
    assert.ok(!text.includes('/home/user'), 'local path leaked into sync');
    assert.ok(!text.includes('example.com'), 'source URL leaked into sync');
    const items = projection.playlists[0].items;
    assert.deepEqual(items.map((i) => i.kind), ['surah', 'surah', 'external', 'external']);
    assert.equal(items[0].reciterId, 10);
    assert.equal(items[1].surah, 18);
});

test('sync merge: union, newer playlist wins, deletion tombstone, local refs preserved', () => {
    const { store, id } = mixedStore();
    const projection = syncProjection(store);
    /* Other device renamed the playlist later and deleted another one. */
    const remote = structuredClone(projection);
    remote.playlists[0].name = 'من الجهاز الثاني';
    remote.playlists[0].updatedAt += 10000;
    remote.deleted = { 'pl-gone': 99999 };
    const merged = mergeRecitation(store, remote);
    assert.equal(merged.playlists.length, 1);
    assert.equal(merged.playlists[0].name, 'من الجهاز الثاني');
    /* The local file reference on THIS device survives the merge. */
    const localItem = merged.playlists[0].items.find((i) => i.id === 'c');
    assert.equal(localItem.kind, 'local');
    assert.equal(localItem.path, '/home/user/secret-recitation.mp3');
    /* Deleting here beats an older remote copy. */
    const deletedHere = deletePlaylist(store, id, Date.now() + 100000);
    assert.equal(mergeRecitation(deletedHere, projection).playlists.length, 0);
});

test('sync-core carries recitation section inside the light cap', () => {
    assert.ok(SYNC_SECTIONS.includes('recitation'));
    assert.ok(SYNC_NEVER_KEYS.includes('player_close_to_tray'));
    assert.ok(!SYNC_SETTINGS_KEYS.includes('player_close_to_tray'));
    const { store } = mixedStore();
    const sections = collectSections({
        settings: { player_repeat: 'all', player_close_to_tray: true },
        local: { recitation: JSON.stringify(store) },
        bookmarks: [],
    });
    assert.equal(sections.settings.player_repeat, 'all');
    assert.equal(sections.settings.player_close_to_tray, undefined);
    assert.ok(!JSON.stringify(sections.recitation).includes('/home/user'));
    const { payload } = buildSyncPayload({
        settings: {}, local: { recitation: JSON.stringify(store) }, bookmarks: [],
        deviceId: 'dev-a', now: new Date('2026-12-25T10:00:00Z'),
    });
    validateSyncPayload(structuredClone(payload));
    const merged = mergeSyncPayloads(payload, structuredClone(payload));
    assert.equal(merged.sections.recitation.data.playlists[0].items.length, 4);
    assert.ok(boundedProjection(store, 200).playlists.length >= 1);
});
