/* Static Islamic data service: Quran, adhkar, Hisn al-Muslim, reciters.
 * Loaded from bundled resources, cached in memory. Offline by design. */

import fs from 'node:fs';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { STATIC_DATA_DIR } from '../core/paths.mjs';

const DATASETS = ['quran', 'azkar', 'hisnmuslim', 'daily-hadith', 'mp3quran', 'tafseerMouaser', 'tafseerJalalayn', 'tafseerSaadi', 'tafseerBaghawi', 'tafseerIbnKathir', 'tafseerQurtubi', 'tafseerTabari', 'radio', 'geo', 'albitaqat_quran', 'seer', 'books', 'courses', 'hadith',
    /* Rukn 1.1.19 (mushaf display): exact QCF line breaks per Madinah page. */
    'qcf-lines', 'mushaf-qcf',
    /* Rukn 1.1.17 (tadabbur): single-file datasets. */
    'tadabbur-asbab', 'tadabbur-surah-info', 'tadabbur-topics', 'tadabbur-roots', 'tadabbur-translation-ur', 'tadabbur-warsh'];

/* Some datasets live inside a subdirectory — map name → relative path */
const FILE_MAP = {
    albitaqat_quran: 'albitaqat_quran/quran_cards.json',
    /* Rukn 1.1.17 (tadabbur): singles live under data/tadabbur/. */
    'tadabbur-asbab': 'tadabbur/tadabbur-asbab.json',
    'tadabbur-surah-info': 'tadabbur/tadabbur-surah-info.json',
    'tadabbur-topics': 'tadabbur/tadabbur-topics.json',
    'tadabbur-roots': 'tadabbur/tadabbur-roots.json',
    'tadabbur-translation-ur': 'tadabbur/tadabbur-translation-ur.json',
    'tadabbur-warsh': 'tadabbur/tadabbur-warsh.json',
};

/* Rukn 1.1.17 (tadabbur): per-surah datasets — tadabbur/{words,tajweed,
 * irab}/NNN.json — allowed by prefix (guarded: only the three dirs,
 * exactly three digits, nothing else). */
const TADABBUR_PREFIX = /^tadabbur\/(words|tajweed|irab)\/\d{3}$/;

const cache = new Map();

export function listDatasets() {
    return DATASETS;
}

export function read(name) {
    const isTadabburSurah = TADABBUR_PREFIX.test(name);
    if (!isTadabburSurah && !DATASETS.includes(name)) throw new Error('unknown dataset: ' + name);
    if (cache.has(name)) return cache.get(name);
    const rel = FILE_MAP[name] || (name + '.json');
    const file = path.join(STATIC_DATA_DIR, rel);
    if (!fs.existsSync(file)) throw new Error('dataset missing: ' + name);
    /* strip UTF-8 BOM — tafseerMouaser.json ships with one and plain
     * JSON.parse would throw "Unexpected token" */
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(text);
    cache.set(name, data);
    logger.info('static dataset loaded', { name, bytes: fs.statSync(file).size });
    return data;
}

export function invalidate() {
    cache.clear();
}

