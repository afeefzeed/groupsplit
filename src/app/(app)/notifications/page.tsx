import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserNotifications } from "@/lib/data/live-queries";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/lib/notifications/actions";
import { cn } from "@/lib/utils/cn";
import { formatSLDateTime } from "@/lib/utils/date";

export const metadata = {
  title: "Notifications",
};

export default async function NotificationsPage() {
  const member = await requireAuthenticatedMember("/login?next=/notifications");
  const { items, unreadCount } = await loadUserNotifications(member.id);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-3xl">
      <PageHeader
        title="Notifications"
        description="Payment requests, confirmations, rejections, and group updates."
        badge={
          unreadCount > 0 ? (
            <Badge variant="brand">{unreadCount} unread</Badge>
          ) : null
        }
        actions={
          unreadCount > 0 ? (
            <form action={markAllNotificationsReadAction}>
              <Button type="submit" variant="outline" size="sm">
                <CheckCheck className="h-4 w-4" />
                Mark all read
              </Button>
            </form>
          ) : null
        }
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="You're all caught up"
          description="Notifications for new hangouts, expenses, and payment claims will appear here."
        />
      ) : (
        <Card padding="none" className="overflow-hidden divide-y divide-border/80">
          {items.map((n) => {
            const isUnread = !n.read_at;
            return (
              <div
                key={n.id}
                className={cn(
                  "flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 transition-colors",
                  isUnread && "bg-brand-soft/35",
                )}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    {isUnread ? (
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full bg-brand"
                      />
                    ) : null}
                    <p className="text-sm font-semibold text-foreground">
                      {n.title}
                    </p>
                    {n.type === "account_deleted" ? (
                      <Badge variant="neutral">Account update</Badge>
                    ) : n.type === "friend_request" || n.type === "friend_accepted" ? (
                      <Badge variant="brand">Friends</Badge>
                    ) : n.type === "friends_hangout_invited" ? (
                      <Badge variant="brand">Hangout</Badge>
                    ) : n.type.startsWith("loan_") ? (
                      <Badge variant="warning">Loan</Badge>
                    ) : null}
                  </div>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {n.message}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    {formatSLDateTime(n.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {n.href ? (
                    <Link
                      href={n.href}
                      className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-surface-muted"
                    >
                      Open
                    </Link>
                  ) : null}
                  {isUnread ? (
                    <form action={markNotificationReadAction.bind(null, n.id)}>
                      <Button type="submit" variant="ghost" size="sm">
                        Mark read
                      </Button>
                    </form>
                  ) : null}
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
