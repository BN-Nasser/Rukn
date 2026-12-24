/* Course import fetch proxy (main process).
 *
 * The renderer runs on the rukn:// origin, so YouTube's Innertube /
 * RSS endpoints refuse it via CORS. Playlist import therefore goes
 * through the main process — but ONLY to a strict allowlist of
 * public YouTube metadata endpoints (no cookies, no credentials,
 * capped body/response). Anything else is refused here, so this can
 * never become a general-purpose fetch oracle for the renderer. */

import { ipcMain } from 'electron';

const ALLOWED = [
    { host: 'www.youtube.com', path: '/youtubei/v1/browse', methods: ['POST'] },
    { host: 'www.youtube.com', path: '/feeds/videos.xml', methods: ['GET'] },
    { host: 'www.youtube.com', path: '/oembed', methods: ['GET'] },
];
const MAX_BODY = 64 * 1024;
const MAX_RESPONSE = 8 * 1024 * 1024;

export function isAllowedCourseFetch(url, method = 'GET') {
    try {
        const u = new URL(String(url || ''));
        if (u.protocol !== 'https:') return false;
        return ALLOWED.some((a) => a.host === u.hostname
            && a.path === u.pathname
            && a.methods.includes(String(method || 'GET').toUpperCase()));
    } catch (_) {
        return false;
    }
}

export function registerCoursesIpc() {
    ipcMain.handle('courses:fetchText', async (_event, payload = {}) => {
        const { url, method = 'GET', body = null } = payload || {};
        if (!isAllowedCourseFetch(url, method)) {
            throw new Error('رابط الجلب ده مش مسموح');
        }
        if (body != null && String(body).length > MAX_BODY) {
            throw new Error('طلب الجلب كبير زيادة');
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        try {
            const res = await fetch(String(url), {
                method: String(method).toUpperCase(),
                headers: body != null ? { 'Content-Type': 'application/json' } : {},
                body: body != null ? String(body) : undefined,
                signal: controller.signal,
                redirect: 'follow',
            });
            const text = await res.text();
            if (text.length > MAX_RESPONSE) throw new Error('رد يوتيوب كبير زيادة');
            return { status: res.status, ok: res.ok, text };
        } finally {
            clearTimeout(timer);
        }
    });
}
