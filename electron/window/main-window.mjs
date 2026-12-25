/* Main window: created frameless, loads the React renderer through the
 * secure `rukn://` protocol (fixes the ES-module/file:// white screen)
 * with a Vite dev-server fallback for development. */

import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, protocol, net, session } from 'electron';
import logger from '../core/logger.mjs';
import { RENDERER_DIST, RENDERER_DEV_URL, AUDIO_DOWNLOAD_DIR, BUNDLED_AUDIO_DIR, ICONS_DIR, USER_DATA_DIR, IMAGES_DIR, QCF_PACK_DIR } from '../core/paths.mjs';
import { isQcfFontName } from '../services/qcf-pack-core.mjs';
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
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.opus': 'audio/ogg',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.m4v': 'video/mp4',
    '.flac': 'audio/flac',
    '.aac': 'audio/aac',
};

registerSchemesAsPrivileged();

let mainWindow = null;

/* Serve renderer dist + local audio under the rukn:// scheme. */
function installProtocol() {
    protocol.handle('rukn', (request) => {
        const url = new URL(request.url);
        const host = url.host;
        const pathname = decodeURIComponent(url.pathname);

        let file;
        if (host === 'app' && pathname.startsWith('/qcf-fonts/')) {
            /* Same-origin path for FontFace (cross-host rukn:// would
             * fail CORS); exact whitelist names only. */
            const name = pathname.slice('/qcf-fonts/'.length);
            if (!isQcfFontName(name)) return new Response('not found', { status: 404 });
            file = path.join(QCF_PACK_DIR, 'fonts', name);
        } else if (host === 'app') {
            file = path.join(RENDERER_DIST, pathname === '/' ? 'index.html' : pathname);
            if (!pathname.includes('.')) file = path.join(RENDERER_DIST, pathname + '/index.html');
        } else if (host === 'audio') {
            file = path.join(AUDIO_DOWNLOAD_DIR, pathname);
        } else if (host === 'athan') {
            file = path.join(USER_DATA_DIR, 'athan', pathname);
        } else if (host === 'images') {
            file = path.join(IMAGES_DIR, pathname);
        } else if (host === 'qcf-fonts') {
            /* User-downloaded QCF V2 fonts: exact whitelist names only
             * (p1..p604.woff2, sura_names.woff2), no traversal. */
            const name = pathname.replace(/^\//, '');
            if (!isQcfFontName(name)) return new Response('not found', { status: 404 });
            file = path.join(QCF_PACK_DIR, 'fonts', name);
        } else if (host === 'assets') {
            file = path.join(BUNDLED_AUDIO_DIR, pathname);
        } else if (host === 'local-media') {
            /* Downloaded course lectures: absolute path, media files only.
             * Windows arrives as /C:/... — strip the leading slash there. */
            file = /^\/[A-Za-z]:\//.test(pathname) ? pathname.slice(1) : pathname;
            if (!['.mp4', '.webm', '.mov', '.m4v', '.mp3', '.m4a', '.opus', '.ogg', '.wav', '.flac', '.aac']
                .includes(path.extname(file).toLowerCase())) {
                return new Response('not media', { status: 403 });
            }
        } else {
            return new Response('not found', { status: 404 });
        }

        const ext = path.extname(file).toLowerCase();
        const mime = MIME[ext] || 'application/octet-stream';
        if (host === 'local-media' ? fs.existsSync(file) : !file.includes('..')) {
            /* Byte-range support so the player can seek inside local /
             * downloaded audio (without it Chromium restarts at 0). */
            const range = request.headers.get('range');
            let stat = null;
            try { stat = fs.statSync(file); } catch (_) { /* handled below */ }
            if (range && stat && stat.isFile()) {
                const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
                if (match) {
                    const size = stat.size;
                    let start = match[1] === '' ? 0 : Number(match[1]);
                    let end = match[2] === '' ? size - 1 : Number(match[2]);
                    if (match[1] === '' && match[2] !== '') {
                        start = Math.max(0, size - Number(match[2]));
                        end = size - 1;
                    }
                    if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < size) {
                        end = Math.min(end, size - 1);
                        const stream = fs.createReadStream(file, { start, end });
                        return new Response(stream, {
                            status: 206,
                            headers: {
                                'content-type': mime,
                                'content-length': String(end - start + 1),
                                'content-range': `bytes ${start}-${end}/${size}`,
                                'accept-ranges': 'bytes',
                            },
                        });
                    }
                    return new Response('range not satisfiable', {
                        status: 416,
                        headers: { 'content-range': `bytes */${size}` },
                    });
                }
            }
            return net.fetch(pathToFileURL(file).toString(), {
                headers: { 'content-type': mime, 'accept-ranges': 'bytes' },
            }).catch(() => new Response('not found', { status: 404 }));
        }
        return new Response('bad path', { status: 400 });
    });
    logger.info('rukn:// protocol installed');
}

export function getMainWindow() {
    return mainWindow;
}

export function createMainWindow({ preloadPath, dark }) {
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

        /* Allow geolocation (GPS) for the prayer page + clipboard writes so
         * the copy buttons work in the sandboxed renderer. Local only. */
        session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
            callback(permission === 'geolocation' || permission === 'clipboard-sanitized-write');
        });
        session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'geolocation' || permission === 'clipboard-sanitized-write');

        /* Renderer-initiated downloads (ayah/day share PNGs, error
         * notebook export): save straight into Downloads/Rukn instead
         * of a native save dialog, which never appeared for blob
         * anchors and silently dropped the file. */
        session.defaultSession.on('will-download', (_event, item) => {
            try {
                const dir = path.join(app.getPath('downloads'), 'Rukn');
                fs.mkdirSync(dir, { recursive: true });
                const name = path.basename(item.getFilename() || 'rukn-download');
                item.setSavePath(path.join(dir, name));
                item.on('done', (_e, state) => logger.info('download done', { name, state }));
            } catch (e) { logger.warn('download save path failed', { error: e.message }); }
        });
    }

    const useDevServer = process.env.RUKN_DEV === '1';
    const hasBuild = fs.existsSync(path.join(RENDERER_DIST, 'index.html'));
    if (useDevServer) {
        /* hot-reload dev mode — always prefer the Vite dev server so
         * renderer edits reflect instantly (npm run dev) */
        logger.info('Dev mode: loading Vite dev server');
        mainWindow.loadURL(RENDERER_DEV_URL);
    } else if (hasBuild) {
        mainWindow.loadURL('rukn://app/index.html');
    } else {
        logger.warn('Renderer build missing, loading Vite dev server (npm run dev:renderer)');
        mainWindow.loadURL(RENDERER_DEV_URL);
    }
    return mainWindow;
}

export function initRendererProtocol() {
    installProtocol();
}
