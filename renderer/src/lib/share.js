/* Rukn 1.1.8 — content sharing: user-added books & biographies → MOHAMED
 * for review, by EXPORTING a share file the user sends to him.
 *
 * Rukn 1.1.16: the issue-submission path is GONE (the old sign-in was
 * cancelled entirely) — there is no token to submit with any more. The
 * flow now: the user exports a share file from the app and sends it to
 * the developer (WhatsApp / email / any channel). MOHAMED reads it; if
 * he approves, he merges it into the repo data files and it ships to
 * every user in the next release. The item stays on the user's device
 * only until then.
 *
 * Pure packaging helpers only — no network, no token, nothing stored. */

function clean(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max);
}

/** Exportable share file. kind: 'book' | 'seer'. */
export function buildShareExport(kind, item) {
    const filename = 'rukn-share-' + (kind === 'book' ? 'book' : 'seer') + '-' + Date.now() + '.json';
    const content = JSON.stringify({
        kind,
        app: 'Rukn',
        exportedAt: new Date().toISOString(),
        item: kind === 'book'
            ? { name: item.name || item.title, author: item.author, description: item.description, fileName: item.fileName, fileSize: item.fileSize, source: item.source }
            : { name: item.name, title: item.title, dates: item.dates, text: item.text, source: item.source },
        note: 'أرسل هذا الملف إلى مطوّر تطبيق رُكن للمراجعة والنشر.',
    }, null, 2);
    return { filename, content };
}
