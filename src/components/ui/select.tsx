import { type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
}

export function Select({
  className,
  label,
  helperText,
  error,
  id,
  children,
  ...props
}: SelectProps) {
  const selectId = id ?? props.name;
  return (
    <div className="w-full space-y-1.5">
      {label ? (
        <label htmlFor={selectId} className="block text-sm font-medium text-foreground">
          {label}
        </label>
      ) : null}
      <select
        id={selectId}
        className={cn(
          "w-full min-h-11 rounded-[var(--radius-control)] border bg-card px-3.5 text-base text-foreground transition-colors",
          "border-border focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/25",
          "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-65",
          error && "border-negative",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p className="text-xs font-medium text-negative">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-text-muted">{helperText}</p>
      ) : null}
    </div>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helperText?: string;
  error?: string;
}

export function Textarea({
  className,
  label,
  helperText,
  error,
  id,
  ...props
}: TextareaProps) {
  const textareaId = id ?? props.name;
  return (
    <div className="w-full space-y-1.5">
      {label ? (
        <label htmlFor={textareaId} className="block text-sm font-medium text-foreground">
          {label}
        </label>
      ) : null}
      <textarea
        id={textareaId}
        className={cn(
          "w-full min-h-[88px] rounded-[var(--radius-control)] border bg-card px-3.5 py-2.5 text-base text-foreground placeholder:text-text-muted transition-colors resize-y",
          "border-border focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/25",
          "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-65",
          error && "border-negative",
          className,
        )}
        {...props}
      />
      {error ? (
        <p className="text-xs font-medium text-negative">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-text-muted">{helperText}</p>
      ) : null}
    </div>
  );
}
