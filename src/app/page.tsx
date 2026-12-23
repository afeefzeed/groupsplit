import { redirect } from "next/navigation";

/**
 * In Phase 1 (before authentication is added), send visitors straight
 * to the mobile-first dashboard preview.
 */
export default function HomePage() {
  redirect("/dashboard");
}
