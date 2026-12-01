/* Main window: created frameless, loads the React renderer through the
 * secure `altaqwaa://` protocol (fixes the ES-module/file:// white screen)
 * with a Vite dev-server fallback for development. */

import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, protocol, net, session } from 'electron';
import logger from '../core/logger.mjs';
import { RENDERER_DIST, RENDERER_DEV_URL, AUDIO_DOWNLOAD_DIR, BUNDLED_AUDIO_DIR, ICONS_DIR, USER_DATA_DIR, BOOKS_DIR, COURSES_AVATARS_DIR, COURSES_COVERS_DIR, COURSES_DL_DIR, RESOURCES_DIR } from '../core/paths.mjs';
import { registerSchemesAsPrivileged } from './protocol.mjs';

const MIME = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.jpg': 'image/jpeg',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.opus': 'audio/opus',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.pdf': 'application/pdf',
};

registerSchemesAsPrivileged();

let mainWindow = null;

/* Serve renderer dist + local audio under the altaqwaa:// scheme. */
function installProtocol() {
    protocol.handle('altaqwaa', (request) => {
        const url = new URL(request.url);
        const host = url.host;
        const pathname = decodeURIComponent(url.pathname);

        let file;
        if (host === 'app') {
            file = path.join(RENDERER_DIST, pathname === '/' ? 'index.html' : pathname);
            if (!pathname.includes('.')) file = path.join(RENDERER_DIST, pathname + '/index.html');
        } else if (host === 'audio') {
            file = path.join(AUDIO_DOWNLOAD_DIR, pathname);
        } else if (host === 'athan') {
            file = path.join(USER_DATA_DIR, 'athan', pathname);
        } else if (host === 'assets') {
            file = path.join(BUNDLED_AUDIO_DIR, pathname);
        } else if (host === 'books') {
            /* Rukn 1.1.8: user books + downloaded book PDFs/covers. */
            file = path.join(BOOKS_DIR, pathname);
        } else if (host === 'courses') {
            /* Rukn 1.1.10: bundled course-people avatars. */
            file = path.join(COURSES_AVATARS_DIR, pathname);
        } else if (host === 'courses-covers') {
            /* Rukn 1.1.11: bundled course folder covers (offline, always). */
            file = path.join(COURSES_COVERS_DIR, pathname);
        } else if (host === 'courses-dl') {
            /* Rukn 1.1.10: downloaded course episodes (offline playback). */
            file = path.join(COURSES_DL_DIR, pathname);
        } else if (host === 'mushaf-headers') {
            /* Rukn 1.1.19: real cropped KSU Ayat surah-header images
             * (resources/images/surah-headers/<surah>.png) — served as
             * <img> in the Madinah display, never drawn. The pathname is
             * one file name only; the '..' guard below blocks escapes. */
            file = path.join(RESOURCES_DIR, 'images', 'surah-headers', pathname);
        } else {
            return new Response('not found', { status: 404 });
        }

        const ext = path.extname(file).toLowerCase();
        const mime = MIME[ext] || 'application/octet-stream';
        if (!file.includes('..')) {
            return net.fetch(pathToFileURL(file).toString(), {
                headers: { 'content-type': mime },
            }).catch(() => new Response('not found', { status: 404 }));
        }
        return new Response('bad path', { status: 400 });
    });
    logger.info('altaqwaa:// protocol installed');
}

export function getMainWindow() {
    return mainWindow;
}

export function createMainWindow({ preloadPath, dark, canUseLocation }) {
    if (!mainWindow || mainWindow.isDestroyed()) {
        mainWindow = new BrowserWindow({
            width: 1100,
            height: 700,
            minWidth: 900,
            minHeight: 600,
            show: false,
            center: true,
            frame: false,
            title: 'رُكن',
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
        mainWindow.removeMenu();
        mainWindow.on('closed', () => { mainWindow = null; });

        /* Rukn 1.1.5: location is permission-gated. Geolocation is allowed
         * ONLY when the user granted it in Rukn's own dialog (stored in
         * settings) — otherwise Chromium never even shows its bare prompt,
         * and the prayer page falls back to manual city / coordinates.
         * Clipboard writes stay allowed so the copy buttons keep working. */
        const locationAllowed = () => (typeof canUseLocation === 'function' ? canUseLocation() : false);
        session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
            if (permission === 'geolocation') { callback(locationAllowed()); return; }
            callback(permission === 'clipboard-sanitized-write');
        });
        session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
            if (permission === 'geolocation') return locationAllowed();
            return permission === 'clipboard-sanitized-write';
        });
    }

    const useDevServer = process.env.ALTAQWAA_DEV === '1';
    const hasBuild = fs.existsSync(path.join(RENDERER_DIST, 'index.html'));
    if (useDevServer) {
        /* hot-reload dev mode — always prefer the Vite dev server so
         * renderer edits reflect instantly (npm run dev) */
        logger.info('Dev mode: loading Vite dev server');
        mainWindow.loadURL(RENDERER_DEV_URL);
    } else if (hasBuild) {
        mainWindow.loadURL('altaqwaa://app/index.html');
    } else {
        logger.warn('Renderer build missing, loading Vite dev server (npm run dev:renderer)');
        mainWindow.loadURL(RENDERER_DEV_URL);
    }
    return mainWindow;
}

export function initRendererProtocol() {
    installProtocol();
}
