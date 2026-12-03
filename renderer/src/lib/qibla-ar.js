/* Rukn 1.1.25: Qibla camera helper math (pure). Heading = compass
 * direction the rear camera points to, 0 = north, clockwise. */
const RAD = Math.PI / 180;
const norm = (d) => ((d % 360) + 360) % 360;

/** Heading from a deviceorientation event (iOS compass heading wins). */
export function headingFromOrientation(e) {
    if (!e) return null;
    if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) return norm(e.webkitCompassHeading);
    const { alpha, beta, gamma } = e;
    if (![alpha, beta, gamma].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    const a = alpha * RAD; const b = beta * RAD; const g = gamma * RAD;
    const x = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
    const y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
    /* Held nearly flat the rear camera points at the ground and x,y vanish:
     * fall back to the direction of the top of the phone. */
    if (Math.hypot(x, y) < 0.25) return norm(360 - alpha);
    return norm(Math.atan2(x, y) / RAD);
}

/** Signed angle (-180..180] to turn right (+) or left (-) to face the qibla. */
export function turnAngle(bearing, heading) {
    if (bearing == null || heading == null) return null;
    let d = norm(bearing - heading);
    if (d > 180) d -= 360;
    return d;
}

export const ALIGN_TOLERANCE_DEG = 5;
export const isAligned = (turn, tol = ALIGN_TOLERANCE_DEG) => turn != null && Math.abs(turn) <= tol;

/** Smooth heading with a circular low-pass filter (handles the 359/1 wrap). */
export function smoothHeading(prev, next, k = 0.2) {
    if (next == null) return prev;
    if (prev == null) return next;
    let d = norm(next - prev); if (d > 180) d -= 360;
    return norm(prev + d * k);
}
