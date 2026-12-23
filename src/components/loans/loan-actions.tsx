"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  cancelLoanRepaymentAction,
  cancelPendingLoanAction,
  respondLoanRepaymentAction,
  respondToLoanAction,
} from "@/lib/loans/actions";

export function LoanAcknowledgementActions({ loanId }: { loanId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handle = (decision: "acknowledged" | "disputed") => {
    setError(null);
    startTransition(async () => {
      const res = await respondToLoanAction(loanId, decision);
      if (res.status === "error") setError(res.message ?? "Action failed.");
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="primary" size="sm" disabled={pending} onClick={() => handle("acknowledged")}>
          <Check className="h-4 w-4" />
          Acknowledge loan
        </Button>
        <Button type="button" variant="danger" size="sm" disabled={pending} onClick={() => handle("disputed")}>
          <X className="h-4 w-4" />
          Dispute
        </Button>
      </div>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}

export function RepaymentResponseActions({
  repaymentId,
  loanId,
}: {
  repaymentId: string;
  loanId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handle = (decision: "confirmed" | "rejected") => {
    setError(null);
    startTransition(async () => {
      const res = await respondLoanRepaymentAction(repaymentId, loanId, decision);
      if (res.status === "error") setError(res.message ?? "Action failed.");
    });
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5">
        <Button type="button" variant="primary" size="sm" disabled={pending} onClick={() => handle("confirmed")}>
          <Check className="h-3.5 w-3.5" />
          Confirm
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => handle("rejected")}>
          <X className="h-3.5 w-3.5" />
          Reject
        </Button>
      </div>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}

export function CancelRepaymentButton({
  repaymentId,
  loanId,
}: {
  repaymentId: string;
  loanId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleCancel = () => {
    setError(null);
    startTransition(async () => {
      const res = await cancelLoanRepaymentAction(repaymentId, loanId);
      if (res.status === "error") setError(res.message ?? "Could not cancel.");
    });
  };

  return (
    <div className="space-y-1">
      <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={handleCancel}>
        <X className="h-3.5 w-3.5" />
        {pending ? "Cancelling..." : "Cancel"}
      </Button>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}

export function CancelPendingLoanButton({ loanId }: { loanId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleCancel = () => {
    setError(null);
    startTransition(async () => {
      const res = await cancelPendingLoanAction(loanId);
      if (res.status === "error") {
        setError(res.message ?? "Could not cancel loan.");
        setConfirming(false);
      }
    });
  };

  if (confirming) {
    return (
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="danger" className="min-h-11" disabled={pending} onClick={handleCancel}>
          {pending ? "Cancelling..." : "Confirm cancel"}
        </Button>
        <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={pending} onClick={() => setConfirming(false)}>
          Keep
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => setConfirming(true)}>
        <X className="h-3.5 w-3.5" />
        Cancel loan
      </Button>
      {error ? <p className="text-xs text-negative">{error}</p> : null}
    </div>
  );
}
