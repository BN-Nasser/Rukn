import React, { useEffect, useState } from 'react';
import { Minus, Square, X, CalendarDays, Search } from 'lucide-react';
import { navigate } from '../lib/router';
import * as bridge from '../lib/bridge';
import { useSettings } from '../lib/hooks';
import logo from '../assets/logo-2.png';

export default function Titlebar() {
    const { settings } = useSettings();
    const [cal, setCal] = useState(null);
    const [q, setQ] = useState('');

    useEffect(() => {
        bridge.calendar().then(setCal).catch(() => {});
    }, []);

    const dark = settings ? settings.dark_mode : true;

    return (
        <header className="titlebar">
            <div className="titlebar-brand">
                <div className="titlebar-logo"><img src={logo} alt="شعار رُكن" draggable={false} /></div>
                <div className="titlebar-title">رُكن</div>
            </div>
            <form className="titlebar-search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate('/search?q=' + encodeURIComponent(q.trim())); }}>
                <Search size={14} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في المكتبة كلها…" aria-label="بحث شامل" />
            </form>
            {cal ? (
                <div className="titlebar-date">
                    <CalendarDays size={13} />
                    <span>{cal.weekday} · {cal.hijri}</span>
                </div>
            ) : null}
            <div className="win-controls" style={{ marginInlineStart: 'auto' }}>
                <button className="win-btn" onClick={() => bridge.win.minimize()} aria-label="تصغير">
                    <Minus size={15} />
                </button>
                <button className="win-btn" onClick={() => bridge.win.toggleMaximize()} aria-label="تكبير">
                    <Square size={13} />
                </button>
                <button className="win-btn close" onClick={() => bridge.win.close()} aria-label="إغلاق">
                    <X size={16} />
                </button>
            </div>
        </header>
    );
}
