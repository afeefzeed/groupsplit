"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  History,
  Layers,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldBan,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { resolveFeedbackAction, setUserSuspendedAction } from "@/lib/admin/actions";
import { formatSLDate, formatSLDateTime } from "@/lib/utils/date";

export interface AdminMemberRow {
  id: string;
  username: string;
  display_name: string;
  is_platform_admin: boolean;
  suspended_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

export interface AdminGroupRow {
  id: string;
  name: string;
  category: string;
  member_count: number;
  created_at: string;
}

export interface AdminFeedbackRow {
  id: string;
  category: "bug" | "feedback" | "feature";
  message: string;
  status: "open" | "resolved";
  created_at: string;
  username: string;
  display_name: string;
}

export interface AdminAuditLogRow {
  id: string;
  action: string;
  target: string | null;
  created_at: string;
  admin_username: string;
}

export interface AdminStatsSnapshot {
  total_users: number;
  active_users: number;
  suspended_users: number;
  deleted_users: number;
  new_users_7d: number;
  new_users_30d: number;
  total_groups: number;
  total_hangouts: number;
  total_expenses: number;
  total_loans: number;
  open_feedback: number;
}

type MemberFilter = "all" | "active" | "suspended" | "deleted";

function csvCell(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  return `"${s.replaceAll('"', '""')}"`;
}

function formatAuditAction(action: string): string {
  switch (action) {
    case "user_suspended":
      return "Suspended account";
    case "user_unsuspended":
      return "Restored account";
    case "feedback_resolved":
      return "Resolved feedback";
    case "feedback_open":
      return "Reopened feedback";
    case "app_settings_updated":
      return "Updated app settings";
    default:
      return action.replaceAll("_", " ");
  }
}

export function AdminDashboardClient({
  currentUserId,
  stats,
  members,
  groups,
  feedback,
  auditLogs,
}: {
  currentUserId: string;
  stats: AdminStatsSnapshot;
  members: AdminMemberRow[];
  groups: AdminGroupRow[];
  feedback: AdminFeedbackRow[];
  auditLogs: AdminAuditLogRow[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MemberFilter>("all");
  const [feedbackFilter, setFeedbackFilter] = useState<"open" | "resolved" | "all">("open");
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (filter === "active" && (m.deleted_at || m.suspended_at)) return false;
      if (filter === "suspended" && (!m.suspended_at || m.deleted_at)) return false;
      if (filter === "deleted" && !m.deleted_at) return false;
      if (!q) return true;
      return (
        m.username.toLowerCase().includes(q) ||
        m.display_name.toLowerCase().includes(q)
      );
    });
  }, [members, query, filter]);

  const filteredFeedback = useMemo(() => {
    return feedback.filter((f) =>
      feedbackFilter === "all" ? true : f.status === feedbackFilter,
    );
  }, [feedback, feedbackFilter]);

  function handleToggleSuspend(member: AdminMemberRow) {
    const nextSuspended = !member.suspended_at;
    setActionMsg(null);
    startTransition(async () => {
      const res = await setUserSuspendedAction(member.id, nextSuspended);
      setActionMsg({
        type: res.status === "success" ? "ok" : "err",
        text: res.message ?? "Done.",
      });
      if (res.status === "success") {
        router.refresh();
      }
    });
  }

  function handleFeedbackStatus(item: AdminFeedbackRow, nextStatus: "open" | "resolved") {
    setActionMsg(null);
    startTransition(async () => {
      const res = await resolveFeedbackAction(item.id, nextStatus);
      setActionMsg({
        type: res.status === "success" ? "ok" : "err",
        text: res.message ?? "Done.",
      });
      if (res.status === "success") {
        router.refresh();
      }
    });
  }

  function handleExportCsv() {
    const lines: string[] = [
      ["Section", "Name", "Detail", "Status", "Date"].map(csvCell).join(","),
      ["Stats", "Total Users", stats.total_users, "", ""].map(csvCell).join(","),
      ["Stats", "Active Users", stats.active_users, "", ""].map(csvCell).join(","),
      ["Stats", "Suspended Users", stats.suspended_users, "", ""].map(csvCell).join(","),
      ["Stats", "Deleted Users", stats.deleted_users, "", ""].map(csvCell).join(","),
      ["Stats", "New Users (7d)", stats.new_users_7d, "", ""].map(csvCell).join(","),
      ["Stats", "New Users (30d)", stats.new_users_30d, "", ""].map(csvCell).join(","),
      ["Stats", "Groups", stats.total_groups, "", ""].map(csvCell).join(","),
      ["Stats", "Hangouts", stats.total_hangouts, "", ""].map(csvCell).join(","),
      ["Stats", "Expenses", stats.total_expenses, "", ""].map(csvCell).join(","),
      ["Stats", "Loans", stats.total_loans, "", ""].map(csvCell).join(","),
      ["Stats", "Open Feedback", stats.open_feedback, "", ""].map(csvCell).join(","),
      ...members.map((m) =>
        [
          "Member",
          m.display_name,
          `@${m.username}`,
          m.deleted_at
            ? "Deleted"
            : m.suspended_at
              ? "Suspended"
              : m.is_platform_admin
                ? "Owner"
                : "Active",
          formatSLDate(m.created_at),
        ]
          .map(csvCell)
          .join(","),
      ),
      ...groups.map((g) =>
        [
          "Group",
          g.name,
          `${g.category} (${g.member_count} members)`,
          "Active",
          formatSLDate(g.created_at),
        ]
          .map(csvCell)
          .join(","),
      ),
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "groupsplit-stats.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const filterChips: Array<{ id: MemberFilter; label: string }> = [
    { id: "all", label: `All (${members.length})` },
    { id: "active", label: `Active (${stats.active_users})` },
    { id: "suspended", label: `Suspended (${stats.suspended_users})` },
    { id: "deleted", label: `Deleted (${stats.deleted_users})` },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Export action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-text-muted">
          Export non-sensitive counts, member directory & group stats.
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="min-h-11 sm:min-h-9"
          onClick={handleExportCsv}
        >
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      {actionMsg ? (
        <div
          role={actionMsg.type === "err" ? "alert" : "status"}
          className={
            actionMsg.type === "err"
              ? "rounded-xl border border-negative/25 bg-negative-soft px-3.5 py-2.5 text-xs font-medium text-negative"
              : "rounded-xl border border-positive/25 bg-positive-soft px-3.5 py-2.5 text-xs font-medium text-positive"
          }
        >
          {actionMsg.text}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        {/* Members directory with search, filter & suspend */}
        <Card padding="md" className="space-y-3.5">
          <CardHeader className="mb-0">
            <div>
              <CardTitle>Members ({filteredMembers.length})</CardTitle>
              <CardDescription>Search, filter & manage account access.</CardDescription>
            </div>
            <Users className="h-4 w-4 text-brand" />
          </CardHeader>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or @username"
              aria-label="Search members"
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {filterChips.map((chip) => {
              const active = filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={
                    active
                      ? "min-h-9 rounded-full bg-brand px-3 text-xs font-medium text-brand-foreground"
                      : "min-h-9 rounded-full border border-border bg-surface-muted/40 px-3 text-xs font-medium text-text-secondary hover:text-foreground"
                  }
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {filteredMembers.length === 0 ? (
            <p className="py-6 text-center text-xs text-text-muted">
              No matching members.
            </p>
          ) : (
            <ul className="divide-y divide-border/80 max-h-96 overflow-y-auto">
              {filteredMembers.map((m) => {
                const isSelf = m.id === currentUserId;
                const isSuspended = Boolean(m.suspended_at);
                const isDeleted = Boolean(m.deleted_at);
                return (
                  <li
                    key={m.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {m.display_name}
                        </p>
                        <Badge
                          variant={
                            isDeleted
                              ? "neutral"
                              : isSuspended
                                ? "negative"
                                : m.is_platform_admin
                                  ? "brand"
                                  : "positive"
                          }
                        >
                          {isDeleted
                            ? "Deleted"
                            : isSuspended
                              ? "Suspended"
                              : m.is_platform_admin
                                ? "Owner"
                                : "Active"}
                        </Badge>
                      </div>
                      <p className="truncate text-xs text-text-muted">
                        @{m.username} · {formatSLDate(m.created_at)}
                      </p>
                    </div>

                    {!isSelf && !isDeleted ? (
                      <Button
                        type="button"
                        variant={isSuspended ? "secondary" : "ghost"}
                        size="sm"
                        className="min-h-10 shrink-0 self-start sm:self-center"
                        disabled={isPending}
                        onClick={() => handleToggleSuspend(m)}
                      >
                        {isSuspended ? (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5 text-positive" />
                            Restore
                          </>
                        ) : (
                          <>
                            <ShieldBan className="h-3.5 w-3.5 text-negative" />
                            Suspend
                          </>
                        )}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Groups overview */}
        <Card padding="md" className="space-y-3">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Groups ({groups.length})</CardTitle>
              <CardDescription>All shared groups.</CardDescription>
            </div>
            <Layers className="h-4 w-4 text-brand" />
          </CardHeader>
          <ul className="divide-y divide-border/80 max-h-96 overflow-y-auto">
            {groups.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {g.name}
                  </p>
                  <p className="truncate text-xs text-text-muted">
                    {g.category} · {formatSLDate(g.created_at)}
                  </p>
                </div>
                <Badge variant="neutral">
                  {g.member_count} member{g.member_count === 1 ? "" : "s"}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Feedback / Bug Reports Inbox */}
      <Card padding="md" className="space-y-3.5">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Feedback Inbox ({stats.open_feedback} open)</CardTitle>
            <CardDescription>Bug reports & suggestions from users.</CardDescription>
          </div>
          <MessageSquare className="h-4 w-4 text-brand" />
        </CardHeader>

        <div className="flex flex-wrap gap-1.5">
          {(["open", "resolved", "all"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFeedbackFilter(tab)}
              className={
                feedbackFilter === tab
                  ? "min-h-9 rounded-full bg-brand px-3 text-xs font-medium capitalize text-brand-foreground"
                  : "min-h-9 rounded-full border border-border bg-surface-muted/40 px-3 text-xs font-medium capitalize text-text-secondary hover:text-foreground"
              }
            >
              {tab}
            </button>
          ))}
        </div>

        {filteredFeedback.length === 0 ? (
          <p className="py-6 text-center text-xs text-text-muted">
            No {feedbackFilter === "all" ? "" : `${feedbackFilter} `}feedback reports yet.
          </p>
        ) : (
          <ul className="divide-y divide-border/80 max-h-96 overflow-y-auto">
            {filteredFeedback.map((item) => (
              <li key={item.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge
                      variant={
                        item.category === "bug"
                          ? "negative"
                          : item.category === "feature"
                            ? "brand"
                            : "neutral"
                      }
                    >
                      {item.category}
                    </Badge>
                    <p className="truncate text-xs font-medium text-foreground">
                      {item.display_name}{" "}
                      <span className="text-text-muted">@{item.username}</span>
                    </p>
                  </div>
                  <span className="text-[11px] text-text-muted">
                    {formatSLDateTime(item.created_at)}
                  </span>
                </div>

                <p className="text-sm text-foreground whitespace-pre-wrap break-words">
                  {item.message}
                </p>

                <div className="flex items-center gap-2">
                  {item.status === "open" ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="min-h-9"
                      disabled={isPending}
                      onClick={() => handleFeedbackStatus(item, "resolved")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-positive" />
                      Mark resolved
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-9"
                      disabled={isPending}
                      onClick={() => handleFeedbackStatus(item, "open")}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reopen
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Admin Audit Log */}
      <Card padding="md" className="space-y-3">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Admin Audit Log ({auditLogs.length})</CardTitle>
            <CardDescription>Recent owner actions.</CardDescription>
          </div>
          <History className="h-4 w-4 text-brand" />
        </CardHeader>

        {auditLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-text-muted">
            No admin actions recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-border/80 max-h-80 overflow-y-auto">
            {auditLogs.map((log) => (
              <li
                key={log.id}
                className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {formatAuditAction(log.action)}
                    {log.target ? (
                      <span className="ml-1.5 text-xs font-normal text-text-muted">
                        ({log.target})
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-text-muted">by @{log.admin_username}</p>
                </div>
                <span className="text-[11px] text-text-muted shrink-0">
                  {formatSLDateTime(log.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
