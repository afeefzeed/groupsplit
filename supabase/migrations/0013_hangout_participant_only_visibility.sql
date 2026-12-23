-- ===========================================================================
-- GroupSplit Migration 0013: Participant-Only Hangout History Visibility
-- ===========================================================================
-- In a 5-member group, if only 3 members join Hangout A and 2 join Hangout B,
-- members only see hangouts, expenses, splits, and hangout activity logs for
-- hangouts they actually PARTICIPATED in (or created).
--
-- Non-hangout group-level records (`hangout_id IS NULL`) remain visible to
-- group members as before.
-- ===========================================================================

-- 1. Hangouts: only participants (or creator) can view
drop policy if exists "hangouts_select_group_members" on public.hangouts;
create policy "hangouts_select_participants_only"
  on public.hangouts
  for select
  to authenticated
  using (
    public.is_hangout_participant(id)
    or created_by = auth.uid()
  );

-- 2. Hangout participants: only participants (or creator) can view
drop policy if exists "hangout_participants_select_group_members" on public.hangout_participants;
create policy "hangout_participants_select_participants_only"
  on public.hangout_participants
  for select
  to authenticated
  using (
    public.is_hangout_participant(hangout_id)
    or exists (
      select 1 from public.hangouts h
       where h.id = hangout_participants.hangout_id
         and h.created_by = auth.uid()
    )
  );

-- 3. Expenses: hangout expenses visible only to hangout participants (or creator)
drop policy if exists "expenses_select_group_members" on public.expenses;
create policy "expenses_select_participants_only"
  on public.expenses
  for select
  to authenticated
  using (
    (
      hangout_id is not null
      and (
        public.is_hangout_participant(hangout_id)
        or created_by = auth.uid()
        or paid_by = auth.uid()
      )
    )
    or (
      hangout_id is null
      and group_id is not null
      and public.is_group_member(group_id)
    )
  );

-- 4. Expense splits: same participant-only rule via parent expense
drop policy if exists "expense_splits_select_group_members" on public.expense_splits;
create policy "expense_splits_select_participants_only"
  on public.expense_splits
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.expenses e
       where e.id = expense_splits.expense_id
         and (
           (
             e.hangout_id is not null
             and (
               public.is_hangout_participant(e.hangout_id)
               or e.created_by = auth.uid()
               or e.paid_by = auth.uid()
             )
           )
           or (
             e.hangout_id is null
             and e.group_id is not null
             and public.is_group_member(e.group_id)
           )
         )
    )
  );

-- 5. Activity logs: hangout activity visible only to hangout participants
drop policy if exists "activity_logs_select_group_members" on public.activity_logs;
create policy "activity_logs_select_participants_only"
  on public.activity_logs
  for select
  to authenticated
  using (
    (
      hangout_id is not null
      and public.is_hangout_participant(hangout_id)
    )
    or (
      hangout_id is null
      and group_id is not null
      and public.is_group_member(group_id)
    )
  );
