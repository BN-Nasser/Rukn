/* Minimal 'electron' stand-in for tray tests (see
 * electron-stub-hooks.mjs). Only what the imported services touch at
 * import time / in the exercised paths: app.getPath (core/paths.mjs
 * reads appData at import), Notification (constructed on fire — never
 * fired in these tests), plus harmless dummies. */
import os from 'node:os';
import path from 'node:path';

const TMP = path.join(os.tmpdir(), 'rukn-tray-test-userdata');

export const app = {
    getPath: (name) => (name === 'appData' ? TMP : TMP),
    getVersion: () => '1.1.12',
    isPackaged: false,
    setAppUserModelId: () => {},
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    on: () => {},
    quit: () => {},
};

export class Notification {
    constructor(opts = {}) { this.opts = opts; this.shown = false; }
    show() { this.shown = true; }
    close() {}
    static isSupported() { return false; }
}

export const ipcMain = { on: () => {}, handle: () => {}, removeListener: () => {} };
export const ipcRenderer = { on: () => {}, invoke: async () => null, send: () => {} };
export class BrowserWindow {
    constructor() { this.destroyed = false; }
    isDestroyed() { return this.destroyed; }
    show() {}
    hide() {}
    isVisible() { return false; }
    focus() {}
    restore() {}
}
export const Menu = { buildFromTemplate: (t) => t };
export const nativeImage = { createFromPath: () => ({ isEmpty: () => false }) };
export class Tray {
    constructor() {}
    setToolTip() {}
    setContextMenu() {}
    on() {}
    destroy() {}
    displayBalloon() { return true; }
}
export const protocol = { handle: () => {} };
export const session = { defaultSession: {} };
export const dialog = { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) };

export default { app, Notification };
