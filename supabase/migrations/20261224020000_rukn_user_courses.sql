-- Rukn user courses & playlists — owner publishing + approval queue.
-- Run AFTER 20261224010000_rukn_books.sql (reuses rukn_moderators and
-- rukn_is_moderator()). Seed yourself as owner/moderator once:
--   insert into public.rukn_moderators (user_id)
--   select id from auth.users where email = 'OWNER_EMAIL_HERE';
--
-- Rules enforced server-side by RLS + trigger, not by the app:
--   * anyone (even signed out) reads APPROVED courses/playlists only
--   * a signed-in user submits as private/pending, never approved
--   * only moderators (the owner) approve/reject, edit submissions
--     while approving, publish owner courses immediately, and
--     create/edit/delete sheikhs (rukn_course_people)
-- Private entries never need to come here — they stay on the device
-- and in the user's own backup/Drive metadata.

create table if not exists public.rukn_course_people (
    id text primary key,
    created_by uuid references auth.users (id) on delete set null,
    name text not null check (char_length(name) between 1 and 120),
    title text not null default '',
    bio text not null default '' check (char_length(bio) <= 2000),
    avatar text,
    channel_url text,
    cover_color text not null default 'emerald',
    sort_order integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.rukn_user_courses (
    id text primary key,
    owner_id uuid not null references auth.users (id) on delete cascade,
    kind text not null default 'course' check (kind in ('course', 'playlist')),
    title text not null check (char_length(title) between 1 and 180),
    category text not null default 'أخرى',
    description text not null default '' check (char_length(description) <= 2000),
    cover_color text not null default 'emerald',
    thumbnail text,
    person_id text,
    person_name text,
    source_urls jsonb not null default '[]'::jsonb
        check (jsonb_typeof(source_urls) = 'array' and jsonb_array_length(source_urls) <= 20),
    playlist_id text,
    playlist_url text,
    source text not null default 'youtube',
    lessons jsonb not null default '[]'::jsonb
        check (jsonb_typeof(lessons) = 'array' and jsonb_array_length(lessons) <= 1000),
    visibility text not null default 'private'
        check (visibility in ('private', 'community')),
    status text not null default 'private'
        check (status in ('private', 'pending', 'approved', 'rejected')),
    origin text not null default 'user' check (origin in ('user', 'owner')),
    owner_name text,
    sort_order integer not null default 0,
    decision_note text,
    submitted_at timestamptz,
    decided_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists rukn_user_courses_status_idx
    on public.rukn_user_courses (status, sort_order, decided_at desc);
create index if not exists rukn_user_courses_owner_idx
    on public.rukn_user_courses (owner_id, created_at desc);

-- A non-moderator can never create/move an entry into 'approved' or
-- claim origin 'owner', even by calling the REST API directly.
create or replace function public.rukn_user_courses_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    if (new.status = 'approved' or new.origin = 'owner')
       and not public.rukn_is_moderator() then
        raise exception 'only the owner/moderator can publish courses';
    end if;
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists rukn_user_courses_guard_trg on public.rukn_user_courses;
create trigger rukn_user_courses_guard_trg
    before insert or update on public.rukn_user_courses
    for each row execute function public.rukn_user_courses_guard();

alter table public.rukn_course_people enable row level security;
alter table public.rukn_user_courses enable row level security;

-- People: public read (they are published sheikh cards);
-- only moderators write.
drop policy if exists rukn_course_people_public_read on public.rukn_course_people;
create policy rukn_course_people_public_read on public.rukn_course_people
    for select using (true);

drop policy if exists rukn_course_people_moderator_write on public.rukn_course_people;
create policy rukn_course_people_moderator_write on public.rukn_course_people
    for all using (public.rukn_is_moderator())
    with check (public.rukn_is_moderator());

-- Entries: public reads approved; owners read/write their own;
-- moderators read and decide everything (incl. immediate publish).
drop policy if exists rukn_user_courses_read on public.rukn_user_courses;
create policy rukn_user_courses_read on public.rukn_user_courses
    for select using (status = 'approved' or owner_id = auth.uid()
                      or public.rukn_is_moderator());

drop policy if exists rukn_user_courses_insert on public.rukn_user_courses;
create policy rukn_user_courses_insert on public.rukn_user_courses
    for insert with check (
        (owner_id = auth.uid() and status in ('private', 'pending') and origin = 'user')
        or public.rukn_is_moderator());

drop policy if exists rukn_user_courses_update on public.rukn_user_courses;
create policy rukn_user_courses_update on public.rukn_user_courses
    for update using (owner_id = auth.uid() or public.rukn_is_moderator())
    with check (owner_id = auth.uid() or public.rukn_is_moderator());

drop policy if exists rukn_user_courses_delete on public.rukn_user_courses;
create policy rukn_user_courses_delete on public.rukn_user_courses
    for delete using (owner_id = auth.uid() or public.rukn_is_moderator());
