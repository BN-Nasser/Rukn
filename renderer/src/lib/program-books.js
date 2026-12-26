/* Built-in program books catalog (resources/data/books.json).
 *
 * The catalog ships with the app (Electron extraResources, Android
 * public/data via mobile/prepare-assets, web via the Vite asset
 * plugin) but nothing loaded it, so «كتب البرنامج» always showed 0
 * even though 222 books were uploaded in the repo. This module
 * flattens the hierarchical catalog (folders -> authors -> books)
 * into the same book shape BooksPage already renders, so the
 * built-in books appear beside approved/backend books.
 *
 * Honesty rules from the catalog note: downloadable public-domain
 * books carry archive.org file URLs (download on demand, nothing
 * bundled); modern copyrighted books are metadata + buy link only.
 * A book without files never gets a fabricated download URL. */

const COVER_IDS = ['emerald', 'midnight', 'burgundy', 'sand', 'teal', 'plum', 'slate', 'olive'];
const asArray = (v) => (Array.isArray(v) ? v : []);
const asText = (v) => (typeof v === 'string' ? v.trim() : '');

function slugify(value, fallback) {
    const slug = asText(value).toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return slug || fallback;
}

export function flattenBuiltinBooks(raw) {
    const books = [];
    const folders = [];
    const seenIds = new Set();
    let index = 0;

    const addFolderBooks = (folder) => {
        const folderId = `builtin-${slugify(folder?.id, `shelf-${folders.length + 1}`)}`;
        const folderName = asText(folder?.title) || asText(folder?.name);
        if (!folderName) return;
        let shelfCount = 0;
        for (const authorEntry of asArray(folder.authors)) {
            for (const entry of asArray(authorEntry?.books)) {
                const title = asText(entry?.title);
                if (!title) continue;
                index += 1;
                let id = `builtin-${slugify(entry.id, `book-${index}`)}`;
                while (seenIds.has(id)) id = `${id}-${index}`;
                seenIds.add(id);
                const files = asArray(entry.files).filter((f) => /^https:\/\//.test(asText(f?.url)));
                const sizeBytes = Math.round(files.reduce(
                    (sum, f) => sum + (Number(f.sizeMB) || 0), 0) * 1024 * 1024);
                books.push({
                    id,
                    title,
                    author: asText(entry.author) || asText(authorEntry?.name),
                    category: asText(entry.category) || folderName,
                    description: asText(entry.description),
                    format: files.length ? 'pdf' : '',
                    sizeBytes,
                    downloadUrl: files[0]?.url || '',
                    files,
                    buyUrl: /^https:\/\//.test(asText(entry.buyUrl)) ? entry.buyUrl : '',
                    sourceUrl: /^https:\/\//.test(asText(entry.sourceUrl)) ? entry.sourceUrl : '',
                    communityFolderId: folderId,
                    communityFolderName: folderName,
                    status: 'approved',
                    source: 'builtin',
                    builtin: true,
                    downloaded: false,
                    coverColor: COVER_IDS[(index - 1) % COVER_IDS.length],
                });
                shelfCount += 1;
            }
        }
        if (shelfCount) {
            folders.push({
                id: folderId, name: folderName, builtin: true,
                color: COVER_IDS[folders.length % COVER_IDS.length],
                icon: 'library', sortOrder: (folders.length + 1) * 10,
            });
        }
        for (const sub of asArray(folder.subfolders)) addFolderBooks(sub);
    };

    for (const folder of asArray(raw?.folders)) addFolderBooks(folder);
    /* Downloadable books first: they are the ones ready to read now. */
    books.sort((a, b) => Number(Boolean(b.downloadUrl)) - Number(Boolean(a.downloadUrl)));
    return { books, folders };
}

export async function loadBuiltinBooks(fetchImpl = fetch) {
    for (const url of ['./data/books.json', 'data/books.json']) {
        try {
            const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
            if (!res.ok) continue;
            const parsed = flattenBuiltinBooks(await res.json());
            if (parsed.books.length) return parsed;
        } catch (_) { /* try the next path */ }
    }
    return { books: [], folders: [] };
}
