import test from 'node:test';
import assert from 'node:assert/strict';
import { HUBS, hubForRoute, sectionForRoute, normalizeBottomItems, bottomNavItems, LEGACY_ROUTE_HUB } from '../renderer/src/lib/nav-items.js';

test('seven hubs, khatma its own tab after the mushaf, adhkar+hisn one tab', () => {
    assert.equal(HUBS.length, 7);
    assert.deepEqual(HUBS.map((h) => h.label),
        ['الرئيسية', 'المصحف', 'الختمة', 'الأذكار', 'الصلاة', 'المكتبة', 'الإعدادات']);
    const adhkar = HUBS.find((h) => h.to === '/adhkar');
    assert.deepEqual(adhkar.sections.map((s) => s.to), ['/adhkar', '/hisn', '/tasbih', '/duas']);
    // الختمة tab -> /khatmah, with الورد الحالي inside it; the mushaf hub
    // no longer duplicates either section.
    const khatma = HUBS.find((h) => h.to === '/khatmah');
    assert.equal(khatma.icon, 'khatma');
    assert.deepEqual(khatma.sections.map((s) => s.to), ['/khatmah', '/wird', '/goals', '/features', '/hifz']); // +أهداف القراءة (Stage 5) +رفيق القراءة
    const quran = HUBS.find((h) => h.to === '/quran');
    assert.ok(!quran.sections.some((s) => s.to === '/khatmah' || s.to === '/wird'));
});

test('every old route deep-links into the right hub/section', () => {
    const cases = {
        '/hisn': '/adhkar', '/tasbih': '/adhkar', '/duas': '/adhkar',
        '/tafseer': '/quran', '/radio': '/quran', '/wird': '/khatmah', '/khatmah': '/khatmah',
        '/reciters': '/quran', '/quran-cards': '/quran',
        '/qibla': '/prayer', '/courses': '/library', '/khutbah': '/library',
        '/fatwas': '/library', '/history': '/library', '/questions': '/library',
        '/about': '/settings', '/search': '/',
    };
    for (const [route, hub] of Object.entries(cases)) {
        assert.equal(hubForRoute(route).to, hub, route);
        assert.equal(LEGACY_ROUTE_HUB[route], hub, route);
    }
    assert.equal(sectionForRoute('/hisn').label, 'حصن المسلم');
    assert.equal(sectionForRoute('/courses').label, 'الدورات');
    assert.equal(hubForRoute('/').label, 'الرئيسية');
    assert.equal(hubForRoute('/unknown').label, 'الرئيسية');
});

test('stored bottom items migrate legacy routes to hubs, deduped', () => {
    assert.deepEqual(normalizeBottomItems(['/khutbah', '/hisn', '/tasbih', '/quran']),
        ['/library', '/adhkar', '/quran']);
    assert.deepEqual(normalizeBottomItems([]), ['/', '/quran', '/khatmah', '/adhkar', '/prayer']);
    // Old stored bottom bars migrate: /wird and /khatmah land on the khatma tab.
    assert.deepEqual(normalizeBottomItems(['/wird', '/khatmah', '/quran']), ['/khatmah', '/quran']);
    assert.equal(bottomNavItems([])[2].label, 'الختمة');
    const items = bottomNavItems(['/khutbah']);
    assert.equal(items[0].label, 'المكتبة');
    assert.equal(items.at(-1).label, 'القائمة');
});
