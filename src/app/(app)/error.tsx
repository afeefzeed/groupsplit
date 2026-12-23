"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function AppRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="py-10">
      <Card padding="lg" className="mx-auto max-w-md text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-negative-soft text-negative">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Could not load this screen
          </h2>
          <p className="text-sm text-text-secondary leading-relaxed">
            Check your connection and try again. Your saved groups and balances are safe.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <Button variant="primary" fullWidth onClick={reset}>
            <RotateCcw className="h-4 w-4" />
            Try again
          </Button>
          <Link
            href="/dashboard"
            className={buttonClasses({ variant: "outline", fullWidth: true })}
          >
            Dashboard
          </Link>
        </div>
      </Card>
    </div>
  );
}
