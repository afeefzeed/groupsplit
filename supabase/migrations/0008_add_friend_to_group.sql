-- ===========================================================================
-- GroupSplit Migration 0008: Add Accepted Friend Directly to Group (Admin-Only)
-- ===========================================================================
-- Allows a group administrator to add an accepted friend directly without
-- sharing the group's private invitation code.
--
-- Security guarantees:
--   1. Caller must be an authenticated group admin (`is_group_admin`).
--   2. Target user must be an accepted friend (`are_friends`).
--   3. Target account must not be deleted.
--   4. Prevents duplicate memberships safely.
--   5. Sends `'added_to_group'` notification and records `activity_logs`.
-- ===========================================================================

create or replace function public.add_friend_to_group(
  p_group_id uuid,
  p_friend_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_group_name text;
  v_caller_name text;
  v_target_deleted timestamptz;
  v_inserted_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_group_admin(p_group_id) then
    raise exception 'ADMIN_ONLY: Only group administrators can add friends directly.'
      using errcode = '42501';
  end if;

  if p_friend_user_id is null or p_friend_user_id = v_caller then
    raise exception 'Select a valid accepted friend.' using errcode = '22023';
  end if;

  if not public.are_friends(v_caller, p_friend_user_id) then
    raise exception 'NOT_FRIENDS: Only accepted friends can be added without an invite code.'
      using errcode = '42501';
  end if;

  select deleted_at into v_target_deleted
    from public.profiles
   where id = p_friend_user_id;

  if not found or v_target_deleted is not null then
    raise exception 'User account not found.' using errcode = 'P0002';
  end if;

  select name into v_group_name from public.groups where id = p_group_id;
  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.group_members (group_id, user_id, role)
  values (p_group_id, p_friend_user_id, 'member')
  on conflict (group_id, user_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    raise exception 'ALREADY_MEMBER: This friend is already in the group.'
      using errcode = '23505';
  end if;

  insert into public.notifications (
    recipient_user_id,
    group_id,
    type,
    title,
    message,
    href
  ) values (
    p_friend_user_id,
    p_group_id,
    'added_to_group',
    'Added to a group',
    format('%s added you to "%s".', coalesce(v_caller_name, 'A group admin'), coalesce(v_group_name, 'a group')),
    format('/groups/%s', p_group_id)
  );

  insert into public.activity_logs (
    group_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  ) values (
    p_group_id,
    v_caller,
    'group',
    p_group_id,
    'member_added_by_admin',
    jsonb_build_object('added_user_id', p_friend_user_id)
  );

  return true;
end;
$$;

revoke all on function public.add_friend_to_group(uuid, uuid) from public, anon;
grant execute on function public.add_friend_to_group(uuid, uuid) to authenticated;
