/* Ayat (KSU) 4-step repetition wizard — Rukn 1.1.19.
 *
 * Pure JS, no React/DOM — unit-testable in plain Node. The UI wiring
 * (wizard steps in QuranPage.jsx, playback through audio.jsx) is the
 * integration step; this module owns only the plan + the state machine.
 *
 * The wizard (mirrors the Ayat program's repetition flow):
 *   Step 1 — start ayah (tapped ayah, or picked from surah/ayah lists).
 *   Step 2 — end ayah (>= start, same or later surah; a range may
 *            cross surahs — it is flattened to one ordered ayah list).
 *   Step 3 — times per ayah (default 3, 1–10) + wait between
 *            recitations ('none' | 'half' | 'same' | 'one-and-half' —
 *            the wait is a FRACTION of the just-played ayah's duration).
 *   Step 4 — times for the whole passage (default 1, 1–10).
 *   Plus stop() at any time.
 *
 * Audio URLs come from mushaf-fill.js (everyayah.com per-ayah MP3s —
 * the single source of truth for the URL pattern and the verified
 * reciters); this module never rebuilds the pattern by hand.
 *
 * Ayah durations are NOT hardcoded: the caller injects a duration
 * provider — a function (surah, ayah) => ms (e.g. from the audio
 * element's duration once the file is loaded). The default provider
 * returns 0, so an unknown duration simply means "no wait".
 *
 * Ayah counts per surah are injected the same way hifz.js does it
 * (verseCounts: { surahNo: ayahCount }, built by the caller from the
 * bundled quran.json). They are needed to validate an ayah exists and
 * to flatten a range that crosses surahs; when no counts are passed,
 * only the surah range 1–114 and ayah >= 1 are checked. */

import { ayahAudioUrl, DEFAULT_AYAH_RECITER_ID } from './mushaf-fill.js';

export const DEFAULT_PER_AYAH = 3;
export const DEFAULT_PASSAGE_TIMES = 1;
export const MIN_REPEAT = 1;
export const MAX_REPEAT = 10;

/* Wait between recitations, as a fraction of the just-played ayah. */
export const WAIT_OPTIONS = ['none', 'half', 'same', 'one-and-half'];
export const WAIT_FRACTIONS = { none: 0, half: 0.5, same: 1, 'one-and-half': 1.5 };

/* Unknown duration → no wait (the plan still plays; the UI just
 * moves on to the next recitation without a pause). */
export function defaultDurationProvider() {
    return 0;
}

function isInt(n) {
    return Number.isInteger(n);
}

/* Validate one ayah reference. Throws RangeError on a bad surah, a
 * bad ayah number, or (when verseCounts knows the surah) an ayah
 * past the end of its surah. Returns a clean { surah, ayah }. */
export function validateAyahRef(ref, verseCounts, label = 'ayah') {
    const surah = Number(ref && ref.surah);
    const ayah = Number(ref && ref.ayah);
    if (!isInt(surah) || surah < 1 || surah > 114) {
        throw new RangeError(`${label}: surah must be 1–114, got ${ref && ref.surah}`);
    }
    if (!isInt(ayah) || ayah < 1) {
        throw new RangeError(`${label}: ayah must be >= 1, got ${ref && ref.ayah}`);
    }
    const count = verseCounts ? Number(verseCounts[surah]) : NaN;
    if (Number.isFinite(count) && count > 0 && ayah > count) {
        throw new RangeError(`${label}: surah ${surah} has ${count} ayahs, got ayah ${ayah}`);
    }
    return { surah, ayah };
}

function validateRepeatCount(n, label, fallback) {
    if (n == null) return fallback;
    const v = Number(n);
    if (!isInt(v) || v < MIN_REPEAT || v > MAX_REPEAT) {
        throw new RangeError(`${label} must be an integer ${MIN_REPEAT}–${MAX_REPEAT}, got ${n}`);
    }
    return v;
}

/* Order two ayah refs: < 0 when a comes before b, 0 when equal,
 * > 0 when a comes after b. Works across surahs (surah first). */
export function compareAyahRefs(a, b) {
    if (a.surah !== b.surah) return a.surah - b.surah;
    return a.ayah - b.ayah;
}

/* Flatten an inclusive range to one ordered ayah list, crossing
 * surah boundaries (2:286 → 3:1 → 3:2 …). Crossing surahs needs
 * verseCounts (the ayah count of every surah in between); a
 * same-surah range works without it. Throws when end < start. */
