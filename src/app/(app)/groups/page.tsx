import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import {
  CreateGroupSheetButton,
  JoinGroupSheetButton,
  type GroupFriendOption,
} from "@/components/groups/group-dialogs";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { formatLKRMinor } from "@/lib/domain/money";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils/cn";

export const metadata = {
  title: "Groups",
};

export default async function GroupsPage() {
  const [member, supabase] = await Promise.all([
    requireAuthenticatedMember("/login?next=/groups"),
    createSupabaseServerClient(),
  ]);
  const [snapshot, friendsRes] = await Promise.all([
    loadUserLedgerSnapshot(member.id),
    supabase.rpc("get_my_friendships"),
  ]);

  const acceptedFriends: GroupFriendOption[] = (
    (friendsRes.data ?? []) as FriendListItem[]
  )
    .filter((f) => f.status === "accepted")
    .map((f) => ({
      id: f.friend_user_id,
      displayName: f.display_name,
      username: f.username,
    }));

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Groups"
        description="Your shared circles."
        actions={
          <div className="flex flex-wrap gap-2">
            <JoinGroupSheetButton />
            <CreateGroupSheetButton friends={acceptedFriends} />
          </div>
        }
      />

      {snapshot.groups.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No groups yet"
          description="Create a new group (you become admin automatically) or join an existing one with an 8-character invitation code."
          action={
            <div className="flex w-full flex-col sm:flex-row gap-2.5 justify-center">
              <CreateGroupSheetButton friends={acceptedFriends} />
              <JoinGroupSheetButton />
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {snapshot.groups.map((group) => (
            <Link key={group.id} href={`/groups/${group.id}`}>
              <Card
                variant="interactive"
                padding="md"
                className="h-full flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-sm font-semibold text-brand-soft-foreground">
                      {group.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-foreground">
                        {group.name}
                      </p>
                      <p className="text-xs text-text-muted">
                        {group.category} · {group.memberCount} member{group.memberCount === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <Badge variant={group.role === "admin" ? "brand" : "neutral"}>
                    {group.role}
                  </Badge>
                </div>

                {group.description ? (
                  <p className="text-xs text-text-secondary line-clamp-2">
                    {group.description}
                  </p>
                ) : null}

                <div className="flex items-center justify-between border-t border-border/70 pt-3">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
                      group.netMinor > 0
                        ? "bg-positive-soft text-positive"
                        : group.netMinor < 0
                          ? "bg-negative-soft text-negative"
                          : "bg-surface-muted text-text-muted",
                    )}
                  >
                    {group.netMinor === 0
                      ? "Settled"
                      : formatLKRMinor(group.netMinor, { showSign: true })}
                  </span>
                  <ChevronRight className="h-4 w-4 text-text-muted" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
