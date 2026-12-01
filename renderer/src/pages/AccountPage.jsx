// Rukn 1.1.4 — Account / Sign-in page (#/account).
// Arabic, gold, theme-aware (all 8 themes via CSS vars only).
// Supabase, Google sign-in only
// (Rukn 1.1.16 — MOHAMED's order: the old sign-in options are
// cancelled entirely, email/password removed too). One big button — tap, pick the account
// from the device, signed in, done. No config fields anywhere: the
// Supabase project URL + anon key ship bundled in the app
// (renderer/src/lib/sync-config.js). No account is needed to use Rukn —
// sync is optional; signed-out = today's offline behaviour, unchanged.
// Nothing here creates an account for the user or spends money: the user
// signs in with THEIR OWN Google account, on Google's own picker.
// Tokens are stored on-device only (localStorage).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    User, LogOut, RefreshCw, ShieldCheck, CloudOff,
    CheckCircle2, AlertTriangle, Trash2,
    BookOpenCheck, Settings2, Hand, Bookmark, Hash, Wifi, WifiOff,
    EyeOff, PlayCircle,
} from 'lucide-react';
import { useSettings, useToasts, useNetwork } from '../lib/hooks';
import * as bridge from '../lib/bridge';
import { loadState, saveState } from '../lib/khatmah';
import {
    buildSnapshot,
    createSupabaseAdapter, isValidSnapshot,
    SyncEngine, isQueueOverCap, startLiveSync, getLiveSync, disposeLiveSync,
    CONFLICT_SECTION_LABELS, friendlySyncError,
} from '../lib/sync';
import {
    loadProfile, saveProfile, clearProfile, loadSyncConfig, isBackendConfigured,
    getDeviceId, loadSettingsTimestamps,
    loadLiveSyncPrefs, saveLiveSyncPrefs, loadSyncQueue, saveSyncQueue,
    loadLastConflict, saveLastConflict,
    loadSyncStatus, saveSyncStatus, pendingSyncCount,
} from '../lib/account';
import { loadKhatmahUpdatedAt } from '../lib/khatmah';
import { loadAdhkarDone, applyAdhkarDone } from '../lib/adhkar-done';
import { loadHabits, saveHabits, loadHabitsUpdatedAt } from '../lib/habits';
import { loadChallenges, saveChallenges, loadChallengesUpdatedAt } from '../lib/challenges';

