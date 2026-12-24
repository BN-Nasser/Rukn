-- Rukn owner panel — server-side authority, aggregate-only privacy.
-- Run AFTER 20261224000000_rukn_sync.sql (and books migration if used).
-- Seed the owner ONCE in the SQL Editor (replace the email):
--   insert into public.rukn_owners (user_id)
--   select id from auth.users where email = 'OWNER_EMAIL_HERE'
--   on conflict do nothing;
-- Existing moderators are copied to owners below so the current
-- owner keeps working; delete extra rows manually if that is wrong.
--
-- Security model (nothing here trusts the app):
--   * Owner = a row in rukn_owners, checked by rukn_is_owner()
--     (security definer, auth.uid()). No client flag/email can forge it.
--   * rukn_owners / bans / audit / usage have NO client write policies;
--     only security-definer RPCs (owner-checked) mutate them.
--   * The owner sees AGGREGATES only (counts, bytes, quota, health).
--     No policy or RPC returns another user's sync payload, notes,
--     files or tasks. Support access needs the user's own unexpired
--     grant, returns metadata only (section names + sizes + times),
--     and every use is written to the audit log.
--   * Announcements + feature flags: public read (active only),
--     owner-only write, every change audited by trigger.
--   * Bans are enforced by triggers on sync + books writes, so a
--     banned account cannot write even via the REST API directly.
-- Re-running this file is safe (idempotent).

create table if not exists public.rukn_owners (
    user_id uuid primary key references auth.users (id) on delete cascade,
    created_at timestamptz not null default now()
);

-- Carry the existing moderator/owner over (books migration).
do $$
begin
    if to_regclass('public.rukn_moderators') is not null then
        insert into public.rukn_owners (user_id)
        select user_id from public.rukn_moderators
        on conflict do nothing;
    end if;
end $$;

create or replace function public.rukn_is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
    select exists (select 1 from public.rukn_owners where user_id = auth.uid());
$$;

create or replace function public.rukn_require_owner()
returns void
language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.rukn_is_owner() then
        raise exception 'owner only' using errcode = '42501';
    end if;
end;
$$;

-- ---- audit log: append-only, owner-readable, never client-written ----
create table if not exists public.rukn_audit_log (
    id bigint generated always as identity primary key,
    actor_id uuid,
    action text not null check (char_length(action) between 1 and 80),
    target_type text not null default '',
    target_id text not null default '',
    details jsonb not null default '{}'::jsonb
        check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 4096),
    created_at timestamptz not null default now()
);
create index if not exists rukn_audit_created_idx
    on public.rukn_audit_log (created_at desc);

