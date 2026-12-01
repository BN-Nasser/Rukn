/* Rukn 1.1.18 — mushaf selection + per-ayah reciter + display-layout
 * settings + sidebar sections + bookmarks glyph + boot branding.
 *
 * Bug reports (MOHAMED, 2026-12-01, desktop only):
 * 1. Mushaf verses can't be selected; right-click shows nothing.
 *    Root cause (verified in code): the mushaf is flowing TEXT, not
 *    images — right-click DID select the ayah, but the only menu was
 *    the fixed bar at the bottom of the screen, far from the cursor
 *    and easy to miss in fullscreen. And the "disconnected verses":
 *    every ayah was a <button> with padding 2px 4px AND a trailing
 *    space INSIDE the element, so each ayah looked like a separate
 *    block with a wider gap after it than between words.
 *    Fix: right-click/long-press opens a menu AT the cursor
 *    (AyahContextMenu); ayahs are <span role="button"> with the
 *    space OUTSIDE the element and padding 0 1px, so verses flow
 *    like the printed mushaf.
 * 2. Per-ayah recitation: the menu offers "استمع لقارئ معيّن" —
 *    8 verified reciters; the chosen ayah is downloaded alone
 *    (everyayah per-ayah file, audio/<id>/ayah/<SSS><AAA>.mp3) when
 *    not cached, then played from disk; streamed when offline
 *    download fails. Two new reciters verified live 2026-12-01
 *    (HTTP 200 on <folder>/002007.mp3): محمد أيوب (104) and
 *    محمد صديق المنشاوي مرتل (112, 128kbps).
 * 3. Altaqwaa logo at startup: the boot splash (renderer/index.html)
 *    showed /logo.png — the OLD green Altaqwaa logo — while the gold
 *    Rukn logo already lived in src/assets. Both public logo files
 *    are now the gold Rukn logo. The only remaining "altaqwaa"
 *    strings are the internal custom-protocol scheme + window bridge
 *    (invisible; renaming would break existing installs' data dir,
 *    deep links and audio URLs) — no visible branding left.
 * 4. Display layout (MOHAMED follow-up): tafsir / translation /
 *    tadabbur position (below the ayah or side panel) and the page
 *    number (bottom or top) are user settings under Settings →
 *    القراءة → "شكل العرض — مكان اللوحات".
 * 5. Sidebar (MOHAMED follow-up): 6 clear collapsible sections
 *    (the two library sections stay separate — the learning pages
 *    keep their own section); choice remembered in localStorage;
 *    the section holding the current page auto-expands.
 * 6. Bookmarks "آخر صفحة" card: the page number "٣" was drawn in the
 *    mushaf font at card size (looked broken) AND duplicated the gold
 *    circle. Removed from the title there; kept in normal font on
 *    the pages-section cards (no circle there).
 * 7. About page (MOHAMED follow-ups): the "الموقع الرسمي" card is
 *    gone — one simple button opens https://rukn-monasser.vercel.app/
 *    directly in the browser; on failure, one short message only.
 *    The developer credit is always English: "Developer: Mohamed
 *    Nasser (BN Nasser)" — never translated, nowhere in Arabic.
 * 8. Home grid (MOHAMED follow-up): 9 new premium cards for the
 *    important sections missing from "تصفح التطبيق" — المكتبة،
 *    الدورات، السير، الحفظ، التدبّر، التسبيح، التنزيلات،
 *    المحفوظات، الإعدادات (14 → 23 cards), SVG icons only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const md5 = (rel) => crypto.createHash('md5').update(fs.readFileSync(path.join(SRC, rel))).digest('hex');

const quranPage = read('renderer/src/pages/QuranPage.jsx');
const settingsPage = read('renderer/src/pages/SettingsPage.jsx');
const sidebar = read('renderer/src/components/Sidebar.jsx');
const theme = read('renderer/src/styles/theme.css');
const bookmarks = read('renderer/src/pages/BookmarksPage.jsx');
const audioServiceSrc = read('electron/services/audio.service.mjs');
const ipcSrc = read('electron/ipc/app.ipc.mjs');
const preloadSrc = read('electron/preload.cjs');

const { EVERYAYAH_RECITERS, ayahAudioUrl, ayahLocalFileName } = await import('../renderer/src/lib/mushaf-fill.js');
/* audio.service.mjs imports Electron (via core/paths.mjs), so under
 * plain node it can only be checked statically — parse its folder
 * table out of the source instead of importing it. */
