"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { deleteAccountAction, type ActionState } from "@/lib/auth/actions";
import { formatLKRMinor } from "@/lib/domain/money";

const initialState: ActionState = { status: "idle" };

export interface DeleteAccountCardProps {
  totalToGiveMinor: number;
  totalToReceiveMinor: number;
  loanToGiveMinor: number;
  loanToReceiveMinor: number;
  pendingCount: number;
  pendingLoanRepaymentCount: number;
  soloAdminGroupNames: string[];
}

export function DeleteAccountCard({
  totalToGiveMinor,
  totalToReceiveMinor,
  loanToGiveMinor,
  loanToReceiveMinor,
  pendingCount,
  pendingLoanRepaymentCount,
  soloAdminGroupNames,
}: DeleteAccountCardProps) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [state, formAction, isPending] = useActionState(
    deleteAccountAction,
    initialState,
  );

  const hasLoans = loanToGiveMinor > 0 || loanToReceiveMinor > 0;
  const hasBalances = totalToGiveMinor > 0 || totalToReceiveMinor > 0 || hasLoans;
  const hasPending = pendingCount > 0 || pendingLoanRepaymentCount > 0;
  const hasSoloAdmin = soloAdminGroupNames.length > 0;
  const canDelete = !hasBalances && !hasPending && !hasSoloAdmin;

  return (
    <>
      <Card padding="md" className="space-y-4 border-negative/25">
        <CardHeader className="mb-0">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-negative-soft text-negative">
              <Trash2 className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <CardTitle>Delete account</CardTitle>
              <CardDescription>
                Permanently close your GroupSplit account. Every balance must be{" "}
                <strong className="text-foreground">LKR 0.00</strong> first, and
                your group members will be notified.
              </CardDescription>
            </div>
          </div>
          <Badge variant={canDelete ? "neutral" : "negative"}>
            {canDelete ? "Eligible" : "Blocked"}
          </Badge>
        </CardHeader>

        {/* Live eligibility checklist */}
        <ul className="space-y-2 rounded-xl border border-border bg-surface-muted/50 p-3.5 text-xs">
          <li className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-text-secondary">
              {totalToGiveMinor === 0 ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-positive" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-negative" />
              )}
              I Have to Give
            </span>
            <span
              className={`font-semibold tabular-nums ${
                totalToGiveMinor === 0 ? "text-positive" : "text-negative"
              }`}
            >
              {formatLKRMinor(totalToGiveMinor)}
            </span>
          </li>

          <li className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-text-secondary">
              {totalToReceiveMinor === 0 ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-positive" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-negative" />
              )}
              They Have to Give Me
            </span>
            <span
              className={`font-semibold tabular-nums ${
                totalToReceiveMinor === 0 ? "text-positive" : "text-negative"
              }`}
            >
              {formatLKRMinor(totalToReceiveMinor)}
            </span>
          </li>

          <li className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-text-secondary">
              {pendingCount === 0 ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-positive" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-negative" />
              )}
              Pending payment claims
            </span>
            <span
              className={`font-semibold tabular-nums ${
                pendingCount === 0 ? "text-positive" : "text-negative"
              }`}
            >
              {pendingCount}
            </span>
          </li>

          <li className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-text-secondary">
              {loanToGiveMinor === 0 && loanToReceiveMinor === 0 ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-positive" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-negative" />
              )}
              Active personal loans
            </span>
            <span
              className={`font-semibold tabular-nums ${
                loanToGiveMinor === 0 && loanToReceiveMinor === 0
                  ? "text-positive"
                  : "text-negative"
              }`}
            >
              {formatLKRMinor(loanToGiveMinor + loanToReceiveMinor)}
            </span>
          </li>

          {pendingLoanRepaymentCount > 0 ? (
            <li className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-text-secondary">
                <AlertCircle className="h-4 w-4 shrink-0 text-negative" />
                Pending loan repayments
              </span>
              <span className="font-semibold tabular-nums text-negative">
                {pendingLoanRepaymentCount}
              </span>
            </li>
          ) : null}

          {hasSoloAdmin ? (
            <li className="flex items-start gap-2 pt-1 text-negative">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Transfer admin ownership first in:{" "}
                <strong>{soloAdminGroupNames.join(", ")}</strong>.
              </span>
            </li>
          ) : null}
        </ul>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="danger"
            fullWidth
            className="sm:w-auto"
            disabled={!canDelete}
            onClick={() => {
              setConfirmText("");
              setOpen(true);
            }}
          >
            <Trash2 className="h-4 w-4" />
            Delete account
          </Button>
          {hasBalances ? (
            <Link
              href="/balances"
              className={buttonClasses({ variant: "soft", size: "md", fullWidth: true, className: "sm:w-auto" })}
            >
              Settle balances
            </Link>
          ) : null}
          {hasPending ? (
            <Link
              href="/settlements"
              className={buttonClasses({ variant: "outline", size: "md", fullWidth: true, className: "sm:w-auto" })}
            >
              Review pending claims
            </Link>
          ) : null}
        </div>
      </Card>

      <Sheet
        open={open}
        onClose={() => {
          if (!isPending) setOpen(false);
        }}
        title="Delete your account?"
        description="This action permanently disables your account and notifies all members in your groups. Past expense records remain preserved as 'Deleted Member' so group totals stay balanced."
      >
        <form action={formAction} className="space-y-4">
          {state.status === "error" && state.message ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{state.message}</p>
            </div>
          ) : null}

          <Input
            name="confirmation"
            label='Type "DELETE" to confirm'
            placeholder="DELETE"
            autoComplete="off"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            required
            error={state.fieldErrors?.confirmation}
            disabled={isPending}
          />

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              fullWidth
              className="sm:w-auto"
              disabled={isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              fullWidth
              className="sm:w-auto"
              disabled={isPending || confirmText.trim() !== "DELETE"}
            >
              <Trash2 className="h-4 w-4" />
              {isPending ? "Deleting account..." : "Permanently delete"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
