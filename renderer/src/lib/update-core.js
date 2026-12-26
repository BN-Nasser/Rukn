/* In-app update core — pure logic shared by the desktop main process, the
 * Android (Capacitor) bridge and the update dialog. No platform imports, so
 * it runs in plain Node tests. The single source of truth for a release is
 * the official GitHub Releases feed of BN-Nasser/Rukn; every platform picks
 * its own asset out of the same release. */

export const UPDATE_REPO = 'BN-Nasser/Rukn';
export const RELEASES_URL = `https://github.com/${UPDATE_REPO}/releases/latest`;
export const RELEASES_API = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
export const RELEASES_LIST_API = `https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=15`;

/* Compare two semantic versions (optionally "v"- or "android-v"-prefixed,
 * with prerelease suffixes like 1.3.0-beta). Returns -1 | 0 | 1. */
export function compareVersions(a, b) {
    const parse = (v) => {
        const s = String(v || '').replace(/^(android-)?v/i, '').trim();
        const [num, pre] = s.split('+')[0].split('-');
        const nums = num.split('.').map((n) => {
            const x = parseInt(n, 10);
            return Number.isFinite(x) ? x : 0;
        });
        return { nums, pre: pre || null };
    };
    const pa = parse(a);
    const pb = parse(b);
    const len = Math.max(pa.nums.length, pb.nums.length);
    for (let i = 0; i < len; i++) {
        const x = pa.nums[i] || 0;
        const y = pb.nums[i] || 0;
        if (x !== y) return x < y ? -1 : 1;
    }
    if (pa.pre === pb.pre) return 0;
    if (!pa.pre) return 1;   /* 1.3.0 > 1.3.0-beta */
    if (!pb.pre) return -1;
    return pa.pre < pb.pre ? -1 : 1;
}

export function parseTag(tag) {
    return String(tag || '').replace(/^(android-)?v/i, '').trim();
}

/* Classify one release asset by file name. Kinds: 'nsis' (Windows setup),
 * 'portable' (Windows portable exe/zip), 'appimage', 'deb', 'snap',
 * 'flatpak', 'apk', 'other'. */
export function assetKind(name) {
    const n = String(name || '').toLowerCase();
    if (n.endsWith('.apk')) return 'apk';
    if (n.endsWith('.appimage')) return 'appimage';
    if (n.endsWith('.deb')) return 'deb';
    if (n.endsWith('.snap')) return 'snap';
    if (n.endsWith('.flatpak')) return 'flatpak';
    if (n.endsWith('.exe')) return /setup/.test(n) ? 'nsis' : 'portable';
    if (n.endsWith('.zip') && /portable/.test(n)) return 'portable';
    return 'other';
}

export function normalizeAssets(json) {
    const list = Array.isArray(json && json.assets) ? json.assets : [];
    return list
        .filter((a) => a && a.name && a.browser_download_url)
        .map((a) => ({
            name: String(a.name),
            kind: assetKind(a.name),
            size: Number(a.size) || 0,
            url: String(a.browser_download_url),
            digest: typeof a.digest === 'string' ? a.digest : '',
        }));
}

/* Normalize a GitHub releases API payload. Returns null for drafts or
 * malformed payloads. */
export function parseRelease(json, { notesLimit = 4000 } = {}) {
    if (!json || typeof json !== 'object') return null;
    const latestVersion = parseTag(json.tag_name);
    if (!latestVersion || json.draft === true) return null;
    return {
        latestVersion,
        tag: String(json.tag_name || ''),
        url: json.html_url || RELEASES_URL,
        notes: String(json.body || '').slice(0, notesLimit),
        publishedAt: json.published_at || '',
        assets: normalizeAssets(json),
    };
}

/* From a releases list, pick the newest release that can serve this
 * platform: Android needs an .apk asset, desktop accepts the unified v*
 * release. A newer release without the platform asset still wins over an
 * older one only when `requireAsset` is false, so the dialog can honestly
 * say the package is not attached yet instead of hiding the update. */
export function pickRelease(releases, { platform = 'desktop' } = {}) {
    const list = (Array.isArray(releases) ? releases : [])
        .map((r) => parseRelease(r))
        .filter(Boolean)
        .filter((r) => !/beta|alpha|rc/i.test(r.tag));
    if (!list.length) return null;
    const sorted = [...list].sort((x, y) => compareVersions(y.latestVersion, x.latestVersion));
    if (platform === 'android') {
        return sorted.find((r) => r.assets.some((a) => a.kind === 'apk')) || sorted[0];
    }
    return sorted[0];
}

/* Ordered asset preferences per install kind. The first kind present in the
 * release is the primary download; the rest become alternatives the user
 * can switch to inside the dialog (e.g. Linux AppImage vs .deb). */
const KIND_PREFS = {
    nsis: ['nsis', 'portable'],
    portable: ['portable', 'nsis'],
    appimage: ['appimage', 'deb'],
    deb: ['deb', 'appimage'],
    linux: ['appimage', 'deb', 'flatpak'],
    snap: [],            /* Snap refreshes itself — never fake an install */
    flatpak: ['flatpak'],
    apk: ['apk'],
    ios: [],             /* App Store only */
};

