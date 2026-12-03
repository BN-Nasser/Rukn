import React, { useEffect, useState, useCallback, useRef } from 'react';
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import * as bridge from './lib/bridge';
import { subscribeFullscreenSync, exitFullscreen, toggleFullscreen } from './lib/fullscreen';
import { effectiveShortcuts, matchShortcut, dispatchShortcutAction, isShortcutCapturing, formatBinding } from './lib/keyboard-shortcuts';
import { useRoute } from './lib/router';
import { SettingsContext, ToastContext } from './lib/hooks';
import { stampSetting, queueSyncOp } from './lib/account';
import { notifyDataChanged } from './lib/sync';
import Titlebar from './components/Titlebar';
import Sidebar from './components/Sidebar';
import MobileNav from './components/MobileNav';
import GlobalPlayer from './components/GlobalPlayer';
import NotificationPopup from './components/NotificationPopup';
import UpdateModal from './components/UpdateModal';
import { AudioProvider } from './lib/audio.jsx';
import Home from './pages/Home';
import SearchPage from './pages/SearchPage';
import ArticlePage from './pages/ArticlePage';
import KhutbahsPage from './pages/KhutbahsPage';
import FatwasPage from './pages/FatwasPage';
import HistoryPage from './pages/HistoryPage';
import QuestionsPage from './pages/QuestionsPage';
import QuranPage from './pages/QuranPage';
import BookmarksPage from './pages/BookmarksPage';
import DownloadsPage from './pages/DownloadsPage';
import TafseerPage from './pages/TafseerPage';
import TadabburPage from './pages/TadabburPage';
import RecitersPage from './pages/RecitersPage';
import RadioPage from './pages/RadioPage';
import AdhkarPage from './pages/AdhkarPage';
import SeerPage from './pages/SeerPage';
import BooksPage from './pages/BooksPage';
import CoursesPage from './pages/CoursesPage';
import PrayerPage from './pages/PrayerPage';
import SettingsPage from './pages/SettingsPage';
import AboutPage from './pages/AboutPage';
import QuranCardsPage from './pages/QuranCardsPage';
import KhatmahPage from './pages/KhatmahPage';
import HifzPage from './pages/HifzPage';
import AccountPage from './pages/AccountPage';
import CurrentWirdPage from './pages/CurrentWirdPage';
import QiblaPage from './pages/QiblaPage';
import PrayerWidgetPage from './pages/PrayerWidgetPage';
import PrayerHomePage from './pages/PrayerHomePage';
import PrayerTrackerPage from './pages/PrayerTrackerPage';
import HijriCalendarPage from './pages/HijriCalendarPage';
import QadaPage from './pages/QadaPage';
import RamadanPage from './pages/RamadanPage';
import ImsakiyaPage from './pages/ImsakiyaPage';
import FastingPage from './pages/FastingPage';
import ZakatPage from './pages/ZakatPage';
import WuduGuidePage from './pages/WuduGuidePage';
import AsmaHusnaPage from './pages/AsmaHusnaPage';
import MosquesPage from './pages/MosquesPage';
import WidgetStudioPage from './pages/WidgetStudioPage';
import WidgetViewPage from './pages/WidgetViewPage';
import GreetingCardsPage from './pages/GreetingCardsPage';
import { applyAppThemeMode, APP_COLOR_THEMES, APP_COLOR_THEME_KEYS } from './lib/app-themes';
import { applyBgStyle } from './lib/app-bg-styles';
import { applyPrayerAccent, applyTimeOfDay } from './lib/dynamic-looks';
import { syncPrayerTools } from './lib/prayer-tools';
import { applyAnimation } from './lib/app-animations';
import HadithPage from './pages/HadithPage';
import QaidaPage from './pages/QaidaPage';
import KidsPage from './pages/KidsPage';
import LiveLessonsPage from './pages/LiveLessonsPage';

function applyFontSettings(settings) {
    const ui = (settings && typeof settings.font_family_ui === 'string' && settings.font_family_ui)
        ? settings.font_family_ui
        : 'Vazirmatn';
    const content = (settings && typeof settings.font_family_content === 'string' && settings.font_family_content)
        ? settings.font_family_content
        : 'Quran Uthmani';
    document.documentElement.style.setProperty('--font-ui', `"${ui}", system-ui, sans-serif`);
    document.documentElement.style.setProperty('--font-quran', `"${content}", serif`);
}

