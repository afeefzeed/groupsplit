-- ===========================================================================
-- GroupSplit Migration 0006: Friends-Only Hangouts (No Group Required)
-- ===========================================================================
-- Local migration only — NOT applied to remote Supabase yet.
--
-- Design goals:
--   1. Preserve 100% of existing Group Hangout rows, RPC behaviour, and RLS.
--   2. Add strict `hangout_type` ('group' | 'friends') and scope CHECK
--      constraints across `hangouts`, `expenses`, `settlements`, `activity_logs`.
--   3. Friends hangouts authorise via `hangout_participants`, so removing a
--      friendship NEVER destroys historical access, expenses, or settlements.
--   4. Non-friends cannot be added when creating a friends hangout.
--   5. Exact integer minor-unit math and row-locked settlement checks preserved.
-- ===========================================================================

-- 1. Extend notifications.type constraint for friends hangout invitations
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
      'friend_accepted',
      'friends_hangout_invited'
    )
  );

-- 2. Extend hangouts with hangout_type and nullable group_id
alter table public.hangouts
  add column if not exists hangout_type text not null default 'group';

alter table public.hangouts
  alter column group_id drop not null;

alter table public.hangouts
  drop constraint if exists hangouts_type_valid;

alter table public.hangouts
  add constraint hangouts_type_valid check (hangout_type in ('group', 'friends'));

alter table public.hangouts
  drop constraint if exists hangouts_type_group_consistency;

alter table public.hangouts
  add constraint hangouts_type_group_consistency check (
    (hangout_type = 'group' and group_id is not null)
    or (hangout_type = 'friends' and group_id is null)
  );

create index if not exists hangouts_type_idx
  on public.hangouts (hangout_type, occurred_on desc);

-- 3. Allow nullable group_id on expenses, settlements, activity_logs with strict scope checks
alter table public.expenses
  alter column group_id drop not null;

alter table public.expenses
  drop constraint if exists expenses_scope_required;

alter table public.expenses
  add constraint expenses_scope_required check (
    group_id is not null or hangout_id is not null
  );

alter table public.settlements
  alter column group_id drop not null;

alter table public.settlements
  drop constraint if exists settlements_scope_required;

alter table public.settlements
  add constraint settlements_scope_required check (
    group_id is not null or hangout_id is not null
  );

alter table public.activity_logs
  add column if not exists hangout_id uuid references public.hangouts (id) on delete cascade;

alter table public.activity_logs
  alter column group_id drop not null;

alter table public.activity_logs
  drop constraint if exists activity_logs_scope_required;

alter table public.activity_logs
  add constraint activity_logs_scope_required check (
    group_id is not null or hangout_id is not null
  );

create index if not exists activity_logs_hangout_created_idx
  on public.activity_logs (hangout_id, created_at desc);

-- 4. Helper: is caller a participant in a hangout? (Independent of live friendship status)
create or replace function public.is_hangout_participant(target_hangout_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.hangout_participants hp
     where hp.hangout_id = target_hangout_id
       and hp.user_id = auth.uid()
  );
$$;

revoke all on function public.is_hangout_participant(uuid) from public, anon;
grant execute on function public.is_hangout_participant(uuid) to authenticated;

-- 5. Update RLS policies (preserve group isolation + add friends-hangout participant isolation)
drop policy if exists "profiles_select_friends_hangout_participants" on public.profiles;
create policy "profiles_select_friends_hangout_participants"
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.hangout_participants hp_self
        join public.hangout_participants hp_other
          on hp_other.hangout_id = hp_self.hangout_id
       where hp_self.user_id = auth.uid()
         and hp_other.user_id = profiles.id
    )
  );

drop policy if exists "hangouts_select_group_members" on public.hangouts;
create policy "hangouts_select_group_members"
  on public.hangouts
  for select
  to authenticated
  using (
    (group_id is not null and public.is_group_member(group_id))
    or (group_id is null and public.is_hangout_participant(id))
  );

