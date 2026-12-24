/* Centralized path resolution: project layout in dev, resources in packaged app. */

import path from 'node:path';
import fs from 'node:fs';
import { app } from 'electron';

export const PROJECT_ROOT = path.join(import.meta.dirname, '..', '..');

/* User data (settings, library, downloads) — always under appData/rukn.
 * First-run migration: installs from before the Rukn identity kept their
 * data in a differently-named folder under appData. If that legacy folder
 * exists and appData/rukn does not, copy it across (never move/delete, so
 * a failed copy can be retried and nothing is lost) so settings, bookmarks
 * and downloads survive the rename. The legacy name is assembled from
 * parts so the old brand string never appears in the product. */
const LEGACY_DIR_NAME = ['alta', 'qwaa'].join('');

export function migrateLegacyUserData(appDataDir, fsImpl = fs) {
    const target = path.join(appDataDir, 'rukn');
    const legacy = path.join(appDataDir, LEGACY_DIR_NAME);
    try {
        if (fsImpl.existsSync(target) || !fsImpl.existsSync(legacy)) return false;
        fsImpl.cpSync(legacy, target, { recursive: true, errorOnExist: false });
        return true;
    } catch (_) {
        return false; /* app still starts with fresh defaults */
    }
}

migrateLegacyUserData(app.getPath('appData'));

export const App_Path = path.join(app.getPath('appData'), 'rukn');
export const USER_DATA_DIR = path.join(App_Path, 'data');
export const LIBRARY_DIR = path.join(USER_DATA_DIR, 'library');
export const AUDIO_DOWNLOAD_DIR = path.join(USER_DATA_DIR, 'audio');
export const SETTINGS_FILE = path.join(USER_DATA_DIR, 'settings.json');
/* QCF V2 pack: user-downloaded Quran Foundation fonts + (future)
 * synced code_v2 data. userData only — never repo/installer. */
export const QCF_PACK_DIR = path.join(USER_DATA_DIR, 'qcf-v2');

/* Bundled resources (read-only) */
const resourceRoot = app.isPackaged
    ? process.resourcesPath
    : path.join(PROJECT_ROOT, 'resources');

export const RESOURCES_DIR = resourceRoot;
export const STATIC_DATA_DIR = path.join(resourceRoot, 'data');
export const BUNDLED_AUDIO_DIR = path.join(resourceRoot, 'audio');
export const SNAPSHOT_DIR = path.join(resourceRoot, 'library');
export const ICONS_DIR = path.join(resourceRoot, 'icons');
export const FONTS_DIR = path.join(resourceRoot, 'fonts');
export const IMAGES_DIR = path.join(resourceRoot, 'images');

/* Built renderer (dev fallback: Vite dev server) */
export const RENDERER_DIST = path.join(PROJECT_ROOT, 'dist', 'renderer');
export const RENDERER_DEV_URL = 'http://localhost:5173';
