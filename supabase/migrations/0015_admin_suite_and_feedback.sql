-- ===========================================================================
-- GroupSplit Migration 0015: Full Admin Suite & User Feedback Inbox
-- ===========================================================================
-- Adds:
--   1. profiles.suspended_at (soft-suspend without deleting history)
--   2. app_settings.maintenance_mode toggle
--   3. feedback_reports table (user bug reports & feedback)
--   4. admin_audit_logs table (tracks owner actions in /admin)
--   5. Owner-gated RPCs for suspend, feedback resolution, settings, overview
-- ===========================================================================

alter table public.profiles
  add column if not exists suspended_at timestamptz;

alter table public.app_settings
  add column if not exists maintenance_mode boolean not null default false;

-- Feedback / Bug reports table
create table if not exists public.feedback_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null default 'feedback',
  message text not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),

  constraint feedback_category_valid check (category in ('bug', 'feedback', 'feature')),
  constraint feedback_status_valid check (status in ('open', 'resolved')),
  constraint feedback_message_len check (char_length(trim(message)) between 5 and 600)
);

create index if not exists feedback_reports_status_created_idx
  on public.feedback_reports (status, created_at desc);

alter table public.feedback_reports enable row level security;

drop policy if exists "feedback_select_own" on public.feedback_reports;
create policy "feedback_select_own"
  on public.feedback_reports
  for select
  to authenticated
  using (user_id = auth.uid());

revoke insert, update, delete on table public.feedback_reports from public, anon, authenticated;
grant select on table public.feedback_reports to authenticated;

-- Admin audit logs table (deny-all to non-admins; read via get_admin_overview RPC)
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  target text,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);

alter table public.admin_audit_logs enable row level security;
revoke all on table public.admin_audit_logs from public, anon, authenticated;

-- User RPC: submit feedback / bug report
create or replace function public.submit_feedback(
  p_category text,
  p_message text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_category not in ('bug', 'feedback', 'feature') then
    raise exception 'Invalid feedback category.' using errcode = '22023';
  end if;

  if char_length(trim(coalesce(p_message, ''))) < 5 then
    raise exception 'Please enter at least 5 characters.' using errcode = '22023';
  end if;

  insert into public.feedback_reports (user_id, category, message)
  values (v_caller, p_category, left(trim(p_message), 600))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.submit_feedback(text, text) from public, anon;
grant execute on function public.submit_feedback(text, text) to authenticated;

-- Admin RPC: suspend / unsuspend account (cannot suspend self)
create or replace function public.set_user_suspended(
  p_user_id uuid,
  p_suspended boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_username text;
begin
  if not public.is_platform_admin() then
    raise exception 'ADMIN_ONLY: Access denied.' using errcode = '42501';
  end if;

  if p_user_id = v_caller then
    raise exception 'You cannot suspend your own owner account.' using errcode = '22023';
  end if;

  select username into v_username from public.profiles where id = p_user_id;
  if not found then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;

  update public.profiles
     set suspended_at = case when p_suspended then now() else null end,
         updated_at = now()
   where id = p_user_id;

  insert into public.admin_audit_logs (admin_user_id, action, target)
  values (
    v_caller,
    case when p_suspended then 'user_suspended' else 'user_unsuspended' end,
    '@' || v_username
  );

  return true;
end;
$$;

revoke all on function public.set_user_suspended(uuid, boolean) from public, anon;
grant execute on function public.set_user_suspended(uuid, boolean) to authenticated;

-- Admin RPC: resolve / reopen feedback report
create or replace function public.resolve_feedback(
  p_feedback_id uuid,
  p_status text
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

  if p_status not in ('open', 'resolved') then
    raise exception 'Invalid status.' using errcode = '22023';
  end if;

  update public.feedback_reports
     set status = p_status
   where id = p_feedback_id;

  insert into public.admin_audit_logs (admin_user_id, action, target)
  values (auth.uid(), 'feedback_' || p_status, p_feedback_id::text);

  return true;
end;
$$;

revoke all on function public.resolve_feedback(uuid, text) from public, anon;
grant execute on function public.resolve_feedback(uuid, text) to authenticated;

-- Updated Admin RPC: update_app_settings with maintenance_mode & audit logging
create or replace function public.update_app_settings(
  p_announcement_text text,
  p_announcement_enabled boolean,
  p_registrations_enabled boolean,
  p_maintenance_mode boolean default false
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
         maintenance_mode = coalesce(p_maintenance_mode, false),
         updated_at = now()
   where id = 1;

  insert into public.admin_audit_logs (admin_user_id, action, target)
  values (
    auth.uid(),
    'app_settings_updated',
    format('banner=%s regs=%s maint=%s', coalesce(p_announcement_enabled, false), coalesce(p_registrations_enabled, true), coalesce(p_maintenance_mode, false))
  );

  return true;
end;
$$;

revoke all on function public.update_app_settings(text, boolean, boolean, boolean) from public, anon;
grant execute on function public.update_app_settings(text, boolean, boolean, boolean) to authenticated;

-- Expanded Admin Overview RPC (7d/30d growth, suspend status, feedback inbox, audit logs)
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
  v_feedback jsonb;
  v_audit_logs jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'ADMIN_ONLY: Access denied.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'active_users', (select count(*) from public.profiles where deleted_at is null and suspended_at is null),
    'suspended_users', (select count(*) from public.profiles where suspended_at is not null),
    'deleted_users', (select count(*) from public.profiles where deleted_at is not null),
    'new_users_7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'new_users_30d', (select count(*) from public.profiles where created_at >= now() - interval '30 days'),
    'total_groups', (select count(*) from public.groups),
    'total_hangouts', (select count(*) from public.hangouts),
    'total_expenses', (select count(*) from public.expenses),
    'total_loans', (select count(*) from public.personal_loans),
    'open_feedback', (select count(*) from public.feedback_reports where status = 'open')
  ) into v_stats;

  select coalesce(jsonb_agg(row_to_json(m) order by m.created_at desc), '[]'::jsonb)
    into v_members
    from (
      select
        p.id,
        p.username,
        p.display_name,
        p.is_platform_admin,
        p.suspended_at,
        p.deleted_at,
        p.created_at
      from public.profiles p
      order by p.created_at desc
      limit 300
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

  select coalesce(jsonb_agg(row_to_json(f) order by f.created_at desc), '[]'::jsonb)
    into v_feedback
    from (
      select
        fr.id,
        fr.category,
        fr.message,
        fr.status,
        fr.created_at,
        p.username,
        p.display_name
      from public.feedback_reports fr
      join public.profiles p on p.id = fr.user_id
      order by fr.created_at desc
      limit 50
    ) f;

  select coalesce(jsonb_agg(row_to_json(a) order by a.created_at desc), '[]'::jsonb)
    into v_audit_logs
    from (
      select
        al.id,
        al.action,
        al.target,
        al.created_at,
        p.username as admin_username
      from public.admin_audit_logs al
      join public.profiles p on p.id = al.admin_user_id
      order by al.created_at desc
      limit 50
    ) a;

  return jsonb_build_object(
    'stats', v_stats,
    'members', v_members,
    'groups', v_groups,
    'settings', v_settings,
    'feedback', v_feedback,
    'audit_logs', v_audit_logs
  );
end;
$$;

revoke all on function public.get_admin_overview() from public, anon;
grant execute on function public.get_admin_overview() to authenticated;
