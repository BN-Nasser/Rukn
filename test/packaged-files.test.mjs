import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* The packaged app (AppImage, deb, Snap, Windows) only contains the
 * files listed in package.json "build.files". A main-process import
 * pointing outside that set works in the source tree and in unit
 * tests, then crashes the packaged app at startup with
 * ERR_MODULE_NOT_FOUND. Guard against that class of bug. */

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const patterns = pkg.build.files;

function patternToRegExp(pattern) {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '\u0001')
    .replace(/\*\*/g, '\u0002')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0001/g, '(?:.*/)?')
    .replace(/\u0002/g, '.*');
  return new RegExp(`^${escaped}$`);
}

const matchers = patterns.map(patternToRegExp);
const isPackaged = (rel) => matchers.some((re) => re.test(rel));

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(mjs|js)$/.test(entry.name)) yield full;
  }
}

test('every relative main-process import is inside build.files', () => {
  const importRe = /(?:from\s+|import\(|require\()\s*['"](\.[^'"]+)['"]/g;
  const missing = [];
  for (const file of walk(path.join(root, 'electron'))) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(importRe)) {
      const target = path.normalize(path.join(path.dirname(file), match[1]));
      const rel = path.relative(root, target).split(path.sep).join('/');
      if (!isPackaged(rel)) {
        missing.push(`${path.relative(root, file)} -> ${rel}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
