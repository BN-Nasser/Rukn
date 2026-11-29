/* IPC registry: one place wiring all domains to the app services. */

import { registerLibraryIpc } from './library.ipc.mjs';
import { registerAppIpc } from './app.ipc.mjs';
import { registerSystemIpc } from './system.ipc.mjs';
import { registerUpdatesIpc } from './updates.ipc.mjs';

export function registerIpc({ library, settings, getWin, notifications, updates, getWidget, createWidget, popup, customContent, books, readerState, hidden, audioPlayback }) {
    registerLibraryIpc({ library });
    registerAppIpc({ settings, library, getWin, notifications, popup, customContent, books, readerState, hidden, audioPlayback });
    registerSystemIpc({ getWin, getWidget, createWidget, settings });
    registerUpdatesIpc({ updates, settings, getWin });
}
