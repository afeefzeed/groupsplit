-- ===========================================================================
-- GroupSplit Migration 0005: Friends System (Auditable Soft-Removal History)
-- ===========================================================================
-- Local migration only — NOT applied to remote Supabase yet.
--
-- Key guarantees:
--   1. Canonical pair ordering (`user_low_id < user_high_id`) prevents
--      duplicate or reversed rows between the same two users.
--   2. Removals, cancellations, and rejections NEVER delete friendship rows;
--      statuses transition cleanly (`pending` | `accepted` | `rejected` |
--      `cancelled` | `removed`) with timestamps and actor tracking.
--   3. Username search requires >= 2 characters, escapes LIKE wildcards,
--      excludes self and deleted profiles, caps results at 20, and returns
--      safe public fields only.
--   4. All state transitions run in SECURITY DEFINER RPCs with fixed
--      `search_path`, row-level locking (`FOR UPDATE`), and strict caller checks.
-- ===========================================================================

-- 1. Extend notifications.type constraint for friend events
alter table public.notifications
  drop constraint if exists notifications_type_valid;

alter table public.notifications
  add constraint notifications_type_valid check (
    type in (
      'added_to_group',
      'joined_group',
      'new_hangout',
      'new_expense',
      'payment_requested',
      'payment_confirmed',
      'payment_rejected',
      'payment_cancelled',
      'settlement_completed',
      'account_deleted',
      'friend_request',
      'friend_accepted'
    )
  );

-- 2. Canonical friendships table (preserves full history)
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_low_id uuid not null references public.profiles (id) on delete cascade,
  user_high_id uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  responded_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint friendships_ordered_pair check (user_low_id < user_high_id),
  constraint friendships_unique_pair unique (user_low_id, user_high_id),
  constraint friendships_requested_by_member check (
    requested_by = user_low_id or requested_by = user_high_id
  ),
  constraint friendships_removed_by_member check (
    removed_by is null or removed_by = user_low_id or removed_by = user_high_id
  ),
  constraint friendships_status_valid check (
    status in ('pending', 'accepted', 'rejected', 'cancelled', 'removed')
  )
);

create index if not exists friendships_low_status_idx
  on public.friendships (user_low_id, status);

create index if not exists friendships_high_status_idx
  on public.friendships (user_high_id, status);

drop trigger if exists trg_friendships_updated_at on public.friendships;
create trigger trg_friendships_updated_at
  before update on public.friendships
  for each row execute function public.set_updated_at();

alter table public.friendships enable row level security;

-- Read own friendship records only; all mutations go through RPCs
drop policy if exists "friendships_select_parties" on public.friendships;
create policy "friendships_select_parties"
  on public.friendships
  for select
  to authenticated
  using (auth.uid() = user_low_id or auth.uid() = user_high_id);

revoke insert, update, delete on table public.friendships from public, anon, authenticated;
grant select on table public.friendships to authenticated;

-- 3. Membership helper: are two users currently accepted friends?
create or replace function public.are_friends(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.friendships f
     where f.user_low_id = least(user_a, user_b)
       and f.user_high_id = greatest(user_a, user_b)
       and f.status = 'accepted'
  );
$$;

revoke all on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

-- 4. Extend profiles SELECT policy so accepted friends & pending request
--    counterparties can read basic profile info without weakening isolation
drop policy if exists "profiles_select_friends_or_requests" on public.profiles;
create policy "profiles_select_friends_or_requests"
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.friendships f
       where f.user_low_id = least(auth.uid(), profiles.id)
         and f.user_high_id = greatest(auth.uid(), profiles.id)
         and f.status in ('pending', 'accepted')
    )
  );

