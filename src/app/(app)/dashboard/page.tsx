import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Scale,
  Users,
} from "lucide-react";
import {
  CreateGroupSheetButton,
  JoinGroupSheetButton,
} from "@/components/groups/group-dialogs";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import { formatLKRMinor } from "@/lib/domain/money";
import { cn } from "@/lib/utils/cn";
import { formatSLDate } from "@/lib/utils/date";

export const metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const member = await requireAuthenticatedMember("/login?next=/dashboard");
  const snapshot = await loadUserLedgerSnapshot(member.id);
  const firstName = member.displayName.split(" ")[0] ?? member.displayName;
  const isPositive = snapshot.netMinor >= 0;
  const pendingClaimsCount = snapshot.settlements.filter(
    (s) => s.status === "pending" && s.to_user_id === member.id,
  ).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title={`Hello, ${firstName}`}
        description="Your shared groups, outings, and live balances in LKR."
        actions={
          pendingClaimsCount > 0 ? (
            <Link
              href="/settlements"
              className={buttonClasses({ variant: "soft", size: "sm" })}
            >
              {pendingClaimsCount} pending confirmation{pendingClaimsCount > 1 ? "s" : ""}
            </Link>
          ) : null
        }
      />

      {/* Bento financial summary */}
      <section aria-label="Financial summary" className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <Card
          variant="elevated"
          padding="lg"
          className="lg:col-span-6 flex flex-col justify-between gap-4 border-brand/25"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary">
              Net Balance
            </span>
            <Badge variant={snapshot.netMinor === 0 ? "neutral" : isPositive ? "positive" : "negative"}>
              {snapshot.netMinor === 0
                ? "All settled"
                : isPositive
                  ? "Owed to you"
                  : "You owe overall"}
            </Badge>
          </div>
          <p className="text-[32px] sm:text-[40px] font-semibold tracking-tight leading-none text-foreground tabular-nums">
            {formatLKRMinor(snapshot.netMinor, { showSign: snapshot.netMinor !== 0 })}
          </p>
          <p className="text-xs text-text-muted">
            Combined across {snapshot.groups.length} group{snapshot.groups.length === 1 ? "" : "s"} · Only confirmed payments affect balances.
          </p>
        </Card>

        <Link href="/balances" className="lg:col-span-3 block group focus-visible:outline-2 rounded-2xl">
          <Card padding="md" className="h-full flex flex-col justify-between gap-3 transition-colors group-hover:border-border-strong">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-text-secondary">
                I Have to Give
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-negative-soft text-negative">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-semibold tracking-tight text-negative tabular-nums">
                {formatLKRMinor(snapshot.totalToGiveMinor)}
              </p>
              <p className="mt-0.5 text-xs text-text-muted">
                {snapshot.iHaveToGive.length} open debt{snapshot.iHaveToGive.length === 1 ? "" : "s"}
              </p>
            </div>
          </Card>
        </Link>

        <Link href="/balances" className="lg:col-span-3 block group focus-visible:outline-2 rounded-2xl">
          <Card padding="md" className="h-full flex flex-col justify-between gap-3 transition-colors group-hover:border-border-strong">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-text-secondary">
                They Have to Give Me
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-positive-soft text-positive">
                <ArrowDownLeft className="h-4 w-4" />
              </span>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-semibold tracking-tight text-positive tabular-nums">
                {formatLKRMinor(snapshot.totalToReceiveMinor)}
              </p>
              <p className="mt-0.5 text-xs text-text-muted">
                {snapshot.theyHaveToGiveMe.length} receivable{snapshot.theyHaveToGiveMe.length === 1 ? "" : "s"}
              </p>
            </div>
          </Card>
        </Link>
      </section>

      {/* Quick actions */}
      <section aria-label="Quick actions" className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <CreateGroupSheetButton fullWidth />
        <JoinGroupSheetButton fullWidth />
        <Link
          href="/hangouts"
          className={buttonClasses({ variant: "outline", fullWidth: true })}
        >
          <CalendarDays className="h-4 w-4 text-brand" />
          Hangouts
        </Link>
        <Link
          href="/balances"
          className={buttonClasses({ variant: "outline", fullWidth: true })}
        >
          <Scale className="h-4 w-4 text-brand" />
          Balances
        </Link>
      </section>

      {/* Bento body */}
      {snapshot.groups.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No groups yet"
          description="Create your first group to start tracking hangouts and shared LKR expenses, or join a friend's group using an invitation code."
          action={
            <div className="flex w-full flex-col sm:flex-row gap-2.5 justify-center">
              <CreateGroupSheetButton />
              <JoinGroupSheetButton />
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 lg:col-span-7">
            <Card padding="md">
              <CardHeader>
                <div>
                  <CardTitle>My groups</CardTitle>
                  <CardDescription>Live balances by group</CardDescription>
                </div>
                <Link
                  href="/groups"
                  className="inline-flex min-h-11 items-center gap-1 -mr-2 px-2 text-xs font-medium text-brand hover:underline"
                >
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {snapshot.groups.slice(0, 4).map((group) => (
                  <Link
                    key={group.id}
                    href={`/groups/${group.id}`}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background/60 p-3.5 transition-colors hover:border-border-strong hover:bg-surface-muted/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {group.name}
                        </p>
                        <p className="text-xs text-text-muted">
                          {group.category} · {group.memberCount} member{group.memberCount === 1 ? "" : "s"}
                        </p>
                      </div>
                      <Badge variant={group.role === "admin" ? "brand" : "neutral"}>
                        {group.role}
                      </Badge>
                    </div>
                    <p
                      className={cn(
                        "text-sm font-semibold tabular-nums pt-2 border-t border-border/70",
                        group.netMinor > 0
                          ? "text-positive"
                          : group.netMinor < 0
                            ? "text-negative"
                            : "text-text-muted",
                      )}
                    >
                      {formatLKRMinor(group.netMinor, { showSign: group.netMinor !== 0 })}
                    </p>
                  </Link>
                ))}
              </div>
            </Card>

            <Card padding="md">
              <CardHeader>
                <div>
                  <CardTitle>Recent hangouts</CardTitle>
                  <CardDescription>Outings and shared trips</CardDescription>
                </div>
                <Link
                  href="/hangouts"
                  className="inline-flex min-h-11 items-center gap-1 -mr-2 px-2 text-xs font-medium text-brand hover:underline"
                >
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>

              {snapshot.hangouts.length === 0 ? (
                <p className="text-sm text-text-muted py-4">
                  No hangouts created yet. Start one to split outing expenses.
                </p>
              ) : (
                <div className="divide-y divide-border/80">
                  {snapshot.hangouts.slice(0, 4).map((h) => (
                    <Link
                      key={h.id}
                      href={`/hangouts/${h.id}`}
                      className="flex items-center justify-between gap-3 py-3 rounded-lg hover:bg-surface-muted/50 px-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {h.title}
                        </p>
                        <p className="text-xs text-text-muted truncate">
                          {h.group_name} · {h.occurred_on} · {h.participantCount} people
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                        {formatLKRMinor(h.totalMinor)}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card padding="md" className="lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>Audit log across your groups</CardDescription>
              </div>
            </CardHeader>

            {snapshot.activities.length === 0 ? (
              <p className="text-sm text-text-muted py-4">
                Activity will appear here as expenses, hangouts, and payments are recorded.
              </p>
            ) : (
              <ul className="divide-y divide-border/80">
                {snapshot.activities.slice(0, 8).map((a) => (
                  <li key={a.id} className="py-3 space-y-0.5">
                    <p className="text-sm font-medium text-foreground capitalize">
                      {a.action.replaceAll("_", " ")}
                    </p>
                    <p className="text-xs text-text-muted">
                      {a.group_name} · {formatSLDate(a.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
