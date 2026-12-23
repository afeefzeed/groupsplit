import { type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils/cn";

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  note?: string;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  note,
  className,
}: EmptyStateProps) {
  return (
    <Card
      variant="default"
      padding="lg"
      className={cn(
        "flex flex-col items-center justify-center text-center py-10 sm:py-14",
        className,
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-soft-foreground">
        {icon}
      </div>
      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-foreground max-w-sm">
        {title}
      </h2>
      <p className="mt-1.5 text-sm text-text-secondary leading-relaxed max-w-md">
        {description}
      </p>
      {action ? (
        <div className="mt-5 flex w-full max-w-xs flex-col sm:flex-row sm:max-w-none items-center justify-center gap-2.5">
          {action}
        </div>
      ) : null}
      {note ? (
        <p className="mt-4 text-xs text-text-muted max-w-sm">{note}</p>
      ) : null}
    </Card>
  );
}
