-- GroupSplit Phase 2 Initial Migration (Security-Hardened)
-- Tables: profiles, credentials, groups, group_members
-- Security:
--   - Strict RLS on all tables
--   - Isolated deny-all credentials table (server/service_role only)
--   - Atomic create_group() RPC (no direct client INSERT into groups)
--   - Concurrent-safe last-admin protection trigger + transfer_group_ownership() RPC
--   - Column-level profile update grants + immutability trigger
--   - Atomic record_failed_pin_attempt() RPC (prevents concurrent lockout bypass)
--   - CSPRNG 8+ char invite codes (never used as auth credentials)

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Shared updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Profiles (linked 1:1 to Supabase auth.users)
--    NOTE: username, id, default_currency, and created_at are immutable.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  display_name text not null,
  avatar_url text,
  default_currency text not null default 'LKR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_username_format check (username ~ '^[a-z0-9._-]{3,24}$'),
  constraint profiles_display_name_length check (char_length(trim(display_name)) between 2 and 60),
  constraint profiles_default_currency_lkr check (default_currency = 'LKR')
);

create unique index if not exists profiles_username_lower_uidx
  on public.profiles (lower(username));

create or replace function public.enforce_profile_immutable_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Profile id is immutable';
  end if;
  if new.username is distinct from old.username then
    raise exception 'Username is immutable';
  end if;
  if new.default_currency is distinct from old.default_currency then
    raise exception 'Default currency cannot be modified directly';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'created_at is immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_immutable_fields on public.profiles;
create trigger trg_profiles_immutable_fields
  before update on public.profiles
  for each row execute function public.enforce_profile_immutable_fields();

-- ---------------------------------------------------------------------------
-- 3. Credentials (server-only PIN hash & lockout state)
--    NEVER readable or writable by anon/authenticated roles directly.
--    Members choose their own PIN; admins must never set/view member PINs.
-- ---------------------------------------------------------------------------
create table if not exists public.credentials (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  pin_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint credentials_failed_attempts_non_negative check (failed_attempts >= 0)
);

drop trigger if exists trg_credentials_updated_at on public.credentials;
create trigger trg_credentials_updated_at
  before update on public.credentials
  for each row execute function public.set_updated_at();

