import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS as MOBILE_DEFAULTS } from '../renderer/src/mobile/settings.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const NEW = ['charcoal-amber', 'navy-champagne', 'ivory-mushaf', 'burgundy-rose', 'royal-indigo', 'desert-terracotta'];
const OLD = ['gold-dark', 'dark', 'light', 'emerald', 'midnight', 'teal', 'rose', 'sand'];

/* Mohamed's pick: charcoal slate + amber copper is the default theme.
 * Fresh installs / no saved choice get it; a saved choice always wins. */
test('default theme is charcoal-amber on desktop and mobile', () => {
    assert.equal(MOBILE_DEFAULTS.theme_name, 'charcoal-amber');
    const svc = read('electron/services/settings.service.mjs');
    assert.match(svc, /theme_name: 'charcoal-amber',/);
    assert.match(svc, /includes\(out\.theme_name\)\) out\.theme_name = 'charcoal-amber'/);
    const mobile = read('renderer/src/mobile/settings.js');
    assert.match(mobile, /if \(!THEMES\.includes\(out\.theme_name\)\) out\.theme_name = 'charcoal-amber'/);
    const app = read('renderer/src/App.jsx');
    assert.match(app, /: 'charcoal-amber';/, 'no-settings fallback is charcoal-amber');
});

test('old gold-dark default migrates once to charcoal; other choices stay', () => {
    const svc2 = read('electron/services/settings.service.mjs');
    const mobile2 = read('renderer/src/mobile/settings.js');
    for (const src of [svc2, mobile2]) {
        assert.ok(src.includes('theme_charcoal_v1: false'), 'migration flag default missing');
        assert.match(src, /if \(!out\.theme_charcoal_v1\) \{\s+if \(out\.theme_name === 'gold-dark'\) out\.theme_name = 'charcoal-amber';\s+out\.theme_charcoal_v1 = true;/);
    }
    assert.ok(read('renderer/src/lib/sync-core.js').includes("'theme_charcoal_v1'"));
    const preload = read('electron/preload.cjs');
    assert.ok(preload.includes("names.includes(theme) ? theme : 'charcoal-amber'"));
    assert.ok(!preload.includes("dark ? 'dark' : 'light'"));
    assert.ok(read('electron/ipc/app.ipc.mjs').includes("settings.get().theme_name || 'charcoal-amber'"));
    assert.ok(read('renderer/index.html').includes('data-theme="charcoal-amber"'));
    assert.ok(!read('renderer/src/App.jsx').includes("Boolean(settings.dark_mode) ? 'dark' : 'light'"));
});

test('a saved theme choice is never overridden by the new default', () => {
    const svc = read('electron/services/settings.service.mjs');
    /* load() copies saved keys over DEFAULTS, and sanitize only replaces
     * values outside the known list — every old theme stays valid. */
    assert.match(svc, /if \(saved\[key\] !== undefined\) this\.data\[key\] = saved\[key\];/);
    for (const name of [...NEW, ...OLD]) {
        assert.ok(svc.includes(`'${name}'`), `desktop keeps ${name} valid`);
        assert.ok(read('renderer/src/mobile/settings.js').includes(`'${name}'`), `mobile keeps ${name} valid`);
        assert.ok(read('renderer/src/App.jsx').includes(`'${name}'`), `app applies ${name}`);
    }
});

test('settings picker offers charcoal-amber first plus all themes', () => {
    const page = read('renderer/src/pages/SettingsPage.jsx');
    const grid = page.slice(page.indexOf('const THEMES = ['), page.indexOf('];', page.indexOf('const THEMES = [')));
    assert.ok(grid.indexOf("'charcoal-amber'") < grid.indexOf("'gold-dark'"), 'charcoal-amber listed first');
    assert.match(grid, /فحمي أردوازي وعنبري نحاسي/);
    for (const name of [...NEW, ...OLD]) assert.ok(grid.includes(`value: '${name}'`), `picker has ${name}`);
    assert.match(page, /settings\.theme_name \|\| 'charcoal-amber'/);
});

test('premium family recolors every surface via tokens', () => {
    const css = read('renderer/src/styles/theme.css');
    assert.doesNotMatch(css, /data-theme="opt-/);
    for (const name of NEW) {
        const m = css.match(new RegExp(`:root\\[data-theme="${name}"\\] \\{([\\s\\S]*?)\\n\\}`));
        assert.ok(m, `${name} block exists`);
        for (const tok of ['--bg:', '--surface:', '--accent:', '--feature-bg:', '--feature-text:', '--scene-shade:', '--reader-bg:', '--sidebar-tint:', '--nav-active-bg:']) {
            assert.ok(m[1].includes(tok), `${name} owns ${tok}`);
        }
    }
    const charcoal = css.match(/:root\[data-theme="charcoal-amber"\] \{([\s\S]*?)\n\}/)[1];
    assert.match(charcoal, /--bg: #141518/, 'charcoal slate background');
    assert.match(charcoal, /--accent: #E09A4E/, 'amber copper accent');
    assert.doesNotMatch(charcoal, /11,61,46|#0b3d2e/i, 'no leftover emerald in charcoal');
    /* whole-app recolor: wallpaper sky + hero scene follow the theme */
    assert.match(css, /:root:is\(\[data-theme="charcoal-amber"\][^)]*\) \.app-bg \{/);
    assert.match(css, /:root:is\(\[data-theme="charcoal-amber"\][^)]*\) \.ph-hero-scene/);
    /* light members of the family behave as light themes everywhere */
    const app = read('renderer/src/App.jsx');
    assert.match(app, /\['light', 'sand', 'ivory-mushaf', 'desert-terracotta'\]/);
});
