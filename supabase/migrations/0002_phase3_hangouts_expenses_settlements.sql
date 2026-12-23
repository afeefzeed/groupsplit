-- GroupSplit Phase 3+ Migration (Local — NOT applied to remote Supabase)
-- Tables:
--   hangouts, hangout_participants, expenses, expense_splits,
--   settlements, settlement_events, notifications, activity_logs
-- Security:
--   - Strict RLS on all tables
--   - Integer minor units (bigint cents) for all monetary amounts
--   - Deterministic remainder allocation inside create_expense() RPC
--   - Pending/rejected payment claims never reduce balances
--   - Only creditor (to_user_id) can confirm/reject payment claims
--   - Row-level FOR UPDATE locking prevents duplicate/concurrent confirmations

-- ---------------------------------------------------------------------------
-- 1. Hangouts (each hangout belongs to one group; explicit participants only)
-- ---------------------------------------------------------------------------
create table if not exists public.hangouts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  title text not null,
  description text,
  location text,
  occurred_on date not null default current_date,
  status text not null default 'open',
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint hangouts_title_length check (char_length(trim(title)) between 2 and 100),
  constraint hangouts_status_valid check (status in ('open', 'settling', 'settled'))
);

create index if not exists hangouts_group_id_date_idx
  on public.hangouts (group_id, occurred_on desc);

drop trigger if exists trg_hangouts_updated_at on public.hangouts;
create trigger trg_hangouts_updated_at
  before update on public.hangouts
  for each row execute function public.set_updated_at();

create table if not exists public.hangout_participants (
  id uuid primary key default gen_random_uuid(),
  hangout_id uuid not null references public.hangouts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),

  constraint hangout_participants_unique unique (hangout_id, user_id)
);

create index if not exists hangout_participants_user_id_idx
  on public.hangout_participants (user_id);

-- ---------------------------------------------------------------------------
-- 2. Expenses & Splits (exact integer minor units: 1 LKR = 100 cents)
-- ---------------------------------------------------------------------------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  hangout_id uuid references public.hangouts (id) on delete restrict,
  title text not null,
  description text,
  amount_lkr_minor bigint not null,
  paid_by uuid not null references public.profiles (id) on delete restrict,
  created_by uuid not null references public.profiles (id) on delete restrict,
  split_method text not null default 'equal',
  incurred_on date not null default current_date,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint expenses_title_length check (char_length(trim(title)) between 2 and 120),
  constraint expenses_amount_positive check (amount_lkr_minor > 0),
  constraint expenses_split_method_valid check (split_method in ('equal', 'exact', 'percentage', 'shares')),
  constraint expenses_status_valid check (status in ('active', 'reversed'))
);

create index if not exists expenses_group_date_idx
  on public.expenses (group_id, incurred_on desc);
create index if not exists expenses_hangout_idx
  on public.expenses (hangout_id);
create index if not exists expenses_paid_by_idx
  on public.expenses (paid_by);

drop trigger if exists trg_expenses_updated_at on public.expenses;
create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  share_lkr_minor bigint not null,
  created_at timestamptz not null default now(),

  constraint expense_splits_share_non_negative check (share_lkr_minor >= 0),
  constraint expense_splits_unique unique (expense_id, user_id)
);

create index if not exists expense_splits_user_id_idx
  on public.expense_splits (user_id);

-- ---------------------------------------------------------------------------
-- 3. Settlements (payment claims & confirmations — NO money movement)
-- ---------------------------------------------------------------------------
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete restrict,
  hangout_id uuid references public.hangouts (id) on delete restrict,
  from_user_id uuid not null references public.profiles (id) on delete restrict,
  to_user_id uuid not null references public.profiles (id) on delete restrict,
  amount_lkr_minor bigint not null,
  status text not null default 'pending',
  reference_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint settlements_amount_positive check (amount_lkr_minor > 0),
  constraint settlements_distinct_parties check (from_user_id <> to_user_id),
  constraint settlements_status_valid check (
    status in ('pending', 'confirmed', 'rejected', 'cancelled', 'reversed')
  )
);

