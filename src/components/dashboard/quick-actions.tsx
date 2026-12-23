"use client";

import { useState } from "react";
import { ArrowLeftRight, CalendarPlus, Plus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { StatusIndicator } from "@/components/ui/status-indicator";

type SheetAction = "expense" | "hangout" | "group" | "settle" | null;

const ACTION_META: Record<
  Exclude<SheetAction, null>,
  { title: string; description: string; primaryField: string; placeholder: string }
> = {
  expense: {
    title: "Add expense (Preview)",
    description: "Mobile bottom-sheet preview. No expenses are saved in Phase 1.",
    primaryField: "Expense title",
    placeholder: "e.g., Dinner at Park Street",
  },
  hangout: {
    title: "New hangout (Preview)",
    description: "Plan an outing or weekend trip to group shared bills.",
    primaryField: "Hangout name",
    placeholder: "e.g., Kandy Road Trip",
  },
  group: {
    title: "Create group (Preview)",
    description: "Organize friends, housemates, or trip crews in LKR.",
    primaryField: "Group name",
    placeholder: "e.g., Colombo Flatmates",
  },
  settle: {
    title: "Record settlement (Preview)",
    description: "Log repayments once live calculations are enabled in Phase 2.",
    primaryField: "Recipient name",
    placeholder: "e.g., Sahan Silva",
  },
};

export function QuickActions() {
  const [activeSheet, setActiveSheet] = useState<SheetAction>(null);
  const current = activeSheet ? ACTION_META[activeSheet] : null;

  return (
    <section aria-label="Quick actions" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">
          Quick actions
        </h2>
        <span className="text-xs text-text-muted">UI preview</span>
      </div>

      {/* 2x2 grid on phones (thumb-friendly, zero horizontal scrolling), 4 columns on desktop */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <Button
          variant="primary"
          size="md"
          fullWidth
          onClick={() => setActiveSheet("expense")}
          className="justify-start px-3.5"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="truncate">Add expense</span>
        </Button>

        <Button
          variant="outline"
          size="md"
          fullWidth
          onClick={() => setActiveSheet("hangout")}
          className="justify-start px-3.5"
        >
          <CalendarPlus className="h-4 w-4 shrink-0 text-brand" />
          <span className="truncate">New hangout</span>
        </Button>

        <Button
          variant="outline"
          size="md"
          fullWidth
          onClick={() => setActiveSheet("group")}
          className="justify-start px-3.5"
        >
          <UserPlus className="h-4 w-4 shrink-0 text-brand" />
          <span className="truncate">New group</span>
        </Button>

        <Button
          variant="outline"
          size="md"
          fullWidth
          onClick={() => setActiveSheet("settle")}
          className="justify-start px-3.5"
        >
          <ArrowLeftRight className="h-4 w-4 shrink-0 text-brand" />
          <span className="truncate">Settle up</span>
        </Button>
      </div>

      <Sheet
        open={Boolean(activeSheet)}
        onClose={() => setActiveSheet(null)}
        title={current?.title ?? ""}
        description={current?.description}
      >
        {current ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveSheet(null);
            }}
            className="space-y-4"
          >
            <Input
              label={current.primaryField}
              placeholder={current.placeholder}
              disabled
            />
            {activeSheet === "expense" || activeSheet === "settle" ? (
              <Input
                label="Amount (LKR)"
                placeholder="0"
                inputMode="decimal"
                disabled
                helperText="Calculation and validation arrive with Supabase in Phase 2."
              />
            ) : (
              <Input
                label="Default currency"
                value="LKR — Sri Lankan Rupee"
                readOnly
                disabled
              />
            )}

            <div className="flex items-center justify-between rounded-xl bg-surface-muted px-3.5 py-2.5">
              <StatusIndicator
                label="Read-only Phase 1 form preview"
                tone="warning"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                fullWidth
                onClick={() => setActiveSheet(null)}
              >
                Close
              </Button>
              <Button type="button" variant="primary" fullWidth disabled>
                Available in Phase 2
              </Button>
            </div>
          </form>
        ) : null}
      </Sheet>
    </section>
  );
}
