import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../renderer/src/pages/QuranPage.jsx', import.meta.url), 'utf8');
test('hafsVerses is declared before ayahTextFor uses it', () => {
    assert.ok(src.indexOf('const hafsVerses') < src.indexOf('const ayahTextFor'));
});
test('tap selects an ayah; play lives in the action bar', () => {
    assert.match(src, /selectAyah\(sNo, aNo\);\s*\n\s*\};/);
    assert.match(src, /aria-label="تشغيل"/);
});
test('floating pill, reciter sheet and grouped settings exist', () => {
    for (const s of ['mq-pill', 'function ReciterSheet', 'mq-sec-t">طريقة القراءة', 'mq-sec-t">الشرح والصوت', 'chromeHidden']) assert.ok(src.includes(s), s);
});
test('every previous setting control is still reachable', () => {
    for (const s of ["setSetting('mushaf_translation'", "setSetting('mushaf_riwaya'", "setSetting('mushaf_tafsir'", 'openRepeat()', 'zoom(-4)', 'zoom(4)', 'disableFill', 'enableFill', "setSetting('mushaf_qcf'", "setSetting('mushaf_header'", 'copySurah', 'toggleFullscreen', 'setCardAyah', 'showSurahInfo', 'toggleCurrentPageBookmark', 'tadabburMode']) assert.ok(src.includes(s), s);
});
