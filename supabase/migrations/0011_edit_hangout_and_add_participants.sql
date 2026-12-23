-- ===========================================================================
-- GroupSplit Migration 0011: Edit Hangout Details & Add Participants Safely
-- ===========================================================================
-- Allows editing hangout metadata (title, description, date, location) and
-- adding missing participants to an existing hangout WITHOUT altering or
-- destroying existing expense splits or settlements.
-- ===========================================================================

create or replace function public.update_hangout(
  p_hangout_id uuid,
  p_title text,
  p_description text default null,
  p_occurred_on date default null,
  p_location text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_hangout public.hangouts%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if char_length(trim(coalesce(p_title, ''))) < 2 then
    raise exception 'Hangout name must be at least 2 characters.' using errcode = '22023';
  end if;

  select * into v_hangout from public.hangouts where id = p_hangout_id for update;
  if not found then
    raise exception 'Hangout not found.' using errcode = 'P0002';
  end if;

  if v_hangout.hangout_type = 'group' then
    if not public.is_group_member(v_hangout.group_id) then
      raise exception 'Not a member of this group.' using errcode = '42501';
    end if;
  else
    if not public.is_hangout_participant(v_hangout.id) then
      raise exception 'Not a participant of this hangout.' using errcode = '42501';
    end if;
  end if;

  update public.hangouts
     set title = trim(p_title),
         description = nullif(trim(coalesce(p_description, '')), ''),
         occurred_on = coalesce(p_occurred_on, occurred_on),
         location = nullif(trim(coalesce(p_location, '')), ''),
         updated_at = now()
   where id = p_hangout_id;

  insert into public.activity_logs (
    group_id,
    hangout_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  ) values (
    v_hangout.group_id,
    p_hangout_id,
    v_caller,
    'hangout',
    p_hangout_id,
    'hangout_updated',
    jsonb_build_object('title', trim(p_title))
  );

  return true;
end;
$$;

revoke all on function public.update_hangout(uuid, text, text, date, text) from public, anon;
grant execute on function public.update_hangout(uuid, text, text, date, text) to authenticated;

create or replace function public.add_hangout_participant(
  p_hangout_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_hangout public.hangouts%rowtype;
  v_inserted_id uuid;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'Select a valid person.' using errcode = '22023';
  end if;

  select * into v_hangout from public.hangouts where id = p_hangout_id for update;
  if not found then
    raise exception 'Hangout not found.' using errcode = 'P0002';
  end if;

  if v_hangout.hangout_type = 'group' then
    if not public.is_group_member(v_hangout.group_id) then
      raise exception 'Not a member of this group.' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.group_members
       where group_id = v_hangout.group_id and user_id = p_user_id
    ) then
      raise exception 'NOT_IN_GROUP: Add this person to the group first.' using errcode = '42501';
    end if;
  else
    if not public.is_hangout_participant(v_hangout.id) then
      raise exception 'Not a participant of this hangout.' using errcode = '42501';
    end if;
    if not public.are_friends(v_caller, p_user_id) then
      raise exception 'NOT_FRIENDS: Only accepted friends can be added to a friends hangout.' using errcode = '42501';
    end if;
  end if;

  insert into public.hangout_participants (hangout_id, user_id)
  values (p_hangout_id, p_user_id)
  on conflict (hangout_id, user_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    raise exception 'ALREADY_PARTICIPANT: This person is already in the hangout.' using errcode = '23505';
  end if;

  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    group_id,
    hangout_id,
    type,
    title,
    message,
    href
  ) values (
    p_user_id,
    v_hangout.group_id,
    p_hangout_id,
    case when v_hangout.hangout_type = 'friends' then 'friends_hangout_invited' else 'new_hangout' end,
    'Added to a hangout',
    format('%s added you to "%s".', coalesce(v_caller_name, 'A friend'), v_hangout.title),
    format('/hangouts/%s', p_hangout_id)
  );

  return true;
end;
$$;

revoke all on function public.add_hangout_participant(uuid, uuid) from public, anon;
grant execute on function public.add_hangout_participant(uuid, uuid) to authenticated;
