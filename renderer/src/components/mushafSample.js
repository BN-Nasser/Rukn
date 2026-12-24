import { useEffect, useState } from 'react';
import * as bridge from '../lib/bridge';
import { mushafPreviewSample } from '../lib/mushaf-qcf';

/* Shared real-text sample for the mushaf design/colour pickers.
 * Callers that already hold the Quran data (the reader) pass the
 * sample in; elsewhere (Settings) it is loaded once from the same
 * embedded data the reader renders — never invented text. */
let samplePromise = null;

export function loadMushafSample() {
    if (!samplePromise) {
        samplePromise = bridge.data('quran')
            .then((quran) => mushafPreviewSample(quran))
            .catch(() => mushafPreviewSample(null));
    }
    return samplePromise;
}

export function useMushafSample(provided) {
    const [sample, setSample] = useState(provided || null);
    useEffect(() => {
        if (provided) { setSample(provided); return undefined; }
        let alive = true;
        loadMushafSample().then((s) => { if (alive) setSample(s); });
        return () => { alive = false; };
    }, [provided]);
    return sample || { basmala: '', right: [], left: [] };
}
