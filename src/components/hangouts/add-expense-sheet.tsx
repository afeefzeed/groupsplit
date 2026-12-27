"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { AlertCircle, Camera, CheckCircle2, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import {
  formatLKRMinor,
  parseLKRToMinor,
  splitExpenseEquallyMinor,
} from "@/lib/domain/money";
import { parseQuickExpense } from "@/lib/domain/quick-expense-parser";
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
  const [quickText, setQuickText] = useState("");
  const [quickHint, setQuickHint] = useState<string | null>(null);
  const [amountInput, setAmountInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [scanningBill, setScanningBill] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [paidById, setPaidById] = useState(currentUserId);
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
    setQuickText("");
    setQuickHint(null);
    setAmountInput("");
    setTitleInput("");
    setNotesInput("");
    setPaidById(currentUserId);
    setSelectedIds(participants.map((p) => p.id));
    setDismissedSuccess(true);
    setOpen(true);
  }

  async function handleBillFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setScanningBill(true);
    setQuickHint("Reading bill photo...");
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/scan-bill", { method: "POST", body });
      const data = (await res.json()) as {
        title?: string | null;
        amount?: string | null;
        notes?: string | null;
        error?: string;
      };

      if (!res.ok) {
        setQuickHint(data.error ?? "Could not scan the bill right now.");
        return;
      }

      const applied: string[] = [];
      if (data.amount) {
        setAmountInput(data.amount);
        applied.push(`LKR ${data.amount}`);
      }
      if (data.title) {
        setTitleInput(data.title);
        applied.push(data.title);
      }
      if (data.notes) {
        setNotesInput(data.notes);
      }
      setQuickHint(
        applied.length > 0
          ? `Scanned: ${applied.join(" · ")}`
          : "Couldn't spot the total clearly — please check manually.",
      );
    } catch {
      setQuickHint("Could not reach the bill scanner right now.");
    } finally {
      setScanningBill(false);
    }
  }

  function handleQuickFill() {
    const parsed = parseQuickExpense(quickText, participants, currentUserId);
    const applied: string[] = [];

    if (parsed.amount) {
      setAmountInput(parsed.amount);
      applied.push(`LKR ${parsed.amount}`);
    }
    if (parsed.title) {
      setTitleInput(parsed.title);
      applied.push(parsed.title);
    }
    if (parsed.paidById) {
      setPaidById(parsed.paidById);
      const payer = participants.find((p) => p.id === parsed.paidById);
      if (payer) applied.push(`paid by ${payer.displayName.split(" ")[0]}`);
    }
    if (parsed.participantIds.length > 0) {
      setSelectedIds(parsed.participantIds);
      applied.push(`${parsed.participantIds.length} people`);
    }

    setQuickHint(
      applied.length > 0
        ? `Filled: ${applied.join(" · ")}`
        : "Try: Paid 4500 for dinner with Zimam",
    );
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

            {/* Smart Type-to-Add quick parser + Bill photo scanner */}
            <div className="rounded-xl border border-brand/25 bg-brand-soft/40 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-soft-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-brand" />
                  Quick fill
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handleBillFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isPending || scanningBill}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-brand" />
                  {scanningBill ? "Scanning..." : "Scan bill"}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleQuickFill();
                    }
                  }}
                  placeholder="e.g., Paid 4500 for dinner with Zimam"
                  aria-label="Quick fill expense"
                  disabled={isPending}
                  className="min-h-11 flex-1 min-w-0 rounded-[var(--radius-control)] border border-border bg-card px-3 text-sm text-foreground placeholder:text-text-muted focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/25"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="min-h-11 shrink-0"
                  disabled={isPending || !quickText.trim()}
                  onClick={handleQuickFill}
                >
                  Fill
                </Button>
              </div>
              {quickHint ? (
                <p className="text-[11px] text-text-secondary">{quickHint}</p>
              ) : null}
            </div>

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
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              required
              disabled={isPending}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                name="paidBy"
                label="Paid by"
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
                required
              >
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
              placeholder="Item breakdown or split detail"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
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
