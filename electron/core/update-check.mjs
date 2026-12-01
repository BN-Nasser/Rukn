/* In-app update check — Rukn 1.1.13 (pure logic, no Electron imports).
 *
 * The code repo BN-Nasser/Rukn is PRIVATE, so its releases endpoint 404s
 * for anonymous callers. The public mirror BN-Nasser/Rukn-releases
 * (releases-only, same tags + assets) is the check endpoint instead:
 * no GitHub token is needed, ever. The API check and the asset download
 * URLs stay on that mirror (invisible to the user); the user-facing
 * releases page is the official website instead (Rukn 1.1.16 — the app
 * never shows a github.com link to the user any more). Verified live
 * 2026-11-30: latest is v1.1.12 with 5 assets (flatpak, AppImage, .exe,
 * .deb, .snap).
 *
 * Everything in this file is pure so plain `node --test` can cover it:
 * asset picking, install-method detection, check cadence, and the
 * never-nag rules (skip this version / remind later). The Electron
 * service (updates.service.mjs) only fetches + detects the real
 * environment and calls these helpers. */

import { compareVersions, parseRelease } from './versions.mjs';

/* Public releases mirror — the ONLY repo the updater ever talks to
 * (API check + asset downloads, both invisible to the user). */
export const PUBLIC_REPO = 'BN-Nasser/Rukn-releases';
export const UPDATE_API_URL = `https://api.github.com/repos/${PUBLIC_REPO}/releases/latest`;
/* Rukn 1.1.16: the user-facing releases page is the official website —
 * its download section links the latest release. The app never shows a
 * github.com link to the user any more; the API check above and the
 * asset download URLs stay on the public mirror (invisible). */
export const PUBLIC_RELEASES_URL = 'https://rukn-monasser.vercel.app/';

/* Background check cadence: at most once a day; a manual check in
 * Settings always runs. "Remind later" snoozes the banner for a day. */
export const BACKGROUND_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const REMIND_LATER_MS = 24 * 60 * 60 * 1000;

/* Install methods the app can be running from. 'unknown' means a
 * direct download (extracted build / dev run) or an undetectable
 * install. 'appimage' and 'deb' are first-class now (Rukn 1.1.16):
 * an AppImage copy must be updated by replacing its own file, and a
 * manually installed .deb by apt-installing the new .deb — neither
 * may ever be mistaken for the PPA install. */
export const INSTALL_METHODS = ['snap', 'flatpak', 'ppa', 'deb', 'appimage', 'unknown'];

/* Store / package-manager update commands — shown INSTEAD of a direct
 * download for Snap / PPA / Flatpak installs, so a stray .deb never
 * breaks a store-managed install. */
export const STORE_GUIDANCE = {
    snap: {
        label: 'متجر Snap',
        command: 'sudo snap refresh rukn',
        note: 'أنت مثبّت رُكن من متجر Snap — التحديث يأتي من المتجر نفسه، وليس بتحميل ملف.',
    },
    ppa: {
        label: 'مستودع APT (PPA)',
        command: 'sudo apt update && sudo apt install rukn',
        note: 'أنت مثبّت رُكن من مستودع PPA — حدّث من الطرفية بالأمر أعلاه، ولا تحمّل ملف .deb يدوياً.',
    },
    flatpak: {
        label: 'Flathub',
        command: 'flatpak update org.rukn.Rukn',
        note: 'أنت مثبّت رُكن من Flathub — التحديث يأتي من Flathub نفسه، وليس بتحميل ملف.',
    },
};

export function storeGuidanceFor(installMethod) {
    return STORE_GUIDANCE[installMethod] || null;
}

