import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    blockCost, buildChapters, fitBlocks, pageBudget, paginate,
    parseBlocks, splitLongText,
} from '../renderer/src/lib/reader-core.js';
import {
    composeSeerahText, filterSeerah, seerahPeople, seerahStats,
} from '../renderer/src/lib/seerah-core.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const seer = JSON.parse(read('resources/data/seer.json'));
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

test('splitLongText cuts a classical wall losslessly at word boundaries', () => {
    const wall = ('قال ابن هشام حدثنا زياد بن عبد الله البكائي عن محمد بن إسحاق المطلبي قال ').repeat(60).trim();
    const pieces = splitLongText(wall, 850);
    assert.ok(pieces.length > 3);
    assert.ok(pieces.every((p) => p.length <= 850));
    assert.equal(norm(pieces.join(' ')), norm(wall)); /* not one word altered */
});

test('every seerah (النبي ﷺ + كل الصحابة) paginates with no page over budget', () => {
    const people = seerahPeople(seer);
    assert.equal(people.length, 25);
    assert.equal(people[0].id, 'prophet-muhammad');
    /* stage at 1600x1000 inside the app chrome */
    const budget = pageBudget({ stageW: 1250, stageH: 660, fontSize: 21, lineHeight: 2.05, width: 1040, margin: 64, charWidth: 8.4 });
    for (const person of people) {
        const text = composeSeerahText(person);
        const blocks = fitBlocks(parseBlocks(text), Math.floor(budget * 0.9), Math.floor(budget * 0.45));
        assert.ok(blocks.every((b) => b.type === 'h' || b.text.length <= budget * 0.9), person.id);
        const pages = paginate(blocks, budget, Math.floor(budget * 0.45));
        assert.ok(pages.length > 1, person.id);
        assert.equal(pages.flat().length, blocks.length, person.id);
        for (const [i, pg] of pages.entries()) {
            const cost = pg.reduce((n, bi) => n + blockCost(blocks[bi]), 0);
            const cap = i === 0 ? Math.floor(budget * 0.45) : budget;
            assert.ok(cost <= cap, `${person.id} page ${i + 1} cost ${cost} > cap ${cap} (would clip)`);
        }
        /* TOC = one chapter per section, in order */
        const chapters = buildChapters(blocks);
        assert.equal(chapters.length, person.sections.length, person.id);
        /* verbatim: blocks reproduce the bundled text word for word */
        const fromBlocks = norm(blocks.map((b) => b.text).join(' '));
        const fromSource = norm(person.sections.map((s) => `${s.heading} ${s.text}`).join(' '));
        assert.equal(fromBlocks, fromSource, person.id);
    }
});

test('prophet seerah is the full Ibn Hisham text, hundreds of pages', () => {
    const prophet = seerahPeople(seer)[0];
    const stats = seerahStats(prophet);
    assert.equal(stats.sections, 594);
    assert.ok(stats.chars > 1_300_000);
    const budget = pageBudget({ stageW: 1250, stageH: 660, fontSize: 21, lineHeight: 2.05, width: 1040, margin: 64, charWidth: 8.4 });
    const pages = paginate(fitBlocks(parseBlocks(composeSeerahText(prophet)), budget * 0.9, budget * 0.45), budget, budget * 0.45);
    assert.ok(pages.length > 400, `pages=${pages.length}`);
    assert.deepEqual(filterSeerah(seerahPeople(seer), 'خالد').map((p) => p.id), ['khalid-ibn-al-walid']);
});

test('longest history/fatwa/khutbah entries also fit one page each', () => {
    const budget = pageBudget({ stageW: 1250, stageH: 660, fontSize: 21, lineHeight: 2.05, width: 1040, margin: 64, charWidth: 8.4 });
    for (const type of ['history', 'fatwa', 'khutbahs']) {
        const data = JSON.parse(read(`resources/library/items_${type}.json`));
        const items = Array.isArray(data) ? data : data.items;
        const longest = items.reduce((a, b) => ((b.content || '').length > (a.content || '').length ? b : a));
        const blocks = fitBlocks(parseBlocks(longest.content), Math.floor(budget * 0.9), Math.floor(budget * 0.45));
        const pages = paginate(blocks, budget, Math.floor(budget * 0.45));
        for (const [i, pg] of pages.entries()) {
            const cost = pg.reduce((n, bi) => n + blockCost(blocks[bi]), 0);
            assert.ok(cost <= (i === 0 ? Math.floor(budget * 0.45) : budget), `${type} page ${i + 1}`);
        }
        assert.equal(norm(blocks.map((b) => b.text).join(' ')), norm(longest.content), type);
    }
});

test('all seerah/article surfaces open the paginated premium reader', () => {
    for (const page of ['SeerahPage', 'HistoryPage', 'FatwasPage', 'KhutbahsPage', 'ArticlePage']) {
        const src = read(`renderer/src/pages/${page}.jsx`);
        assert.match(src, /PremiumReader embedded/, page);
        assert.match(src, /page reader-page/, page);
        assert.doesNotMatch(src, /whiteSpace: 'pre-wrap'/, `${page} still dumps raw text`);
    }
    assert.match(read('renderer/src/App.jsx'), /path === '\/seerah'/);
    assert.match(read('renderer/src/lib/nav-items.js'), /to: '\/seerah', label: 'السير'/);
    assert.match(read('renderer/src/pages/KnowledgePage.jsx'), /to: '\/seerah'/);
    assert.match(read('electron/services/data.service.mjs'), /'seer'/);
    assert.match(read('renderer/src/mobile/bridge.js'), /'seer'/);
    /* resume ids are stable per entry */
    assert.match(read('renderer/src/pages/SeerahPage.jsx'), /id=\{`seerah:\$\{sel\.id\}`\}/);
    assert.match(read('renderer/src/pages/HistoryPage.jsx'), /id=\{`article:\$\{item\.id \|\| id\}`\}/);
});
