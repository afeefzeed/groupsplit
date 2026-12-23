import { cn } from "@/lib/utils/cn";

export type StatusTone = "positive" | "negative" | "warning" | "neutral" | "brand";

export interface StatusIndicatorProps {
  label: string;
  tone?: StatusTone;
  pulse?: boolean;
  className?: string;
}

const dotClasses: Record<StatusTone, string> = {
  positive: "bg-positive",
  negative: "bg-negative",
  warning: "bg-warning",
  neutral: "bg-text-muted",
  brand: "bg-brand",
};

export function StatusIndicator({
  label,
  tone = "neutral",
  pulse = false,
  className,
}: StatusIndicatorProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-xs font-medium text-text-secondary",
        className,
      )}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {pulse ? (
          <span
            className={cn(
              "absolute inline-flex h-full w-full animate-ping rounded-full opacity-50",
              dotClasses[tone],
            )}
          />
        ) : null}
        <span
          className={cn("relative inline-flex h-2 w-2 rounded-full", dotClasses[tone])}
        />
      </span>
      <span>{label}</span>
    </span>
  );
}