/* Rukn 1.1.16 — duplicate installs (MOHAMED 2026-12-01): his launcher
 * showed THREE Rukn icons because the same app was installed three
 * ways (Snap + PPA .deb + AppImage), and the old detection could not
 * tell WHICH copy was running:
 *  - this function called a copy "ppa" from the mere PRESENCE of the
 *    PPA .sources file — so the AppImage copy, running on a machine
 *    that also has the PPA installed, was told to update via apt
 *    (which updates the .deb copy, not the AppImage in front of the
 *    user).
 * The rule now is PER-COPY: the method is decided from THIS process
 * (its env + its own executable path), never from system-wide files
 * alone. A copy is 'ppa' only when it IS the PPA .deb (binary under
 * /opt/rukn/, debian/rules) AND the PPA source is configured; an
 * AppImage copy is 'appimage' whenever $APPIMAGE is set, whatever
 * else is installed on the machine. Without an execPath we cannot
 * tell a .deb copy from a direct one, so the answer is 'unknown' —
 * never guess 'ppa'. */
export const PPA_SOURCES = [
    '/etc/apt/sources.list.d/bn-nasser-ubuntu-apps-noble.sources',
    '/etc/apt/sources.list.d/bn-nasser-ubuntu-apps-resolute.sources',
];
/* Where each packaged copy lives on disk (process.execPath resolves
 * the /usr/bin/rukn symlink, so the running binary reports these). */
export const PPA_BINARY_PREFIX = '/opt/rukn/';
export const DEB_BINARY_PREFIX = '/opt/Rukn/';

/* Detect how THIS copy was installed. `env` is process.env, `exists`
 * is a (path) => boolean probe (fs.existsSync in main), `execPath`
 * is process.execPath, `currentAppImage` is process.env.APPIMAGE.
 * Pure + injectable so tests can cover every branch. */
export function detectInstallMethod({ platform = '', env = {}, exists = () => false, execPath = '', currentAppImage = '' } = {}) {
    if (env.SNAP || env.SNAP_NAME) return 'snap';
    if (env.FLATPAK_ID || exists('/.flatpak-info')) return 'flatpak';
    if (currentAppImage || env.APPIMAGE) return 'appimage';
    if (platform === 'linux') {
        const exe = String(execPath || '');
        if (exe.startsWith(PPA_BINARY_PREFIX)) {
            return PPA_SOURCES.some((p) => exists(p)) ? 'ppa' : 'deb';
        }
        if (exe.startsWith(DEB_BINARY_PREFIX)) return 'deb';
    }
    return 'unknown';
}

/* Which install methods are PRESENT on this machine (not just the
 * running copy) — used to warn when the same app is installed more
 * than once and to make sure an update never creates a parallel copy.
 * Pure + injectable; `exists` probes fixed paths only (no directory
 * scans — an AppImage file sitting elsewhere on disk cannot be found
 * this way, only the running one via $APPIMAGE). Returns
 * { current, methods } with methods sorted. */
export function detectInstalledCopies({ platform = '', env = {}, exists = () => false, execPath = '', currentAppImage = '' } = {}) {
    const methods = new Set();
    if (env.SNAP || env.SNAP_NAME || exists('/snap/rukn/current') || exists('/snap/bin/rukn')) methods.add('snap');
    if (env.FLATPAK_ID || exists('/.flatpak-info')) methods.add('flatpak');
    if (currentAppImage || env.APPIMAGE) methods.add('appimage');
    if (exists('/opt/rukn/rukn')) methods.add(PPA_SOURCES.some((p) => exists(p)) ? 'ppa' : 'deb');
    if (exists('/opt/Rukn/rukn')) methods.add('deb');
    const current = detectInstallMethod({ platform, env, exists, execPath, currentAppImage });
    if (current !== 'unknown') methods.add(current);
    return { current, methods: [...methods].sort() };
}

/* Asset kind from a release asset file name (case-insensitive). */
export function assetKind(name) {
    const n = String(name || '').toLowerCase();
    if (n.endsWith('.appimage')) return 'appimage';
    if (n.endsWith('.deb')) return 'deb';
    if (n.endsWith('.snap')) return 'snap';
    if (n.endsWith('.flatpak')) return 'flatpak';
    if (n.endsWith('.msi')) return 'msi';
    if (n.endsWith('.exe')) return 'exe';
    if (n.endsWith('.rpm')) return 'rpm';
    if (n.endsWith('.dmg')) return 'dmg';
    if (n.endsWith('.tar.gz')) return 'tarball';
    return null;
}

