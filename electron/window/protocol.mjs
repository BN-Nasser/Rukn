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
                corsEnabled: false,
            },
        },
    ]);
}
