/* Rukn 1.1.16 — حصن المسلم merged into the unified الأذكار tab
 * (AdhkarPage, section "hisn"): same chapter cards in the same style,
 * deduplicated against الأذكار, same full-screen reader. This file is
 * kept (NO-DELETE RULE) as a thin wrapper so the old /hisn routes keep
 * working; the tab itself lives in AdhkarPage. */
import React from 'react';
import AdhkarPage from './AdhkarPage';

export default function HisnPage({ id }) {
    return <AdhkarPage initialSection="hisn" initialChapter={id ? Number(id) : null} />;
}