export function isPortableAsset(name) {
    return /portable/i.test(String(name || ''));
}

/* Only download links inside the public releases repo are ever trusted.
 * Anything else (including the private repo) is rejected. */
export function isPublicReleaseUrl(url) {
    try {
        const u = new URL(String(url || ''));
        return u.protocol === 'https:'
            && u.hostname === 'github.com'
            && u.pathname.startsWith(`/${PUBLIC_REPO}/releases/download/`);
    } catch (_) {
        return false;
    }
}

/* Normalize the `assets` array of a GitHub releases API payload into
 * [{ name, url, size, kind }] — drops anything untrusted or unusable. */
export function parseReleaseAssets(json) {
    if (!json || !Array.isArray(json.assets)) return [];
    const out = [];
    for (const a of json.assets) {
        if (!a || typeof a !== 'object') continue;
        const name = String(a.name || '');
        const url = String(a.browser_download_url || '');
        if (!name || !isPublicReleaseUrl(url)) continue;
        out.push({ name, url, size: Number(a.size) || 0, kind: assetKind(name) });
    }
    return out;
}

/* Pick the right asset for this machine.
 * - win32: NSIS installer .exe first, then .msi, then portable .exe.
 * - linux + snap/flatpak/ppa: NO direct asset — update via the store
 *   (see storeGuidanceFor); downloading would break that install.
 * - linux + appimage: the AppImage asset — the update replaces the
 *   running AppImage file in place (never a second file in
 *   Downloads; see buildLinuxUpdateScript).
 * - linux + deb: the .deb asset — `sudo apt install ./file` upgrades
 *   the same package in place.
 * - linux + unknown: AppImage first (runs without touching the system
 *   install), then .deb, then .tar.gz.
 * - darwin: .dmg (not shipped yet — returns null with a releases link).
 * Returns { asset, kind, viaStore, installMethod } — asset is null
 * when there is nothing safe to download for this machine. */
export function pickAssetForPlatform(assets, { platform = '', installMethod = 'unknown' } = {}) {
    const list = Array.isArray(assets) ? assets : [];
    const byKind = (kind, { portable = null } = {}) => list.find((a) => a.kind === kind
        && (portable === null || isPortableAsset(a.name) === portable));
    if (platform === 'win32') {
        const asset = byKind('exe', { portable: false }) || byKind('msi') || byKind('exe', { portable: true });
        return { asset: asset || null, kind: asset ? asset.kind : null, viaStore: false, installMethod };
    }
    if (platform === 'linux') {
        if (installMethod === 'snap' || installMethod === 'flatpak' || installMethod === 'ppa') {
            return { asset: null, kind: null, viaStore: true, installMethod };
        }
        if (installMethod === 'appimage') {
            const asset = byKind('appimage');
            return { asset: asset || null, kind: asset ? asset.kind : null, viaStore: false, installMethod };
        }
        if (installMethod === 'deb') {
            const asset = byKind('deb');
            return { asset: asset || null, kind: asset ? asset.kind : null, viaStore: false, installMethod };
        }
        const asset = byKind('appimage') || byKind('deb') || byKind('tarball');
        return { asset: asset || null, kind: asset ? asset.kind : null, viaStore: false, installMethod };
    }
    if (platform === 'darwin') {
        const asset = byKind('dmg');
        return { asset: asset || null, kind: asset ? asset.kind : null, viaStore: false, installMethod };
    }
    return { asset: null, kind: null, viaStore: false, installMethod };
}

/* Should the background check run now? True when never checked, when
 * the stored timestamp is invalid, or when the interval has elapsed. */
