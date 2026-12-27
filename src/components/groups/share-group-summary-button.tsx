"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ShareGroupSummaryButton({ summaryText }: { summaryText: string }) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ text: summaryText });
        return;
      } catch {
        // Fallback to clipboard copy if user cancels or share sheet unavailable
      }
    }

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <Button type="button" variant="outline" onClick={handleShare}>
      {copied ? (
        <>
          <Check className="h-4 w-4 text-positive" />
          Copied
        </>
      ) : (
        <>
          <Share2 className="h-4 w-4" />
          Summary
        </>
      )}
    </Button>
  );
}
