# User books and program books — the free setup

## The idea (free hybrid, no fake server claims)

| Tier | Where | Who sees it |
|---|---|---|
| Private book | The user's device + the `Rukn/books` folder in their Google Drive | Its owner only |
| Sync and backup data | The `Rukn/sync` folder in the same Drive | Its owner only |
| Shared book under review | The app owner's (Mohamed's) review queue | The book's owner + the app owner |
| Approved book | Program books (JSON catalog and/or Supabase) | Everyone, even a guest with no account |

With no setup at all: private books, folders and reading (PDF/EPUB/TXT)
work 100% locally, sharing is recorded as "under review" on the device,
and the UI says plainly that publishing needs the setup below.

## 1) Google Drive — a Rukn folder in the user's Drive

The user presses "Connect Google Drive" on the Books page, approves in
the system browser, and the app automatically creates:

```
My Drive/Rukn/
  books/   their private books + books-index.json
  sync/    rukn-sync.json + rukn-backup.json
```

- The `drive.file` scope (non-sensitive): Rukn only sees files it
  created itself, never the rest of Drive. Together with
  `drive.appdata` so the hidden-tier sync shares the same connection.
- Uploads count against the user's space (15GB free, shared with
  Gmail/photos). No cost to the app owner at all.
- **One-time setup (app owner):** Google Cloud Console → enable the
  **Drive API** → OAuth consent screen → create an OAuth Client ID of
  type **Desktop**. Put it at build time in `.env` (not in git):

  ```
  VITE_GOOGLE_DRIVE_CLIENT_ID=xxxx.apps.googleusercontent.com
  ```

  Or paste it on the Books page on one device for testing. There is
  no Client Secret at all (PKCE) and it must never enter the
  repository.

## 2) Program books — choose one or both

### A) Free JSON catalog (the simplest)

The owner approves books in the "Review queue" (owner mode on their
device), presses "Export program books catalog JSON", uploads the file
and the book files to free hosting (GitHub Pages, for example), and
sets the catalog URL at build time:

```
VITE_RUKN_BOOKS_CATALOG_URL=https://…/rukn-program-books.json
```

The catalog contains approved books and program shelves only — no
local paths, no Drive IDs and no book owners' accounts (tested).

### B) Supabase (a real cross-user review queue)

The same free sync project (docs/SYNC.md):

1. SQL Editor → run `supabase/migrations/20261224010000_rukn_books.sql`.
2. Make yourself owner/moderator (replace the email):

   ```sql
   insert into public.rukn_moderators (user_id)
   select id from auth.users where email = 'OWNER_EMAIL_HERE';
   ```

3. Approved book files: a public https link in `download_url`
   (GitHub Pages / public Drive) or a public Supabase Storage bucket
   named `rukn-books` (the free plan is 1GB total — hence the 50MB
   program book limit).

Protection is on the server, not in the UI: RLS + a trigger prevents
any user from approving their own book even if they call the API
directly, and reports are readable by moderators only. "Owner mode" in
the UI shows the management tools on the owner's device only and
grants zero server permissions.

## Folders and shelves

- Every user makes their own folders (name/color/icon/order), adds
  books to them, moves them by dragging or from the card, and renames
  them — deleting a folder never deletes books.
- On approval the owner chooses: the book stays under its owner's
  folder name, or moves to a ready program shelf (Quran and tafsir,
  hadith and seerah…).
- Only the owner can edit program shelves, move approved books between
  them and edit their metadata; these tools are hidden from other
  users.

## Guests, notifications and reports

- **A guest** with no account: browses, reads and downloads public
  program books. Sharing, reports and Drive sync need sign-in.
- **Approval notifications:** when your book is approved or rejected
  you get a notice on the Books page (the last known state is compared
  with the new server state when the page opens).
- **Reports:** any signed-in user can report an approved book
  (copyright, content, wrong metadata, corrupt file) and it goes to
  the owner's reports queue: dismiss, or remove the book from program
  books.
- **Unified search:** the Search page searches my books and program
  books alongside library results (fatwas, sermons, history…).

## Honest limits

- On mobile/browser, local storage is for TXT texts only for now;
  PDF/EPUB are downloaded and read on desktop, or from Drive.
- A free Supabase project pauses after a week of inactivity and wakes
  from the dashboard, and there is no automatic backup — which is why
  the backup to the `Rukn/sync` folder in the user's Drive is the
  safety net.
- Copyright is the sharer's responsibility (explicit confirmation
  before sending) plus owner review before any publishing.
