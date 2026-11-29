/* Location permission — pure helpers, no imports, testable in node.
 * Rukn 1.1.5: Rukn never grabs the device location silently. The user is
 * asked once in a premium in-app dialog; the choice is stored in settings
 * as `location_permission` ('unset' | 'granted' | 'denied') and can be
 * changed any time from Settings. Location is used only when granted. */

export const LOCATION_PERMISSION = {
    UNSET: 'unset',
    GRANTED: 'granted',
    DENIED: 'denied',
};

/** Coerce any stored value to a valid permission state (default 'unset'). */
export function normalizeLocationPermission(value) {
    return ['granted', 'denied', 'unset'].includes(value) ? value : 'unset';
}

/** May the app use the device location right now? Only when granted. */
export function isLocationAllowed(settings) {
    return normalizeLocationPermission(settings && settings.location_permission) === 'granted';
}

/**
 * Full status for the Settings row: { permission, allowed, label } where
 * label is the Arabic status word shown in the UI.
 */
export function locationStatus(settings) {
    const permission = normalizeLocationPermission(settings && settings.location_permission);
    return {
        permission,
        allowed: permission === 'granted',
        label: permission === 'granted' ? 'مفعّل' : permission === 'denied' ? 'متوقف' : 'لم يُحدد بعد',
    };
}