create index if not exists settlements_group_status_idx
  on public.settlements (group_id, status);
create index if not exists settlements_to_user_status_idx
  on public.settlements (to_user_id, status);
create index if not exists settlements_from_user_status_idx
  on public.settlements (from_user_id, status);

drop trigger if exists trg_settlements_updated_at on public.settlements;
create trigger trg_settlements_updated_at
  before update on public.settlements
  for each row execute function public.set_updated_at();

create table if not exists public.settlement_events (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.settlements (id) on delete restrict,
  actor_user_id uuid not null references public.profiles (id) on delete restrict,
  event_type text not null,
  note text,
  created_at timestamptz not null default now(),

  constraint settlement_events_type_valid check (
    event_type in (
      'payment_claimed',
      'payment_confirmed',
      'payment_rejected',
      'payment_cancelled',
      'payment_reversed'
    )
  )
);

create index if not exists settlement_events_settlement_idx
  on public.settlement_events (settlement_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Notifications & Immutable Activity Logs
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  hangout_id uuid references public.hangouts (id) on delete cascade,
  settlement_id uuid references public.settlements (id) on delete cascade,
  type text not null,
  title text not null,
  message text not null,
  href text,
  read_at timestamptz,
  created_at timestamptz not null default now(),

  constraint notifications_type_valid check (
    type in (
      'added_to_group',
      'joined_group',
      'new_hangout',
      'new_expense',
      'payment_requested',
      'payment_confirmed',
      'payment_rejected',
      'payment_cancelled',
      'settlement_completed'
    )
  )
);

create index if not exists notifications_recipient_read_idx
  on public.notifications (recipient_user_id, read_at, created_at desc);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  actor_user_id uuid not null references public.profiles (id) on delete restrict,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint activity_logs_entity_type_valid check (
    entity_type in ('group', 'hangout', 'expense', 'settlement')
  )
);

create index if not exists activity_logs_group_created_idx
  on public.activity_logs (group_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.hangouts enable row level security;
alter table public.hangout_participants enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;
alter table public.settlement_events enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;

-- Lock down direct mutations on financial/audit tables; use transactional RPCs
revoke all on table public.hangouts, public.hangout_participants,
  public.expenses, public.expense_splits,
  public.settlements, public.settlement_events,
  public.notifications, public.activity_logs from anon;

revoke insert, update, delete on table public.hangouts, public.hangout_participants,
  public.expenses, public.expense_splits,
  public.settlements, public.settlement_events,
  public.activity_logs from authenticated;

grant select on table public.hangouts, public.hangout_participants,
  public.expenses, public.expense_splits,
  public.settlements, public.settlement_events,
  public.activity_logs to authenticated;

revoke insert, delete on table public.notifications from authenticated;
grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

create policy "hangouts_select_group_members" on public.hangouts
  for select to authenticated using (public.is_group_member(group_id));

create policy "hangout_participants_select_group_members" on public.hangout_participants
  for select to authenticated using (
    exists (
      select 1 from public.hangouts h
      where h.id = hangout_participants.hangout_id
        and public.is_group_member(h.group_id)
    )
  );

create policy "expenses_select_group_members" on public.expenses
  for select to authenticated using (public.is_group_member(group_id));

create policy "expense_splits_select_group_members" on public.expense_splits
  for select to authenticated using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_splits.expense_id
        and public.is_group_member(e.group_id)
    )
  );

create policy "settlements_select_parties_or_admin" on public.settlements
  for select to authenticated using (
    from_user_id = auth.uid()
    or to_user_id = auth.uid()
    or public.is_group_admin(group_id)
  );

create policy "settlement_events_select_parties_or_admin" on public.settlement_events
  for select to authenticated using (
    exists (
      select 1 from public.settlements s
      where s.id = settlement_events.settlement_id
        and (
          s.from_user_id = auth.uid()
          or s.to_user_id = auth.uid()
          or public.is_group_admin(s.group_id)
        )
    )
  );

create policy "notifications_select_recipient" on public.notifications
  for select to authenticated using (recipient_user_id = auth.uid());

