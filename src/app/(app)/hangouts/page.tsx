import Link from "next/link";
import { CalendarDays, MapPin, UserCheck, Users } from "lucide-react";
import {
  CreateHangoutSheetButton,
  type HangoutFriendOption,
  type HangoutGroupOption,
} from "@/components/hangouts/create-hangout-sheet";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { formatLKRMinor } from "@/lib/domain/money";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Hangouts",
};

export default async function HangoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; friend?: string }>;
}) {
  const [member, supabase, params] = await Promise.all([
    requireAuthenticatedMember("/login?next=/hangouts"),
    createSupabaseServerClient(),
    searchParams,
  ]);
  const [snapshot, friendsRes] = await Promise.all([
    loadUserLedgerSnapshot(member.id),
    supabase.rpc("get_my_friendships"),
  ]);

  const acceptedFriends = ((friendsRes.data ?? []) as FriendListItem[])
    .filter((f) => f.status === "accepted")
    .map<HangoutFriendOption>((f) => ({
      id: f.friend_user_id,
      displayName: f.display_name,
      username: f.username,
    }));

  const defaultSelectedFriendIds = params.friend
    ? acceptedFriends
        .filter((f) => f.username.toLowerCase() === params.friend?.toLowerCase())
        .map((f) => f.id)
    : [];

  const friendsHangouts = snapshot.hangouts.filter((h) => !h.group_id);
  const groupHangouts = snapshot.hangouts.filter((h) => Boolean(h.group_id));

  const groupOptions: HangoutGroupOption[] = snapshot.groups.map((g) => {
    const memberIds = snapshot.groupMemberIdsMap.get(g.id) ?? [];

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

  const hasAnyHangout = friendsHangouts.length > 0 || groupHangouts.length > 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Hangouts"
        description="Group & friend outings."
        actions={
          <CreateHangoutSheetButton
            groups={groupOptions}
            friends={acceptedFriends}
            defaultMode={params.mode === "friends" ? "friends" : undefined}
            defaultSelectedFriendIds={defaultSelectedFriendIds}
          />
        }
      />

      {!hasAnyHangout ? (
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title="No hangouts yet"
          description={
            groupOptions.length === 0 && acceptedFriends.length === 0
              ? "Add a friend or create a group first, then start planning hangouts."
              : "Create a group hangout or invite accepted friends directly."
          }
          action={
            groupOptions.length > 0 || acceptedFriends.length > 0 ? (
              <CreateHangoutSheetButton
                groups={groupOptions}
                friends={acceptedFriends}
              />
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Friends-only hangouts section */}
          {friendsHangouts.length > 0 ? (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-brand" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-text-secondary">
                  Friends Hangouts ({friendsHangouts.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {friendsHangouts.map((h) => (
                  <Link key={h.id} href={`/hangouts/${h.id}`}>
                    <Card variant="interactive" padding="md" className="space-y-3 h-full">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-base font-semibold text-foreground">
                            {h.title}
                          </p>
                          <p className="text-xs text-text-muted">Friends-only hangout</p>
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
            </section>
          ) : null}

          {/* Group hangouts section */}
          {groupHangouts.length > 0 ? (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-text-muted" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-text-secondary">
                  Group Hangouts ({groupHangouts.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {groupHangouts.map((h) => (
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
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