const mainFoldersBlock = audioServiceSrc.slice(
    audioServiceSrc.indexOf('export const EVERYAYAH_FOLDERS = {'),
    audioServiceSrc.indexOf('};', audioServiceSrc.indexOf('export const EVERYAYAH_FOLDERS = {')),
);
const mainFolders = Object.fromEntries(
    [...mainFoldersBlock.matchAll(/^\s*(\d+): '([A-Za-z0-9_-]+)'/gm)].map((m) => [Number(m[1]), m[2]]),
);

/* --- 1. selection: menu at the cursor, ayah is a span, space outside --- */

test('1.1.18 selection: right-click opens a menu at the cursor (not just the bottom bar)', () => {
    assert.match(quranPage, /function AyahContextMenu/);
    assert.match(quranPage, /setCtxMenu\(\{ x: e\.clientX, y: e\.clientY, surah: Number\(sNo\), ayah: Number\(aNo\) \}\)/);
    assert.match(quranPage, /<AyahContextMenu/);
    assert.match(quranPage, /onPlayWithReciter=\{\(reciterId\) => playAyahWithReciter\(reciterId, ctxMenu\.surah, ctxMenu\.ayah\)\}/);
    /* The menu closes on outside tap / Esc. */
    assert.match(quranPage, /t\.closest\('\.ayah-context-menu'\)/);
});

