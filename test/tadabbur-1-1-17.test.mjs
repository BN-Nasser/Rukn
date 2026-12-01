import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    STORAGE_KEY, emptyMarks, loadMarks, saveMarks,
    addJournalEntry, updateJournalEntry, setJournalHidden,
    listJournal, listHiddenJournal, getJournalForAyah, journalCount,
    setNote, getNote,
} from '../renderer/src/lib/mushaf-marks.js';

function fakeStorage(initial = {}) {
    const m = new Map(Object.entries(initial));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
        _map: m,
    };
}
function withStorage(store, fn) {
    const prev = globalThis.localStorage;
    globalThis.localStorage = store;
    try { return fn(); } finally {
        if (prev === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prev;
    }
}

test('journal shares the marks store: same key, notes untouched', () => {
    withStorage(fakeStorage(), () => {
        assert.equal(setNote(2, 255, 'ملاحظة قصيرة على الآية'), true);
        const entry = addJournalEntry(2, 255, 'تأملت اليوم في هذه الآية…');
        assert.ok(entry && entry.id);
        assert.equal(entry.surah, 2);
        assert.equal(entry.ayah, 255);
        assert.equal(entry.hidden, false);
        // Same storage key, both families present:
        const raw = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY));
        assert.equal(raw.notes.length, 1);
        assert.equal(raw.journal.length, 1);
        assert.equal(getNote(2, 255), 'ملاحظة قصيرة على الآية');
    });
});

test('journal: several entries per ayah, newest first', () => {
    withStorage(fakeStorage(), () => {
        addJournalEntry(2, 255, 'أول تأمل');
        addJournalEntry(2, 255, 'تأمل ثانٍ');
        addJournalEntry(3, 1, 'تأمل في سورة أخرى');
        assert.equal(listJournal().length, 3);
        assert.equal(getJournalForAyah(2, 255).length, 2);
        assert.equal(getJournalForAyah(2, 255)[0].text, 'تأمل ثانٍ');
        assert.equal(journalCount(), 3);
    });
});

test('journal: invalid surah/ayah or blank text is rejected', () => {
    withStorage(fakeStorage(), () => {
        assert.equal(addJournalEntry(0, 1, 'x'), null);
        assert.equal(addJournalEntry(115, 1, 'x'), null);
        assert.equal(addJournalEntry(2, 0, 'x'), null);
        assert.equal(addJournalEntry(2, 255, '   '), null);
        assert.equal(addJournalEntry(2, 255, ''), null);
        assert.equal(listJournal().length, 0);
    });
});

test('journal: edit keeps the entry, blank edit is ignored', () => {
    withStorage(fakeStorage(), () => {
        const e = addJournalEntry(2, 255, 'نص أول');
        assert.equal(updateJournalEntry(e.id, 'نص معدل'), true);
        assert.equal(listJournal()[0].text, 'نص معدل');
        assert.equal(updateJournalEntry(e.id, '   '), false);
        assert.equal(listJournal()[0].text, 'نص معدل');
        assert.equal(updateJournalEntry('no-such-id', 'x'), false);
    });
});

test('journal: hide moves to the hidden list, unhide restores (no delete)', () => {
    withStorage(fakeStorage(), () => {
        const e = addJournalEntry(2, 255, 'تأمل');
        assert.equal(setJournalHidden(e.id, true), true);
        assert.equal(listJournal().length, 0);
        assert.equal(listHiddenJournal().length, 1);
        assert.equal(journalCount(), 0);
        assert.equal(setJournalHidden(e.id, false), true);
        assert.equal(listJournal().length, 1);
        assert.equal(listHiddenJournal().length, 0);
        assert.equal(setJournalHidden('no-such-id', true), false);
    });
});

test('journal: old marks without a journal array still load', () => {
    withStorage(fakeStorage({
        [STORAGE_KEY]: JSON.stringify({
            lastPage: null, pages: [], ayahs: [],
            notes: [{ surah: 1, ayah: 1, text: 'قديمة', at: 1 }],
            highlights: [],
        }),
    }), () => {
        const m = loadMarks();
        assert.deepEqual(m.journal, []);
        assert.equal(m.notes.length, 1);
        const e = addJournalEntry(1, 1, 'تأمل جديد');
        assert.ok(e);
        assert.equal(loadMarks().notes.length, 1); // the old note survived
    });
});

test('journal: corrupt entries are dropped, text is clamped', () => {
    withStorage(fakeStorage({
        [STORAGE_KEY]: JSON.stringify({
            lastPage: null, pages: [], ayahs: [], notes: [], highlights: [],
            journal: [
                { id: 'a', surah: 2, ayah: 255, text: 'صالحة', at: 10, updatedAt: 10 },
                { id: 'a', surah: 2, ayah: 255, text: 'مكررة', at: 11, updatedAt: 11 },
                { id: 'b', surah: 999, ayah: 1, text: 'سورة خاطئة', at: 12 },
                { id: 'c', surah: 2, ayah: 255, text: '   ', at: 13 },
                { id: 'd', surah: 2, ayah: 255, text: 'x'.repeat(6000), at: 14 },
            ],
        }),
    }), () => {
        const list = listJournal();
        assert.equal(list.length, 2); // 'a' once + 'd' (clamped)
        assert.equal(list.find((e) => e.id === 'd').text.length, 5000);
        assert.equal(emptyMarks().journal.length, 0);
    });
});

test('journal: without localStorage the store is empty and writes fail softly', () => {
    assert.deepEqual(loadMarks(), emptyMarks());
    assert.equal(saveMarks(emptyMarks()), false);
    assert.equal(addJournalEntry(2, 255, 'x'), null);
});
