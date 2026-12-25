# Rukn free hybrid sync — account and sync

Two tiers, each in its right place:

## Tier one — a free server (Supabase) for light data

Sign in with **Gmail (Google)** or **GitHub**, and sync: settings,
appearance, backgrounds and fonts (1–3KB), prayer, adhan, location and
iqama settings (<1KB), the khatma plan and its progress (1–5KB),
bookmarks (<1KB), adhkar and tasbih counters and custom adhkar with
their groups (1–20KB), reading position and Quran goals (<1KB), and
fasting/prayer/charity/deeds/intention logs (1–10KB).
The cap is 256KB per user and the realistic size is a few KB — the
Supabase free plan (500MB + 50k users/month) serves tens of thousands
of users.

## Tier two — the user's Google Drive (optional)

For larger and more private data, in a hidden `appDataFolder` in the
user's own Google account (the `drive.appdata` scope only — Rukn sees
no other file, and the folder is not visible in the Drive UI): ayah
notes (per-ayah merge + deletion markers), full custom adhkar,
background/theme choices (the background images themselves download
from the public GitHub Pages library, they do not sync), and the full
backup file `rukn-backup.json` (manual upload/restore).
Space comes from the user's quota: free Drive is 15GB shared with
Gmail and photos, and Rukn's files are kilobytes. Connecting is
completely optional, every section has its own switch, and there is
disconnect plus delete-Rukn-data-from-Drive.

**Never synced in any tier:** downloaded videos/lectures, download
folders, the lock code, search history, or any path on the device.
Guaranteed by allowlists in `sync-core.js` + `drive-core.js` and a
secret scan.

## Why Supabase?

- A generous free plan: **500MB** database, **50k monthly active
  users**, ready-made Google/GitHub sign-in — Rukn's light data
  (kilobytes per user) lives on it for years.
- **Row Level Security**: every user has one row and nobody can read
  anyone else's row.
- The public (publishable/anon) key is safe to ship in the app;
  protection comes from RLS, not from key secrecy. The secret
  `service_role` key is forbidden and the app rejects it.
- Honest limits: a free project pauses after a week without activity
  (it wakes from the dashboard and the data returns), and there is no
  automatic backup on the free plan — which is why sync is not a
  replacement for the local "Data → Backup" copy, and the data on the
  device is always the original.

## One-time setup (project owner)

Without these steps the app works 100% locally and the "Account and
sync" tab explains it is not configured yet — no fake sign-in.

1. Create a free project at [supabase.com](https://supabase.com).
2. **SQL Editor** → run `supabase/migrations/20261224000000_rukn_sync.sql`.
3. **Authentication → Providers**: enable **Google** and **GitHub**.
   - Google: create an OAuth Client (Web) in Google Cloud Console and
     set the Authorized redirect URI Supabase shows
     (`https://<project>.supabase.co/auth/v1/callback`), then paste the
     Client ID/Secret into Supabase.
   - GitHub: create an OAuth App in GitHub Settings → Developer
     settings, with the same callback URL, then paste the Client
     ID/Secret into Supabase.
   - These secrets stay in Supabase only — they never enter the
     repository or the app.
4. **Authentication → URL Configuration** → add Redirect URLs:
   - `http://127.0.0.1:*/auth/callback` (desktop — a temporary port
     each time)
   - `rukn://auth/callback` (Android)
5. Take the **Project URL** and **Publishable key** from Project
   Settings → API, and choose how to connect them:
   - **For all users (best):** put them at build time in `.env` (not
     in git):
     ```
     VITE_SUPABASE_URL=https://xxxx.supabase.co
     VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
     ```
     A build made this way finds sync ready with no step for the user.
   - **For one device, for testing:** paste them in Settings → Account
     and sync → Free server setup. They are saved on that device only.

## How it works

- **Sign-in:** PKCE. Desktop opens the system browser and receives the
  callback on a temporary `127.0.0.1`; Android via the
  `rukn://auth/callback` deep link. The desktop session is encrypted
  with Electron `safeStorage` (the OS key) and never enters settings,
  the backup, or the sync payload.
- **Sync:** pull → merge → apply → push, automatically on change
  (after ~8 seconds), on app open, and when the connection returns.
  Offline: changes are kept in a queue and sent by themselves.
- **Conflicts:** each section (settings/prayer/khatma/reading) — the
  newest wins; bookmarks union with deletion markers (tombstones) so
  deletions propagate; adhkar and tasbih counters merge by
  maximum/union so no dhikr is lost between two devices.
- **Control:** every section has an on/off switch in the tab, and
  there is "Delete my data from the cloud" and "Sign out" — device
  data is never touched.
- **Privacy:** prayer settings include the location the user entered
  themselves (needed for correct times on the second device) — they
  can switch the whole prayer section off.


## Drive one-time setup (project owner)

1. Google Cloud Console → enable the **Google Drive API**.
2. OAuth Client of type **Desktop app** → copy the **Client ID** only.
   No Client Secret is used or stored in the app (PKCE).
3. Put it at build time: `VITE_GOOGLE_DRIVE_CLIENT_ID=xxxx.apps.googleusercontent.com`
   or paste it in Settings → Account and sync → the Drive card to test
   on one device.
4. On Android: the same Client ID with the `rukn://auth/callback` deep
   link (a separate Android OAuth Client may be needed depending on
   the project's Google settings — desktop is the guaranteed path via
   loopback).

## Quota protection and fallback

- **Before any Drive write** the app computes the known quota: above
  90% the backup is postponed, and above 98% or if the payload is
  larger than what remains, the write is refused locally instead of
  repeated failed attempts. Unknown quota blocks nothing.
- **If the free server hits its limit (402) or goes down (5xx/429)**
  and the light data is larger than the limit: it is stored
  temporarily in the user's Drive (`rukn-tier1-fallback.json` in
  appDataFolder) if they connected it by choice, and it stays in the
  local queue as well.
- **Backoff + circuit breaker:** retries back off exponentially (5
  seconds → 5 minutes maximum), and after 5 consecutive failures
  automatic sync stops for 10 minutes. Manual sync is always allowed.
- **Corrupt cloud data:** automatic sync never writes over it and
  tells the user; manual "Sync now" is the repair path from the
  device. Local data is never modified because of a corrupt copy.
- **With no account:** every entry point returns a calm state with no
  error — a user who never signed in and never connected Drive is not
  affected at all.
- Day logs are trimmed to the last 400 days so years of logs do not
  break the 256KB limit.
