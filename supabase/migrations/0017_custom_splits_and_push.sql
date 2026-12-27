-- ===========================================================================
-- GroupSplit Migration 0017: Custom/Unequal Splits & Web Push Subscriptions
-- ===========================================================================
-- 1. Adds `create_expense_custom()` supporting `exact` and `shares` splits
--    while keeping the existing `create_expense()` RPC 100% untouched.
-- 2. Adds `public.push_subscriptions` with strict owner-only RLS for real
--    background Web Push notifications.
-- ===========================================================================

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),

  constraint push_subscriptions_endpoint_unique unique (user_id, endpoint)
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_sub_select_own" on public.push_subscriptions;
create policy "push_sub_select_own"
  on public.push_subscriptions for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "push_sub_insert_own" on public.push_subscriptions;
create policy "push_sub_insert_own"
  on public.push_subscriptions for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "push_sub_delete_own" on public.push_subscriptions;
create policy "push_sub_delete_own"
  on public.push_subscriptions for delete
  to authenticated
  using (user_id = auth.uid());

grant select, insert, delete on table public.push_subscriptions to authenticated;

-- Custom / unequal split RPC (validates exact integer minor-unit sum == amount)
create or replace function public.create_expense_custom(
  p_hangout_id uuid,
  p_title text,
  p_amount_lkr_minor bigint,
  p_paid_by uuid,
  p_incurred_on date default current_date,
  p_description text default null,
  p_split_method text default 'exact',
  p_shares jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_hangout public.hangouts%rowtype;
  v_expense_id uuid;
  v_sum bigint := 0;
  v_count integer := 0;
  v_item jsonb;
  v_uid uuid;
  v_share bigint;
  v_payer_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_split_method not in ('equal', 'exact', 'shares') then
    raise exception 'Invalid split method.' using errcode = '22023';
  end if;

  if p_amount_lkr_minor is null or p_amount_lkr_minor <= 0 then
    raise exception 'Amount must be greater than LKR 0.00.' using errcode = '22023';
  end if;

  if char_length(trim(coalesce(p_title, ''))) < 2 then
    raise exception 'Expense title must be at least 2 characters.' using errcode = '22023';
  end if;

  select * into v_hangout from public.hangouts where id = p_hangout_id;
  if not found then
    raise exception 'Hangout not found.' using errcode = 'P0002';
  end if;

  if v_hangout.hangout_type = 'group' then
    if not public.is_group_member(v_hangout.group_id) then
      raise exception 'Not a member of this group.' using errcode = '42501';
    end if;
  else
    if not public.is_hangout_participant(v_hangout.id) then
      raise exception 'Not a participant in this hangout.' using errcode = '42501';
    end if;
  end if;

  if not exists (
    select 1 from public.hangout_participants
     where hangout_id = p_hangout_id and user_id = p_paid_by
  ) then
    raise exception 'Payer must be a participant of this hangout.' using errcode = '22023';
  end if;

  if p_shares is null or jsonb_typeof(p_shares) <> 'array' or jsonb_array_length(p_shares) = 0 then
    raise exception 'Provide at least one split share.' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_shares) loop
    v_uid := (v_item ->> 'user_id')::uuid;
    v_share := (v_item ->> 'share_minor')::bigint;

    if v_share is null or v_share <= 0 then
      raise exception 'Each share must be greater than LKR 0.00.' using errcode = '22023';
    end if;

    if not exists (
      select 1 from public.hangout_participants
       where hangout_id = p_hangout_id and user_id = v_uid
    ) then
      raise exception 'All split participants must belong to this hangout.' using errcode = '22023';
    end if;

    v_sum := v_sum + v_share;
    v_count := v_count + 1;
  end loop;

  if v_sum <> p_amount_lkr_minor then
    raise exception 'Split shares must add up to the exact expense total.' using errcode = '22023';
  end if;

  insert into public.expenses (
    group_id,
    hangout_id,
    title,
    description,
    amount_lkr_minor,
    paid_by,
    created_by,
    split_method,
    incurred_on,
    status
  ) values (
    v_hangout.group_id,
    p_hangout_id,
    trim(p_title),
    nullif(trim(coalesce(p_description, '')), ''),
    p_amount_lkr_minor,
    p_paid_by,
    v_caller,
    p_split_method,
    coalesce(p_incurred_on, current_date),
    'active'
  )
  returning id into v_expense_id;

  insert into public.expense_splits (expense_id, user_id, share_lkr_minor)
  select
    v_expense_id,
    (item ->> 'user_id')::uuid,
    (item ->> 'share_minor')::bigint
  from jsonb_array_elements(p_shares) as item;

  select display_name into v_payer_name from public.profiles where id = p_paid_by;

  insert into public.notifications (
    recipient_user_id,
    group_id,
    hangout_id,
    type,
    title,
    message,
    href
  )
  select
    (item ->> 'user_id')::uuid,
    v_hangout.group_id,
    p_hangout_id,
    'new_expense',
    'New shared expense',
    format('%s added "%s" (LKR %s).', coalesce(v_payer_name, 'A member'), trim(p_title), to_char(p_amount_lkr_minor / 100.0, 'FM999,999,990.00')),
    format('/hangouts/%s', p_hangout_id)
  from jsonb_array_elements(p_shares) as item
  where (item ->> 'user_id')::uuid <> v_caller;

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
    'expense',
    v_expense_id,
    'expense_created',
    jsonb_build_object(
      'title', trim(p_title),
      'amount_lkr_minor', p_amount_lkr_minor,
      'split_method', p_split_method,
      'participant_count', v_count
    )
  );

  return v_expense_id;
end;
$$;

revoke all on function public.create_expense_custom(uuid, text, bigint, uuid, date, text, text, jsonb) from public, anon;
grant execute on function public.create_expense_custom(uuid, text, bigint, uuid, date, text, text, jsonb) to authenticated;
