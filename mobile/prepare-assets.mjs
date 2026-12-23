/* Prepares the heavy offline content for the Android build:
 * data/*.json -> renderer/public/data, library.db (SQLite + FTS5) -> android assets. */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dataOut = 'renderer/public/data';
fs.rmSync(dataOut, { recursive: true, force: true });
fs.cpSync('resources/data', dataOut, { recursive: true });
fs.rmSync(path.join(dataOut, 'albitaqat_quran/quran_cards_full.json'), { force: true }); /* not used by the app */

const assets = 'android/app/src/main/assets';
fs.mkdirSync(assets, { recursive: true });
fs.mkdirSync('mobile/build', { recursive: true });
const db = path.join('mobile/build', 'library.db');
if (!fs.existsSync(db) || process.env.REBUILD_DB) {
    execFileSync(process.execPath, ['--expose-gc', '--max-old-space-size=800', 'mobile/build-db.mjs', db], { stdio: 'inherit' });
}
const gz = path.join(assets, 'library.db.gz');
if (!fs.existsSync(gz) || fs.statSync(gz).mtimeMs < fs.statSync(db).mtimeMs) {
    execFileSync('sh', ['-c', `gzip -6 -c ${db} > ${gz}`], { stdio: 'inherit' });
}
/* Stage 2 mushaf: surah header images + qcf data (data dir copied above
 * already carries qcf-lines.json + mushaf-qcf.json). */
fs.rmSync('renderer/public/images', { recursive: true, force: true });
fs.mkdirSync('renderer/public/images', { recursive: true });
fs.cpSync('resources/images/surah-headers', 'renderer/public/images/surah-headers', { recursive: true });
fs.mkdirSync('renderer/public', { recursive: true });
fs.writeFileSync('renderer/public/db-size.js', `window.__RUKN_DB_SIZE=${fs.statSync(db).size};\n`);
console.log('assets ready');
