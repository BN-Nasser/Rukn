/* Update IPC: manual check, in-app download with progress, install,
 * per-version dismissal and "remind me later". Push events keep the
 * update dialog in sync (available / progress / downloaded / error). */

import { handle } from './helpers.mjs';
import { remindAfterIso } from '../../renderer/src/lib/update-core.js';

export function registerUpdatesIpc({ updates, settings, getWin }) {
    const send = (channel, payload) => {
        const win = getWin();
        if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
    };

    /* Manual check: explicit user action overrides dismissal/reminders.
     * The result is returned AND pushed so the dialog opens. */
    handle('updates:check', async () => {
        const res = await updates.check();
        settings.set('last_update_check', new Date().toISOString());
        if (res.updateAvailable) send('updates:available', res);
        return res;
    }, { rateLimit: false });

    handle('updates:state', () => updates.state());

    /* Download the primary asset (or an alternative kind the user picked
     * in the dialog) with progress events. */
    handle('updates:download', async (kind) => {
        const res = await updates.download(
            typeof kind === 'string' ? kind.slice(0, 20) : '',
            (p) => send('updates:progress', p),
        );
        if (res.ok) send('updates:downloaded', res);
        else if (!res.canceled) send('updates:error', res);
        return res;
    }, { rateLimit: false });

    handle('updates:cancel', () => updates.cancelDownload());
    handle('updates:install', () => updates.install(), { rateLimit: false });

    /* "Skip this version" — a newer version in the future still notifies. */
    handle('updates:dismiss', (version) => {
        settings.set('update_dismissed_version', String(version || '').slice(0, 50));
        return true;
    });

    /* "Later" — quiet for a day, then the next automatic check may ask. */
    handle('updates:remind', () => {
        settings.set('update_remind_after', remindAfterIso());
        return true;
    });
}