/* Theme names: the 16 premium colour themes (Rukn 1.1.18 — see
 * lib/app-themes.js APP_COLOR_THEMES; the CSS blocks live in
 * styles/theme.css). theme_name wins when present; otherwise fall back
 * to the legacy dark_mode toggle; fresh installs default to the
 * premium gold-dark theme. */
function applyTheme(settings) {
    const names = APP_COLOR_THEME_KEYS;
    const name = settings && typeof settings.theme_name === 'string' && names.includes(settings.theme_name)
        ? settings.theme_name
        : (settings ? (Boolean(settings.dark_mode) ? 'dark' : 'light') : 'gold-dark');
    document.documentElement.dataset.theme = name;
    applyAppThemeMode(settings && settings.app_theme_mode);
    /* Rukn 1.1.21: premium Islamic background style (settings.bg_style).
     * Must run after the colour theme + mode are set — it reads them
     * from <html> to pick the dark/light variant. */
    applyBgStyle(settings);
    applyDynamicLooks(settings);
    applyAnimation(settings && settings.animation_style);
    bridge.win.theme(name !== 'light').catch(() => {});
    applyFontSettings(settings);
}

/* Rukn 1.1.21: dynamic premium touches (dynamic-looks.js) — the accent
 * that follows the current prayer (needs today's prayer instants from
 * the bridge) and the time-of-day background tint. Fire-and-forget:
 * without instants the accent simply stays on the theme. */
function applyDynamicLooks(settings) {
    applyTimeOfDay(settings, new Date());
    Promise.resolve()
        .then(() => bridge.prayer())
        .then((d) => applyPrayerAccent(settings, d && d.instants ? d.instants : null, Date.now()))
        .catch(() => applyPrayerAccent(settings, null, Date.now()));
}

