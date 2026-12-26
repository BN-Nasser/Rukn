import React, { useEffect, useState, useCallback, useRef } from 'react';
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import * as bridge from './lib/bridge';
import { useRoute } from './lib/router';
import { SettingsContext, ToastContext } from './lib/hooks';
import Titlebar from './components/Titlebar';
import Sidebar from './components/Sidebar';
import GlobalPlayer from './components/GlobalPlayer';
import NotificationPopup from './components/NotificationPopup';
import UpdateModal from './components/UpdateModal';
import LockScreen from './components/LockScreen';
import { MobileBar, BottomNav, Drawer, DbPreparing } from './components/MobileShell';
import { getProfile } from './mobile/auth';
import { open as openLibrary } from './mobile/library';
import { bindTapNavigation, scheduleAll } from './mobile/notifier';
import * as mobileSettings from './mobile/settings';
import { AudioProvider } from './lib/audio.jsx';
import { resolveWallpaper } from './lib/wallpapers';
import { phaseForTime } from './lib/day-phase';
import { WallpaperScene } from './components/WallpaperScenes';
import Home from './pages/Home';
import SearchPage from './pages/SearchPage';
import ArticlePage from './pages/ArticlePage';
import KhutbahsPage from './pages/KhutbahsPage';
import FatwasPage from './pages/FatwasPage';
import HistoryPage from './pages/HistoryPage';
import SeerahPage from './pages/SeerahPage';
import QuestionsPage from './pages/QuestionsPage';
import QuranPage from './pages/QuranPage';
import TafseerPage from './pages/TafseerPage';
import RecitersPage from './pages/RecitersPage';
import RecitationPage from './pages/RecitationPage';
import RadioPage from './pages/RadioPage';
import AdhkarPage from './pages/AdhkarPage';
import HisnPage from './pages/HisnPage';
import PrayerPage from './pages/PrayerPage';
import TasbihPage from './pages/TasbihPage';
import SettingsPage from './pages/SettingsPage';
import AboutPage from './pages/AboutPage';
import QuranCardsPage from './pages/QuranCardsPage';
import KhatmahPage from './pages/KhatmahPage';
import CurrentWirdPage from './pages/CurrentWirdPage';
import QiblaPage from './pages/QiblaPage';
import KnowledgePage from './pages/KnowledgePage';
import BooksPage from './pages/BooksPage';
import CoursesPage from './pages/CoursesPage';
import QuranicDuasPage from './pages/QuranicDuasPage';
import SectionBar from './components/SectionBar';
import WidgetStudioPage from './pages/WidgetStudioPage';
import WidgetViewPage from './pages/WidgetViewPage';
import ImsakiyaPage from './pages/ImsakiyaPage';
import FastingPage from './pages/FastingPage';
import QuranGoalsPage from './pages/QuranGoalsPage';
import FeaturesHubPage from './pages/FeaturesHubPage';
import MapsPage from './pages/MapsPage';
import HifzPage from './pages/HifzPage';
import SuggestedPage from './pages/SuggestedPage';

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

/* Theme names: the premium family (charcoal-amber default, navy-champagne,
 * ivory-mushaf, burgundy-rose, royal-indigo, desert-terracotta) plus the
 * original eight (gold-dark, dark, light, emerald, midnight, teal, rose,
 * sand). A saved theme_name always wins — existing users keep their pick;
 * fresh installs / no saved choice get charcoal-amber, and installs
 * still on the old gold-dark default migrate once in settings. */
function applyTheme(settings) {
    const names = ['charcoal-amber', 'navy-champagne', 'ivory-mushaf', 'burgundy-rose', 'royal-indigo', 'desert-terracotta', 'gold-dark', 'dark', 'light', 'emerald', 'midnight', 'teal', 'rose', 'sand'];
    const name = settings && typeof settings.theme_name === 'string' && names.includes(settings.theme_name)
        ? settings.theme_name
        : 'charcoal-amber';
    document.documentElement.dataset.theme = name;
    bridge.win.theme(!['light', 'sand', 'ivory-mushaf', 'desert-terracotta'].includes(name)).catch(() => {});
    applyFontSettings(settings);
}

