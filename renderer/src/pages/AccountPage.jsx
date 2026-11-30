// Rukn 1.1.4 — Account / Sign-in page (#/account).
// Arabic, gold, theme-aware (all 8 themes via CSS vars only).
// Free, $0, built from zero: GitHub (private Gist, default) or Supabase
// free tier (email/password + Google). No account is needed to use Rukn —
// sync is optional; signed-out = today's offline behaviour, unchanged.
// Nothing here creates an account for the user or spends money: the user
// signs in with THEIR OWN GitHub / email account, on the provider's own
// pages/flows. Tokens are stored on-device only (localStorage).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    User, LogIn, LogOut, RefreshCw, ShieldCheck, CloudOff,
    Mail, CheckCircle2, AlertTriangle, Trash2,
    BookOpenCheck, Settings2, Hand, Bookmark, Hash, Wifi, WifiOff, KeyRound,
    EyeOff, PlayCircle,
} from 'lucide-react';
import { useSettings, useToasts, useNetwork } from '../lib/hooks';
import * as bridge from '../lib/bridge';
import { loadState, saveState } from '../lib/khatmah';
import {
    buildSnapshot,
    createGitHubAdapter, createSupabaseAdapter, isValidSnapshot,
    SyncEngine, isQueueOverCap, startLiveSync, getLiveSync, disposeLiveSync,
    CONFLICT_SECTION_LABELS,
} from '../lib/sync';
import {
    loadProfile, saveProfile, clearProfile, loadSyncConfig, saveSyncConfig,
    getDeviceId, loadSettingsTimestamps, validateEmail, validatePassword,
    loadLiveSyncPrefs, saveLiveSyncPrefs, loadSyncQueue, saveSyncQueue,
    loadLastConflict, saveLastConflict,
    loadSyncStatus, saveSyncStatus, pendingSyncCount, validateClientId,
} from '../lib/account';
import { loadKhatmahUpdatedAt } from '../lib/khatmah';
import { loadAdhkarDone, applyAdhkarDone } from '../lib/adhkar-done';

