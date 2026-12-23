/**
 * Supabase PostgreSQL schema types for GroupSplit.
 *
 * Mirrors the Phase 2 migration (`supabase/migrations/0001_phase2_auth_groups.sql`)
 * and the planned 12-table model documented in `docs/architecture.md`.
 *
 * Consistently uses `profiles` (linked 1:1 to `auth.users.id`).
 */

export interface ProfileRow {
  id: string; // references auth.users.id
  username: string; // unique lowercase, immutable
  display_name: string;
  avatar_url: string | null;
  default_currency: "LKR";
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type FriendshipStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "cancelled"
  | "removed";

/**
 * Canonical friendship record (`user_low_id < user_high_id`).
 * Removals transition status to `removed` instead of deleting history.
 */
export interface FriendshipRow {
  id: string;
  user_low_id: string; // profiles.id
  user_high_id: string; // profiles.id
  requested_by: string; // profiles.id
  status: FriendshipStatus;
  responded_at: string | null;
  removed_by: string | null; // profiles.id
  removed_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Isolated server-only credentials table (deny-all for anon/authenticated).
 * Members choose their own PIN during registration; admins never assign PINs.
 */
export interface CredentialRow {
  user_id: string; // profiles.id
  pin_hash: string; // salted scrypt hash
  failed_attempts: number;
  locked_until: string | null;
  pin_updated_at: string;
  created_at: string;
  updated_at: string;
}

/**
 * Member-readable columns of `public.groups`.
 * `invite_code` is intentionally EXCLUDED from authenticated SELECT grants;
 * admins retrieve or rotate it solely via `get_group_invite_code()` /
 * `rotate_group_invite_code()`.
 */
export interface GroupRow {
  id: string;
  name: string;
  category: string;
  description: string | null;
  default_currency: "LKR";
  created_by: string; // profiles.id
  created_at: string;
  updated_at: string;
}

/**
 * Admin-only result shape returned by `create_group()` and
 * `get_group_invite_code()` / `rotate_group_invite_code()`.
 */
export interface GroupInviteCodeResult {
  group_id: string;
  invite_code: string; // CSPRNG 8–12 chars; NOT an auth credential
}

export interface GroupMemberRow {
  id: string;
  group_id: string; // groups.id
  user_id: string; // profiles.id
  role: "admin" | "member";
  joined_at: string;
}

// --- Planned Phase 3+ tables (not created in migration 0001) ---

export interface HangoutRow {
  id: string;
  group_id: string | null; // groups.id when hangout_type = 'group'; null for 'friends'
  hangout_type: "group" | "friends";
  title: string;
  location: string | null;
  occurred_on: string; // YYYY-MM-DD
  status: "open" | "settling" | "settled";
  created_by: string; // profiles.id
  created_at: string;
}

export interface HangoutParticipantRow {
  id: string;
  hangout_id: string; // hangouts.id
  user_id: string; // profiles.id
  added_at: string;
}

export interface ExpenseRow {
  id: string;
  group_id: string | null; // groups.id for group expenses; null for friends-only hangouts
  hangout_id: string | null; // hangouts.id
  title: string;
  amount_lkr_minor: number; // integer cents to prevent floating-point drift
  paid_by: string; // profiles.id
  split_method: "equal" | "exact" | "percentage" | "shares";
  incurred_on: string; // YYYY-MM-DD
  notes: string | null;
  created_at: string;
}

export interface ExpenseSplitRow {
  id: string;
  expense_id: string; // expenses.id
  user_id: string; // profiles.id
  share_lkr_minor: number;
  created_at: string;
}

export interface SettlementRow {
  id: string;
  group_id: string | null; // groups.id for group settlements; null for friends-only hangouts
  hangout_id: string | null; // hangouts.id
  from_user_id: string; // debtor (profiles.id)
  to_user_id: string; // creditor (profiles.id)
  amount_lkr_minor: number; // 0 < amount <= outstanding debt
  status: "pending" | "confirmed" | "rejected" | "cancelled" | "reversed";
  reference_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonalLoanRow {
  id: string;
  lender_user_id: string; // profiles.id
  borrower_user_id: string; // profiles.id
  created_by: string; // profiles.id
  principal_lkr_minor: number;
  description: string;
  notes: string | null;
  loan_date: string; // YYYY-MM-DD
  status:
    | "pending_acknowledgement"
    | "acknowledged"
    | "disputed"
    | "repaid"
    | "cancelled";
  acknowledged_at: string | null;
  disputed_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoanRepaymentRow {
  id: string;
  loan_id: string; // personal_loans.id
  borrower_user_id: string; // profiles.id
  lender_user_id: string; // profiles.id
  amount_lkr_minor: number;
  status: "pending" | "confirmed" | "rejected" | "cancelled";
  reference_note: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SettlementEventRow {
  id: string;
  settlement_id: string; // settlements.id
  actor_user_id: string; // profiles.id
  event_type:
    | "payment_claimed"
    | "payment_confirmed"
    | "payment_rejected"
    | "payment_cancelled"
    | "payment_reversed";
  note: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  recipient_user_id: string; // profiles.id
  group_id: string | null; // groups.id
  settlement_id: string | null; // settlements.id
  type:
    | "payment_requested"
    | "payment_confirmed"
    | "payment_rejected"
    | "payment_cancelled"
    | "settlement_updated";
  message: string;
  read_at: string | null;
  created_at: string;
}

export interface ActivityLogRow {
  id: string;
  group_id: string; // groups.id
  actor_user_id: string; // profiles.id
  entity_type: "group" | "hangout" | "expense" | "settlement";
  entity_id: string;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
}
