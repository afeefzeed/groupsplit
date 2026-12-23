-- ===========================================================================
-- GroupSplit Migration 0009: Fix Settlement Confirm / Reject / Claim RPCs
-- ===========================================================================
-- Fixes two runtime bugs introduced in `0006_friends_hangouts.sql`:
--   1. `public.settlements` lacked the `responded_at` column updated by
--      `respond_to_payment_claim()`.
--   2. `settlement_events.event_type` CHECK constraint requires
--      'payment_claimed' / 'payment_confirmed' / 'payment_rejected'
--      (not 'created' / 'confirmed' / 'rejected').
-- ===========================================================================

alter table public.settlements
  add column if not exists responded_at timestamptz;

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
  values (v_settlement_id, v_caller, 'payment_claimed', nullif(trim(coalesce(p_reference_note, '')), ''));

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
  v_event_type text;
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

  v_event_type := case when p_decision = 'confirmed' then 'payment_confirmed' else 'payment_rejected' end;

  update public.settlements
     set status = p_decision,
         responded_at = now(),
         updated_at = now()
   where id = p_settlement_id;

  insert into public.settlement_events (settlement_id, actor_user_id, event_type, note)
  values (p_settlement_id, v_caller, v_event_type, nullif(trim(coalesce(p_note, '')), ''));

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
    v_event_type,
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
    v_event_type,
    jsonb_build_object('amount_lkr_minor', v_row.amount_lkr_minor)
  );

  return p_decision;
end;
$$;

revoke all on function public.respond_to_payment_claim(uuid, text, text) from public, anon;
grant execute on function public.respond_to_payment_claim(uuid, text, text) to authenticated;
