/* Rukn 1.1.11 — Adhan modes, pop-up, background audio, update check,
 * hide migration (Adhkar/Seer/My Adhkar). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ADHAN_MODES, ADHAN_MODE_KEYS, normalizeAdhanMode, resolveAdhanAction,
} from '../renderer/src/lib/prayer-time.js';
import { AudioPlaybackService } from '../electron/services/audio-playback.service.mjs';
import { adhkarKey, seerKey, isAdhkarHidden, isSeerHidden, visibleCustomItems, hiddenCustomItems } from '../renderer/src/lib/hidden.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

/* ---------- adhan modes ---------- */
test('1.1.11 adhan: three modes with Arabic labels', () => {
    assert.deepEqual(ADHAN_MODE_KEYS, ['full', 'notify', 'silent']);
    assert.deepEqual(ADHAN_MODES.map((m) => m.label), ['أذان كامل', 'تنبيه فقط', 'صامت']);
    for (const m of ADHAN_MODES) assert.ok(m.desc && m.desc.length > 3, m.key + ' needs a description');
});

test('1.1.11 adhan: normalizeAdhanMode falls back to full', () => {
    assert.equal(normalizeAdhanMode('notify'), 'notify');
    assert.equal(normalizeAdhanMode('silent'), 'silent');
    assert.equal(normalizeAdhanMode('FULL'), 'full');
    assert.equal(normalizeAdhanMode('loud'), 'full');
    assert.equal(normalizeAdhanMode(null), 'full');
    assert.equal(normalizeAdhanMode(undefined), 'full');
});

test('1.1.11 adhan: resolveAdhanAction matrix', () => {
    assert.deepEqual(resolveAdhanAction('full', { adhanSound: true }), { play: true, notifyOs: true });
    assert.deepEqual(resolveAdhanAction('full', { adhanSound: false }), { play: false, notifyOs: true });
    assert.deepEqual(resolveAdhanAction('full', {}), { play: true, notifyOs: true });
    assert.deepEqual(resolveAdhanAction('notify', { adhanSound: true }), { play: false, notifyOs: true });
    assert.deepEqual(resolveAdhanAction('silent', { adhanSound: true }), { play: false, notifyOs: false });
    assert.deepEqual(resolveAdhanAction('bogus', { adhanSound: true }), { play: true, notifyOs: true });
});

/* ---------- background audio service ---------- */
test('1.1.11 audio: AudioPlaybackService state + listeners', () => {
    const svc = new AudioPlaybackService();
    assert.deepEqual(svc.get(), { playing: false, title: '', personName: '' });
    const seen = [];
    const off = svc.onChange((s) => seen.push(s));
    svc.setState({ playing: true, title: 'الحلقة ١', personName: 'م. أيمن' });
    assert.deepEqual(svc.get(), { playing: true, title: 'الحلقة ١', personName: 'م. أيمن' });
    assert.equal(seen.length, 1);
    svc.setState({ playing: true, title: 'الحلقة ١', personName: 'م. أيمن' });
    assert.equal(seen.length, 1, 'unchanged state must not notify');
    svc.setState({ playing: false });
    assert.deepEqual(svc.get(), { playing: false, title: '', personName: '' });
    assert.equal(seen.length, 2);
    off();
    svc.setState({ playing: true, title: 'x' });
    assert.equal(seen.length, 2, 'unsubscribed listener must not fire');
    svc.setState({ playing: 'yes', title: 42 });
    assert.deepEqual(svc.get(), { playing: false, title: '', personName: '' });
});

/* ---------- hide migration (adhkar / seer) ---------- */
test('1.1.11 hide: adhkar/seer keys and helpers', () => {
    assert.equal(adhkarKey({ id: 'abc' }), 'custom:abc');
    assert.equal(adhkarKey({ _customId: 'xyz' }), 'custom:xyz');
    assert.equal(seerKey({ id: 's1' }), 'custom:s1');
    assert.equal(adhkarKey(null), null);
    const hidden = { adhkar: ['custom:a1'], seer: ['custom:s1'] };
    assert.equal(isAdhkarHidden(hidden, { id: 'a1' }), true);
    assert.equal(isAdhkarHidden(hidden, { id: 'a2' }), false);
    assert.equal(isSeerHidden(hidden, { id: 's1' }), true);
    assert.equal(isSeerHidden(hidden, { id: 's2' }), false);
    const items = [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }];
    assert.deepEqual(visibleCustomItems(hidden, 'adhkar', items).map((i) => i.id), ['a2', 'a3']);
    assert.deepEqual(hiddenCustomItems(hidden, 'adhkar', items).map((i) => i.id), ['a1']);
    assert.deepEqual(visibleCustomItems(null, 'adhkar', items), items);
    assert.deepEqual(hiddenCustomItems(null, 'adhkar', items), []);
});

