// Live Haramain streams (Rukn 1.1.17) — pure descriptors, no fetching.
// Source: the OFFICIAL Saudi Broadcasting Authority (SBA) YouTube
// channels — قناة القرآن الكريم (Makkah) and قناة السنة (Madinah) —
// which broadcast the two Harams live 24/7. The `live_stream?channel=`
// embed always resolves to the channel's current live broadcast, so the
// links do not rot when a single stream ends (unlike a per-video id).
// The same two channel ids are used by goiqrah, IslamicFinder,
// muslim-alim and other live-Haram pages; the Makkah channel page was
// verified live on 2026-12-01 (title: «بث مباشر || قناة القرآن الكريم
// Makkah Live», official SBA channel description).
// youtube-nocookie is used (same as the course player) so no tracking
// cookies are set. The player needs internet; when the embed cannot
// load, the UI offers «شاهد على يوتيوب» instead — nothing is faked.

export const MAKKAH_CHANNEL_ID = 'UCos52azQNBgW63_9uDJoPDA';
export const MADINAH_CHANNEL_ID = 'UCROKYPep-UuODNwyipe6JMw';

export const HARAMAIN_STREAMS = [
    {
        id: 'makkah',
        name: 'مكة المكرمة',
        place: 'المسجد الحرام',
        channel: 'قناة القرآن الكريم',
        source: 'هيئة الإذاعة والتلفزيون السعودية',
        channelId: MAKKAH_CHANNEL_ID,
    },
    {
        id: 'madinah',
        name: 'المدينة المنورة',
        place: 'المسجد النبوي',
        channel: 'قناة السنة',
        source: 'هيئة الإذاعة والتلفزيون السعودية',
        channelId: MADINAH_CHANNEL_ID,
    },
];

export function embedUrlFor(channelId) {
    const id = String(channelId || '').trim();
    if (!id) return '';
    return `https://www.youtube-nocookie.com/embed/live_stream?channel=${encodeURIComponent(id)}&rel=0&modestbranding=1`;
}

export function watchUrlFor(channelId) {
    const id = String(channelId || '').trim();
    if (!id) return '';
    return `https://www.youtube.com/channel/${encodeURIComponent(id)}/live`;
}

export function streamById(id) {
    const found = HARAMAIN_STREAMS.find((s) => s.id === id);
    if (!found) return null;
    return {
        ...found,
        embedUrl: embedUrlFor(found.channelId),
        watchUrl: watchUrlFor(found.channelId),
    };
}

export function allStreams() {
    return HARAMAIN_STREAMS.map((s) => streamById(s.id));
}