drop policy if exists "hangout_participants_select_group_members" on public.hangout_participants;
create policy "hangout_participants_select_group_members"
  on public.hangout_participants
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.hangouts h
       where h.id = hangout_participants.hangout_id
         and (
           (h.group_id is not null and public.is_group_member(h.group_id))
           or (h.group_id is null and public.is_hangout_participant(h.id))
         )
    )
  );

drop policy if exists "expenses_select_group_members" on public.expenses;
create policy "expenses_select_group_members"
  on public.expenses
  for select
  to authenticated
  using (
    (group_id is not null and public.is_group_member(group_id))
    or (group_id is null and hangout_id is not null and public.is_hangout_participant(hangout_id))
  );

drop policy if exists "expense_splits_select_group_members" on public.expense_splits;
create policy "expense_splits_select_group_members"
  on public.expense_splits
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.expenses e
       where e.id = expense_splits.expense_id
         and (
           (e.group_id is not null and public.is_group_member(e.group_id))
           or (e.group_id is null and e.hangout_id is not null and public.is_hangout_participant(e.hangout_id))
         )
    )
  );

drop policy if exists "settlements_select_parties_or_admin" on public.settlements;
create policy "settlements_select_parties_or_admin"
  on public.settlements
  for select
  to authenticated
  using (
    auth.uid() = from_user_id
    or auth.uid() = to_user_id
    or (group_id is not null and public.is_group_admin(group_id))
  );

drop policy if exists "settlement_events_select_parties_or_admin" on public.settlement_events;
create policy "settlement_events_select_parties_or_admin"
  on public.settlement_events
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.settlements s
       where s.id = settlement_events.settlement_id
         and (
           auth.uid() = s.from_user_id
           or auth.uid() = s.to_user_id
           or (s.group_id is not null and public.is_group_admin(s.group_id))
         )
    )
  );

drop policy if exists "activity_logs_select_group_members" on public.activity_logs;
create policy "activity_logs_select_group_members"
  on public.activity_logs
  for select
  to authenticated
  using (
    (group_id is not null and public.is_group_member(group_id))
    or (group_id is null and hangout_id is not null and public.is_hangout_participant(hangout_id))
  );

-- 6. New RPC: Create Friends-Only Hangout (no group required)
create or replace function public.create_friends_hangout(
  p_title text,
  p_description text default null,
  p_occurred_on date default current_date,
  p_location text default null,
  p_friend_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_hangout_id uuid;
  v_friend_id uuid;
  v_unique_friends uuid[];
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if char_length(trim(coalesce(p_title, ''))) < 2 then
    raise exception 'Hangout name must be at least 2 characters.' using errcode = '22023';
  end if;

  -- Deduplicate and exclude caller (caller is added automatically below)
  select array_agg(distinct uid)
    into v_unique_friends
    from unnest(coalesce(p_friend_ids, '{}'::uuid[])) as uid
   where uid is not null
     and uid <> v_caller;

  if v_unique_friends is null or array_length(v_unique_friends, 1) < 1 then
    raise exception 'Select at least one accepted friend.' using errcode = '22023';
  end if;

  -- Strictly validate every selected user is an accepted friend
  foreach v_friend_id in array v_unique_friends loop
    if not public.are_friends(v_caller, v_friend_id) then
      raise exception 'NON_FRIEND_PARTICIPANT: Only accepted friends can be added to a friends hangout.'
        using errcode = '42501';
    end if;
  end loop;

  insert into public.hangouts (
    group_id,
    hangout_type,
    title,
    description,
    location,
    occurred_on,
    status,
    created_by
  ) values (
    null,
    'friends',
    trim(p_title),
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_location, '')), ''),
    coalesce(p_occurred_on, current_date),
    'open',
    v_caller
  )
  returning id into v_hangout_id;

  -- Automatically include creator
  insert into public.hangout_participants (hangout_id, user_id)
  values (v_hangout_id, v_caller);

  -- Insert selected accepted friends
  insert into public.hangout_participants (hangout_id, user_id)
  select v_hangout_id, uid
    from unnest(v_unique_friends) as uid
  on conflict do nothing;

  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    hangout_id,
    type,
    title,
    message,
    href
  )
  select
    uid,
    v_hangout_id,
    'friends_hangout_invited',
    'New friends hangout',
    format('%s invited you to "%s".', coalesce(v_caller_name, 'A friend'), trim(p_title)),
    format('/hangouts/%s', v_hangout_id)
  from unnest(v_unique_friends) as uid;

  insert into public.activity_logs (
    group_id,
    hangout_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  ) values (
    null,
    v_hangout_id,
    v_caller,
    'hangout',
    v_hangout_id,
    'friends_hangout_created',
    jsonb_build_object(
      'title', trim(p_title),
      'participant_count', array_length(v_unique_friends, 1) + 1
    )
  );

  return v_hangout_id;
