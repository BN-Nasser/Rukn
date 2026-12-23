import { Capacitor } from '@capacitor/core';
export async function biometricAvailable() {
    if (!Capacitor.isNativePlatform()) return false;
    try { const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth'); const r = await BiometricAuth.checkBiometry(); return Boolean(r.isAvailable); } catch (_) { return false; }
}
export async function biometricUnlock(reason) {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    await BiometricAuth.authenticate({ reason, cancelTitle: 'استخدم الرمز', allowDeviceCredential: false, androidTitle: 'رُكن', androidSubtitle: reason });
}