export function shouldCheckNow({ lastCheckIso = '', nowMs = Date.now(), intervalMs = BACKGROUND_CHECK_INTERVAL_MS } = {}) {
    const last = lastCheckIso ? Date.parse(String(lastCheckIso)) : NaN;
    if (!Number.isFinite(last)) return true;
    return (nowMs - last) >= intervalMs;
}

/* Never-nag rules: a skipped version never notifies again, and
 * "remind later" silences the banner until its timestamp passes. */
export function shouldNotify({ latestVersion = '', dismissedVersion = '', remindLaterUntilIso = '', nowMs = Date.now() } = {}) {
    if (latestVersion && dismissedVersion && String(latestVersion) === String(dismissedVersion)) return false;
    const until = remindLaterUntilIso ? Date.parse(String(remindLaterUntilIso)) : NaN;
    if (Number.isFinite(until) && nowMs < until) return false;
    return true;
}

/* Build the full check result from a raw releases API payload.
 * Returns null for drafts / malformed payloads. */
export function summarizeRelease(json, { currentVersion = '', platform = '', installMethod = 'unknown' } = {}) {
    const release = parseRelease(json);
    if (!release || !release.latestVersion) return null;
    const assets = parseReleaseAssets(json);
    const picked = pickAssetForPlatform(assets, { platform, installMethod });
    const updateAvailable = compareVersions(release.latestVersion, currentVersion) > 0;
    return {
        updateAvailable,
        currentVersion,
        latestVersion: release.latestVersion,
        /* Rukn 1.1.16: always the official website — never the GitHub
         * release URL from the API payload (the modal shows + opens it). */
        url: PUBLIC_RELEASES_URL,
        notes: release.notes || '',
        assets,
        download: picked.asset
            ? { name: picked.asset.name, url: picked.asset.url, size: picked.asset.size, kind: picked.kind }
            : null,
        viaStore: picked.viaStore,
        installMethod: picked.installMethod,
        storeGuidance: picked.viaStore ? storeGuidanceFor(picked.installMethod) : null,
    };
}

/* ------------------------------------------------------------------ */
/* Visible-terminal update (Rukn 1.1.13 — MOHAMED 2026-11-30 06:42).  */
/* The update NEVER runs silently in the background: the user sees    */
/* it happen step by step in a terminal window in front of them,     */
/* and the window stays open afterwards so they see the result.      */
/* Everything here is pure text building — the Electron service      */
/* only finds the terminal binary and spawns it.                     */
/* ------------------------------------------------------------------ */

/* Linux terminals, tried in this order (MOHAMED's order). */
export const LINUX_TERMINAL_CANDIDATES = ['gnome-terminal', 'konsole', 'xterm'];

/* First candidate present in `available` (array or Set of names). */
export function pickTerminal(available) {
    const set = available instanceof Set ? available : new Set(Array.isArray(available) ? available : []);
    for (const name of LINUX_TERMINAL_CANDIDATES) {
        if (set.has(name)) return name;
    }
    return null;
}

/* How to launch `terminal` so it runs `script` (bash) and stays open
 * afterwards — the script itself ends with a "press any key" pause,
 * so the window never vanishes before the user reads the result. */
export function terminalLaunchArgs(terminal, script) {
    if (terminal === 'gnome-terminal') return ['--', 'bash', '-c', script];
    if (terminal === 'konsole') return ['-e', 'bash', '-c', script];
    if (terminal === 'xterm') return ['-hold', '-e', 'bash', '-c', script];
    return null;
}

/* Single-quote a value for bash. */
export function shellQuote(value) {
    return `'${String(value || '').replace(/'/g, `'\\''`)}'`;
}

/* Single-quote a value for PowerShell. */
export function psQuote(value) {
    return `'${String(value || '').replace(/'/g, `''`)}'`;
}

