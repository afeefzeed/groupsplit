-- ===========================================================================
-- GroupSplit Migration 0012: Safe Lifecycle Actions
-- ===========================================================================
-- Adds 4 missing everyday actions with strict financial safeguards:
--   1. delete_group(p_group_id, p_confirmation)   — Admin-only, LKR 0.00 gate
--   2. leave_group(p_group_id)                    — Member exit, LKR 0.00 gate
--   3. cancel_pending_loan(p_loan_id)             — Creator cancels unacked loan
--   4. reverse_expense(p_expense_id)              — Auditable reversal (no delete)
-- ===========================================================================

-- 1. Safe Delete Group (admin-only, requires LKR 0.00 across every member & no pending claims)
create or replace function public.delete_group(
  p_group_id uuid,
  p_confirmation text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_group_name text;
  v_pending_count integer;
  v_unsettled_count integer;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_group_admin(p_group_id) then
    raise exception 'ADMIN_ONLY: Only group administrators can delete this group.' using errcode = '42501';
  end if;

  if trim(coalesce(p_confirmation, '')) <> 'DELETE' then
    raise exception 'Type DELETE to confirm.' using errcode = '22023';
  end if;

  select name into v_group_name from public.groups where id = p_group_id for update;
  if not found then
    raise exception 'Group not found.' using errcode = 'P0002';
  end if;

  -- Block on pending settlements inside this group
  select count(*)
    into v_pending_count
    from public.settlements
   where group_id = p_group_id
     and status = 'pending';

  if v_pending_count > 0 then
    raise exception 'PENDING_SETTLEMENTS: Confirm, reject, or cancel all pending payment claims in this group first.'
      using errcode = '22023';
  end if;

  -- Block if ANY member in this group has a non-zero net balance
  with members as (
    select user_id from public.group_members where group_id = p_group_id
  ),
  paid as (
    select paid_by as user_id, coalesce(sum(amount_lkr_minor), 0)::bigint as total
      from public.expenses
     where group_id = p_group_id and status = 'active'
     group by paid_by
  ),
  owed as (
    select es.user_id, coalesce(sum(es.share_lkr_minor), 0)::bigint as total
      from public.expense_splits es
      join public.expenses e on e.id = es.expense_id
     where e.group_id = p_group_id and e.status = 'active'
     group by es.user_id
  ),
  s_out as (
    select from_user_id as user_id, coalesce(sum(amount_lkr_minor), 0)::bigint as total
      from public.settlements
     where group_id = p_group_id and status = 'confirmed'
     group by from_user_id
  ),
  s_in as (
    select to_user_id as user_id, coalesce(sum(amount_lkr_minor), 0)::bigint as total
      from public.settlements
     where group_id = p_group_id and status = 'confirmed'
     group by to_user_id
  ),
  nets as (
    select
      m.user_id,
      coalesce(p.total, 0) - coalesce(o.total, 0) + coalesce(so.total, 0) - coalesce(si.total, 0) as net_minor
    from members m
    left join paid p on p.user_id = m.user_id
    left join owed o on o.user_id = m.user_id
    left join s_out so on so.user_id = m.user_id
    left join s_in si on si.user_id = m.user_id
  )
  select count(*) into v_unsettled_count from nets where net_minor <> 0;

  if v_unsettled_count > 0 then
    raise exception 'UNSETTLED_BALANCES: Every member balance in this group must be LKR 0.00 before deleting.'
      using errcode = '22023';
  end if;

  -- Notify all other members before deleting (group_id null so notification survives group deletion)
  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    group_id,
    type,
    title,
    message,
    href
  )
  select
    gm.user_id,
    null,
    'account_deleted',
    'Group deleted',
    format('%s deleted the settled group "%s".', coalesce(v_caller_name, 'An admin'), v_group_name),
    '/groups'
  from public.group_members gm
  where gm.group_id = p_group_id
    and gm.user_id <> v_caller;

  -- Remove dependent records in FK-safe order (only after zero-balance check passed)
  delete from public.settlement_events
   where settlement_id in (select id from public.settlements where group_id = p_group_id);
  delete from public.settlements where group_id = p_group_id;
  delete from public.expense_splits
   where expense_id in (select id from public.expenses where group_id = p_group_id);
  delete from public.expenses where group_id = p_group_id;
  delete from public.hangout_participants
   where hangout_id in (select id from public.hangouts where group_id = p_group_id);
  delete from public.hangouts where group_id = p_group_id;
  delete from public.activity_logs where group_id = p_group_id;
  -- Delete group (cascades group_members cleanly)
  delete from public.groups where id = p_group_id;

  return true;
end;
$$;

revoke all on function public.delete_group(uuid, text) from public, anon;
grant execute on function public.delete_group(uuid, text) to authenticated;

