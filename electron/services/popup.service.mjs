/* Rukn 1.1.6 — periodic pop-up notifications (الرسائل المنبثقة الدورية).
 *
 * A main-process timer rotates randomly through the enabled pool
 * (bundled adhkar / Hisn duas / the user's own adhkar & du'as) and shows
 * each one as a native system Notification — Linux desktop notification
 * (top of the screen) and Windows toast alike. Clicking the notification
 * dismisses it and brings the app to the front, opening the related
 * dhikr (or the "أذكاري وأدعيتي" page for a custom dua).
 *
 * - Fires only while the app is running (minimized included).
 * - Never repeats the previous item; respects quiet hours and the
 *   interval from settings.popup_notifications (master switch OFF by
 *   default — pop-ups never start on their own).
 * - If the OS has no notification daemon (Notification unsupported or
 *   the show call fails), the message falls back to the in-app alert
 *   popup so the user still sees it.
 */

import { Notification } from 'electron';
import logger from '../core/logger.mjs';
import { read as readDataset } from './data.service.mjs';
import {
    normalizePopupSettings,
    buildPopupPool,
    pickNextPopup,
    isQuietNow,
} from '../../renderer/src/lib/popup.js';

const TICK_MS = 30_000;
const BODY_MAX = 220;

function truncate(text, max) {
    const t = String(text || '').trim().replace(/\s+/g, ' ');
    return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

export class PopupService {
    constructor({ settings, getWin, customContent, hidden }) {
        this.settings = settings;
        this.getWin = getWin;
        this.customContent = customContent;
        /* Rukn 1.1.11: hidden custom items never appear in pop-ups. */
        this.hidden = hidden || null;
        this._interval = null;
        this._lastFireAt = 0;
        this._lastId = null;
        this._paused = false; /* Rukn 1.1.13 (tray): pause from the tray menu */
    }

    start() {
        this.stop();
        /* First fire is one full interval after boot — never immediately
         * on launch. */
        this._lastFireAt = Date.now();
        this._interval = setInterval(() => this._tick(), TICK_MS);
        this._interval.unref();
        logger.info('popup service started');
    }

    stop() {
        if (this._interval) clearInterval(this._interval);
        this._interval = null;
    }

    reload() {
        /* Rukn 1.1.13 (tray): a settings change must not silently
         * un-pause the user — stay stopped while paused. */
        if (this._paused === true) { this.stop(); return; }
        this.start();
    }

    /* Rukn 1.1.13 (tray): pause / resume the periodic pop-ups together
     * with the adhan/adhkar notifications — one tray switch pauses all
     * of them. The _tick guard is belt & braces next to stop(). */
    setPaused(paused) {
        this._paused = paused === true;
        if (this._paused) this.stop();
        else this.start();
        return this._paused;
    }

    isPaused() {
        return this._paused === true;
    }

    _tick() {
        if (this._paused === true) return;
        const s = normalizePopupSettings(this.settings.get().popup_notifications);
        if (!s.enabled) return;
        if (isQuietNow(s)) return;
        if (Date.now() - this._lastFireAt < s.intervalMin * 60_000) return;
        this._fireNow(false);
    }

    _pool() {
        let bundled = [];
        let hisn = [];
        try { bundled = readDataset('azkar') || []; } catch (_) { /* optional */ }
        try { hisn = readDataset('hisnmuslim') || []; } catch (_) { /* optional */ }
        const custom = this.customContent ? this.customContent.list() : [];
        /* Rukn 1.1.11: hidden custom items (adhkar/du'as in scope
         * 'adhkar', biographies in scope 'seer') never enter the pool. */
        const visibleCustom = this.hidden
            ? custom.filter((it) => {
                const scope = it && it.type === 'seer' ? 'seer' : 'adhkar';
                return !this.hidden.isHidden(scope, 'custom:' + String(it.id || ''));
            })
            : custom;
        return buildPopupPool({
            bundled,
            hisn,
            customItems: visibleCustom,
            popup: this.settings.get().popup_notifications,
        });
    }

    /* Manual test from Settings — ignores the master switch and quiet
     * hours (the user asked for it right now) but still respects the
     * content toggles / categories, so the preview shows what real
     * pop-ups will contain. */
    test() {
        return this._fireNow(true);
    }

    _fireNow(manual) {
        const pool = this._pool();
        if (!pool.length) return { ok: false, reason: 'empty' };
        const entry = pickNextPopup(pool, this._lastId);
        if (!entry) return { ok: false, reason: 'empty' };
        this._lastId = entry.id;
        if (!manual) this._lastFireAt = Date.now();
        return this._show(entry);
    }

    _show(entry) {
        const title = entry.kind === 'dua'
            ? (entry.custom ? 'دعاء من أدعيتك' : 'دعاء من حصن المسلم')
            : 'تذكير: ' + (entry.categoryLabel || 'الأذكار');
        const body = truncate(entry.text, BODY_MAX);
        if (!Notification.isSupported()) {
            this._sendInApp(entry, title);
            return { ok: true, fallback: 'in-app' };
        }
        try {
            const n = new Notification({ title, body, silent: true });
            n.on('click', () => {
                const win = this.getWin();
                if (win && !win.isDestroyed()) {
                    if (win.isMinimized()) win.restore();
                    win.show();
                    win.focus();
                    if (win.webContents) win.webContents.send('navigate', entry.route);
                }
            });
            n.show();
            return { ok: true };
        } catch (e) {
            logger.warn('popup notification failed, falling back to in-app', { error: e.message });
            this._sendInApp(entry, title);
            return { ok: true, fallback: 'in-app' };
        }
    }

    /* In-app alert card (the same overlay the adhan/adhkar alerts use):
     * kind 'adhkar' + duration makes it auto-dismiss after 30 seconds. */
    _sendInApp(entry, title) {
        const win = this.getWin();
        if (!win || win.isDestroyed() || !win.webContents) return;
        win.webContents.send('notify:event', {
            id: 'popup:' + Date.now(),
            kind: 'adhkar',
            title,
            subtitle: entry.source || '',
            text: entry.text,
            source: entry.source || '',
            url: null,
            play: false,
            autoDismiss: true,
            duration: 30_000,
            navigate: entry.route,
        });
    }
}

export default PopupService;
