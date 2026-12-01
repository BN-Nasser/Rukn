/* Rukn 1.1.17 — Islamic greeting cards (بطاقات تهنئة إسلامية).
 *
 * Ready-made Eid / Ramadan cards the user customizes in-app (pick a
 * design, add a name + a message) then saves / shares as a PNG image.
 * Rendering is done on a <canvas> (1080×1350 portrait) so the exported
 * image looks identical on desktop and mobile, offline, with no fonts
 * to download — the card uses the app's own fonts when available and
 * falls back to system serif/sans otherwise.
 *
 * CONTENT RULE: the only fixed wording on the cards is the standard
 * occasion greeting («عيد فطر مبارك» / «عيد أضحى مبارك» /
 * «رمضان كريم») and the transmitted Eid greeting
 * «تَقَبَّلَ اللهُ مِنَّا وَمِنْكُمْ» (optional line, on by default for
 * Eid cards). The name and message are the user's own words. No Quran
 * verse is quoted on a card. */

export const CARD_OCCASIONS = [
    { key: 'fitr', label: 'عيد الفطر', greeting: 'عيد فطر مبارك' },
    { key: 'adha', label: 'عيد الأضحى', greeting: 'عيد أضحى مبارك' },
    { key: 'ramadan', label: 'رمضان', greeting: 'رمضان كريم' },
];
export const CARD_OCCASION_KEYS = CARD_OCCASIONS.map((o) => o.key);

export const CARD_DESIGNS = [
    { id: 'gold-night', occasion: 'fitr', label: 'ذهبي ليلي', bg: ['#0a0908', '#1c1607'], accent: '#d9b45b', accent2: '#f0d089', text: '#f7ead0', muted: '#c9b285' },
    { id: 'gold-light', occasion: 'fitr', label: 'ذهبي فاتح', bg: ['#f6f1e3', '#e9dcb8'], accent: '#a8842c', accent2: '#7a5f14', text: '#2b2110', muted: '#6b5a33' },
    { id: 'emerald-night', occasion: 'adha', label: 'زمردي ليلي', bg: ['#07130e', '#0d2b1e'], accent: '#34d399', accent2: '#a7f3d0', text: '#e8fff4', muted: '#9fd8bd' },
    { id: 'midnight-blue', occasion: 'adha', label: 'أزرق ليلي', bg: ['#070d1a', '#12294d'], accent: '#60a5fa', accent2: '#bfdbfe', text: '#eaf2ff', muted: '#a9c3e8' },
    { id: 'cream-ramadan', occasion: 'ramadan', label: 'كريمي رمضاني', bg: ['#f3ead9', '#e3d3ae'], accent: '#8a6d1f', accent2: '#5c4a12', text: '#2e2410', muted: '#6f6039' },
    { id: 'glass-night', occasion: 'ramadan', label: 'زجاج سائل', bg: ['#0c1117', '#1b2a3a'], accent: '#d9b45b', accent2: '#f0d089', text: '#f2ead6', muted: '#b8ab8d' },
];
export const CARD_DESIGN_IDS = CARD_DESIGNS.map((d) => d.id);

export function getCardDesign(id) {
    return CARD_DESIGNS.find((d) => d.id === String(id || '')) || CARD_DESIGNS[0];
}

export function designsForOccasion(occasion) {
    const key = CARD_OCCASION_KEYS.includes(occasion) ? occasion : 'fitr';
    return CARD_DESIGNS.filter((d) => d.occasion === key);
}

export function occasionGreeting(occasion) {
    const o = CARD_OCCASIONS.find((x) => x.key === occasion);
    return o ? o.greeting : CARD_OCCASIONS[0].greeting;
}

/* The transmitted Eid greeting — shown on Eid cards unless the user
 * turns it off. Ramadan cards use «كل عام وأنتم بخير» instead. */
export const EID_DUA = 'تَقَبَّلَ اللهُ مِنَّا وَمِنْكُمْ';
export const RAMADAN_DUA = 'كل عام وأنتم بخير';

