import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, MapPin, Receipt, Users } from "lucide-react";
import { z } from "zod";
import { AddExpenseSheetButton } from "@/components/hangouts/add-expense-sheet";
import {
  AddHangoutParticipantBox,
  EditHangoutSheetButton,
} from "@/components/hangouts/edit-hangout-sheet";
import { ReverseExpenseButton } from "@/components/hangouts/reverse-expense-button";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { formatLKRMinor } from "@/lib/domain/money";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Hangout Details",
};

export default async function HangoutDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const member = await requireAuthenticatedMember(`/login?next=/hangouts/${id}`);
  const supabase = await createSupabaseServerClient();

  const { data: hangout } = await supabase
    .from("hangouts")
    .select("id, group_id, title, description, location, occurred_on, status")
    .eq("id", id)
    .maybeSingle();

  if (!hangout) notFound();

  const [groupRes, participantsRes, expensesRes] = await Promise.all([
    hangout.group_id
      ? supabase
          .from("groups")
          .select("id, name")
          .eq("id", hangout.group_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("hangout_participants")
      .select("user_id")
      .eq("hangout_id", id),
    supabase
      .from("expenses")
      .select("id, title, description, amount_lkr_minor, paid_by, incurred_on, status")
      .eq("hangout_id", id)
      .order("incurred_on", { ascending: false }),
  ]);

  const participantIds = (participantsRes.data ?? []).map((p) => p.user_id);
  const participantIdSet = new Set(participantIds);

  // Load addable candidates: group members for group hangouts, accepted friends for friends hangouts
  let candidateList: Array<{ id: string; displayName: string; username: string }> = [];
  if (hangout.group_id) {
    const { data: gmRows } = await supabase
      .from("group_members")
      .select("user_id")
      .eq("group_id", hangout.group_id);
    const missingIds = (gmRows ?? [])
      .map((m) => m.user_id)
      .filter((uid) => !participantIdSet.has(uid));
    if (missingIds.length > 0) {
      const { data: missingProfiles } = await supabase
        .from("profiles")
        .select("id, display_name, username")
        .in("id", missingIds);
      candidateList = (missingProfiles ?? []).map((p) => ({
        id: p.id,
        displayName: p.display_name,
        username: p.username,
      }));
    }
  } else {
    const { data: friendshipRows } = await supabase.rpc("get_my_friendships");
    candidateList = ((friendshipRows ?? []) as FriendListItem[])
      .filter((f) => f.status === "accepted" && !participantIdSet.has(f.friend_user_id))
      .map((f) => ({
        id: f.friend_user_id,
        displayName: f.display_name,
        username: f.username,
      }));
  }

  const { data: profiles } =
    participantIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, display_name, username")
          .in("id", participantIds)
      : { data: [] };

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  const participants = participantIds.map((uid) => ({
    id: uid,
    displayName: profileMap.get(uid)?.display_name ?? "Member",
    username: profileMap.get(uid)?.username ?? "member",
  }));

  const expenses = expensesRes.data ?? [];
  const totalMinor = expenses
    .filter((e) => e.status === "active")
    .reduce((sum, e) => sum + Number(e.amount_lkr_minor), 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      <Link
        href="/hangouts"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        All hangouts
      </Link>

      <PageHeader
        title={hangout.title}
        description={
          hangout.description ??
          `${hangout.group_id ? (groupRes.data?.name ?? "Group") : "Friends-only hangout"} · ${participants.length} selected participant${participants.length === 1 ? "" : "s"}`
        }
        badge={
          <Badge
            variant={
              hangout.status === "settled"
                ? "positive"
                : hangout.status === "settling"
                  ? "warning"
                  : "brand"
            }
          >
            {hangout.status}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <EditHangoutSheetButton hangout={hangout} />
            <AddExpenseSheetButton
              hangoutId={hangout.id}
              currentUserId={member.id}
              participants={participants}
            />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted">Total spend</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {formatLKRMinor(totalMinor)}
          </p>
        </Card>
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5" /> Date
          </p>
          <p className="mt-1 text-base font-semibold text-foreground">
            {hangout.occurred_on}
          </p>
        </Card>
        <Card padding="md">
          <p className="text-xs font-medium text-text-muted flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" /> Location
          </p>
          <p className="mt-1 text-base font-semibold text-foreground truncate">
            {hangout.location ?? "Not specified"}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <Card padding="md" className="lg:col-span-7 space-y-3">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Expenses ({expenses.length})</CardTitle>
              <CardDescription>
                Divided equally among selected participants in exact LKR cents
              </CardDescription>
            </div>
            <Receipt className="h-4 w-4 text-brand" />
          </CardHeader>

          {expenses.length === 0 ? (
            <p className="text-sm text-text-muted py-4">
              No expenses recorded yet. Tap <strong>Add expense</strong> to split the first bill.
            </p>
          ) : (
            <ul className="divide-y divide-border/80">
              {expenses.map((e) => (
                <li
                  key={e.id}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {e.title}
                    </p>
                    <p className="text-xs text-text-muted">
                      Paid by {profileMap.get(e.paid_by)?.display_name ?? "Member"} · {e.incurred_on}
                    </p>
                    {e.description ? (
                      <p className="text-xs text-text-secondary mt-0.5">
                        {e.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <p
                      className={`text-sm font-semibold tabular-nums ${
                        e.status === "reversed" ? "line-through text-text-muted" : "text-foreground"
                      }`}
                    >
                      {formatLKRMinor(Number(e.amount_lkr_minor))}
                    </p>
                    {e.status === "reversed" ? (
                      <Badge variant="neutral">Reversed</Badge>
                    ) : e.paid_by === member.id ? (
                      <ReverseExpenseButton expenseId={e.id} hangoutId={hangout.id} />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding="md" className="lg:col-span-5 space-y-3">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Participants ({participants.length})</CardTitle>
              <CardDescription>
                Only these members share expenses in this hangout
              </CardDescription>
            </div>
            <Users className="h-4 w-4 text-brand" />
          </CardHeader>

          <ul className="divide-y divide-border/80">
            {participants.map((p) => (
              <li key={p.id} className="py-2.5">
                <p className="text-sm font-medium text-foreground">
                  {p.displayName}
                </p>
                <p className="text-xs text-text-muted">@{p.username}</p>
              </li>
            ))}
          </ul>

          <AddHangoutParticipantBox
            hangoutId={hangout.id}
            candidates={candidateList}
          />
        </Card>
      </div>
    </div>
  );
}
