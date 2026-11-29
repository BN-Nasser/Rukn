import React, { useEffect, useState, useCallback, useRef } from 'react';
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import * as bridge from './lib/bridge';
import { subscribeFullscreenSync } from './lib/fullscreen';
import { useRoute } from './lib/router';
import { SettingsContext, ToastContext } from './lib/hooks';
import Titlebar from './components/Titlebar';
import Sidebar from './components/Sidebar';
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
import TafseerPage from './pages/TafseerPage';
import RecitersPage from './pages/RecitersPage';
import RadioPage from './pages/RadioPage';
import AdhkarPage from './pages/AdhkarPage';
import MyAdhkarPage from './pages/MyAdhkarPage';
import SeerPage from './pages/SeerPage';
import BooksPage from './pages/BooksPage';
import CoursesPage from './pages/CoursesPage';
import HisnPage from './pages/HisnPage';
import PrayerPage from './pages/PrayerPage';
import TasbihPage from './pages/TasbihPage';
import SettingsPage from './pages/SettingsPage';
import AboutPage from './pages/AboutPage';
import QuranCardsPage from './pages/QuranCardsPage';
import KhatmahPage from './pages/KhatmahPage';
import AccountPage from './pages/AccountPage';
import CurrentWirdPage from './pages/CurrentWirdPage';
import QiblaPage from './pages/QiblaPage';
import PrayerWidgetPage from './pages/PrayerWidgetPage';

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

/* Theme names: 'gold-dark' | 'dark' | 'light' | 'emerald' | 'midnight'
 * | 'teal' | 'rose' | 'sand' (Rukn 1.1: 8 themes).
 * theme_name wins when present; otherwise fall back to the legacy dark_mode
 * toggle; fresh installs default to the premium gold-dark theme. */
function applyTheme(settings) {
    const names = ['gold-dark', 'dark', 'light', 'emerald', 'midnight', 'teal', 'rose', 'sand'];
    const name = settings && typeof settings.theme_name === 'string' && names.includes(settings.theme_name)
        ? settings.theme_name
        : (settings ? (Boolean(settings.dark_mode) ? 'dark' : 'light') : 'gold-dark');
    document.documentElement.dataset.theme = name;
    bridge.win.theme(name !== 'light').catch(() => {});
    applyFontSettings(settings);
}

export default function App() {
    const [settings, setSettings] = useState(null);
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

    const page = (() => {
        const { path, segs, query } = route;
        /* Rukn 1.1.5: the desktop mini widget loads the same renderer at
         * #/prayer-widget — it renders shell-less below, without the
         * titlebar, sidebar or player. */
        if (path === '/prayer-widget') return <PrayerWidgetPage />;
        if (path === '/') return <Home />;
        if (path === '/search') return <SearchPage key={route.raw} />;
        if (path === '/article' && segs[1]) return <ArticlePage key={segs[1]} id={decodeURIComponent(segs[1])} />;
        if (path === '/khutbah') return <KhutbahsPage />;
        if (path === '/fatwas') return <FatwasPage />;
        if (path === '/history') return <HistoryPage />;
        if (path === '/questions') return <QuestionsPage />;
        if (path === '/quran' && segs[1]) return <QuranPage key={segs[1]} surah={Number(segs[1])} />;
        if (path === '/quran') return <QuranPage />;
        if (path === '/tafseer' && segs[1]) return <TafseerPage key={segs[1]} surah={Number(segs[1])} />;
        if (path === '/tafseer') return <TafseerPage />;
        if (path === '/reciters' && segs[1]) return <RecitersPage key={segs[1]} reciter={Number(segs[1])} />;
        if (path === '/reciters') return <RecitersPage />;
        if (path === '/radio') return <RadioPage />;
        if (path === '/adhkar') return <AdhkarPage />;
        if (path === '/my-adhkar') return <MyAdhkarPage />;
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
        if (path === '/hisn' && segs[1]) return <HisnPage key={segs[1]} id={Number(segs[1])} />;
        if (path === '/hisn') return <HisnPage />;
        if (path === '/prayer') return <PrayerPage />;
        if (path === '/qibla') return <QiblaPage />;
        if (path === '/tasbih') return <TasbihPage />;
        if (path === '/quran-cards' && segs[1]) return <QuranCardsPage key={segs[1]} slug={decodeURIComponent(segs[1])} />;
        if (path === '/quran-cards') return <QuranCardsPage />;
        if (path === '/khatmah') return <KhatmahPage />;
        if (path === '/account') return <AccountPage />;
        if (path === '/wird') return <CurrentWirdPage />;
        if (path === '/settings') return <SettingsPage />;
        if (path === '/about') return <AboutPage />;
        return <Home />;
    })();

    /* Rukn 1.1.5: the mini widget window renders shell-less. */
    if (route.path === '/prayer-widget') {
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
                            {!readerFullscreen ? <Sidebar /> : null}
                            <main className="content">{page}</main>
                        </div>
                        {!readerFullscreen ? <GlobalPlayer /> : null}
                        <NotificationPopup />
                        <UpdateModal info={updateInfo} onClose={() => closeUpdate(false)} onDismiss={() => closeUpdate(true)} />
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