// Brand icons are NOT in lucide-react any more — inline SVG (Google only;
// the old provider icon is gone in 1.1.16).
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
    // Rukn 1.1.16: the config is BUNDLED in the app (sync-config.js) —
    // never typed by the user, never edited here. It only changes when a
    // new app version ships with the real project values.
    const config = useMemo(() => loadSyncConfig(), []);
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

    const deviceId = useMemo(() => getDeviceId(), []);
    const signedIn = Boolean(profile && profile.user);
    const configured = isBackendConfigured(config);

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
            // Rukn 1.1.17 — habits + challenges ride in the same snapshot
            // (their own devices only, like the khatmah).
            habits: { ...loadHabits(), updatedAt: loadHabitsUpdatedAt() || Date.now() },
            habitsUpdatedAt: loadHabitsUpdatedAt() || Date.now(),
            challenges: loadChallenges(),
            challengesUpdatedAt: loadChallengesUpdatedAt() || Date.now(),
        }, deviceId);
    };

    const applyRemote = async (merged) => {
        if (!isValidSnapshot(merged)) return;
        try {
            saveState({ plan: merged.khatmah.plan, groups: merged.khatmah.groups, activeGroupId: merged.khatmah.activeGroupId });
        } catch (_) {}
        // Habits + challenges (1.1.17): the merge already unioned them,
        // so applying means saving the merged state. Never subtracts.
        try {
            if (merged.habits) saveHabits({ goal: merged.habits.goal, log: merged.habits.log, updatedAt: merged.habits.updatedAt || 0 });
        } catch (_) {}
        try {
            if (merged.challenges && Array.isArray(merged.challenges.items)) {
                saveChallenges({ challenges: merged.challenges.items, updatedAt: merged.challenges.updatedAt || 0 });
            }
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
        return createSupabaseAdapter({
            url: cfg.supabaseUrl, anonKey: cfg.supabaseAnonKey,
            accessToken: prof.token, refreshToken: prof.refreshToken,
            userId: prof.user ? prof.user.id : '',
        });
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
            // Rukn 1.1.16: the adapter renews the short-lived access token
            // on a 401 (refresh-once) — persist the renewed token so the
            // stored session stays fresh across restarts.
            if (s.status === 'synced') {
                try {
                    const ad = manager.engine && manager.engine.adapter;
                    const tok = ad && ad.token;
                    const rtok = ad && ad.refreshToken;
                    const prof = profileRef.current;
                    if (prof.user && tok && (tok !== prof.token || (rtok && rtok !== prof.refreshToken))) {
                        const next = { ...prof, token: tok, refreshToken: rtok || prof.refreshToken || '', lastSyncAt: s.lastSyncAt || prof.lastSyncAt || 0 };
                        saveProfile(next); setProfile(next);
                    }
                } catch (_) {}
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

    // Rukn 1.1.16 — the ONLY sign-in: one tap → the system browser opens
    // Google's account picker (the accounts on the device) → pick one →
    // the browser returns to the app and the session is saved. No fields,
    // no setup screens, no second step.
    const signInGoogle = async () => {
        if (!configured) { toast('المزامنة تُفعَّل بعد إعداد المشروع — لا إعدادات هنا، فقط هذا الزر عند اكتمال الإعداد', 'info'); return; }
        setBusy(true);
        try {
            const session = await bridge.auth.signInWithGoogle({ supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey, supabaseAnonKey: config.supabaseAnonKey });
            const adapter = createSupabaseAdapter({
                url: config.supabaseUrl, anonKey: config.supabaseAnonKey,
                accessToken: session.accessToken, refreshToken: session.refreshToken,
                userId: session.user && session.user.id,
            });
            const user = await adapter.getUser();
            const next = { provider: 'supabase', user, token: session.accessToken, refreshToken: session.refreshToken || '', createdAt: Date.now(), lastSyncAt: 0 };
            saveProfile(next); setProfile(next);
            toast(`أهلاً ${user.name || user.email} — تم تسجيل الدخول عبر Google`);
        } catch (e) {
            toast((e && e.message) || 'تعذر تسجيل الدخول عبر Google — حاول مجدداً', 'err');
        } finally { setBusy(false); }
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
                <p className="page-sub">حسابٌ واحد، وختمتك تتبعك أينما كنت — اختياري تماماً.</p>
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
                            ? `${profile.user.email || profile.user.login || ''} · عبر Google`
                            : 'التطبيق يعمل كاملاً دون حساب — لا ختمة ولا ورد ولا أذكار تتوقف. سجّل دخولك فقط إن أردت أن تنتقل بياناتك بين أجهزتك.'}
                    </div>
                    {/* Rukn 1.1.18: never show a raw technical error here —
                        lastError may still hold an old stored message, so it
                        is mapped to friendly Arabic before display. */}
                    {lastError ? <div style={{ color: 'var(--danger)', fontSize: 12, fontWeight: 700, marginTop: 6 }}>{friendlySyncError(lastError)}</div> : null}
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

            {/* the ONLY sign-in: one big Google button */}
            {!signedIn ? (
                <div className="card" style={{ padding: 22, marginTop: 18 }}>
                    <div style={{ fontWeight: 900, fontSize: 16, display: 'flex', gap: 8, alignItems: 'center' }}><GoogleIcon size={18} color="var(--accent)" /> تسجيل الدخول عبر Google</div>
                    <p className="text-2" style={{ fontSize: 13, lineHeight: 2, marginTop: 8 }}>
                        اضغط الزر — يفتح المتصفح بقائمة حسابات Google على جهازك، اختر حسابك، وستعود مسجّلاً هنا مباشرة.
                        تُحفظ بياناتك في حسابك أنت — لا خادم لرُكن، ولا اشتراك، ولا بيانات عندنا.
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                        <button className="btn btn-gold btn-lg" disabled={busy || !configured} onClick={signInGoogle}><GoogleIcon size={17} /> {busy ? 'جارٍ فتح المتصفح…' : 'تسجيل الدخول مع Google'}</button>
                    </div>
                    {!configured ? (
                        <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--danger)', lineHeight: 2, marginTop: 12 }}>
                            المزامنة تُفعَّل بعد إعداد المشروع (مرة واحدة من صاحب التطبيق) — لا إعدادات هنا، فقط هذا الزر عند اكتمال الإعداد.
                        </p>
                    ) : null}
                    <p className="text-2" style={{ fontSize: 12, lineHeight: 1.9, marginTop: 12 }}>
                        لا حساب؟ التطبيق يعمل كاملاً دون حساب — سجّل دخولك فقط إن أردت أن تنتقل بياناتك بين أجهزتك.
                    </p>
                </div>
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
                <Hash size={13} /> رُكن · المزامنة اختيارية — تسجيل الدخول عبر Google فقط
            </div>
        </div>
    );
}
