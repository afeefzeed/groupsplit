import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, label, helperText, error, id, ...props },
  ref,
) {
  const inputId = id ?? props.name;

  return (
    <div className="w-full space-y-1.5">
      {label ? (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-foreground"
        >
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          // 16px base font prevents unwanted auto-zoom on iOS Safari; min 44px height for thumb comfort
          "w-full min-h-11 rounded-[var(--radius-control)] border bg-card px-3.5 text-base text-foreground placeholder:text-text-muted transition-colors duration-150",
          "border-border focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/25",
          "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-65",
          error && "border-negative focus:border-negative focus:outline-negative/25",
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
});