create policy "notifications_update_recipient_read" on public.notifications
  for update to authenticated
  using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());

create policy "activity_logs_select_group_members" on public.activity_logs
  for select to authenticated using (public.is_group_member(group_id));

-- ---------------------------------------------------------------------------
-- 6. Transactional RPCs
-- ---------------------------------------------------------------------------

-- Create hangout with explicit selected participants ONLY
create or replace function public.create_hangout(
  p_group_id uuid,
  p_title text,
  p_description text default null,
  p_occurred_on date default current_date,
  p_location text default null,
  p_participant_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_title text := trim(coalesce(p_title, ''));
  v_hangout_id uuid;
  v_pid uuid;
  v_unique_pids uuid[];
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_group_member(p_group_id) then
    raise exception 'You are not a member of this group';
  end if;
  if char_length(v_clean_title) < 2 or char_length(v_clean_title) > 100 then
    raise exception 'Hangout title must be 2 to 100 characters';
  end if;

  select array_agg(distinct uid)
    into v_unique_pids
  from unnest(coalesce(p_participant_ids, '{}')) as uid;

  if v_unique_pids is null or array_length(v_unique_pids, 1) < 1 then
    raise exception 'Select at least one participant for this hangout';
  end if;

  -- Every selected participant MUST belong to the group
  if exists (
    select 1
    from unnest(v_unique_pids) as uid
    where not exists (
      select 1 from public.group_members gm
      where gm.group_id = p_group_id and gm.user_id = uid
    )
  ) then
    raise exception 'All hangout participants must be members of this group';
  end if;

  insert into public.hangouts (group_id, title, description, location, occurred_on, created_by)
  values (
    p_group_id,
    v_clean_title,
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_location, '')), ''),
    coalesce(p_occurred_on, current_date),
    v_user_id
  )
  returning id into v_hangout_id;

  foreach v_pid in array v_unique_pids loop
    insert into public.hangout_participants (hangout_id, user_id)
    values (v_hangout_id, v_pid);

    if v_pid <> v_user_id then
      insert into public.notifications (recipient_user_id, group_id, hangout_id, type, title, message, href)
      values (
        v_pid,
        p_group_id,
        v_hangout_id,
        'new_hangout',
        'Added to hangout',
        format('You were added to "%s".', v_clean_title),
        format('/hangouts/%s', v_hangout_id)
      );
    end if;
  end loop;

  insert into public.activity_logs (group_id, actor_user_id, entity_type, entity_id, action, metadata)
  values (
    p_group_id,
    v_user_id,
    'hangout',
    v_hangout_id,
    'hangout_created',
    jsonb_build_object('title', v_clean_title, 'participant_count', array_length(v_unique_pids, 1))
  );

  return v_hangout_id;
end;
$$;

revoke all on function public.create_hangout(uuid, text, text, date, text, uuid[]) from public, anon;
grant execute on function public.create_hangout(uuid, text, text, date, text, uuid[]) to authenticated;

