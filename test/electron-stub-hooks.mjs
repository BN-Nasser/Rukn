/* Node loader hooks for tray tests only: redirect the bare 'electron'
 * import to a local stub so the real NotificationService / PopupService
 * (which import { Notification } from 'electron' and app.getPath via
 * core/paths.mjs) can be exercised in plain node. Registered from
 * tray-1-1-13.test.mjs via node:module register(); it applies only to
 * that test file's child process. Never shipped, never imported by the
 * app itself. */
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const STUB_URL = new URL('./electron-stub.mjs', import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
    if (specifier === 'electron') {
        return { url: STUB_URL, shortCircuit: true };
    }
    return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
    return nextLoad(url, context);
}
