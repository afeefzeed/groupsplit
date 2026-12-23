-- ===========================================================================
-- GroupSplit Migration 0004: Safe Account Deletion & Member Notifications
-- ===========================================================================
-- Rules enforced atomically inside PostgreSQL:
--   1. Caller must confirm with exact string 'DELETE'.
--   2. Caller cannot be the sole admin of any group with 2+ members.
--   3. Caller cannot have any pending (unconfirmed) settlement claims.
--   4. Caller's net balance across ALL groups (active expenses, splits, and
--      confirmed settlements) must be exactly LKR 0.00 (0 cents) with every
--      group counterparty.
--   5. Every other member of the caller's groups receives an in-app
--      'account_deleted' notification.
--   6. Audit log entries are recorded in `public.activity_logs`.
--   7. Immutable financial records remain intact by anonymizing the profile
--      and setting `deleted_at = now()`, while deleting `public.credentials`
--      and removing non-solo group memberships.
-- ===========================================================================

-- 1. Soft-deletion timestamp on profiles (preserves FK integrity for ledgers)
alter table public.profiles
  add column if not exists deleted_at timestamptz;

-- 2. Extend notifications.type check constraint to allow 'account_deleted'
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
      'account_deleted'
    )
  );

-- 3. Transactional SECURITY DEFINER RPC for self-service account deletion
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

  -- Lock caller's profile row to prevent concurrent deletion races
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

  -- Guard 2: Block if any pending (unconfirmed) settlement claims involve the user
  select count(*)
    into v_pending_count
    from public.settlements
   where status = 'pending'
     and (from_user_id = v_user_id or to_user_id = v_user_id);

  if v_pending_count > 0 then
    raise exception 'PENDING_SETTLEMENTS: Confirm, reject, or cancel all pending payment claims before deleting your account.'
      using errcode = '22023';
  end if;

  -- Guard 3: Verify exact zero net balance per group (paid - splits + confirmed settlements)
  with my_groups as (
    select group_id from public.group_members where user_id = v_user_id
  ),
  group_paid as (
    select e.group_id, coalesce(sum(e.amount_lkr_minor), 0)::bigint as total
      from public.expenses e
      join my_groups mg on mg.group_id = e.group_id
     where e.status = 'active'
       and e.paid_by = v_user_id
     group by e.group_id
  ),
  group_owed as (
    select e.group_id, coalesce(sum(es.share_lkr_minor), 0)::bigint as total
      from public.expense_splits es
      join public.expenses e on e.id = es.expense_id
      join my_groups mg on mg.group_id = e.group_id
     where e.status = 'active'
       and es.user_id = v_user_id
     group by e.group_id
  ),
  group_settled_out as (
    select s.group_id, coalesce(sum(s.amount_lkr_minor), 0)::bigint as total
      from public.settlements s
      join my_groups mg on mg.group_id = s.group_id
     where s.status = 'confirmed'
       and s.from_user_id = v_user_id
     group by s.group_id
  ),
  group_settled_in as (
    select s.group_id, coalesce(sum(s.amount_lkr_minor), 0)::bigint as total
      from public.settlements s
      join my_groups mg on mg.group_id = s.group_id
     where s.status = 'confirmed'
       and s.to_user_id = v_user_id
     group by s.group_id
  ),
  group_net as (
    select
      mg.group_id,
      coalesce(gp.total, 0)
        - coalesce(go.total, 0)
        + coalesce(gso.total, 0)
        - coalesce(gsi.total, 0) as net_minor
    from my_groups mg
    left join group_paid gp on gp.group_id = mg.group_id
    left join group_owed go on go.group_id = mg.group_id
    left join group_settled_out gso on gso.group_id = mg.group_id
    left join group_settled_in gsi on gsi.group_id = mg.group_id
  )
  select count(*)
    into v_unsettled_group_count
    from group_net
   where net_minor <> 0;

  if v_unsettled_group_count > 0 then
    raise exception 'UNSETTLED_BALANCES: Settle all balances to LKR 0.00 across every group before deleting your account.'
      using errcode = '22023';
  end if;

  -- Step 4: Notify every other member across all groups the user belongs to
  for v_group in
    select g.id as group_id, g.name as group_name,
           (select count(*) from public.group_members m where m.group_id = g.id) as member_count,
           gm.role as my_role
      from public.group_members gm
      join public.groups g on g.id = gm.group_id
     where gm.user_id = v_user_id
  loop
    insert into public.notifications (
      recipient_user_id,
      group_id,
      type,
      title,
      message,
      href
    )
    select
      m.user_id,
      v_group.group_id,
      'account_deleted',
      'Member deleted their account',
      format(
        '%s (@%s) settled all balances and deleted their GroupSplit account.',
        v_display_name,
        v_username
      ),
      format('/groups/%s', v_group.group_id)
    from public.group_members m
    where m.group_id = v_group.group_id
      and m.user_id <> v_user_id;

    get diagnostics v_step_count = row_count;
    v_notified_count := v_notified_count + v_step_count;

    insert into public.activity_logs (
      group_id,
      actor_user_id,
      entity_type,
      entity_id,
      action,
      metadata
    ) values (
      v_group.group_id,
      v_user_id,
      'group',
      v_group.group_id,
      'member_account_deleted',
      jsonb_build_object(
        'username', v_username,
        'display_name', v_display_name
      )
    );

    -- Remove caller from membership unless they are the sole member of a 1-person group
    -- (keeps `trg_prevent_last_admin_loss` intact without disabling safety triggers).
    if v_group.member_count > 1 then
      delete from public.group_members
       where group_id = v_group.group_id
         and user_id = v_user_id;
    end if;
  end loop;

  -- Step 5: Remove PIN credentials so PIN sign-in is permanently disabled
  delete from public.credentials
   where user_id = v_user_id;

  -- Step 6: Anonymize profile while preserving UUID for immutable financial audit trail
  update public.profiles
     set display_name = 'Deleted Member',
         avatar_url = null,
         deleted_at = now(),
         updated_at = now()
   where id = v_user_id;

  return jsonb_build_object(
    'deleted', true,
    'notified_members', v_notified_count
  );
end;
$$;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
