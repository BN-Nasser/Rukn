// Rukn 1.1.16 — bundled Supabase config (the ONLY sync backend now).
//
// The Supabase project URL + anon (public) key ship INSIDE the app — the
// user never types them anywhere. MOHAMED pastes the real values here
// ONCE, after creating the free Supabase project (see
// ~/workspace/rukn/work-1.1.16/account/SETUP-STEPS.md).
//
// The anon key is PUBLIC by design (Supabase "publishable" key): it only
// identifies the project, and the database Row-Level Security policy
// (supabase-schema.sql) still limits every user to their own row. NEVER
// put the service_role key here — that key bypasses all security.
//
// Until the real values are pasted, the placeholders below make
// isSupabaseConfigured() false and the Account page shows one Google
// button that explains sync is not enabled yet — no config fields, no
// setup screens, ever.
export const SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
export const SUPABASE_ANON_KEY = 'PASTE_YOUR_SUPABASE_ANON_PUBLIC_KEY_HERE';

/* True for the shipped placeholders (and for empty values). */
export function isPlaceholderSupabaseValue(v) {
    const s = String(v || '');
    return !s || /YOUR_PROJECT|PASTE_YOUR/.test(s);
}

/* True only when a real project URL + anon key are present. */
export function isSupabaseConfigured(url, anonKey) {
    return Boolean(url && anonKey
        && !isPlaceholderSupabaseValue(url)
        && !isPlaceholderSupabaseValue(anonKey));
}