-- Atomic brute-force failure recording (prevents concurrent lockout bypass)
create or replace function public.record_failed_pin_attempt(
  p_user_id uuid,
  p_max_attempts integer default 5,
  p_lockout_minutes integer default 15
)
returns table (failed_attempts integer, locked_until timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.credentials c
  set
    failed_attempts = c.failed_attempts + 1,
    locked_until = case
      when c.failed_attempts + 1 >= p_max_attempts
        then now() + make_interval(mins => p_lockout_minutes)
      else c.locked_until
    end
  where c.user_id = p_user_id
  returning c.failed_attempts, c.locked_until;
end;
$$;

revoke all on function public.record_failed_pin_attempt(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.record_failed_pin_attempt(uuid, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Groups (multi-group membership with unique CSPRNG invitation code)
--    invite_code is strictly for joining a group, NEVER for authentication.
-- ---------------------------------------------------------------------------
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'Friends',
  description text,
  invite_code text not null unique,
  default_currency text not null default 'LKR',
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint groups_name_length check (char_length(trim(name)) between 2 and 80),
  constraint groups_category_length check (char_length(trim(category)) between 2 and 40),
  constraint groups_invite_code_format check (invite_code ~ '^[A-HJ-NP-Z2-9]{8,12}$'),
  constraint groups_default_currency_lkr check (default_currency = 'LKR')
);

create index if not exists groups_created_by_idx
  on public.groups (created_by);

drop trigger if exists trg_groups_updated_at on public.groups;
create trigger trg_groups_updated_at
  before update on public.groups
  for each row execute function public.set_updated_at();

-- CSPRNG invitation code generator (8 chars from unambiguous 32-char alphabet)
-- Resolves pgcrypto's actual installed schema via pg_catalog so this works both
-- on fresh Supabase projects (extensions schema) and existing databases where
-- pgcrypto may already live in another schema (e.g., public), without relocating it.
create or replace function public.generate_invite_code(p_length integer default 8)
returns text
language plpgsql
security definer
set search_path = public, extensions, pg_catalog
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ext_schema text;
  v_bytes bytea;
  v_code text := '';
  v_i integer;
  v_idx integer;
begin
  if p_length < 8 or p_length > 12 then
    raise exception 'Invite code length must be between 8 and 12 characters';
  end if;

  select n.nspname
    into v_ext_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if v_ext_schema is null then
    raise exception 'Required extension pgcrypto is not installed';
  end if;

  execute format('select %I.gen_random_bytes($1)', v_ext_schema)
    into v_bytes
    using p_length;

  for v_i in 0..(p_length - 1) loop
    v_idx := (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1;
    v_code := v_code || substr(v_alphabet, v_idx, 1);
  end loop;

  return v_code;
end;
$$;

revoke all on function public.generate_invite_code(integer) from public, anon, authenticated;
grant execute on function public.generate_invite_code(integer) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Group Members (one persistent account can join multiple groups)
-- ---------------------------------------------------------------------------
create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),

  constraint group_members_role_valid check (role in ('admin', 'member')),
  constraint group_members_group_user_unique unique (group_id, user_id)
);

create index if not exists group_members_user_id_idx
  on public.group_members (user_id);

create index if not exists group_members_group_role_idx
  on public.group_members (group_id, role);

-- Concurrent-safe protection preventing removal/demotion of the final group admin
create or replace function public.prevent_last_admin_loss()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_remaining_admins integer;
begin
  -- Only guard rows that were previously admins
  if old.role <> 'admin' then
    return coalesce(new, old);
  end if;

  -- If an UPDATE keeps the row as admin, allow
  if tg_op = 'UPDATE' and new.role = 'admin' and new.group_id = old.group_id then
    return new;
  end if;

  -- Lock parent group row to serialize concurrent demotions/deletions.
  -- If parent group row is gone (cascading group deletion), allow delete.
  perform 1
  from public.groups g
  where g.id = old.group_id
  for update;

  if not found then
    return coalesce(new, old);
  end if;

  select count(*)
    into v_remaining_admins
  from public.group_members gm
  where gm.group_id = old.group_id
    and gm.role = 'admin'
    and gm.id <> old.id;

  if v_remaining_admins < 1 then
    raise exception 'Cannot remove or demote the last administrator of a group';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_prevent_last_admin_loss on public.group_members;
create trigger trg_prevent_last_admin_loss
  before update or delete on public.group_members
  for each row execute function public.prevent_last_admin_loss();

-- ---------------------------------------------------------------------------
-- 6. SECURITY DEFINER Membership Helpers (avoid RLS recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_group_member(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
  );
$$;

create or replace function public.is_group_admin(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
      and gm.role = 'admin'
  );
$$;

revoke all on function public.is_group_member(uuid) from public;
grant execute on function public.is_group_member(uuid) to authenticated;

revoke all on function public.is_group_admin(uuid) from public;
grant execute on function public.is_group_admin(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Row Level Security (RLS) & Column-Level Grants
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.credentials enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

-- credentials: strict deny-all for client roles (service_role only server-side)
revoke all on table public.credentials from anon, authenticated;

-- profiles: restrict UPDATE to safe owner-editable columns only
revoke all on table public.profiles from anon;
revoke insert, update, delete on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name, avatar_url) on table public.profiles to authenticated;

drop policy if exists "profiles_select_own_or_shared_group" on public.profiles;
create policy "profiles_select_own_or_shared_group"
  on public.profiles
  for select
  to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.group_members my_gm
      join public.group_members other_gm
        on other_gm.group_id = my_gm.group_id
      where my_gm.user_id = auth.uid()
        and other_gm.user_id = profiles.id
    )
  );

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- groups: NO direct client INSERT (must go through atomic create_group RPC)
-- invite_code is EXCLUDED from authenticated SELECT grants so regular members
-- can never read it via Supabase REST or client queries. Admins use
-- get_group_invite_code() / rotate_group_invite_code().
revoke all on table public.groups from anon;
revoke select, insert, delete on table public.groups from authenticated;
grant select (id, name, category, description, default_currency, created_by, created_at, updated_at)
  on table public.groups to authenticated;
grant update (name, category, description) on table public.groups to authenticated;

drop policy if exists "groups_select_members" on public.groups;
create policy "groups_select_members"
  on public.groups
  for select
  to authenticated
  using (public.is_group_member(id));

drop policy if exists "groups_insert_authenticated" on public.groups;

drop policy if exists "groups_update_admins" on public.groups;
create policy "groups_update_admins"
  on public.groups
  for update
  to authenticated
  using (public.is_group_admin(id))
  with check (public.is_group_admin(id));

-- group_members: NO direct client INSERT (use create_group / join_group_by_invite_code)
revoke all on table public.group_members from anon;
revoke insert on table public.group_members from authenticated;
grant select, delete on table public.group_members to authenticated;
grant update (role) on table public.group_members to authenticated;

drop policy if exists "group_members_select_same_group" on public.group_members;
create policy "group_members_select_same_group"
  on public.group_members
  for select
  to authenticated
  using (public.is_group_member(group_id));

drop policy if exists "group_members_update_admins" on public.group_members;
create policy "group_members_update_admins"
  on public.group_members
  for update
  to authenticated
  using (public.is_group_admin(group_id))
  with check (public.is_group_admin(group_id));

drop policy if exists "group_members_delete_admin_or_self" on public.group_members;
create policy "group_members_delete_admin_or_self"
  on public.group_members
  for delete
  to authenticated
  using (
    public.is_group_admin(group_id)
    or user_id = auth.uid()
  );

