import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

/* The download settings existed as keys with no UI — Mohamed could not
 * find quality/mode/folder anywhere. These assertions pin the visible
 * «التنزيلات» settings tab and its wiring so it cannot silently vanish. */

test('Settings has a visible «التنزيلات» tab wired to courses_download_*', () => {
    const src = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(src, /\['downloads', 'التنزيلات'\]/, 'internal settings tab exists');
    assert.match(src, /tab === 'downloads'/, 'tab renders its section');
    for (const key of ['courses_download_mode', 'courses_download_quality', 'courses_download_afmt']) {
        assert.ok(src.includes(`t('${key}'`), `${key} is saved from the UI`);
    }
    assert.match(src, /normalizeDownloadDefaults\(settings\)/, 'current values come from settings');
    assert.match(src, /QUALITY_OPTIONS\.map/, 'quality options match the download sheet values');
    assert.match(src, /AUDIO_FORMATS\.map/, 'audio formats mp3/m4a/opus offered');
});

test('Settings downloads section: folder picker, open folder, usage', () => {
    const src = read('renderer/src/pages/SettingsPage.jsx');
    assert.match(src, /bridge\.downloads\.chooseFolder\(\)/, 'folder picker via downloads bridge');
    assert.match(src, /bridge\.downloads\.openFolder\(\)/, 'open-folder action');
    assert.match(src, /bridge\.downloads\.list\(\)/, 'usage/folder read from snapshot');
    assert.match(src, /المجلد الافتراضي للتنزيلات/, 'honest default-folder label when none chosen');
    assert.match(src, /لا توجد محاضرات محفوظة على الجهاز بعد/, 'honest empty usage state');
    assert.match(src, /formatBytesAr\(usage\.bytes\)/, 'storage usage shown in Arabic units');
});

test('DownloadSheet defaults from settings and states the choice before starting', () => {
    const sheet = read('renderer/src/components/DownloadSheet.jsx');
    assert.match(sheet, /defaults/, 'sheet accepts settings defaults');
    assert.match(sheet, /normalizeDownloadDefaults\(\{/, 'defaults normalized on open');
    assert.match(sheet, /setMode\(d\.mode\)/, 'mode preselected from settings');
    assert.match(sheet, /setQuality\(d\.quality\)/, 'quality preselected from settings');
    assert.match(sheet, /setAfmt\(d\.afmt\)/, 'audio format preselected from settings');
    assert.match(sheet, /downloadWhatLabelAr\(\{ mode, quality, afmt \}\)/,
        'summary names type + quality/format');
    assert.match(sheet, /يُحفظ في:/, 'summary names the destination folder');
    const courses = read('renderer/src/pages/CoursesPage.jsx');
    assert.match(courses, /defaults=\{normalizeDownloadDefaults\(settings\)\}/,
        'CoursesPage passes the saved settings into the sheet');
});
