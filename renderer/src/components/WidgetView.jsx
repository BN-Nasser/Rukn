/* Stage 4 — shared widget renderer (brief §4.2/4.4).
 * One design for the studio preview and the desktop widget windows.
 * Backgrounds are layered SVG scenes drawn in code (sky, celestial
 * body, dunes/hills, mosque silhouette, girih lattice) tinted by the
 * preset — the kit SVGs were not attached to this tree.
 * All text is live data or UI labels; ayah/dua text arrives by
 * reference from the bundled dataset via useWidgetData. */

import React, { useEffect, useMemo, useState } from 'react';
import {
    Moon, Clock, BookOpen, Sun, Compass, CalendarDays, Flame, Heart,
    PenLine, Check, Headphones, Hand, LayoutGrid, Plus, Minus, RotateCcw,
} from 'lucide-react';
import {
    widgetById, presetById, backgroundById, PRAYER_KEYS, PRAYER_LABELS,
    FARD_KEYS, dayProgress, nextDesignById, normalizeTasbihState, tasbihCurrent,
    tasbihStep, todayKey, toggleLogDay, logStreak, logMonthCount,
    prayerDayDone, prayerStreak, hijriMonthGrid, GOOD_DEEDS,
    DHIKR_QUICK_PHRASES,
} from '../lib/widgets';
import { qiblaBearing, distanceKm, compassPoint } from '../lib/qibla';
import { surahOfPage } from '../lib/khatmah';
import { formatCountdown, remainingSeconds } from '../lib/prayer-countdown';
import WidgetScene from './WidgetScenes';
import NextPrayerWidget from './NextPrayerWidget';
import WirdUndoControl from './WirdUndoControl';
import WirdFirstAyah from './WirdFirstAyah';

const ICONS = {
    mosque: Moon, clock: Clock, ring: BookOpen, sun: Sun, beads: LayoutGrid,
    book: BookOpen, compass: Compass, calendar: CalendarDays, summary: LayoutGrid,
    hands: Hand, flame: Flame, moon: Moon, pen: PenLine, heart: Heart,
    check: Check, audio: Headphones,
};
const ar = (n) => Number(n || 0).toLocaleString('ar-EG');
const timeAr = (ts) => (ts ? new Date(ts).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '—');

function Ring({ percent, label, sub }) {
    const r = 44; const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, Number(percent) || 0));
    return (
        <div className="wg-ring" role="img" aria-label={`${label} ${ar(pct)}٪`}>
            <svg viewBox="0 0 108 108" aria-hidden="true">
                <circle className="wg-ring-track" cx="54" cy="54" r={r} />
                <circle className="wg-ring-arc" cx="54" cy="54" r={r}
                    strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} />
            </svg>
            <div className="wg-ring-center"><b>{ar(pct)}٪</b><span>{sub}</span></div>
        </div>
    );
}

function useTick(active) {
    const [, setN] = useState(0);
    useEffect(() => {
        if (!active) return undefined;
        const t = setInterval(() => setN((n) => n + 1), 1000);
        return () => clearInterval(t);
    }, [active]);
}

