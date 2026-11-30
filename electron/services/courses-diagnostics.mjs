/* Rukn 1.1.13 — «فحص صحة التشغيل» (Tuneget's selftest, adapted).
 *
 * Runs the checks that actually matter for Rukn's downloads, using
 * Rukn's own code paths (so it tests what the app really does):
 *   1. yt-dlp present + version
 *   2. ffmpeg present (needed for mp3 + embeds)
 *   3. network online
 *   4. stream probe — resolveStream on a known tiny public video
 *      ("Me at the zoo", 19s) through the android client: OK /
 *      bot-check / offline, with the exact fix hint (mirrors Tuneget's
 *      selftest._why() mapping).
 *   5. cookies setting (informational — off / browser / file).
 *   6. yt-dlp update available? (Seal + OVD both keep yt-dlp fresh;
 *      an up-to-date extractor is the best bot-check defence).
 *
 * Deps are injected so plain `node --test` can run this with fakes.
 * Every check returns { id, name, status: 'pass'|'fail'|'info',
 * detail, hint } — the UI shows the hint next to the failure, so a
 * failed check is never a dead end. */

import { diagnoseErrorMessage } from './courses-yt.mjs';

/** The probe video: "Me at the zoo", the first YouTube video, 19s. */
export const PROBE_VIDEO_ID = 'jNQXAC9IVRw';

export async function runDiagnostics(deps = {}) {
    const checks = [];
    const getYtDlpVersion = deps.getYtDlpVersion || (async () => { throw new Error('yt-dlp check unavailable'); });
    const hasFfmpeg = deps.hasFfmpeg || (async () => false);
    const isOnline = deps.isOnline || (() => false);
    const probeStream = deps.probeStream || (async () => { throw new Error('probe unavailable'); });
    const cookiesMode = deps.cookiesMode || 'off';
    const checkUpdate = typeof deps.checkYtDlpUpdate === 'function' ? deps.checkYtDlpUpdate : null;

    // 1. yt-dlp
    try {
        const version = await getYtDlpVersion();
        checks.push({
            id: 'ytdlp', name: 'أداة التحميل (yt-dlp)', status: 'pass',
            detail: `الإصدار ${String(version || '').trim() || 'غير معروف'}`,
            hint: '',
        });
    } catch (e) {
        checks.push({
            id: 'ytdlp', name: 'أداة التحميل (yt-dlp)', status: 'fail',
            detail: 'غير مثبّتة أو لا تعمل',
            hint: 'ستُحمَّل تلقائيًا عند أول تشغيل أو تنزيل — تأكد من الاتصال بالإنترنت ثم أعد الفحص.',
        });
    }

    // 2. ffmpeg
    try {
        const ok = await hasFfmpeg();
        checks.push(ok ? {
            id: 'ffmpeg', name: 'أداة تحويل الصوت (ffmpeg)', status: 'pass',
            detail: 'موجودة — التحويل إلى mp3 والتضمين يعملان',
            hint: '',
        } : {
            id: 'ffmpeg', name: 'أداة تحويل الصوت (ffmpeg)', status: 'fail',
            detail: 'غير موجودة',
            hint: 'ثبّتها من مدير حزم نظامك (Ubuntu: sudo apt install ffmpeg). بدونها سيُحمَّل الصوت بصيغته الأصلية بدل mp3.',
        });
    } catch {
        checks.push({
            id: 'ffmpeg', name: 'أداة تحويل الصوت (ffmpeg)', status: 'fail',
            detail: 'تعذّر الفحص', hint: 'أعد الفحص لاحقًا.',
        });
    }

    // 3. network
    const online = isOnline();
    checks.push(online ? {
        id: 'network', name: 'الاتصال بالإنترنت', status: 'pass',
        detail: 'متصل', hint: '',
    } : {
        id: 'network', name: 'الاتصال بالإنترنت', status: 'fail',
        detail: 'غير متصل',
        hint: 'البث والتنزيل يحتاجان إنترنت — تحقق من الشبكة ثم أعد الفحص.',
    });

    // 4. stream probe (only when online)
    if (online) {
        try {
            const res = await probeStream();
            checks.push({
                id: 'stream', name: 'اختبار البث من يوتيوب', status: 'pass',
                detail: `نجح استخراج البث (${res && res.label ? res.label : 'android'})`,
                hint: '',
            });
        } catch (e) {
            const d = diagnoseErrorMessage(e.message);
            checks.push({
                id: 'stream', name: 'اختبار البث من يوتيوب', status: 'fail',
                detail: d.title, hint: d.hint,
            });
        }
    } else {
        checks.push({
            id: 'stream', name: 'اختبار البث من يوتيوب', status: 'fail',
            detail: 'تخطّاه الفحص — لا يوجد اتصال', hint: 'أعد الفحص بعد عودة الإنترنت.',
        });
    }

    // 5. cookies (informational)
    checks.push({
        id: 'cookies', name: 'كوكيز يوتيوب', status: 'info',
        detail: cookiesMode === 'off'
            ? 'مغلقة — تُفعَّل من إعدادات الدورات عند الحاجة'
            : `مفعّلة (${cookiesMode}) — تُستخدم جلسة يوتيوب المسجلة في متصفحك، وتبقى على جهازك`,
        hint: '',
    });

    // 6. yt-dlp update
    if (checkUpdate) {
        try {
            const upd = await checkUpdate();
            if (upd && upd.updateAvailable) {
                checks.push({
                    id: 'ytdlp-update', name: 'تحديث أداة التحميل', status: 'info',
                    detail: `يوجد إصدار أحدث (${upd.latest}) — الحالي ${upd.current}`,
                    hint: 'حدّثها من زر «تحديث أداة التحميل» بالأسفل — الإصدارات الأحدث تصلح مشاكل الاستخراج.',
                    updateAvailable: true, latest: upd.latest,
                });
            } else {
                checks.push({
                    id: 'ytdlp-update', name: 'تحديث أداة التحميل', status: 'pass',
                    detail: `أحدث إصدار (${upd ? upd.current : ''})`, hint: '',
                });
            }
        } catch {
            checks.push({
                id: 'ytdlp-update', name: 'تحديث أداة التحميل', status: 'info',
                detail: 'تعذّر التحقق من التحديثات الآن', hint: 'أعد الفحص لاحقًا.',
            });
        }
    }

    const ok = checks.every((c) => c.status !== 'fail');
    return { checks, ok, at: Date.now() };
}