test('1.1.18 selection: ayah element is a <span role="button">, not a <button>', () => {
    assert.doesNotMatch(quranPage, /<button type="button" className=\{cls\} data-ayah/);
    assert.match(quranPage, /<span role="button" tabIndex=\{0\} className=\{cls\} data-ayah=\{v\.id\}/);
    assert.match(quranPage, /<span role="button" tabIndex=\{0\} className=\{cls\} data-ayah=\{a\.ayah\}/);
    /* Keyboard: Enter / Space activates the ayah. */
    assert.match(quranPage, /onKeyDown=\{\(e\) => \{ if \(e\.key === 'Enter' \|\| e\.key === ' '\)/);
});

test('1.1.18 flow: the space after each ayah sits OUTSIDE the element', () => {
    /* Fill flow: </span>{' '} after the ayah element, not inside it. */
    assert.match(quranPage, /<\/span>\{' '\}\n                    <\/span>\n                \);/);
    /* VerseFlow: fragment holds the ayah span then the space. */
    assert.match(quranPage, /\{inner\}<\/span>\{' '\}/);
    /* The old padded-button look is gone. */
    assert.match(theme, /\.mushaf-ayah-btn \{\n    background: none; border: 0; padding: 0 1px;/);
});

/* --- 2. per-ayah reciter: 8 verified reciters, download one ayah only --- */

test('1.1.18 per-ayah audio: 8 verified everyayah reciters, incl. the two new ones', () => {
    assert.equal(EVERYAYAH_RECITERS.length, 8);
    const byId = Object.fromEntries(EVERYAYAH_RECITERS.map((r) => [r.id, r.folder]));
    assert.equal(byId[104], 'Muhammad_Ayyoub_64kbps');
    assert.equal(byId[112], 'Minshawy_Murattal_128kbps');
    assert.equal(byId[131], 'Alafasy_64kbps');
    assert.equal(ayahAudioUrl(104, 2, 7), 'https://everyayah.com/data/Muhammad_Ayyoub_64kbps/002007.mp3');
    assert.equal(ayahAudioUrl(112, 2, 7), 'https://everyayah.com/data/Minshawy_Murattal_128kbps/002007.mp3');
    assert.equal(ayahAudioUrl(131, 2, 7), 'https://everyayah.com/data/Alafasy_64kbps/002007.mp3');
    assert.equal(ayahAudioUrl(999, 2, 7), null);
    assert.equal(ayahLocalFileName(2, 7), '002007.mp3');
});

test('1.1.18 per-ayah audio: main-process table matches the renderer table', () => {
    const rendererFolders = Object.fromEntries(EVERYAYAH_RECITERS.map((r) => [r.id, r.folder]));
    assert.deepEqual(mainFolders, rendererFolders);
    assert.equal(Object.keys(mainFolders).length, 8);
    assert.match(audioServiceSrc, /export async function downloadAyah\(reciterId, surah, ayah\)/);
    assert.match(audioServiceSrc, /export function hasAyahLocal\(reciterId, surah, ayah\)/);
    /* One ayah lives under audio/<id>/ayah/<SSS><AAA>.mp3 — not the surah file. */
    assert.match(audioServiceSrc, /path\.join\(localDir\(reciterId\), 'ayah', `\$\{s\}\$\{a\}\.mp3`\)/);
    assert.match(audioServiceSrc, /MAX_AYAH_BYTES = 8 \* 1024 \* 1024/);
});

test('1.1.18 per-ayah audio: IPC + preload expose ayahLocal / downloadAyah', () => {
    assert.match(ipcSrc, /handle\('audio:ayahLocal'/);
    assert.match(ipcSrc, /handle\('audio:downloadAyah'/);
    assert.match(ipcSrc, /altaqwaa:\/\/audio\/\$\{id\}\/ayah\//);
    assert.match(preloadSrc, /ayahLocal: \(opts\) => ipcRenderer\.invoke\('audio:ayahLocal', opts\)/);
    assert.match(preloadSrc, /downloadAyah: \(opts\) => ipcRenderer\.invoke\('audio:downloadAyah', opts\)/);
});

test('1.1.18 per-ayah audio: the menu lists the reciters and plays one ayah only', () => {
    assert.match(quranPage, /EVERYAYAH_RECITERS\.map\(\(r\) => \(/);
    assert.match(quranPage, /استماع لقارئ معيّن/);
    /* Cached file first, then download-just-this-ayah, then stream. */
    assert.match(quranPage, /bridge\.audio\.ayahLocal\(\{ reciterId, surah: sNo, ayah: audioAyah \}\)/);
    assert.match(quranPage, /bridge\.audio\.downloadAyah\(\{ reciterId, surah: sNo, ayah: audioAyah \}\)/);
    assert.match(quranPage, /key: `ayah-one-\$\{reciter\.id\}-\$\{sNo\}-\$\{aNo\}`/);
    assert.match(quranPage, /جارٍ تنزيل الآية بصوت /);
});

/* --- 3. boot branding: gold Rukn logo, no visible Altaqwaa left --- */

test('1.1.18 branding: the boot splash logo is the gold Rukn logo', () => {
    const gold = md5('resources/rukn-logo.png');
    assert.equal(md5('renderer/public/logo.png'), gold);
    assert.equal(md5('renderer/public/logo-2.png'), gold);
    assert.equal(md5('renderer/src/assets/logo.png'), gold);
});

test('1.1.18 branding: no Altaqwaa name/icon left in the visible UI', () => {
    const ui = read('renderer/src/pages/AboutPage.jsx') + read('renderer/src/components/Titlebar.jsx');
    assert.doesNotMatch(ui, /altaqwaa/i);
    assert.doesNotMatch(ui, /التقوى/);
    /* The only "التقوى" left in the renderer is a search placeholder
     * example word (the concept, not the app name). */
    assert.match(read('renderer/src/pages/TadabburPage.jsx'), /الرزق، التقوى/);
});

/* --- 4. display-layout settings --- */

test('1.1.18 layout settings: tafsir / translation / tadabbur / page number are user choices', () => {
    assert.match(settingsPage, /شكل العرض — مكان اللوحات/);
    for (const key of ['tafsir_position', 'translation_position', 'tadabbur_position', 'page_number_position']) {
        assert.match(settingsPage, new RegExp(`t\\('${key}'`));
    }
    assert.match(settingsPage, /مكان التفسير/);
    assert.match(settingsPage, /مكان الترجمة/);
    assert.match(settingsPage, /مكان لوحة التدبّر/);
    assert.match(settingsPage, /مكان رقم الصفحة/);
    for (const key of ['tafsir_position', 'translation_position', 'tadabbur_position']) {
        assert.match(quranPage, new RegExp(`settings\\?\\.${key} === 'side' \\? 'side' : 'below'`));
    }
    assert.match(quranPage, /settings\?\.page_number_position === 'top'/);
    /* Side panel + below/above rendering both exist. */
    assert.match(quranPage, /reader-side-panel/);
    assert.match(quranPage, /tafsirPosition === 'below' \? tafsirPanel : null/);
    assert.match(quranPage, /translationPosition === 'below' \? <TranslationLines/);
    assert.match(theme, /\.reader-side-panel \{/);
    assert.match(theme, /\.ayah-context-menu \{/);
});

/* --- 5. sidebar: 5 collapsible sections --- */

test('1.1.18 sidebar: six clear sections, collapsible, choice remembered', () => {
    for (const label of ['عام', 'القرآن', 'العبادة', 'المكتبة', 'التعلم والمكتبة', 'أدوات']) {
        assert.match(sidebar, new RegExp(`label: '${label}'`));
    }
    assert.doesNotMatch(sidebar, /label: 'القرآن والذكر'/);
    assert.doesNotMatch(sidebar, /label: 'الصلاة والعبادة'/);
    assert.doesNotMatch(sidebar, /label: 'العلم والمكتبة'/);
    /* No duplicated "الرئيسية" label (the prayer-home one is renamed). */
    assert.equal((sidebar.match(/label: 'الرئيسية'/g) || []).length, 1);
    assert.match(sidebar, /label: 'رئيسية الصلاة'/);
    /* الأذكار sits in العبادة, not القرآن. */
    const quranSection = sidebar.slice(sidebar.indexOf("label: 'القرآن'"), sidebar.indexOf("label: 'العبادة'"));
    assert.doesNotMatch(quranSection, /\/adhkar/);
    const worshipSection = sidebar.slice(sidebar.indexOf("label: 'العبادة'"), sidebar.indexOf("label: 'المكتبة'"));
    assert.match(worshipSection, /\/adhkar/);
    /* The learning pages keep their own section (1.1.17 wiring test). */
    const learningSection = sidebar.slice(sidebar.indexOf("label: 'التعلم والمكتبة'"), sidebar.indexOf("label: 'أدوات'"));
    for (const r of ['/hadith', '/qaida', '/kids', '/live-lessons']) {
        assert.match(learningSection, new RegExp(`to: '${r}'`));
    }
    /* Collapsible: toggle button, localStorage persistence, collapse-all,
     * and auto-expand of the section holding the current page. */
    assert.match(sidebar, /sidebar-section-toggle/);
    assert.match(sidebar, /rukn_sidebar_sections_v1/);
    assert.match(sidebar, /طي الكل/);
    assert.match(sidebar, /إظهار الكل/);
    assert.match(sidebar, /Auto-expand the section holding the current page/);
    assert.match(theme, /\.sidebar-section-toggle \{/);
    assert.match(theme, /\.sidebar-collapse-all \{/);
});

/* --- 7. about page: one simple website button, English developer credit --- */

test('1.1.18 about: one simple "الموقع الرسمي" button opens the site directly, no card, no repair flow', () => {
    const about = read('renderer/src/pages/AboutPage.jsx');
    /* One button with the label, calling bridge.website.open() (the
     * system browser, official host only — see website.ipc.mjs). */
    assert.match(about, /<button className="btn btn-gold" onClick=\{openWebsite\}>/);
    assert.match(about, /<Globe size=\{15\} \/> الموقع الرسمي/);
    assert.match(about, /bridge\.website\.open\(\)/);
    /* Failure = one short message only. */
    assert.match(about, /toast\('تعذّر فتح الموقع', 'err'\)/);
    /* The card and the whole repair flow are gone. */
    assert.doesNotMatch(about, /websiteStatus/);
    assert.doesNotMatch(about, /repairWebsite/);
    assert.doesNotMatch(about, /bridge\.website\.repair/);
    assert.doesNotMatch(about, /إصلاح تلقائي من الطرفية/);
    assert.doesNotMatch(about, /جارٍ فتح الموقع/);
    assert.doesNotMatch(about, /تعذّر فتح الموقع الرسمي/);
    assert.doesNotMatch(about, /فُتحت الطرفية أمامك/);
    assert.doesNotMatch(about, /copyWebsiteUrl/);
    assert.doesNotMatch(about, /نسخ الرابط/);
});

test('1.1.18 about: developer credit is always English, nowhere in Arabic', () => {
    const about = read('renderer/src/pages/AboutPage.jsx');
    assert.match(about, /<span dir="ltr">Developer: Mohamed Nasser \(BN Nasser\)<\/span>/);
    assert.doesNotMatch(about, /المطوّر: محمد ناصر/);
    /* Sweep the whole renderer: no file shows the developer name in Arabic. */
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(p);
            else if (/\.(jsx?|cjs|mjs)$/.test(entry.name)) {
                const src = fs.readFileSync(p, 'utf8');
                assert.doesNotMatch(src, /المطوّر: محمد ناصر/, `${p} shows the developer name in Arabic`);
                assert.doesNotMatch(src, /محمد ناصر \(بالنصر\)/, `${p} shows the developer name in Arabic`);
            }
        }
    };
    walk(path.join(SRC, 'renderer', 'src'));
});

/* --- 8. home grid: 9 new cards for the missing important sections --- */

test('1.1.18 home grid: 23 cards — the 9 missing important sections added', () => {
    const home = read('renderer/src/pages/Home.jsx');
    const app = read('renderer/src/App.jsx');
    const quickBlock = home.slice(home.indexOf('const QUICK = ['), home.indexOf('];', home.indexOf('const QUICK = [')));
    const cards = [...quickBlock.matchAll(/\{\s*to: '([^']+)', label: '([^']+)', icon: (\w+)/g)]
        .map((m) => ({ to: m[1], label: m[2], icon: m[3] }));
    assert.equal(cards.length, 23);
    /* The original 14 are untouched, in order. */
    assert.deepEqual(cards.slice(0, 14).map((c) => c.to), [
        '/quran', '/wird', '/khatmah', '/tafseer', '/khutbah', '/fatwas', '/history',
        '/questions', '/adhkar', '/reciters', '/quran-cards', '/radio', '/hisn', '/prayer',
    ]);
    /* The 9 new cards, in order. */
    assert.deepEqual(cards.slice(14), [
        { to: '/books', label: 'المكتبة', icon: 'BookMarked' },
        { to: '/courses', label: 'الدورات', icon: 'GraduationCap' },
        { to: '/seer', label: 'السير', icon: 'Users' },
        { to: '/hifz', label: 'الحفظ', icon: 'Brain' },
        { to: '/tadabbur', label: 'التدبّر', icon: 'Compass' },
        { to: '/tasbih', label: 'التسبيح', icon: 'CircleDot' },
        { to: '/downloads', label: 'التنزيلات', icon: 'Download' },
        { to: '/quran/bookmarks', label: 'المحفوظات', icon: 'Bookmark' },
        { to: '/settings', label: 'الإعدادات', icon: 'Settings' },
    ]);
    /* Every card opens a real route in App.jsx. */
    for (const c of cards) {
        if (c.to === '/quran/bookmarks') {
            assert.ok(app.includes(`path === '/quran' && segs[1] === 'bookmarks'`), 'no App route for /quran/bookmarks');
        } else {
            assert.ok(app.includes(`path === '${c.to}'`), `no App route for ${c.to}`);
        }
    }
    /* Every card icon is a lucide SVG import — no emoji, no icon font. */
    const importBlock = home.slice(0, home.indexOf("} from 'lucide-react'"));
    for (const c of cards) {
        assert.ok(new RegExp(`\\b${c.icon}\\b`).test(importBlock), `${c.icon} is not a lucide import in Home.jsx`);
    }
    assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(home), false, 'Home.jsx must use SVG icons, no emoji');
});

test('1.1.18 bookmarks: no ayah-font page number on card titles', () => {
    assert.doesNotMatch(bookmarks, /bookmarks-card-title ayah-font/);
    /* "آخر صفحة": the number is gone from the title (the gold circle
     * already shows it). */
    assert.match(bookmarks, /<span className="bookmarks-card-title">سورة \{lastSurah\.Name\} — صفحة<\/span>/);
    /* Pages section: the number stays (no circle there) in normal font. */
    assert.match(bookmarks, /<span className="bookmarks-card-title">سورة \{s\.Name\} — صفحة \{arabicNum\(pg\)\}<\/span>/);
    /* Ayah / note cards already used the plain font — unchanged. */
    assert.match(bookmarks, /<span className="bookmarks-card-title">سورة \{s\.Name\} · الآية \{arabicNum\(ay\)\}<\/span>/);
});
