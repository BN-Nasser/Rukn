/* Background reminders (adhan, adhkar, daily wird) as local notifications scheduled
 * with the Android alarm service for the next days; re-armed on every app start,
 * resume and relevant setting change. The adhan sound itself plays in-app (and the
 * notification uses the phone's notification sound): see the app's release notes. */
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import { computeInstants } from './prayer';
import { occasionAlerts } from '../lib/hijri-occasions';
import { lastThirdStart } from '../lib/tahajjud';

export const UPDATE_NOTIFICATION_ID = 777001;
const NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const DAYS = 6;
const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) % 1000000; };
/* Local civil day as YYYYMMDD — stable notification-id ingredient. */
const yyyymmdd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };

function wirdPlan() {
    try { const st = JSON.parse(localStorage.getItem('rukn-khatmah-v1') || 'null'); const p = st && (st.plan || null); return p || null; } catch (_) { return null; }
}

let busy = Promise.resolve();
export function scheduleAll(settings) {
    busy = busy.then(() => doSchedule(settings)).catch(() => {});
    return busy;
}

async function doSchedule(s) {
    if (!Capacitor.isNativePlatform()) return;
    const pending = await LocalNotifications.getPending();
    /* Never cancel the pending update notification (id 777001) while
     * re-arming prayer/adhkar reminders. */
    const stale = pending.notifications.filter((n) => n.id !== UPDATE_NOTIFICATION_ID);
    if (stale.length) await LocalNotifications.cancel({ notifications: stale.map((n) => ({ id: n.id })) });
    const wantAdhan = s.notifications_adhan === true;
    const wantAdhkar = s.notifications_adhkar === true;
    const plan = wirdPlan();
    const wantWird = Boolean(plan && plan.reminderEnabled && plan.reminderTime);
    const wantQiyam = s.qiyam_alarm === true;
    const occasions = occasionAlerts(s, new Date(), 40);
    if (!wantAdhan && !wantAdhkar && !wantWird && !wantQiyam && !occasions.length) return;
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return;
    const out = [];
    const now = Date.now();
    for (let d = 0; d < DAYS; d++) {
        const day = new Date(now + d * 86400000);
        if (wantAdhan) {
            const r = computeInstants(s, day);
            if (!r.error) for (const k of Object.keys(NAMES)) {
                const ms = r.instants[k];
                if (ms && ms > now + 5000) out.push({ id: hash(`p:${k}:${yyyymmdd(ms)}`), title: 'حان الآن وقت صلاة ' + NAMES[k], body: 'رُكن — الأذان', schedule: { at: new Date(ms), allowWhileIdle: true }, extra: { route: '/prayer' }, smallIcon: 'ic_stat_rukn' });
            }
        }
        const hhmm = (t) => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})$/); return m ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(m[1]) % 24, Number(m[2])) : null; };
        if (wantAdhkar) {
            for (const [k, label] of [['morning', 'أذكار الصباح'], ['evening', 'أذكار المساء']]) {
                const at = hhmm(k === 'morning' ? s.morning_adhkar_time : s.evening_adhkar_time);
                if (at && at.getTime() > now + 5000) out.push({ id: hash(`a:${k}:${at.toDateString()}`), title: 'حان الآن وقت ' + label, body: 'رُكن — الأذكار', schedule: { at, allowWhileIdle: true }, extra: { route: '/adhkar?cat=' + k }, smallIcon: 'ic_stat_rukn' });
            }
        }
        if (wantWird) {
            const at = hhmm(plan.reminderTime);
            if (at && at.getTime() > now + 5000) out.push({ id: hash(`w:${at.toDateString()}`), title: 'وردك اليومي', body: 'حان وقت قراءة ورد اليوم من الختمة', schedule: { at, allowWhileIdle: true }, extra: { route: '/wird' }, smallIcon: 'ic_stat_rukn' });
        }
    }
    if (wantQiyam) {
        for (let d = 0; d < DAYS; d++) {
            const day = new Date(now + d * 86400000);
            const today = computeInstants(s, day);
            const tomorrow = computeInstants(s, new Date(day.getTime() + 86400000));
            if (!today.error && !tomorrow.error) {
                const at = lastThirdStart(today.instants.maghrib, tomorrow.instants.fajr);
                if (at && at > now + 5000) out.push({ id: hash(`q:${yyyymmdd(at)}`), title: 'الثلث الأخير من الليل', body: 'رُكن — بدأ وقت قيام الليل', schedule: { at: new Date(at), allowWhileIdle: true }, extra: { route: '/prayer' }, smallIcon: 'ic_stat_rukn' });
            }
        }
    }
    for (const alert of occasions) {
        if (alert.at > now + 5000) out.push({
            id: hash(`o:${alert.id}:${alert.kind}:${alert.at}`),
            title: alert.kind === 'eve' ? `غداً: ${alert.name}` : alert.name,
            body: 'رُكن — المناسبات الهجرية',
            schedule: { at: new Date(alert.at), allowWhileIdle: true },
            extra: { route: '/prayer' }, smallIcon: 'ic_stat_rukn',
        });
    }
    if (out.length) await LocalNotifications.schedule({ notifications: out.slice(0, 64) });
}

export async function fireTest(s, send, athanList) {
    const sounds = await athanList();
    const chosen = sounds.find((x) => x.file === s.athan) || sounds[0];
    const url = s.adhan_sound === false || !chosen ? null : chosen.url;
    send({ id: 'test:' + Date.now(), kind: 'adhan', title: 'تجربة الأذان', subtitle: 'هذه تجربة — عند دخول وقت الصلاة سيظهر إشعارك هنا', url, play: Boolean(url), volume: Number(s.adhanVolume) || 1, displayMs: 15000 });
    if (Capacitor.isNativePlatform()) {
        try { await LocalNotifications.schedule({ notifications: [{ id: 999001, title: 'تجربة الأذان', body: 'رُكن — الإشعارات تعمل', schedule: { at: new Date(Date.now() + 2000) }, smallIcon: 'ic_stat_rukn' }] }); } catch (_) { /* no permission */ }
    }
    return true;
}

export function bindTapNavigation(navigateTo) {
    if (!Capacitor.isNativePlatform()) return;
    LocalNotifications.addListener('localNotificationActionPerformed', (e) => { const r = e.notification && e.notification.extra && e.notification.extra.route; if (r) navigateTo(r); }).catch(() => {});
}


/* Outside-the-app update notification. Tapping it opens the app on the
 * update dialog (extra.route is honoured by bindTapNavigation). */
export async function notifyUpdate(info) {
    if (!Capacitor.isNativePlatform() || !info || !info.latestVersion) return false;
    try {
        let perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
        if (perm.display !== 'granted') return false;
        await LocalNotifications.schedule({
            notifications: [{
                id: UPDATE_NOTIFICATION_ID,
                title: 'يتوفر تحديث جديد لرُكن',
                body: `الإصدار v${info.latestVersion} جاهز — اضغط للتحديث من داخل التطبيق`,
                schedule: { at: new Date(Date.now() + 1500), allowWhileIdle: true },
                extra: { route: '/?update=1' },
                smallIcon: 'ic_stat_rukn',
            }],
        });
        return true;
    } catch (_) { return false; }
}