export function normalizeCardOptions(value) {
    const src = value && typeof value === 'object' ? value : {};
    const occasion = CARD_OCCASION_KEYS.includes(src.occasion) ? src.occasion : 'fitr';
    const design = getCardDesign(src.designId);
    return {
        occasion,
        designId: design.occasion === occasion ? design.id : (designsForOccasion(occasion)[0] || CARD_DESIGNS[0]).id,
        name: String(src.name || '').trim().slice(0, 60),
        message: String(src.message || '').trim().slice(0, 200),
        showDua: src.showDua !== false,
    };
}

export function cardFileName(opts) {
    const o = normalizeCardOptions(opts);
    const stamp = new Date().toISOString().slice(0, 10);
    return `rukn-card-${o.occasion}-${stamp}.png`;
}

/** Draw a crescent (two offset circles) on a canvas context. */
function drawCrescent(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx + r * 0.45, cy - r * 0.18, r * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/** Draw the eight-pointed star ornament used on Rukn cards. */
function drawStar8(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    for (const rot of [0, Math.PI / 4]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeRect(-r / 1.4, -r / 1.4, (r * 2) / 1.4, (r * 2) / 1.4);
        ctx.restore();
    }
    ctx.restore();
}

/**
 * Render a greeting card onto a <canvas> (1080×1350). The canvas must
 * exist in the DOM (fonts need a layout context). Returns the canvas.
 */
export function renderGreetingCard(canvas, opts) {
    const o = normalizeCardOptions(opts);
    const design = getCardDesign(o.designId);
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    /* background */
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, design.bg[0]);
    bg.addColorStop(1, design.bg[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    /* faint geometric pattern: concentric diamonds */
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.strokeStyle = design.accent;
    ctx.lineWidth = 2;
    for (let r = 120; r < 900; r += 130) {
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.rotate(Math.PI / 4);
        ctx.strokeRect(-r / 1.4, -r / 1.4, (r * 2) / 1.4, (r * 2) / 1.4);
        ctx.restore();
    }
    ctx.restore();

    /* gold frame */
    ctx.save();
    ctx.strokeStyle = design.accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(48, 48, W - 96, H - 96);
    ctx.lineWidth = 2;
    ctx.strokeRect(66, 66, W - 132, H - 132);
    ctx.restore();
    drawStar8(ctx, W / 2, 92, 26, design.accent);
    drawStar8(ctx, 92, H - 92, 18, design.accent);
    drawStar8(ctx, W - 92, H - 92, 18, design.accent);

    /* crescent + star */
    drawCrescent(ctx, W / 2, 330, 92, design.accent);
    drawStar8(ctx, W / 2 + 150, 250, 22, design.accent2);

    const center = (text, y, font, color) => {
        ctx.save();
        ctx.font = font;
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, W / 2, y);
        ctx.restore();
    };
    const serif = '"Amiri", "Noto Naskh Arabic", serif';
    const sans = '"Vazirmatn", "Cairo", system-ui, sans-serif';

    /* greeting */
    center(occasionGreeting(o.occasion), 560, `700 96px ${serif}`, design.accent2);
    /* dua line */
    if (o.showDua) {
        center(o.occasion === 'ramadan' ? RAMADAN_DUA : EID_DUA, 670, `400 44px ${serif}`, design.muted);
    }
    /* divider */
    ctx.save();
    ctx.strokeStyle = design.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 130, 740);
    ctx.lineTo(W / 2 + 130, 740);
    ctx.stroke();
    ctx.fillStyle = design.accent;
    ctx.beginPath();
    ctx.arc(W / 2, 740, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* user message (wrapped, up to 3 lines) */
    if (o.message) {
        ctx.save();
        ctx.font = `400 40px ${sans}`;
        ctx.fillStyle = design.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const words = o.message.split(/\s+/);
        const lines = [];
        let line = '';
        for (const w of words) {
            const test = line ? `${line} ${w}` : w;
            if (ctx.measureText(test).width > W - 260 && line) { lines.push(line); line = w; }
            else line = test;
            if (lines.length === 2 && line) break;
        }
        if (line) lines.push(line);
        lines.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, W / 2, 820 + i * 58));
        ctx.restore();
    }

    /* name */
    if (o.name) {
        center(o.name, o.message ? 1010 : 880, `700 52px ${serif}`, design.text);
        center('مع أطيب التمنيات', o.message ? 1075 : 945, `400 34px ${sans}`, design.muted);
    }

    /* brand */
    center('رُكن', 1252, `700 40px ${serif}`, design.accent);

    return canvas;
}
