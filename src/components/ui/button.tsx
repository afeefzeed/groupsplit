import { type ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "soft"
  | "danger";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-brand-foreground hover:bg-brand-hover shadow-sm active:scale-[0.985]",
  secondary:
    "bg-surface-muted text-foreground hover:bg-border/80 active:scale-[0.985]",
  outline:
    "border border-border bg-card text-foreground hover:bg-surface-muted hover:border-border-strong active:scale-[0.985]",
  ghost:
    "bg-transparent text-text-secondary hover:bg-surface-muted hover:text-foreground",
  soft:
    "bg-brand-soft text-brand-soft-foreground hover:opacity-90 active:scale-[0.985]",
  danger:
    "bg-negative-soft text-negative hover:opacity-90 active:scale-[0.985]",
};

/**
 * All sizes honor the mobile-first 44px minimum interactive target guideline.
 */
const sizeClasses: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3.5 text-sm rounded-[var(--radius-control)] gap-1.5",
  md: "min-h-11 px-4 text-sm font-medium rounded-[var(--radius-control)] gap-2",
  lg: "min-h-12 px-5 text-base font-medium rounded-[var(--radius-control)] gap-2",
  icon: "h-11 w-11 shrink-0 rounded-[var(--radius-control)]",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex items-center justify-center whitespace-nowrap font-medium transition-all duration-150 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted disabled:border disabled:border-border disabled:shadow-none",
    variantClasses[variant],
    sizeClasses[size],
    fullWidth && "w-full",
    className,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      className,
      variant = "primary",
      size = "md",
      fullWidth = false,
      type = "button",
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        className={buttonClasses({ variant, size, fullWidth, className })}
        {...props}
      />
    );
  },
);
