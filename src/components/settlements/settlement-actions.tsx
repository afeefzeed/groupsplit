"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  cancelPaymentClaimAction,
  respondPaymentClaimAction,
} from "@/lib/settlements/actions";

export function SettlementResponseButtons({
  settlementId,
}: {
  settlementId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function decide(decision: "confirmed" | "rejected") {
    setBusy(true);
    setMsg(null);
    const res = await respondPaymentClaimAction(settlementId, decision);
    setBusy(false);
    if (res.message) setMsg(res.message);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={busy}
          onClick={() => decide("confirmed")}
        >
          <Check className="h-4 w-4" />
          Confirm Received
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={busy}
          onClick={() => decide("rejected")}
        >
          <X className="h-4 w-4" />
          Reject Payment
        </Button>
      </div>
      {msg ? <p className="text-xs text-text-secondary">{msg}</p> : null}
    </div>
  );
}

export function CancelClaimButton({ settlementId }: { settlementId: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setMsg(null);
    const res = await cancelPaymentClaimAction(settlementId);
    setBusy(false);
    if (res.message) setMsg(res.message);
  }

  return (
    <div className="space-y-1.5">
      <Button variant="outline" size="sm" disabled={busy} onClick={cancel}>
        Cancel claim
      </Button>
      {msg ? <p className="text-xs text-text-secondary">{msg}</p> : null}
    </div>
  );
}
