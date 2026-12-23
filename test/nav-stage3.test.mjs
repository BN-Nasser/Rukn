import test from 'node:test';
import assert from 'node:assert/strict';
import { HUBS, hubForRoute, sectionForRoute, normalizeBottomItems, bottomNavItems, LEGACY_ROUTE_HUB } from '../renderer/src/lib/nav-items.js';

test('six hubs only, adhkar+hisn one tab', () => {
    assert.equal(HUBS.length, 6);
    assert.deepEqual(HUBS.map((h) => h.label), ['الرئيسية', 'المصحف', 'الأذكار', 'الصلاة', 'المكتبة', 'الإعدادات']);
    const adhkar = HUBS.find((h) => h.to === '/adhkar');
    assert.deepEqual(adhkar.sections.map((s) => s.to), ['/adhkar', '/hisn', '/tasbih', '/duas']);
});

test('every old route deep-links into the right hub/section', () => {
    const cases = {
        '/hisn': '/adhkar', '/tasbih': '/adhkar', '/duas': '/adhkar',
        '/tafseer': '/quran', '/radio': '/quran', '/wird': '/quran', '/khatmah': '/quran',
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
    assert.deepEqual(normalizeBottomItems([]), ['/', '/quran', '/adhkar', '/prayer', '/library']);
    const items = bottomNavItems(['/khutbah']);
    assert.equal(items[0].label, 'المكتبة');
    assert.equal(items.at(-1).label, 'القائمة');
});