const LINUX_PAUSE = [
    'echo ""',
    'if [ "$UPDATE_OK" = "0" ]; then echo "[نجاح] تم التحديث بنجاح — يمكنك إغلاق هذه النافذة."; else echo "[خطأ] فشل التحديث — انسخ رسالة الخطأ أعلاه وأرسلها للدعم."; fi',
    'echo ""',
    'read -n 1 -s -r -p "اضغط أي مفتاح لإغلاق هذه النافذة..."',
    'echo ""',
].join('\n');

/* Bash script for a Linux update, per install method. Returns
 * { steps, commands, script } — steps are short Arabic summaries
 * shown in the app BEFORE the terminal opens (confirm screen);
 * commands are the exact commands, shown beside them.
 * `currentAppImage` is the running AppImage file ($APPIMAGE) — the
 * update replaces THAT file in place (see the appimage branch). */
export function buildLinuxUpdateScript({ installMethod = 'unknown', download = null, currentAppImage = '' } = {}) {
    if (installMethod === 'snap') {
        const commands = ['sudo snap refresh rukn'];
        return {
            steps: ['تحديث رُكن من متجر Snap', 'قد يطلب النظام كلمة مرورك (sudo) — اكتبها في التيرمينال'],
            commands,
            script: [
                'echo "=== تحديث رُكن ==="',
                'echo "الخطوة 1: تحديث رُكن من متجر Snap"',
                'sudo snap refresh rukn; UPDATE_OK=$?',
                LINUX_PAUSE,
            ].join('\n'),
        };
    }
    if (installMethod === 'ppa') {
        const commands = ['sudo apt update && sudo apt install --only-upgrade rukn'];
        return {
            steps: ['تحديث قائمة الحزم ثم ترقية رُكن فقط من مستودع PPA', 'قد يطلب النظام كلمة مرورك (sudo) — اكتبها في التيرمينال'],
            commands,
            script: [
                'echo "=== تحديث رُكن ==="',
                'echo "الخطوة 1: تحديث قائمة الحزم من مستودع PPA"',
                'sudo apt update && sudo apt install --only-upgrade rukn; UPDATE_OK=$?',
                LINUX_PAUSE,
            ].join('\n'),
        };
    }
    if (installMethod === 'flatpak') {
        const commands = ['flatpak update org.rukn.Rukn'];
        return {
            steps: ['تحديث رُكن من Flathub'],
            commands,
            script: [
                'echo "=== تحديث رُكن ==="',
                'echo "الخطوة 1: تحديث رُكن من Flathub"',
                'flatpak update org.rukn.Rukn; UPDATE_OK=$?',
                LINUX_PAUSE,
            ].join('\n'),
        };
    }
    /* Direct install (or unknown): download the picked asset in the
     * terminal, then install it — all visible to the user. */
    if (!download || !isPublicReleaseUrl(download.url) || !download.name) {
        return { steps: [], commands: [], script: '' };
    }
    const name = String(download.name);
    const url = String(download.url);
    const dlCmd = `if command -v curl >/dev/null 2>&1; then curl -L --fail -o ${shellQuote(name)} ${shellQuote(url)}; else wget -O ${shellQuote(name)} ${shellQuote(url)}; fi`;
    if (download.kind === 'deb') {
        const commands = [dlCmd, `sudo apt install ./${name}`];
        return {
            steps: [`تحميل ${name} إلى مجلد التنزيلات`, 'تثبيت الحزمة (قد يطلب النظام كلمة مرورك)'],
            commands,
            script: [
                'echo "=== تحديث رُكن ==="',
                'cd "$HOME/Downloads"',
                'echo "الخطوة 1: تحميل أحدث نسخة"',
                `${dlCmd}; DL_OK=$?`,
                'if [ "$DL_OK" -eq 0 ]; then',
                '  echo "الخطوة 2: تثبيت الحزمة"',
                `  sudo apt install ./${name}; UPDATE_OK=$?`,
                'else',
                '  echo "[خطأ] فشل التحميل — تحقق من اتصالك بالإنترنت."',
                '  UPDATE_OK=1',
                'fi',
                LINUX_PAUSE,
            ].join('\n'),
        };
    }
    if (download.kind === 'appimage') {
        const current = String(currentAppImage || '').trim();
        if (current) {
            /* In-place update (Rukn 1.1.16 — duplicate installs): the
             * old script downloaded the new AppImage into ~/Downloads
             * and told the user to double-click it — the old file
             * stayed where it was, so the launcher ended up with TWO
             * Rukn icons (and AppImageLauncher made a second entry).
             * Now the new file is downloaded NEXT TO the running
             * AppImage as "<name>.new", made executable, then moved
             * OVER the current file — the SAME path the launcher
             * entry points at, so no second icon ever appears and no
             * old file is left behind. Replacing a running AppImage
             * file is safe on Linux (the running process keeps the
             * old inode). User data lives in ~/.config/altaqwaa and
             * is never touched by this script. */
            const dir = current.includes('/') ? current.slice(0, current.lastIndexOf('/')) : '.';
            const quotedDir = shellQuote(dir);
            const quotedCurrent = shellQuote(current);
            const tmpName = `${name}.new`;
            const dlHere = `if command -v curl >/dev/null 2>&1; then curl -L --fail -o ${shellQuote(tmpName)} ${shellQuote(url)}; else wget -O ${shellQuote(tmpName)} ${shellQuote(url)}; fi`;
            const commands = [dlHere, `chmod +x ./${tmpName}`, `mv ./${tmpName} ${quotedCurrent}`];
            return {
                steps: [
                    `تحميل ${name} بجانب النسخة الحالية`,
                    'استبدال ملف التطبيق نفسه في مكانه — نفس الأيقونة، وبياناتك كما هي',
                ],
                commands,
                script: [
                    'echo "=== تحديث رُكن ==="',
                    `cd ${quotedDir}`,
                    'echo "الخطوة 1: تحميل أحدث نسخة بجانب النسخة الحالية"',
                    `${dlHere}; DL_OK=$?`,
                    'if [ "$DL_OK" -eq 0 ]; then',
                    '  echo "الخطوة 2: استبدال ملف التطبيق في مكانه"',
                    `  chmod +x ./${tmpName} && mv ./${tmpName} ${quotedCurrent}; UPDATE_OK=$?`,
                    '  echo "تم التحديث في نفس المكان — أعد تشغيل رُكن من نفس الأيقونة."',
                    'else',
                    '  echo "[خطأ] فشل التحميل — تحقق من اتصالك بالإنترنت."',
                    '  UPDATE_OK=1',
                    'fi',
                    LINUX_PAUSE,
                ].join('\n'),
            };
        }
        /* No running AppImage path is known (extracted directory, dev
         * run, …): fall back to ~/Downloads — but say so plainly, and
         * tell the user to delete the old AppImage file after the new
         * one runs, so the launcher does not end up with two Rukn
         * icons. */
        const commands = [dlCmd, `chmod +x ./${name}`];
        return {
            steps: [`تحميل ${name} إلى مجلد التنزيلات`, 'جعله قابلاً للتشغيل — ثم شغّله بالنقر المزدوج، واحذف ملف AppImage القديم حتى لا تتكرر أيقونة رُكن'],
            commands,
            script: [
                'echo "=== تحديث رُكن ==="',
                'cd "$HOME/Downloads"',
                'echo "الخطوة 1: تحميل أحدث نسخة"',
                `${dlCmd}; DL_OK=$?`,
                'if [ "$DL_OK" -eq 0 ]; then',
                '  echo "الخطوة 2: جعل الملف قابلاً للتشغيل"',
                `  chmod +x ./${name}; UPDATE_OK=$?`,
                '  echo "الملف الجديد: $HOME/Downloads/' + name + ' — شغّله بالنقر المزدوج، ثم احذف ملف AppImage القديم."',
                'else',
                '  echo "[خطأ] فشل التحميل — تحقق من اتصالك بالإنترنت."',
                '  UPDATE_OK=1',
                'fi',
                LINUX_PAUSE,
            ].join('\n'),
        };
    }
    /* Other asset kinds (tarball, …): download only, user installs. */
    return {
        steps: [`تحميل ${name} إلى مجلد التنزيلات`],
        commands: [dlCmd],
        script: [
            'echo "=== تحديث رُكن ==="',
            'cd "$HOME/Downloads"',
            'echo "الخطوة 1: تحميل أحدث نسخة"',
            `${dlCmd}; UPDATE_OK=$?`,
            LINUX_PAUSE,
        ].join('\n'),
    };
}

