import { Loader2 } from "lucide-react";
import { lazy } from "react";
import { Redirect } from "wouter";
import { useNewAlerts } from "@/hooks/use-new-alerts";

const Alerts = lazy(() => import("@/pages/alerts"));
const NewAlerts = lazy(() => import("@/pages/new-alerts"));
const AlertBuilder = lazy(() => import("@/pages/alert-builder"));

/**
 * The Alerts page this viewer gets. Hosted only: the flag is a Convex query, so local mode routes straight to
 * today's page.
 */
export function AlertsSwitch() {
  const isNew = useNewAlerts();
  if (isNew === undefined) {
    return <LoadingFlag />;
  }
  // stylegate:ignore ANY-VRB-004 reason="both pages exist only while the feature flag rolls out"
  return isNew ? <NewAlerts /> : <Alerts />;
}

/** The builder, for a viewer who has the new Alerts page. Anyone else following a link to it gets their Alerts page. */
export function AlertBuilderSwitch() {
  const isNew = useNewAlerts();
  if (isNew === undefined) {
    return <LoadingFlag />;
  }
  return isNew ? <AlertBuilder /> : <Redirect to="/stream/alerts" replace />;
}

function LoadingFlag() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}
