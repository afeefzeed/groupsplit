"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; isError: boolean } | null>(null);

  async function decide(decision: "confirmed" | "rejected") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await respondPaymentClaimAction(settlementId, decision);
      if (res.status === "error") {
        setMsg({ text: res.message ?? "Could not update payment claim.", isError: true });
      } else {
        setMsg({ text: res.message ?? "Payment updated.", isError: false });
        router.refresh();
      }
    } catch {
      setMsg({ text: "Network error. Please try again.", isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          className="min-h-11"
          disabled={busy}
          onClick={() => decide("confirmed")}
        >
          <Check className="h-4 w-4" />
          {busy ? "Processing..." : "Confirm Received"}
        </Button>
        <Button
          variant="danger"
          size="sm"
          className="min-h-11"
          disabled={busy}
          onClick={() => decide("rejected")}
        >
          <X className="h-4 w-4" />
          Reject Payment
        </Button>
      </div>
      {msg ? (
        <p
          role={msg.isError ? "alert" : "status"}
          className={`text-xs font-medium ${msg.isError ? "text-negative" : "text-positive"}`}
        >
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}

export function CancelClaimButton({ settlementId }: { settlementId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; isError: boolean } | null>(null);

  async function cancel() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await cancelPaymentClaimAction(settlementId);
      if (res.status === "error") {
        setMsg({ text: res.message ?? "Could not cancel claim.", isError: true });
      } else {
        setMsg({ text: res.message ?? "Claim cancelled.", isError: false });
        router.refresh();
      }
    } catch {
      setMsg({ text: "Network error. Please try again.", isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Button
        variant="outline"
        size="sm"
        className="min-h-11"
        disabled={busy}
        onClick={cancel}
      >
        {busy ? "Cancelling..." : "Cancel claim"}
      </Button>
      {msg ? (
        <p
          role={msg.isError ? "alert" : "status"}
          className={`text-xs font-medium ${msg.isError ? "text-negative" : "text-positive"}`}
        >
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
