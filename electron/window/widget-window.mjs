/* Desktop widget windows — Rukn 1.1.17 (many widgets).
 *
 * One small frameless always-on-top window per widget the user opened
 * from the Widget Studio (#/widgets). Windows, Ubuntu and Linux
 * generally: Windows 11 puts widgets in a board only (Win+W), never on
 * the desktop itself — these floating windows fill that gap; on Linux
 * they behave like KDE Plasmoids / GNOME desktop widgets (added from
 * the Studio, draggable, resizable, closable from the widget itself).
 * Each window loads the same renderer at #/widget/<type>/<template>
 * (shell-less, see App.jsx) with the user's saved customization.
 * Size follows the widget's configured size (s/m/l); size and position
 * are remembered per template in settings (widget_bounds_<templateId>).
 * The old single prayer widget (prayer-widget.mjs) keeps working
 * untouched — widget:open without a templateId still opens it. */

import { BrowserWindow } from 'electron';
import path from 'node:path';
import logger from '../core/logger.mjs';
import { RENDERER_DIST, ICONS_DIR } from '../core/paths.mjs';

const widgetWindows = new Map();

const SIZES = {
    s: { width: 300, height: 200, minWidth: 260, minHeight: 160 },
    m: { width: 360, height: 280, minWidth: 300, minHeight: 200 },
    l: { width: 430, height: 360, minWidth: 340, minHeight: 240 },
};

function sanitizeTemplateId(value) {
    const v = String(value || '').trim();
    return /^[a-z][a-z0-9-]{2,40}$/.test(v) ? v : 'prayer-next';
}

function sanitizeType(value) {
    const v = String(value || '').trim();
    return ['prayer', 'quran', 'khatmah', 'date', 'night'].includes(v) ? v : 'prayer';
}

export function getWidgetWindow(templateId) {
    const w = widgetWindows.get(sanitizeTemplateId(templateId));
    return w && !w.isDestroyed() ? w : null;
}

export function createWidgetWindow({ preloadPath, settings, dark, templateId, type }) {
    const id = sanitizeTemplateId(templateId);
    const t = sanitizeType(type);
    const existing = getWidgetWindow(id);
    if (existing) {
        existing.show();
        existing.focus();
        return existing;
    }
    const stored = settings && settings.get ? settings.get() : {};
    const cfg = stored.widgets && stored.widgets[id] ? stored.widgets[id] : {};
    const sizeKey = ['s', 'm', 'l'].includes(cfg.size) ? cfg.size : 'm';
    const size = SIZES[sizeKey];
    const boundsKey = `widget_bounds_${id}`;
    const bounds = stored[boundsKey] || null;
    const w = new BrowserWindow({
        width: (bounds && bounds.width) || size.width,
        height: (bounds && bounds.height) || size.height,
        x: bounds && Number.isFinite(bounds.x) ? bounds.x : undefined,
        y: bounds && Number.isFinite(bounds.y) ? bounds.y : undefined,
        minWidth: size.minWidth,
        minHeight: size.minHeight,
        show: false,
        frame: false,
        resizable: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        title: `رُكن — ويدجت`,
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

    let saveTimer = null;
    const scheduleSave = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            try {
                const b = w.getBounds();
                if (settings && settings.set) {
                    settings.set(boundsKey, { x: b.x, y: b.y, width: b.width, height: b.height });
                }
            } catch (e) {
                logger.warn('widget bounds save failed', { error: e.message });
            }
        }, 400);
    };
    w.on('resize', scheduleSave);
    w.on('move', scheduleSave);
    w.on('closed', () => { widgetWindows.delete(id); });

    const useDevServer = process.env.ALTAQWAA_DEV === '1';
    const hash = `#/widget/${t}/${id}`;
    if (useDevServer) w.loadURL(`http://localhost:5173/${hash}`);
    else w.loadURL('altaqwaa://app/index.html' + hash);
    w.once('ready-to-show', () => w.show());
    widgetWindows.set(id, w);
    logger.info('widget window opened', { template: id });
    return w;
}

/** Close the widget window that sent the IPC call (or the focused one). */
export function closeWidgetWindow(event) {
    try {
        if (event && event.sender) {
            const w = BrowserWindow.fromWebContents(event.sender);
            if (w && !w.isDestroyed() && widgetWindows.size > 0) {
                for (const win of widgetWindows.values()) {
                    if (win === w) { w.close(); return true; }
                }
            }
        }
    } catch (_) { /* fall through */ }
    for (const win of widgetWindows.values()) {
        if (win && !win.isDestroyed() && win.isFocused()) { win.close(); return true; }
    }
    const first = widgetWindows.values().next().value;
    if (first && !first.isDestroyed()) { first.close(); return true; }
    return false;
}

export function closeAllWidgetWindows() {
    for (const win of [...widgetWindows.values()]) {
        try { if (win && !win.isDestroyed()) win.close(); } catch (_) {}
    }
    widgetWindows.clear();
    return true;
}
