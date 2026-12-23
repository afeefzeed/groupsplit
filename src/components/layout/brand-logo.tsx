import { cn } from "@/lib/utils/cn";

export interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * GroupSplit official geometric emblem — "Balanced Split":
 * Two complementary split chambers separated by a clean diagonal channel
 * meeting at a central balance fulcrum node, symbolizing fair shared expenses.
 */
export function BrandLogo({ compact = false, className }: BrandLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div
        aria-hidden="true"
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-sm ring-1 ring-border/20"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6"
        >
          <path
            d="M32 13C21.5066 13 13 21.5066 13 32C13 36.3653 14.4721 40.3877 16.9465 43.6001L26.2 34.3466V28.4C26.2 27.185 27.185 26.2 28.4 26.2H34.3466L43.6001 16.9465C40.3877 14.4721 36.3653 13 32 13Z"
            fill="currentColor"
          />
          <path
            d="M47.0535 20.3999L37.8 29.6534V35.6C37.8 36.815 36.815 37.8 35.6 37.8H29.6534L20.3999 47.0535C23.6123 49.5279 27.6347 51 32 51C42.4934 51 51 42.4934 51 32C51 27.6347 49.5279 23.6123 47.0535 20.3999Z"
            fill="currentColor"
            fillOpacity="0.6"
          />
          <rect
            x="28.7"
            y="28.7"
            width="6.6"
            height="6.6"
            rx="1.8"
            transform="rotate(45 32 32)"
            fill="currentColor"
            fillOpacity="0.35"
          />
        </svg>
      </div>
      {!compact ? (
        <div className="flex flex-col leading-none">
          <span className="text-[16px] font-bold tracking-tight text-foreground">
            GroupSplit
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.16em] text-text-muted">
            Shared · LKR
          </span>
        </div>
      ) : null}
    </div>
  );
}