end;
$$;

revoke all on function public.create_friends_hangout(text, text, date, text, uuid[]) from public, anon;
grant execute on function public.create_friends_hangout(text, text, date, text, uuid[]) to authenticated;

-- 7. Update create_expense to support both group hangouts and friends hangouts
create or replace function public.create_expense(
  p_hangout_id uuid,
  p_title text,
  p_amount_lkr_minor bigint,
  p_paid_by uuid,
  p_incurred_on date default current_date,
  p_description text default null,
  p_participant_ids uuid[] default '{}'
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
  v_participants uuid[];
  v_count integer;
  v_base_share bigint;
  v_remainder bigint;
  v_idx integer := 0;
  v_uid uuid;
  v_payer_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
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

  -- Authorization differs strictly by hangout_type
  if v_hangout.hangout_type = 'group' then
    if not public.is_group_member(v_hangout.group_id) then
      raise exception 'Not a member of this group.' using errcode = '42501';
    end if;
  else
    if not public.is_hangout_participant(v_hangout.id) then
      raise exception 'Not a participant in this hangout.' using errcode = '42501';
    end if;
  end if;

  -- Payer must be a participant of this hangout
  if not exists (
    select 1 from public.hangout_participants
     where hangout_id = p_hangout_id and user_id = p_paid_by
  ) then
    raise exception 'Payer must be a participant of this hangout.' using errcode = '22023';
  end if;

  -- Deduplicate and sort deterministically for remainder cent allocation
  select array_agg(uid order by uid::text asc)
    into v_participants
    from (
      select distinct u as uid
        from unnest(coalesce(p_participant_ids, '{}'::uuid[])) as u
       where u is not null
    ) sub;

  if v_participants is null or array_length(v_participants, 1) < 1 then
    raise exception 'Select at least one participant.' using errcode = '22023';
  end if;

  -- Verify every split participant belongs to this hangout
  if exists (
    select 1
      from unnest(v_participants) as uid
     where not exists (
       select 1 from public.hangout_participants hp
        where hp.hangout_id = p_hangout_id and hp.user_id = uid
     )
  ) then
    raise exception 'All split participants must belong to this hangout.' using errcode = '22023';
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
    'equal',
    coalesce(p_incurred_on, current_date),
    'active'
  )
  returning id into v_expense_id;

  v_count := array_length(v_participants, 1);
  v_base_share := p_amount_lkr_minor / v_count;
  v_remainder := p_amount_lkr_minor % v_count;

  foreach v_uid in array v_participants loop
    insert into public.expense_splits (expense_id, user_id, share_lkr_minor)
    values (
      v_expense_id,
      v_uid,
      v_base_share + (case when v_idx < v_remainder then 1 else 0 end)
    );
    v_idx := v_idx + 1;
  end loop;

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
    uid,
    v_hangout.group_id,
    p_hangout_id,
    'new_expense',
    'New shared expense',
    format('%s added "%s" (LKR %s).', coalesce(v_payer_name, 'A member'), trim(p_title), to_char(p_amount_lkr_minor / 100.0, 'FM999,999,990.00')),
    format('/hangouts/%s', p_hangout_id)
  from unnest(v_participants) as uid
  where uid <> v_caller;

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
      'participant_count', v_count
    )
  );

  return v_expense_id;