-- Create expense with exact integer minor-unit equal splitting & deterministic remainder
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
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group_id uuid;
  v_clean_title text := trim(coalesce(p_title, ''));
  v_expense_id uuid;
  v_sorted_pids uuid[];
  v_count integer;
  v_base_share bigint;
  v_remainder bigint;
  v_idx integer;
  v_share bigint;
  v_pid uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select h.group_id into v_group_id
  from public.hangouts h
  where h.id = p_hangout_id;

  if v_group_id is null then
    raise exception 'Hangout not found';
  end if;
  if not public.is_group_member(v_group_id) then
    raise exception 'You are not a member of this group';
  end if;
  if char_length(v_clean_title) < 2 or char_length(v_clean_title) > 120 then
    raise exception 'Expense title must be 2 to 120 characters';
  end if;
  if p_amount_lkr_minor is null or p_amount_lkr_minor <= 0 then
    raise exception 'Expense amount must be positive';
  end if;

  -- Payer must belong to the group
  if not exists (
    select 1 from public.group_members gm
    where gm.group_id = v_group_id and gm.user_id = p_paid_by
  ) then
    raise exception 'Payer must be a member of this group';
  end if;

  -- Deduplicate and sort deterministically so remainder allocation is reproducible
  select array_agg(distinct uid order by uid)
    into v_sorted_pids
  from unnest(coalesce(p_participant_ids, '{}')) as uid;

  if v_sorted_pids is null or array_length(v_sorted_pids, 1) < 1 then
    raise exception 'Select at least one participant to share this expense';
  end if;

  -- Every sharing participant MUST be an active participant of the hangout
  if exists (
    select 1
    from unnest(v_sorted_pids) as uid
    where not exists (
      select 1 from public.hangout_participants hp
      where hp.hangout_id = p_hangout_id and hp.user_id = uid
    )
  ) then
    raise exception 'All expense participants must belong to this hangout';
  end if;

  v_count := array_length(v_sorted_pids, 1);
  v_base_share := p_amount_lkr_minor / v_count;
  v_remainder := p_amount_lkr_minor % v_count;

  insert into public.expenses (
    group_id, hangout_id, title, description,
    amount_lkr_minor, paid_by, created_by, split_method, incurred_on
  )
  values (
    v_group_id, p_hangout_id, v_clean_title, nullif(trim(coalesce(p_description, '')), ''),
    p_amount_lkr_minor, p_paid_by, v_user_id, 'equal', coalesce(p_incurred_on, current_date)
  )
  returning id into v_expense_id;

  for v_idx in 1..v_count loop
    v_pid := v_sorted_pids[v_idx];
    v_share := v_base_share + case when v_idx <= v_remainder then 1 else 0 end;

    insert into public.expense_splits (expense_id, user_id, share_lkr_minor)
    values (v_expense_id, v_pid, v_share);

    if v_pid <> v_user_id then
      insert into public.notifications (recipient_user_id, group_id, hangout_id, type, title, message, href)
      values (
        v_pid,
        v_group_id,
        p_hangout_id,
        'new_expense',
        'New shared expense',
        format('"%s" was added. Your share: LKR %s.', v_clean_title, to_char(v_share::numeric / 100.0, 'FM999,999,990.00')),
        format('/hangouts/%s', p_hangout_id)
      );
    end if;
  end loop;

  insert into public.activity_logs (group_id, actor_user_id, entity_type, entity_id, action, metadata)
  values (
    v_group_id,
    v_user_id,
    'expense',
    v_expense_id,
    'expense_created',
    jsonb_build_object('title', v_clean_title, 'amount_lkr_minor', p_amount_lkr_minor, 'hangout_id', p_hangout_id)
  );

  return v_expense_id;
end;
$$;

revoke all on function public.create_expense(uuid, text, bigint, uuid, date, text, uuid[]) from public, anon;
grant execute on function public.create_expense(uuid, text, bigint, uuid, date, text, uuid[]) to authenticated;

