-- ===========================================================================
-- GroupSplit Migration 0007: Personal Loans & Partial Repayments
-- ===========================================================================
-- Local migration only — NOT applied to remote Supabase yet.
--
-- Key guarantees:
--   1. Completely separate from shared group/friends-hangout expenses &
--      settlements — zero double-counting.
--   2. Only accepted friends (`are_friends`) can create new loans.
--   3. New loans start as `pending_acknowledgement`; only `acknowledged`
--      and `repaid` loans count toward confirmed obligations.
--   4. PENDING REPAYMENTS RESERVE CAPACITY: multiple concurrent pending
--      repayments can NEVER collectively exceed (principal - confirmed_repaid).
--   5. Row-level locking (`FOR UPDATE`) prevents overpayments, duplicate
--      confirmations, and self-confirmations.
--   6. Safe account deletion blocks on confirmed outstanding loans and
--      pending repayments, while auto-cancelling unacknowledged pending
--      loans so users never face indefinite deletion blocks.
-- ===========================================================================

-- 1. Extend notifications.type constraint for loan & repayment events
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
      'friends_hangout_invited',
      'loan_created',
      'loan_acknowledged',
      'loan_disputed',
      'loan_repayment_requested',
      'loan_repayment_confirmed',
      'loan_repayment_rejected',
      'loan_fully_repaid'
    )
  );

-- 2. Personal loans table
create table if not exists public.personal_loans (
  id uuid primary key default gen_random_uuid(),
  lender_user_id uuid not null references public.profiles (id) on delete restrict,
  borrower_user_id uuid not null references public.profiles (id) on delete restrict,
  created_by uuid not null references public.profiles (id) on delete restrict,
  principal_lkr_minor bigint not null,
  description text not null,
  notes text,
  loan_date date not null default current_date,
  status text not null default 'pending_acknowledgement',
  acknowledged_at timestamptz,
  disputed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint personal_loans_distinct_parties check (lender_user_id <> borrower_user_id),
  constraint personal_loans_creator_party check (
    created_by = lender_user_id or created_by = borrower_user_id
  ),
  constraint personal_loans_principal_positive check (principal_lkr_minor > 0),
  constraint personal_loans_description_length check (
    char_length(trim(description)) between 2 and 160
  ),
  constraint personal_loans_status_valid check (
    status in (
      'pending_acknowledgement',
      'acknowledged',
      'disputed',
      'repaid',
      'cancelled'
    )
  )
);

create index if not exists personal_loans_lender_status_idx
  on public.personal_loans (lender_user_id, status);

create index if not exists personal_loans_borrower_status_idx
  on public.personal_loans (borrower_user_id, status);

drop trigger if exists trg_personal_loans_updated_at on public.personal_loans;
create trigger trg_personal_loans_updated_at
  before update on public.personal_loans
  for each row execute function public.set_updated_at();

alter table public.personal_loans enable row level security;

drop policy if exists "personal_loans_select_parties" on public.personal_loans;
create policy "personal_loans_select_parties"
  on public.personal_loans
  for select
  to authenticated
  using (auth.uid() = lender_user_id or auth.uid() = borrower_user_id);

-- Preserve profile display name readability for loan parties even after friend removal
drop policy if exists "profiles_select_loan_parties" on public.profiles;
create policy "profiles_select_loan_parties"
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.personal_loans l
       where (l.lender_user_id = auth.uid() and l.borrower_user_id = profiles.id)
          or (l.borrower_user_id = auth.uid() and l.lender_user_id = profiles.id)
    )
  );

revoke insert, update, delete on table public.personal_loans from public, anon, authenticated;
grant select on table public.personal_loans to authenticated;

