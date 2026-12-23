/**
 * Minimal, dependency-free className joiner.
 * Accepts strings, falsy values, and skips empty entries.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
