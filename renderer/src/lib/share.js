/* Rukn 1.1.8 — content sharing: user-added books & biographies → MOHAMED
 * for review, via a GitHub Issue on BN-Nasser/Rukn.
 *
 * Flow (no backend exists): the user's item stays on their device only.
 * If they choose «مشاركة», the app opens a GitHub Issue (with the user's
 * own GitHub sign-in from 1.1.4) containing the item. MOHAMED reads it;
 * if he approves, he merges it into the repo data files and it ships to
 * every user in the next release. If the user is not signed in, the app
 * offers exporting a share file instead.
 *
 * Pure packaging helpers + one thin API call (fetch injectable for tests).
 * The token is never stored here — callers pass it from the account
 * profile (loadProfile().token) at call time only. */

export const SHARE_REPO_OWNER = 'BN-Nasser';
export const SHARE_REPO_NAME = 'Rukn';
export const SHARE_ISSUE_LABEL = 'مشاركة محتوى';

function clean(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max);
}

/** Issue title for a user book. */
export function bookShareTitle(item) {
    return 'مشاركة كتاب: ' + clean(item && (item.name || item.title), 150);
}

/** Issue body for a user book (markdown, Arabic). */
export function bookShareBody(item) {
    const it = item || {};
    const lines = [
        '## مشاركة كتاب جديد',
        '',
        '**الاسم:** ' + clean(it.name || it.title, 200),
        '**المؤلف:** ' + clean(it.author, 200),
        '**الوصف:** ' + clean(it.description, 2000),
        '**اسم الملف:** ' + clean(it.fileName, 200),
        '**حجم الملف:** ' + (Number(it.fileSize) > 0 ? Math.round(Number(it.fileSize) / 1048576 * 10) / 10 + ' ميغابايت' : 'غير معروف'),
        '**المصدر:** ' + clean(it.source, 500),
        '',
        '---',
        'أرسلها المستخدم من تطبيق رُكن للمشاركة. ملف الـ PDF موجود على جهاز المستخدم فقط — إن وافقت على النشر، اطلب منه الملف أو أضف نسخة عامة منه إلى `resources/data/books.json`، وسيصل الكتاب لكل المستخدمين في التحديث التالي.',
        '',
        'المراجعة: إن قُبل، أضف الكتاب إلى كتالوج الكتب. إن رُفض، اكتب سبب الرفض هنا وسيظهر للمستخدم.',
    ];
    return lines.join('\n');
}

/** Issue title for a user biography (from 1.1.7). */
export function seerShareTitle(item) {
    return 'مشاركة سيرة: ' + clean(item && item.name, 150);
}

/** Issue body for a user biography — includes the full text verbatim. */
export function seerShareBody(item) {
    const it = item || {};
    const lines = [
        '## مشاركة سيرة جديدة',
        '',
        '**الاسم:** ' + clean(it.name, 200),
        '**اللقب / الوصف:** ' + clean(it.title, 300),
        '**التواريخ:** ' + clean(it.dates, 100),
        '**المصدر:** ' + clean(it.source, 500),
        '',
        '### نص السيرة',
        '',
        clean(it.text, 50000),
        '',
        '---',
        'أرسلها المستخدم من تطبيق رُكن للمشاركة. إن وافقت على النشر، أضفها إلى `resources/data/seer.json` وستصل لكل المستخدمين في التحديث التالي.',
    ];
    return lines.join('\n');
}

/** Build the issue payload for a shareable item. kind: 'book' | 'seer'. */
export function buildShareIssue(kind, item) {
    if (kind === 'book') return { title: bookShareTitle(item), body: bookShareBody(item), labels: [SHARE_ISSUE_LABEL] };
    if (kind === 'seer') return { title: seerShareTitle(item), body: seerShareBody(item), labels: [SHARE_ISSUE_LABEL] };
    throw new Error('unknown share kind: ' + kind);
}

/**
 * Submit the issue to GitHub. Returns { number, htmlUrl }.
 * fetchImpl defaults to global fetch; tests inject a stub.
 * Throws a plain Error with an Arabic-friendly message on failure.
 */
export async function submitGitHubIssue({ token, owner, repo, title, body, labels, fetchImpl } = {}) {
    if (!token) throw new Error('سجّل دخولك عبر GitHub أولاً من صفحة «الحساب والمزامنة»');
    const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) throw new Error('الشبكة غير متاحة');
    const res = await f(`https://api.github.com/repos/${owner || SHARE_REPO_OWNER}/${repo || SHARE_REPO_NAME}/issues`, {
        method: 'POST',
        headers: {
            Accept: 'application/vnd.github+json',
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title, body, labels: labels || [SHARE_ISSUE_LABEL] }),
    });
    if (res.status === 401 || res.status === 403) {
        throw new Error('انتهت صلاحية تسجيل الدخول — سجّل دخولك مرة أخرى من صفحة «الحساب والمزامنة»');
    }
    if (!res.ok) throw new Error('تعذر إرسال المشاركة (GitHub ' + res.status + ') — تحقق من الاتصال وحاول مجددًا');
    const data = await res.json();
    return { number: data.number, htmlUrl: data.html_url || '' };
}

/** Exportable share file (fallback when not signed in). */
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