export function pickAssets(assets, installKind) {
    const prefs = KIND_PREFS[installKind] || [];
    const out = [];
    for (const kind of prefs) {
        const hit = (assets || []).find((a) => a.kind === kind);
        if (hit) out.push(hit);
    }
    return out;
}

/* Detect how this copy was installed so the updater offers the right
 * package. `env` is process.env on desktop; mobile passes its platform. */
export function detectInstallKind({ platform = '', env = {}, mobile = false } = {}) {
    if (mobile === 'android') return 'apk';
    if (mobile === 'ios') return 'ios';
    if (platform === 'win32') return env.PORTABLE_EXECUTABLE_DIR ? 'portable' : 'nsis';
    if (platform === 'linux') {
        if (env.SNAP || env.SNAP_NAME) return 'snap';
        if (env.APPIMAGE) return 'appimage';
        if (env.FLATPAK_ID) return 'flatpak';
        return 'linux';
    }
    if (platform === 'darwin') return 'ios';
    return 'linux';
}

export const CHECK_INTERVALS = [6, 24, 168]; /* hours: 6h, daily, weekly */

export function normalizeIntervalHours(v) {
    const n = Number(v);
    return CHECK_INTERVALS.includes(n) ? n : 24;
}

/* Should an automatic check run now? Manual checks always run. Automatic
 * checks respect the toggle, the configured interval and stay silent
 * offline (the caller checks connectivity / failure is swallowed). */
export function shouldCheck({ enabled = true, lastCheck = '', intervalHours = 24, now = Date.now(), force = false } = {}) {
    if (force) return true;
    if (!enabled) return false;
    const last = lastCheck ? new Date(lastCheck).getTime() : 0;
    if (!Number.isFinite(last) || last <= 0) return true;
    return now - last >= normalizeIntervalHours(intervalHours) * 3600 * 1000;
}

/* Is this version suppressed right now (skipped by the user, or "remind me
 * later" still in the future)? A manual check overrides both. */
export function isSuppressed({ version = '', dismissedVersion = '', remindAfter = '', now = Date.now() } = {}) {
    if (version && dismissedVersion && compareVersions(version, dismissedVersion) <= 0) return true;
    const until = remindAfter ? new Date(remindAfter).getTime() : 0;
    return Number.isFinite(until) && until > now;
}

export function remindAfterIso(now = Date.now(), hours = 24) {
    return new Date(now + hours * 3600 * 1000).toISOString();
}

/* Update dialog state machine. Illegal transitions are ignored so a late
 * progress event can never resurrect a cancelled download. */
export const UPDATE_STATES = ['idle', 'checking', 'available', 'downloading', 'downloaded', 'installing', 'error', 'up-to-date'];
const TRANSITIONS = {
    idle: ['checking', 'available', 'up-to-date', 'error'],
    checking: ['available', 'up-to-date', 'error', 'idle'],
    available: ['downloading', 'checking', 'idle', 'error', 'installing'],
    downloading: ['downloaded', 'available', 'error'],
    downloaded: ['installing', 'available', 'idle'],
    installing: ['idle', 'error', 'downloaded'],
    error: ['checking', 'available', 'downloading', 'idle'],
    'up-to-date': ['checking', 'idle', 'available'],
};

export function nextUpdateState(current, next) {
    if (!UPDATE_STATES.includes(next)) return current;
    if (current === next) return current;
    return (TRANSITIONS[current] || []).includes(next) ? next : current;
}

export function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '';
    if (n < 1024) return `${n} B`;
    const units = ['KB', 'MB', 'GB'];
    let v = n / 1024;
    let i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/* Short, clean release-notes summary for the dialog: strip markdown noise,
 * drop boilerplate lines, keep the first meaningful lines. */
export function notesSummary(notes, maxLines = 5) {
    return String(notes || '')
        .split('\n')
        .map((line) => line
            .replace(/^#+\s*/, '')
            .replace(/^\s*[-*]\s*/, '• ')
            .replace(/\*\*([^*]+)\*\*/g, '$1')
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/https?:\/\/\S+/g, '')
            .trim())
        .filter((line) => line && !/^full changelog/i.test(line) && !/^what'?s changed/i.test(line))
        .slice(0, maxLines);
}

/* Deep links that open the update screen: notification taps and home-screen
 * widgets use rukn://update (native) or the in-app hash route /?update=1. */
export function parseUpdateDeepLink(url) {
    const s = String(url || '');
    if (/^rukn:\/\/update\b/i.test(s)) return true;
    if (/[?&#]update=1\b/.test(s)) return true;
    return false;
}

export function routeForDeepLink(url) {
    const s = String(url || '');
    const m = s.match(/^rukn:\/\/([a-z-]+)/i);
    if (!m) return null;
    const host = m[1].toLowerCase();
    const routes = {
        update: '/?update=1',
        prayer: '/prayer',
        adhkar: '/adhkar',
        khatmah: '/khatmah',
        wird: '/wird',
        quran: '/quran',
        recitation: '/recitation',
        home: '/',
    };
    return routes[host] || null;
}