-- 2. Safe Leave Group (member must have LKR 0.00 balance & no pending claims; last admin protected)
create or replace function public.leave_group(p_group_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_my_role text;
  v_member_count integer;
  v_admin_count integer;
  v_pending_count integer;
  v_net bigint;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select role into v_my_role
    from public.group_members
   where group_id = p_group_id and user_id = v_caller
   for update;

  if not found then
    raise exception 'You are not a member of this group.' using errcode = 'P0002';
  end if;

  select count(*), count(*) filter (where role = 'admin')
    into v_member_count, v_admin_count
    from public.group_members
   where group_id = p_group_id;

  if v_my_role = 'admin' and v_member_count > 1 and v_admin_count <= 1 then
    raise exception 'SOLE_ADMIN: Transfer admin ownership before leaving this group.' using errcode = '22023';
  end if;

  select count(*)
    into v_pending_count
    from public.settlements
   where group_id = p_group_id
     and status = 'pending'
     and (from_user_id = v_caller or to_user_id = v_caller);

  if v_pending_count > 0 then
    raise exception 'PENDING_SETTLEMENTS: Clear all pending payment claims in this group before leaving.'
      using errcode = '22023';
  end if;

  select
    coalesce((select sum(amount_lkr_minor) from public.expenses where group_id = p_group_id and status = 'active' and paid_by = v_caller), 0)::bigint
    - coalesce((select sum(es.share_lkr_minor) from public.expense_splits es join public.expenses e on e.id = es.expense_id where e.group_id = p_group_id and e.status = 'active' and es.user_id = v_caller), 0)::bigint
    + coalesce((select sum(amount_lkr_minor) from public.settlements where group_id = p_group_id and status = 'confirmed' and from_user_id = v_caller), 0)::bigint
    - coalesce((select sum(amount_lkr_minor) from public.settlements where group_id = p_group_id and status = 'confirmed' and to_user_id = v_caller), 0)::bigint
    into v_net;

  if v_net <> 0 then
    raise exception 'UNSETTLED_BALANCES: Your balance in this group must be LKR 0.00 before leaving.'
      using errcode = '22023';
  end if;

  delete from public.group_members
   where group_id = p_group_id and user_id = v_caller;

  return true;
end;
$$;

revoke all on function public.leave_group(uuid) from public, anon;
grant execute on function public.leave_group(uuid) to authenticated;

-- 3. Cancel an unacknowledged pending loan (creator-only)
create or replace function public.cancel_pending_loan(p_loan_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_loan public.personal_loans%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_loan from public.personal_loans where id = p_loan_id for update;
  if not found then
    raise exception 'Loan not found.' using errcode = 'P0002';
  end if;

  if v_loan.created_by <> v_caller then
    raise exception 'Only the person who recorded this loan can cancel it.' using errcode = '42501';
  end if;

  if v_loan.status <> 'pending_acknowledgement' then
    raise exception 'Only loans awaiting acknowledgement can be cancelled.' using errcode = '22023';
  end if;

  update public.personal_loans
     set status = 'cancelled',
         updated_at = now()
   where id = p_loan_id;

  return true;
end;
$$;

revoke all on function public.cancel_pending_loan(uuid) from public, anon;
grant execute on function public.cancel_pending_loan(uuid) to authenticated;

-- 4. Auditable Reverse / Void Expense (payer or creator only; preserves history)
create or replace function public.reverse_expense(p_expense_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_exp public.expenses%rowtype;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_exp from public.expenses where id = p_expense_id for update;
  if not found then
    raise exception 'Expense not found.' using errcode = 'P0002';
  end if;

  if v_exp.status <> 'active' then
    raise exception 'This expense has already been reversed.' using errcode = '22023';
  end if;

  if v_exp.paid_by <> v_caller and v_exp.created_by <> v_caller then
    raise exception 'Only the payer or creator can reverse this expense.' using errcode = '42501';
  end if;

  update public.expenses
     set status = 'reversed',
         updated_at = now()
   where id = p_expense_id;

  insert into public.activity_logs (
    group_id,
    hangout_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  ) values (
    v_exp.group_id,
    v_exp.hangout_id,
    v_caller,
    'expense',
    p_expense_id,
    'expense_reversed',
    jsonb_build_object('title', v_exp.title, 'amount_lkr_minor', v_exp.amount_lkr_minor)
  );

  select display_name into v_caller_name from public.profiles where id = v_caller;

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
    es.user_id,
    v_exp.group_id,
    v_exp.hangout_id,
    'new_expense',
    'Expense reversed',
    format('%s reversed "%s". Balances updated.', coalesce(v_caller_name, 'A member'), v_exp.title),
    case when v_exp.hangout_id is not null then format('/hangouts/%s', v_exp.hangout_id) else format('/groups/%s', v_exp.group_id) end
  from public.expense_splits es
  where es.expense_id = p_expense_id
    and es.user_id <> v_caller;

  return true;
end;
$$;

revoke all on function public.reverse_expense(uuid) from public, anon;
grant execute on function public.reverse_expense(uuid) to authenticated;
