/* Thin wrapper over the native RuknNative plugin. In a plain browser (dev and
 * automated UI tests) the library database is served by a local test server. */
import { Capacitor, registerPlugin } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

const web = () => ({
    async dbOpen() { return { ready: true }; },
    async dbQuery({ sql, params }) {
        const r = await fetch('/__db', { method: 'POST', body: JSON.stringify({ sql, params: params || [] }) });
        if (!r.ok) throw new Error('db_query_failed');
        return r.json();
    },
    async fileInfo() { return { files: [], bytes: 0 }; },
    async deletePath() { return { freed: 0 }; },
    async filesDir() { return { path: '/files' }; },
    async download() { throw new Error('download_unavailable_in_browser'); },
    async pickAudio() { return { canceled: true }; },
    async setImmersive({ on }) { return { on }; },
    async cancelDownload() { return { canceled: true }; },
    async installApk() { return { ok: false, error: 'not_native' }; },
    async canInstallPackages() { return { allowed: false }; },
    async scheduleUpdateChecks() { return { ok: false }; },
    async updateWidgetData() { return { ok: false }; },
    async keepAwake() { return {}; },
    async addListener() { return { remove() {} }; },
});

export const Native = registerPlugin('RuknNative', { web });

let _dir = null;
export async function filesDir() {
    if (_dir) return _dir;
    _dir = (await Native.filesDir()).path;
    return _dir;
}
/* A playable URL for a file under the app files dir. */
export async function fileUrl(rel) {
    const dir = await filesDir();
    return Capacitor.convertFileSrc('file://' + dir + '/' + rel.split('/').map(encodeURIComponent).join('/'));
}
