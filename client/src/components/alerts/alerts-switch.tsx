import { Loader2 } from "lucide-react";
import { lazy } from "react";
import { useNewAlerts } from "@/hooks/use-new-alerts";

const Alerts = lazy(() => import("@/pages/alerts"));
const NewAlerts = lazy(() => import("@/pages/new-alerts"));

/**
 * The Alerts page this viewer gets. Hosted only: the flag is a Convex query, so local mode routes straight to
 * today's page.
 */
export function AlertsSwitch() {
  const isNew = useNewAlerts();
  if (isNew === undefined) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  // stylegate:ignore ANY-VRB-004 reason="both pages exist only while the feature flag rolls out"
  return isNew ? <NewAlerts /> : <Alerts />;
}