export default function App() {
    const [settings, setSettings] = useState(null);
    const [status, setStatus] = useState(null);
    const [toasts, setToasts] = useState([]);
    const [updateInfo, setUpdateInfo] = useState(null);
    /* Rukn 1.1.2: true fullscreen reading — the reader tells the app
     * (via the `rukn:reader-fullscreen` event) so the titlebar, sidebar
     * and player hide and only the reading content remains. */
    const [readerFullscreen, setReaderFullscreen] = useState(false);
    useEffect(() => {
        const onFs = (e) => setReaderFullscreen(Boolean(e.detail && e.detail.on));
        window.addEventListener('rukn:reader-fullscreen', onFs);
        return () => window.removeEventListener('rukn:reader-fullscreen', onFs);
    }, []);
    /* calm-time wallpaper: gradient follows fajr/duha/maghrib/night,
     * tied to the computed prayer instants when a location is set. */
    const [dayPhase, setDayPhase] = useState(() => phaseForTime());
    useEffect(() => {
        if (!settings || resolveWallpaper(settings.bg_wallpaper) !== 'calm-time') return undefined;
        let instants = null;
        const tick = () => setDayPhase(phaseForTime(Date.now(), instants));
        bridge.prayer().then((d) => { instants = d && !d.error ? d.instants : null; tick(); }).catch(() => {});
        tick();
        const id = setInterval(tick, 60000);
        return () => clearInterval(id);
    }, [settings && settings.bg_wallpaper, settings && settings.prayer_lat, settings && settings.Calculation]);
    const route = useRoute();
    const mobile = Boolean(window.__RUKN_MOBILE__);
    const [locked, setLocked] = useState(() => mobile);
    const [drawer, setDrawer] = useState(false);
    const [dbProgress, setDbProgress] = useState(null);
    const [dbReady, setDbReady] = useState(!mobile);
    const hiddenAt = useRef(0);

    /* mobile: prepare the bundled library (first run copies it), lock on resume */
    useEffect(() => {
        if (!mobile) return undefined;
        openLibrary((p) => setDbProgress(p)).then(() => { setDbReady(true); bridge.library.status().then(setStatus).catch(() => {}); }).catch(() => setDbReady('error'));
        bindTapNavigation((to) => { window.location.hash = to; });
        const onVis = () => {
            if (document.hidden) { hiddenAt.current = Date.now(); return; }
            const prof = getProfile();
            if (prof && prof.lockOnResume !== false && hiddenAt.current && Date.now() - hiddenAt.current > 30000) setLocked(true);
        };
        document.addEventListener('visibilitychange', onVis);
        return () => document.removeEventListener('visibilitychange', onVis);
    }, [mobile]);
    useEffect(() => {
        const l = () => setLocked(true);
        window.addEventListener('rukn:lock', l);
        return () => window.removeEventListener('rukn:lock', l);
    }, []);
    useEffect(() => {
        if (!mobile) return;
        const on = Boolean(settings && settings.keep_awake_reading) && (route.path === '/quran' || route.path === '/wird');
        import('./mobile/native').then(({ Native }) => Native.keepAwake({ on }).catch(() => {}));
    }, [settings && settings.keep_awake_reading, route.path]);
    useEffect(() => {
        const h = () => setDrawer(true);
        window.addEventListener('rukn:open-drawer', h);
        return () => window.removeEventListener('rukn:open-drawer', h);
    }, []);
    useEffect(() => { setDrawer(false); if (mobile) scheduleAll(mobileSettings.get()).catch(() => {}); }, [route.raw]);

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
        bridge.library.status().then(setStatus).catch(() => {});
        return undefined;
    }, []);

    /* notification click navigation (e.g. open the morning/evening azkar) */
    useEffect(() => {
        const off = bridge.navigateBus.on((to) => {
            if (typeof to === 'string' && to) window.location.hash = to;
        });
        return off;
    }, []);

    /* new release available — show the update dialog */
    useEffect(() => {
        const off = bridge.updates.onAvailable((info) => setUpdateInfo(info));
        return off;
    }, []);

    const closeUpdate = useCallback(async (dismiss) => {
        if (dismiss && updateInfo) {
            await bridge.updates.dismiss(updateInfo.latestVersion).catch(() => {});
        }
        setUpdateInfo(null);
    }, [updateInfo]);

    /* "Later" — quiet for a day (update_remind_after), then ask again. */
    const remindUpdate = useCallback(async () => {
        await bridge.updates.remind().catch(() => {});
        setUpdateInfo(null);
    }, []);

    /* Notification tap / deep link (/?update=1): run a fresh check and
     * open the update dialog on the result. */
    useEffect(() => {
        if (!route.query || route.query.update !== '1') return;
        bridge.updates.check()
            .then((res) => { if (res && res.updateAvailable) setUpdateInfo(res); })
            .catch(() => {});
        window.location.hash = '/';
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route.raw]);

    const page = (() => {
        const { path, segs, query } = route;
        if (path === '/') return <Home />;
        if (path === '/search') return <SearchPage key={route.raw} />;
        if (path === '/article' && segs[1]) return <ArticlePage key={segs[1]} id={decodeURIComponent(segs[1])} />;
        if (path === '/khutbah') return <KhutbahsPage />;
        if (path === '/fatwas') return <FatwasPage />;
        if (path === '/history') return <HistoryPage />;
        if (path === '/seerah') return <SeerahPage />;
        if (path === '/questions') return <QuestionsPage />;
        if (path === '/quran' && segs[1]) return <QuranPage key={segs[1]} surah={Number(segs[1])} />;
        if (path === '/quran') return <QuranPage />;
        if (path === '/tafseer' && segs[1]) return <TafseerPage key={segs[1]} surah={Number(segs[1])} />;
        if (path === '/tafseer') return <TafseerPage />;
        if (path === '/reciters' && segs[1]) return <RecitersPage key={segs[1]} reciter={Number(segs[1])} />;
        if (path === '/reciters') return <RecitersPage />;
        if (path === '/radio') return <RadioPage />;
        if (path === '/recitation') return <RecitationPage />;
        if (path === '/adhkar') return <AdhkarPage />;
        if (path === '/hisn' && segs[1]) return <HisnPage key={segs[1]} id={Number(segs[1])} />;
        if (path === '/hisn') return <HisnPage />;
        if (path === '/prayer') return <PrayerPage />;
        if (path === '/qibla') return <QiblaPage />;
        if (path === '/maps') return <MapsPage />;
        if (path === '/tasbih') return <TasbihPage />;
        if (path === '/quran-cards' && segs[1]) return <QuranCardsPage key={segs[1]} slug={decodeURIComponent(segs[1])} />;
        if (path === '/quran-cards') return <QuranCardsPage />;
        if (path === '/khatmah') return <KhatmahPage />;
        if (path === '/wird') return <CurrentWirdPage />;
        /* المكتبة opens straight onto the books (كتب البرنامج / كتبي
         * are sections inside BooksPage); /books stays as a deep link. */
        if (path === '/library' || path === '/books') return <BooksPage />;
        if (path === '/knowledge') return <KnowledgePage />;
        if (path === '/courses' && segs[2]) return <CoursesPage key={route.raw} personId={decodeURIComponent(segs[1])} courseId={decodeURIComponent(segs[2])} />;
        if (path === '/courses' && segs[1]) return <CoursesPage key={route.raw} personId={decodeURIComponent(segs[1])} />;
        if (path === '/courses') return <CoursesPage />;
        if (path === '/duas') return <QuranicDuasPage />;
        if (path === '/widgets') return <WidgetStudioPage />;
        if (path === '/imsakiya') return <ImsakiyaPage />;
        if (path === '/fasting') return <FastingPage />;
        if (path === '/goals') return <QuranGoalsPage />;
        if (path === '/features') return <FeaturesHubPage />;
        if (path === '/hifz') return <HifzPage />;
        if (path === '/companion') return <SuggestedPage key={route.raw} />;
        if (path === '/settings') return <SettingsPage key={route.query.tab || 'appearance'} initialTab={route.query.tab || 'appearance'} />;
        if (path === '/about') return <SettingsPage initialTab="about" />;
        return <Home />;
    })();

    if (mobile && locked) return <LockScreen onUnlocked={() => setLocked(false)} />;

    /* Stage 4: a floating widget window renders only the widget card —
     * no sidebar, titlebar or player. */
    if (route.path === '/widget-view') return <WidgetViewPage />;

    return (
        <SettingsContext.Provider value={{ settings, setSetting, reload: reloadSettings }}>
            <ToastContext.Provider value={{ toast }}>
                <AudioProvider>
                    <div className={`app${readerFullscreen ? ' reader-fullscreen' : ''}${['/quran', '/adhkar', '/wird'].includes(route.path) ? ' reader-route' : ''}${settings?.accessibility_large_print ? ' a11y-large-print' : ''}${settings?.accessibility_high_contrast ? ' a11y-high-contrast' : ''}`}>
                        <div className="app-bg" data-wallpaper={resolveWallpaper(settings && settings.bg_wallpaper) || undefined}>
                            <WallpaperScene wallpaper={resolveWallpaper(settings && settings.bg_wallpaper)} className="app-bg-scene" phase={dayPhase} light={Boolean(settings && ['light', 'sand', 'ivory-mushaf', 'desert-terracotta'].includes(settings.theme_name))} />
                        </div>
                        {!readerFullscreen ? (mobile ? <MobileBar onMenu={() => setDrawer(true)} /> : <Titlebar />) : null}
                        <div className="body">
                            {!readerFullscreen && !mobile ? <Sidebar /> : null}
                            <main className="content">{!readerFullscreen ? <SectionBar /> : null}{page}</main>
                        </div>
                        {!readerFullscreen ? <GlobalPlayer /> : null}
                        {mobile && !readerFullscreen ? <BottomNav /> : null}
                        {mobile ? <Drawer open={drawer} onClose={() => setDrawer(false)}><Sidebar /></Drawer> : null}
                        {mobile && dbReady !== true ? <DbPreparing progress={dbProgress} error={dbReady === 'error'} /> : null}
                        <NotificationPopup />
                        <UpdateModal info={updateInfo} onClose={() => closeUpdate(false)} onDismiss={() => closeUpdate(true)} onRemind={remindUpdate} />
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
