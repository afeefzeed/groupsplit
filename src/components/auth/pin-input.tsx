"use client";

import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface PinInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
  labelRight?: ReactNode;
  helperText?: string;
  error?: string;
}

export function PinInput({
  className,
  label,
  labelRight,
  helperText,
  error,
  id,
  ...props
}: PinInputProps) {
  const [visible, setVisible] = useState(false);
  const inputId = id ?? props.name;

  return (
    <div className="w-full space-y-1.5">
      {label || labelRight ? (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label
              htmlFor={inputId}
              className="block text-sm font-medium text-foreground"
            >
              {label}
            </label>
          ) : (
            <span />
          )}
          {labelRight}
        </div>
      ) : null}

      <div className="relative">
        <input
          id={inputId}
          type={visible ? "text" : "password"}
          inputMode="numeric"
          pattern="[0-9]{4,6}"
          maxLength={6}
          className={cn(
            "w-full min-h-11 rounded-[var(--radius-control)] border bg-card pl-3.5 pr-12 text-base text-foreground placeholder:text-text-muted transition-colors duration-150",
            "border-border focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/25",
            "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-65",
            error && "border-negative focus:border-negative focus:outline-negative/25",
            className,
          )}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={props.disabled}
          aria-label={visible ? "Hide PIN" : "Show PIN"}
          className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-r-[var(--radius-control)] text-text-muted hover:text-foreground disabled:opacity-50"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {error ? (
        <p className="text-xs font-medium text-negative">{error}</p>
      ) : helperText ? (
        <p className="text-xs text-text-muted">{helperText}</p>
      ) : null}
    </div>
  );
}
