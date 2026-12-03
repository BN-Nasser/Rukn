/* Registers the rukn:// scheme as privileged (must run before app ready). */

import { protocol } from 'electron';

export function registerSchemesAsPrivileged() {
    protocol.registerSchemesAsPrivileged([
        {
            scheme: 'rukn',
            privileges: {
                standard: true,
                secure: true,
                supportFetchAPI: true,
                stream: true,
                /* Rukn 1.1.8: MUST be true — the renderer (origin
                 * rukn://app) fetches book PDFs from the
                 * rukn://books host, which is cross-origin. With
                 * corsEnabled false, Chromium blocks the fetch with
                 * net::ERR_FAILED / CorsDisabledScheme and the reader
                 * shows "Failed to fetch". All hosts are served by our
                 * own local protocol handler, so this stays local-only. */
                corsEnabled: true,
            },
        },
    ]);
}

