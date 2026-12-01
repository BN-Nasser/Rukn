/* Rukn 1.1.17 — desktop widget window content.
 * Shell-less route #/widget/:type/:template — loaded by the small
 * frameless always-on-top Electron widget windows (one window per
 * widget the user opened from the Studio). Renders the chosen template
 * with the user's saved customization, live data, and a close button.
 * On mobile this route is never opened as a window; the Studio preview
 * uses WidgetView directly. */

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import * as bridge from '../lib/bridge';
import { useSettings } from '../lib/hooks';
import WidgetView from '../components/WidgetView';
import {
    getWidgetTemplate, normalizeWidgetConfig, normalizeWidgetSettings,
    normalizeIqamaMinutes, normalizeSmartRules, normalizePrayerTracker,
    ayahOfDay, dhikrOfDayIndex, flattenAdhkar, dailyPick, myAyahOfDay,
    qiblaBearing, kaabaDistanceKm,
} from '../lib/widgets';
import { normalizeAppThemeMode } from '../lib/app-themes';
import { loadState as loadKhatmahState, surahOfPage } from '../lib/khatmah';
import { loadAdhkarDone } from '../lib/adhkar-done';
import { navigate } from '../lib/router';

export default function WidgetViewPage({ type, templateId }) {
    const { settings, setSetting } = useSettings();
    const [prayer, setPrayer] = useState(null);
    const [calendar, setCalendar] = useState(null);
    const [surahs, setSurahs] = useState([]);
    const [ayah, setAyah] = useState(null);
    const [dhikr, setDhikr] = useState(null);
    const [asma, setAsma] = useState(null);
    const [hadith, setHadith] = useState(null);
    const [myAyah, setMyAyah] = useState(null);
    const [adhkarProgress, setAdhkarProgress] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const audioRef = useRef(null);
    const playingRef = useRef(null);

    const template = getWidgetTemplate(templateId);
    const id = template ? template.id : 'prayer-next';
    const widgetSettings = normalizeWidgetSettings(settings && settings.widgets);
    const config = normalizeWidgetConfig(widgetSettings[id]);
    const iqamaMinutes = normalizeIqamaMinutes(settings && settings.iqama_minutes);
    const smartRules = normalizeSmartRules(settings && settings.smart_widget_rules);
    const tracker = normalizePrayerTracker(settings && settings.prayer_tracker);
    const appMode = normalizeAppThemeMode(settings && settings.app_theme_mode);

    useEffect(() => {
        let alive = true;
        const fetchTimes = () => {
            bridge.prayer().then((d) => { if (alive && d && !d.error) setPrayer(d); }).catch(() => {});
        };
        fetchTimes();
        const t = setInterval(fetchTimes, 60000);
        bridge.calendar().then((c) => { if (alive) setCalendar(c); }).catch(() => {});
        bridge.data('quran').then((list) => {
            if (!alive) return;
            const arr = Array.isArray(list) ? list : [];
            setSurahs(arr);
            setAyah(ayahOfDay(arr));
            bridge.bookmarks.get().then((ids) => {
                if (alive) setMyAyah(myAyahOfDay({ bookmarkIds: Array.isArray(ids) ? ids : [], surahs: arr }));
            }).catch(() => {});
        }).catch(() => {});
        bridge.data('azkar').then((data) => {
            if (!alive) return;
            const flat = flattenAdhkar(data);
            if (!flat.length) return;
            setDhikr(flat[dhikrOfDayIndex(flat.length)]);
            const hour = new Date().getHours();
            const cat = hour < 12 ? 'أذكار الصباح' : 'أذكار المساء';
            const group = flat.filter((x) => x.category === cat);
            const done = loadAdhkarDone();
            const doneCount = group.filter((g) => g.id != null && done.ids.map(String).includes(String(g.id))).length;
            const today = group[dhikrOfDayIndex(group.length) || 0];
            setAdhkarProgress({ category: cat, current: today || group[0] || null, done: doneCount, total: group.length });
        }).catch(() => {});
        bridge.data('asma').then((d) => {
            if (!alive) return;
            const names = Array.isArray(d) ? d : (d && d.names) || [];
            if (names.length) setAsma(dailyPick(names));
        }).catch(() => {});
        bridge.data('hadith-nawawi').then((d) => {
            if (!alive) return;
            const list = Array.isArray(d) ? d : (d && d.hadiths) || [];
            if (list.length) setHadith(dailyPick(list));
        }).catch(() => {});
        setLoaded(true);
        return () => { alive = false; clearInterval(t); if (audioRef.current) audioRef.current.pause(); };
    }, []);

    const khatmahPlan = (() => {
        try { return (loadKhatmahState() || {}).plan || null; } catch (_) { return null; }
    })();
    const lastPage = khatmahPlan && khatmahPlan.currentPage
        ? (() => {
            const page = Number(khatmahPlan.currentPage) || 1;
            const surahNum = surahOfPage(page);
            const s = surahs.find((x) => Number(x.Number) === surahNum);
            return { page, surahNumber: surahNum, surahName: s ? String(s.Name || '') : '', juz: Math.ceil(page / 20) };
        })()
        : null;
    const qibla = (() => {
        const lat = settings && settings.prayer_lat;
        const lon = settings && settings.prayer_lon;
        if (lat == null || lon == null) return null;
        const degrees = qiblaBearing(Number(lat), Number(lon));
        if (degrees == null) return null;
        return { degrees, distanceKm: kaabaDistanceKm(Number(lat), Number(lon)) };
    })();

    /* Listen to the ayah: resolve the surah audio and play it in this
     * window (plain HTML audio — the widget window has no player). */
    const onPlayAyah = async (a) => {
        try {
            if (!a) return;
            if (playingRef.current === a.surahNumber && audioRef.current && !audioRef.current.paused) {
                audioRef.current.pause();
                playingRef.current = null;
                return;
            }
            const list = await bridge.data('mp3quran');
            const reciter = Array.isArray(list) && list.length ? list[0] : null;
            if (!reciter) return;
            const res = await bridge.audio.resolve({ reciter, surah: a.surahNumber });
            if (!res || !res.url) return;
            if (audioRef.current) audioRef.current.pause();
            const audio = new Audio(res.url);
            audioRef.current = audio;
            playingRef.current = a.surahNumber;
            audio.onended = () => { playingRef.current = null; };
            await audio.play();
        } catch (_) { /* audio unavailable in the widget window */ }
    };

    const onTogglePrayer = (dateStr, key) => {
        /* Tracker taps persist via settings (setSetting triggers a
         * re-render with the new tracker). */
        import('../lib/widgets').then(({ toggleTrackedPrayer: toggle }) => {
            setSetting('prayer_tracker', toggle(tracker, dateStr, key));
        }).catch(() => {});
    };

    return (
        <div className="widget-window">
            <button className="widget-close" title="إغلاق الويدجت" onClick={() => bridge.widget.close().catch(() => {})}>
                <X size={15} />
            </button>
            {!loaded ? (
                <div className="widget-empty">جارٍ التحميل…</div>
            ) : (
                <WidgetView
                    templateId={id}
                    config={config}
                    appMode={appMode}
                    prayer={prayer}
                    calendar={calendar}
                    ayah={ayah}
                    dhikr={dhikr}
                    asma={asma}
                    hadith={hadith}
                    myAyah={myAyah}
                    surahs={surahs}
                    khatmahPlan={khatmahPlan}
                    lastPage={lastPage}
                    qibla={qibla}
                    tracker={tracker}
                    onTogglePrayer={onTogglePrayer}
                    adhkarProgress={adhkarProgress}
                    smartRules={smartRules}
                    iqamaMinutes={iqamaMinutes}
                    onNavigate={(to) => navigate(to)}
                    onPlayAyah={onPlayAyah}
                />
            )}
        </div>
    );
}
