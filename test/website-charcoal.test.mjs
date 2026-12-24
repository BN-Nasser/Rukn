import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Mohamed approved the charcoal/amber website (2026-12-24): same content,
// app charcoal-amber tokens, green gone, verse untouched.
test('website: charcoal/amber palette, verse and sections intact', () => {
    const index = read('website/index.html');
    const privacy = read('website/privacy.html');
    for (const token of ['#141518', '#1E2025', '#282B31', '#F0EDE6', '#E09A4E', '#F0B978']) {
        assert.ok(index.includes(token), `index missing ${token}`);
        assert.ok(privacy.includes(token), `privacy missing ${token}`);
    }
    for (const green of ['#14532d', '#0b100e', '#101713', '#17201a']) {
        assert.ok(!index.toLowerCase().includes(green), `green ${green} back in index`);
    }
    assert.ok(index.includes('﴿ إِنَّ هَٰذَا الْقُرْآنَ يَهْدِي لِلَّتِي هِيَ أَقْوَمُ ﴾'), 'verse must stay verbatim');
    for (const section of ['id="mushaf"', 'id="features"', 'id="gallery"', 'id="reading"', 'id="download"']) {
        assert.ok(index.includes(section), `section ${section} missing`);
    }
    assert.ok(index.includes('assets/screenshots/rukn-home-charcoal.svg'), 'charcoal home screenshot not used');
    assert.ok(index.includes('assets/screenshots/rukn-mushaf-charcoal.svg'), 'charcoal mushaf screenshot not used');
    assert.ok(index.includes('::selection{background:#E09A4E'), 'amber selection missing');
    // Mohamed (2026-12-24): no QCF mention in website copy — app feature stays.
    assert.ok(!index.includes('QCF'), 'QCF mention back in website copy');
    assert.ok(index.includes('مصحف مدني تفاعلي، ختمة مفصلة'), 'hero lead rewording missing');
});
