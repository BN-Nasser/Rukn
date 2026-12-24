-- Rukn free sync — one light-data row per user, private by RLS.
-- Run once in the Supabase SQL Editor (or `supabase db push`).
-- Only settings / prayer settings / khatma / bookmarks / adhkar
-- counters / reading position+goals ever land here (client allowlist
-- in renderer/src/lib/sync-core.js); the size check below is the
-- server-side backstop so the free tier can never fill with media.

create table if not exists public.rukn_sync (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    payload     jsonb not null,
    device_id   text not null default '',
    device_name text not null default '',
    updated_at  timestamptz not null default now(),
    constraint rukn_sync_payload_is_object check (jsonb_typeof(payload) = 'object'),
    constraint rukn_sync_payload_light check (pg_column_size(payload) <= 262144)
);

alter table public.rukn_sync enable row level security;

-- Each signed-in user can touch ONLY their own row. No anon access,
-- no cross-user reads — the publishable/anon key alone grants nothing.
drop policy if exists "rukn_sync_select_own" on public.rukn_sync;
create policy "rukn_sync_select_own"
    on public.rukn_sync for select
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists "rukn_sync_insert_own" on public.rukn_sync;
create policy "rukn_sync_insert_own"
    on public.rukn_sync for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "rukn_sync_update_own" on public.rukn_sync;
create policy "rukn_sync_update_own"
    on public.rukn_sync for update
    to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "rukn_sync_delete_own" on public.rukn_sync;
create policy "rukn_sync_delete_own"
    on public.rukn_sync for delete
    to authenticated
    using (auth.uid() = user_id);

revoke all on public.rukn_sync from anon;
grant select, insert, update, delete on public.rukn_sync to authenticated;
