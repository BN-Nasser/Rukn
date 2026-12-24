-- Rukn custom tabs — owner/user shelves for books and courses.
-- Run AFTER 20261224010000_rukn_books.sql (reuses rukn_moderators and
-- rukn_is_moderator()).
--
-- A custom tab lives in one area ('books' | 'courses') and holds item
-- references (jsonb [{id,title,meta}] — book ids or person/course ids).
-- Scopes, enforced server-side by RLS + guard trigger, not by the app:
--   * owner-created: 'private' (owner only) or 'program' (every user)
--   * user-created:  'private' (themselves) or 'pending' — asking for
--     the program; owner approval flips it to 'program' and it is
--     program-wide automatically, no second publishing step
--   * a non-moderator can NEVER write scope 'program' or origin
--     'owner', even calling the REST API directly with a flipped
--     local owner flag
--   * everyone (even signed out) reads 'program' tabs only; creators
--     read their own; moderators read/decide everything
-- Favorites are personal and stay on the device — never here.

create table if not exists public.rukn_custom_tabs (
    id text primary key,
    owner_id uuid not null references auth.users (id) on delete cascade,
    area text not null check (area in ('books', 'courses')),
    label text not null check (char_length(label) between 1 and 60),
    description text not null default '' check (char_length(description) <= 500),
    scope text not null default 'private'
        check (scope in ('private', 'pending', 'program', 'rejected')),
    origin text not null default 'user' check (origin in ('user', 'owner')),
    owner_name text,
    items jsonb not null default '[]'::jsonb
        check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 500),
    sort_order integer not null default 0,
    decision_note text,
    decided_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists rukn_custom_tabs_scope_idx
    on public.rukn_custom_tabs (area, scope, sort_order, created_at);
create index if not exists rukn_custom_tabs_owner_idx
    on public.rukn_custom_tabs (owner_id, created_at desc);

create or replace function public.rukn_custom_tabs_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    if (new.scope = 'program' or new.origin = 'owner')
       and not public.rukn_is_moderator() then
        raise exception 'only the owner/moderator can publish tabs to the program';
    end if;
    if tg_op = 'UPDATE' and old.scope = 'program'
       and new.scope <> 'program' and not public.rukn_is_moderator()
       and old.owner_id <> auth.uid() then
        raise exception 'only the tab creator or a moderator can unpublish a program tab';
    end if;
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists rukn_custom_tabs_guard_trg on public.rukn_custom_tabs;
create trigger rukn_custom_tabs_guard_trg
    before insert or update on public.rukn_custom_tabs
    for each row execute function public.rukn_custom_tabs_guard();

alter table public.rukn_custom_tabs enable row level security;

drop policy if exists rukn_custom_tabs_read on public.rukn_custom_tabs;
create policy rukn_custom_tabs_read on public.rukn_custom_tabs
    for select using (scope = 'program' or owner_id = auth.uid()
                      or public.rukn_is_moderator());

drop policy if exists rukn_custom_tabs_insert on public.rukn_custom_tabs;
create policy rukn_custom_tabs_insert on public.rukn_custom_tabs
    for insert with check (
        (owner_id = auth.uid() and scope in ('private', 'pending') and origin = 'user')
        or public.rukn_is_moderator());

drop policy if exists rukn_custom_tabs_update on public.rukn_custom_tabs;
create policy rukn_custom_tabs_update on public.rukn_custom_tabs
    for update using (owner_id = auth.uid() or public.rukn_is_moderator())
    with check (owner_id = auth.uid() or public.rukn_is_moderator());

drop policy if exists rukn_custom_tabs_delete on public.rukn_custom_tabs;
create policy rukn_custom_tabs_delete on public.rukn_custom_tabs
    for delete using (owner_id = auth.uid() or public.rukn_is_moderator());
