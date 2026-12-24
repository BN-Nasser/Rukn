-- Rukn user books — community approval queue (free Supabase tier).
-- Run AFTER 20261224000000_rukn_sync.sql in the SQL Editor.
-- Then seed yourself as the owner/moderator (replace the email):
--   insert into public.rukn_moderators (user_id)
--   select id from auth.users where email = 'OWNER_EMAIL_HERE';
--
-- Rules enforced server-side by RLS + trigger, not by the app:
--   * anyone (even signed out) can read APPROVED books only
--   * a signed-in user submits books as private/pending, never approved
--   * only moderators approve/reject/move community books
--   * reports are insert-only for users, readable by moderators
-- Book FILES: host free and put the https URL in download_url
-- (GitHub Pages / Drive public link), or create a public Storage
-- bucket named rukn-books (free tier: 1GB total) and store its
-- public URL. Private books never come here — they stay on the
-- device and in the user's own Drive «Rukn/books» folder.

create table if not exists public.rukn_moderators (
    user_id uuid primary key references auth.users (id) on delete cascade,
    created_at timestamptz not null default now()
);

create table if not exists public.rukn_books (
    id text primary key,
    owner_id uuid not null references auth.users (id) on delete cascade,
    title text not null check (char_length(title) between 1 and 160),
    author text not null default '',
    category text not null default 'أخرى',
    description text not null default '' check (char_length(description) <= 2000),
    cover_color text not null default 'emerald',
    format text not null check (format in ('pdf', 'epub', 'txt')),
    file_name text not null default '',
    size_bytes bigint not null default 0 check (size_bytes >= 0 and size_bytes <= 52428800),
    sha256 text not null default '',
    status text not null default 'pending'
        check (status in ('private', 'pending', 'approved', 'rejected')),
    download_url text,
    owner_name text not null default '',
    folder_name text not null default '',
    community_folder_id text,
    community_folder_name text,
    decision_note text,
    submitted_at timestamptz not null default now(),
    decided_at timestamptz,
    downloads integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.rukn_book_reports (
    id uuid primary key default gen_random_uuid(),
    book_id text not null references public.rukn_books (id) on delete cascade,
    reporter_id uuid not null references auth.users (id) on delete cascade,
    reason text not null check (reason in
        ('copyright', 'inappropriate', 'wrong-metadata', 'broken-file', 'other')),
    note text check (char_length(coalesce(note, '')) <= 500),
    state text not null default 'open' check (state in ('open', 'dismissed', 'actioned')),
    created_at timestamptz not null default now(),
    unique (book_id, reporter_id, state)
);

create index if not exists rukn_books_status_idx on public.rukn_books (status, decided_at desc);
create index if not exists rukn_books_owner_idx on public.rukn_books (owner_id, created_at desc);
create index if not exists rukn_reports_state_idx on public.rukn_book_reports (state, created_at);

create or replace function public.rukn_is_moderator()
returns boolean
language sql stable security definer set search_path = public
as $$
    select exists (select 1 from public.rukn_moderators where user_id = auth.uid());
$$;

-- A non-moderator can never create or move a book into 'approved',
-- even by calling the REST API directly.
create or replace function public.rukn_books_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    if new.status = 'approved' and not public.rukn_is_moderator() then
        raise exception 'only the owner/moderator can approve books';
    end if;
    if tg_op = 'UPDATE' and old.status = 'approved'
       and new.status <> 'approved' and not public.rukn_is_moderator()
       and old.owner_id <> auth.uid() then
        raise exception 'only the owner of the book or a moderator can unpublish it';
    end if;
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists rukn_books_guard_trg on public.rukn_books;
create trigger rukn_books_guard_trg
    before insert or update on public.rukn_books
    for each row execute function public.rukn_books_guard();

alter table public.rukn_moderators enable row level security;
alter table public.rukn_books enable row level security;
alter table public.rukn_book_reports enable row level security;

-- Moderators: a user may only see whether THEY are a moderator.
drop policy if exists rukn_moderators_self on public.rukn_moderators;
create policy rukn_moderators_self on public.rukn_moderators
    for select using (user_id = auth.uid());

-- Books: public reads approved; owners read/write their own;
-- moderators read and decide everything.
drop policy if exists rukn_books_public_read on public.rukn_books;
create policy rukn_books_public_read on public.rukn_books
    for select using (status = 'approved' or owner_id = auth.uid() or public.rukn_is_moderator());

drop policy if exists rukn_books_owner_insert on public.rukn_books;
create policy rukn_books_owner_insert on public.rukn_books
    for insert with check (owner_id = auth.uid() and status in ('private', 'pending'));

drop policy if exists rukn_books_owner_update on public.rukn_books;
create policy rukn_books_owner_update on public.rukn_books
    for update using (owner_id = auth.uid() or public.rukn_is_moderator())
    with check (owner_id = auth.uid() or public.rukn_is_moderator());

drop policy if exists rukn_books_owner_delete on public.rukn_books;
create policy rukn_books_owner_delete on public.rukn_books
    for delete using (owner_id = auth.uid() or public.rukn_is_moderator());

-- Reports: signed-in users file them; only moderators read/decide.
drop policy if exists rukn_reports_insert on public.rukn_book_reports;
create policy rukn_reports_insert on public.rukn_book_reports
    for insert with check (reporter_id = auth.uid());

drop policy if exists rukn_reports_moderator on public.rukn_book_reports;
create policy rukn_reports_moderator on public.rukn_book_reports
    for select using (public.rukn_is_moderator());

drop policy if exists rukn_reports_moderator_update on public.rukn_book_reports;
create policy rukn_reports_moderator_update on public.rukn_book_reports
    for update using (public.rukn_is_moderator()) with check (public.rukn_is_moderator());
