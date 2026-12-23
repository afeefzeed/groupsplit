"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reverseExpenseAction } from "@/lib/expenses/actions";

export function ReverseExpenseButton({
  expenseId,
  hangoutId,
}: {
  expenseId: string;
  hangoutId: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleReverse = () => {
    setError(null);
    startTransition(async () => {
      const res = await reverseExpenseAction(expenseId, hangoutId);
      if (res.status === "error") {
        setError(res.message ?? "Could not reverse expense.");
        setConfirming(false);
        return;
      }
      setConfirming(false);
      router.refresh();
    });
  };

  if (confirming) {
    return (
      <div className="flex items-center gap-1.5">
        <Button type="button" size="sm" variant="danger" disabled={pending} onClick={handleReverse}>
          {pending ? "Undoing..." : "Reverse"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
          Keep
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label="Reverse expense"
        onClick={() => setConfirming(true)}
      >
        <Undo2 className="h-3.5 w-3.5" />
        Undo
      </Button>
      {error ? <p className="text-[11px] text-negative">{error}</p> : null}
    </div>
  );
}
