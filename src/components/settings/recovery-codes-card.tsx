"use client";

import { useState, useTransition } from "react";
import { AlertCircle, Check, Copy, KeyRound, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { generateRecoveryCodesAction } from "@/lib/auth/recovery-actions";

export function RecoveryCodesCard({ unusedCount }: { unusedCount: number }) {
  const [remaining, setRemaining] = useState(unusedCount);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleGenerate() {
    setError(null);
    setCopied(false);
    startTransition(async () => {
      const res = await generateRecoveryCodesAction();
      if (res.status === "error" || !res.codes) {
        setError(res.message ?? "Could not generate recovery codes.");
        return;
      }
      setCodes(res.codes);
      setRemaining(res.codes.length);
    });
  }

  async function handleCopy() {
    if (!codes) return;
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures on restricted devices
    }
  }

  return (
    <Card padding="md" className="space-y-4">
      <CardHeader className="mb-0">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground">
            <KeyRound className="h-[18px] w-[18px]" />
          </span>
          <div>
            <CardTitle>Recovery codes</CardTitle>
            <CardDescription>
              Save one-time codes so you can reset your PIN if you ever forget it.
            </CardDescription>
          </div>
        </div>
        <Badge variant={remaining > 0 ? "positive" : "warning"}>
          {remaining} left
        </Badge>
      </CardHeader>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-negative/25 bg-negative-soft p-3 text-xs font-medium text-negative"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      ) : null}

      {codes ? (
        <div className="space-y-3 rounded-xl border border-brand/25 bg-brand-soft/40 p-3.5">
          <p className="text-xs font-medium text-foreground">
            Save these now — each code works once and won&apos;t be shown again.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {codes.map((code) => (
              <code
                key={code}
                className="rounded-lg border border-border bg-card px-2.5 py-2 text-center font-mono text-xs font-semibold tracking-wider text-foreground"
              >
                {code}
              </code>
            ))}
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-positive" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy all codes
              </>
            )}
          </Button>
        </div>
      ) : null}

      <Button
        type="button"
        variant={remaining > 0 ? "outline" : "primary"}
        fullWidth
        className="sm:w-auto"
        disabled={isPending}
        onClick={handleGenerate}
      >
        <RefreshCw className="h-4 w-4" />
        {isPending
          ? "Generating..."
          : remaining > 0
            ? "Replace recovery codes"
            : "Generate recovery codes"}
      </Button>
    </Card>
  );
}
