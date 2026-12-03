/* Centralized path resolution: project layout in dev, resources in packaged app. */

import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export const PROJECT_ROOT = path.join(import.meta.dirname, '..', '..');

/* User data (settings, library, downloads) — always under appData/rukn */
export const App_Path = path.join(app.getPath('appData'), 'rukn');
export const USER_DATA_DIR = path.join(App_Path, 'data');

/* One-time migration: earlier builds kept user data in a differently named
 * folder next to this one. Move it (settings, library, downloads) so nothing
 * is lost. Runs once, only when the new folder does not exist yet. */
const LEGACY_DIR_NAME = ['alta', 'qwaa'].join('');
migrateLegacyDataDir(app.getPath('appData'));
export function migrateLegacyDataDir(appData, fsApi = fs) {
    const legacy = path.join(appData, LEGACY_DIR_NAME);
    const target = path.join(appData, 'rukn');
    try {
        if (!fsApi.existsSync(legacy) || fsApi.existsSync(target)) return 'none';
        try { fsApi.renameSync(legacy, target); return 'moved'; }
        catch { fsApi.cpSync(legacy, target, { recursive: true }); return 'copied'; }
    } catch { return 'failed'; }
}

export const LIBRARY_DIR = path.join(USER_DATA_DIR, 'library');
export const AUDIO_DOWNLOAD_DIR = path.join(USER_DATA_DIR, 'audio');
export const BOOKS_DIR = path.join(USER_DATA_DIR, 'books');
export const COURSES_DIR = path.join(USER_DATA_DIR, 'courses');
export const COURSES_DL_DIR = path.join(COURSES_DIR, 'downloads');
export const SETTINGS_FILE = path.join(USER_DATA_DIR, 'settings.json');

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
export const COURSES_AVATARS_DIR = path.join(resourceRoot, 'courses-avatars');
/* Rukn 1.1.11: bundled course folder covers (downloaded at build time,
 * see scripts/download-course-covers.mjs). */
export const COURSES_COVERS_DIR = path.join(resourceRoot, 'courses-covers');

/* Built renderer (dev fallback: Vite dev server) */
export const RENDERER_DIST = path.join(PROJECT_ROOT, 'dist', 'renderer');
export const RENDERER_DEV_URL = 'http://localhost:5173';

