import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    MAKKAH_CHANNEL_ID, MADINAH_CHANNEL_ID, HARAMAIN_STREAMS,
    embedUrlFor, watchUrlFor, streamById, allStreams,
} from '../renderer/src/lib/haramain.js';

test('the two Haramain streams are the official SBA channels', () => {
    assert.equal(MAKKAH_CHANNEL_ID, 'UCos52azQNBgW63_9uDJoPDA'); // قناة القرآن الكريم
    assert.equal(MADINAH_CHANNEL_ID, 'UCROKYPep-UuODNwyipe6JMw'); // قناة السنة
    assert.equal(HARAMAIN_STREAMS.length, 2);
    assert.equal(HARAMAIN_STREAMS[0].place, 'المسجد الحرام');
    assert.equal(HARAMAIN_STREAMS[1].place, 'المسجد النبوي');
    assert.ok(HARAMAIN_STREAMS.every((s) => s.source.includes('هيئة الإذاعة والتلفزيون')));
});

test('embed URLs use youtube-nocookie live_stream (never a per-video id)', () => {
    const makkah = embedUrlFor(MAKKAH_CHANNEL_ID);
    assert.equal(makkah, 'https://www.youtube-nocookie.com/embed/live_stream?channel=UCos52azQNBgW63_9uDJoPDA&rel=0&modestbranding=1');
    assert.ok(makkah.startsWith('https://www.youtube-nocookie.com/embed/live_stream?channel='));
    const madinah = embedUrlFor(MADINAH_CHANNEL_ID);
    assert.ok(madinah.includes('channel=UCROKYPep-UuODNwyipe6JMw'));
    assert.equal(embedUrlFor(''), '');
    assert.equal(embedUrlFor(null), '');
});

test('watch URLs point at the channel live page', () => {
    assert.equal(watchUrlFor(MAKKAH_CHANNEL_ID), 'https://www.youtube.com/channel/UCos52azQNBgW63_9uDJoPDA/live');
    assert.equal(watchUrlFor(''), '');
});

test('streamById / allStreams return full descriptors', () => {
    const m = streamById('makkah');
    assert.equal(m.name, 'مكة المكرمة');
    assert.ok(m.embedUrl.includes('live_stream'));
    assert.ok(m.watchUrl.includes('/live'));
    assert.equal(streamById('nope'), null);
    assert.equal(allStreams().length, 2);
    assert.deepEqual(allStreams().map((s) => s.id), ['makkah', 'madinah']);
});
