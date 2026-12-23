import { notFound } from "next/navigation";
import { ShieldCheck, Users, Layers } from "lucide-react";
import { AppSettingsForm } from "@/components/admin/app-settings-form";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatSLDate } from "@/lib/utils/date";

export const metadata = {
  title: "Admin",
};

interface AdminOverview {
  stats: {
    total_users: number;
    active_users: number;
    deleted_users: number;
    total_groups: number;
    total_hangouts: number;
    total_expenses: number;
    total_loans: number;
  };
  members: Array<{
    id: string;
    username: string;
    display_name: string;
    is_platform_admin: boolean;
    deleted_at: string | null;
    created_at: string;
  }>;
  groups: Array<{
    id: string;
    name: string;
    category: string;
    member_count: number;
    created_at: string;
  }>;
  settings: {
    announcement_text: string;
    announcement_enabled: boolean;
    registrations_enabled: boolean;
  } | null;
}

export default async function AdminPage() {
  await requireAuthenticatedMember("/login?next=/admin");
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.rpc("get_admin_overview");
  if (error || !data) {
    // Non-admins always receive a clean 404 (never reveals admin route exists)
    notFound();
  }

  const overview = data as AdminOverview;
  const { stats, members, groups, settings } = overview;

  return (
    <div className="space-y-5 sm:space-y-6 max-w-5xl">
      <PageHeader
        title="Admin"
        description="Owner-only app overview & controls."
        badge={<Badge variant="brand">Owner</Badge>}
      />

      {/* Safe privacy notice */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-surface-muted/50 p-3.5 text-xs text-text-secondary">
        <ShieldCheck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
        <p>
          PINs, PIN hashes, and private member balances/loans are never visible here.
        </p>
      </div>

      {/* App stats */}
      <section aria-label="App statistics" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card padding="md">
          <p className="text-[11px] font-medium text-text-muted">Active Users</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {stats.active_users}
          </p>
          <p className="text-[11px] text-text-muted">
            {stats.total_users} total ({stats.deleted_users} deleted)
          </p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-medium text-text-muted">Groups</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {stats.total_groups}
          </p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-medium text-text-muted">Hangouts</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {stats.total_hangouts}
          </p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-medium text-text-muted">Expenses / Loans</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {stats.total_expenses} / {stats.total_loans}
          </p>
        </Card>
      </section>

      {/* App settings */}
      <Card padding="md" className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>App Controls</CardTitle>
            <CardDescription>Live banner & registration switch.</CardDescription>
          </div>
        </CardHeader>
        <AppSettingsForm
          announcementText={settings?.announcement_text ?? ""}
          announcementEnabled={settings?.announcement_enabled ?? false}
          registrationsEnabled={settings?.registrations_enabled ?? true}
        />
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        {/* Members directory */}
        <Card padding="md" className="space-y-3">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>Members ({members.length})</CardTitle>
              <CardDescription>Registered accounts.</CardDescription>
            </div>
            <Users className="h-4 w-4 text-brand" />
          </CardHeader>
          <ul className="divide-y divide-border/80 max-h-96 overflow-y-auto">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {m.display_name}
                  </p>
                  <p className="truncate text-xs text-text-muted">
                    @{m.username} · {formatSLDate(m.created_at)}
                  </p>
                </div>
                <Badge
                  variant={
                    m.deleted_at ? "neutral" : m.is_platform_admin ? "brand" : "positive"
                  }
                >
                  {m.deleted_at ? "Deleted" : m.is_platform_admin ? "Owner" : "Active"}
                </Badge>
              </li>
            ))}
          </ul>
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
    </div>
  );
}
