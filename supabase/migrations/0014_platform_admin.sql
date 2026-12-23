-- ===========================================================================
-- GroupSplit Migration 0014: Owner-Only Platform Admin & App Settings
-- ===========================================================================
-- Security guarantees:
--   1. `profiles.is_platform_admin` defaults to FALSE and CANNOT be modified
--      by authenticated users (enforced by immutability trigger).
--   2. Admin RPCs strictly verify `is_platform_admin = true` inside Postgres.
--   3. NEVER exposes PIN hashes, credentials, emails, or private balances.
--   4. `app_settings` holds non-sensitive app controls (banner & sign-up toggle).
-- ===========================================================================

alter table public.profiles
  add column if not exists is_platform_admin boolean not null default false;

-- Protect is_platform_admin from client self-promotion
create or replace function public.enforce_profile_immutable_fields()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' then
    if new.id is distinct from old.id then
      raise exception 'Profile ID cannot be modified.' using errcode = '42501';
    end if;
    if new.username is distinct from old.username then
      raise exception 'Username cannot be modified.' using errcode = '42501';
    end if;
    if new.default_currency is distinct from old.default_currency then
      raise exception 'Default currency cannot be modified.' using errcode = '42501';
    end if;
    if new.is_platform_admin is distinct from old.is_platform_admin then
      raise exception 'Platform admin role cannot be modified.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Singleton app settings table
create table if not exists public.app_settings (
  id integer primary key default 1,
  announcement_text text not null default '',
  announcement_enabled boolean not null default false,
  registrations_enabled boolean not null default true,
  updated_at timestamptz not null default now(),

  constraint app_settings_singleton check (id = 1),
  constraint app_settings_announcement_len check (char_length(announcement_text) <= 240)
);

insert into public.app_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.app_settings enable row level security;

drop policy if exists "app_settings_select_authenticated" on public.app_settings;
create policy "app_settings_select_authenticated"
  on public.app_settings
  for select
  to authenticated
  using (true);

revoke insert, update, delete on table public.app_settings from public, anon, authenticated;
grant select on table public.app_settings to authenticated;

-- Helper: is caller the platform owner/admin?
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select p.is_platform_admin
      from public.profiles p
     where p.id = auth.uid()
       and p.deleted_at is null
  ), false);
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- Owner-only overview RPC (safe counts + safe directory metadata only)
create or replace function public.get_admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_stats jsonb;
  v_members jsonb;
  v_groups jsonb;
  v_settings jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'ADMIN_ONLY: Access denied.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'active_users', (select count(*) from public.profiles where deleted_at is null),
    'deleted_users', (select count(*) from public.profiles where deleted_at is not null),
    'total_groups', (select count(*) from public.groups),
    'total_hangouts', (select count(*) from public.hangouts),
    'total_expenses', (select count(*) from public.expenses),
    'total_loans', (select count(*) from public.personal_loans)
  ) into v_stats;

  select coalesce(jsonb_agg(row_to_json(m) order by m.created_at desc), '[]'::jsonb)
    into v_members
    from (
      select
        p.id,
        p.username,
        p.display_name,
        p.is_platform_admin,
        p.deleted_at,
        p.created_at
      from public.profiles p
      order by p.created_at desc
      limit 200
    ) m;

  select coalesce(jsonb_agg(row_to_json(g) order by g.created_at desc), '[]'::jsonb)
    into v_groups
    from (
      select
        gr.id,
        gr.name,
        gr.category,
        gr.created_at,
        (select count(*) from public.group_members gm where gm.group_id = gr.id) as member_count
      from public.groups gr
      order by gr.created_at desc
      limit 200
    ) g;

  select row_to_json(s)::jsonb
    into v_settings
    from public.app_settings s
   where s.id = 1;

  return jsonb_build_object(
    'stats', v_stats,
    'members', v_members,
    'groups', v_groups,
    'settings', v_settings
  );
end;
$$;

revoke all on function public.get_admin_overview() from public, anon;
grant execute on function public.get_admin_overview() to authenticated;

-- Owner-only app settings updater
create or replace function public.update_app_settings(
  p_announcement_text text,
  p_announcement_enabled boolean,
  p_registrations_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'ADMIN_ONLY: Access denied.' using errcode = '42501';
  end if;

  update public.app_settings
     set announcement_text = left(trim(coalesce(p_announcement_text, '')), 240),
         announcement_enabled = coalesce(p_announcement_enabled, false),
         registrations_enabled = coalesce(p_registrations_enabled, true),
         updated_at = now()
   where id = 1;

  return true;
end;
$$;

revoke all on function public.update_app_settings(text, boolean, boolean) from public, anon;
grant execute on function public.update_app_settings(text, boolean, boolean) to authenticated;
