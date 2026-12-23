import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Settings, Users } from "lucide-react";
import { CreateHangoutSheetButton } from "@/components/hangouts/create-hangout-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { formatLKRMinor } from "@/lib/domain/money";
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
  const member = await requireAuthenticatedMember(`/login?next=/groups/${id}`);
  const supabase = await createSupabaseServerClient();

  // Explicit permitted columns — NEVER `invite_code`
  const { data: group } = await supabase
    .from("groups")
    .select("id, name, category, description, default_currency, created_at")
    .eq("id", id)
    .maybeSingle();

  if (!group) notFound();

  const [membersRes, hangoutsRes] = await Promise.all([
    supabase
      .from("group_members")
      .select("user_id, role, joined_at")
      .eq("group_id", id),
    supabase
      .from("hangouts")
      .select("id, title, location, occurred_on, status")
      .eq("group_id", id)
      .order("occurred_on", { ascending: false }),
  ]);

  const rawMembers = membersRes.data ?? [];
  const memberIds = rawMembers.map((m) => m.user_id);
  const { data: profiles } =
    memberIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, display_name, username")
          .in("id", memberIds)
      : { data: [] };

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  const myRole = rawMembers.find((m) => m.user_id === member.id)?.role;
  const isAdmin = myRole === "admin";

  const memberOptions = rawMembers.map((m) => {
    const p = profileMap.get(m.user_id);
    return {
      id: m.user_id,
      displayName: p?.display_name ?? "Member",
      username: p?.username ?? "member",
      role: m.role === "admin" ? ("admin" as const) : ("member" as const),
    };
  });

  const hangouts = hangoutsRes.data ?? [];
  const hangoutIds = hangouts.map((h) => h.id);
  const { data: hangoutExpenses } =
    hangoutIds.length > 0
      ? await supabase
          .from("expenses")
          .select("hangout_id, amount_lkr_minor, status")
          .in("hangout_id", hangoutIds)
      : { data: [] };

  const hangoutTotals = new Map<string, number>();
  for (const e of hangoutExpenses ?? []) {
    if (e.hangout_id && e.status === "active") {
      hangoutTotals.set(
        e.hangout_id,
        (hangoutTotals.get(e.hangout_id) ?? 0) + Number(e.amount_lkr_minor),
      );
    }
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
            ) : null}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <Card padding="md" className="lg:col-span-7 space-y-3">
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

        <Card padding="md" className="lg:col-span-5 space-y-3">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Members ({memberOptions.length})</CardTitle>
              <CardDescription>
                {isAdmin
                  ? "Admins can manage roles and invitation codes in settings."
                  : "Active members in this group."}
              </CardDescription>
            </div>
            <Users className="h-4 w-4 text-brand" />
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
      </div>
    </div>
  );
}
