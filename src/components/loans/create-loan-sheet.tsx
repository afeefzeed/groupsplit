"use client";

import { useActionState, useState } from "react";
import { AlertCircle, HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { createLoanAction, type LoanActionState } from "@/lib/loans/actions";
import { cn } from "@/lib/utils/cn";
import { getTodaySLDate } from "@/lib/utils/date";

const initialState: LoanActionState = { status: "idle" };

export interface LoanFriendOption {
  id: string;
  displayName: string;
  username: string;
}

export function CreateLoanSheetButton({
  friends,
  defaultFriendId,
  label = "+ Loan",
  variant = "primary",
  size = "md",
  fullWidth = false,
}: {
  friends: LoanFriendOption[];
  defaultFriendId?: string;
  label?: string;
  variant?: "primary" | "soft" | "outline";
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"lent" | "borrowed">("lent");
  const [friendId, setFriendId] = useState(defaultFriendId ?? friends[0]?.id ?? "");
  const [state, formAction, isPending] = useActionState(createLoanAction, initialState);

  const today = getTodaySLDate();
  const selectedFriend = friends.find((f) => f.id === friendId);

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        fullWidth={fullWidth}
        disabled={friends.length === 0}
        onClick={() => setOpen(true)}
      >
        <HandCoins className="h-4 w-4" />
        {label}
      </Button>

      <Sheet
        open={open}
        onClose={() => {
          if (!isPending) setOpen(false);
        }}
        title="Record personal loan"
        description="Separate from shared expenses. Your friend will be notified to acknowledge or dispute."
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

          <div
            role="radiogroup"
            aria-label="Loan direction"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-surface-muted p-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={direction === "lent"}
              onClick={() => setDirection("lent")}
              className={cn(
                "flex min-h-10 items-center justify-center rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                direction === "lent"
                  ? "bg-card text-positive shadow-sm"
                  : "text-text-muted hover:text-foreground",
              )}
            >
              I lent money
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={direction === "borrowed"}
              onClick={() => setDirection("borrowed")}
              className={cn(
                "flex min-h-10 items-center justify-center rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                direction === "borrowed"
                  ? "bg-card text-negative shadow-sm"
                  : "text-text-muted hover:text-foreground",
              )}
            >
              I borrowed money
            </button>
          </div>

          <input type="hidden" name="direction" value={direction} />

          <Select
            name="friendId"
            label="Friend"
            value={friendId}
            onChange={(e) => setFriendId(e.target.value)}
            required
          >
            {friends.map((f) => (
              <option key={f.id} value={f.id}>
                {f.displayName} (@{f.username})
              </option>
            ))}
          </Select>

          {/* Clear Lender / Borrower preview */}
          {selectedFriend ? (
            <div className="rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-xs text-text-secondary">
              {direction === "lent" ? (
                <p>
                  <strong className="text-foreground">Lender:</strong> You ·{" "}
                  <strong className="text-foreground">Borrower:</strong>{" "}
                  {selectedFriend.displayName}
                </p>
              ) : (
                <p>
                  <strong className="text-foreground">Lender:</strong>{" "}
                  {selectedFriend.displayName} ·{" "}
                  <strong className="text-foreground">Borrower:</strong> You
                </p>
              )}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              name="amount"
              label="Amount (LKR)"
              placeholder="e.g., 10000"
              inputMode="decimal"
              required
              disabled={isPending}
            />
            <Input
              name="loanDate"
              label="Loan date"
              type="date"
              defaultValue={today}
              required
              disabled={isPending}
            />
          </div>

          <Input
            name="description"
            label="Description"
            placeholder="e.g., Laptop repair advance"
            required
            disabled={isPending}
          />

          <Textarea
            name="notes"
            label="Notes (optional)"
            placeholder="Any repayment agreement or reminder"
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
              {isPending ? "Saving..." : "Record loan"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
