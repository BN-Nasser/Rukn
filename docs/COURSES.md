# Courses and playlists — owner and user additions

## The idea (the same free hybrid model as books)

| Tier | Where | Who sees it |
|---|---|---|
| Private course/playlist | The user's device + its data in the backup (`Rukn/sync` on their Drive) | Its owner only |
| Share under review | The app owner's (Mohamed's) review queue | Its owner + the app owner |
| Approved course/playlist | The program catalog (JSON and/or Supabase) | Everyone, even a guest |
| Lecturer + course from the owner | Instant publishing | Everyone immediately |

With no setup at all: private items work 100% locally (organizing,
playback and downloading), sharing is recorded as "under review" on the
device, and the UI says plainly that publishing needs the setup below.
No fake server and no fake approval.

## Adding and reviewing

- **A course is not a playlist** — two separate paths in the UI:
  - **Course**: **one** ready-made YouTube playlist link (or a video
    inside one), and the app fetches **all** its videos automatically
    in order. Afterwards an extra/missing lecture from another source
    can be added at any position.
  - **Playlist**: the user builds it **video by video** — each link
    adds one lecture from anywhere (YouTube, Telegram, SoundCloud,
    audio from the lecturer's site), and a ready-made playlist link
    is rejected here with an explanation.
- **Program courses first**: the Courses tab opens on the "Program
  courses" section (the bundled catalog + owner-approved/published
  items), with "My courses and playlists" below it. Likewise Library
  opens on "Program books" before "My books".
- **Lecture review screen** before saving/publishing/approval: edit
  each lecture's name, reorder by dragging or by position number,
  delete, add a missing lecture from any source (even another
  playlist, all of it or part) at any chosen position, and check every
  link (YouTube via oEmbed — 404 means broken; anything else a direct
  check, and "could not verify" is stated honestly if the
  network/browser blocks it).
- **Privacy**: private to me (my device only) or share it in the
  program → the owner's review queue. The owner can edit the
  title/category/lecturer and every lecture while approving, or reject
  with a reason that reaches its owner as a notification.
- **The owner** (owner mode on their device from the Books page, or a
  server moderator): an "Owner management" tab in Settings (hidden
  from everyone else) + tools on the Courses page: add a new lecturer
  (name/title/bio/channel/cover) and a course that publishes
  immediately, edit/delete/reorder lecturers and courses, the review
  queue, and export the program catalog JSON.

## Enabling publishing for all users (one-time, free)

### A) JSON catalog (the simplest)
The owner approves in the "Review queue", presses "Export program
catalog", and uploads `rukn-program-courses.json` to free hosting
(GitHub Pages, for example). The catalog contains published items only
— no account IDs (tested).

### B) Supabase (a real cross-user review queue)
The same free sync/books project:

1. SQL Editor → run `supabase/migrations/20261224020000_rukn_user_courses.sql`
   (after the sync and books files).
2. Make yourself owner/moderator (replace the email):

   ```sql
   insert into public.rukn_moderators (user_id)
   select id from auth.users where email = 'OWNER_EMAIL_HERE';
   ```

Protection is on the server, not in the UI: RLS + a trigger prevents
any user from publishing or approving by themselves even if they call
the API directly, and creating lecturers is moderators-only. "Owner
mode" in the UI shows the tools on the owner's device only and grants
zero server permissions.

## Sync and backup

Private course/playlist data (titles, links and lecture names only — no
files) is included in the `rukn-backup.json` backup uploaded to the
`Rukn/sync` folder in the user's Drive, so it moves between their
devices. Sharing while offline is marked "waiting for connection" and
sent when it returns. A separate light-sync section in Supabase still
needs merging with `sync-core` after the PR #20 conflict is resolved —
until then the backup is the transport channel, and the UI does not
claim otherwise.

## Sub-tabs, favorites and custom tabs

The **Courses** tab has clear sub-tabs on top: **"Program courses"**
(first and default), then **"My additions"** (your courses and
playlists, their status, and adding new ones), then **"Favorites"**
(your favorite books and courses gathered in one place — the heart on
any book/course card adds it there). The choice is saved in the page
URL (`#/courses?tab=mine`, for example). Library follows the same
model: **Program books / My books / Favorites**.

**Custom tabs** ("+ New tab" in Courses and Library): a named tab that
gathers chosen courses/playlists or books.

- **The owner** makes a **private** tab (for themselves only) or a
  **program** tab (for all users immediately).
- **A user** makes a **private** tab or requests publishing it in the
  program: it becomes "under owner review", and as soon as the owner
  approves it, it is in the program for all users **automatically**,
  with no second publishing step.
- Owner tools (instant publishing + approve/reject) are hidden from
  non-owners, and the real permission is on the server: run
  `supabase/migrations/20261224030000_rukn_custom_tabs.sql` after the
  books/courses files — RLS + a trigger prevents any non-moderator
  from writing a "program" tab even if they call the API directly.
  Without server setup the tab is local on the device and the UI says
  so plainly.
- Favorites are personal and local on the device; they never go to the
  server.
