import { KeyRound, Palette, ShieldCheck, Wallet } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ThemeSwitcher } from "@/components/layout/theme-switcher";
import {
  ChangePinForm,
  SignOutButton,
  UpdateProfileForm,
} from "@/components/settings/account-forms";
import { ConnectGoogleCard } from "@/components/settings/connect-google-card";
import { DeleteAccountCard } from "@/components/settings/delete-account-card";
import { FeedbackCard } from "@/components/settings/feedback-card";
import { NotificationsPermissionCard } from "@/components/settings/notifications-permission-card";
import { RecoveryCodesCard } from "@/components/settings/recovery-codes-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import { loadUserLedgerSnapshot } from "@/lib/data/live-queries";
import {
  calculatePersonalLoanTotals,
  type LoanRecord,
  type LoanRepaymentRecord,
} from "@/lib/domain/loans";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Settings",
};

const LINK_ERROR_MESSAGES: Record<string, string> = {
  identity_already_exists:
    "This Gmail account is already registered as a separate GroupSplit account. Sign out and use Sign in with Google, or link a different Gmail.",
  manual_linking_disabled:
    "Manual account linking is disabled in Supabase Auth settings.",
  access_denied: "Google connection was cancelled before completing.",
  oauth_failed: "Could not complete Google linking. Please try again.",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ link_error?: string }>;
}) {
  const [member, supabase, params] = await Promise.all([
    requireAuthenticatedMember("/login?next=/settings"),
    createSupabaseServerClient(),
    searchParams,
  ]);
  const [
    {
      data: { user },
    },
    snapshot,
    loansRes,
    repaymentsRes,
    recoveryCountRes,
  ] = await Promise.all([
    supabase.auth.getUser(),
    loadUserLedgerSnapshot(member.id),
    supabase
      .from("personal_loans")
      .select("id, lender_user_id, borrower_user_id, principal_lkr_minor, status"),
    supabase
      .from("loan_repayments")
      .select("id, loan_id, amount_lkr_minor, status"),
    createSupabaseAdminClient()
      .from("recovery_codes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", member.id)
      .is("used_at", null),
  ]);

  const unusedRecoveryCodes = recoveryCountRes.error ? 0 : (recoveryCountRes.count ?? 0);

  const loanRecords: LoanRecord[] = loansRes.error
    ? []
    : (loansRes.data ?? []).map((l) => ({
        id: l.id,
        lenderUserId: l.lender_user_id,
        borrowerUserId: l.borrower_user_id,
        principalMinor: Number(l.principal_lkr_minor),
        status: l.status as LoanRecord["status"],
      }));
  const repaymentRecords: LoanRepaymentRecord[] = repaymentsRes.error
    ? []
    : (repaymentsRes.data ?? []).map((r) => ({
        id: r.id,
        loanId: r.loan_id,
        amountMinor: Number(r.amount_lkr_minor),
        status: r.status as LoanRepaymentRecord["status"],
      }));
  const loanTotals = calculatePersonalLoanTotals(
    member.id,
    loanRecords,
    repaymentRecords,
  );
  const myLoanIds = new Set(loanRecords.map((l) => l.id));
  const pendingLoanRepaymentCount = repaymentRecords.filter(
    (r) => r.status === "pending" && myLoanIds.has(r.loanId),
  ).length;

  const pendingSettlementCount = snapshot.settlements.filter(
    (s) =>
      s.status === "pending" &&
      (s.from_user_id === member.id || s.to_user_id === member.id),
  ).length;

  // Identify multi-member groups where this user is the sole admin
  const multiMemberAdminGroups = snapshot.groups.filter(
    (g) => g.role === "admin" && g.memberCount > 1,
  );
  const soloAdminGroupNames: string[] = [];
  if (multiMemberAdminGroups.length > 0) {
    const { data: adminRows } = await supabase
      .from("group_members")
      .select("group_id, user_id")
      .in(
        "group_id",
        multiMemberAdminGroups.map((g) => g.id),
      )
      .eq("role", "admin");

    const adminCountByGroup = new Map<string, number>();
    for (const row of adminRows ?? []) {
      adminCountByGroup.set(
        row.group_id,
        (adminCountByGroup.get(row.group_id) ?? 0) + 1,
      );
    }
    for (const g of multiMemberAdminGroups) {
      if ((adminCountByGroup.get(g.id) ?? 0) <= 1) {
        soloAdminGroupNames.push(g.name);
      }
    }
  }

  const googleIdentity = user?.identities?.find(
    (identity) => identity.provider === "google",
  );
  const googleEmail =
    typeof googleIdentity?.identity_data?.email === "string"
      ? googleIdentity.identity_data.email
      : null;
  const linkCallbackError =
    params.link_error
      ? (LINK_ERROR_MESSAGES[params.link_error] ??
        `Could not connect Google (${params.link_error.slice(0, 80)}).`)
      : null;

  return (
    <div className="space-y-5 sm:space-y-6 max-w-3xl">
      <PageHeader
        title="Settings"
        description="Account, PIN & theme."
        actions={<StatusIndicator label={`@${member.username}`} tone="positive" />}
      />

      {/* Profile management */}
      <Card padding="md" className="space-y-4">
        <CardHeader className="mb-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-soft-foreground">
              {member.initials}
            </div>
            <div className="min-w-0">
              <CardTitle className="truncate">{member.displayName}</CardTitle>
              <CardDescription className="truncate">
                Active across all groups
              </CardDescription>
            </div>
          </div>
          <Badge variant="positive">Active</Badge>
        </CardHeader>

        <UpdateProfileForm
          displayName={member.displayName}
          username={member.username}
        />
      </Card>

      {/* Connected Gmail / Google account */}
      <ConnectGoogleCard
        isLinked={Boolean(googleIdentity)}
        linkedEmail={googleEmail}
        callbackError={linkCallbackError}
      />

      {/* PIN security */}
      <Card padding="md" className="space-y-4">
        <CardHeader className="mb-0">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
              <KeyRound className="h-[18px] w-[18px]" />
            </span>
            <div>
              <CardTitle>Change PIN</CardTitle>
              <CardDescription>
                Verify your current PIN to choose a new 4–6 digit PIN. Stored
                securely with salted scrypt hashing.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <ChangePinForm />
      </Card>

      {/* One-time PIN recovery codes */}
      <RecoveryCodesCard unusedCount={unusedRecoveryCodes} />

      {/* Device notifications (PWA / Browser) */}
      <NotificationsPermissionCard />

      {/* Appearance */}
      <Card padding="md" className="space-y-4">
        <CardHeader className="mb-0">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
              <Palette className="h-[18px] w-[18px]" />
            </span>
            <div>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>
                Choose light, dark, or match your device setting. Persisted
                automatically.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <ThemeSwitcher variant="segmented" />
      </Card>

      {/* Default currency */}
      <Card padding="md" className="space-y-3">
        <CardHeader className="mb-0">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-text-secondary">
              <Wallet className="h-[18px] w-[18px]" />
            </span>
            <div>
              <CardTitle>Default currency</CardTitle>
              <CardDescription>
                Sri Lankan Rupees (LKR) is the default currency for all groups
                and hangouts.
              </CardDescription>
            </div>
          </div>
          <Badge variant="brand">LKR</Badge>
        </CardHeader>
      </Card>

      {/* Feedback & Bug Report */}
      <FeedbackCard />

      {/* Session & Sign out */}
      <Card padding="md" className="space-y-4">
        <CardHeader className="mb-0">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-text-secondary">
              <ShieldCheck className="h-[18px] w-[18px]" />
            </span>
            <div>
              <CardTitle>Session</CardTitle>
              <CardDescription>
                Sign out from this device. Your groups and account remain safe.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <SignOutButton fullWidth />
      </Card>

      {/* Account deletion (requires LKR 0.00 across all groups & loans) */}
      <DeleteAccountCard
        totalToGiveMinor={snapshot.totalToGiveMinor}
        totalToReceiveMinor={snapshot.totalToReceiveMinor}
        loanToGiveMinor={loanTotals.borrowedOutstandingMinor}
        loanToReceiveMinor={loanTotals.lentOutstandingMinor}
        pendingCount={pendingSettlementCount}
        pendingLoanRepaymentCount={pendingLoanRepaymentCount}
        soloAdminGroupNames={soloAdminGroupNames}
      />
    </div>
  );
}
