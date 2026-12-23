import "server-only";
import { cache } from "react";
import {
  calculatePairwiseDebtsMinor,
  getPersonalBalanceViews,
  type LedgerExpense,
  type LedgerSettlement,
  type LedgerSplit,
} from "@/lib/domain/balances";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface LiveProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export interface LiveGroupSummary {
  id: string;
  name: string;
  category: string;
  description: string | null;
  default_currency: string;
  created_by: string;
  created_at: string;
  role: "admin" | "member";
  memberCount: number;
  netMinor: number;
}

export interface LiveHangoutSummary {
  id: string;
  group_id: string;
  group_name: string;
  title: string;
  description: string | null;
  location: string | null;
  occurred_on: string;
  status: "open" | "settling" | "settled";
  participantCount: number;
  totalMinor: number;
}

export interface LiveNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  href: string | null;
  read_at: string | null;
  created_at: string;
}

export interface LiveActivityItem {
  id: string;
  group_id: string;
  group_name: string;
  entity_type: string;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface EnrichedDebt {
  groupId: string;
  groupName: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amountMinor: number;
}

export interface LiveSettlementItem {
  id: string;
  group_id: string;
  group_name: string;
  from_user_id: string;
  from_name: string;
  to_user_id: string;
  to_name: string;
  amount_lkr_minor: number;
  status: "pending" | "confirmed" | "rejected" | "cancelled" | "reversed";
  reference_note: string | null;
  created_at: string;
}

/**
 * Loads the authenticated user's complete live financial snapshot.
 * Explicitly selects ONLY permitted columns (NEVER `groups.invite_code`).
 * Gracefully returns empty arrays if Phase 3 tables are not yet migrated.
 */
export const loadUserLedgerSnapshot = cache(async function loadUserLedgerSnapshot(currentUserId: string) {
  const supabase = await createSupabaseServerClient();

  const { data: memberships } = await supabase
    .from("group_members")
    .select("group_id, role")
    .eq("user_id", currentUserId);

  const memberList = memberships ?? [];
  const groupIds = memberList.map((m) => m.group_id);

  if (groupIds.length === 0) {
    return {
      groups: [] as LiveGroupSummary[],
      hangouts: [] as LiveHangoutSummary[],
      activities: [] as LiveActivityItem[],
      debts: [] as EnrichedDebt[],
      iHaveToGive: [] as EnrichedDebt[],
      theyHaveToGiveMe: [] as EnrichedDebt[],
      totalToGiveMinor: 0,
      totalToReceiveMinor: 0,
      netMinor: 0,
      settlements: [] as LiveSettlementItem[],
      profileMap: new Map<string, LiveProfile>(),
      groupNameMap: new Map<string, string>(),
      groupMemberIdsMap: new Map<string, string[]>(),
    };
  }

  // Explicit column list — excludes `invite_code`
  const [groupsRes, allMembersRes, hangoutsRes, expensesRes, settlementsRes, activityRes] =
    await Promise.all([
      supabase
        .from("groups")
        .select("id, name, category, description, default_currency, created_by, created_at")
        .in("id", groupIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("group_members")
        .select("group_id, user_id, role")
        .in("group_id", groupIds),
      supabase
        .from("hangouts")
        .select("id, group_id, title, description, location, occurred_on, status")
        .in("group_id", groupIds)
        .order("occurred_on", { ascending: false })
        .limit(30),
      supabase
        .from("expenses")
        .select("id, group_id, hangout_id, paid_by, amount_lkr_minor, status")
        .in("group_id", groupIds),
      supabase
        .from("settlements")
        .select("id, group_id, from_user_id, to_user_id, amount_lkr_minor, status, reference_note, created_at")
        .in("group_id", groupIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("activity_logs")
        .select("id, group_id, entity_type, action, metadata, created_at")
        .in("group_id", groupIds)
        .order("created_at", { ascending: false })
        .limit(15),
    ]);

  const rawGroups = groupsRes.data ?? [];
  const rawAllMembers = allMembersRes.data ?? [];
  const rawHangouts = hangoutsRes.data ?? [];
  const rawExpenses = expensesRes.data ?? [];
  const rawSettlements = settlementsRes.data ?? [];
  const rawActivities = activityRes.data ?? [];

  const memberUserIds = [...new Set(rawAllMembers.map((m) => m.user_id))];
  const expenseIds = rawExpenses.map((e) => e.id);
  const hangoutIds = rawHangouts.map((h) => h.id);

  const [profilesRes, splitsRes, hpRes] = await Promise.all([
    memberUserIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, username, display_name, avatar_url")
          .in("id", memberUserIds)
      : Promise.resolve({ data: [] as LiveProfile[] }),
    expenseIds.length > 0
      ? supabase
          .from("expense_splits")
          .select("expense_id, user_id, share_lkr_minor")
          .in("expense_id", expenseIds)
      : Promise.resolve({ data: [] }),
    hangoutIds.length > 0
      ? supabase
          .from("hangout_participants")
          .select("hangout_id, user_id")
          .in("hangout_id", hangoutIds)
      : Promise.resolve({ data: [] }),
  ]);

  const profileMap = new Map<string, LiveProfile>();
  for (const p of profilesRes.data ?? []) {
    profileMap.set(p.id, p);
  }

  const groupNameMap = new Map<string, string>();
  for (const g of rawGroups) {
    groupNameMap.set(g.id, g.name);
  }

  const roleMap = new Map<string, "admin" | "member">();
  for (const m of memberList) {
    roleMap.set(m.group_id, m.role === "admin" ? "admin" : "member");
  }

  const ledgerExpenses: LedgerExpense[] = rawExpenses.map((e) => ({
    id: e.id,
    groupId: e.group_id,
    hangoutId: e.hangout_id,
    paidBy: e.paid_by,
    amountMinor: Number(e.amount_lkr_minor),
    status: e.status === "reversed" ? "reversed" : "active",
  }));

  const ledgerSplits: LedgerSplit[] = (splitsRes.data ?? []).map((s) => ({
    expenseId: s.expense_id,
    userId: s.user_id,
    shareMinor: Number(s.share_lkr_minor),
  }));

  const ledgerSettlements: LedgerSettlement[] = rawSettlements.map((s) => ({
    id: s.id,
    groupId: s.group_id,
    fromUserId: s.from_user_id,
    toUserId: s.to_user_id,
    amountMinor: Number(s.amount_lkr_minor),
    status: s.status as LedgerSettlement["status"],
  }));

  const pairwise = calculatePairwiseDebtsMinor(
    ledgerExpenses,
    ledgerSplits,
    ledgerSettlements,
  );
  const views = getPersonalBalanceViews(currentUserId, pairwise);

  const memberCounts = new Map<string, number>();
  const groupMemberIdsMap = new Map<string, string[]>();
  for (const m of rawAllMembers) {
    memberCounts.set(m.group_id, (memberCounts.get(m.group_id) ?? 0) + 1);
    const list = groupMemberIdsMap.get(m.group_id);
    if (list) list.push(m.user_id);
    else groupMemberIdsMap.set(m.group_id, [m.user_id]);
  }

  const groupNetMap = new Map<string, number>();
  for (const d of pairwise) {
    if (d.toUserId === currentUserId) {
      groupNetMap.set(d.groupId, (groupNetMap.get(d.groupId) ?? 0) + d.amountMinor);
    } else if (d.fromUserId === currentUserId) {
      groupNetMap.set(d.groupId, (groupNetMap.get(d.groupId) ?? 0) - d.amountMinor);
    }
  }

  const groups: LiveGroupSummary[] = rawGroups.map((g) => ({
    id: g.id,
    name: g.name,
    category: g.category,
    description: g.description,
    default_currency: g.default_currency,
    created_by: g.created_by,
    created_at: g.created_at,
    role: roleMap.get(g.id) ?? "member",
    memberCount: memberCounts.get(g.id) ?? 0,
    netMinor: groupNetMap.get(g.id) ?? 0,
  }));

  const hpCounts = new Map<string, number>();
  for (const hp of hpRes.data ?? []) {
    hpCounts.set(hp.hangout_id, (hpCounts.get(hp.hangout_id) ?? 0) + 1);
  }

  const hangoutTotals = new Map<string, number>();
  for (const e of ledgerExpenses) {
    if (e.hangoutId && e.status === "active") {
      hangoutTotals.set(
        e.hangoutId,
        (hangoutTotals.get(e.hangoutId) ?? 0) + e.amountMinor,
      );
    }
  }

  const hangouts: LiveHangoutSummary[] = rawHangouts.map((h) => ({
    id: h.id,
    group_id: h.group_id,
    group_name: groupNameMap.get(h.group_id) ?? "Group",
    title: h.title,
    description: h.description,
    location: h.location,
    occurred_on: h.occurred_on,
    status: h.status as LiveHangoutSummary["status"],
    participantCount: hpCounts.get(h.id) ?? 0,
    totalMinor: hangoutTotals.get(h.id) ?? 0,
  }));

  const nameOf = (uid: string) =>
    profileMap.get(uid)?.display_name ?? "Member";

  const enrich = (d: (typeof pairwise)[number]): EnrichedDebt => ({
    ...d,
    groupName: groupNameMap.get(d.groupId) ?? "Group",
    fromName: nameOf(d.fromUserId),
    toName: nameOf(d.toUserId),
  });

  const settlements: LiveSettlementItem[] = rawSettlements.map((s) => ({
    id: s.id,
    group_id: s.group_id,
    group_name: groupNameMap.get(s.group_id) ?? "Group",
    from_user_id: s.from_user_id,
    from_name: nameOf(s.from_user_id),
    to_user_id: s.to_user_id,
    to_name: nameOf(s.to_user_id),
    amount_lkr_minor: Number(s.amount_lkr_minor),
    status: s.status as LiveSettlementItem["status"],
    reference_note: s.reference_note,
    created_at: s.created_at,
  }));

  const activities: LiveActivityItem[] = rawActivities.map((a) => ({
    id: a.id,
    group_id: a.group_id,
    group_name: groupNameMap.get(a.group_id) ?? "Group",
    entity_type: a.entity_type,
    action: a.action,
    metadata: (a.metadata ?? {}) as Record<string, unknown>,
    created_at: a.created_at,
  }));

  return {
    groups,
    hangouts,
    activities,
    debts: pairwise.map(enrich),
    iHaveToGive: views.iHaveToGive.map(enrich),
    theyHaveToGiveMe: views.theyHaveToGiveMe.map(enrich),
    totalToGiveMinor: views.totalToGiveMinor,
    totalToReceiveMinor: views.totalToReceiveMinor,
    netMinor: views.netMinor,
    settlements,
    profileMap,
    groupNameMap,
    groupMemberIdsMap,
  };
});

export async function loadUserNotifications(userId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, message, href, read_at, created_at")
    .eq("recipient_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);

  const items = (data ?? []) as LiveNotification[];
  const unreadCount = items.filter((n) => !n.read_at).length;
  return { items, unreadCount };
}