-- 5. Safe case-insensitive partial username search (min 2 chars, limit 20)
create or replace function public.search_users_by_username(p_query text)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  friendship_id uuid,
  friendship_status text,
  is_incoming boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_clean text := lower(trim(coalesce(p_query, '')));
  v_pattern text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if char_length(v_clean) < 2 then
    return;
  end if;

  -- Strip leading '@' if typed and escape LIKE wildcards
  if left(v_clean, 1) = '@' then
    v_clean := substr(v_clean, 2);
  end if;

  if char_length(v_clean) < 2 then
    return;
  end if;

  v_pattern := '%' || replace(replace(replace(v_clean, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select
      p.id as user_id,
      p.username,
      p.display_name,
      p.avatar_url,
      f.id as friendship_id,
      coalesce(f.status, 'none') as friendship_status,
      case
        when f.status = 'pending' and f.requested_by <> v_caller then true
        else false
      end as is_incoming
    from public.profiles p
    left join public.friendships f
      on f.user_low_id = least(v_caller, p.id)
     and f.user_high_id = greatest(v_caller, p.id)
    where p.id <> v_caller
      and p.deleted_at is null
      and lower(p.username) like v_pattern escape '\'
    order by
      case when lower(p.username) = v_clean then 0 else 1 end,
      case when lower(p.username) like (replace(replace(replace(v_clean, '\', '\\'), '%', '\%'), '_', '\_') || '%') escape '\' then 0 else 1 end,
      lower(p.username) asc
    limit 20;
end;
$$;

revoke all on function public.search_users_by_username(text) from public, anon;
grant execute on function public.search_users_by_username(text) to authenticated;

-- 6. Return caller's friendships grouped with safe profile details
create or replace function public.get_my_friendships()
returns table (
  friendship_id uuid,
  friend_user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  status text,
  requested_by uuid,
  is_incoming boolean,
  responded_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  return query
    select
      f.id as friendship_id,
      p.id as friend_user_id,
      p.username,
      p.display_name,
      p.avatar_url,
      f.status,
      f.requested_by,
      (f.requested_by <> v_caller) as is_incoming,
      f.responded_at,
      f.created_at,
      f.updated_at
    from public.friendships f
    join public.profiles p
      on p.id = case
        when f.user_low_id = v_caller then f.user_high_id
        else f.user_low_id
      end
    where (f.user_low_id = v_caller or f.user_high_id = v_caller)
      and f.status in ('pending', 'accepted')
    order by
      case f.status when 'pending' then 0 else 1 end,
      f.updated_at desc;
end;
$$;

revoke all on function public.get_my_friendships() from public, anon;
grant execute on function public.get_my_friendships() to authenticated;

-- 7. Send friend request (prevents self-request, duplicates, and re-opens
--    auditable rejected/cancelled/removed rows cleanly)
create or replace function public.send_friend_request(p_target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_caller_name text;
  v_caller_username text;
  v_target_deleted timestamptz;
  v_existing public.friendships%rowtype;
  v_friendship_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_target_user_id is null or p_target_user_id = v_caller then
    raise exception 'You cannot send a friend request to yourself.' using errcode = '22023';
  end if;

  select deleted_at
    into v_target_deleted
    from public.profiles
   where id = p_target_user_id;

  if not found or v_target_deleted is not null then
    raise exception 'User account not found.' using errcode = 'P0002';
  end if;

  select display_name, username
    into v_caller_name, v_caller_username
    from public.profiles
   where id = v_caller;

  v_low := least(v_caller, p_target_user_id);
  v_high := greatest(v_caller, p_target_user_id);

  -- Lock existing pair row if present to prevent duplicate races
  select *
    into v_existing
    from public.friendships
   where user_low_id = v_low
     and user_high_id = v_high
   for update;

  if found then
    if v_existing.status = 'accepted' then
      raise exception 'ALREADY_FRIENDS: You are already friends with this user.'
        using errcode = '23505';
    end if;

    if v_existing.status = 'pending' then
      raise exception 'REQUEST_EXISTS: A friend request is already pending.'
        using errcode = '23505';
    end if;

    -- Transition historical rejected/cancelled/removed row back to pending
    update public.friendships
       set requested_by = v_caller,
           status = 'pending',
           responded_at = null,
           removed_by = null,
           removed_at = null,
           updated_at = now()
     where id = v_existing.id
     returning id into v_friendship_id;
  else
    insert into public.friendships (
      user_low_id,
      user_high_id,
      requested_by,
      status
    ) values (
      v_low,
      v_high,
      v_caller,
      'pending'
    )
    on conflict (user_low_id, user_high_id) do nothing
    returning id into v_friendship_id;

    if v_friendship_id is null then
      raise exception 'REQUEST_EXISTS: A friend request is already pending.'
        using errcode = '23505';
    end if;
  end if;

  insert into public.notifications (
    recipient_user_id,
    type,
    title,
    message,
    href
  ) values (
    p_target_user_id,
    'friend_request',
    'New friend request',
    format('%s (@%s) sent you a friend request.', v_caller_name, v_caller_username),
    '/friends'
  );

  return v_friendship_id;
end;
$$;

revoke all on function public.send_friend_request(uuid) from public, anon;
grant execute on function public.send_friend_request(uuid) to authenticated;

-- 8. Accept or reject an incoming pending friend request
create or replace function public.respond_friend_request(
  p_friendship_id uuid,
  p_decision text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_row public.friendships%rowtype;
  v_caller_name text;
  v_caller_username text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_decision not in ('accepted', 'rejected') then
    raise exception 'Invalid decision.' using errcode = '22023';
  end if;

  select *
    into v_row
    from public.friendships
   where id = p_friendship_id
   for update;

  if not found then
    raise exception 'Friend request not found.' using errcode = 'P0002';
  end if;

  if v_caller <> v_row.user_low_id and v_caller <> v_row.user_high_id then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;

  if v_row.status <> 'pending' then
    raise exception 'This friend request is no longer pending.' using errcode = '22023';
  end if;

  if v_row.requested_by = v_caller then
    raise exception 'You cannot accept or reject your own friend request.' using errcode = '42501';
  end if;

  update public.friendships
     set status = p_decision,
         responded_at = now(),
         updated_at = now()
   where id = p_friendship_id;

  if p_decision = 'accepted' then
    select display_name, username
      into v_caller_name, v_caller_username
      from public.profiles
     where id = v_caller;

    insert into public.notifications (
      recipient_user_id,
      type,
      title,
      message,
      href
    ) values (
      v_row.requested_by,
      'friend_accepted',
      'Friend request accepted',
      format('%s (@%s) accepted your friend request.', v_caller_name, v_caller_username),
      '/friends'
    );
  end if;

  return p_decision;
end;
$$;

revoke all on function public.respond_friend_request(uuid, text) from public, anon;
grant execute on function public.respond_friend_request(uuid, text) to authenticated;

-- 9. Cancel an outgoing pending request (soft status change, preserves history)
create or replace function public.cancel_friend_request(p_friendship_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_row public.friendships%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select *
    into v_row
    from public.friendships
   where id = p_friendship_id
   for update;

  if not found then
    raise exception 'Friend request not found.' using errcode = 'P0002';
  end if;

  if v_row.requested_by <> v_caller then
    raise exception 'Only the sender can cancel this request.' using errcode = '42501';
  end if;

  if v_row.status <> 'pending' then
    raise exception 'Only pending requests can be cancelled.' using errcode = '22023';
  end if;

  update public.friendships
     set status = 'cancelled',
         responded_at = now(),
         updated_at = now()
   where id = p_friendship_id;

  return true;
end;
$$;

revoke all on function public.cancel_friend_request(uuid) from public, anon;
grant execute on function public.cancel_friend_request(uuid) to authenticated;

-- 10. Remove an accepted friend (soft 'removed' state, preserves history)
create or replace function public.remove_friend(p_friendship_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_row public.friendships%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select *
    into v_row
    from public.friendships
   where id = p_friendship_id
   for update;

  if not found then
    raise exception 'Friendship not found.' using errcode = 'P0002';
  end if;

  if v_caller <> v_row.user_low_id and v_caller <> v_row.user_high_id then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;

  if v_row.status <> 'accepted' then
    raise exception 'Only accepted friendships can be removed.' using errcode = '22023';
  end if;

  update public.friendships
     set status = 'removed',
         removed_by = v_caller,
         removed_at = now(),
         updated_at = now()
   where id = p_friendship_id;

  return true;
end;
$$;

revoke all on function public.remove_friend(uuid) from public, anon;
grant execute on function public.remove_friend(uuid) to authenticated;