export function flattenRange(start, end, verseCounts) {
    const s = validateAyahRef(start, verseCounts, 'start');
    const e = validateAyahRef(end, verseCounts, 'end');
    if (compareAyahRefs(s, e) > 0) {
        throw new RangeError(`end ${e.surah}:${e.ayah} is before start ${s.surah}:${s.ayah}`);
    }
    const out = [];
    for (let surah = s.surah; surah <= e.surah; surah++) {
        const firstAyah = surah === s.surah ? s.ayah : 1;
        let lastAyah;
        if (surah === e.surah) {
            lastAyah = e.ayah;
        } else {
            const count = verseCounts ? Number(verseCounts[surah]) : NaN;
            if (!Number.isFinite(count) || count <= 0) {
                throw new RangeError(
                    `cannot cross surah ${surah} without its ayah count (pass verseCounts)`,
                );
            }
            lastAyah = count;
        }
        for (let ayah = firstAyah; ayah <= lastAyah; ayah++) {
            out.push({ surah, ayah });
        }
    }
    return out;
}

/* Wait (ms) after one recitation: fraction × that ayah's duration.
 * Unknown/invalid duration or 'none' → 0. */
export function waitMsFor(wait, durationMs) {
    if (!WAIT_FRACTIONS.hasOwnProperty(wait)) {
        throw new RangeError(`wait must be one of ${WAIT_OPTIONS.join(' | ')}, got ${wait}`);
    }
    const d = Number(durationMs);
    if (!Number.isFinite(d) || d <= 0) return 0;
    return Math.round(d * WAIT_FRACTIONS[wait]);
}

function resolveDuration(durationProvider, surah, ayah) {
    if (typeof durationProvider !== 'function') return 0;
    const d = Number(durationProvider(surah, ayah));
    return Number.isFinite(d) && d > 0 ? d : 0;
}

/* Build the full playback plan, expanded in order: each ayah is
 * repeated perAyah times, then the next ayah; the whole passage is
 * repeated passageTimes times. Returns an ordered list of plays:
 *   { surah, ayah, audioUrl, waitMs, rep, of, passage, ofPassages }
 * audioUrl is null when the reciter has no per-ayah files (the UI
 * then falls back to whole-surah playback). waitMs is the pause AFTER
 * that play — the fraction of the just-played ayah's duration; the
 * very last play of the plan has waitMs 0 (nothing follows it). */
export function buildRepeatPlan({
    start,
    end,
    perAyah,
    wait,
    passageTimes,
    reciterId,
    durationProvider,
    verseCounts,
} = {}) {
    if (!start || !end) throw new RangeError('buildRepeatPlan needs start and end ayahs');
    const per = validateRepeatCount(perAyah, 'perAyah', DEFAULT_PER_AYAH);
    const passages = validateRepeatCount(passageTimes, 'passageTimes', DEFAULT_PASSAGE_TIMES);
    const w = wait == null ? 'none' : wait;
    if (!WAIT_FRACTIONS.hasOwnProperty(w)) {
        throw new RangeError(`wait must be one of ${WAIT_OPTIONS.join(' | ')}, got ${wait}`);
    }
    const ayahs = flattenRange(start, end, verseCounts);
    const reciter = reciterId == null ? DEFAULT_AYAH_RECITER_ID : reciterId;
    const plays = [];
    for (let p = 1; p <= passages; p++) {
        for (const { surah, ayah } of ayahs) {
            for (let rep = 1; rep <= per; rep++) {
                plays.push({
                    surah,
                    ayah,
                    audioUrl: ayahAudioUrl(reciter, surah, ayah),
                    waitMs: 0, // filled below, once the order is final
                    rep,
                    of: per,
                    passage: p,
                    ofPassages: passages,
                });
            }
        }
    }
    for (let i = 0; i < plays.length - 1; i++) {
        const play = plays[i];
        play.waitMs = waitMsFor(w, resolveDuration(durationProvider, play.surah, play.ayah));
    }
    return plays;
}

/* Guard: is (surah, ayah) inside [start, end]? During repetition
 * navigation outside the range is blocked — the UI asks this before
 * following a tap / page flip. Invalid refs are simply "outside". */
export function isAyahInRange(surah, ayah, start, end) {
    try {
        const ref = validateAyahRef({ surah, ayah });
        const s = validateAyahRef(start);
        const e = validateAyahRef(end);
        return compareAyahRefs(ref, s) >= 0 && compareAyahRefs(ref, e) <= 0;
    } catch {
        return false;
    }
}

/* ---------- state machine: walks a built plan, one play at a time ---------- */

export class RepeatSession {
    constructor(plan, { start, end } = {}) {
        this.plan = Array.isArray(plan) ? plan.slice() : [];
        this.start = start ? { surah: Number(start.surah), ayah: Number(start.ayah) } : null;
        this.end = end ? { surah: Number(end.surah), ayah: Number(end.ayah) } : null;
        this.index = 0;
        this.stopped = false;
    }

