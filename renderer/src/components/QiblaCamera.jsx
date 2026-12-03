/* Rukn 1.1.25: Qibla camera view. Opt-in: nothing starts until the user
 * taps the button; the camera stream and the sensor listener stop on close. */
import React, { useEffect, useRef, useState } from 'react';
import { X, Navigation } from 'lucide-react';
import { headingFromOrientation, turnAngle, isAligned, smoothHeading } from '../lib/qibla-ar.js';

export default function QiblaCamera({ bearing, onClose }) {
    const videoRef = useRef(null);
    const [heading, setHeading] = useState(null);
    const [error, setError] = useState('');
    const headingRef = useRef(null);

    useEffect(() => {
        let stream = null; let alive = true;
        (async () => {
            try {
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('no camera');
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
                if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
                if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => {}); }
            } catch (_) {
                if (alive) setError('تعذّر فتح الكاميرا. اسمح بإذن الكاميرا من إعدادات الجهاز ثم أعد المحاولة.');
            }
        })();
        const onOri = (e) => {
            const h = headingFromOrientation(e);
            if (h == null) return;
            headingRef.current = smoothHeading(headingRef.current, h);
            setHeading(headingRef.current);
        };
        (async () => {
            try {
                const DOE = window.DeviceOrientationEvent;
                if (DOE && typeof DOE.requestPermission === 'function') await DOE.requestPermission();
            } catch (_) {}
            window.addEventListener('deviceorientationabsolute', onOri, true);
            window.addEventListener('deviceorientation', onOri, true);
        })();
        return () => {
            alive = false;
            window.removeEventListener('deviceorientationabsolute', onOri, true);
            window.removeEventListener('deviceorientation', onOri, true);
            if (stream) stream.getTracks().forEach((t) => t.stop());
        };
    }, []);

    const turn = turnAngle(bearing, heading);
    const aligned = isAligned(turn);
    return (
        <div className="qibla-cam" role="dialog" aria-label="القبلة بالكاميرا"
            style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#000', display: 'grid', placeItems: 'center' }}>
            <video ref={videoRef} playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            <button className="btn btn-ghost" onClick={onClose} aria-label="إغلاق"
                style={{ position: 'absolute', top: 16, insetInlineStart: 16, background: 'rgba(0,0,0,.5)', color: '#fff' }}><X size={18} /></button>
            <div style={{ position: 'relative', textAlign: 'center', color: '#fff', textShadow: '0 1px 6px #000' }}>
                {error ? (
                    <p style={{ maxWidth: 300, fontWeight: 700, lineHeight: 1.9 }}>{error}</p>
                ) : turn == null ? (
                    <p style={{ fontWeight: 700 }}>حرّك الهاتف قليلاً لمعايرة البوصلة…</p>
                ) : (
                    <>
                        <Navigation size={120} color={aligned ? '#5fd38a' : '#d4af69'}
                            style={{ transform: `rotate(${turn}deg)`, transition: 'transform .15s linear', filter: 'drop-shadow(0 2px 8px #000)' }} />
                        <div style={{ fontSize: 22, fontWeight: 800, marginTop: 12, color: aligned ? '#5fd38a' : '#fff' }}>
                            {aligned ? 'أنت باتجاه القبلة' : (turn > 0 ? 'استدر يميناً' : 'استدر يساراً')}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
