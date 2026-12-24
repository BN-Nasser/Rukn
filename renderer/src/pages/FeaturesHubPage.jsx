/* رفيق القراءة — four features in one dense hub (desktop-first):
 * إحصائيات القراءة · تحديات ختمة جماعية · قوائم المحاضرات · وضع التركيز.
 * Everything is local-first: stats read the existing goals/khatmah logs,
 * challenges travel as copyable codes (no server), playlists snapshot
 * real catalog lessons, focus sessions log on this device only. */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    BarChart3, Users, ListMusic, Timer, Flame, Trophy, Play, Pause,
    RotateCcw, Plus, Trash2, Search, Check, ChevronUp, ChevronDown,
    ExternalLink, Copy, Crown, Target, BookOpen, Maximize2, Sparkles,
} from 'lucide-react';
import PremiumHeader from '../components/PremiumHeader';
import * as bridge from '../lib/bridge';
import { navigate } from '../lib/router';
import { useToasts } from '../lib/hooks';
import { arNum } from '../lib/imsakiya';
import { loadGoals } from '../lib/quran-goals';
import { loadState } from '../lib/khatmah';
import { readingInsights } from '../lib/reading-insights';
import {
    loadChallenges, saveChallenges, createChallenge, addMember, checkIn,
    challengeStandings, encodeChallenge, decodeChallenge, upsertChallenge,
} from '../lib/group-challenges';
import { normalizeCatalog, searchCatalog, videoModel } from '../lib/courses';
import {
    loadPlaylists, savePlaylists, createPlaylist, itemFromLesson, addItem,
    removeItem, moveItem, toggleWatched, playlistStats, upsertPlaylist,
} from '../lib/lecture-playlists';
import {
    FOCUS_DURATIONS, createFocusTimer, startFocus, pauseFocus,
    focusRemainingMs, focusProgress, isFocusDone, formatClock,
    loadFocusSessions, saveFocusSessions, recordSession, focusStats,
} from '../lib/focus-mode';
import '../styles/features-hub.css';

const TABS = [
    { id: 'stats', label: 'إحصائياتي', icon: BarChart3 },
    { id: 'challenges', label: 'تحديات الختمة', icon: Users },
    { id: 'playlists', label: 'قوائم المحاضرات', icon: ListMusic },
    { id: 'focus', label: 'وضع التركيز', icon: Timer },
];
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function StatCard({ icon: Icon, value, label, gold }) {
    return (
        <div className="fh-stat">
            <Icon size={19} color={gold ? 'var(--gold)' : 'var(--accent)'} />
            <b>{value}</b><span>{label}</span>
        </div>
    );
}

