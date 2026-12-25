# Owner panel

Owner permission comes from the server only: a row in `rukn_owners` on
Supabase, verified by RLS and `security definer` functions. No setting
or email inside the app can forge it, and the panel only appears if the
server confirms the signed-in account is the owner (`rukn_am_owner`).

## One-time setup

1. Run the migrations in order in the Supabase SQL Editor:
   `20261224000000_rukn_sync.sql`, then
   `20261224010000_rukn_books.sql` (if you use books), then
   `20261224020000_rukn_owner.sql`.
   Existing moderators (`rukn_moderators`) are moved to owners
   automatically.
2. If you have not registered yourself as a moderator yet, seed the
   owner once (replace the email with your account email):

   ```sql
   insert into public.rukn_owners (user_id)
   select id from auth.users where email = 'OWNER_EMAIL_HERE'
   on conflict do nothing;
   ```

3. Sign in to Rukn with the same account (Google/GitHub) — the panel
   appears under "Account and sync" in Settings.

## What the panel shows and controls

- User count, sync activity, books/reports awaiting review.
- Daily quota usage and database status against the free plan limit
  (500MB), and overall sync status.
- Announcements for all users (publish/stop, optional duration).
- Feature switches: enable/disable without a new update
  (`sync`, `community_books`, `community_courses`,
  `custom_adhkar`, `widgets`, `announcements`).
- Ban an abusive account by UUID (from a report or a book) — the ban
  is enforced by a server trigger, so a banned account cannot write
  sync data or books even directly through the API. You cannot ban
  yourself or another owner.
- An audit log of every owner action (announcements, switches, bans,
  support access).

## Privacy

- The owner sees **aggregate numbers only**. No policy or RPC returns
  any user's tasks, files, notes or sync payload.
- Support access needs explicit consent from the user themselves
  (`rukn_support_grants`, expiring automatically and revocable), and
  returns metadata only (section names, size, last sync, ban status);
  every access is written to the audit log before it returns.
- The owners/bans/audit/usage tables accept no client writes at all;
  changes happen only through owner-verified RPCs.
