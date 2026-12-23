"use client";

import { useActionState, useState } from "react";
import { AlertCircle, CheckCircle2, HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { formatLKRMinor } from "@/lib/domain/money";
import { recordLoanRepaymentAction, type LoanActionState } from "@/lib/loans/actions";

const initialState: LoanActionState = { status: "idle" };

export function RecordRepaymentSheetButton({
  loanId,
  availableMinor,
  pendingReservedMinor,
}: {
  loanId: string;
  availableMinor: number;
  pendingReservedMinor: number;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [state, formAction, isPending] = useActionState(
    recordLoanRepaymentAction,
    initialState,
  );

  const disabled = availableMinor <= 0;

  return (
    <>
      <Button
        type="button"
        variant="primary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <HandCoins className="h-4 w-4" />
        Record repayment
      </Button>

      <Sheet
        open={open}
        onClose={() => {
          if (!isPending) setOpen(false);
        }}
        title="Record loan repayment"
        description={`Available to claim: ${formatLKRMinor(availableMinor)}${
          pendingReservedMinor > 0
            ? ` (${formatLKRMinor(pendingReservedMinor)} reserved by pending claims)`
            : ""
        }.`}
      >
        {state.status === "success" ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-xl border border-positive/25 bg-positive-soft p-3 text-xs font-medium text-positive">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{state.message}</p>
            </div>
            <Button
              type="button"
              variant="primary"
              fullWidth
              onClick={() => {
                setAmount("");
                setNote("");
                setOpen(false);
              }}
            >
              Done
            </Button>
          </div>
        ) : (
          <form action={formAction} className="space-y-4">
            <input type="hidden" name="loanId" value={loanId} />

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
              name="amount"
              label="Repayment amount (LKR)"
              placeholder="e.g., 2500"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              disabled={isPending}
              helperText={`Maximum available: ${formatLKRMinor(availableMinor)}`}
            />

            <Input
              name="note"
              label="Note (optional)"
              placeholder="e.g., Cash handed over / Bank transfer ref"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={isPending}
            />

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                fullWidth
                disabled={isPending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" fullWidth disabled={isPending}>
                {isPending ? "Submitting..." : "Submit repayment claim"}
              </Button>
            </div>
          </form>
        )}
      </Sheet>
    </>
  );
}
