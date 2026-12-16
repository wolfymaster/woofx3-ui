import { ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";

/**
 * The way out of the portal to the dashboard. A viewer with no engine has no dashboard: `/` would send them
 * straight back to their account, so the link is not offered.
 * Below the `sm` breakpoint only the arrow shows, so the header's scope switcher keeps its room on a phone.
 */
export function BackToDashboard({ hasEngine }: { hasEngine: boolean }) {
  if (!hasEngine) {
    return null;
  }
  return (
    <Button variant="outline" size="sm" asChild className="shrink-0" data-testid="link-back-to-dashboard">
      <Link href="/" aria-label="Back to dashboard">
        <ArrowLeft className="h-4 w-4 sm:mr-2" />
        <span className="hidden sm:inline">Back to dashboard</span>
      </Link>
    </Button>
  );
}