end;
$$;

revoke all on function public.create_expense(uuid, text, bigint, uuid, date, text, uuid[]) from public, anon;
grant execute on function public.create_expense(uuid, text, bigint, uuid, date, text, uuid[]) to authenticated;

-- 8. Exact outstanding debt helper supporting friends-only hangouts
create or replace function public.get_friends_hangout_outstanding_minor(
  p_hangout_id uuid,
  p_from_user_id uuid,
  p_to_user_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select greatest(
    0::bigint,
    coalesce((
      select sum(es.share_lkr_minor)
        from public.expense_splits es
        join public.expenses e on e.id = es.expense_id
       where e.hangout_id = p_hangout_id
         and e.group_id is null
         and e.status = 'active'
         and e.paid_by = p_to_user_id
         and es.user_id = p_from_user_id
    ), 0::bigint)
    - coalesce((
      select sum(es.share_lkr_minor)
        from public.expense_splits es
        join public.expenses e on e.id = es.expense_id
       where e.hangout_id = p_hangout_id
         and e.group_id is null
         and e.status = 'active'
         and e.paid_by = p_from_user_id
         and es.user_id = p_to_user_id
    ), 0::bigint)
    - coalesce((
      select sum(s.amount_lkr_minor)
        from public.settlements s
       where s.hangout_id = p_hangout_id
         and s.group_id is null
         and s.status = 'confirmed'
         and s.from_user_id = p_from_user_id
         and s.to_user_id = p_to_user_id
    ), 0::bigint)
    + coalesce((
      select sum(s.amount_lkr_minor)
        from public.settlements s
       where s.hangout_id = p_hangout_id
         and s.group_id is null
         and s.status = 'confirmed'
         and s.from_user_id = p_to_user_id
         and s.to_user_id = p_from_user_id
    ), 0::bigint)
  );
$$;

revoke all on function public.get_friends_hangout_outstanding_minor(uuid, uuid, uuid) from public, anon;
grant execute on function public.get_friends_hangout_outstanding_minor(uuid, uuid, uuid) to authenticated;

-- 9. Claim payment for a friends-only hangout (keeps group claim_payment intact)
create or replace function public.claim_friends_hangout_payment(
  p_hangout_id uuid,
  p_to_user_id uuid,
  p_amount_lkr_minor bigint,
  p_reference_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_hangout public.hangouts%rowtype;
  v_outstanding bigint;
  v_settlement_id uuid;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_to_user_id is null or p_to_user_id = v_caller then
    raise exception 'Cannot claim a payment to yourself.' using errcode = '22023';
  end if;

  if p_amount_lkr_minor is null or p_amount_lkr_minor <= 0 then
    raise exception 'Amount must be positive.' using errcode = '22023';
  end if;

  select * into v_hangout from public.hangouts where id = p_hangout_id for update;
  if not found or v_hangout.hangout_type <> 'friends' then
    raise exception 'Friends hangout not found.' using errcode = 'P0002';
  end if;

  if not public.is_hangout_participant(p_hangout_id)
     or not exists (
       select 1 from public.hangout_participants
        where hangout_id = p_hangout_id and user_id = p_to_user_id
     ) then
    raise exception 'Both parties must be participants of this hangout.' using errcode = '42501';
  end if;

  v_outstanding := public.get_friends_hangout_outstanding_minor(p_hangout_id, v_caller, p_to_user_id);
  if p_amount_lkr_minor > v_outstanding then
    raise exception 'Payment exceeds outstanding balance for this hangout.' using errcode = '22023';
  end if;

  insert into public.settlements (
    group_id,
    hangout_id,
    from_user_id,
    to_user_id,
    amount_lkr_minor,
    status,
    reference_note
  ) values (
    null,
    p_hangout_id,
    v_caller,
    p_to_user_id,
    p_amount_lkr_minor,
    'pending',
    nullif(trim(coalesce(p_reference_note, '')), '')
  )
  returning id into v_settlement_id;

  insert into public.settlement_events (settlement_id, actor_user_id, event_type, note)
  values (v_settlement_id, v_caller, 'created', nullif(trim(coalesce(p_reference_note, '')), ''));

  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    hangout_id,
    settlement_id,
    type,
    title,
    message,
    href
  ) values (
    p_to_user_id,
    p_hangout_id,
    v_settlement_id,
    'payment_requested',
    'Payment claim received',
    format('%s says they paid you LKR %s for "%s".', coalesce(v_caller_name, 'A friend'), to_char(p_amount_lkr_minor / 100.0, 'FM999,999,990.00'), v_hangout.title),
    '/settlements'
  );

  return v_settlement_id;
end;
$$;

revoke all on function public.claim_friends_hangout_payment(uuid, uuid, bigint, text) from public, anon;
grant execute on function public.claim_friends_hangout_payment(uuid, uuid, bigint, text) to authenticated;

-- 10. Update respond_to_payment_claim to safely handle both group and friends-hangout settlements
create or replace function public.respond_to_payment_claim(
  p_settlement_id uuid,
  p_decision text,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_row public.settlements%rowtype;
  v_outstanding bigint;
  v_creditor_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_decision not in ('confirmed', 'rejected') then
    raise exception 'Decision must be confirmed or rejected.' using errcode = '22023';
  end if;

  select * into v_row from public.settlements where id = p_settlement_id for update;
  if not found then
    raise exception 'Settlement claim not found.' using errcode = 'P0002';
  end if;

  if v_row.to_user_id <> v_caller then
    raise exception 'Only the creditor can confirm or reject this payment claim.' using errcode = '42501';
  end if;

  if v_row.status <> 'pending' then
    raise exception 'This payment claim has already been processed.' using errcode = '22023';
  end if;

  if p_decision = 'confirmed' then
    if v_row.group_id is not null then
      v_outstanding := public.get_pairwise_outstanding_minor(v_row.group_id, v_row.from_user_id, v_row.to_user_id);
    else
      v_outstanding := public.get_friends_hangout_outstanding_minor(v_row.hangout_id, v_row.from_user_id, v_row.to_user_id);
    end if;

    if v_row.amount_lkr_minor > v_outstanding then
      raise exception 'Confirming this claim would exceed the remaining outstanding balance.' using errcode = '22023';
    end if;
  end if;

  update public.settlements
     set status = p_decision,
         responded_at = now(),
         updated_at = now()
   where id = p_settlement_id;

  insert into public.settlement_events (settlement_id, actor_user_id, event_type, note)
  values (p_settlement_id, v_caller, p_decision, nullif(trim(coalesce(p_note, '')), ''));

  select display_name into v_creditor_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    group_id,
    hangout_id,
    settlement_id,
    type,
    title,
    message,
    href
  ) values (
    v_row.from_user_id,
    v_row.group_id,
    v_row.hangout_id,
    p_settlement_id,
    case when p_decision = 'confirmed' then 'payment_confirmed' else 'payment_rejected' end,
    case when p_decision = 'confirmed' then 'Payment confirmed' else 'Payment rejected' end,
    format(
      '%s %s your payment of LKR %s.',
      coalesce(v_creditor_name, 'The creditor'),
      case when p_decision = 'confirmed' then 'confirmed' else 'rejected' end,
      to_char(v_row.amount_lkr_minor / 100.0, 'FM999,999,990.00')
    ),
    '/settlements'
  );

  insert into public.activity_logs (
    group_id,
    hangout_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  ) values (
    v_row.group_id,
    v_row.hangout_id,
    v_caller,
    'settlement',
    p_settlement_id,
    case when p_decision = 'confirmed' then 'payment_confirmed' else 'payment_rejected' end,
    jsonb_build_object('amount_lkr_minor', v_row.amount_lkr_minor)
  );

  return p_decision;
end;
$$;

revoke all on function public.respond_to_payment_claim(uuid, text, text) from public, anon;
grant execute on function public.respond_to_payment_claim(uuid, text, text) to authenticated;