create or replace function public.rukn_audit(
    p_action text, p_target_type text default '',
    p_target_id text default '', p_details jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = public
as $$
    insert into public.rukn_audit_log (actor_id, action, target_type, target_id, details)
    values (auth.uid(), left(p_action, 80), left(coalesce(p_target_type, ''), 40),
            left(coalesce(p_target_id, ''), 160),
            case when pg_column_size(coalesce(p_details, '{}'::jsonb)) <= 4096
                 then coalesce(p_details, '{}'::jsonb) else '{}'::jsonb end);
$$;

-- ---- announcements + feature flags ----
create table if not exists public.rukn_announcements (
    id uuid primary key default gen_random_uuid(),
    title text not null check (char_length(title) between 1 and 140),
    body text not null default '' check (char_length(body) <= 2000),
    level text not null default 'info' check (level in ('info', 'success', 'warning')),
    active boolean not null default true,
    starts_at timestamptz not null default now(),
    ends_at timestamptz,
    created_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (ends_at is null or ends_at > starts_at)
);

create table if not exists public.rukn_feature_flags (
    key text primary key check (key ~ '^[a-z][a-z0-9_]{1,63}$'),
    label text not null default '',
    enabled boolean not null default true,
    updated_by uuid references auth.users (id) on delete set null,
    updated_at timestamptz not null default now()
);

insert into public.rukn_feature_flags (key, label) values
    ('sync', 'المزامنة'), ('community_books', 'كتب المجتمع'),
    ('community_courses', 'دورات المجتمع'), ('custom_adhkar', 'الأذكار المخصصة'),
    ('widgets', 'الويدجتات'), ('announcements', 'الإعلانات')
on conflict (key) do nothing;

-- ---- bans ----
create table if not exists public.rukn_bans (
    user_id uuid primary key references auth.users (id) on delete cascade,
    reason text not null default '' check (char_length(reason) <= 500),
    banned_by uuid references auth.users (id) on delete set null,
    expires_at timestamptz,
    created_at timestamptz not null default now()
);

create or replace function public.rukn_is_banned(p_user uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public
as $$
    select exists (
        select 1 from public.rukn_bans
        where user_id = p_user and (expires_at is null or expires_at > now()));
$$;

create or replace function public.rukn_ban_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
    target uuid;
begin
    target := coalesce(
        (to_jsonb(new) ->> 'user_id')::uuid,
        (to_jsonb(new) ->> 'owner_id')::uuid);
    if target is not null and public.rukn_is_banned(target)
       and not public.rukn_is_owner() then
        raise exception 'account suspended' using errcode = '42501';
    end if;
    return new;
end;
$$;

drop trigger if exists rukn_ban_guard_sync on public.rukn_sync;
create trigger rukn_ban_guard_sync
    before insert or update on public.rukn_sync
    for each row execute function public.rukn_ban_guard();

do $$
begin
    if to_regclass('public.rukn_books') is not null then
        drop trigger if exists rukn_ban_guard_books on public.rukn_books;
        create trigger rukn_ban_guard_books
            before insert or update on public.rukn_books
            for each row execute function public.rukn_ban_guard();
    end if;
end $$;

-- ---- daily usage (aggregate source; per-user rows never readable) ----
create table if not exists public.rukn_usage_daily (
    user_id uuid not null references auth.users (id) on delete cascade,
    day date not null default current_date,
    writes integer not null default 0,
    bytes bigint not null default 0,
    primary key (user_id, day)
);

create or replace function public.rukn_usage_count()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    insert into public.rukn_usage_daily (user_id, day, writes, bytes)
    values (new.user_id, current_date, 1, pg_column_size(new.payload))
    on conflict (user_id, day) do update
        set writes = public.rukn_usage_daily.writes + 1,
            bytes = public.rukn_usage_daily.bytes + excluded.bytes;
    return new;
end;
$$;

drop trigger if exists rukn_usage_count_trg on public.rukn_sync;
create trigger rukn_usage_count_trg
    after insert or update on public.rukn_sync
    for each row execute function public.rukn_usage_count();

-- ---- support access: user-granted, expiring, metadata only ----
create table if not exists public.rukn_support_grants (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    scope text not null default 'sync-metadata'
        check (scope in ('sync-metadata')),
    reason text not null default '' check (char_length(reason) <= 500),
    expires_at timestamptz not null default now() + interval '24 hours'
        check (expires_at <= now() + interval '7 days'),
    revoked_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists rukn_support_grants_user_idx
    on public.rukn_support_grants (user_id, expires_at desc);

-- ---- audit triggers for announcement/flag changes ----
create or replace function public.rukn_owner_change_audit()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    perform public.rukn_audit(
        tg_table_name || '.' || lower(tg_op), tg_table_name,
        coalesce(to_jsonb(coalesce(new, old)) ->> 'id',
                 to_jsonb(coalesce(new, old)) ->> 'key', ''),
        jsonb_build_object('active', to_jsonb(coalesce(new, old)) -> 'active',
                           'enabled', to_jsonb(coalesce(new, old)) -> 'enabled'));
    return coalesce(new, old);
end;
$$;

drop trigger if exists rukn_announcements_audit on public.rukn_announcements;
create trigger rukn_announcements_audit
    after insert or update or delete on public.rukn_announcements
    for each row execute function public.rukn_owner_change_audit();
drop trigger if exists rukn_flags_audit on public.rukn_feature_flags;
create trigger rukn_flags_audit
    after insert or update or delete on public.rukn_feature_flags
    for each row execute function public.rukn_owner_change_audit();

-- ---- RLS ----
alter table public.rukn_owners enable row level security;
alter table public.rukn_audit_log enable row level security;
alter table public.rukn_announcements enable row level security;
alter table public.rukn_feature_flags enable row level security;
alter table public.rukn_bans enable row level security;
alter table public.rukn_usage_daily enable row level security;
alter table public.rukn_support_grants enable row level security;

-- Owners list: you may only learn whether YOU are an owner.
drop policy if exists rukn_owners_self on public.rukn_owners;
create policy rukn_owners_self on public.rukn_owners
    for select using (user_id = auth.uid());

drop policy if exists rukn_audit_owner_read on public.rukn_audit_log;
create policy rukn_audit_owner_read on public.rukn_audit_log
    for select using (public.rukn_is_owner());

-- Announcements: everyone reads live ones; owner reads/writes all.
drop policy if exists rukn_announcements_read on public.rukn_announcements;
create policy rukn_announcements_read on public.rukn_announcements
    for select using (
        public.rukn_is_owner()
        or (active and starts_at <= now() and (ends_at is null or ends_at > now())));
drop policy if exists rukn_announcements_owner_write on public.rukn_announcements;
create policy rukn_announcements_owner_write on public.rukn_announcements
    for all using (public.rukn_is_owner()) with check (public.rukn_is_owner());

drop policy if exists rukn_flags_read on public.rukn_feature_flags;
create policy rukn_flags_read on public.rukn_feature_flags
    for select using (true);
drop policy if exists rukn_flags_owner_write on public.rukn_feature_flags;
create policy rukn_flags_owner_write on public.rukn_feature_flags
    for all using (public.rukn_is_owner()) with check (public.rukn_is_owner());

-- Bans: a user may see their own ban (so the app can explain it);
-- the owner sees all. Writes only through the RPCs below.
drop policy if exists rukn_bans_read on public.rukn_bans;
create policy rukn_bans_read on public.rukn_bans
    for select using (user_id = auth.uid() or public.rukn_is_owner());

-- Usage: no client reads at all (aggregates via owner RPC only).

-- Support grants: users manage only their own; owner may list active
-- grants (who consented) but content stays behind the logged RPC.
drop policy if exists rukn_support_own on public.rukn_support_grants;
create policy rukn_support_own on public.rukn_support_grants
    for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists rukn_support_owner_list on public.rukn_support_grants;
create policy rukn_support_owner_list on public.rukn_support_grants
    for select using (public.rukn_is_owner());

revoke all on public.rukn_owners, public.rukn_audit_log,
    public.rukn_bans, public.rukn_usage_daily, public.rukn_support_grants
    from anon;
revoke all on public.rukn_announcements, public.rukn_feature_flags from anon;
grant select on public.rukn_announcements, public.rukn_feature_flags to anon;
grant select on public.rukn_owners, public.rukn_audit_log, public.rukn_bans
    to authenticated;
grant select, insert, update, delete on public.rukn_announcements,
    public.rukn_feature_flags to authenticated;
grant select, insert, update, delete on public.rukn_support_grants
    to authenticated;

-- ---- RPCs ----
create or replace function public.rukn_am_owner()
returns boolean
language sql stable security definer set search_path = public
as $$ select public.rukn_is_owner(); $$;

-- Aggregate-only overview. Free-tier reference: 500 MB database.
create or replace function public.rukn_owner_overview()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
    result jsonb;
    pending_books bigint := 0;
    open_reports bigint := 0;
begin
    perform public.rukn_require_owner();
    if to_regclass('public.rukn_books') is not null then
        execute 'select count(*) from public.rukn_books where status = ''pending'''
            into pending_books;
    end if;
    if to_regclass('public.rukn_book_reports') is not null then
        execute 'select count(*) from public.rukn_book_reports where state = ''open'''
            into open_reports;
    end if;
    select jsonb_build_object(
        'users_total', (select count(*) from auth.users),
        'users_new_7d', (select count(*) from auth.users
                         where created_at > now() - interval '7 days'),
        'sync_users', (select count(*) from public.rukn_sync),
        'sync_active_24h', (select count(*) from public.rukn_sync
                            where updated_at > now() - interval '24 hours'),
        'sync_active_7d', (select count(*) from public.rukn_sync
                           where updated_at > now() - interval '7 days'),
        'sync_bytes_total', (select coalesce(sum(pg_column_size(payload)), 0)
                             from public.rukn_sync),
        'sync_bytes_avg', (select coalesce(round(avg(pg_column_size(payload))), 0)
                           from public.rukn_sync),
        'sync_bytes_max', (select coalesce(max(pg_column_size(payload)), 0)
                           from public.rukn_sync),
        'db_bytes', pg_database_size(current_database()),
        'db_quota_bytes', 524288000,
        'today_writes', (select coalesce(sum(writes), 0) from public.rukn_usage_daily
                         where day = current_date),
        'today_bytes', (select coalesce(sum(bytes), 0) from public.rukn_usage_daily
                        where day = current_date),
        'today_users', (select count(*) from public.rukn_usage_daily
                        where day = current_date),
        'bans_active', (select count(*) from public.rukn_bans
                        where expires_at is null or expires_at > now()),
        'announcements_active', (select count(*) from public.rukn_announcements
                                 where active and starts_at <= now()
                                   and (ends_at is null or ends_at > now())),
        'support_grants_active', (select count(*) from public.rukn_support_grants
                                  where revoked_at is null and expires_at > now()),
        'pending_books', pending_books,
        'open_reports', open_reports,
        'generated_at', now()
    ) into result;
    return result;
end;
$$;

create or replace function public.rukn_owner_ban(
    p_user uuid, p_reason text default '', p_days integer default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    perform public.rukn_require_owner();
    if p_user = auth.uid() then
        raise exception 'cannot ban yourself';
    end if;
    if exists (select 1 from public.rukn_owners where user_id = p_user) then
        raise exception 'cannot ban an owner';
    end if;
    insert into public.rukn_bans (user_id, reason, banned_by, expires_at)
    values (p_user, left(coalesce(p_reason, ''), 500), auth.uid(),
            case when p_days is null then null
                 else now() + make_interval(days => greatest(1, least(p_days, 3650))) end)
    on conflict (user_id) do update
        set reason = excluded.reason, banned_by = excluded.banned_by,
            expires_at = excluded.expires_at, created_at = now();
    perform public.rukn_audit('ban', 'user', p_user::text,
        jsonb_build_object('days', p_days));
end;
$$;

create or replace function public.rukn_owner_unban(p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    perform public.rukn_require_owner();
    delete from public.rukn_bans where user_id = p_user;
    perform public.rukn_audit('unban', 'user', p_user::text, '{}'::jsonb);
end;
$$;

-- Support snapshot: metadata ONLY, requires the user's live grant,
-- and the access itself is audit-logged before anything returns.
create or replace function public.rukn_support_snapshot(p_user uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
    grant_row public.rukn_support_grants%rowtype;
    sync_row public.rukn_sync%rowtype;
begin
    perform public.rukn_require_owner();
    select * into grant_row from public.rukn_support_grants
    where user_id = p_user and revoked_at is null and expires_at > now()
    order by created_at desc limit 1;
    if not found then
        raise exception 'no active support consent from this user'
            using errcode = '42501';
    end if;
    perform public.rukn_audit('support.access', 'user', p_user::text,
        jsonb_build_object('grant_id', grant_row.id, 'scope', grant_row.scope));
    select * into sync_row from public.rukn_sync where user_id = p_user;
    return jsonb_build_object(
        'grant_expires_at', grant_row.expires_at,
        'has_sync_row', sync_row.user_id is not null,
        'sync_updated_at', sync_row.updated_at,
        'sync_bytes', case when sync_row.user_id is null then 0
                           else pg_column_size(sync_row.payload) end,
        'section_names', case when sync_row.user_id is null then '[]'::jsonb
                              else (select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
                                    from jsonb_object_keys(sync_row.payload) as k) end,
        'banned', public.rukn_is_banned(p_user)
    );
end;
$$;

revoke all on function public.rukn_is_owner(), public.rukn_require_owner(),
    public.rukn_audit(text, text, text, jsonb), public.rukn_is_banned(uuid),
    public.rukn_am_owner(), public.rukn_owner_overview(),
    public.rukn_owner_ban(uuid, text, integer), public.rukn_owner_unban(uuid),
    public.rukn_support_snapshot(uuid) from public, anon;
grant execute on function public.rukn_am_owner(), public.rukn_owner_overview(),
    public.rukn_owner_ban(uuid, text, integer), public.rukn_owner_unban(uuid),
    public.rukn_support_snapshot(uuid) to authenticated;
-- RLS policies evaluate these as the calling role; they only ever
-- answer about the caller (or a ban flag), never grant anything.
grant execute on function public.rukn_is_owner(), public.rukn_is_banned(uuid)
    to anon, authenticated;

notify pgrst, 'reload schema';