/* PowerShell script for a Windows update: downloads the installer in
 * front of the user, runs it, and the window stays open afterwards
 * (-NoExit on launch + a final Read-Host). */
export function buildWindowsUpdateScript({ download = null } = {}) {
    if (!download || !isPublicReleaseUrl(download.url) || !download.name) {
        return { steps: [], commands: [], script: '' };
    }
    const name = String(download.name);
    const url = String(download.url);
    const commands = [
        `$url = ${psQuote(url)}`,
        `$out = "$env:USERPROFILE\\Downloads\\${name}"`,
        'Invoke-WebRequest -Uri $url -OutFile $out',
        'Start-Process -FilePath $out -Wait',
    ];
    return {
        steps: [`تحميل ${name} إلى مجلد التنزيلات`, 'تشغيل المثبّت أمامك — أكمل خطوات التثبيت في نافذته'],
        commands,
        script: [
            'Write-Host "=== تحديث رُكن ==="',
            'Write-Host "الخطوة 1: تحميل أحدث نسخة"',
            `$url = ${psQuote(url)}`,
            `$out = "$env:USERPROFILE\\Downloads\\${name}"`,
            'try {',
            '  Invoke-WebRequest -Uri $url -OutFile $out',
            '  Write-Host "[نجاح] اكتمل التحميل"',
            '  Write-Host "الخطوة 2: تشغيل المثبّت"',
            '  Start-Process -FilePath $out -Wait',
            '  Write-Host "[نجاح] اكتمل التثبيت بنجاح — يمكنك إغلاق هذه النافذة."',
            '} catch {',
            '  Write-Host ("[خطأ] فشل التحديث: " + $_.Exception.Message)',
            '}',
            'Read-Host "اضغط Enter لإغلاق هذه النافذة"',
        ].join('\n'),
    };
}

