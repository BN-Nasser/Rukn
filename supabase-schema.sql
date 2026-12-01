-- Rukn 1.1.4 — Supabase schema (optional adapter only).
-- Run once in the Supabase SQL Editor, in MOHAMED's own project.
-- One row per user, RLS: users can only read/write their own row.
-- Never put the service_role key in the app — anon key only.
create table if not exists public.rukn_sync (
  user_id uuid primary key references auth.users (id) on delete cascade,
  snapshot jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.rukn_sync enable row level security;
drop policy if exists "own row only" on public.rukn_sync;
create policy "own row only" on public.rukn_sync
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Rukn 1.1.18 fix — the 2026-12-01 "permission denied for table
-- rukn_sync" (PostgREST 42501): the table + RLS policy alone are NOT
-- enough. A table created in the SQL Editor grants NOTHING to the
-- anon/authenticated roles, so EVERY sync request failed — even for the
-- signed-in owner of the row — with "permission denied for table
-- rukn_sync". The RLS policy above still limits every user to their
-- own row; these GRANTs only let the authenticated role reach the
-- table at all. Re-run this whole file (or just the GRANT line) in the
-- Supabase SQL Editor after any fresh project/table setup.
grant select, insert, update, delete on public.rukn_sync to authenticated;
