import Link from "next/link";
import { Compass } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function AppNotFound() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center justify-center py-12">
      <EmptyState
        icon={<Compass className="h-6 w-6" />}
        title="Page not found"
        description="This page doesn't exist or you don't have access to it."
        action={
          <Link
            href="/dashboard"
            className={buttonClasses({ fullWidth: true, className: "sm:w-auto" })}
          >
            Back to dashboard
          </Link>
        }
      />
    </div>
  );
}
