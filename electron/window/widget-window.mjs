/* Stage 4 — desktop widget windows (brief §4.4).
 * Each instance is a small frameless, always-on-top window rendering
 * the shared catalog design (#/widget-view?instance=<id>) through the
 * same rukn:// protocol as the main window, so localStorage (khatmah,
 * reader state) and settings IPC are the very same stores.
 * Position/size/opacity/lock persist per instance on every change. */

import path from 'node:path';
import fs from 'node:fs';
import { BrowserWindow, screen } from 'electron';
import logger from '../core/logger.mjs';
import { RENDERER_DIST, RENDERER_DEV_URL, ICONS_DIR } from '../core/paths.mjs';
import { widgetWindowOptions, clampBounds, SIZE_CLASSES } from '../services/widgets-core.mjs';

const windows = new Map(); // instanceId -> BrowserWindow
let service = null;
let preloadPath = null;
let onChanged = () => {};
let quitting = false;
/* App quit closes every window; that must not mark instances closed,
 * or restore-on-launch would find nothing to restore. */
export function setWidgetsQuitting() { quitting = true; }

export function initWidgetWindows({ widgets, preloadPath: pp, changed }) {
    service = widgets;
    preloadPath = pp || path.join(import.meta.dirname, '..', 'preload.cjs');
    if (typeof changed === 'function') onChanged = changed;
}

export function getWidgetWindow(id) {
    const win = windows.get(id);
    return win && !win.isDestroyed() ? win : null;
}
export function openWidgetIds() {
    return [...windows.keys()].filter((id) => getWidgetWindow(id));
}

function workAreaFor(bounds) {
    try {
        if (bounds && Number.isFinite(bounds.x) && Number.isFinite(bounds.y)) {
            return screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y }).workArea;
        }
        return screen.getPrimaryDisplay().workArea;
    } catch (_) {
        return { x: 0, y: 0, width: 1920, height: 1080 };
    }
}

function widgetUrl(id) {
    const hash = `#/widget-view?instance=${encodeURIComponent(id)}`;
    if (process.env.RUKN_DEV === '1') return `${RENDERER_DEV_URL}/${hash}`;
    if (fs.existsSync(path.join(RENDERER_DIST, 'index.html'))) return `rukn://app/index.html${hash}`;
    return `${RENDERER_DEV_URL}/${hash}`;
}

export function openWidgetWindow(id) {
    const inst = service && service.get(id);
    if (!inst) return null;
    const existing = getWidgetWindow(id);
    if (existing) { existing.show(); existing.focus(); return existing; }

    /* Cascade brand-new windows so several copies never stack exactly. */
    if (!Number.isFinite(inst.bounds.x)) {
        const n = windows.size;
        inst.bounds = { ...inst.bounds, x: null, y: null };
        const wa = workAreaFor(null);
        inst.bounds.x = wa.x + wa.width - inst.bounds.width - 24 - (n % 5) * 36;
        inst.bounds.y = wa.y + 24 + (n % 5) * 36;
    }
    const opts = widgetWindowOptions(inst, workAreaFor(inst.bounds));
    const win = new BrowserWindow({
        ...opts,
        show: false,
        icon: path.join(ICONS_DIR, 'icon.png'),
        backgroundColor: '#00000000',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
            preload: preloadPath,
            backgroundThrottling: false,
        },
    });
    win.removeMenu();
    if (inst.alwaysOnTop) win.setAlwaysOnTop(true, 'floating');
    windows.set(id, win);
    service.patch(id, { open: true, bounds: opts });
    onChanged();

    let saveTimer = null;
    const persistBounds = () => {
        if (win.isDestroyed()) return;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            if (win.isDestroyed()) return;
            const b = win.getBounds();
            const clamped = clampBounds(b, workAreaFor(b));
            if (clamped.x !== b.x || clamped.y !== b.y) win.setBounds(clamped);
            service.patch(id, { bounds: clamped });
            onChanged();
        }, 250);
    };
    win.on('move', persistBounds);
    win.on('resize', persistBounds);
    win.on('closed', () => {
        windows.delete(id);
        /* Closing keeps the instance + its settings; only the explicit
         * delete in the studio removes them. `open:false` is what the
         * restore-on-launch pass reads. */
        if (!quitting && service.get(id)) service.patch(id, { open: false });
        onChanged();
    });
    win.once('ready-to-show', () => win.show());
    win.loadURL(widgetUrl(id)).catch((e) => logger.error('Widget window load failed', { id, error: e.message }));
    return win;
}

export function closeWidgetWindow(id) {
    const win = getWidgetWindow(id);
    if (win) win.close();
    return Boolean(win);
}

export function minimizeWidgetWindow(id) {
    const win = getWidgetWindow(id);
    if (win) win.minimize();
    return Boolean(win);
}

/* Apply a settings patch to the live window (preset/background are
 * renderer-side; geometry/opacity/top/lock are window-side). */
export function applyWidgetPatch(id, patch) {
    const inst = service.patch(id, patch);
    if (!inst) return null;
    const win = getWidgetWindow(id);
    if (win) {
        win.setOpacity(inst.opacity);
        win.setAlwaysOnTop(inst.alwaysOnTop, 'floating');
        win.setMovable(!inst.locked);
        win.setResizable(!inst.locked);
        if (patch && (patch.size || patch.bounds)) {
            const opts = widgetWindowOptions(inst, workAreaFor(inst.bounds));
            win.setMinimumSize(opts.minWidth, opts.minHeight);
            /* a size-class change resizes to that class's dimensions
             * (bounds alone would keep the old window size) */
            const dims = patch.size && !patch.bounds ? SIZE_CLASSES[inst.size] : opts;
            win.setBounds(clampBounds({ ...win.getBounds(), width: dims.width, height: dims.height }, workAreaFor(win.getBounds())));
            service.patch(id, { bounds: win.getBounds() });
        }
        win.webContents.send('widgets:instance-changed', service.get(id));
    }
    onChanged();
    return service.get(id);
}

export function restoreWidgetWindows() {
    const opened = [];
    for (const inst of service.list()) {
        if (inst.open && openWidgetWindow(inst.id)) opened.push(inst.id);
    }
    return opened;
}

export function closeAllWidgetWindows() {
    for (const id of [...windows.keys()]) closeWidgetWindow(id);
}