export default function App() {
    const [settings, setSettings] = useState(null);
    const [toasts, setToasts] = useState([]);
    const [updateInfo, setUpdateInfo] = useState(null);
    /* Rukn 1.1.13 — update icon state (Sidebar, always visible):
     * 'unknown' (no background check has reported yet) | 'up-to-date'
     * | 'available' (newer version, not snoozed/dismissed — gold badge)
     * | 'snoozed' ("لاحقًا", 24 h) | 'dismissed' ("لا تظهر مجدداً").
     * The badge shows ONLY for 'available'; a newer version later
     * flips a snoozed/dismissed icon back to 'available'. */
    const [updateState, setUpdateState] = useState({ status: 'unknown', info: null });
    /* Rukn 1.1.2: true fullscreen reading — the reader tells the app
     * (via the `rukn:reader-fullscreen` event) so the titlebar, sidebar
     * and player hide and only the reading content remains. */
    const [readerFullscreen, setReaderFullscreen] = useState(false);
    /* Rukn 1.1.18: sidebar hidden by the user's «toggle-sidebar»
     * shortcut (Settings → الاختصارات) — the same shortcut brings it
     * back; Settings itself already hides the sidebar. */
    const [sidebarHidden, setSidebarHidden] = useState(false);
    useEffect(() => {
        const onFs = (e) => setReaderFullscreen(Boolean(e.detail && e.detail.on));
        window.addEventListener('rukn:reader-fullscreen', onFs);
        return () => window.removeEventListener('rukn:reader-fullscreen', onFs);
    }, []);
    /* Rukn 1.1.12: follow the OS-level fullscreen state too — when the
     * user leaves fullscreen with F11 / Esc / the window manager, the
     * main process reports it and the chrome comes back. Without this
     * the sidebar could stay hidden (or stay visible) after an OS exit. */
    useEffect(() => {
        let off = null;
        try { off = subscribeFullscreenSync(); } catch (_) { /* bridge absent */ }
        return () => { try { off && off(); } catch (_) { /* ignore */ } };
    }, []);
    const route = useRoute();
    /* Rukn 1.1.17: tabbed Settings is a focused full-width view —
     * the sidebar hides while Settings is open and returns as soon
     * as the user leaves it (the back button / Esc steps back). */
    const isSettings = route.path === '/settings';

    /* Rukn 1.1.21: re-apply the dynamic looks every minute so the
     * prayer accent + time-of-day tint follow the clock live. */
    const settingsRef = useRef(null);
    useEffect(() => { settingsRef.current = settings; });
    useEffect(() => {
        const id = setInterval(() => { applyDynamicLooks(settingsRef.current); }, 60_000);
        return () => clearInterval(id);
    }, []);

    /* Rukn 1.1.22: keep the native prayer tools (persistent next-prayer
     * alert + auto-silent) in sync — once per minute and on every
     * settings change. No-op on desktop (no prayerTools bridge). */
    useEffect(() => { syncPrayerTools(settings); }, [settings]);
    useEffect(() => {
        const id = setInterval(() => { syncPrayerTools(settingsRef.current); }, 60_000);
        return () => clearInterval(id);
    }, []);

    const toast = useCallback((msg, kind = 'ok') => {
        const id = Date.now() + Math.random();
        setToasts((t) => [...t, { id, msg, kind }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
    }, []);

    const setSetting = useCallback(async (key, value) => {
        try {
            const s = await bridge.settings.set(key, value);
            setSettings(s);
            applyTheme(s);
            /* Rukn 1.1.13: stamp the change time (per-key merge needs it —
             * 1.1.4 never stamped, so every key looked equally old and the
             * remote side won every tie) and queue the change for sync. */
            try { stampSetting(key); queueSyncOp('settings'); notifyDataChanged('settings'); } catch (_) {}
            return s;
        } catch (e) {
            toast('تعذر حفظ الإعداد', 'err');
            return null;
        }
    }, [toast]);

    const reloadSettings = useCallback(async () => {
        try {
            const s = await bridge.settings.get();
            setSettings(s);
            applyTheme(s);
            return s;
        } catch (e) {
            return null;
        }
    }, []);

    useEffect(() => {
        bridge.settings.get().then((s) => {
            setSettings(s);
            applyTheme(s);
        }).catch(() => {});
        return undefined;
    }, []);

    /* notification click navigation (e.g. open the morning/evening azkar) */
    useEffect(() => {
        const off = bridge.navigateBus.on((to) => {
            if (typeof to === 'string' && to) window.location.hash = to;
        });
        return off;
    }, []);

    /* new release available — show the update dialog, and drive the
     * sidebar update icon (Rukn 1.1.13).
     * Rukn 1.1.13: a manual check (Settings → "تحقق الآن") always shows;
     * a startup push is gated by the 24h snooze ("لاحقًا" hides the
     * version for a day, then it may appear again at most once a day).
     * The main process also pushes the result when NO update is
     * available, so the icon learns the up-to-date state instead of
     * staying "unknown" forever. */
    useEffect(() => {
        const off = bridge.updates.onAvailable(async (info) => {
            if (!info || !info.updateAvailable) {
                setUpdateState({ status: 'up-to-date', info: null });
                return;
            }
            if (info.manual) { setUpdateInfo(info); setUpdateState({ status: 'available', info }); return; }
            try {
                const show = await bridge.updates.shouldShow(info && info.latestVersion);
                if (show !== false) { setUpdateInfo(info); setUpdateState({ status: 'available', info }); }
                else setUpdateState({ status: 'snoozed', info });
            } catch (_) { setUpdateInfo(info); setUpdateState({ status: 'available', info }); }
        });
        return off;
    }, []);

    /* Sidebar update icon click (Rukn 1.1.13).
     *  - 'available': reopen the update options modal (حدّث الآن /
     *    نزّلها / لاحقًا) for the pending version.
     *  - 'up-to-date': quiet toast only — never a popup, never a sound,
     *    and no network call (a background check already confirmed it).
     *  - 'unknown' / 'snoozed' / 'dismissed': one explicit manual check
     *    (same as Settings → "تحقق الآن", token included for the
     *    private repo) so the answer is real. A found update opens the
     *    modal via the manual push — an explicit click overrides a
     *    dismissal, exactly like the Settings check; the badge itself
     *    stays hidden while snoozed/dismissed. */
    const handleUpdateIconClick = useCallback(async () => {
        if (updateState.status === 'available' && updateState.info) {
            setUpdateInfo(updateState.info);
            return;
        }
        if (updateState.status === 'up-to-date') {
            toast('أنت على أحدث إصدار', 'info');
            return;
        }
        try {
            /* Rukn 1.1.13: the check runs against the PUBLIC releases
             * mirror — no token, no private-repo case any more. */
            const res = await bridge.updates.check();
            if (res && res.updateAvailable) return; // modal opens via the manual push
            if (res && res.error) {
                toast('تعذّر الاتصال بخادم التحديثات', 'err');
                return;
            }
            setUpdateState({ status: 'up-to-date', info: null });
            toast('أنت على أحدث إصدار', 'info');
        } catch (_) {
            toast('تعذّر الاتصال بخادم التحديثات', 'err');
        }
    }, [updateState, toast]);

    /* mode: 'later' (snooze 24h) | 'never' (permanent for this version)
     * | 'close' (overlay / Esc — treated as "later", never permanent). */
    const closeUpdate = useCallback(async (mode) => {
        if (updateInfo) {
            if (mode === 'never') {
                await bridge.updates.dismiss(updateInfo.latestVersion).catch(() => {});
            } else {
                await bridge.updates.dismissLater(updateInfo.latestVersion).catch(() => {});
            }
            /* Rukn 1.1.13: the sidebar icon loses its badge at once —
             * snoozed ("لاحقًا" / overlay / Esc) or permanently dismissed
             * for this version; a newer version later re-arms it. */
            setUpdateState({ status: mode === 'never' ? 'dismissed' : 'snoozed', info: updateInfo });
        }
        setUpdateInfo(null);
    }, [updateInfo]);

    /* Rukn 1.1.16: global Esc — exits fullscreen/zoom first (the readers
     * and the video player share the same focus mode); otherwise closes
     * the update dialog if open; otherwise tells the current page to go
     * back one level (close its sub-view, detail or modal) via the
     * `rukn:escape` event. Pages that have a sub-view listen for it;
     * pages without one ignore it. Capture phase so a page's own
     * fullscreen handler never double-exits. */
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (readerFullscreen) {
                e.preventDefault();
                e.stopPropagation();
                exitFullscreen().catch(() => {});
                return;
            }
            if (updateInfo) { closeUpdate('close'); return; }
            window.dispatchEvent(new CustomEvent('rukn:escape'));
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [readerFullscreen, updateInfo, closeUpdate]);

    /* Rukn 1.1.18: user-customizable keyboard shortcuts (Settings →
     * «الاختصارات»). The effective map merges the defaults with the
     * user's saved overrides (settings.keyboard_shortcuts). Global
     * actions run here; reading actions are dispatched as `rukn:shortcut`
     * for the Quran page / global player to handle. Skipped while typing,
     * while the update modal is open, and while the Settings capture is
     * listening for the next keys. preventDefault only — never
     * stopPropagation, so a page's own handler (e.g. the PDF reader's
     * Ctrl+F search) still sees its keys. */
    useEffect(() => {
        const onKey = (e) => {
            if (isShortcutCapturing()) return;
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.target && e.target.isContentEditable) return;
            if (updateInfo) return;
            const effective = effectiveShortcuts(settings && settings.keyboard_shortcuts);
            const action = matchShortcut(e, effective);
            if (!action) return;
            e.preventDefault();
            if (action === 'toggle-fullscreen') { toggleFullscreen(readerFullscreen).catch(() => {}); return; }
            if (action === 'toggle-sidebar') {
                toast(sidebarHidden
                    ? 'تم إظهار الشريط الجانبي'
                    : 'تم إخفاء الشريط الجانبي — ' + formatBinding(effective['toggle-sidebar']) + ' لإظهاره مجدداً');
                setSidebarHidden((v) => !v);
                return;
            }
            if (action === 'toggle-theme') {
                const keys = APP_COLOR_THEME_KEYS;
                const cur = keys.includes(settings && settings.theme_name) ? settings.theme_name : 'gold-dark';
                const next = keys[(keys.indexOf(cur) + 1) % keys.length];
                const label = (APP_COLOR_THEMES.find((t) => t.value === next) || {}).label || next;
                setSetting('theme_name', next).then((s) => { if (s) toast('السمة: ' + label); });
                return;
            }
            if (action === 'go-home') { window.location.hash = '#/'; return; }
            if (action === 'open-search') { window.location.hash = '#/search'; return; }
            if (action === 'open-bookmarks') { window.location.hash = '#/quran/bookmarks'; return; }
            if (action === 'open-downloads') { window.location.hash = '#/downloads'; return; }
            if (action === 'open-settings') { window.location.hash = '#/settings'; return; }
            if (action === 'next-surah' || action === 'prev-surah') {
                const onQuran = route.path === '/quran'
                    || (route.segs && route.segs[1] && /^\d+$/.test(route.segs[1]));
                if (!onQuran) return;
                const cur = route.path === '/quran' ? 1 : Number(route.segs[1]);
                const next = action === 'next-surah' ? cur + 1 : cur - 1;
                if (next < 1 || next > 114) { toast(action === 'next-surah' ? 'هذه آخر سورة' : 'هذه أول سورة', 'info'); return; }
                window.location.hash = '#/quran/' + next;
                return;
            }
            dispatchShortcutAction(action);
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [settings, readerFullscreen, updateInfo, route, sidebarHidden, toast, setSetting]);

    const page = (() => {
        const { path, segs, query } = route;
        /* Rukn 1.1.5: the desktop mini widget loads the same renderer at
         * #/prayer-widget — it renders shell-less below, without the
         * titlebar, sidebar or player. */
        if (path === '/prayer-widget') return <PrayerWidgetPage />;
        /* Rukn 1.1.17: widget windows + studio + greeting cards. */
        if (path === '/widget' && segs[1] && segs[2]) return <WidgetViewPage key={route.raw} type={decodeURIComponent(segs[1])} templateId={decodeURIComponent(segs[2])} />;
        if (path === '/widgets') return <WidgetStudioPage />;
        if (path === '/greeting-cards') return <GreetingCardsPage />;
        if (path === '/') return <Home />;
        if (path === '/search') return <SearchPage key={route.raw} />;
        if (path === '/article' && segs[1]) return <ArticlePage key={segs[1]} id={decodeURIComponent(segs[1])} />;
        if (path === '/khutbah') return <KhutbahsPage />;
        if (path === '/fatwas') return <FatwasPage />;
        if (path === '/history') return <HistoryPage />;
        if (path === '/questions') return <QuestionsPage />;
        if (path === '/quran' && segs[1] === 'bookmarks') return <BookmarksPage key={route.raw} />;
        if (path === '/quran' && segs[1]) return <QuranPage key={segs[1]} surah={Number(segs[1])} />;
        if (path === '/quran') return <QuranPage />;
        if (path === '/downloads') return <DownloadsPage />;
        if (path === '/tafseer' && segs[1]) return <TafseerPage key={segs[1]} surah={Number(segs[1])} />;
        if (path === '/tafseer') return <TafseerPage />;
        if (path === '/tadabbur') return <TadabburPage />;
        if (path === '/reciters' && segs[1]) return <RecitersPage key={segs[1]} reciter={Number(segs[1])} />;
        if (path === '/reciters') return <RecitersPage />;
        if (path === '/radio') return <RadioPage />;
        if (path === '/adhkar') return <AdhkarPage />;
        /* Rukn 1.1.16: one unified Adhkar tab — the old separate routes
         * open the same tab on their section (nothing is deleted):
         * /my-adhkar, /hisn and /tasbih. */
        if (path === '/my-adhkar') return <AdhkarPage initialSection="my" />;
        if (path === '/seer' && segs[1]) return <SeerPage key={segs[1]} personId={decodeURIComponent(segs[1])} />;
        if (path === '/seer') return <SeerPage />;
        /* Rukn 1.1.9: folder navigation —
         * #/books/f/<folderId> [/s/<subfolderId>] [/a/<authorId>] */
        if (path === '/books' && segs[1] === 'f' && segs[2]) {
            let subfolderId = '';
            let authorId = '';
            for (let i = 3; i < segs.length - 1; i += 2) {
                if (segs[i] === 's') subfolderId = decodeURIComponent(segs[i + 1] || '');
                if (segs[i] === 'a') authorId = decodeURIComponent(segs[i + 1] || '');
            }
            return <BooksPage key={route.raw} folderId={decodeURIComponent(segs[2])} subfolderId={subfolderId} authorId={authorId} />;
        }
        if (path === '/books' && segs[1]) return <BooksPage key={segs[1]} bookId={decodeURIComponent(segs[1])} />;
        if (path === '/books') return <BooksPage />;
        /* Rukn 1.1.10: courses — #/courses [/p/<personId> [/c/<courseId>]] */
        if (path === '/courses') return <CoursesPage key={route.raw} />;
        if (path === '/hisn' && segs[1]) return <AdhkarPage key={segs[1]} initialSection="hisn" initialChapter={Number(segs[1])} />;
        if (path === '/hisn') return <AdhkarPage initialSection="hisn" />;
        if (path === '/prayer') return <PrayerPage />;
        /* Rukn 1.1.17: prayer & daily worship (الصلاة والعبادة اليومية). */
        if (path === '/prayer-home') return <PrayerHomePage />;
        if (path === '/prayer-tracker') return <PrayerTrackerPage />;
        if (path === '/hijri-calendar') return <HijriCalendarPage />;
        if (path === '/qada') return <QadaPage />;
        if (path === '/ramadan') return <RamadanPage />;
        if (path === '/imsakiya') return <ImsakiyaPage />;
        if (path === '/fasting') return <FastingPage />;
        if (path === '/zakat') return <ZakatPage />;
        if (path === '/wudu-guide') return <WuduGuidePage />;
        if (path === '/asma-husna') return <AsmaHusnaPage />;
        if (path === '/mosques') return <MosquesPage />;
        if (path === '/qibla') return <QiblaPage />;
        /* Rukn 1.1.17: التعلم والمكتبة — قسم الحديث، القاعدة النورانية،
         * قسم الأطفال، والدروس المباشرة (واجهة انتظار). */
        if (path === '/hadith') return <HadithPage />;
        if (path === '/qaida') return <QaidaPage />;
        if (path === '/kids') return <KidsPage />;
        if (path === '/live-lessons') return <LiveLessonsPage />;
        if (path === '/tasbih') return <AdhkarPage initialSection="tasbih" />;
        if (path === '/quran-cards' && segs[1]) return <QuranCardsPage key={segs[1]} slug={decodeURIComponent(segs[1])} />;
        if (path === '/quran-cards') return <QuranCardsPage />;
        if (path === '/khatmah') return <KhatmahPage />;
        if (path === '/hifz') return <HifzPage />;
        if (path === '/account') return <AccountPage />;
        if (path === '/wird') return <CurrentWirdPage />;
        if (path === '/settings') return <SettingsPage />;
        if (path === '/about') return <AboutPage />;
        return <Home />;
    })();

    /* Rukn 1.1.5: the mini widget window renders shell-less. */
    if (route.path === '/prayer-widget' || route.path === '/widget') {
        return (
            <SettingsContext.Provider value={{ settings, setSetting, reload: reloadSettings }}>
                <ToastContext.Provider value={{ toast }}>
                    <div className="app widget-mode">
                        <div className="app-bg" />
                        <main className="content widget-content">{page}</main>
                    </div>
                </ToastContext.Provider>
            </SettingsContext.Provider>
        );
    }

    return (
        <SettingsContext.Provider value={{ settings, setSetting, reload: reloadSettings }}>
            <ToastContext.Provider value={{ toast }}>
                <AudioProvider>
                    <div className={`app${readerFullscreen ? ' reader-fullscreen' : ''}`}>
                        <div className="app-bg" />
                        {!readerFullscreen ? <Titlebar /> : null}
                        <div className="body">
                            {!readerFullscreen && !isSettings && !sidebarHidden ? <Sidebar updateStatus={updateState.status} updateLatestVersion={updateState.info ? updateState.info.latestVersion : null} onUpdateIconClick={handleUpdateIconClick} /> : null}
                            {!readerFullscreen && !isSettings && !sidebarHidden ? <MobileNav /> : null}
                            <main className="content">{page}</main>
                        </div>
                        {!readerFullscreen ? <GlobalPlayer /> : null}
                        <NotificationPopup />
                        <UpdateModal info={updateInfo} onClose={() => closeUpdate('close')} onDismiss={() => closeUpdate('never')} onLater={() => closeUpdate('later')} />
                        <div className="toast-wrap">
                            {toasts.map((t) => (
                                <div key={t.id} className="toast">
                                    {t.kind === 'err' ? <AlertTriangle size={16} color="var(--danger)" /> : t.kind === 'info' ? <Info size={16} color="var(--accent)" /> : <CheckCircle2 size={16} color="var(--success)" />}
                                    {t.msg}
                                </div>
                            ))}
                        </div>
                    </div>
                </AudioProvider>
            </ToastContext.Provider>
        </SettingsContext.Provider>
    );
}