-- 3. Loan repayments table (partial & multiple repayments)
create table if not exists public.loan_repayments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.personal_loans (id) on delete restrict,
  borrower_user_id uuid not null references public.profiles (id) on delete restrict,
  lender_user_id uuid not null references public.profiles (id) on delete restrict,
  amount_lkr_minor bigint not null,
  status text not null default 'pending',
  reference_note text,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint loan_repayments_amount_positive check (amount_lkr_minor > 0),
  constraint loan_repayments_distinct_parties check (borrower_user_id <> lender_user_id),
  constraint loan_repayments_status_valid check (
    status in ('pending', 'confirmed', 'rejected', 'cancelled')
  )
);

create index if not exists loan_repayments_loan_status_idx
  on public.loan_repayments (loan_id, status, created_at desc);

drop trigger if exists trg_loan_repayments_updated_at on public.loan_repayments;
create trigger trg_loan_repayments_updated_at
  before update on public.loan_repayments
  for each row execute function public.set_updated_at();

alter table public.loan_repayments enable row level security;

drop policy if exists "loan_repayments_select_parties" on public.loan_repayments;
create policy "loan_repayments_select_parties"
  on public.loan_repayments
  for select
  to authenticated
  using (auth.uid() = lender_user_id or auth.uid() = borrower_user_id);

revoke insert, update, delete on table public.loan_repayments from public, anon, authenticated;
grant select on table public.loan_repayments to authenticated;

-- 4. Create personal loan (accepted friends only; starts pending_acknowledgement)
create or replace function public.create_personal_loan(
  p_friend_id uuid,
  p_direction text,
  p_amount_lkr_minor bigint,
  p_description text,
  p_loan_date date default current_date,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_lender uuid;
  v_borrower uuid;
  v_loan_id uuid;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_friend_id is null or p_friend_id = v_caller then
    raise exception 'Select a valid friend.' using errcode = '22023';
  end if;

  if not public.are_friends(v_caller, p_friend_id) then
    raise exception 'NOT_FRIENDS: Personal loans can only be recorded between accepted friends.'
      using errcode = '42501';
  end if;

  if p_direction not in ('lent', 'borrowed') then
    raise exception 'Direction must be lent or borrowed.' using errcode = '22023';
  end if;

  if p_amount_lkr_minor is null or p_amount_lkr_minor <= 0 then
    raise exception 'Loan amount must be greater than LKR 0.00.' using errcode = '22023';
  end if;

  if char_length(trim(coalesce(p_description, ''))) < 2 then
    raise exception 'Enter a short description for the loan.' using errcode = '22023';
  end if;

  if p_direction = 'lent' then
    v_lender := v_caller;
    v_borrower := p_friend_id;
  else
    v_lender := p_friend_id;
    v_borrower := v_caller;
  end if;

  insert into public.personal_loans (
    lender_user_id,
    borrower_user_id,
    created_by,
    principal_lkr_minor,
    description,
    notes,
    loan_date,
    status
  ) values (
    v_lender,
    v_borrower,
    v_caller,
    p_amount_lkr_minor,
    trim(p_description),
    nullif(trim(coalesce(p_notes, '')), ''),
    coalesce(p_loan_date, current_date),
    'pending_acknowledgement'
  )
  returning id into v_loan_id;

  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    type,
    title,
    message,
    href
  ) values (
    p_friend_id,
    'loan_created',
    'Loan acknowledgement needed',
    format(
      '%s recorded a personal loan of LKR %s (%s). Please acknowledge or dispute.',
      coalesce(v_caller_name, 'A friend'),
      to_char(p_amount_lkr_minor / 100.0, 'FM999,999,990.00'),
      case when p_direction = 'lent' then 'you borrowed' else 'you lent' end
    ),
    format('/loans/%s', v_loan_id)
  );

  return v_loan_id;
end;
$$;

revoke all on function public.create_personal_loan(uuid, text, bigint, text, date, text) from public, anon;
grant execute on function public.create_personal_loan(uuid, text, bigint, text, date, text) to authenticated;