test('1.1.11 hide: service scopes include adhkar + seer', () => {
    const svc = read('electron/services/hidden.service.mjs');
    assert.ok(svc.includes("'adhkar', 'seer'"), 'HIDDEN_SCOPES must list adhkar and seer');
    assert.ok(svc.includes('adhkar: [], seer: []'), 'empty state must include both scopes');
    const ipc = read('electron/ipc/app.ipc.mjs');
    assert.ok(ipc.includes('adhkar: [], seer: []'), 'hidden:get fallback must include both scopes');
});

test('1.1.11 hide: no delete buttons left in Adhkar/Seer/My Adhkar pages', () => {
    for (const f of ['renderer/src/pages/MyAdhkarPage.jsx', 'renderer/src/pages/SeerPage.jsx']) {
        const src = read(f);
        assert.ok(!src.includes('customContent.remove'), f + ' must not call customContent.remove');
        assert.ok(!src.includes('btn-danger'), f + ' must not show a delete button');
        assert.ok(!src.includes('Trash2'), f + ' must not import the trash icon');
        assert.ok(src.includes('مخفية'), f + ' must have a «مخفية» section');
        assert.ok(src.includes('إخفاء'), f + ' must have a hide button');
    }
    const adhkar = read('renderer/src/pages/AdhkarPage.jsx');
    assert.ok(adhkar.includes('visibleCustomItems'), 'AdhkarPage must filter hidden custom adhkar');
    assert.ok(adhkar.includes("bridge.hidden.get"), 'AdhkarPage must load the hidden state');
});

/* ---------- wiring assertions ---------- */
test('1.1.11 adhan: mode selector in Settings + Prayer, service honors the mode', () => {
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settings.includes('ADHAN_MODES'), 'SettingsPage must import ADHAN_MODES');
    assert.ok(settings.includes("t('adhan_mode'"), 'SettingsPage must save the mode');
    assert.ok(settings.includes('نمط الأذان'), 'SettingsPage must show the mode selector');
    const prayer = read('renderer/src/pages/PrayerPage.jsx');
    assert.ok(prayer.includes('ADHAN_MODES'), 'PrayerPage must import ADHAN_MODES');
    assert.ok(prayer.includes("setSetting('adhan_mode'"), 'PrayerPage must save the mode');
    const svc = read('electron/services/notifications.service.mjs');
    assert.ok(svc.includes('resolveAdhanAction'), 'notifications service must resolve the mode');
    assert.ok(svc.includes("'adhan_mode': ['prayer:']"), 'settings changes must re-arm the adhan');
    const defaults = read('electron/services/settings.service.mjs');
    assert.ok(defaults.includes("adhan_mode: 'full'"), 'default adhan mode must be full');
});

