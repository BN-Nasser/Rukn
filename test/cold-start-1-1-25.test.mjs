import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const app = fs.readFileSync(new URL('../renderer/src/App.jsx', import.meta.url), 'utf8');
test('pages load on demand; Home stays in the first bundle', () => {
  assert.match(app, /^import Home from '\.\/pages\/Home';/m);
  assert.match(app, /const QuranPage = lazy\(\(\) => import\('\.\/pages\/QuranPage'\)\)/);
  assert.match(app, /<Suspense fallback=\{null\}>\{page\}<\/Suspense>/);
});
test('every routed page is still imported (lazy or static)', () => {
  for (const n of ['BooksPage', 'CoursesPage', 'QuranGoalsPage', 'PrayerHomePage', 'QiblaPage', 'SettingsPage', 'GreetingCardsPage']) {
    assert.match(app, new RegExp(`(import ${n} from|const ${n} = lazy)`));
    assert.ok(app.includes(`<${n}`), n + ' rendered');
  }
});