/* ---------------- إحصائيات القراءة ---------------- */
function StatsTab({ focusMinutes }) {
    const insights = useMemo(() => {
        let plan = null;
        try { plan = loadState().plan; } catch (_) { /* no plan yet */ }
        return readingInsights(loadGoals(), { plan, focusMinutes });
    }, [focusMinutes]);
    const maxWeekday = Math.max(1, ...insights.weekdayAvg);

    if (!insights.hasData) {
        return (
            <section className="fh-card fh-empty">
                <BookOpen size={34} color="var(--gold)" />
                <h3>لسه مفيش قراءة متسجلة</h3>
                <p>افتح المصحف واقرأ شوية — الصفحة بتتحسب بعد ما تقف عليها نحو ٨ ثوانٍ، وإحصائياتك هتظهر هنا على طول.</p>
                <button className="btn btn-primary" onClick={() => navigate('/quran')}>افتح المصحف وابدأ</button>
            </section>
        );
    }
    return (
        <div className="fh-grid">
            <div className="fh-stats-row">
                <StatCard icon={BookOpen} value={arNum(insights.totalPages)} label="صفحة قرأتها" />
                <StatCard icon={Flame} value={`${arNum(insights.consistency30)}٪`} label="انتظام آخر ٣٠ يوم" gold />
                <StatCard icon={BarChart3} value={arNum(insights.avgPerActiveDay)} label="متوسط صفحات يوم القراءة" />
                <StatCard icon={Trophy} value={insights.bestDay ? arNum(insights.bestDay.count) : '—'} label={insights.bestDay ? `أفضل يوم · ${insights.bestDay.key}` : 'أفضل يوم'} gold />
                <StatCard icon={Timer} value={arNum(insights.focusMinutes)} label="دقيقة تركيز" />
            </div>

            <section className="fh-card fh-span2">
                <h3>خريطة قراءتك — آخر ١٢ أسبوع</h3>
                <div className="fh-heat" role="img" aria-label={`قرأت ${insights.last30} صفحة في آخر ٣٠ يوم`}>
                    {insights.heatmap.map((d) => (
                        <span key={d.key} className={`fh-cell l${d.level}`} title={`${d.key}: ${arNum(d.count)} صفحة`} />
                    ))}
                </div>
                <p className="fh-note">آخر ٧ أيام: <b>{arNum(insights.last7)}</b> صفحة · آخر ٣٠ يوم: <b>{arNum(insights.last30)}</b> صفحة · صفحات مختلفة: <b>{arNum(insights.distinctPages)}</b> من ٦٠٤</p>
            </section>

            <section className="fh-card">
                <h3>إيقاع الأسبوع</h3>
                {insights.weekdayAvg.map((avg, i) => (
                    <div key={WEEKDAYS[i]} className={`fh-bar-row${i === insights.bestWeekday ? ' best' : ''}`}>
                        <span>{WEEKDAYS[i]}</span>
                        <div className="fh-bar"><i style={{ width: `${Math.round((avg / maxWeekday) * 100)}%` }} /></div>
                        <b>{arNum(avg)}</b>
                    </div>
                ))}
                <p className="fh-note">أقوى أيامك: <b>{WEEKDAYS[insights.bestWeekday]}</b> — خلّي وردك الأكبر فيه.</p>
            </section>

            <section className="fh-card">
                <h3>توقّع الختمة</h3>
                {insights.forecastDate ? (
                    <>
                        <div className="fh-forecast">{insights.forecastDate}</div>
                        <p className="fh-note">بمعدّل <b>{arNum(insights.pacePerDay)}</b> صفحة في اليوم (آخر أسبوعين) هتخلّص اللي باقي (<b>{arNum(insights.remaining)}</b> صفحة) بعد نحو <b>{arNum(insights.forecastDays)}</b> يوم، بإذن الله.</p>
                    </>
                ) : <p className="fh-note">اقرأ كام يوم ورا بعض وهنحسب لك ميعاد ختمة متوقّع على إيقاعك الحقيقي.</p>}
                <div className="fh-milestones">
                    {insights.milestones.map((m) => (
                        <span key={m.id} className={`fh-badge${m.done ? ' done' : ''}`}>
                            {m.done ? <Check size={13} /> : <Sparkles size={13} />}{m.label}
                        </span>
                    ))}
                </div>
            </section>

            <section className="fh-card fh-span2">
                <h3>تغطية الأجزاء — صفحات مختلفة قرأتها من كل جزء</h3>
                <div className="fh-juz">
                    {insights.juzCoverage.map((j) => (
                        <div key={j.juz} className="fh-juz-cell" title={`الجزء ${j.juz}: ${j.read} من ${j.span} صفحة`}>
                            <i style={{ height: `${Math.max(4, j.pct)}%` }} />
                            <span>{arNum(j.juz)}</span>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}

/* ---------------- تحديات الختمة الجماعية ---------------- */
function ChallengesTab() {
    const { toast } = useToasts();
    const [list, setList] = useState(() => loadChallenges());
    const [activeId, setActiveId] = useState(() => (loadChallenges()[0] || {}).id || null);
    const [form, setForm] = useState({ name: '', days: 30, dailyPages: 20, members: '' });
    const [newMember, setNewMember] = useState('');
    const [pages, setPages] = useState({});
    const [importCode, setImportCode] = useState('');

    const persist = (next) => setList(saveChallenges(next));
    const active = list.find((c) => c.id === activeId) || list[0] || null;
    const standings = useMemo(() => (active ? challengeStandings(active) : null), [active]);

    const create = () => {
        const c = createChallenge({
            name: form.name, days: Number(form.days), dailyPages: Number(form.dailyPages),
            memberNames: form.members.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
        });
        if (!c) { toast('اكتب اسم التحدي أولاً', 'err'); return; }
        persist(upsertChallenge(list, c));
        setActiveId(c.id);
        setForm({ name: '', days: 30, dailyPages: 20, members: '' });
        toast('اتعمل التحدي — يلا بينا على الختمة');
    };
    const update = (next, error) => {
        if (error) { toast(error, 'err'); return false; }
        persist(upsertChallenge(list, next));
        return true;
    };
    const copyCode = async () => {
        try { await navigator.clipboard.writeText(encodeChallenge(active)); toast('اتنسخ كود التحدي — ابعته لصحابك يلصقوه هنا'); }
        catch (_) { toast('تعذر النسخ، جرّب تاني', 'err'); }
    };
    const importChallenge = () => {
        const { challenge, error } = decodeChallenge(importCode);
        if (error) { toast(error, 'err'); return; }
        persist(upsertChallenge(list, challenge));
        setActiveId(challenge.id);
        setImportCode('');
        toast('تم استيراد التحدي وترتيبه محدّث');
    };

    return (
        <div className="fh-grid">
            <section className="fh-card">
                <h3>تحدي جديد</h3>
                <label className="fh-label">اسم التحدي<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="ختمة رمضان مع الصحاب" /></label>
                <div className="fh-form-row">
                    <label className="fh-label">المدة (يوم)<input className="input" type="number" min="1" max="365" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></label>
                    <label className="fh-label">صفحات كل يوم<input className="input" type="number" min="1" max="604" value={form.dailyPages} onChange={(e) => setForm({ ...form, dailyPages: e.target.value })} /></label>
                </div>
                <label className="fh-label">الأعضاء (افصل بينهم بفاصلة)<input className="input" value={form.members} onChange={(e) => setForm({ ...form, members: e.target.value })} placeholder="أنا، أحمد، سارة" /></label>
                <button className="btn btn-primary" onClick={create} disabled={!form.name.trim()}><Plus size={16} /> ابدأ التحدي</button>
                <hr className="fh-hr" />
                <label className="fh-label">عندك كود من صاحبك؟ الصقه هنا
                    <textarea className="input fh-code" rows={2} value={importCode} onChange={(e) => setImportCode(e.target.value)} placeholder="RUKN-CH1.…" />
                </label>
                <button className="btn btn-ghost" onClick={importChallenge} disabled={!importCode.trim()}>استيراد التحدي</button>
                <p className="fh-note">من غير حسابات ولا سيرفر: التحدي بيتنقل بكود تنسخه وتبعته، وكل واحد يسجّل صفحاته على جهازه ويبعت الكود المحدّث.</p>
            </section>

            <section className="fh-card fh-span2">
                {list.length > 1 ? (
                    <div className="fh-chips">
                        {list.map((c) => (
                            <button key={c.id} className={`chip${active && c.id === active.id ? ' active' : ''}`} onClick={() => setActiveId(c.id)}>{c.name}</button>
                        ))}
                    </div>
                ) : null}
                {!standings ? (
                    <div className="fh-empty"><Users size={32} color="var(--gold)" /><h3>لسه مفيش تحديات</h3><p>اعمل أول تحدي وادعُ أهلك وصحابك تختموا سوا.</p></div>
                ) : (
                    <>
                        <div className="fh-ch-head">
                            <div>
                                <h3>{standings.challenge.name}</h3>
                                <p className="fh-note">الهدف {arNum(standings.target)} صفحة · {arNum(standings.challenge.dailyPages)} كل يوم · فاضل {arNum(standings.daysLeft)} يوم · النهاية {standings.deadline}{standings.ended ? ' · التحدي خلص' : ''}</p>
                            </div>
                            <div className="fh-ch-actions">
                                <button className="btn btn-ghost btn-sm" onClick={copyCode}><Copy size={14} /> كود المشاركة</button>
                                <button className="btn btn-ghost btn-sm" aria-label="حذف التحدي" onClick={() => { persist(list.filter((c) => c.id !== active.id)); setActiveId(null); }}><Trash2 size={14} /></button>
                            </div>
                        </div>
                        <div className="fh-leaderboard">
                            {standings.rows.map((r) => (
                                <div key={r.name} className={`fh-row${r.rank === 1 ? ' leader' : ''}`}>
                                    <span className="fh-rank">{r.rank === 1 ? <Crown size={17} color="var(--gold)" /> : arNum(r.rank)}</span>
                                    <div className="fh-row-main">
                                        <b>{r.name}{r.finished ? ' · خلّص الهدف' : ''}</b>
                                        <div className="fh-bar"><i style={{ width: `${r.pct}%` }} /></div>
                                        <span className="fh-note">{arNum(r.pages)} صفحة · {arNum(r.pct)}٪ · {r.delta >= 0 ? `قدّام الجدول بـ${arNum(r.delta)}` : `ورا الجدول بـ${arNum(-r.delta)}`} · النهاردة {arNum(r.todayPages)}</span>
                                    </div>
                                    <span className="fh-checkin">
                                        <input className="input" type="number" min="1" max="604" placeholder="صفحات"
                                            value={pages[r.name] || ''} onChange={(e) => setPages({ ...pages, [r.name]: e.target.value })} aria-label={`صفحات ${r.name} النهاردة`} />
                                        <button className="btn btn-primary btn-sm" onClick={() => {
                                            const res = checkIn(active, r.name, Number(pages[r.name]));
                                            if (update(res.challenge, res.error)) { setPages({ ...pages, [r.name]: '' }); toast(`اتسجلت صفحات ${r.name} — ربنا يتقبل`); }
                                        }}>سجّل</button>
                                    </span>
                                </div>
                            ))}
                            {!standings.rows.length ? <p className="fh-note">ضيف أول عضو عشان لوحة الصدارة تشتغل.</p> : null}
                        </div>
                        <div className="fh-form-row">
                            <input className="input" value={newMember} onChange={(e) => setNewMember(e.target.value)} placeholder="اسم عضو جديد" aria-label="اسم عضو جديد" />
                            <button className="btn btn-ghost" onClick={() => {
                                const res = addMember(active, newMember);
                                if (update(res.challenge, res.error)) setNewMember('');
                            }}><Plus size={15} /> ضيف عضو</button>
                        </div>
                    </>
                )}
            </section>
        </div>
    );
}

/* ---------------- قوائم المحاضرات ---------------- */
function PlaylistsTab() {
    const { toast } = useToasts();
    const [list, setList] = useState(() => loadPlaylists());
    const [activeId, setActiveId] = useState(() => (loadPlaylists()[0] || {}).id || null);
    const [name, setName] = useState('');
    const [catalog, setCatalog] = useState(null);
    const [query, setQuery] = useState('');
    const [catalogError, setCatalogError] = useState('');

    useEffect(() => {
        let alive = true;
        bridge.data('courses')
            .then((raw) => { if (alive) setCatalog(normalizeCatalog(raw)); })
            .catch(() => { if (alive) setCatalogError('تعذّر تحميل كتالوج الدورات'); });
        return () => { alive = false; };
    }, []);

    const persist = (next) => setList(savePlaylists(next));
    const active = list.find((p) => p.id === activeId) || list[0] || null;
    const stats = active ? playlistStats(active) : null;
    const results = useMemo(() => {
        if (!catalog) return [];
        if (!query.trim()) {
            /* Suggestions fill the panel and make adding one tap away. */
            return catalog.people.flatMap((person) => person.courses.slice(0, 2)
                .map((course) => ({ person, course, video: course.videos[0] })))
                .filter((r) => r.video).slice(0, 6);
        }
        return searchCatalog(catalog, query).videos.slice(0, 12);
    }, [catalog, query]);

    const create = () => {
        const p = createPlaylist(name);
        if (!p) { toast('اكتب اسم القائمة أولاً', 'err'); return; }
        persist(upsertPlaylist(list, p));
        setActiveId(p.id); setName('');
    };
    const updateActive = (next) => persist(upsertPlaylist(list, next));
    const addLesson = (person, course, video) => {
        if (!active) { toast('اعمل قائمة الأول وبعدين ضيف لها', 'err'); return; }
        const item = itemFromLesson(videoModel(person, course, video), { personName: person.name, courseTitle: course.title });
        const res = addItem(active, item);
        if (res.error) { toast(res.error, 'err'); return; }
        updateActive(res.playlist);
        toast('اتضافت المحاضرة لقائمتك');
    };

    return (
        <div className="fh-grid">
            <section className="fh-card">
                <h3>قوائمك</h3>
                <div className="fh-form-row">
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="قائمة جديدة: سلسلة الجمعة" aria-label="اسم القائمة الجديدة" />
                    <button className="btn btn-primary" onClick={create} disabled={!name.trim()}><Plus size={15} /> إنشاء</button>
                </div>
                <div className="fh-playlists">
                    {list.map((p) => {
                        const s = playlistStats(p);
                        return (
                            <button key={p.id} className={`fh-playlist${active && p.id === active.id ? ' active' : ''}`} onClick={() => setActiveId(p.id)}>
                                <ListMusic size={18} color="var(--gold)" />
                                <span><b>{p.name}</b><small>{arNum(s.total)} محاضرة · سمعت {arNum(s.watched)} · {arNum(s.pct)}٪</small></span>
                            </button>
                        );
                    })}
                    {!list.length ? <p className="fh-note">لسه مفيش قوائم — اعمل واحدة وجمّع فيها محاضراتك المفضلة من أي شيخ.</p> : null}
                </div>
                <hr className="fh-hr" />
                <h3>ضيف محاضرة{query.trim() ? '' : ' — اقتراحات من الكتالوج'}</h3>
                <div className="fh-search">
                    <Search size={16} />
                    <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="دوّر باسم المحاضرة…" aria-label="بحث في المحاضرات" />
                </div>
                {catalogError ? <p className="fh-note">{catalogError}</p> : null}
                {!catalog && !catalogError ? <p className="fh-note">بنحمّل كتالوج الدورات…</p> : null}
                <div className="fh-results">
                    {results.map(({ person, course, video }) => (
                        <div key={`${person.id}/${course.id}/${video.videoId || video.id}`} className="fh-result">
                            <span><b>{video.title}</b><small>{person.name} · {course.title}</small></span>
                            <button className="btn btn-ghost btn-sm" onClick={() => addLesson(person, course, video)}><Plus size={14} /> ضيف</button>
                        </div>
                    ))}
                    {catalog && query.trim() && !results.length ? <p className="fh-note">مفيش نتائج لـ«{query}» — جرّب كلمة تانية.</p> : null}
                </div>
            </section>

            <section className="fh-card fh-span2">
                {!active ? (
                    <div className="fh-empty"><ListMusic size={32} color="var(--gold)" /><h3>اختار قائمة أو اعمل واحدة</h3><p>رتّب محاضراتك، علّم على اللي سمعته، وكمّل من حيث وقفت.</p></div>
                ) : (
                    <>
                        <div className="fh-ch-head">
                            <div>
                                <h3>{active.name}</h3>
                                <p className="fh-note">{arNum(stats.watched)} من {arNum(stats.total)} محاضرة · {arNum(stats.pct)}٪{stats.done ? ' · خلّصت القائمة كلها، تقبل الله' : ''}</p>
                            </div>
                            <button className="btn btn-ghost btn-sm" aria-label="حذف القائمة" onClick={() => { persist(list.filter((p) => p.id !== active.id)); setActiveId(null); }}><Trash2 size={14} /> حذف القائمة</button>
                        </div>
                        <div className="fh-bar fh-bar-lg"><i style={{ width: `${stats.pct}%` }} /></div>
                        {stats.next ? (
                            <div className="fh-next">
                                <Target size={18} color="var(--accent)" />
                                <span><b>التالي:</b> {stats.next.title}<small>{stats.next.personName} · {stats.next.courseTitle}</small></span>
                                {stats.next.sourceUrl ? (
                                    <button className="btn btn-primary btn-sm" onClick={() => bridge.openExternal(stats.next.sourceUrl)}><Play size={14} /> اسمع دلوقتي</button>
                                ) : null}
                            </div>
                        ) : null}
                        <div className="fh-items">
                            {active.items.map((it, idx) => (
                                <div key={it.key} className={`fh-item${it.watched ? ' watched' : ''}`}>
                                    <button className="fh-check" aria-label={it.watched ? 'إلغاء علامة الاستماع' : 'علّم كمسموعة'} aria-pressed={it.watched}
                                        onClick={() => updateActive(toggleWatched(active, it.key))}>
                                        {it.watched ? <Check size={15} /> : arNum(idx + 1)}
                                    </button>
                                    <span className="fh-item-main"><b>{it.title}</b><small>{it.personName} · {it.courseTitle}</small></span>
                                    <span className="fh-item-actions">
                                        <button className="btn btn-icon btn-ghost" aria-label="قدّم المحاضرة" onClick={() => updateActive(moveItem(active, it.key, -1))}><ChevronUp size={15} /></button>
                                        <button className="btn btn-icon btn-ghost" aria-label="أخّر المحاضرة" onClick={() => updateActive(moveItem(active, it.key, 1))}><ChevronDown size={15} /></button>
                                        {it.personId && it.courseId ? (
                                            <button className="btn btn-icon btn-ghost" aria-label="افتح الدورة" onClick={() => navigate(`/courses/${encodeURIComponent(it.personId)}/${encodeURIComponent(it.courseId)}`)}><ExternalLink size={15} /></button>
                                        ) : null}
                                        <button className="btn btn-icon btn-ghost" aria-label="شيل من القائمة" onClick={() => updateActive(removeItem(active, it.key))}><Trash2 size={15} /></button>
                                    </span>
                                </div>
                            ))}
                            {!active.items.length ? <p className="fh-note">القائمة فاضية — دوّر على محاضرة على الشمال وضيفها.</p> : null}
                        </div>
                    </>
                )}
            </section>
        </div>
    );
}

/* ---------------- وضع التركيز ---------------- */
function FocusTab({ sessions, setSessions }) {
    const { toast } = useToasts();
    const [timer, setTimer] = useState(() => createFocusTimer(25, 'ورد النهاردة'));
    const [, setTick] = useState(0);
    const [pages, setPages] = useState('');
    const doneRef = useRef(false);
    const stats = focusStats(sessions);
    const remaining = focusRemainingMs(timer);
    const progress = focusProgress(timer);
    const R = 84;
    const circumference = 2 * Math.PI * R;

    useEffect(() => {
        if (!timer.running) return undefined;
        const id = setInterval(() => setTick((t) => t + 1), 500);
        return () => clearInterval(id);
    }, [timer.running]);
    useEffect(() => {
        if (timer.running && isFocusDone(timer) && !doneRef.current) {
            doneRef.current = true;
            setTimer((t) => pauseFocus(t));
            toast('خلصت جلسة التركيز — تقبل الله، سجّل صفحاتك لو حابب');
        }
    });

    const reset = (minutes = timer.minutes, intention = timer.intention) => {
        doneRef.current = false;
        setTimer(createFocusTimer(minutes, intention));
    };
    const finish = (completed) => {
        const elapsedMin = Math.max(1, Math.round((timer.minutes * 60000 - remaining) / 60000));
        const next = recordSession(sessions, {
            minutes: completed ? timer.minutes : elapsedMin,
            intention: timer.intention, pages: Number(pages) || 0, completed,
        });
        setSessions(saveFocusSessions(next));
        setPages('');
        reset();
        toast(completed ? 'اتسجلت الجلسة كاملة' : 'اتسجلت الجلسة باللي خلصته');
    };
    const goFullscreen = () => {
        try { document.documentElement.requestFullscreen().catch(() => {}); } catch (_) { /* desktop shell */ }
    };

    return (
        <div className="fh-grid">
            <section className="fh-card fh-focus fh-span2">
                <div className="fh-ring-wrap">
                    <svg className="fh-ring" viewBox="0 0 200 200" role="img" aria-label={`باقي ${formatClock(remaining)}`}>
                        <circle cx="100" cy="100" r={R} className="fh-ring-bg" />
                        <circle cx="100" cy="100" r={R} className="fh-ring-fg"
                            strokeDasharray={circumference}
                            strokeDashoffset={circumference * (1 - progress)} />
                    </svg>
                    <div className="fh-ring-center">
                        <b dir="ltr">{formatClock(remaining)}</b>
                        <span>{timer.intention || 'جلسة تركيز'}</span>
                    </div>
                </div>
                <div className="fh-focus-controls">
                    <div className="fh-chips" role="group" aria-label="مدة الجلسة">
                        {FOCUS_DURATIONS.map((m) => (
                            <button key={m} className={`chip${timer.minutes === m ? ' active' : ''}`}
                                onClick={() => reset(m)}>{arNum(m)} دقيقة</button>
                        ))}
                    </div>
                    <label className="fh-label">نيّتك في الجلسة دي
                        <input className="input" value={timer.intention} disabled={timer.running}
                            onChange={(e) => setTimer({ ...timer, intention: e.target.value })}
                            placeholder="ورد النهاردة، حفظ، مراجعة…" />
                    </label>
                    <div className="fh-focus-btns">
                        {timer.running ? (
                            <button className="btn btn-primary" onClick={() => setTimer(pauseFocus(timer))}><Pause size={16} /> وقّف مؤقتاً</button>
                        ) : (
                            <button className="btn btn-primary" onClick={() => { doneRef.current = false; setTimer(startFocus(timer)); }}><Play size={16} /> {progress > 0 ? 'كمّل' : 'ابدأ التركيز'}</button>
                        )}
                        <button className="btn btn-ghost" onClick={() => reset()}><RotateCcw size={15} /> من الأول</button>
                        <button className="btn btn-ghost" onClick={goFullscreen}><Maximize2 size={15} /> ملء الشاشة</button>
                        <button className="btn btn-ghost" onClick={() => navigate('/quran')}><BookOpen size={15} /> افتح المصحف</button>
                    </div>
                    <div className="fh-form-row">
                        <input className="input" type="number" min="0" max="604" value={pages}
                            onChange={(e) => setPages(e.target.value)} placeholder="قرأت كام صفحة؟ (اختياري)" aria-label="عدد الصفحات في الجلسة" />
                        <button className="btn btn-ghost" onClick={() => finish(isFocusDone(timer))}>إنهاء وتسجيل الجلسة</button>
                    </div>
                    <p className="fh-note">المؤقّت بيشتغل وانت في الصفحة دي؛ افتح المصحف في نفس النافذة وارجع له هنا. مفيش إشعارات ولا حاجة بتطلع بره جهازك.</p>
                </div>
            </section>
            <section className="fh-card">
                <h3>حصاد التركيز</h3>
                <div className="fh-focus-stats">
                    <StatCard icon={Timer} value={arNum(stats.todayMinutes)} label="دقيقة النهاردة" />
                    <StatCard icon={Flame} value={arNum(stats.weekMinutes)} label="دقيقة آخر ٧ أيام" gold />
                    <StatCard icon={Trophy} value={arNum(stats.sessions)} label="جلسة مسجلة" />
                    <StatCard icon={BookOpen} value={arNum(stats.totalPages)} label="صفحة في الجلسات" gold />
                </div>
                {sessions.slice(0, 6).map((s, i) => (
                    <div key={`${s.date}-${i}`} className="fh-session">
                        <span>{s.intention || 'جلسة تركيز'}</span>
                        <small>{s.date} · {arNum(s.minutes)} دقيقة{s.pages ? ` · ${arNum(s.pages)} صفحة` : ''}{s.completed ? '' : ' · جزئية'}</small>
                    </div>
                ))}
                {!sessions.length ? <p className="fh-note">أول جلسة هتظهر هنا — ابدأ بـ١٥ دقيقة بس.</p> : null}
            </section>
            <div className="fh-tips">
                <div className="fh-tip"><b>ابدأ صغير</b><span>١٥ دقيقة كل يوم أحسن من ساعة مرة في الأسبوع. الانتظام هو اللي بيختم.</span></div>
                <div className="fh-tip"><b>نيّة واحدة</b><span>اكتب نيّة الجلسة قبل ما تبدأ — ورد، حفظ، أو مراجعة — وخلّي الموبايل بعيد.</span></div>
                <div className="fh-tip"><b>سجّل صفحاتك</b><span>بعد الجلسة اكتب قرأت كام صفحة، وهتلاقيها في إحصائياتك وحصاد التركيز.</span></div>
            </div>
        </div>
    );
}

export default function FeaturesHubPage() {
    const [tab, setTab] = useState('stats');
    const [sessions, setSessions] = useState(() => loadFocusSessions());
    const focusMinutes = focusStats(sessions).totalMinutes;
    return (
        <div className="page fh-page">
            <PremiumHeader title="رفيق القراءة" subtitle="إحصائياتك، تحديات الختمة مع صحابك، قوائم محاضراتك، وجلسات تركيز — كلها على جهازك" />
            <nav className="fh-tabs" aria-label="أقسام رفيق القراءة">
                {TABS.map(({ id, label, icon: Icon }) => (
                    <button key={id} className={`fh-tab${tab === id ? ' active' : ''}`}
                        aria-pressed={tab === id} onClick={() => setTab(id)}>
                        <Icon size={17} />{label}
                    </button>
                ))}
            </nav>
            {tab === 'stats' ? <StatsTab focusMinutes={focusMinutes} /> : null}
            {tab === 'challenges' ? <ChallengesTab /> : null}
            {tab === 'playlists' ? <PlaylistsTab /> : null}
            {tab === 'focus' ? <FocusTab sessions={sessions} setSessions={setSessions} /> : null}
        </div>
    );
}
