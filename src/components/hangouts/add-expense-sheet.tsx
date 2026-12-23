"use client";

import { useActionState, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import {
  formatLKRMinor,
  parseLKRToMinor,
  splitExpenseEquallyMinor,
} from "@/lib/domain/money";
import {
  createExpenseAction,
  type ExpenseActionState,
} from "@/lib/expenses/actions";
import { getTodaySLDate } from "@/lib/utils/date";

const initialState: ExpenseActionState = { status: "idle" };

export function AddExpenseSheetButton({
  hangoutId,
  currentUserId,
  participants,
}: {
  hangoutId: string;
  currentUserId: string;
  participants: Array<{ id: string; displayName: string; username: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [dismissedSuccess, setDismissedSuccess] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>(
    participants.map((p) => p.id),
  );
  const [state, formAction, isPending] = useActionState(
    createExpenseAction,
    initialState,
  );

  const today = getTodaySLDate();
  const showSuccess = state.status === "success" && !dismissedSuccess;

  const sharePreview = useMemo(() => {
    try {
      const minor = parseLKRToMinor(amountInput);
      const splits = splitExpenseEquallyMinor(minor, selectedIds);
      const nameMap = new Map(participants.map((p) => [p.id, p.displayName]));
      return splits.map((s) => ({
        userId: s.userId,
        name: nameMap.get(s.userId) ?? "Member",
        shareMinor: s.shareMinor,
      }));
    } catch {
      return [];
    }
  }, [amountInput, selectedIds, participants]);

  function toggleParticipant(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handleOpen() {
    setAmountInput("");
    setSelectedIds(participants.map((p) => p.id));
    setDismissedSuccess(true);
    setOpen(true);
  }

  function handleSubmit() {
    setDismissedSuccess(false);
  }

  return (
    <>
      <Button variant="primary" onClick={handleOpen}>
        <Plus className="h-4 w-4" />
        Add expense
      </Button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Add shared expense"
        description="Amounts use exact LKR minor units (cents) with zero rounding drift."
      >
        {showSuccess ? (
          <div className="space-y-4 py-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-positive-soft text-positive">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-foreground">
              {state.message ?? "Expense added and split equally."}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <Button variant="outline" fullWidth onClick={handleOpen}>
                Add another
              </Button>
              <Button variant="primary" fullWidth onClick={() => setOpen(false)}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form action={formAction} onSubmit={handleSubmit} className="space-y-4">
            <input type="hidden" name="hangoutId" value={hangoutId} />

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
              label="Amount (LKR)"
              placeholder="0.00"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              required
              className="text-xl font-semibold tabular-nums"
              disabled={isPending}
            />

            <Input
              name="title"
              label="Expense title"
              placeholder="e.g., Dinner bill"
              required
              disabled={isPending}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select name="paidBy" label="Paid by" defaultValue={currentUserId} required>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </Select>
              <Input
                name="incurredOn"
                label="Date"
                type="date"
                defaultValue={today}
                required
                disabled={isPending}
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                Split equally among ({selectedIds.length})
              </p>
              <div className="space-y-1 rounded-xl border border-border bg-surface-muted/40 p-2">
                {participants.map((p) => (
                  <label
                    key={p.id}
                    className="flex min-h-11 items-center gap-3 rounded-lg px-2.5 cursor-pointer hover:bg-surface-muted"
                  >
                    <input
                      type="checkbox"
                      name="participantIds"
                      value={p.id}
                      checked={selectedIds.includes(p.id)}
                      onChange={() => toggleParticipant(p.id)}
                      className="h-4 w-4 accent-[var(--brand)] rounded"
                    />
                    <span className="text-sm font-medium text-foreground truncate">
                      {p.displayName}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {sharePreview.length > 0 ? (
              <div className="rounded-xl border border-brand/25 bg-brand-soft/60 p-3 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-soft-foreground">
                  Exact share preview
                </p>
                <ul className="space-y-1">
                  {sharePreview.map((s) => (
                    <li
                      key={s.userId}
                      className="flex items-center justify-between text-xs text-foreground"
                    >
                      <span className="truncate">{s.name}</span>
                      <span className="font-semibold tabular-nums">
                        {formatLKRMinor(s.shareMinor)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <Textarea
              name="description"
              label="Notes (optional)"
              placeholder="Receipt note or split detail"
              disabled={isPending}
            />

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                fullWidth
                onClick={() => setOpen(false)}
              >
                Close
              </Button>
              <Button
                type="submit"
                variant="primary"
                fullWidth
                disabled={isPending || selectedIds.length === 0}
              >
                {isPending ? "Saving..." : "Save expense"}
              </Button>
            </div>
          </form>
        )}
      </Sheet>
    </>
  );
}
