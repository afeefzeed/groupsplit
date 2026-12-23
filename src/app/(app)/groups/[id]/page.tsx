import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Receipt, Settings, Users } from "lucide-react";
import { z } from "zod";
import {
  AddFriendToGroupCard,
  type AddableFriendOption,
} from "@/components/groups/add-friend-to-group-card";
import { LeaveGroupButton } from "@/components/groups/group-lifecycle-actions";
import { CreateHangoutSheetButton } from "@/components/hangouts/create-hangout-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { formatLKRMinor } from "@/lib/domain/money";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Group Details",
};

export default async function GroupDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const member = await requireAuthenticatedMember(`/login?next=/groups/${id}`);
  const supabase = await createSupabaseServerClient();

  // Explicit permitted columns — NEVER `invite_code`
  const [groupRes, membersRes, hangoutsRes, expensesRes] = await Promise.all([
    supabase
      .from("groups")
      .select("id, name, category, description, default_currency, created_at")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("group_members")
      .select("user_id, role, joined_at")
      .eq("group_id", id),
    supabase
      .from("hangouts")
      .select("id, title, location, occurred_on, status")
      .eq("group_id", id)
      .order("occurred_on", { ascending: false }),
    supabase
      .from("expenses")
      .select("id, hangout_id, title, amount_lkr_minor, paid_by, split_method, incurred_on, status")
      .eq("group_id", id)
      .order("incurred_on", { ascending: false }),
  ]);

  const group = groupRes.data;
  if (!group) notFound();

  const rawMembers = membersRes.data ?? [];
  const memberIds = rawMembers.map((m) => m.user_id);
  const expenses = (expensesRes.data ?? []).filter((e) => e.status === "active");
  const expenseIds = expenses.map((e) => e.id);

  const [profilesRes, splitsRes] = await Promise.all([
    memberIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, display_name, username")
          .in("id", memberIds)
      : Promise.resolve({ data: [] }),
    expenseIds.length > 0
      ? supabase
          .from("expense_splits")
          .select("expense_id, user_id, share_lkr_minor")
          .in("expense_id", expenseIds)
      : Promise.resolve({ data: [] }),
  ]);

  const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
  const nameOf = (uid: string) => profileMap.get(uid)?.display_name ?? "Member";
  const myRole = rawMembers.find((m) => m.user_id === member.id)?.role;
  const isAdmin = myRole === "admin";
  const memberIdSet = new Set(memberIds);

  const addableFriends: AddableFriendOption[] = isAdmin
    ? (((await supabase.rpc("get_my_friendships")).data ?? []) as FriendListItem[])
        .filter((f) => f.status === "accepted" && !memberIdSet.has(f.friend_user_id))
        .map((f) => ({
          id: f.friend_user_id,
          displayName: f.display_name,
          username: f.username,
        }))
    : [];

  const memberOptions = rawMembers.map((m) => ({
    id: m.user_id,
    displayName: nameOf(m.user_id),
    username: profileMap.get(m.user_id)?.username ?? "member",
    role: m.role === "admin" ? ("admin" as const) : ("member" as const),
  }));

  const hangouts = hangoutsRes.data ?? [];
  const hangoutTitleMap = new Map(hangouts.map((h) => [h.id, h.title]));

  const hangoutTotals = new Map<string, number>();
  for (const e of expenses) {
    if (e.hangout_id) {
      hangoutTotals.set(
        e.hangout_id,
        (hangoutTotals.get(e.hangout_id) ?? 0) + Number(e.amount_lkr_minor),
      );
    }
  }

  const splitsByExpense = new Map<string, Array<{ userId: string; shareMinor: number }>>();
  for (const s of splitsRes.data ?? []) {
    const list = splitsByExpense.get(s.expense_id) ?? [];
    list.push({ userId: s.user_id, shareMinor: Number(s.share_lkr_minor) });
    splitsByExpense.set(s.expense_id, list);
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <Link
        href="/groups"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        All groups
      </Link>

      <PageHeader
        title={group.name}
        description={group.description ?? `${group.category} group · Default currency ${group.default_currency}`}
        badge={<Badge variant={isAdmin ? "brand" : "neutral"}>{isAdmin ? "Admin" : "Member"}</Badge>}
        actions={
          <div className="flex flex-wrap gap-2">
            <CreateHangoutSheetButton
              defaultGroupId={group.id}
              groups={[{ id: group.id, name: group.name, members: memberOptions }]}
            />
            {isAdmin ? (
              <Link
                href={`/groups/${group.id}/settings`}
                className={buttonClasses({ variant: "outline" })}
              >
                <Settings className="h-4 w-4" />
                Manage
              </Link>
            ) : (
              <LeaveGroupButton groupId={group.id} />
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <div className="space-y-5 lg:col-span-7">
          {/* Expenses & exact split breakdown */}
          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>Expenses &amp; Splits ({expenses.length})</CardTitle>
                <CardDescription>
                  Every expense in this group with exact per-person shares
                </CardDescription>
              </div>
              <Receipt className="h-4 w-4 text-brand" />
            </CardHeader>

            {expenses.length === 0 ? (
              <p className="text-sm text-text-muted py-4">
                No expenses yet. Create a hangout and add the first bill.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {expenses.map((expense) => {
                  const splits = splitsByExpense.get(expense.id) ?? [];
                  const hangoutName = expense.hangout_id
                    ? hangoutTitleMap.get(expense.hangout_id)
                    : null;

                  return (
                    <li key={expense.id} className="py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {expense.title}
                          </p>
                          <p className="text-xs text-text-muted">
                            Paid by <span className="text-text-secondary font-medium">{nameOf(expense.paid_by)}</span>
                            {hangoutName ? ` · ${hangoutName}` : ""} · {expense.incurred_on}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-semibold tabular-nums text-foreground">
                            {formatLKRMinor(Number(expense.amount_lkr_minor))}
                          </p>
                          <p className="text-[11px] uppercase tracking-wide text-text-muted">
                            {expense.split_method} split
                          </p>
                        </div>
                      </div>

                      {splits.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {splits.map((s) => (
                            <span
                              key={s.userId}
                              className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2 py-1 text-[11px] text-text-secondary"
                            >
                              <span>{nameOf(s.userId)}</span>
                              <span className="font-semibold tabular-nums text-foreground">
                                {formatLKRMinor(s.shareMinor)}
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>Hangouts</CardTitle>
                <CardDescription>Shared outings belonging to this group</CardDescription>
              </div>
              <CalendarDays className="h-4 w-4 text-brand" />
            </CardHeader>

            {hangouts.length === 0 ? (
              <p className="text-sm text-text-muted py-4">
                No hangouts yet. Create one and select the friends participating.
              </p>
            ) : (
              <div className="divide-y divide-border/80">
                {hangouts.map((h) => (
                  <Link
                    key={h.id}
                    href={`/hangouts/${h.id}`}
                    className="flex items-center justify-between gap-3 py-3 rounded-lg px-2 hover:bg-surface-muted/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {h.title}
                      </p>
                      <p className="text-xs text-text-muted">
                        {h.occurred_on}
                        {h.location ? ` · ${h.location}` : ""}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                      {formatLKRMinor(hangoutTotals.get(h.id) ?? 0)}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5 lg:col-span-5">
          <Card padding="md" className="space-y-3">
            <CardHeader className="mb-1">
              <div>
                <CardTitle>Members ({memberOptions.length})</CardTitle>
                <CardDescription>
                  {isAdmin
                    ? "Manage roles, remove members, or add friends below."
                    : "Active members in this group."}
                </CardDescription>
              </div>
              {isAdmin ? (
                <Link
                  href={`/groups/${group.id}/settings#manage-members`}
                  className={buttonClasses({ variant: "outline", size: "sm", className: "min-h-11 shrink-0" })}
                >
                  <Settings className="h-3.5 w-3.5" />
                  Edit
                </Link>
              ) : (
                <Users className="h-4 w-4 text-brand" />
              )}
            </CardHeader>

            <ul className="divide-y divide-border/80">
              {memberOptions.map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {m.displayName}
                    </p>
                    <p className="text-xs text-text-muted">@{m.username}</p>
                  </div>
                  <Badge variant={m.role === "admin" ? "brand" : "neutral"}>
                    {m.role}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>

          {isAdmin ? (
            <AddFriendToGroupCard groupId={group.id} friends={addableFriends} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