/* One plan for "what will happen" — the confirm screen in the app
 * shows steps + commands BEFORE any terminal opens. Returns
 * { platform, installMethod, terminal, steps, commands, script,
 *   fallbackUrl } — terminal is null when no terminal is available
 * (Linux) or the platform has no visible-terminal path, in which
 * case the UI must offer the direct-download fallback instead. */
export function buildVisibleUpdatePlan({ platform = '', installMethod = 'unknown', download = null, terminal = null, releasesUrl = PUBLIC_RELEASES_URL, currentAppImage = '' } = {}) {
    if (platform === 'linux') {
        const built = buildLinuxUpdateScript({ installMethod, download, currentAppImage });
        if (!built.script) return { platform, installMethod, terminal: null, steps: [], commands: [], script: '', fallbackUrl: releasesUrl };
        return { platform, installMethod, terminal, steps: built.steps, commands: built.commands, script: built.script, fallbackUrl: releasesUrl };
    }
    if (platform === 'win32') {
        const built = buildWindowsUpdateScript({ download });
        if (!built.script) return { platform, installMethod, terminal: null, steps: [], commands: [], script: '', fallbackUrl: releasesUrl };
        return { platform, installMethod, terminal: 'powershell', steps: built.steps, commands: built.commands, script: built.script, fallbackUrl: releasesUrl };
    }
    return { platform, installMethod, terminal: null, steps: [], commands: [], script: '', fallbackUrl: releasesUrl };
}
