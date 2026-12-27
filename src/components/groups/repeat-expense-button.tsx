"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Repeat2 } from "lucide-react";
import { repeatExpenseAction } from "@/lib/expenses/actions";

export function RepeatExpenseButton({ expenseId }: { expenseId: string }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleRepeat() {
    startTransition(async () => {
      const res = await repeatExpenseAction(expenseId);
      if (res.status === "success") {
        setDone(true);
        router.refresh();
        setTimeout(() => setDone(false), 2000);
      }
    });
  }

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={handleRepeat}
      aria-label="Add this expense again for today"
      className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-text-secondary transition-colors hover:bg-surface-muted hover:text-foreground disabled:opacity-60"
    >
      {done ? (
        <>
          <Check className="h-3 w-3 text-positive" />
          Added
        </>
      ) : (
        <>
          <Repeat2 className="h-3 w-3" />
          {isPending ? "Adding..." : "Repeat"}
        </>
      )}
    </button>
  );
}
