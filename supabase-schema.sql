-- Rukn 1.1.4 — Supabase free-tier schema (optional adapter only).
-- Run once in the Supabase SQL Editor, in MOHAMED's own free project.
-- Cost: $0 (free tier). One row per user, RLS: users can only read/write
-- their own row. Never put the service_role key in the app — anon key only.
create table if not exists public.rukn_sync (
  user_id uuid primary key references auth.users (id) on delete cascade,
  snapshot jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.rukn_sync enable row level security;
drop policy if exists "own row only" on public.rukn_sync;
create policy "own row only" on public.rukn_sync
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
