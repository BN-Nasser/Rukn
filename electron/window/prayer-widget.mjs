/* Desktop prayer mini widget — a small standalone frameless window showing
 * the next prayer + live countdown (and today's times, compactly).
 * Rukn 1.1.5: openable from the Prayer tab, closable from the widget itself,
 * resizable, always on top, and its size/position are remembered in settings
 * (prayer_widget_bounds). It loads the same renderer at #/prayer-widget,
 * which renders without the app shell (see App.jsx). */

import { BrowserWindow } from 'electron';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { RENDERER_DIST, ICONS_DIR } from '../core/paths.mjs';

let widgetWindow = null;

export function getPrayerWidget() {
    return widgetWindow && !widgetWindow.isDestroyed() ? widgetWindow : null;
}

export function createPrayerWidget({ preloadPath, settings, dark }) {
    const existing = getPrayerWidget();
    if (existing) {
        existing.show();
        existing.focus();
        return existing;
    }
    const bounds = settings && settings.get ? settings.get().prayer_widget_bounds : null;
    const w = new BrowserWindow({
        width: (bounds && bounds.width) || 340,
        height: (bounds && bounds.height) || 240,
        x: bounds && Number.isFinite(bounds.x) ? bounds.x : undefined,
        y: bounds && Number.isFinite(bounds.y) ? bounds.y : undefined,
        minWidth: 280,
        minHeight: 190,
        show: false,
        frame: false,
        resizable: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        title: 'رُكن — الصلاة القادمة',
        icon: path.join(ICONS_DIR, 'icon.png'),
        backgroundColor: dark ? '#0c1117' : '#f6f4ee',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
            preload: preloadPath,
            backgroundThrottling: false,
        },
    });
    w.removeMenu();

    /* remember size/position (debounced — a drag fires many events) */
    let saveTimer = null;
    const scheduleSave = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            try {
                const b = w.getBounds();
                if (settings && settings.set) {
                    settings.set('prayer_widget_bounds', { x: b.x, y: b.y, width: b.width, height: b.height });
                }
            } catch (e) {
                logger.warn('widget bounds save failed', { error: e.message });
            }
        }, 400);
    };
    w.on('resize', scheduleSave);
    w.on('move', scheduleSave);
    w.on('closed', () => { widgetWindow = null; });

    const useDevServer = process.env.ALTAQWAA_DEV === '1';
    if (useDevServer) w.loadURL('http://localhost:5173/#/prayer-widget');
    else w.loadURL('altaqwaa://app/index.html#/prayer-widget');
    w.once('ready-to-show', () => w.show());
    widgetWindow = w;
    logger.info('prayer widget opened');
    return w;
}

export function closePrayerWidget() {
    const w = getPrayerWidget();
    if (w) w.close();
    return true;
}
