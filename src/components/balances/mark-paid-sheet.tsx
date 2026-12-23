"use client";

import { useActionState, useState } from "react";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { formatLKRMinor } from "@/lib/domain/money";
import {
  claimPaymentAction,
  type SettlementActionState,
} from "@/lib/settlements/actions";

export interface PaymentGroupOption {
  groupId: string;
  groupName: string;
  maxAmountMinor: number;
}

const initialState: SettlementActionState = { status: "idle" };

export function MarkAsPaidButton({
  groups,
  toUserId,
  toName,
  hasPendingClaim = false,
}: {
  groups: PaymentGroupOption[];
  toUserId: string;
  toName: string;
  hasPendingClaim?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [selectedGroupId, setSelectedGroupId] = useState(groups[0]?.groupId ?? "");
  const [state, formAction, isPending] = useActionState(
    claimPaymentAction,
    initialState,
  );

  const activeGroup =
    groups.find((g) => g.groupId === selectedGroupId) ?? groups[0];
  if (!activeGroup) return null;

  const defaultAmount = (activeGroup.maxAmountMinor / 100).toFixed(2);
  const isSuccess = state.status === "success";
  const showPendingState = hasPendingClaim || isSuccess;

  function handleOpen() {
    setSelectedGroupId(groups[0]?.groupId ?? "");
    setFormKey((k) => k + 1);
    setOpen(true);
  }

  return (
    <>
      {showPendingState ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled
          className="bg-surface-muted text-text-muted border-border opacity-90"
        >
          <Clock className="h-3.5 w-3.5" />
          Mark as Paid
        </Button>
      ) : (
        <Button variant="primary" size="sm" onClick={handleOpen}>
          Mark as Paid
        </Button>
      )}

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={`Pay ${toName}`}
        description={`${activeGroup.groupName} · Outstanding: ${formatLKRMinor(activeGroup.maxAmountMinor)}`}
      >
        {isSuccess ? (
          <div className="space-y-4 py-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-positive-soft text-positive">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-foreground">
              {state.message ?? "Payment claim sent."}
            </p>
            <Button variant="primary" fullWidth onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form key={formKey} action={formAction} className="space-y-4">
            <input type="hidden" name="groupId" value={activeGroup.groupId} />
            <input type="hidden" name="toUserId" value={toUserId} />

            {state.status === "error" && state.message ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <p>{state.message}</p>
              </div>
            ) : null}

            {groups.length > 1 ? (
              <Select
                label="Group"
                value={activeGroup.groupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                disabled={isPending}
              >
                {groups.map((g) => (
                  <option key={g.groupId} value={g.groupId}>
                    {g.groupName} ({formatLKRMinor(g.maxAmountMinor)})
                  </option>
                ))}
              </Select>
            ) : null}

            <Input
              key={`amount-${activeGroup.groupId}`}
              name="amount"
              label="Amount paid (LKR)"
              inputMode="decimal"
              defaultValue={defaultAmount}
              helperText={`Partial payments allowed (up to ${formatLKRMinor(activeGroup.maxAmountMinor)}). No receipt upload needed.`}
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
              Your balance will only decrease once{" "}
              <strong className="text-foreground">{toName}</strong> taps{" "}
              <strong>Confirm Received</strong>.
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
        )}
      </Sheet>
    </>
  );
}
