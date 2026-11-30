import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* Rukn 1.1.16 — guard test for the empty-library-pages bug.
 *
 * Root cause (2026-11-30): resources/library/*.json are Git LFS
 * pointers in the repo, and the release / Snap / MS Store / PPA
 * checkouts never pulled LFS — so every shipped build bundled the
 * ~130-byte pointer files instead of the real data, and Questions,
 * Fatawa, History and Khutbahs all rendered empty. The fix is in the
 * workflows (a single fetch-library job pulls LFS once per release and
 * shares the snapshot as an artifact; msstore.yml and ppa.yml pull LFS
 * on checkout). This test fails loudly if the snapshot on disk is
 * still pointers, so a build can never again ship empty library pages.
 *
 * It reads the files from the repo working tree, so it passes on a
 * machine (or CI job) where the LFS objects are present — and fails
 * with a clear message on a plain checkout without them. */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'resources', 'library');

function isLfsPointer(text) {
    return text.startsWith('version https://git-lfs.github.com/spec/v1');
}

function readRealJson(name) {
    const p = path.join(LIB, name);
    assert.ok(fs.existsSync(p), `${name} is missing from resources/library`);
    const text = fs.readFileSync(p, 'utf8');
    assert.ok(!isLfsPointer(text), `${name} is a Git LFS pointer, not real data — run 'git lfs pull' (or let the CI fetch-library job download the snapshot artifact)`);
    return JSON.parse(text);
}

test('1.1.16 library snapshot: quiz/fatwa/history/khutbahs are real JSON, not LFS pointers', () => {
    const quiz = readRealJson('items_quiz.json');
    const fatwa = readRealJson('items_fatwa.json');
    const history = readRealJson('items_history.json');
    const khutbahs = readRealJson('items_khutbahs.json');
    assert.ok(Array.isArray(quiz) && quiz.length > 1000, `items_quiz should hold thousands of questions, got ${quiz.length}`);
    assert.ok(Array.isArray(fatwa) && fatwa.length > 1000, `items_fatwa should hold thousands of fatwas, got ${fatwa.length}`);
    assert.ok(Array.isArray(history) && history.length > 1000, `items_history should hold thousands of events, got ${history.length}`);
    assert.ok(Array.isArray(khutbahs) && khutbahs.length > 1000, `items_khutbahs should hold thousands of sermons, got ${khutbahs.length}`);
});

test('1.1.16 library snapshot: meta + list indexes are real and consistent', () => {
    const meta = readRealJson('meta.json');
    assert.ok(meta && typeof meta === 'object' && Number(meta.totalItems) > 10000, 'meta.json should report a real totalItems');
    const byType = meta.byType || {};
    for (const t of ['quiz', 'fatwa', 'history', 'khutbahs']) {
        assert.ok(Number(byType[t]) > 0, `meta.byType.${t} should be > 0`);
    }
    for (const name of ['list_index_quiz.json', 'list_index_fatwa.json', 'list_index_history.json', 'list_index_khutbahs.json']) {
        const idx = readRealJson(name);
        assert.ok(idx && typeof idx === 'object', `${name} should parse as JSON`);
    }
});