-- 5. Acknowledge or dispute a pending loan (non-creator counterparty only)
create or replace function public.respond_to_loan(
  p_loan_id uuid,
  p_decision text,
  p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_loan public.personal_loans%rowtype;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_decision not in ('acknowledged', 'disputed') then
    raise exception 'Decision must be acknowledged or disputed.' using errcode = '22023';
  end if;

  select * into v_loan from public.personal_loans where id = p_loan_id for update;
  if not found then
    raise exception 'Loan not found.' using errcode = 'P0002';
  end if;

  if v_caller <> v_loan.lender_user_id and v_caller <> v_loan.borrower_user_id then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;

  if v_loan.created_by = v_caller then
    raise exception 'Only the other party can acknowledge or dispute this loan.' using errcode = '42501';
  end if;

  if v_loan.status <> 'pending_acknowledgement' then
    raise exception 'This loan is no longer awaiting acknowledgement.' using errcode = '22023';
  end if;

  update public.personal_loans
     set status = p_decision,
         acknowledged_at = case when p_decision = 'acknowledged' then now() else null end,
         disputed_reason = case when p_decision = 'disputed' then nullif(trim(coalesce(p_reason, '')), '') else null end,
         updated_at = now()
   where id = p_loan_id;

  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    type,
    title,
    message,
    href
  ) values (
    v_loan.created_by,
    case when p_decision = 'acknowledged' then 'loan_acknowledged' else 'loan_disputed' end,
    case when p_decision = 'acknowledged' then 'Loan acknowledged' else 'Loan disputed' end,
    format(
      '%s %s your loan of LKR %s ("%s").',
      coalesce(v_caller_name, 'Your friend'),
      case when p_decision = 'acknowledged' then 'acknowledged' else 'disputed' end,
      to_char(v_loan.principal_lkr_minor / 100.0, 'FM999,999,990.00'),
      v_loan.description
    ),
    format('/loans/%s', p_loan_id)
  );

  return p_decision;
end;
$$;

revoke all on function public.respond_to_loan(uuid, text, text) from public, anon;
grant execute on function public.respond_to_loan(uuid, text, text) to authenticated;

