import test from 'node:test';
import assert from 'node:assert/strict';
import { HUBS, hubForRoute, sectionForRoute, normalizeBottomItems, bottomNavItems, LEGACY_ROUTE_HUB } from '../renderer/src/lib/nav-items.js';

test('ten hubs: recitation playlists standalone, library direct, courses its own tab', () => {
    assert.equal(HUBS.length, 10);
    assert.deepEqual(HUBS.map((h) => h.label),
        ['الرئيسية', 'المصحف', 'التلاوة', 'الختمة', 'الأذكار', 'الصلاة', 'المكتبة', 'الدورات', 'المعرفة', 'الإعدادات']);
    // المكتبة opens straight onto the books — كتبي / مكتبة المجتمع are
    // sections inside that page, so the hub carries no sub-nav at all.
    const library = HUBS.find((h) => h.to === '/library');
    assert.deepEqual(library.sections, []);
    // الدورات is a main tab of its own, not a section of anything.
    const courses = HUBS.find((h) => h.to === '/courses');
    assert.equal(courses.label, 'الدورات');
    assert.deepEqual(courses.sections, []);
    // Everything else that sat under the old المكتبة hub is المعرفة.
    const knowledge = HUBS.find((h) => h.to === '/knowledge');
    assert.deepEqual(knowledge.sections.map((x) => x.to),
        ['/knowledge', '/khutbah', '/fatwas', '/seerah', '/history', '/questions', '/companion']);
    for (const hub of HUBS) {
        assert.ok(!hub.sections.some((x) => x.to === '/books' || x.to === '/courses'),
            `${hub.label} must not carry كتبي/الدورات as a section`);
    }
    const adhkar = HUBS.find((h) => h.to === '/adhkar');
    assert.deepEqual(adhkar.sections.map((s) => s.to), ['/adhkar', '/hisn', '/tasbih', '/duas']);
    // الختمة tab -> /khatmah, with الورد الحالي inside it; the mushaf hub
    // no longer duplicates either section.
    const khatma = HUBS.find((h) => h.to === '/khatmah');
    assert.equal(khatma.icon, 'khatma');
    assert.deepEqual(khatma.sections.map((s) => s.to), ['/khatmah', '/wird', '/goals', '/features', '/hifz']); // +أهداف القراءة (Stage 5) +رفيق القراءة
    const quran = HUBS.find((h) => h.to === '/quran');
    assert.ok(!quran.sections.some((s) => s.to === '/khatmah' || s.to === '/wird'));
    // التلاوة is a standalone main tab, not a section inside المصحف.
    const recitation = HUBS.find((h) => h.to === '/recitation');
    assert.equal(recitation.label, 'التلاوة');
    assert.deepEqual(recitation.sections, []);
    assert.ok(!quran.sections.some((s) => s.to === '/recitation'));
    assert.equal(hubForRoute('/recitation').to, '/recitation');
});

test('every old route deep-links into the right hub/section', () => {
    const cases = {
        '/hisn': '/adhkar', '/tasbih': '/adhkar', '/duas': '/adhkar',
        '/tafseer': '/quran', '/radio': '/quran', '/wird': '/khatmah', '/khatmah': '/khatmah',
        '/reciters': '/quran', '/quran-cards': '/quran',
        '/qibla': '/prayer', '/books': '/library', '/courses': '/courses',
        '/khutbah': '/knowledge', '/fatwas': '/knowledge', '/seerah': '/knowledge',
        '/history': '/knowledge', '/questions': '/knowledge', '/article': '/knowledge',
        '/about': '/settings', '/search': '/',
    };
    for (const [route, hub] of Object.entries(cases)) {
        assert.equal(hubForRoute(route).to, hub, route);
        assert.equal(LEGACY_ROUTE_HUB[route], hub, route);
    }
    assert.equal(sectionForRoute('/hisn').label, 'حصن المسلم');
    assert.equal(sectionForRoute('/seerah').label, 'السير');
    assert.equal(hubForRoute('/courses').label, 'الدورات');
    assert.equal(hubForRoute('/books').label, 'المكتبة');
    assert.equal(hubForRoute('/knowledge').label, 'المعرفة');
    assert.equal(hubForRoute('/').label, 'الرئيسية');
    assert.equal(hubForRoute('/unknown').label, 'الرئيسية');
});

test('stored bottom items migrate legacy routes to hubs, deduped', () => {
    assert.deepEqual(normalizeBottomItems(['/khutbah', '/hisn', '/tasbih', '/quran']),
        ['/knowledge', '/adhkar', '/quran']);
    // Stored bars from the old المكتبة hub migrate to the split tabs.
    assert.deepEqual(normalizeBottomItems(['/books', '/courses', '/fatwas']),
        ['/library', '/courses', '/knowledge']);
    assert.deepEqual(normalizeBottomItems([]), ['/', '/quran', '/khatmah', '/adhkar', '/prayer']);
    // Old stored bottom bars migrate: /wird and /khatmah land on the khatma tab.
    assert.deepEqual(normalizeBottomItems(['/wird', '/khatmah', '/quran']), ['/khatmah', '/quran']);
    assert.equal(bottomNavItems([])[2].label, 'الختمة');
    const items = bottomNavItems(['/khutbah']);
    assert.equal(items[0].label, 'المعرفة');
    assert.equal(bottomNavItems(['/courses'])[0].label, 'الدورات');
    assert.equal(bottomNavItems(['/books'])[0].label, 'المكتبة');
    assert.equal(items.at(-1).label, 'القائمة');
});