    /* The play now sounding (or next to sound); null when finished/stopped. */
    current() {
        return this.isFinished() ? null : this.plan[this.index];
    }

    /* Advance to the next play and return it (null when the plan ends). */
    next() {
        if (this.isFinished()) return null;
        this.index += 1;
        return this.current();
    }

    isFinished() {
        return this.stopped || this.index >= this.plan.length;
    }

    isStopped() {
        return this.stopped;
    }

    /* Stop the repetition (the wizard's stop button / leaving the page).
     * The plan is kept so the UI can show where it stopped. */
    stop() {
        this.stopped = true;
        return this.progress();
    }

    progress() {
        const total = this.plan.length;
        const played = Math.min(this.index, total);
        return {
            played,
            total,
            remaining: total - played,
            percent: total === 0 ? 100 : Math.round((played / total) * 100),
            finished: this.isFinished(),
            stopped: this.stopped,
        };
    }

    /* Same range guard, bound to this session's range; with no range
     * stored (a bare plan) nothing is blocked. */
    isAyahInRange(surah, ayah) {
        if (!this.start || !this.end) return true;
        return isAyahInRange(surah, ayah, this.start, this.end);
    }
}

export function createRepeatSession(plan, range) {
    return new RepeatSession(plan, range);
}

/* ---------- the 4-step wizard (state machine over the steps) ----------
 * Step 1 setStart → step 2 setEnd → step 3 setOptions → step 4
 * build() (passageTimes lives in step 3/4's options; the wizard keeps
 * one options object so the UI can show all of step 3+4 together). */

export function createRepeatWizard({ verseCounts, reciterId, durationProvider } = {}) {
    const wizard = {
        step: 1,
        start: null,
        end: null,
        perAyah: DEFAULT_PER_AYAH,
        wait: 'none',
        passageTimes: DEFAULT_PASSAGE_TIMES,

        setStart(ref) {
            const s = validateAyahRef(ref, verseCounts, 'start');
            if (this.end && compareAyahRefs(s, this.end) > 0) {
                throw new RangeError(`start ${s.surah}:${s.ayah} is after end ${this.end.surah}:${this.end.ayah}`);
            }
            this.start = s;
            this.step = 2;
            return this.start;
        },

        setEnd(ref) {
            if (!this.start) throw new RangeError('set the start ayah first (step 1)');
            const e = validateAyahRef(ref, verseCounts, 'end');
            if (compareAyahRefs(this.start, e) > 0) {
                throw new RangeError(`end ${e.surah}:${e.ayah} is before start ${this.start.surah}:${this.start.ayah}`);
            }
            this.end = e;
            this.step = 3;
            return this.end;
        },

        setOptions({ perAyah, wait, passageTimes } = {}) {
            if (perAyah !== undefined) this.perAyah = validateRepeatCount(perAyah, 'perAyah', DEFAULT_PER_AYAH);
            if (wait !== undefined) {
                if (!WAIT_FRACTIONS.hasOwnProperty(wait)) {
                    throw new RangeError(`wait must be one of ${WAIT_OPTIONS.join(' | ')}, got ${wait}`);
                }
                this.wait = wait;
            }
            if (passageTimes !== undefined) {
                this.passageTimes = validateRepeatCount(passageTimes, 'passageTimes', DEFAULT_PASSAGE_TIMES);
            }
            this.step = 4;
            return { perAyah: this.perAyah, wait: this.wait, passageTimes: this.passageTimes };
        },

        build() {
            if (!this.start || !this.end) {
                throw new RangeError('the wizard needs a start and an end ayah before building');
            }
            const plan = buildRepeatPlan({
                start: this.start,
                end: this.end,
                perAyah: this.perAyah,
                wait: this.wait,
                passageTimes: this.passageTimes,
                reciterId,
                durationProvider,
                verseCounts,
            });
            const session = new RepeatSession(plan, { start: this.start, end: this.end });
            return {
                plan,
                session,
                summary: {
                    ayahCount: flattenRange(this.start, this.end, verseCounts).length,
                    totalPlays: plan.length,
                    perAyah: this.perAyah,
                    passageTimes: this.passageTimes,
                    wait: this.wait,
                },
            };
        },

        reset() {
            this.step = 1;
            this.start = null;
            this.end = null;
            this.perAyah = DEFAULT_PER_AYAH;
            this.wait = 'none';
            this.passageTimes = DEFAULT_PASSAGE_TIMES;
        },
    };
    return wizard;
}