-- 6. Record a loan repayment (BORROWER ONLY; pending repayments RESERVE capacity)
create or replace function public.record_loan_repayment(
  p_loan_id uuid,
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
  v_loan public.personal_loans%rowtype;
  v_confirmed bigint;
  v_pending bigint;
  v_available bigint;
  v_repayment_id uuid;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_amount_lkr_minor is null or p_amount_lkr_minor <= 0 then
    raise exception 'Repayment amount must be greater than LKR 0.00.' using errcode = '22023';
  end if;

  -- Lock the parent loan row to serialize concurrent repayment submissions
  select * into v_loan from public.personal_loans where id = p_loan_id for update;
  if not found then
    raise exception 'Loan not found.' using errcode = 'P0002';
  end if;

  if v_loan.borrower_user_id <> v_caller then
    raise exception 'Only the borrower can record a repayment.' using errcode = '42501';
  end if;

  if v_loan.status <> 'acknowledged' then
    raise exception 'Repayments can only be recorded on acknowledged active loans.' using errcode = '22023';
  end if;

  select
    coalesce(sum(amount_lkr_minor) filter (where status = 'confirmed'), 0)::bigint,
    coalesce(sum(amount_lkr_minor) filter (where status = 'pending'), 0)::bigint
    into v_confirmed, v_pending
    from public.loan_repayments
   where loan_id = p_loan_id;

  -- Pending repayments reserve available capacity so concurrent requests
  -- can never collectively exceed the remaining loan principal.
  v_available := v_loan.principal_lkr_minor - v_confirmed - v_pending;

  if p_amount_lkr_minor > v_available then
    raise exception 'OVERPAYMENT_RESERVED: Repayment exceeds available remaining balance (including pending claims).'
      using errcode = '22023';
  end if;

  insert into public.loan_repayments (
    loan_id,
    borrower_user_id,
    lender_user_id,
    amount_lkr_minor,
    status,
    reference_note
  ) values (
    p_loan_id,
    v_loan.borrower_user_id,
    v_loan.lender_user_id,
    p_amount_lkr_minor,
    'pending',
    nullif(trim(coalesce(p_reference_note, '')), '')
  )
  returning id into v_repayment_id;

  select display_name into v_caller_name from public.profiles where id = v_caller;

  insert into public.notifications (
    recipient_user_id,
    type,
    title,
    message,
    href
  ) values (
    v_loan.lender_user_id,
    'loan_repayment_requested',
    'Loan repayment claimed',
    format(
      '%s says they repaid LKR %s toward "%s".',
      coalesce(v_caller_name, 'The borrower'),
      to_char(p_amount_lkr_minor / 100.0, 'FM999,999,990.00'),
      v_loan.description
    ),
    format('/loans/%s', p_loan_id)
  );

  return v_repayment_id;
end;
$$;

revoke all on function public.record_loan_repayment(uuid, bigint, text) from public, anon;
grant execute on function public.record_loan_repayment(uuid, bigint, text) to authenticated;

-- 7. Confirm or reject a loan repayment (LENDER ONLY; row-locked)
create or replace function public.respond_loan_repayment(
  p_repayment_id uuid,
  p_decision text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_rep public.loan_repayments%rowtype;
  v_loan public.personal_loans%rowtype;
  v_confirmed_after bigint;
  v_caller_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_decision not in ('confirmed', 'rejected') then
    raise exception 'Decision must be confirmed or rejected.' using errcode = '22023';
  end if;

  select * into v_rep from public.loan_repayments where id = p_repayment_id for update;
  if not found then
    raise exception 'Repayment claim not found.' using errcode = 'P0002';
  end if;

  select * into v_loan from public.personal_loans where id = v_rep.loan_id for update;

  if v_rep.lender_user_id <> v_caller then
    raise exception 'Only the lender can confirm or reject this repayment.' using errcode = '42501';
  end if;

  if v_rep.status <> 'pending' then
    raise exception 'This repayment has already been processed.' using errcode = '22023';
  end if;

  if p_decision = 'confirmed' then
    select coalesce(sum(amount_lkr_minor), 0)::bigint
      into v_confirmed_after
      from public.loan_repayments
     where loan_id = v_rep.loan_id
       and status = 'confirmed';

    if (v_confirmed_after + v_rep.amount_lkr_minor) > v_loan.principal_lkr_minor then
      raise exception 'Confirming this repayment would exceed the loan principal.' using errcode = '22023';
    end if;

    v_confirmed_after := v_confirmed_after + v_rep.amount_lkr_minor;
  end if;

  update public.loan_repayments
     set status = p_decision,
         responded_at = now(),
         updated_at = now()
   where id = p_repayment_id;

  select display_name into v_caller_name from public.profiles where id = v_caller;

  if p_decision = 'confirmed' and v_confirmed_after = v_loan.principal_lkr_minor then
    update public.personal_loans
       set status = 'repaid',
           updated_at = now()
     where id = v_loan.id;

    insert into public.notifications (
      recipient_user_id,
      type,
      title,
      message,
      href
    ) values (
      v_rep.borrower_user_id,
      'loan_fully_repaid',
      'Loan fully repaid',
      format(
        '%s confirmed your final repayment. "%s" is now fully repaid!',
        coalesce(v_caller_name, 'The lender'),
        v_loan.description
      ),
      format('/loans/%s', v_loan.id)
    );
  else
    insert into public.notifications (
      recipient_user_id,
      type,
      title,
      message,
      href
    ) values (
      v_rep.borrower_user_id,
      case when p_decision = 'confirmed' then 'loan_repayment_confirmed' else 'loan_repayment_rejected' end,
      case when p_decision = 'confirmed' then 'Repayment confirmed' else 'Repayment rejected' end,
      format(
        '%s %s your repayment of LKR %s for "%s".',
        coalesce(v_caller_name, 'The lender'),
        case when p_decision = 'confirmed' then 'confirmed' else 'rejected' end,
        to_char(v_rep.amount_lkr_minor / 100.0, 'FM999,999,990.00'),
        v_loan.description
      ),
      format('/loans/%s', v_loan.id)
    );
  end if;

  return p_decision;
end;
$$;

revoke all on function public.respond_loan_repayment(uuid, text) from public, anon;
grant execute on function public.respond_loan_repayment(uuid, text) to authenticated;

-- 8. Cancel a pending repayment (BORROWER ONLY; releases reserved capacity)
create or replace function public.cancel_loan_repayment(p_repayment_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller uuid := auth.uid();
  v_rep public.loan_repayments%rowtype;
begin
  if v_caller is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_rep from public.loan_repayments where id = p_repayment_id for update;
  if not found then
    raise exception 'Repayment not found.' using errcode = 'P0002';
  end if;

  if v_rep.borrower_user_id <> v_caller then
    raise exception 'Only the borrower can cancel this repayment.' using errcode = '42501';
  end if;

  if v_rep.status <> 'pending' then
    raise exception 'Only pending repayments can be cancelled.' using errcode = '22023';
  end if;

  update public.loan_repayments
     set status = 'cancelled',
         responded_at = now(),
         updated_at = now()
   where id = p_repayment_id;

  return true;
end;
$$;

revoke all on function public.cancel_loan_repayment(uuid) from public, anon;
grant execute on function public.cancel_loan_repayment(uuid) to authenticated;

-- 9. Update delete_my_account to protect confirmed outstanding loans &
--    pending repayments without creating indefinite blocks for unacknowledged loans
create or replace function public.delete_my_account(p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_display_name text;
  v_username text;
  v_already_deleted timestamptz;
  v_solo_admin_groups text;
  v_pending_count integer;
  v_pending_repayments integer;
  v_outstanding_loans integer;
  v_unsettled_group_count integer;
  v_notified_count integer := 0;
  v_step_count integer := 0;
  v_group record;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if trim(coalesce(p_confirmation, '')) <> 'DELETE' then
    raise exception 'Please type DELETE to confirm account deletion.' using errcode = '22023';
  end if;

  select display_name, username, deleted_at
    into v_display_name, v_username, v_already_deleted
    from public.profiles
   where id = v_user_id
   for update;

  if not found then
    raise exception 'Account profile not found.' using errcode = 'P0002';
  end if;

  if v_already_deleted is not null then
    raise exception 'This account has already been deleted.' using errcode = '22023';
  end if;

  -- Guard 1: Prevent leaving any multi-member group without an admin
  select string_agg(g.name, ', ' order by g.name)
    into v_solo_admin_groups
    from public.group_members gm
    join public.groups g on g.id = gm.group_id
   where gm.user_id = v_user_id
     and gm.role = 'admin'
     and (select count(*) from public.group_members m where m.group_id = gm.group_id) > 1
     and (select count(*) from public.group_members a where a.group_id = gm.group_id and a.role = 'admin') = 1;

  if v_solo_admin_groups is not null then
    raise exception 'SOLE_ADMIN_GROUP: Transfer admin ownership before deleting your account (%).', v_solo_admin_groups
      using errcode = '22023';
  end if;

  -- Guard 2: Block if any pending expense settlements involve the user
  select count(*)
    into v_pending_count
    from public.settlements
   where status = 'pending'
     and (from_user_id = v_user_id or to_user_id = v_user_id);

  if v_pending_count > 0 then
    raise exception 'PENDING_SETTLEMENTS: Confirm, reject, or cancel all pending payment claims before deleting your account.'
      using errcode = '22023';
  end if;

  -- Guard 3: Block if any pending loan repayments involve the user
  select count(*)
    into v_pending_repayments
    from public.loan_repayments
   where status = 'pending'
     and (borrower_user_id = v_user_id or lender_user_id = v_user_id);

  if v_pending_repayments > 0 then
    raise exception 'PENDING_LOAN_REPAYMENTS: Confirm, reject, or cancel all pending loan repayments before deleting your account.'
      using errcode = '22023';
  end if;

  -- Guard 4: Protect confirmed outstanding loans
  select count(*)
    into v_outstanding_loans
    from public.personal_loans l
   where l.status = 'acknowledged'
     and (l.lender_user_id = v_user_id or l.borrower_user_id = v_user_id)
     and (
       l.principal_lkr_minor
       - coalesce((
           select sum(r.amount_lkr_minor)
             from public.loan_repayments r
            where r.loan_id = l.id and r.status = 'confirmed'
         ), 0::bigint)
     ) > 0;

  if v_outstanding_loans > 0 then
    raise exception 'OUTSTANDING_LOANS: Settle all confirmed personal loans before deleting your account.'
      using errcode = '22023';
  end if;

  -- Guard 5: Exact zero net balance per group
  with my_groups as (
    select group_id from public.group_members where user_id = v_user_id
  ),
  group_paid as (
    select e.group_id, coalesce(sum(e.amount_lkr_minor), 0)::bigint as total
      from public.expenses e
      join my_groups mg on mg.group_id = e.group_id
     where e.status = 'active' and e.paid_by = v_user_id
     group by e.group_id
  ),
  group_owed as (
    select e.group_id, coalesce(sum(es.share_lkr_minor), 0)::bigint as total
      from public.expense_splits es
      join public.expenses e on e.id = es.expense_id
      join my_groups mg on mg.group_id = e.group_id
     where e.status = 'active' and es.user_id = v_user_id
     group by e.group_id
  ),
  group_settled_out as (
    select s.group_id, coalesce(sum(s.amount_lkr_minor), 0)::bigint as total
      from public.settlements s
      join my_groups mg on mg.group_id = s.group_id
     where s.status = 'confirmed' and s.from_user_id = v_user_id
     group by s.group_id
  ),
  group_settled_in as (
    select s.group_id, coalesce(sum(s.amount_lkr_minor), 0)::bigint as total
      from public.settlements s
      join my_groups mg on mg.group_id = s.group_id
     where s.status = 'confirmed' and s.to_user_id = v_user_id
     group by s.group_id
  ),
  group_net as (
    select
      mg.group_id,
      coalesce(gp.total, 0) - coalesce(go.total, 0) + coalesce(gso.total, 0) - coalesce(gsi.total, 0) as net_minor
    from my_groups mg
    left join group_paid gp on gp.group_id = mg.group_id
    left join group_owed go on go.group_id = mg.group_id
    left join group_settled_out gso on gso.group_id = mg.group_id
    left join group_settled_in gsi on gsi.group_id = mg.group_id
  )
  select count(*) into v_unsettled_group_count from group_net where net_minor <> 0;

  if v_unsettled_group_count > 0 then
    raise exception 'UNSETTLED_BALANCES: Settle all balances to LKR 0.00 across every group before deleting your account.'
      using errcode = '22023';
  end if;

  -- Guard 5b: Exact zero net balance across every friends-only hangout (group_id IS NULL)
  with my_friends_hangouts as (
    select h.id as hangout_id
      from public.hangouts h
      join public.hangout_participants hp on hp.hangout_id = h.id
     where h.group_id is null
       and h.hangout_type = 'friends'
       and hp.user_id = v_user_id
  ),
  fh_paid as (
    select e.hangout_id, coalesce(sum(e.amount_lkr_minor), 0)::bigint as total
      from public.expenses e
      join my_friends_hangouts fh on fh.hangout_id = e.hangout_id
     where e.group_id is null and e.status = 'active' and e.paid_by = v_user_id
     group by e.hangout_id
  ),
  fh_owed as (
    select e.hangout_id, coalesce(sum(es.share_lkr_minor), 0)::bigint as total
      from public.expense_splits es
      join public.expenses e on e.id = es.expense_id
      join my_friends_hangouts fh on fh.hangout_id = e.hangout_id
     where e.group_id is null and e.status = 'active' and es.user_id = v_user_id
     group by e.hangout_id
  ),
  fh_settled_out as (
    select s.hangout_id, coalesce(sum(s.amount_lkr_minor), 0)::bigint as total
      from public.settlements s
      join my_friends_hangouts fh on fh.hangout_id = s.hangout_id
     where s.group_id is null and s.status = 'confirmed' and s.from_user_id = v_user_id
     group by s.hangout_id
  ),
  fh_settled_in as (
    select s.hangout_id, coalesce(sum(s.amount_lkr_minor), 0)::bigint as total
      from public.settlements s
      join my_friends_hangouts fh on fh.hangout_id = s.hangout_id
     where s.group_id is null and s.status = 'confirmed' and s.to_user_id = v_user_id
     group by s.hangout_id
  ),
  fh_net as (
    select
      fh.hangout_id,
      coalesce(fp.total, 0) - coalesce(fo.total, 0) + coalesce(fso.total, 0) - coalesce(fsi.total, 0) as net_minor
    from my_friends_hangouts fh
    left join fh_paid fp on fp.hangout_id = fh.hangout_id
    left join fh_owed fo on fo.hangout_id = fh.hangout_id
    left join fh_settled_out fso on fso.hangout_id = fh.hangout_id
    left join fh_settled_in fsi on fsi.hangout_id = fh.hangout_id
  )
  select count(*) into v_unsettled_group_count from fh_net where net_minor <> 0;

  if v_unsettled_group_count > 0 then
    raise exception 'UNSETTLED_FRIENDS_HANGOUTS: Settle all balances from your friends-only hangouts before deleting your account.'
      using errcode = '22023';
  end if;

  -- Auto-cancel unacknowledged pending loans so departing user is never blocked indefinitely
  update public.personal_loans
     set status = 'cancelled',
         updated_at = now()
   where status = 'pending_acknowledgement'
     and (lender_user_id = v_user_id or borrower_user_id = v_user_id);

  -- Notify group members and log audit trail
  for v_group in
    select g.id as group_id,
           (select count(*) from public.group_members m where m.group_id = g.id) as member_count
      from public.group_members gm
      join public.groups g on g.id = gm.group_id
     where gm.user_id = v_user_id
  loop
    insert into public.notifications (
      recipient_user_id, group_id, type, title, message, href
    )
    select
      m.user_id,
      v_group.group_id,
      'account_deleted',
      'Member deleted their account',
      format('%s (@%s) settled all balances and deleted their GroupSplit account.', v_display_name, v_username),
      format('/groups/%s', v_group.group_id)
    from public.group_members m
    where m.group_id = v_group.group_id and m.user_id <> v_user_id;

    get diagnostics v_step_count = row_count;
    v_notified_count := v_notified_count + v_step_count;

    insert into public.activity_logs (
      group_id, actor_user_id, entity_type, entity_id, action, metadata
    ) values (
      v_group.group_id, v_user_id, 'group', v_group.group_id, 'member_account_deleted',
      jsonb_build_object('username', v_username, 'display_name', v_display_name)
    );

    if v_group.member_count > 1 then
      delete from public.group_members
       where group_id = v_group.group_id and user_id = v_user_id;
    end if;
  end loop;

  delete from public.credentials where user_id = v_user_id;

  update public.profiles
     set display_name = 'Deleted Member',
         avatar_url = null,
         deleted_at = now(),
         updated_at = now()
   where id = v_user_id;

  return jsonb_build_object('deleted', true, 'notified_members', v_notified_count);
end;
$$;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
