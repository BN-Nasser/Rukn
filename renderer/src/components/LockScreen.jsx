import React, { useEffect, useRef, useState } from 'react';
import { Fingerprint, Delete, ShieldCheck, Lock } from 'lucide-react';
import logo from '../assets/logo-2.png';
import { getProfile, createProfile, verifyPin, updateProfile, removeProfile } from '../mobile/auth';
import { biometricAvailable, biometricUnlock } from '../mobile/biometric';

const PIN_LEN = 4;

function PinDots({ value, len = PIN_LEN, shake }) {
    return (
        <div className={`pin-dots${shake ? ' shake' : ''}`} aria-hidden="true">
            {Array.from({ length: len }).map((_, i) => <span key={i} className={i < value.length ? 'on' : ''} />)}
        </div>
    );
}
function Keypad({ onDigit, onBack, extra }) {
    return (
        <div className="pin-pad">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} type="button" className="pin-key" onClick={() => onDigit(String(n))}>{n}</button>)}
            <div className="pin-key ghost">{extra}</div>
            <button type="button" className="pin-key" onClick={() => onDigit('0')}>0</button>
            <button type="button" className="pin-key ghost" onClick={onBack} aria-label="حذف"><Delete size={22} /></button>
        </div>
    );
}

/* First run: create the local profile. */
function Setup({ onDone }) {
    const [step, setStep] = useState(0);
    const [name, setName] = useState('');
    const [pin, setPin] = useState('');
    const [first, setFirst] = useState('');
    const [bio, setBio] = useState(false);
    const [bioOk, setBioOk] = useState(false);
    const [err, setErr] = useState('');
    const [shake, setShake] = useState(false);
    useEffect(() => { biometricAvailable().then(setBioOk).catch(() => {}); }, []);

    const digit = (d) => {
        if (pin.length >= PIN_LEN) return;
        const next = pin + d;
        setPin(next);
        if (next.length < PIN_LEN) return;
        if (step === 1) { setFirst(next); setTimeout(() => { setPin(''); setStep(2); }, 160); return; }
        if (next === first) { setTimeout(() => setStep(bioOk ? 3 : 4), 160); return; }
        setErr('الرمزان غير متطابقين، حاول من جديد'); setShake(true);
        setTimeout(() => { setShake(false); setPin(''); setFirst(''); setStep(1); }, 520);
    };
    const finish = async (useBio) => {
        const finalBio = useBio ? await biometricUnlock('تفعيل البصمة لفتح رُكن').then(() => true).catch(() => false) : false;
        await createProfile({ name, pin: first, biometric: finalBio });
        onDone();
    };
    useEffect(() => { if (step === 4) finish(false); /* eslint-disable-next-line */ }, [step]);

    return (
        <div className="lock-screen">
            <div className="lock-card">
                <img className="lock-logo" src={logo} alt="" />
                <h1 className="lock-title">رُكن</h1>
                {step === 0 ? (
                    <>
                        <p className="lock-sub">أنشئ ملفك الشخصي على هذا الجهاز. كل بياناتك تبقى معك ولا تُرسل إلى أي خادم.</p>
                        <input className="lock-input" placeholder="اسمك" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus />
                        <button className="btn btn-primary lock-btn" disabled={!name.trim()} onClick={() => { setErr(''); setStep(1); }}>متابعة</button>
                    </>
                ) : null}
                {step === 1 || step === 2 ? (
                    <>
                        <p className="lock-sub">{step === 1 ? `اختر رمزاً من ${PIN_LEN} أرقام لحماية التطبيق` : 'أعد إدخال الرمز للتأكيد'}</p>
                        <PinDots value={pin} shake={shake} />
                        <div className="lock-err">{err}</div>
                        <Keypad onDigit={digit} onBack={() => setPin((p) => p.slice(0, -1))} />
                    </>
                ) : null}
                {step === 3 ? (
                    <>
                        <div className="lock-bio"><Fingerprint size={54} /></div>
                        <p className="lock-sub">تفتح التطبيق بالبصمة أو بصمة الوجه بدل الرمز؟ يبقى الرمز بديلاً دائماً.</p>
                        <button className="btn btn-primary lock-btn" onClick={() => finish(true)}>تفعيل البصمة</button>
                        <button className="btn btn-ghost lock-btn" onClick={() => finish(false)}>ليس الآن</button>
                    </>
                ) : null}
            </div>
        </div>
    );
}

/* Returning user: unlock with PIN or biometrics. */
function Unlock({ onDone }) {
    const profile = getProfile();
    const [pin, setPin] = useState('');
    const [err, setErr] = useState('');
    const [shake, setShake] = useState(false);
    const [wait, setWait] = useState(0);
    const [reset, setReset] = useState(false);
    const busy = useRef(false);

    const tryBio = async () => {
        try { await biometricUnlock('افتح رُكن'); onDone(); } catch (_) { /* fall back to PIN */ }
    };
    useEffect(() => { if (profile && profile.biometric) tryBio(); /* eslint-disable-next-line */ }, []);
    useEffect(() => {
        if (wait <= 0) return undefined;
        const t = setInterval(() => setWait((w) => Math.max(0, w - 1000)), 1000);
        return () => clearInterval(t);
    }, [wait > 0]);

    const digit = async (d) => {
        if (busy.current || wait > 0 || pin.length >= PIN_LEN) return;
        const next = pin + d;
        setPin(next);
        if (next.length < PIN_LEN) return;
        busy.current = true;
        const r = await verifyPin(next);
        busy.current = false;
        if (r.ok) { onDone(); return; }
        setShake(true);
        setErr(r.error === 'wait' || r.waitMs ? 'محاولات كثيرة، انتظر قليلاً' : 'الرمز غير صحيح');
        if (r.waitMs) setWait(r.waitMs);
        setTimeout(() => { setShake(false); setPin(''); }, 480);
    };

    if (reset) {
        return (
            <div className="lock-screen"><div className="lock-card">
                <Lock size={40} />
                <p className="lock-sub">نسيت الرمز؟ لا توجد طريقة لاسترجاعه لأن كل شيء محلي. يمكنك مسح ملفك وبيانات التطبيق (الختمة، التسبيح، العلامات) والبدء من جديد.</p>
                <button className="btn lock-btn danger-btn" onClick={() => { localStorage.clear(); window.location.reload(); }}>مسح البيانات والبدء من جديد</button>
                <button className="btn btn-ghost lock-btn" onClick={() => setReset(false)}>رجوع</button>
            </div></div>
        );
    }
    return (
        <div className="lock-screen">
            <div className="lock-card">
                <img className="lock-logo" src={logo} alt="" />
                <h1 className="lock-title">أهلاً {profile && profile.name ? profile.name : ''}</h1>
                <p className="lock-sub">{wait > 0 ? `انتظر ${Math.ceil(wait / 1000)} ثانية` : 'أدخل الرمز لفتح رُكن'}</p>
                <PinDots value={pin} shake={shake} />
                <div className="lock-err">{err}</div>
                <Keypad onDigit={digit} onBack={() => setPin((p) => p.slice(0, -1))}
                    extra={profile && profile.biometric ? <button type="button" className="pin-key ghost" onClick={tryBio} aria-label="بصمة"><Fingerprint size={24} /></button> : null} />
                <button className="lock-forgot" onClick={() => setReset(true)}>نسيت الرمز؟</button>
            </div>
        </div>
    );
}

export default function LockScreen({ onUnlocked }) {
    const profile = getProfile();
    return profile ? <Unlock onDone={onUnlocked} /> : <Setup onDone={onUnlocked} />;
}
export { ShieldCheck, removeProfile, updateProfile };