test('1.1.11 audio: background-audio wiring end to end', () => {
    const main = read('electron/main.mjs');
    /* Rukn 1.1.13 (tray, integration): the audio rule no longer lives
     * inline in main.mjs — the close handler calls shouldMinimizeToTray,
     * which encodes it (courses_background_audio ON + audio playing).
     * The behaviour is the same; the contract moved one level down. */
    assert.ok(main.includes('shouldMinimizeToTray('), 'main close handler must use shouldMinimizeToTray (audio rule lives there)');
    const traySvc = read('electron/services/tray.service.mjs');
    assert.ok(traySvc.includes('courses_background_audio'), 'shouldMinimizeToTray must check the background-audio setting');
    assert.ok(main.includes("e.preventDefault()"), 'main must intercept window close while audio plays');
    /* Rukn 1.1.13 (tray): the inline rebuildTrayMenu is replaced by the
     * tray service — the audio menu block + live refresh live there
     * (tray-status.js trayMenuModel, tray.service.mjs refresh), and main
     * refreshes it on every audio state change. */
    assert.ok(main.includes('createTray'), 'main must create the tray icon');
    assert.ok(main.includes('refreshTrayNow'), 'main must refresh the tray menu/tooltip');
    assert.ok(main.includes('audioPlayback.onChange('), 'main must react to audio state changes');
    assert.ok(main.includes('trayApi.rebuild()'), 'main must rebuild the tray menu/tooltip on audio state change');
    assert.ok(main.includes("'courses:audio-control'"), 'main must send tray controls to the renderer');
    const ipc = read('electron/ipc/app.ipc.mjs');
    assert.ok(ipc.includes("'courses:audio-state'"), 'IPC must accept the player audio state');
    assert.ok(read('electron/preload.cjs').includes('audioState'), 'preload must expose audioState');
    assert.ok(read('electron/preload.cjs').includes('onAudioControl'), 'preload must expose onAudioControl');
    assert.ok(read('renderer/src/lib/bridge.js').includes('audioState'), 'bridge must expose audioState');
    const player = read('renderer/src/components/CoursePlayer.jsx');
    assert.ok(player.includes('enterFullscreen'), 'player must use the reader fullscreen pattern');
    assert.ok(player.includes('mediaSession'), 'player must set Media Session metadata');
    assert.ok(player.includes('onAudioControl'), 'player must listen for tray controls');
    assert.ok(player.includes('تشغيل في الخلفية'), 'player must offer the background-audio toggle');
    assert.ok(player.includes('ملء الشاشة'), 'player must offer fullscreen');
    const settings = read('electron/services/settings.service.mjs');
    assert.ok(settings.includes('courses_background_audio: false'), 'background audio must default to off');
    const settingsPage = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(settingsPage.includes('courses_background_audio'), 'Settings must offer background audio');
    assert.ok(settingsPage.includes('الدورات'), 'Settings must have a Courses section');
});

/* Rukn 1.1.13 SUPERSEDES the 1.1.11 private-repo token wiring that
 * this test used to assert (MOHAMED-approved task: the check moved to
 * the PUBLIC releases mirror BN-Nasser/Rukn-releases — anonymous, no
 * token). The old assertions are replaced below, not deleted
 * silently — see REPORT-inapp-update.md §4. */
test('1.1.13 updates: public-repo check, no token anywhere', () => {
    const svc = read('electron/services/updates.service.mjs');
    assert.ok(svc.includes('Rukn-releases'), 'update service must check the public releases mirror');
    assert.ok(!svc.includes('authHeadersForUpdateCheck'), 'update service must not build auth headers any more');
    assert.ok(!svc.includes('authRequired'), 'update service must not flag a private-repo 404 any more');
    assert.ok(!svc.includes('Authorization'), 'update service must never send an Authorization header');
    assert.ok(!svc.includes('Bearer'), 'update service must never send a Bearer token');
    const ipc = read('electron/ipc/updates.ipc.mjs');
    assert.ok(!ipc.includes('opts.token'), 'updates IPC must not accept a token any more');
    assert.ok(read('electron/preload.cjs').includes('check: ()'), 'preload updates.check takes no options any more');
    const settings = read('renderer/src/pages/SettingsPage.jsx');
    assert.ok(!settings.includes('profile.token'), 'Settings must not pass a GitHub token any more');
    assert.ok(!settings.includes('الريبو خاص'), 'Settings must not explain the private-repo case any more');
});

test('1.1.11 courses UI: view toggle, watched icons, progress bar', () => {
    const page = read('renderer/src/pages/CoursesPage.jsx');
    assert.ok(page.includes('viewMode'), 'CoursesPage must track the view mode');
    assert.ok(page.includes('LayoutGrid'), 'CoursesPage must offer the grid view');
    assert.ok(page.includes('courses-episodes-grid'), 'CoursesPage must render the grid');
    assert.ok(page.includes('EpisodeCard'), 'CoursesPage must have the grid card component');
    assert.ok(page.includes('CheckCircle2'), 'episodes must show a watched icon');
    assert.ok(page.includes('CourseProgressBar'), 'CoursesPage must show the progress bar');
    assert.ok(page.includes('خلصت'), 'progress bar must say «خلصت X من Y»');
    assert.ok(page.includes('progressGet'), 'CoursesPage must load watched state');
    assert.ok(page.includes('onWatched={handlePlayerWatched}'), 'player must auto-mark on complete playback');
    const css = read('renderer/src/styles/theme.css');
    assert.ok(css.includes('.courses-episodes-grid'), 'theme must style the episodes grid');
    assert.ok(css.includes('.course-progress-fill'), 'theme must style the progress fill');
    assert.ok(css.includes('.course-watched-btn'), 'theme must style the watched button');
});
