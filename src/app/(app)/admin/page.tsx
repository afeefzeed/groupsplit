import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import {
  AdminDashboardClient,
  type AdminAuditLogRow,
  type AdminFeedbackRow,
  type AdminGroupRow,
  type AdminMemberRow,
  type AdminStatsSnapshot,
} from "@/components/admin/admin-dashboard-client";
import { AppSettingsForm } from "@/components/admin/app-settings-form";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Admin",
};

interface AdminOverview {
  stats: AdminStatsSnapshot;
  members: AdminMemberRow[];
  groups: AdminGroupRow[];
  settings: {
    announcement_text: string;
    announcement_enabled: boolean;
    registrations_enabled: boolean;
    maintenance_mode: boolean;
  } | null;
  feedback: AdminFeedbackRow[];
  audit_logs: AdminAuditLogRow[];
}

export default async function AdminPage() {
  const member = await requireAuthenticatedMember("/login?next=/admin");
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.rpc("get_admin_overview");
  if (error || !data) {
    // Non-admins always receive a clean 404 (never reveals admin route exists)
    notFound();
  }

  const overview = data as AdminOverview;
  const { stats, members, groups, settings, feedback = [], audit_logs = [] } = overview;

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
            {stats.total_users} total · {stats.suspended_users} suspended · {stats.deleted_users} deleted
          </p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-medium text-text-muted">Recent Sign-ups</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            +{stats.new_users_7d}
          </p>
          <p className="text-[11px] text-text-muted">
            7d · +{stats.new_users_30d} in 30d
          </p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-medium text-text-muted">Groups / Hangouts</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {stats.total_groups} / {stats.total_hangouts}
          </p>
          <p className="text-[11px] text-text-muted">
            {stats.total_expenses} expenses · {stats.total_loans} loans
          </p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-medium text-text-muted">Open Feedback</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
            {stats.open_feedback}
          </p>
          <p className="text-[11px] text-text-muted">
            {feedback.length} total report{feedback.length === 1 ? "" : "s"}
          </p>
        </Card>
      </section>

      {/* App settings */}
      <Card padding="md" className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>App Controls</CardTitle>
            <CardDescription>
              Live banner, registration switch & maintenance mode.
            </CardDescription>
          </div>
        </CardHeader>
        <AppSettingsForm
          announcementText={settings?.announcement_text ?? ""}
          announcementEnabled={settings?.announcement_enabled ?? false}
          registrationsEnabled={settings?.registrations_enabled ?? true}
          maintenanceMode={settings?.maintenance_mode ?? false}
        />
      </Card>

      <AdminDashboardClient
        currentUserId={member.id}
        stats={stats}
        members={members}
        groups={groups}
        feedback={feedback}
        auditLogs={audit_logs}
      />
    </div>
  );
}
