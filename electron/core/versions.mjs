/* Pure version utilities — the implementation lives in the shared update
 * core (renderer/src/lib/update-core.js) so desktop, Android and the update
 * dialog all compare versions and pick release assets identically. This
 * module re-exports it for main-process callers and plain Node tests. */

export {
    compareVersions,
    parseTag,
    parseRelease,
    pickRelease,
    pickAssets,
    assetKind,
    detectInstallKind,
    shouldCheck,
    isSuppressed,
    normalizeIntervalHours,
} from '../../renderer/src/lib/update-core.js';
