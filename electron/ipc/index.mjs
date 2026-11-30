/* IPC registry: one place wiring all domains to the app services. */

import { registerLibraryIpc } from './library.ipc.mjs';
import { registerAppIpc } from './app.ipc.mjs';
import { registerSystemIpc } from './system.ipc.mjs';
import { registerUpdatesIpc } from './updates.ipc.mjs';
import { registerWebsiteIpc } from './website.ipc.mjs';
import { registerDriveIpc } from './drive.ipc.mjs';

export function registerIpc({ library, settings, getWin, notifications, updates, getWidget, createWidget, popup, customContent, books, readerState, hidden, audioPlayback, onTrayRefresh, drive }) {
    registerLibraryIpc({ library });
    registerAppIpc({ settings, library, getWin, notifications, popup, customContent, books, readerState, hidden, audioPlayback, onTrayRefresh });
    registerSystemIpc({ getWin, getWidget, createWidget, settings });
    registerUpdatesIpc({ updates, settings, getWin });
    /* Rukn 1.1.13: official-website opener + visible-terminal repair. */
    registerWebsiteIpc();
    /* Rukn 1.1.16: Google Drive for owner-uploaded books. */
    registerDriveIpc({ drive, getWin });
}