-- ---------------------------------------------------------------------------
-- 8. Transactional RPCs: create_group, transfer_group_ownership, join_group_by_invite_code
-- ---------------------------------------------------------------------------
create or replace function public.create_group(
  p_name text,
  p_category text default 'Friends',
  p_description text default null
)
returns table (id uuid, name text, invite_code text, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_name text := trim(coalesce(p_name, ''));
  v_clean_category text := trim(coalesce(p_category, 'Friends'));
  v_invite_code text;
  v_group_id uuid;
  v_created_at timestamptz;
  v_attempts integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_clean_name) < 2 or char_length(v_clean_name) > 80 then
    raise exception 'Group name must be between 2 and 80 characters';
  end if;

  if char_length(v_clean_category) < 2 or char_length(v_clean_category) > 40 then
    raise exception 'Group category must be between 2 and 40 characters';
  end if;

  loop
    v_attempts := v_attempts + 1;
    v_invite_code := public.generate_invite_code(8);

    begin
      insert into public.groups (name, category, description, invite_code, default_currency, created_by)
      values (v_clean_name, v_clean_category, nullif(trim(coalesce(p_description, '')), ''), v_invite_code, 'LKR', v_user_id)
      returning groups.id, groups.created_at
        into v_group_id, v_created_at;
      exit;
    exception
      when unique_violation then
        if v_attempts >= 5 then
          raise exception 'Could not generate a unique invitation code';
        end if;
    end;
  end loop;

  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, v_user_id, 'admin');

  return query select v_group_id, v_clean_name, v_invite_code, v_created_at;
end;
$$;

revoke all on function public.create_group(text, text, text) from public, anon;
grant execute on function public.create_group(text, text, text) to authenticated;

create or replace function public.transfer_group_ownership(
  p_group_id uuid,
  p_new_admin_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_target_exists boolean;
begin
  if v_caller_id is null then
    raise exception 'Authentication required';
  end if;

  -- Lock group row to serialize ownership changes
  perform 1
  from public.groups g
  where g.id = p_group_id
  for update;

  if not found then
    raise exception 'Group not found';
  end if;

  if not public.is_group_admin(p_group_id) then
    raise exception 'Only a group administrator can transfer ownership';
  end if;

  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = p_new_admin_user_id
  )
  into v_target_exists;

  if not v_target_exists then
    raise exception 'Target user is not a member of this group';
  end if;

  -- Promote target first so the group always has at least one admin
  update public.group_members
  set role = 'admin'
  where group_id = p_group_id
    and user_id = p_new_admin_user_id;

  -- Caller steps down to regular member only when transferring to someone else
  if p_new_admin_user_id <> v_caller_id then
    update public.group_members
    set role = 'member'
    where group_id = p_group_id
      and user_id = v_caller_id;
  end if;
end;
$$;

revoke all on function public.transfer_group_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_group_ownership(uuid, uuid) to authenticated;

create or replace function public.join_group_by_invite_code(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_code text := upper(trim(coalesce(code, '')));
  v_group_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_code !~ '^[A-HJ-NP-Z2-9]{8,12}$' then
    raise exception 'Invalid invitation code';
  end if;

  select g.id
    into v_group_id
  from public.groups g
  where g.invite_code = v_clean_code;

  if v_group_id is null then
    raise exception 'Invalid invitation code';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, v_user_id, 'member')
  on conflict (group_id, user_id) do nothing;

  return v_group_id;
end;
$$;

revoke all on function public.join_group_by_invite_code(text) from public, anon;
grant execute on function public.join_group_by_invite_code(text) to authenticated;

-- Admin-only invitation code retrieval (regular members are denied)
create or replace function public.get_group_invite_code(p_group_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_group_admin(p_group_id) then
    raise exception 'Only group administrators can view the invitation code';
  end if;

  select g.invite_code
    into v_code
  from public.groups g
  where g.id = p_group_id;

  if v_code is null then
    raise exception 'Group not found';
  end if;

  return v_code;
end;
$$;

revoke all on function public.get_group_invite_code(uuid) from public, anon;
grant execute on function public.get_group_invite_code(uuid) to authenticated;

-- Admin-only invitation code rotation (invalidates previous code immediately)
create or replace function public.rotate_group_invite_code(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_code text;
  v_attempts integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_group_admin(p_group_id) then
    raise exception 'Only group administrators can rotate the invitation code';
  end if;

  loop
    v_attempts := v_attempts + 1;
    v_new_code := public.generate_invite_code(8);

    begin
      update public.groups
      set invite_code = v_new_code
      where id = p_group_id;

      if not found then
        raise exception 'Group not found';
      end if;

      return v_new_code;
    exception
      when unique_violation then
        if v_attempts >= 5 then
          raise exception 'Could not generate a unique invitation code';
        end if;
    end;
  end loop;
end;
$$;

revoke all on function public.rotate_group_invite_code(uuid) from public, anon;
grant execute on function public.rotate_group_invite_code(uuid) to authenticated;