-- Helper: compute current confirmed pairwise debt (debtor -> creditor) in one group
create or replace function public.get_pairwise_outstanding_minor(
  p_group_id uuid,
  p_from_user_id uuid,
  p_to_user_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  with owed as (
    select coalesce(sum(es.share_lkr_minor), 0)::bigint as amt
    from public.expense_splits es
    join public.expenses e on e.id = es.expense_id
    where e.group_id = p_group_id
      and e.status = 'active'
      and e.paid_by = p_to_user_id
      and es.user_id = p_from_user_id
  ),
  reverse_owed as (
    select coalesce(sum(es.share_lkr_minor), 0)::bigint as amt
    from public.expense_splits es
    join public.expenses e on e.id = es.expense_id
    where e.group_id = p_group_id
      and e.status = 'active'
      and e.paid_by = p_from_user_id
      and es.user_id = p_to_user_id
  ),
  confirmed_paid as (
    select coalesce(sum(s.amount_lkr_minor), 0)::bigint as amt
    from public.settlements s
    where s.group_id = p_group_id
      and s.status = 'confirmed'
      and s.from_user_id = p_from_user_id
      and s.to_user_id = p_to_user_id
  ),
  confirmed_received as (
    select coalesce(sum(s.amount_lkr_minor), 0)::bigint as amt
    from public.settlements s
    where s.group_id = p_group_id
      and s.status = 'confirmed'
      and s.from_user_id = p_to_user_id
      and s.to_user_id = p_from_user_id
  )
  select greatest(
    0::bigint,
    (select amt from owed) - (select amt from reverse_owed)
    - (select amt from confirmed_paid) + (select amt from confirmed_received)
  );
$$;

revoke all on function public.get_pairwise_outstanding_minor(uuid, uuid, uuid) from public, anon;
grant execute on function public.get_pairwise_outstanding_minor(uuid, uuid, uuid) to authenticated;

-- Debtor submits a pending payment claim (partial payments allowed; never reduces balance)
create or replace function public.claim_payment(
  p_group_id uuid,
  p_to_user_id uuid,
  p_amount_lkr_minor bigint,
  p_hangout_id uuid default null,
  p_reference_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debtor_id uuid := auth.uid();
  v_outstanding bigint;
  v_settlement_id uuid;
  v_debtor_name text;
begin
  if v_debtor_id is null then
    raise exception 'Authentication required';
  end if;
  if v_debtor_id = p_to_user_id then
    raise exception 'Cannot claim a payment to yourself';
  end if;
  if p_amount_lkr_minor is null or p_amount_lkr_minor <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;
  if not public.is_group_member(p_group_id) then
    raise exception 'You are not a member of this group';
  end if;

  -- Lock group row to serialize concurrent claims against same debt
  perform 1 from public.groups where id = p_group_id for update;

  v_outstanding := public.get_pairwise_outstanding_minor(p_group_id, v_debtor_id, p_to_user_id);
  if p_amount_lkr_minor > v_outstanding then
    raise exception 'Payment amount cannot exceed your outstanding balance';
  end if;

  insert into public.settlements (
    group_id, hangout_id, from_user_id, to_user_id,
    amount_lkr_minor, status, reference_note
  )
  values (
    p_group_id, p_hangout_id, v_debtor_id, p_to_user_id,
    p_amount_lkr_minor, 'pending', nullif(trim(coalesce(p_reference_note, '')), '')
  )
  returning id into v_settlement_id;

  insert into public.settlement_events (settlement_id, actor_user_id, event_type, note)
  values (v_settlement_id, v_debtor_id, 'payment_claimed', nullif(trim(coalesce(p_reference_note, '')), ''));

  select display_name into v_debtor_name from public.profiles where id = v_debtor_id;

  insert into public.notifications (recipient_user_id, group_id, hangout_id, settlement_id, type, title, message, href)
  values (
    p_to_user_id,
    p_group_id,
    p_hangout_id,
    v_settlement_id,
    'payment_requested',
    'Payment claim received',
    format('%s says they paid you LKR %s.', coalesce(v_debtor_name, 'A member'), to_char(p_amount_lkr_minor::numeric / 100.0, 'FM999,999,990.00')),
    '/settlements'
  );

  insert into public.activity_logs (group_id, actor_user_id, entity_type, entity_id, action, metadata)
  values (
    p_group_id, v_debtor_id, 'settlement', v_settlement_id, 'payment_claimed',
    jsonb_build_object('to_user_id', p_to_user_id, 'amount_lkr_minor', p_amount_lkr_minor)
  );

  return v_settlement_id;
end;
$$;

revoke all on function public.claim_payment(uuid, uuid, bigint, uuid, text) from public, anon;
grant execute on function public.claim_payment(uuid, uuid, bigint, uuid, text) to authenticated;

-- Creditor ONLY confirms or rejects a pending claim (prevents duplicates & race conditions)
create or replace function public.respond_to_payment_claim(
  p_settlement_id uuid,
  p_decision text,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_settlement public.settlements%rowtype;
  v_outstanding bigint;
  v_creditor_name text;
begin
  if v_actor_id is null then
    raise exception 'Authentication required';
  end if;
  if p_decision not in ('confirmed', 'rejected') then
    raise exception 'Decision must be confirmed or rejected';
  end if;

  select * into v_settlement
  from public.settlements
  where id = p_settlement_id
  for update;

  if not found then
    raise exception 'Payment claim not found';
  end if;

  if v_settlement.to_user_id <> v_actor_id then
    raise exception 'Only the creditor can confirm or reject this payment';
  end if;

  if v_settlement.status <> 'pending' then
    raise exception 'This payment claim has already been processed';
  end if;

  if p_decision = 'confirmed' then
    perform 1 from public.groups where id = v_settlement.group_id for update;
    v_outstanding := public.get_pairwise_outstanding_minor(
      v_settlement.group_id,
      v_settlement.from_user_id,
      v_settlement.to_user_id
    );
    if v_settlement.amount_lkr_minor > v_outstanding then
      raise exception 'Confirmed amount would exceed remaining outstanding balance';
    end if;
  end if;

  update public.settlements
  set status = p_decision
  where id = p_settlement_id;

  insert into public.settlement_events (settlement_id, actor_user_id, event_type, note)
  values (
    p_settlement_id,
    v_actor_id,
    case when p_decision = 'confirmed' then 'payment_confirmed' else 'payment_rejected' end,
    nullif(trim(coalesce(p_note, '')), '')
  );

  select display_name into v_creditor_name from public.profiles where id = v_actor_id;

  insert into public.notifications (recipient_user_id, group_id, hangout_id, settlement_id, type, title, message, href)
  values (
    v_settlement.from_user_id,
    v_settlement.group_id,
    v_settlement.hangout_id,
    p_settlement_id,
    case when p_decision = 'confirmed' then 'payment_confirmed' else 'payment_rejected' end,
    case when p_decision = 'confirmed' then 'Payment confirmed' else 'Payment rejected' end,
    format(
      '%s %s your payment of LKR %s.',
      coalesce(v_creditor_name, 'Your friend'),
      case when p_decision = 'confirmed' then 'confirmed receiving' else 'rejected' end,
      to_char(v_settlement.amount_lkr_minor::numeric / 100.0, 'FM999,999,990.00')
    ),
    '/settlements'
  );

  insert into public.activity_logs (group_id, actor_user_id, entity_type, entity_id, action, metadata)
  values (
    v_settlement.group_id, v_actor_id, 'settlement', p_settlement_id,
    case when p_decision = 'confirmed' then 'payment_confirmed' else 'payment_rejected' end,
    jsonb_build_object('amount_lkr_minor', v_settlement.amount_lkr_minor)
  );

  return p_decision;
end;
$$;

revoke all on function public.respond_to_payment_claim(uuid, text, text) from public, anon;
grant execute on function public.respond_to_payment_claim(uuid, text, text) to authenticated;

-- Debtor cancels their own pending payment claim
create or replace function public.cancel_payment_claim(p_settlement_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_settlement public.settlements%rowtype;
begin
  if v_actor_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_settlement
  from public.settlements
  where id = p_settlement_id
  for update;

  if not found then
    raise exception 'Payment claim not found';
  end if;
  if v_settlement.from_user_id <> v_actor_id then
    raise exception 'Only the sender can cancel this payment claim';
  end if;
  if v_settlement.status <> 'pending' then
    raise exception 'Only pending payment claims can be cancelled';
  end if;

  update public.settlements
  set status = 'cancelled'
  where id = p_settlement_id;

  insert into public.settlement_events (settlement_id, actor_user_id, event_type)
  values (p_settlement_id, v_actor_id, 'payment_cancelled');

  insert into public.notifications (recipient_user_id, group_id, settlement_id, type, title, message, href)
  values (
    v_settlement.to_user_id,
    v_settlement.group_id,
    p_settlement_id,
    'payment_cancelled',
    'Payment claim cancelled',
    'A pending payment claim was cancelled by the sender.',
    '/settlements'
  );
end;
$$;

revoke all on function public.cancel_payment_claim(uuid) from public, anon;
grant execute on function public.cancel_payment_claim(uuid) to authenticated;