export default function WidgetView({ instance, data, onTap, onOptions, preview = false }) {
    const def = widgetById(instance.widgetId);
    const preset = presetById(instance.preset);
    let bg = backgroundById(instance.background);
    if (instance.widgetId === 'adhkar' && !bg.id.startsWith('adhkar-') && bg.id !== 'none') {
        const hour = new Date().getHours();
        bg = backgroundById(hour >= 4 && hour < 15 ? 'adhkar-morning' : 'adhkar-evening');
    }
    useTick(['next', 'wide-prayers', 'summary'].includes(instance.widgetId));
    const d = data || {};
    const settings = d.settings || {};
    const prayer = d.prayer && !d.prayer.error ? d.prayer : null;
    const today = todayKey();
    const Icon = ICONS[def?.icon] || LayoutGrid;

    const tap = (route) => { if (onTap) onTap(route || def.tap); };
    const stop = (e) => e.stopPropagation();
    const set = (key, value) => { if (d.setSetting) d.setSetting(key, value); };

    const body = useMemo(() => null, []);
    void body;

    if (!def) return null;

    const noLocation = (
        <div className="wg-empty">
            <b>لم يُضبط الموقع بعد</b>
            <span>اضبط إحداثيات الصلاة من الإعدادات لتظهر المواقيت الحقيقية هنا.</span>
            <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/settings'); }}>فتح الإعدادات</button>
        </div>
    );

    const content = (() => {
        switch (def.id) {
            case 'next': {
                if (!prayer) return noLocation;
                return (
                    <NextPrayerWidget
                        design={nextDesignById(instance.options?.nextDesign).id}
                        prayer={prayer}
                        settings={settings}
                        calendar={d.calendar}
                        updatedAt={d.updatedAt}
                    />
                );
            }
            case 'times': {
                if (!prayer) return noLocation;
                return (
                    <div className="wg-times">
                        {PRAYER_KEYS.map((k) => (
                            <div key={k} className={`wg-time-row${prayer.nextPrayer === k ? ' next' : ''}`}>
                                <span>{PRAYER_LABELS[k]}{prayer.nextPrayer === k ? ' · التالية' : ''}</span>
                                <b dir="ltr">{prayer[k] || '--:--'}</b>
                            </div>
                        ))}
                    </div>
                );
            }
            case 'wide-prayers': {
                if (!prayer) return noLocation;
                const prog = dayProgress(prayer.instants);
                const rem = remainingSeconds(prayer.nextPrayerAt);
                return (
                    <div className="wg-wide">
                        <div className="wg-wide-head">
                            <div>
                                <div className="wg-wide-day">{d.calendar?.weekday || 'اليوم'}</div>
                                <div className="wg-sub">{d.calendar?.hijri || ''}</div>
                            </div>
                            <div className="wg-wide-next">
                                <span>التالية: {PRAYER_LABELS[prayer.nextPrayer] || '—'}</span>
                                <b dir="ltr">{rem == null ? '--:--:--' : formatCountdown(rem).text}</b>
                            </div>
                        </div>
                        <div className="wg-wide-grid">
                            {PRAYER_KEYS.map((k) => (
                                <div key={k} className={`wg-wide-cell${prayer.nextPrayer === k ? ' next' : ''}`}>
                                    <span>{PRAYER_LABELS[k]}</span>
                                    <b dir="ltr">{prayer[k] || '--:--'}</b>
                                </div>
                            ))}
                        </div>
                        <div className="wg-progress" aria-label="تقدّم اليوم بين الفجر والعشاء">
                            <div style={{ width: `${Math.round((prog || 0) * 100)}%` }} />
                        </div>
                        <div className="wg-sub">تقدّم اليوم من الفجر إلى العشاء {prog == null ? '—' : `${ar(Math.round(prog * 100))}٪`}</div>
                    </div>
                );
            }
            case 'wird': {
                if (!d.plan) return (
                    <div className="wg-empty"><b>لا ختمة بعد</b><span>ابدأ ختمتك وستظهر حلقة تقدّمك هنا.</span>
                        <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/khatmah'); }}>ابدأ ختمة</button></div>
                );
                return (
                    <div className="wg-split">
                        <Ring percent={d.percent} label="من الختمة" sub="من الختمة" />
                        <div className="wg-split-side">
                            <b>{d.plan.name || 'ختمتي'}</b>
                            <span>{d.khatmaCard?.doneToday >= 1 ? 'الورد التالي' : 'ورد اليوم'}: صفحة {ar(d.wird?.start)} إلى {ar(d.wird?.end)}{d.khatmaCard?.doneToday >= 1 ? ` · أنجزت اليوم ${ar(d.khatmaCard.doneToday)} ورد` : ''}</span>
                            <span>بقي {ar(d.remaining)} صفحة · سلسلة {ar(d.streak)} يوم</span>
                            <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/wird'); }}>استكمال الورد</button>
                        </div>
                    </div>
                );
            }
            case 'quran-wird': {
                if (!d.plan || !d.wird) return (
                    <div className="wg-empty"><b>لا ورد بعد</b><span>أنشئ خطة ختمة ليظهر وردك اليومي.</span>
                        <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/khatmah'); }}>إنشاء خطة</button></div>
                );
                return (
                    <div className="wg-center">
                        <div className="wg-kicker">{d.khatmaCard?.doneToday >= 1 ? 'الورد التالي — كمّل براحتك' : 'ورد اليوم'} · الجزء {ar(d.wird.juzStart)}{d.wird.juzEnd !== d.wird.juzStart ? `–${ar(d.wird.juzEnd)}` : ''}</div>
                        <div className="wg-big">صفحة {ar(d.wird.start)} ← {ar(d.wird.end)}</div>
                        <div className="wg-sub">{ar(d.wird.count)} صفحة في هذا الورد{d.khatmaCard?.doneToday >= 1 ? ` · أنجزت اليوم ${ar(d.khatmaCard.doneToday)} ورد (${ar(d.khatmaCard.pagesToday)} صفحة)` : ` · قرأت ${ar(Math.min(d.plan.pagesReadToday || 0, d.wird.count))} منها`}</div>
                    </div>
                );
            }
            case 'khatma-card': {
                /* «كارت الختمة الحالية»: same real model as the Home
                 * card (lib/khatma-card via useWidgetData). Actions
                 * work in the desktop window; in the studio preview
                 * «أتممت القراءة» opens the khatma page instead of
                 * mutating the plan from a preview. */
                const card = d.khatmaCard;
                if (!card || !card.hasPlan) return (
                    <div className="wg-empty"><b>لا ختمة حالية بعد</b><span>ابدأ ختمتك وسيظهر هنا ورد اليوم وتقدمك.</span>
                        <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/khatmah'); }}>ابدأ ختمة جديدة</button></div>
                );
                const ep = (x) => (x
                    ? `${x.surahName || `سورة ${ar(x.surah)}`}${x.ayah ? ` ${ar(x.ayah)}` : ''} · صفحة ${ar(x.page)}`
                    : '—');
                const t = card.today;
                return (
                    <div className="wg-khatma">
                        <div className="wg-khatma-main">
                            <div className="wg-khatma-head">
                                <div className="wg-kicker">{card.planName} · {card.doneToday >= 1 && !card.completed ? 'الورد التالي — كمّل براحتك' : 'ورد اليوم'}</div>
                                <WirdUndoControl compact undoable={card.undoable} onUndo={(e) => {
                                    stop(e);
                                    if (!preview && d.undoWird) d.undoWird();
                                    else tap('/khatmah');
                                }} />
                            </div>
                            {card.completed || !t ? (
                                <>
                                    <div className="wg-big small">مبارك! أتممت الختمة</div>
                                    <div className="wg-sub">قرأت {ar(card.read)} من {ar(card.total)} صفحة — ابدأ ختمة جديدة لتواصل.</div>
                                </>
                            ) : (
                                <>
                                    <div className="wg-khatma-range">
                                        <span>من {ep(t.from)}</span>
                                        <span>إلى {ep(t.to)}</span>
                                    </div>
                                    <WirdFirstAyah firstAyah={t.firstAyah} maxChars={64} variant="widget" />
                                    <div className="wg-sub">
                                        الجزء {ar(t.juzStart)}{t.juzEnd !== t.juzStart ? ` إلى ${ar(t.juzEnd)}` : ''} · {ar(t.count)} صفحة
                                        {card.doneToday >= 1
                                            ? ` · أنجزت اليوم ${ar(card.doneToday)} ورد${card.extraToday >= 1 ? ` · سابق ${ar(card.extraToday)} يوم` : ''}`
                                            : t.leftToday ? ` · بقي ${ar(t.leftToday)}` : ' · أتممت ورد اليوم'}
                                        {card.schedule === 'behind' ? ` · متأخر ${ar(card.behindDays)} يوم` : card.schedule === 'ahead' ? ` · سابق ${ar(card.aheadDays)} يوم` : ''}
                                    </div>
                                </>
                            )}
                            <div className="wg-progress" aria-label="تقدم الختمة">
                                <div style={{ width: `${card.percent}%` }} />
                            </div>
                            <div className="wg-sub">
                                قرأت {ar(card.read)} من {ar(card.total)} صفحة · سابقة {ar(card.previousAwrad)} · قادمة {ar(card.futureAwrad)}
                                {card.tomorrow ? ` · بكرة من صفحة ${ar(card.tomorrow.start)}` : ''}
                            </div>
                        </div>
                        <div className="wg-khatma-side">
                            <Ring percent={card.percent} label="من الختمة" sub="من الختمة" />
                            {!card.completed && t ? (
                                <div className="wg-actions wg-khatma-actions">
                                    <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap(`/quran/${t.from.surah}?wird=1`); }}>اقرأ الورد</button>
                                    <button type="button" className="wg-btn ghost" onClick={(e) => {
                                        stop(e);
                                        if (!preview && d.completeWird) d.completeWird();
                                        else tap('/khatmah');
                                    }}>{card.doneToday >= 1 ? 'أتممت هذا الورد كمان' : 'أتممت القراءة'}</button>
                                </div>
                            ) : (
                                <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/khatmah'); }}>ابدأ ختمة جديدة</button>
                            )}
                        </div>
                    </div>
                );
            }
            case 'wird-streak':
                return (
                    <div className="wg-center">
                        <Flame size={30} className="wg-flame" />
                        <div className="wg-big">{ar(d.streak)} يوم</div>
                        <div className="wg-sub">{d.plan ? 'سلسلة وردك الحالية من سجلّ الختمة' : 'ابدأ ختمة لتبدأ سلسلتك'}</div>
                    </div>
                );
            case 'adhkar': {
                const hour = new Date().getHours();
                const period = hour >= 4 && hour < 15 ? 'morning' : 'evening';
                const done = Boolean(settings.adhkar_done && settings.adhkar_done[today] && settings.adhkar_done[today][period]);
                const count = d.azkarCounts ? d.azkarCounts[period] : null;
                return (
                    <div className="wg-center">
                        {period === 'morning' ? <Sun size={30} className="wg-flame" /> : <Moon size={30} className="wg-flame" />}
                        <div className="wg-big">{period === 'morning' ? 'أذكار الصباح' : 'أذكار المساء'}</div>
                        <div className="wg-sub">{count == null ? 'من حصن الأذكار المدمج' : `${ar(count)} ذكرًا من البيانات المدمجة`}</div>
                        <div className="wg-actions">
                            <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap(`/adhkar?cat=${period}`); }}>ابدأ القراءة</button>
                            <button type="button" className={`wg-btn ghost${done ? ' on' : ''}`} aria-pressed={done}
                                onClick={(e) => {
                                    stop(e);
                                    const log = { ...(settings.adhkar_done || {}) };
                                    log[today] = { ...(log[today] || {}), [period]: !done };
                                    set('adhkar_done', log);
                                }}>{done ? 'أُتمّت اليوم ✓' : 'علّمها مُتمّة'}</button>
                        </div>
                    </div>
                );
            }
            case 'tasbih': {
                const state = normalizeTasbihState(settings.tasbih_state, today);
                const cur = tasbihCurrent(state);
                const step = (delta) => set('tasbih_state', tasbihStep(state, delta, today));
                return (
                    <div className="wg-center">
                        <div className="wg-phrase">{cur.done ? 'أتممت المسبحة ✓' : cur.name}</div>
                        <div className="wg-big">{ar(cur.count)}<span className="wg-of"> / {ar(cur.total)}</span></div>
                        <div className="wg-dots">
                            {state.counts.map((c, i) => <span key={i} className={c >= [33, 33, 34][i] ? 'done' : i === cur.index ? 'on' : ''}>{ar(c)}/{ar([33, 33, 34][i])}</span>)}
                        </div>
                        <div className="wg-actions">
                            <button type="button" className="wg-round" aria-label="إنقاص" onClick={(e) => { stop(e); step(-1); }}><Minus size={18} /></button>
                            <button type="button" className="wg-btn big" onClick={(e) => { stop(e); step(1); }}><Plus size={17} /> سبّح</button>
                            <button type="button" className="wg-round" aria-label="تصفير" onClick={(e) => { stop(e); set('tasbih_state', { counts: [0, 0, 0], date: today }); }}><RotateCcw size={16} /></button>
                        </div>
                    </div>
                );
            }
            case 'dhikr': {
                const fd = settings.free_dhikr || { count: 0, total: 0, date: '' };
                const count = fd.date === today ? Number(fd.count) || 0 : 0;
                return (
                    <div className="wg-center">
                        <div className="wg-kicker">ذكر حر · اليوم</div>
                        <div className="wg-big">{ar(count)}</div>
                        <button type="button" className="wg-btn big" onClick={(e) => {
                            stop(e);
                            set('free_dhikr', { count: count + 1, total: (Number(fd.total) || 0) + 1, date: today });
                        }}><Plus size={17} /> اذكر</button>
                        <div className="wg-sub">المجموع الكلي {ar(fd.total)}</div>
                    </div>
                );
            }
            case 'dhikr-quick': {
                const opts = instance.options || {};
                const phrase = DHIKR_QUICK_PHRASES.includes(opts.phrase) ? opts.phrase : DHIKR_QUICK_PHRASES[0];
                const count = opts.date === today ? Number(opts.count) || 0 : 0;
                return (
                    <div className="wg-center">
                        <div className="wg-phrase small">{phrase}</div>
                        <div className="wg-big">{ar(count)}</div>
                        <div className="wg-actions">
                            <button type="button" className="wg-btn big" onClick={(e) => { stop(e); if (onOptions) onOptions({ phrase, count: count + 1, date: today }); }}><Plus size={17} /> عدّ</button>
                            <button type="button" className="wg-btn ghost" onClick={(e) => {
                                stop(e);
                                const next = DHIKR_QUICK_PHRASES[(DHIKR_QUICK_PHRASES.indexOf(phrase) + 1) % DHIKR_QUICK_PHRASES.length];
                                if (onOptions) onOptions({ phrase: next, count: 0, date: today });
                            }}>غيّر الذكر</button>
                        </div>
                    </div>
                );
            }
            case 'ayah':
            case 'dua-day': {
                const item = def.id === 'ayah' ? d.ayah : d.dua;
                if (!item || !item.text) return (
                    <div className="wg-empty"><b>{def.label}</b><span>جارٍ تحميل النص من بيانات المصحف المدمجة…</span></div>
                );
                return (
                    <div className="wg-ayah">
                        {item.theme ? <div className="wg-kicker">{item.theme}</div> : null}
                        <p className="wg-ayah-text">{item.text}</p>
                        <div className="wg-sub">{item.reference}</div>
                    </div>
                );
            }
            case 'qibla': {
                const lat = Number(settings.prayer_lat); const lon = Number(settings.prayer_lon);
                const bearing = settings.prayer_lat !== '' && settings.prayer_lat != null ? qiblaBearing(lat, lon) : null;
                if (bearing == null) return noLocation;
                return (
                    <div className="wg-split">
                        <svg className="wg-compass" viewBox="0 0 100 100" aria-hidden="true">
                            <circle cx="50" cy="50" r="46" className="wg-compass-ring" />
                            <text x="50" y="16" className="wg-compass-n">ش</text>
                            <g transform={`rotate(${bearing} 50 50)`}>
                                <path d="M50 12 L57 50 L50 44 L43 50 Z" className="wg-compass-needle" />
                            </g>
                            <circle cx="50" cy="50" r="4" className="wg-compass-dot" />
                        </svg>
                        <div className="wg-split-side">
                            <b>{ar(Math.round(bearing))}° {compassPoint(bearing)}</b>
                            <span>{settings.prayer_location_name || 'من موقعك المضبوط'}</span>
                            <span>إلى مكة {ar(Math.round(distanceKm(lat, lon) || 0))} كم</span>
                        </div>
                    </div>
                );
            }
            case 'hijri':
                return (
                    <div className="wg-center">
                        <div className="wg-kicker">{d.calendar?.weekday || ''}</div>
                        <div className="wg-big small">{d.calendar?.hijri || '—'}</div>
                        <div className="wg-sub" dir="ltr">{d.calendar?.gregorian || ''}</div>
                    </div>
                );
            case 'hijri-month': {
                const grid = hijriMonthGrid();
                if (!grid) return <div className="wg-empty"><b>شهر هجري</b><span>التقويم الهجري غير متاح في هذه البيئة.</span></div>;
                return (
                    <div className="wg-month">
                        <div className="wg-kicker">{grid.label}</div>
                        <div className="wg-month-grid">
                            {['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'].map((w) => <span key={w} className="wg-month-head">{w}</span>)}
                            {Array.from({ length: grid.firstWeekday }).map((_, i) => <span key={`e${i}`} />)}
                            {grid.days.map((day) => (
                                <span key={day.hijriDay} className={day.today ? 'today' : ''}>{ar(day.hijriDay)}</span>
                            ))}
                        </div>
                    </div>
                );
            }
            case 'continue': {
                const page = d.reader?.page || 1;
                return (
                    <div className="wg-center">
                        <BookOpen size={28} className="wg-flame" />
                        <div className="wg-big small">صفحة {ar(page)}</div>
                        <div className="wg-sub">سورة رقم {ar(d.reader?.surah || surahOfPage(page))} · من آخر موضع قراءة</div>
                        <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap(`/quran?page=${page}`); }}>تابع القراءة</button>
                    </div>
                );
            }
            case 'summary': {
                const prayers = prayerDayDone(settings.prayer_log, today);
                const adh = settings.adhkar_done?.[today] || {};
                const wirdToday = d.plan ? Math.min(d.plan.pagesReadToday || 0, d.wird?.count || 0) : 0;
                const wirdTotal = d.wird?.count || 0;
                const rows = [
                    ['الصلوات', prayers, 5],
                    ['الأذكار', (adh.morning ? 1 : 0) + (adh.evening ? 1 : 0), 2],
                    ['الورد (صفحات)', wirdToday, wirdTotal],
                ];
                return (
                    <div className="wg-summary">
                        <div className="wg-kicker">{d.calendar?.weekday || 'اليوم'} · {d.calendar?.hijri || ''}</div>
                        {rows.map(([label, done, total]) => (
                            <div key={label} className="wg-summary-row">
                                <span>{label}</span>
                                <div className="wg-progress grow"><div style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
                                <b>{ar(done)}/{ar(total)}</b>
                            </div>
                        ))}
                        {prayer ? (
                            <div className="wg-row wg-glass">
                                <span>التالية: {PRAYER_LABELS[prayer.nextPrayer] || '—'} · {prayer[prayer.nextPrayer] || ''}</span>
                                <b dir="ltr">{(() => { const r = remainingSeconds(prayer.nextPrayerAt); return r == null ? '--:--:--' : formatCountdown(r).text; })()}</b>
                            </div>
                        ) : <div className="wg-sub">اضبط موقع الصلاة لعرض التالية</div>}
                        <div className="wg-sub">سلسلة الورد {ar(d.streak)} يوم · بقي من الختمة {ar(d.remaining)} صفحة</div>
                    </div>
                );
            }
            case 'friday-kahf': {
                const dow = new Date().getDay();
                const isFriday = dow === 5;
                const days = (5 - dow + 7) % 7;
                return (
                    <div className="wg-center">
                        <BookOpen size={28} className="wg-flame" />
                        <div className="wg-big small">{isFriday ? 'اليوم الجمعة' : `بعد ${ar(days)} ${days === 1 ? 'يوم' : 'أيام'}`}</div>
                        <div className="wg-sub">{isFriday ? 'اقرأ سورة الكهف من المصحف' : 'سورة الكهف يوم الجمعة'}</div>
                        <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/quran/18'); }}>افتح سورة الكهف</button>
                    </div>
                );
            }
            case 'fasting-tracker': {
                const log = settings.fasting_log || {};
                const done = Boolean(log[today]);
                return (
                    <div className="wg-center">
                        <Moon size={28} className="wg-flame" />
                        <div className="wg-big small">{done ? 'صائم اليوم ✓' : 'صيام اليوم؟'}</div>
                        <div className="wg-sub">هذا الشهر {ar(logMonthCount(log))} يوم · سلسلة {ar(logStreak(log))}</div>
                        <button type="button" className={`wg-btn${done ? ' ghost on' : ''}`} aria-pressed={done}
                            onClick={(e) => { stop(e); set('fasting_log', toggleLogDay(log, today, !done)); }}>
                            {done ? 'إلغاء التسجيل' : 'سجّل صيام اليوم'}
                        </button>
                    </div>
                );
            }
            case 'daily-intention': {
                const inten = settings.daily_intention || {};
                const text = inten.date === today ? inten.text : '';
                return (
                    <div className="wg-center">
                        <PenLine size={26} className="wg-flame" />
                        {text ? <div className="wg-intention">«{text}»</div>
                            : <div className="wg-sub">لم تكتب نية اليوم بعد — اضغط لكتابتها في الاستوديو</div>}
                        <button type="button" className="wg-btn ghost" onClick={(e) => { stop(e); tap('/widgets'); }}>{text ? 'عدّل النية' : 'اكتب نيتك'}</button>
                    </div>
                );
            }
            case 'sadaqah-reminder': {
                const log = settings.sadaqah_log || {};
                const done = Boolean(log[today]);
                return (
                    <div className="wg-center">
                        <Heart size={28} className="wg-flame" />
                        <div className="wg-big small">{done ? 'تصدّقت اليوم ✓' : 'صدقة اليوم'}</div>
                        <div className="wg-sub">هذا الشهر {ar(logMonthCount(log))} يوم صدقة</div>
                        <button type="button" className={`wg-btn${done ? ' ghost on' : ''}`} aria-pressed={done}
                            onClick={(e) => { stop(e); set('sadaqah_log', toggleLogDay(log, today, !done)); }}>
                            {done ? 'إلغاء التسجيل' : 'علّمها تمّت'}
                        </button>
                    </div>
                );
            }
            case 'good-deed-checklist': {
                const log = settings.good_deeds_log || {};
                const doneIds = Array.isArray(log[today]) ? log[today] : [];
                const toggle = (id) => {
                    const next = doneIds.includes(id) ? doneIds.filter((x) => x !== id) : [...doneIds, id];
                    set('good_deeds_log', { ...log, [today]: next });
                };
                return (
                    <div className="wg-checklist">
                        {GOOD_DEEDS.map((deed) => (
                            <button key={deed.id} type="button" className={doneIds.includes(deed.id) ? 'done' : ''}
                                aria-pressed={doneIds.includes(deed.id)}
                                onClick={(e) => { stop(e); toggle(deed.id); }}>
                                <span className="wg-check">{doneIds.includes(deed.id) ? '✓' : ''}</span>{deed.label}
                            </button>
                        ))}
                        <div className="wg-sub">أنجزت {ar(doneIds.length)} من {ar(GOOD_DEEDS.length)} اليوم</div>
                    </div>
                );
            }
            case 'prayer-streak': {
                const log = settings.prayer_log || {};
                const day = log[today] || {};
                const toggle = (k) => set('prayer_log', { ...log, [today]: { ...day, [k]: !day[k] } });
                return (
                    <div className="wg-prayers">
                        <div className="wg-row">
                            <span className="wg-kicker">صلوات اليوم</span>
                            <span className="wg-streak"><Flame size={14} /> سلسلة {ar(prayerStreak(log))} يوم</span>
                        </div>
                        <div className="wg-prayer-grid">
                            {FARD_KEYS.map((k) => (
                                <button key={k} type="button" className={day[k] ? 'done' : ''} aria-pressed={Boolean(day[k])}
                                    onClick={(e) => { stop(e); toggle(k); }}>
                                    {PRAYER_LABELS[k]}{day[k] ? ' ✓' : ''}
                                </button>
                            ))}
                        </div>
                        <div className="wg-sub">علّم كل صلاة بعد أدائها — تُحفظ في الإعدادات</div>
                    </div>
                );
            }
            case 'quran-listen':
                return (
                    <div className="wg-empty">
                        <Headphones size={28} className="wg-flame" />
                        <b>استمع للقرآن</b>
                        <span>لا سجلّ استماع محفوظ بعد — اضغط لفتح القراء والاستماع.</span>
                        <button type="button" className="wg-btn" onClick={(e) => { stop(e); tap('/reciters'); }}>فتح القراء</button>
                    </div>
                );
            default:
                return <div className="wg-empty"><b>{def.label}</b></div>;
        }
    })();

    /* Scene palettes are cinematic and mostly dark: ink follows the
     * scene (not only the preset) so every pairing stays legible. */
    const sceneDark = bg.scene === 'none' ? preset.light : bg.dark !== false;
    const style = {
        '--wg-base': preset.base,
        '--wg-base2': preset.base2,
        '--wg-glass': sceneDark ? 'rgba(8,18,24,.46)' : 'rgba(255,250,236,.58)',
        '--wg-ink': sceneDark ? '#f7efdb' : '#3d2f16',
        '--wg-ink2': sceneDark ? 'rgba(240,232,210,.82)' : '#6d5a33',
        '--wg-accent': preset.accent,
        '--wg-accent2': sceneDark ? '#f5dd9a' : preset.accent2,
        '--wg-scene-opacity': instance.bgStrength ?? 0.95,
    };
    const isNextDesign = def.id === 'next' && Boolean(prayer);
    return (
        <div
            className={`wg-card wg-size-${instance.size || def.size} wg-widget-${def.id}${isNextDesign ? ` wg-next-design-${nextDesignById(instance.options?.nextDesign).id}` : ''}${sceneDark ? ' wg-dark-scene' : ' wg-light-scene'}${preview ? ' wg-preview' : ''}`}
            style={style}
            role={preview ? undefined : 'button'}
            tabIndex={preview ? undefined : 0}
            aria-label={def.label}
            onClick={() => { if (!preview) tap(def.tap); }}
            onKeyDown={(e) => { if (!preview && e.key === 'Enter') tap(def.tap); }}
        >
            {!isNextDesign && (
                <>
                    <div className="wg-scene-wrap"><WidgetScene background={bg} preset={preset} /></div>
                    <div className="wg-scrim" aria-hidden="true" />
                    <div className="wg-frame" aria-hidden="true" />
                </>
            )}
            {/* next-prayer carries its own eyebrow — no duplicate title */}
            {def.id !== 'next' && (
                <header className="wg-head">
                    <span className="wg-icon"><Icon size={16} /></span>
                    <span className="wg-title">{def.label}</span>
                    {def.status === 'empty' ? <span className="wg-badge">حالة فارغة صريحة</span> : null}
                </header>
            )}
            <div className="wg-body">{content}</div>
            {!isNextDesign && (
                <footer className="wg-foot">
                    <span>آخر تحديث {timeAr(d.updatedAt)}</span>
                </footer>
            )}
        </div>
    );
}
