/* Stage 4 — widget IPC (brief §4.4): open/close/position per instance,
 * tap-to-open-main-screen, studio entry. All payloads are validated by
 * widgets-core normalization inside the service. */

import { ipcMain } from 'electron';
import {
    openWidgetWindow, closeWidgetWindow, minimizeWidgetWindow,
    applyWidgetPatch, restoreWidgetWindows, openWidgetIds, getWidgetWindow,
} from '../window/widget-window.mjs';

const SAFE_ROUTE = /^\/[a-z0-9\-/?=&%]*$/i;

export function registerWidgetsIpc({ widgets, settings, getWin }) {
    const snapshot = () => ({
        instances: widgets.list(),
        openIds: openWidgetIds(),
        restoreOnLaunch: settings.get().widgets_restore_on_launch !== false,
    });
    const broadcast = () => {
        const snap = snapshot();
        const main = getWin && getWin();
        if (main && !main.isDestroyed()) main.webContents.send('widgets:changed', snap);
        for (const id of openWidgetIds()) {
            const win = getWidgetWindow(id);
            if (win) win.webContents.send('widgets:changed', snap);
        }
        return snap;
    };

    const focusMain = (route) => {
        const main = getWin && getWin();
        if (!main || main.isDestroyed()) return false;
        if (main.isMinimized()) main.restore();
        main.show();
        main.focus();
        if (route && SAFE_ROUTE.test(route)) main.webContents.send('navigate', route);
        return true;
    };

    ipcMain.handle('widgets:list', () => snapshot());
    ipcMain.handle('widgets:create', (_e, { widgetId, patch } = {}) => {
        const inst = widgets.create(widgetId, patch || {});
        if (!inst) return null;
        openWidgetWindow(inst.id);
        return { instance: widgets.get(inst.id), ...broadcast() };
    });
    ipcMain.handle('widgets:open', (_e, id) => {
        const win = openWidgetWindow(String(id || ''));
        broadcast();
        return Boolean(win);
    });
    ipcMain.handle('widgets:close', (_e, id) => {
        const ok = closeWidgetWindow(String(id || ''));
        broadcast();
        return ok;
    });
    ipcMain.handle('widgets:minimize', (_e, id) => minimizeWidgetWindow(String(id || '')));
    ipcMain.handle('widgets:remove', (_e, id) => {
        closeWidgetWindow(String(id || ''));
        const ok = widgets.remove(String(id || ''));
        broadcast();
        return ok;
    });
    ipcMain.handle('widgets:update', (_e, { id, patch } = {}) => {
        const inst = applyWidgetPatch(String(id || ''), patch || {});
        broadcast();
        return inst;
    });
    ipcMain.handle('widgets:get', (_e, id) => widgets.get(String(id || '')));
    ipcMain.handle('widgets:restore', () => {
        const opened = restoreWidgetWindows();
        broadcast();
        return opened;
    });
    ipcMain.handle('widgets:setRestoreOnLaunch', (_e, on) => {
        settings.set('widgets_restore_on_launch', Boolean(on));
        return broadcast();
    });
    /* Tap target: focus the main window on the relevant screen. */
    ipcMain.handle('widgets:tap', (_e, route) => focusMain(typeof route === 'string' ? route : '/'));
    ipcMain.handle('widgets:openStudio', () => focusMain('/widgets'));

    return { broadcast, focusMain, snapshot };
}
