-- ===========================================================================
-- GroupSplit Migration 0010: Auto-Friend Everyone Sharing a Group
-- ===========================================================================
-- Rules:
--   1. Whenever two active users share a group, they are automatically
--      connected as `accepted` friends (canonical `user_low_id < user_high_id`).
--   2. Backfills existing group-mates safely without overwriting any
--      previously removed/rejected history rows (only inserts missing pairs).
--   3. Trigger on `public.group_members` keeps future joins synced automatically.
-- ===========================================================================

create or replace function public.auto_friend_group_members()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.friendships (
    user_low_id,
    user_high_id,
    requested_by,
    status,
    responded_at
  )
  select
    least(new.user_id, gm.user_id),
    greatest(new.user_id, gm.user_id),
    new.user_id,
    'accepted',
    now()
  from public.group_members gm
  where gm.group_id = new.group_id
    and gm.user_id <> new.user_id
  on conflict (user_low_id, user_high_id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_auto_friend_group_members on public.group_members;
create trigger trg_auto_friend_group_members
  after insert on public.group_members
  for each row execute function public.auto_friend_group_members();

-- Backfill existing group-mate pairs
insert into public.friendships (
  user_low_id,
  user_high_id,
  requested_by,
  status,
  responded_at
)
select distinct
  least(a.user_id, b.user_id),
  greatest(a.user_id, b.user_id),
  least(a.user_id, b.user_id),
  'accepted',
  now()
from public.group_members a
join public.group_members b
  on a.group_id = b.group_id
 and a.user_id < b.user_id
on conflict (user_low_id, user_high_id) do nothing;
