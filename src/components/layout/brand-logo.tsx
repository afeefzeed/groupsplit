import { cn } from "@/lib/utils/cn";

export interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * GroupSplit custom geometric emblem:
 * Two interlocking rounded shapes representing shared expenses coming into balance.
 */
export function BrandLogo({ compact = false, className }: BrandLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div
        aria-hidden="true"
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-sm"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-5 w-5"
        >
          <path
            d="M4.5 9.5C4.5 6.73858 6.73858 4.5 9.5 4.5H13.5C15.1569 4.5 16.5 5.84315 16.5 7.5V9.5C16.5 12.2614 14.2614 14.5 11.5 14.5H7.5C5.84315 14.5 4.5 13.1569 4.5 11.5V9.5Z"
            fill="currentColor"
            fillOpacity="0.95"
          />
          <path
            d="M7.5 14.5C7.5 11.7386 9.73858 9.5 12.5 9.5H16.5C18.1569 9.5 19.5 10.8431 19.5 12.5V14.5C19.5 17.2614 17.2614 19.5 14.5 19.5H10.5C8.84315 19.5 7.5 18.1569 7.5 16.5V14.5Z"
            fill="currentColor"
            fillOpacity="0.45"
          />
        </svg>
      </div>
      {!compact ? (
        <div className="flex flex-col leading-none">
          <span className="text-[16px] font-semibold tracking-tight text-foreground">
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
