/* Stage 4 — live data for widgets, from the same services/stores as
 * the app: settings + prayer + calendar over the bridge, khatmah and
 * reader state from the shared localStorage origin, ayah/dua text by
 * reference from the bundled dataset. Refreshes every minute, on
 * focus, and on demand (tap). `updatedAt` is the honest last fetch. */

import { useCallback, useEffect, useRef, useState } from 'react';
import * as bridge from './bridge';
import { loadState, saveState, completeWird, undoLastWirdInState, todaysWird, percentComplete, remainingPages, currentStreak } from './khatmah';
import { createMushaf } from './mushaf-qcf';
import { buildKhatmaCard, surahNamesFromQuran, ayahTextsFromQuran } from './khatma-card';
import { loadReaderState } from './reader-state';
import { QURANIC_DUAS } from './quranic-duas';
import { ayahOfDay, dailyIndex } from './widgets';

let datasetCache = null;
async function loadAyahDua() {
    if (datasetCache) return datasetCache;
    const [rows, meta] = await Promise.all([
        bridge.data('tafseerMouaser').catch(() => []),
        bridge.data('quran').catch(() => []),
    ]);
    const byRef = new Map();
    for (const r of rows || []) byRef.set(`${Number(r.sura_no)}:${Number(r.aya_no)}`, r.aya_text || '');
    const nameBy = new Map();
    for (const m of meta || []) nameBy.set(Number(m.Number ?? m.number), m.Name ?? m.name ?? '');
    const resolve = ({ surah, ayah }) => ({
        text: byRef.get(`${surah}:${ayah}`) || '',
        reference: nameBy.get(surah) ? `سورة ${nameBy.get(surah)} — الآية ${ayah.toLocaleString('ar-EG')}` : `${surah}:${ayah}`,
        surah, ayah,
    });
    const duaRef = QURANIC_DUAS[dailyIndex(QURANIC_DUAS.length)];
    datasetCache = {
        ayah: resolve(ayahOfDay()),
        dua: { ...resolve(duaRef), theme: duaRef.theme },
    };
    return datasetCache;
}

/* Exact page↔ayah index + surah names for the khatma card, loaded
 * once per window from the bundled datasets (same sources as Home). */
let khatmaIndexCache = null;
async function loadKhatmaIndex() {
    if (khatmaIndexCache) return khatmaIndexCache;
    const [mushafData, quranRows] = await Promise.all([
        bridge.data('mushaf-qcf').catch(() => null),
        bridge.data('quran').catch(() => []),
    ]);
    khatmaIndexCache = {
        mushaf: mushafData ? createMushaf(mushafData) : null,
        surahNames: surahNamesFromQuran(quranRows),
        ayahTexts: ayahTextsFromQuran(quranRows),
    };
    return khatmaIndexCache;
}

export function useWidgetData({ needDataset = false } = {}) {
    const [data, setData] = useState({
        settings: null, prayer: null, calendar: null,
        plan: null, wird: null, percent: 0, remaining: 0, streak: 0,
        khatmaCard: null,
        reader: null, azkarCounts: null, ayah: null, dua: null,
        updatedAt: null, loading: true,
    });
    const alive = useRef(true);

    const refresh = useCallback(async () => {
        const [settings, prayer, calendar] = await Promise.all([
            bridge.settings.get().catch(() => null),
            bridge.prayer().catch(() => null),
            bridge.calendar().catch(() => null),
        ]);
        let plan = null; let wird = null; let percent = 0; let remaining = 0; let streak = 0;
        try {
            const state = loadState();
            plan = state.plan || null;
            if (plan) {
                wird = todaysWird(plan);
                percent = percentComplete(plan);
                remaining = remainingPages(plan);
                streak = currentStreak(plan);
            }
        } catch (_) { /* no khatmah yet */ }
        let reader = null;
        try { reader = loadReaderState(); } catch (_) { /* none */ }
        const idx = await loadKhatmaIndex().catch(() => ({ mushaf: null, surahNames: null }));
        const khatmaCard = buildKhatmaCard(plan, idx);
        if (!alive.current) return;
        setData((d) => ({
            ...d, settings, prayer, calendar, plan, wird, percent,
            remaining, streak, khatmaCard, reader, updatedAt: Date.now(), loading: false,
        }));
    }, []);

    useEffect(() => {
        alive.current = true;
        refresh();
        const t = setInterval(refresh, 60000);
        const onFocus = () => refresh();
        window.addEventListener('focus', onFocus);
        const onStorage = (e) => {
            if (!e.key || e.key.includes('khatmah') || e.key.includes('reader')) refresh();
        };
        window.addEventListener('storage', onStorage);
        return () => {
            alive.current = false;
            clearInterval(t);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('storage', onStorage);
        };
    }, [refresh]);

    useEffect(() => {
        bridge.data('azkar').then((a) => {
            if (!alive.current || !Array.isArray(a)) return;
            const counts = {};
            for (const c of a) counts[c.key] = (c.array || []).length;
            setData((d) => ({ ...d, azkarCounts: counts }));
        }).catch(() => {});
    }, []);

    useEffect(() => {
        if (!needDataset) return;
        loadAyahDua().then((r) => {
            if (alive.current) setData((d) => ({ ...d, ayah: r.ayah, dua: r.dua }));
        }).catch(() => {});
    }, [needDataset]);

    const setSetting = useCallback(async (key, value) => {
        try {
            const s = await bridge.settings.set(key, value);
            if (alive.current && s) setData((d) => ({ ...d, settings: s, updatedAt: Date.now() }));
            return s;
        } catch (_) { return null; }
    }, []);

    /* «أتممت القراءة» from a widget window: the widget shares the app
     * origin, so it completes today's wird in the same stored plan
     * (completeWird) and refreshes — no invented state, no server. */
    const completeWirdAction = useCallback(() => {
        try {
            const state = loadState();
            if (!state.plan) return false;
            saveState({ ...state, plan: completeWird(state.plan) });
        } catch (_) { return false; }
        refresh();
        return true;
    }, [refresh]);

    /* «تراجع» from a widget window: revert the last wird completion
     * (mistaken «أتممت») in the same stored plan. */
    const undoWirdAction = useCallback(() => {
        try {
            const state = loadState();
            if (!state.plan) return false;
            saveState(undoLastWirdInState(state));
        } catch (_) { return false; }
        refresh();
        return true;
    }, [refresh]);

    return { ...data, refresh, setSetting, completeWird: completeWirdAction, undoWird: undoWirdAction };
}