// Brand icons are NOT in lucide-react any more — inline SVG (same Github path as AboutPage).
function GithubIcon({ size = 16 }) {
    return (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.26 5.66.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.67.8.55A11.52 11.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" /></svg>);
}
function GoogleIcon({ size = 16 }) {
    return (<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden><path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81Z"/><path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.27 14.28A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.28v-3.1H1.29a12 12 0 0 0 0 10.76l3.98-3.1Z"/><path fill="#EA4335" d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.44-3.44A11.98 11.98 0 0 0 12 0 12 12 0 0 0 1.29 6.82l3.98 3.1C6.22 6.88 8.87 4.77 12 4.77Z"/></svg>);
}
const WHAT_SYNCS = [
    { icon: BookOpenCheck, label: 'الختمة والورد الحالي', desc: 'خطتك، صفحتك الحالية، streak، والأوراد المكتملة' },
    { icon: Settings2, label: 'الإعدادات والسمة', desc: 'السمة الذهبية وطريقة القراءة والخطوط ومواقيت الصلاة' },
    { icon: Hand, label: 'الأذكار والتسبيح', desc: 'الأذكار المكتملة اليوم وعدّاد التسبيح' },
    { icon: Bookmark, label: 'العلامات المرجعية', desc: 'علامات المكتبة — تظهر على كل أجهزتك' },
    /* Rukn 1.1.13: new coverage — hidden items and watched episodes. */
    { icon: EyeOff, label: 'العناصر المخفية', desc: 'ما أخفيته (كتاب، دورة، ذكر) يبقى مخفياً على كل أجهزتك' },
    { icon: PlayCircle, label: 'تقدّم الدورات', desc: 'الحلقات التي شاهدتها — تُعلَّم كمُشاهَدة على كل أجهزتك' },
];

function avatarLetter(user) {
    const n = (user && (user.name || user.email || user.login || '?')) || '?';
    return String(n).trim().charAt(0) || '?';
}

export default function AccountPage() {
    const { settings, setSetting } = useSettings();
    const { toast } = useToasts();
    const online = useNetwork();
    const [profile, setProfile] = useState(() => loadProfile());
    const [config, setConfig] = useState(() => loadSyncConfig());
    const [status, setStatus] = useState(() => loadSyncStatus().status);
    const [lastSyncAt, setLastSyncAt] = useState(() => loadSyncStatus().lastSyncAt || loadProfile().lastSyncAt || 0);
    const [lastError, setLastError] = useState(() => loadSyncStatus().lastError || '');
    const [needsReauth, setNeedsReauth] = useState(() => loadSyncStatus().needsReauth);
    const [pending, setPending] = useState(() => pendingSyncCount());
    const [queueOverCap, setQueueOverCap] = useState(() => isQueueOverCap(loadSyncQueue()));
    const [busy, setBusy] = useState(false);
    // Rukn 1.1.13 — live sync status (driven by the shared LiveSyncManager).
    const [livePrefs, setLivePrefs] = useState(() => loadLiveSyncPrefs());
    const [conflict, setConflict] = useState(() => loadLastConflict());
    const [nextSyncAt, setNextSyncAt] = useState(0);
    const [autoPending, setAutoPending] = useState(false);
    const [tab, setTab] = useState('github');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [pat, setPat] = useState('');
    const [deviceCode, setDeviceCode] = useState(null);
    const [showSetup, setShowSetup] = useState(false);
    const [setup, setSetup] = useState({ githubClientId: config.githubClientId, supabaseUrl: config.supabaseUrl, supabaseAnonKey: config.supabaseAnonKey });

    const deviceId = useMemo(() => getDeviceId(), []);
    const signedIn = Boolean(profile && profile.user);
    const configured = config.provider === 'supabase'
        ? Boolean(config.supabaseUrl && config.supabaseAnonKey)
        : Boolean(config.githubClientId || profile.token);

    // Rukn 1.1.13 — live sync: ONE shared LiveSyncManager for the whole app
    // session (started here when signed in; it keeps running when the user
    // navigates away). Refs keep the manager's callbacks fresh without
    // rebuilding it on every render; the queue now persists in localStorage
    // (loadSyncQueue/saveSyncQueue) instead of the old no-op queue.
    const settingsRef = useRef(settings); settingsRef.current = settings;
    const profileRef = useRef(profile); profileRef.current = profile;
    const configRef = useRef(config); configRef.current = config;
    const onlineRef = useRef(online); onlineRef.current = online;
    const bookmarksRef = useRef([]);
    const applyRemoteRef = useRef(null);
    const makeAdapterRef = useRef(null);

    // Build a local snapshot from the real stores (khatmah + settings + bookmarks).
    // Synchronous — the engine calls it inside syncNow; bookmarks come from a
    // cache refreshed on mount and after every remote apply.
    // Build a local snapshot from the real stores.
    // Rukn 1.1.13: 1.1.4 hardcoded adhkar completedIds to [] (nothing ever
    // filled them) and never collected hidden items or course progress at
    // all. All three are real now — see lib/adhkar-done.js + snapshot §hidden/§courses.
    const collectLocal = async () => {
        const khatmah = loadState();
        let bookmarkIds = [];
        try { bookmarkIds = (await bridge.bookmarks.get()) || []; } catch (_) {}
        let hidden = {};
        try { hidden = (await bridge.hidden.get()) || {}; } catch (_) {}
        let watched = {};
        try { const p = (await bridge.courses.progressGet()) || {}; watched = (p && p.watched) || {}; } catch (_) {}
        const adhkarDone = loadAdhkarDone();
        return buildSnapshot({
            khatmah: { ...khatmah, updatedAt: loadKhatmahUpdatedAt() || Date.now() },
            settings: settings || {},
            settingsUpdatedAt: loadSettingsTimestamps(),
            bookmarkIds,
            adhkar: { date: adhkarDone.date, completedIds: adhkarDone.ids, updatedAt: adhkarDone.updatedAt || Date.now() },
            tasbih: { stats: settings ? settings.tasbih_stats : null, custom: settings ? settings.custom_tasbih : [] },
            hidden,
            courses: { watched },
        }, deviceId);
    };

    const applyRemote = async (merged) => {
        if (!isValidSnapshot(merged)) return;
        try {
            saveState({ plan: merged.khatmah.plan, groups: merged.khatmah.groups, activeGroupId: merged.khatmah.activeGroupId });
        } catch (_) {}
        if (merged.settings && merged.settings.values) {
            for (const [k, v] of Object.entries(merged.settings.values)) {
                try { await setSetting(k, v); } catch (_) {}
            }
        }
        // Bookmarks: union — only add ids missing locally (never remove in v1).
        try {
            const mine = (await bridge.bookmarks.get()) || [];
            const missing = (merged.bookmarks.ids || []).filter((id) => !mine.includes(id));
            for (const id of missing.slice(0, 200)) { try { await bridge.bookmarks.toggle(id); } catch (_) {} }
            bookmarksRef.current = (await bridge.bookmarks.get()) || mine;
        } catch (_) {}
        // Adhkar completed today: union — only add ids missing locally.
        try { applyAdhkarDone(merged.adhkar || {}, undefined); } catch (_) {}
        // Hidden items (1.1.13): union — hide what the other device hid.
        // Never unhide from a sync (no tombstones in v1): unhiding is a
        // deliberate local action in the «مخفية» view.
        try {
            const mine = (await bridge.hidden.get()) || {};
            const scopes = (merged.hidden && merged.hidden.scopes) || {};
            for (const [scope, keys] of Object.entries(scopes)) {
                const localKeys = Array.isArray(mine[scope]) ? mine[scope] : [];
                for (const key of (keys || []).filter((k) => !localKeys.includes(k)).slice(0, 500)) {
                    try { await bridge.hidden.hide(scope, key); } catch (_) {}
                }
            }
        } catch (_) {}
        // Watched episodes (1.1.13): mark watched what the other device watched.
        try {
            const local = (await bridge.courses.progressGet()) || {};
            const localWatched = (local && local.watched) || {};
            for (const key of Object.keys((merged.courses && merged.courses.watched) || {})) {
                if (!localWatched[key]) { try { await bridge.courses.progressSet(key, true); } catch (_) {} }
            }
        } catch (_) {}
    };
    applyRemoteRef.current = applyRemote;

    const makeAdapter = () => {
        const cfg = configRef.current;
        const prof = profileRef.current;
        if (cfg.provider === 'supabase') {
            return createSupabaseAdapter({
                url: cfg.supabaseUrl, anonKey: cfg.supabaseAnonKey,
                accessToken: prof.token, userId: prof.user ? prof.user.id : '',
            });
        }
        return createGitHubAdapter({ token: prof.token, clientId: cfg.githubClientId });
    };
    makeAdapterRef.current = makeAdapter;

    // Keep the bookmark cache warm for the snapshot builder.
    useEffect(() => {
        let alive = true;
        bridge.bookmarks.get().then((b) => { if (alive) bookmarksRef.current = Array.isArray(b) ? b : []; }).catch(() => {});
        return () => { alive = false; };
    }, []);

    // Start / stop the live-sync manager with the sign-in state.
    // NOTE (1.1.13): the manager starts here, so live sync runs from the
    // first visit to the Account page onward in this app session. For it to
    // run from launch without visiting this page, App.jsx needs one line:
    // startLiveSync({ engine: <same engine as below> }) — left to the
    // parent, because App.jsx is outside this item's file scope.
    useEffect(() => {
        if (!signedIn) {
            disposeLiveSync();
            setStatus('signed-out'); setPending(0); setBusy(false);
            setConflict(loadLastConflict()); setNextSyncAt(0); setAutoPending(false);
            return;
        }
        const prefs = loadLiveSyncPrefs();
        setLivePrefs(prefs);
        const manager = startLiveSync({
            replace: true,
            engine: new SyncEngine({
                adapter: makeAdapterRef.current(),
                adapterFactory: () => makeAdapterRef.current(),
                deviceId,
                getLocalSnapshot: () => collectLocal(),
                applySnapshot: (m) => {
                    try {
                        const r = applyRemoteRef.current && applyRemoteRef.current(m);
                        if (r && typeof r.catch === 'function') r.catch(() => {});
                    } catch (_) {}
                },
                isOnline: () => onlineRef.current !== false,
                loadQueue: () => loadSyncQueue(),
                saveQueue: (q) => saveSyncQueue(q),
            }),
            debounceMs: prefs.debounceMs,
            intervalMs: prefs.intervalMs,
            enabled: prefs.enabled,
        });
        const applyStatus = (s) => {
            setStatus(s.status);
            setLastSyncAt(s.lastSyncAt || 0);
            setLastError(s.lastError || '');
            setNeedsReauth(Boolean(s.needsReauth));
            setPending(s.pendingCount || 0);
            setQueueOverCap(isQueueOverCap(loadSyncQueue()));
            saveSyncStatus({ status: s.status, lastSyncAt: s.lastSyncAt || 0, lastError: s.lastError || '', needsReauth: Boolean(s.needsReauth), pendingCount: s.pendingCount || 0 });
            setBusy(s.status === 'syncing');
            setNextSyncAt(s.nextSyncAt || 0);
            setAutoPending(Boolean(s.autoSyncPending));
            if (s.lastConflict) { saveLastConflict(s.lastConflict); setConflict(s.lastConflict); }
            if (s.lastSyncAt && s.lastSyncAt !== (profileRef.current.lastSyncAt || 0)) {
                const next = { ...profileRef.current, lastSyncAt: s.lastSyncAt };
                saveProfile(next); setProfile(next);
            }
        };
        const off = manager.onChange(applyStatus);
        applyStatus(manager.getStatus());
        return () => { off(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [signedIn]);

    // Manual sync / retry — goes through the shared manager (the entry
    // point the tray/background mode also calls). Works even when
    // automatic sync is toggled off: an explicit call is explicit.
    const syncNow = async () => {
        if (!signedIn) { toast('سجّل دخولك أولاً للمزامنة', 'err'); return; }
        const manager = getLiveSync();
        if (!manager) { toast('المزامنة غير مهيأة بعد — أعد فتح صفحة الحساب', 'err'); return; }
        if (online === false) { setStatus('offline'); toast('لا يوجد اتصال — ستتم المزامنة عند الاتصال', 'info'); return; }
        const merged = await manager.syncNow();
        const s = manager.getStatus();
        if (merged) toast('تمت المزامنة بنجاح');
        else if (s.status === 'error') toast(s.lastError || 'تعذرت المزامنة', 'err');
    };

    const toggleLiveSync = (enabled) => {
        const next = saveLiveSyncPrefs({ ...livePrefs, enabled });
        setLivePrefs(next);
        const manager = getLiveSync();
        if (manager) manager.setEnabled(enabled);
        toast(enabled ? 'المزامنة التلقائية مفعّلة' : 'المزامنة التلقائية متوقفة — يمكنك المزامنة يدوياً بزر «زامن الآن»');
    };

    const dismissConflict = () => {
        saveLastConflict(null);
        setConflict(null);
    };

    const saveSetup = () => {
        // Rukn 1.1.13: catch a pasted token/secret early — the Client ID
        // is public and starts with Ov23; a token must never go here.
        if (config.provider === 'github' && setup.githubClientId.trim()) {
            const check = validateClientId(setup.githubClientId.trim());
            if (!check.ok) { toast(check.error, 'err'); return; }
        }
        const next = { provider: config.provider, githubClientId: setup.githubClientId.trim(), supabaseUrl: setup.supabaseUrl.trim(), supabaseAnonKey: setup.supabaseAnonKey.trim() };
        saveSyncConfig(next); setConfig(next); setShowSetup(false);
        toast('تم حفظ إعدادات المزامنة على هذا الجهاز فقط');
    };

    const signInGithubPat = async () => {
        const token = pat.trim();
        if (token.length < 20) { toast('الصق رمز GitHub (PAT) كاملاً — يبدأ بـ ghp_ أو github_pat_', 'err'); return; }
        setBusy(true);
        try {
            const adapter = createGitHubAdapter({ token });
            const user = await adapter.getUser();
            const next = { provider: 'github', user, token, createdAt: Date.now(), lastSyncAt: 0 };
            saveProfile(next); setProfile(next); setPat('');
            toast(`أهلاً ${user.name || user.login} — تم تسجيل الدخول عبر GitHub`);
        } catch (e) {
            toast(e && e.status === 401 ? 'الرمز غير صحيح أو منتهي — أنشئ رمزاً جديداً بصلاحية gist فقط' : 'تعذر تسجيل الدخول عبر GitHub — تحقق من الاتصال', 'err');
        } finally { setBusy(false); }
    };

    const signInGithubDevice = async () => {
        if (!config.githubClientId) { setShowSetup(true); toast('أضف GitHub Client ID أولاً (مجاني — انظر خطوات الإعداد)', 'info'); return; }
        setBusy(true);
        try {
            const adapter = createGitHubAdapter({ clientId: config.githubClientId });
            const flow = await adapter.startDeviceFlow();
            setDeviceCode(flow);
            toast('أدخل الرمز في github.com/login/device ثم انتظر');
            // Poll (max ~5 min): the user approves in their browser.
            // Rukn 1.1.13: honour the wait GitHub asks for — on `slow_down`
            // the adapter returns a longer waitSec instead of failing.
            for (let i = 0; i < 60; i++) {
                await new Promise((r) => setTimeout(r, ((flow.interval || 5)) * 1000));
                const res = await adapter.pollDeviceToken(flow.device_code);
                if (res.waitSec && res.pending) {
                    await new Promise((r) => setTimeout(r, Math.max(0, (res.waitSec - (flow.interval || 5)) * 1000)));
                }
                if (!res.pending && res.token) {
                    const authed = createGitHubAdapter({ token: res.token });
                    const user = await authed.getUser();
                    const next = { provider: 'github', user, token: res.token, createdAt: Date.now(), lastSyncAt: 0 };
                    saveProfile(next); setProfile(next); setDeviceCode(null);
                    toast(`أهلاً ${user.name || user.login} — تم تسجيل الدخول عبر GitHub`);
                    return;
                }
            }
            toast('انتهت مهلة رمز GitHub — أعد المحاولة', 'err');
        } catch (e) {
            toast(e && e.message ? e.message : 'تعذر تسجيل الدخول عبر GitHub', 'err');
        } finally { setBusy(false); setDeviceCode(null); }
    };

    const signInEmail = async (mode) => {
        if (!validateEmail(email)) { toast('اكتب بريداً إلكترونياً صحيحاً', 'err'); return; }
        if (!validatePassword(password)) { toast('كلمة المرور 8 أحرف على الأقل', 'err'); return; }
        if (!config.supabaseUrl || !config.supabaseAnonKey) { setShowSetup(true); toast('فعّل Supabase المجاني أولاً (انظر خطوات الإعداد)', 'info'); return; }
        setBusy(true);
        try {
            const adapter = createSupabaseAdapter({ url: config.supabaseUrl, anonKey: config.supabaseAnonKey });
            const user = mode === 'signup' ? await adapter.signUpEmail(email.trim(), password) : await adapter.signInEmail(email.trim(), password);
            const next = { provider: 'supabase', user, token: adapter.token, createdAt: Date.now(), lastSyncAt: 0 };
            saveProfile(next); setProfile(next);
            toast(mode === 'signup' ? 'تم إنشاء الحساب — تحقق من بريدك إن طُلب ذلك' : `أهلاً ${user.email}`);
        } catch (e) {
            toast(e && e.status === 400 ? 'البريد أو كلمة المرور غير صحيحة' : 'تعذر تسجيل الدخول — تحقق من إعدادات Supabase', 'err');
        } finally { setBusy(false); }
    };

    const signInGoogle = () => {
        if (!config.supabaseUrl || !config.supabaseAnonKey) { setShowSetup(true); toast('فعّل Supabase المجاني أولاً (انظر خطوات الإعداد)', 'info'); return; }
        const adapter = createSupabaseAdapter({ url: config.supabaseUrl, anonKey: config.supabaseAnonKey });
        bridge.openExternal(adapter.googleAuthUrl()).catch(() => {});
        toast('أكمل تسجيل Google في المتصفح — ثم عُد هنا', 'info');
    };

    const signOut = () => {
        clearProfile();
        setProfile(loadProfile()); setStatus('signed-out'); setLastSyncAt(0); setNeedsReauth(false); setLastError('');
        saveSyncStatus({ status: 'signed-out', lastSyncAt: 0, lastError: '', needsReauth: false, pendingCount: pendingSyncCount() });
        toast('تم تسجيل الخروج — بياناتك المحلية باقية كما هي');
    };

    const deleteCloud = async () => {
        if (!signedIn) return;
        if (!window.confirm('سيتم حذف نسختك السحابية فقط. بياناتك على هذا الجهاز باقية. هل أنت متأكد؟')) return;
        setBusy(true);
        try { await makeAdapter().deleteRemote(); toast('تم حذف النسخة السحابية'); }
        catch (e) { toast('تعذر حذف النسخة السحابية', 'err'); }
        finally { setBusy(false); }
    };

    const statusBadge = status === 'synced'
        ? <span className="badge ok"><CheckCircle2 size={12} /> تمت المزامنة{lastSyncAt ? ` · ${new Date(lastSyncAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
        : status === 'syncing'
            ? <span className="badge"><RefreshCw size={12} className="spin" /> جارٍ المزامنة…</span>
            : status === 'offline'
                ? <span className="badge off"><WifiOff size={12} /> غير متصل</span>
                : status === 'error'
                    ? <span className="badge off"><AlertTriangle size={12} /> {needsReauth ? 'انتهت الجلسة — سجّل دخولك مرة أخرى' : 'تعذرت المزامنة'}</span>
                    : status === 'not-configured'
                        ? <span className="badge off"><CloudOff size={12} /> المزامنة غير مفعّلة</span>
                        : <span className="badge off"><CloudOff size={12} /> {signedIn ? 'المزامنة غير مفعّلة' : 'غير مسجّل'}</span>;

    return (
        <div className="page">
            <div className="page-header page-header-premium">
                <h1 className="page-title"><User size={24} color="var(--accent)" /> الحساب والمزامنة</h1>
                <p className="page-sub">حسابٌ واحد، وختمتك تتبعك أينما كنت — مجاني، واختياري تماماً.</p>
            </div>

            {/* status card */}
            <div className="card account-hero">
                <div className="account-avatar">{signedIn ? avatarLetter(profile.user) : <User size={30} />}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 19, fontWeight: 900 }}>{signedIn ? (profile.user.name || profile.user.email || profile.user.login) : 'ضيف — يعمل دون حساب'}</div>
                        {statusBadge}
                    </div>
                    <div className="text-2" style={{ fontSize: 13, marginTop: 6, lineHeight: 1.9 }}>
                        {signedIn
                            ? `${profile.user.email || profile.user.login || ''} · عبر ${profile.provider === 'github' ? 'GitHub (Gist خاص — مجاني $0)' : 'Supabase (مجاني $0)'} · هذا الجهاز: ${deviceId.slice(0, 12)}…`
                            : 'التطبيق يعمل كاملاً دون حساب — لا ختمة ولا ورد ولا أذكار تتوقف. سجّل دخولك فقط إن أردت أن تنتقل بياناتك بين أجهزتك.'}
                    </div>
                    {lastError ? <div style={{ color: 'var(--danger)', fontSize: 12, fontWeight: 700, marginTop: 6 }}>{lastError}</div> : null}
                    {status === 'error' && signedIn ? (
                        <div style={{ marginTop: 8 }}>
                            <button className="btn btn-gold btn-sm" disabled={busy} onClick={syncNow}><RefreshCw size={13} className={busy ? 'spin' : ''} /> إعادة المحاولة</button>
                        </div>
                    ) : null}
                    {pending ? <div className="text-2" style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>{pending} تغيير بانتظار المزامنة</div> : null}
                    {autoPending && status !== 'syncing' ? <div className="text-2" style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>تغييرات جديدة — ستُزامَن تلقائياً خلال {Math.max(1, Math.round(livePrefs.debounceMs / 1000))} ثوانٍ</div> : null}
                    {signedIn && livePrefs.enabled && nextSyncAt ? <div className="text-2" style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>المزامنة الدورية التالية خلال ~{Math.max(1, Math.round((nextSyncAt - Date.now()) / 60000))} دقيقة</div> : null}
                    {conflict && conflict.sections && conflict.sections.length ? (
                        <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--warning-soft, rgba(255, 170, 0, 0.12))', border: '1px solid var(--warning, #b7791f)', fontSize: 12, lineHeight: 1.9 }}>
                            <div style={{ fontWeight: 900 }}><AlertTriangle size={13} /> تعارض في المزامنة — لم يُحذف شيء</div>
                            <div>عدّلتَ «{(conflict.sections || []).map((s) => CONFLICT_SECTION_LABELS[s] || s).join('، ')}» على هذا الجهاز وعلى جهاز آخر منذ آخر مزامنة. اعتُمد الأحدث في كل قسم، وبقيت بقية البيانات كما هي.</div>
                            <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={dismissConflict}>تم الفهم</button>
                        </div>
                    ) : null}
                    {needsReauth ? <div style={{ color: 'var(--danger)', fontSize: 12, fontWeight: 700, marginTop: 4 }}>انتهت الجلسة — سجّل دخولك مرة أخرى. بياناتك على هذا الجهاز باقية كما هي.</div> : null}
                    {queueOverCap ? <div style={{ color: 'var(--danger)', fontSize: 12, fontWeight: 700, marginTop: 4 }}>تغييرات كثيرة بانتظار المزامنة — اضغط «زامن الآن». لا يُحذف أي تغيير.</div> : null}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {signedIn ? (
                        <>
                            <button className="btn btn-gold" disabled={busy} onClick={syncNow}><RefreshCw size={15} className={busy ? 'spin' : ''} /> {busy ? 'جارٍ…' : 'زامن الآن'}</button>
                            <button className="btn btn-ghost" disabled={busy} onClick={signOut}><LogOut size={15} /> تسجيل الخروج</button>
                        </>
                    ) : null}
                </div>
            </div>

            {!signedIn ? (
                <>
                    {/* provider tabs */}
                    <div className="seg" style={{ margin: '18px 0 12px' }} role="tablist">
                        <button className={tab === 'github' ? 'on' : ''} onClick={() => setTab('github')}><GithubIcon size={14} /> GitHub — موصى به · مجاني</button>
                        <button className={tab === 'email' ? 'on' : ''} onClick={() => setTab('email')}><Mail size={14} /> بريد وكلمة مرور</button>
                        <button className={tab === 'google' ? 'on' : ''} onClick={() => setTab('google')}><GoogleIcon size={14} /> Google</button>
                    </div>

                    {tab === 'github' ? (
                        <div className="card" style={{ padding: 22 }}>
                            <div style={{ fontWeight: 900, fontSize: 16, display: 'flex', gap: 8, alignItems: 'center' }}><GithubIcon size={18} color="var(--accent)" /> تسجيل الدخول عبر GitHub <span className="badge ok">مجاني $0 · بلا خادم</span></div>
                            <p className="text-2" style={{ fontSize: 13, lineHeight: 2, marginTop: 8 }}>
                                تُحفظ بياناتك في <b>Gist خاص</b> في حساب <b>GitHub الخاص بك أنت</b> — لا خادم لرُكن، ولا اشتراك، ولا بيانات عندنا.
                                {configured ? '' : ' يحتاج التطبيق أولاً إلى GitHub Client ID مجاني (ينشئه صاحب التطبيق مرة واحدة — انظر «إعدادات المزامنة» بالأسفل).'}
                            </p>
                            {deviceCode ? (
                                <div className="account-code">
                                    <div style={{ fontSize: 13, fontWeight: 800 }}>أدخل هذا الرمز في <span dir="ltr">github.com/login/device</span></div>
                                    <div className="account-code-num" dir="ltr">{deviceCode.user_code}</div>
                                    <div className="text-2" style={{ fontSize: 12 }}>بانتظار موافقتك في المتصفح… لا تغلق هذه الصفحة.</div>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                                    <button className="btn btn-gold btn-lg" disabled={busy} onClick={signInGithubDevice}><GithubIcon size={17} /> {busy ? 'بانتظار الموافقة…' : 'تسجيل الدخول عبر GitHub'}</button>
                                </div>
                            )}
                            <div className="divider" style={{ margin: '16px 0' }} />
                            <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}><KeyRound size={14} /> أو الصق رمز GitHub (PAT) — صلاحية gist فقط</div>
                            <p className="text-2" style={{ fontSize: 12, lineHeight: 1.9 }}>بديل فوري دون إعداد: أنشئ رمزاً من GitHub ← Settings ← Developer settings ← Personal access tokens ← صلاحية <span dir="ltr">gist</span> فقط. يُحفظ على جهازك فقط.</p>
                            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                                <input className="input" type="password" dir="ltr" placeholder="ghp_… أو github_pat_…" value={pat} onChange={(e) => setPat(e.target.value)} style={{ flex: 1, minWidth: 220 }} autoComplete="off" />
                                <button className="btn btn-primary" disabled={busy || !pat.trim()} onClick={signInGithubPat}>دخول بالرمز</button>
                            </div>
                        </div>
                    ) : null}

                    {tab === 'email' ? (
                        <div className="card" style={{ padding: 22 }}>
                            <div style={{ fontWeight: 900, fontSize: 16, display: 'flex', gap: 8, alignItems: 'center' }}><Mail size={18} color="var(--accent)" /> بريد وكلمة مرور <span className="badge">عبر Supabase المجاني</span></div>
                            <p className="text-2" style={{ fontSize: 13, lineHeight: 2, marginTop: 8 }}>
                                يحتاج إلى مشروع Supabase مجاني ينشئه صاحب التطبيق مرة واحدة (انظر «إعدادات المزامنة» بالأسفل).
                                كلمة مرورك لا تصل إلى رُكن أبداً — تذهب إلى Supabase مباشرة عبر اتصال مشفّر.
                            </p>
                            <div style={{ display: 'grid', gap: 10, marginTop: 12, maxWidth: 420 }}>
                                <input className="input" type="email" dir="ltr" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                                <input className="input" type="password" dir="ltr" placeholder="كلمة المرور (8 أحرف على الأقل)" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                    <button className="btn btn-gold" disabled={busy} onClick={() => signInEmail('signin')}><LogIn size={15} /> تسجيل الدخول</button>
                                    <button className="btn btn-ghost" disabled={busy} onClick={() => signInEmail('signup')}>إنشاء حساب جديد</button>
                                </div>
                            </div>
                        </div>
                    ) : null}

                    {tab === 'google' ? (
                        <div className="card" style={{ padding: 22 }}>
                            <div style={{ fontWeight: 900, fontSize: 16, display: 'flex', gap: 8, alignItems: 'center' }}><GoogleIcon size={18} color="var(--accent)" /> تسجيل الدخول عبر Google <span className="badge">عبر Supabase المجاني</span></div>
                            <p className="text-2" style={{ fontSize: 13, lineHeight: 2, marginTop: 8 }}>
                                يفتح المتصفح لإكمال تسجيل Google (مقدّم Supabase المجاني)، ثم تعود إلى التطبيق.
                                يحتاج إلى مشروع Supabase مجاني مفعّل فيه Google — انظر «إعدادات المزامنة» بالأسفل.
                            </p>
                            <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--danger)', lineHeight: 2, marginTop: 8 }}>
                                تنبيه: تسجيل Google من المتصفح لا يعود تلقائياً إلى التطبيق بعد — هذه الخطوة غير مكتملة في هذا الإصدار.
                                استخدم GitHub أو البريد وكلمة المرور للمزامنة الآن.
                            </p>
                            <button className="btn btn-gold btn-lg" style={{ marginTop: 12 }} disabled={busy} onClick={signInGoogle}><GoogleIcon size={17} /> المتابعة مع Google</button>
                        </div>
                    ) : null}
                </>
            ) : null}

            {/* live sync (Rukn 1.1.13) */}
            {signedIn ? (
                <div className="card" style={{ padding: 22, marginTop: 18 }}>
                    <div style={{ fontWeight: 900, fontSize: 15 }}>المزامنة التلقائية (مباشرة)</div>
                    <p className="text-2" style={{ fontSize: 12, lineHeight: 2, marginTop: 6 }}>
                        عند التفعيل تُزامَن تغييراتك تلقائياً بعد {Math.max(1, Math.round(livePrefs.debounceMs / 1000))} ثوانٍ من آخر تغيير،
                        وكل {Math.round(livePrefs.intervalMs / 60000)} دقيقة أثناء تشغيل التطبيق، وعند فتح التطبيق، وعند عودتك إلى النافذة بعد غياب، وعند عودة الاتصال.
                        دون اتصال تُحفظ التغييرات محلياً وتُزامَن لاحقاً — ولا يُحذف أي شيء بصمت.
                    </p>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 13, cursor: 'pointer', marginTop: 6 }}>
                        <input type="checkbox" checked={livePrefs.enabled} onChange={(e) => toggleLiveSync(e.target.checked)} />
                        تفعيل المزامنة التلقائية
                    </label>
                    <div className="text-2" style={{ fontSize: 12, lineHeight: 2, marginTop: 8 }}>
                        آخر مزامنة ناجحة: {lastSyncAt ? new Date(lastSyncAt).toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' }) : 'لم تتم مزامنة بعد'}
                        {' · '}تغييرات بانتظار المزامنة: {pending}
                        {status === 'syncing' ? ' · جارٍ المزامنة الآن…' : ''}
                        {status === 'error' ? ' · آخر محاولة فشلت — أعد المحاولة من الأعلى' : ''}
                    </div>
                </div>
            ) : null}

            {/* what syncs */}
            <div className="card" style={{ padding: 22, marginTop: 18 }}>
                <div style={{ fontWeight: 900, fontSize: 15, marginBottom: 4 }}>ما الذي تتم مزامنته؟</div>
                <p className="text-2" style={{ fontSize: 12, lineHeight: 1.9, marginBottom: 12 }}>
                    عند التعارض يفوز الأحدث — ولا يُحذف أي شيء من بياناتك بصمت. دون اتصال تُحفظ التغييرات محلياً وتُزامَن عند عودة الإنترنت.
                    بعد تسجيل الدخول تتم المزامنة تلقائياً: بعد كل تغيير بثوانٍ، وكل ١٥ دقيقة، وعند فتح التطبيق — ويمكنك دائماً الضغط على «زامن الآن».
                </p>
                <div className="grid grid-2">
                    {WHAT_SYNCS.map((w) => {
                        const Icon = w.icon;
                        return (
                            <div key={w.label} style={{ display: 'flex', gap: 10, padding: '10px 4px' }}>
                                <span style={{ color: 'var(--accent)', display: 'inline-flex', flexShrink: 0 }}><Icon size={19} /></span>
                                <span><b style={{ fontSize: 13 }}>{w.label}</b><br /><span className="text-2" style={{ fontSize: 12, lineHeight: 1.8 }}>{w.desc}</span></span>
                            </div>
                        );
                    })}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10, fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>
                    <ShieldCheck size={14} color="var(--success)" /> لا تتبّع · لا إعلانات · بياناتك في حسابك أنت
                    <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>{online === false ? <WifiOff size={13} /> : <Wifi size={13} />} {online === false ? 'غير متصل الآن' : 'متصل'}</span>
                </div>
            </div>

            {/* setup (for MOHAMED / advanced) */}
            <div className="card" style={{ padding: 22, marginTop: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ fontWeight: 900, fontSize: 15 }}>إعدادات المزامنة <span className="badge">لصاحب التطبيق — مجاني $0</span></div>
                    <button className="btn btn-ghost btn-sm" onClick={() => setShowSetup((v) => !v)}>{showSetup ? 'إخفاء' : 'عرض'}</button>
                </div>
                {showSetup ? (
                    <div style={{ marginTop: 12 }}>
                        <p className="text-2" style={{ fontSize: 12, lineHeight: 2 }}>
                            تُحفظ هذه القيم على <b>هذا الجهاز فقط</b> ولا تُرسل إلى أي مستودع. الخطوات الكاملة المجانية في ملف <span dir="ltr">SYNC-DESIGN.md §7</span>:
                            GitHub: أنشئ OAuth App مجانياً وانسخ الـ Client ID. Supabase (اختياري للبريد/Google): أنشئ مشروعاً مجانياً وانسخ الـ URL والمفتاح العام (anon) — أبداً مفتاح service_role.
                        </p>
                        <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                            <label style={{ fontSize: 13, fontWeight: 800 }}>طريقة المزامنة الافتراضية</label>
                            <span className="seg" style={{ justifySelf: 'start' }}>
                                <button className={config.provider === 'github' ? 'on' : ''} onClick={() => setConfig({ ...config, provider: 'github' })}>GitHub (Gist) — موصى به</button>
                                <button className={config.provider === 'supabase' ? 'on' : ''} onClick={() => setConfig({ ...config, provider: 'supabase' })}>Supabase (بريد/Google)</button>
                            </span>
                            <label style={{ fontSize: 13, fontWeight: 800 }}>GitHub Client ID (عام — ليس سراً)</label>
                            <input className="input" dir="ltr" placeholder="Ov23…" value={setup.githubClientId} onChange={(e) => setSetup({ ...setup, githubClientId: e.target.value })} autoComplete="off" />
                            <label style={{ fontSize: 13, fontWeight: 800 }}>Supabase URL</label>
                            <input className="input" dir="ltr" placeholder="https://xxxx.supabase.co" value={setup.supabaseUrl} onChange={(e) => setSetup({ ...setup, supabaseUrl: e.target.value })} autoComplete="off" />
                            <label style={{ fontSize: 13, fontWeight: 800 }}>Supabase Anon Key (المفتاح العام فقط)</label>
                            <input className="input" type="password" dir="ltr" placeholder="eyJhbGciOi…" value={setup.supabaseAnonKey} onChange={(e) => setSetup({ ...setup, supabaseAnonKey: e.target.value })} autoComplete="off" />
                            <div><button className="btn btn-primary" onClick={saveSetup}>حفظ على هذا الجهاز</button></div>
                        </div>
                    </div>
                ) : (
                    <p className="text-2" style={{ fontSize: 12, marginTop: 8 }}>
                        {configured ? 'المزامنة مفعّلة على هذا الجهاز.' : 'المزامنة غير مفعّلة بعد — التطبيق يعمل دون اتصال كاملاً، ويمكنك تسجيل الدخول بالرمز (PAT) دون أي إعداد.'}
                    </p>
                )}
            </div>

            {signedIn ? (
                <div className="card" style={{ padding: 18, marginTop: 18, borderColor: 'var(--danger-soft)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        <div>
                            <div style={{ fontWeight: 900, fontSize: 14, color: 'var(--danger)' }}>منطقة الخطر</div>
                            <div className="text-2" style={{ fontSize: 12, marginTop: 4 }}>حذف النسخة السحابية فقط — بياناتك على هذا الجهاز باقية.</div>
                        </div>
                        <button className="btn btn-danger" disabled={busy} onClick={deleteCloud}><Trash2 size={14} /> احذف نسختي السحابية</button>
                    </div>
                </div>
            ) : null}

            <div className="row" style={{ justifyContent: 'center', gap: 8, color: 'var(--muted)', fontSize: 12, fontWeight: 700, marginTop: 18 }}>
                <Hash size={13} /> رُكن 1.1.4 · المزامنة اختيارية ومجانية — صُنعت من الصفر، بلا خادم مدفوع
            </div>
        </div>
    );
}
