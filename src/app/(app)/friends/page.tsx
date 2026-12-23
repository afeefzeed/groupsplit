import Link from "next/link";
import { AlertCircle, ChevronRight, Clock, HandCoins, Inbox, Users } from "lucide-react";
import {
  IncomingRequestActions,
  OutgoingRequestActions,
  RemoveFriendButton,
} from "@/components/friends/friend-request-actions";
import { FriendSearch } from "@/components/friends/friend-search";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Friends",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GS";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export default async function FriendsPage() {
  await requireAuthenticatedMember("/login?next=/friends");
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.rpc("get_my_friendships");
  const migrationPending =
    error?.code === "PGRST202" ||
    error?.message?.toLowerCase().includes("could not find the function");

  const rows = (data ?? []) as FriendListItem[];
  const accepted = rows.filter((r) => r.status === "accepted");
  const incoming = rows.filter((r) => r.status === "pending" && r.is_incoming);
  const outgoing = rows.filter((r) => r.status === "pending" && !r.is_incoming);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-4xl">
      <PageHeader
        title="Friends"
        description="Connect with GroupSplit users by username for friends-only hangouts and personal loans."
        badge={
          accepted.length > 0 ? (
            <Badge variant="brand">
              {accepted.length} friend{accepted.length === 1 ? "" : "s"}
            </Badge>
          ) : null
        }
      />

      {migrationPending ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-xs text-warning"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            The Friends database migration (
            <code className="font-mono">0005_friends_system.sql</code>) is
            ready locally and has not been applied to Supabase yet. Once applied,
            username search and friend requests will be live here.
          </p>
        </div>
      ) : null}

      {/* Username search */}
      <FriendSearch />

      {/* Incoming friend requests */}
      {incoming.length > 0 ? (
        <Card padding="md" className="space-y-3 border-brand/25">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Incoming requests</CardTitle>
              <CardDescription>
                People who want to connect with you
              </CardDescription>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
              <Inbox className="h-4 w-4" />
            </span>
          </CardHeader>

          <ul className="divide-y divide-border/80">
            {incoming.map((req) => (
              <li
                key={req.friendship_id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-foreground">
                    {getInitials(req.display_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {req.display_name}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      @{req.username}
                    </p>
                  </div>
                </div>
                <IncomingRequestActions friendshipId={req.friendship_id} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* Connected friends */}
      <Card padding="md" className="space-y-3">
        <CardHeader className="mb-1">
          <div>
            <CardTitle>Your friends</CardTitle>
            <CardDescription>
              Accepted friends can join friends-only hangouts and personal loans
            </CardDescription>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted text-text-secondary">
            <Users className="h-4 w-4" />
          </span>
        </CardHeader>

        {accepted.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No friends connected yet"
            description="Search for a friend's GroupSplit username above to send a request."
          />
        ) : (
          <ul className="divide-y divide-border/80">
            {accepted.map((friend) => (
              <li
                key={friend.friendship_id}
                className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <Link
                  href={`/friends/${encodeURIComponent(friend.username)}`}
                  className="flex min-h-11 items-center gap-3 min-w-0 flex-1 rounded-xl p-1 -m-1 hover:bg-surface-muted transition-colors"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-soft-foreground">
                    {getInitials(friend.display_name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {friend.display_name}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      @{friend.username}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-muted sm:hidden" />
                </Link>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-1.5 shrink-0">
                  <Link
                    href={`/loans?friend=${encodeURIComponent(friend.username)}`}
                    className={buttonClasses({ variant: "soft", size: "sm", fullWidth: true, className: "min-h-11 sm:w-auto" })}
                  >
                    <HandCoins className="h-3.5 w-3.5" />
                    + Loan
                  </Link>
                  <div className="flex justify-center sm:justify-end">
                    <RemoveFriendButton
                      friendshipId={friend.friendship_id}
                      displayName={friend.display_name}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Outgoing requests */}
      {outgoing.length > 0 ? (
        <Card padding="md" className="space-y-3">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Sent requests</CardTitle>
              <CardDescription>Waiting for confirmation</CardDescription>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted text-text-secondary">
              <Clock className="h-4 w-4" />
            </span>
          </CardHeader>

          <ul className="divide-y divide-border/80">
            {outgoing.map((req) => (
              <li
                key={req.friendship_id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-text-secondary">
                    {getInitials(req.display_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {req.display_name}
                    </p>
                    <p className="truncate text-xs text-text-muted">
                      @{req.username}
                    </p>
                  </div>
                </div>
                <OutgoingRequestActions friendshipId={req.friendship_id} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
