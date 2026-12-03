import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildStats, platformOf, isCounted, REPOS } from '../.github/scripts/update-stats.mjs';

test('stats script counts only Rukn repos', () => {
    assert.deepEqual(REPOS, ['BN-Nasser/Rukn-releases', 'BN-Nasser/Rukn']);
    const src = fs.readFileSync(new URL('../.github/scripts/update-stats.mjs', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /rn0x|alta/i);
});

test('buildStats sums repos, skips manifests, splits platforms', () => {
    const a = { repo: 'x/a', rels: [{ tag_name: 'v1', name: 'v1', published_at: 't', assets: [
        { name: 'Rukn.AppImage', download_count: 5 }, { name: 'latest-linux.yml', download_count: 99 }, { name: 'Rukn Setup.exe', download_count: 3 }] }] };
    const b = { repo: 'x/b', rels: [{ tag_name: 'android-latest', name: '1.1.24', published_at: 't', assets: [{ name: 'rukn.apk', download_count: 7 }] }] };
    const s = buildStats([a, b, { repo: 'x/c', error: 'HTTP 404' }], new Date(0));
    assert.equal(s.total_downloads, 15);
    assert.equal(s.platforms.android.downloads, 7);
    assert.equal(s.platforms.linux.downloads, 5);
    assert.equal(s.platforms.windows.downloads, 3);
    assert.equal(s.repos.find((r) => r.repo === 'x/c').ok, false);
    assert.equal(isCounted('a.blockmap'), false);
    assert.equal(platformOf('x.dmg'), 'macos');
});
