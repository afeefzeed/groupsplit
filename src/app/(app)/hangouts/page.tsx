import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import {
  CreateHangoutSheetButton,
  type HangoutGroupOption,
} from "@/components/hangouts/create-hangout-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { formatLKRMinor } from "@/lib/domain/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Hangouts",
};

export default async function HangoutsPage() {
  const member = await requireAuthenticatedMember("/login?next=/hangouts");
  const snapshot = await loadUserLedgerSnapshot(member.id);
  const supabase = await createSupabaseServerClient();

  const groupIds = snapshot.groups.map((g) => g.id);
  const { data: memberships } =
    groupIds.length > 0
      ? await supabase
          .from("group_members")
          .select("group_id, user_id")
          .in("group_id", groupIds)
      : { data: [] };

  const groupOptions: HangoutGroupOption[] = snapshot.groups.map((g) => {
    const memberIds = (memberships ?? [])
      .filter((m) => m.group_id === g.id)
      .map((m) => m.user_id);

    return {
      id: g.id,
      name: g.name,
      members: memberIds.map((uid) => {
        const p = snapshot.profileMap.get(uid);
        return {
          id: uid,
          displayName: p?.display_name ?? "Member",
          username: p?.username ?? "member",
        };
      }),
    };
  });

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Hangouts"
        description="Bundle outings, dinners, and trips with only the friends who actually joined."
        actions={<CreateHangoutSheetButton groups={groupOptions} />}
      />

      {snapshot.hangouts.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title="No hangouts yet"
          description={
            snapshot.groups.length === 0
              ? "Create or join a group first, then start planning hangouts."
              : "Create a hangout and explicitly select the friends joining that outing."
          }
          action={
            snapshot.groups.length > 0 ? (
              <CreateHangoutSheetButton groups={groupOptions} />
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {snapshot.hangouts.map((h) => (
            <Link key={h.id} href={`/hangouts/${h.id}`}>
              <Card variant="interactive" padding="md" className="space-y-3 h-full">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-foreground">
                      {h.title}
                    </p>
                    <p className="text-xs text-text-muted">{h.group_name}</p>
                  </div>
                  <Badge
                    variant={
                      h.status === "settled"
                        ? "positive"
                        : h.status === "settling"
                          ? "warning"
                          : "brand"
                    }
                  >
                    {h.status}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {h.occurred_on}
                  </span>
                  {h.location ? (
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="h-3.5 w-3.5" />
                      {h.location}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center justify-between border-t border-border/70 pt-2.5 text-sm">
                  <span className="text-xs text-text-muted">
                    {h.participantCount} participant{h.participantCount === 1 ? "" : "s"}
                  </span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatLKRMinor(h.totalMinor)}
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
