/* Ayah-range repeat (تكرار نطاق آيات) — pure state machine.
 * From ayah -> to ayah, repeat N times (or ∞), pause between,
 * auto page-turn flag. UI feeds audio-ended events into advance(). */
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number(n) || lo));

export function normalizeRepeat(cfg = {}) {
    const from = clamp(Math.round(cfg.fromAyah) || 1, 1, 286);
    const to = clamp(Math.round(cfg.toAyah) || from, from, 286);
    return {
        surah: clamp(Math.round(cfg.surah) || 1, 1, 114),
        fromAyah: from, toAyah: to,
        times: cfg.times === Infinity ? Infinity : clamp(Math.round(cfg.times) || 3, 1, 99),
        pauseSec: clamp(cfg.pauseSec ?? 1, 0, 10),
        autoPageTurn: cfg.autoPageTurn !== false,
        speed: [0.5, 0.75, 1, 1.25, 1.5, 2].includes(cfg.speed) ? cfg.speed : 1,
    };
}
export function createRepeat(cfg) {
    const c = normalizeRepeat(cfg);
    return { cfg: c, ayah: c.fromAyah, round: 1, done: false };
}
/* Returns next state after current ayah finished playing. */
export function advanceRepeat(state) {
    const { cfg } = state;
    if (state.done) return state;
    if (state.ayah < cfg.toAyah) return { ...state, ayah: state.ayah + 1 };
    if (cfg.times === Infinity || state.round < cfg.times) {
        return { ...state, ayah: cfg.fromAyah, round: state.round + 1 };
    }
    return { ...state, done: true };
}
export const repeatLabel = (s) =>
    `الآية ${s.ayah} · المرة ${s.round}${s.cfg.times === Infinity ? '' : ` من ${s.cfg.times}`}`;
