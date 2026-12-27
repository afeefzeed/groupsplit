import { type HTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "muted" | "elevated" | "interactive";
  padding?: "none" | "sm" | "md" | "lg";
}

const variantClasses: Record<NonNullable<CardProps["variant"]>, string> = {
  default:
    "bg-card text-card-foreground border border-border/90 shadow-[0_1px_2px_rgba(11,15,20,0.03)] dark:shadow-none",
  muted: "bg-surface-muted/80 text-foreground border border-border/60",
  elevated:
    "bg-surface-elevated text-card-foreground border border-border/90 shadow-[0_10px_28px_-16px_rgba(11,15,20,0.14)] dark:shadow-[0_14px_34px_-18px_rgba(0,0,0,0.7)]",
  interactive:
    "bg-card text-card-foreground border border-border/90 shadow-[0_1px_2px_rgba(11,15,20,0.03)] dark:shadow-none transition-all duration-150 hover:border-border-strong hover:bg-surface-muted/35 active:scale-[0.99]",
};

const paddingClasses: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "",
  sm: "p-3.5 sm:p-4",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
};

export function Card({
  className,
  variant = "default",
  padding = "md",
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-card)] min-w-0",
        variantClasses[variant],
        paddingClasses[padding],
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex items-start justify-between gap-3 mb-3.5", className)}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "text-[15px] sm:text-base font-semibold tracking-tight text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("text-xs sm:text-sm text-text-muted mt-0.5", className)} {...props} />
  );
}
