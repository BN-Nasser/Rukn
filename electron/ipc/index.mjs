/* IPC registry: one place wiring all domains to the app services. */

import { registerLibraryIpc } from './library.ipc.mjs';
import { registerAppIpc } from './app.ipc.mjs';
import { registerSystemIpc } from './system.ipc.mjs';
import { registerUpdatesIpc } from './updates.ipc.mjs';
import { registerDownloadsIpc } from './downloads.ipc.mjs';
import { registerWidgetsIpc } from './widgets.ipc.mjs';
import { registerBackupIpc } from './backup.ipc.mjs';
import { registerQcfIpc } from './qcf.ipc.mjs';
import { registerSyncIpc } from './sync.ipc.mjs';
import { registerBooksIpc } from './books.ipc.mjs';
import { registerCoursesIpc } from './courses.ipc.mjs';
import { registerRecitationIpc } from './recitation.ipc.mjs';
import { handle } from './helpers.mjs';

export function registerIpc({ library, settings, getWin, notifications, updates, downloads, widgets, qcf, books, onPlayerState }) {
    registerLibraryIpc({ library });
    registerAppIpc({ settings, library, getWin, notifications });
    registerSystemIpc({ getWin });
    registerUpdatesIpc({ updates, settings, getWin });
    if (downloads) registerDownloadsIpc({ downloads, getWin, settings });
    if (widgets) registerWidgetsIpc({ widgets, settings, getWin });
    registerBackupIpc({ settings, getWin });
    if (qcf) registerQcfIpc({ qcf });
    registerSyncIpc();
    if (books) registerBooksIpc({ books, getWin });
    registerCoursesIpc();
    registerRecitationIpc({ getWin });
    /* Renderer -> tray playback state (title/playing/canStep). */
    handle('player:state', (state) => {
        if (typeof onPlayerState === 'function') onPlayerState(state || {});
        return true;
    }, { rateLimit: false });
}
