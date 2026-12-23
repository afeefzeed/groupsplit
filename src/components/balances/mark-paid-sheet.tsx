"use client";

import { useActionState, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { formatLKRMinor } from "@/lib/domain/money";
import {
  claimPaymentAction,
  type SettlementActionState,
} from "@/lib/settlements/actions";

const initialState: SettlementActionState = { status: "idle" };

export function MarkAsPaidButton({
  groupId,
  groupName,
  toUserId,
  toName,
  maxAmountMinor,
}: {
  groupId: string;
  groupName: string;
  toUserId: string;
  toName: string;
  maxAmountMinor: number;
}) {
  const [open, setOpen] = useState(false);
  const defaultAmount = (maxAmountMinor / 100).toFixed(2);
  const [state, formAction, isPending] = useActionState(
    claimPaymentAction,
    initialState,
  );

  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        Mark as Paid
      </Button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={`Pay ${toName}`}
        description={`${groupName} · Outstanding: ${formatLKRMinor(maxAmountMinor)}`}
      >
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="toUserId" value={toUserId} />

          {state.message ? (
            <div
              role={state.status === "error" ? "alert" : "status"}
              className={
                state.status === "error"
                  ? "flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
                  : "flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive"
              }
            >
              {state.status === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <p>{state.message}</p>
            </div>
          ) : null}

          <Input
            name="amount"
            label="Amount paid (LKR)"
            inputMode="decimal"
            defaultValue={defaultAmount}
            helperText={`Partial payments allowed (up to ${formatLKRMinor(maxAmountMinor)}). No receipt upload needed.`}
            required
            className="text-xl font-semibold tabular-nums"
            disabled={isPending}
          />

          <Input
            name="note"
            label="Note (optional)"
            placeholder="e.g., Cash or bank transfer"
            disabled={isPending}
          />

          <p className="rounded-xl bg-surface-muted px-3 py-2.5 text-xs text-text-secondary leading-relaxed">
            Your balance will only decrease once <strong className="text-foreground">{toName}</strong>{" "}
            taps <strong>Confirm Received</strong>.
          </p>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" fullWidth disabled={isPending}>
              {isPending ? "Submitting..." : "Submit payment claim"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
