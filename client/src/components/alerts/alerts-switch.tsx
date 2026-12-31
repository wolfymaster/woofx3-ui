import { Loader2 } from "lucide-react";
import { lazy, type ReactNode } from "react";
import { Redirect } from "wouter";
import { useNewAlerts } from "@/hooks/use-new-alerts";

const Alerts = lazy(() => import("@/pages/alerts"));
const NewAlerts = lazy(() => import("@/pages/new-alerts"));
const AlertBuilder = lazy(() => import("@/pages/alert-builder"));
const AlertLook = lazy(() => import("@/pages/alert-look"));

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

/** The builder, for a viewer who has the new Alerts page. */
export function AlertBuilderSwitch() {
  return (
    <WithNewAlerts>
      <AlertBuilder />
    </WithNewAlerts>
  );
}

/** The alert editor the builder opens. */
export function AlertLookSwitch() {
  return (
    <WithNewAlerts>
      <AlertLook />
    </WithNewAlerts>
  );
}

/** Anyone without the new Alerts page who follows a link into it gets their own Alerts page. */
function WithNewAlerts({ children }: { children: ReactNode }) {
  const isNew = useNewAlerts();
  if (isNew === undefined) {
    return <LoadingFlag />;
  }
  return isNew ? children : <Redirect to="/stream/alerts" replace />;
}

function LoadingFlag() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}
