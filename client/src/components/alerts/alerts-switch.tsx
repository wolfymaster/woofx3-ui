import { Loader2 } from "lucide-react";
import { lazy, type ReactNode } from "react";
import { Redirect, useLocation, useParams, useSearch } from "wouter";
import { useNewAlerts } from "@/hooks/use-new-alerts";
import { alertBuilderPath } from "@/lib/alert-editor-route";
import { NEW_WORKFLOW_PATH, workflowEditorTab } from "@/lib/workflow-run-route";
import { ALERTS_PATH } from "./alerts-tabs";

const Alerts = lazy(() => import("@/pages/alerts"));
const NewAlerts = lazy(() => import("@/pages/new-alerts"));
const AlertBuilder = lazy(() => import("@/pages/alert-builder"));
const AlertLook = lazy(() => import("@/pages/alert-look"));
const Workflows = lazy(() => import("@/pages/workflows"));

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

/**
 * The Workflows page, for a viewer who doesn't have the new Alerts page. For one who does, its
 * addresses lead to the same alert there. Past runs are only shown on the Workflows page, so
 * those links keep opening it.
 */
export function WorkflowsSwitch() {
  const isNew = useNewAlerts();
  const [location] = useLocation();
  const { id } = useParams<{ id?: string }>();
  const isRuns = workflowEditorTab(useSearch()) === "runs";
  if (isNew === undefined) {
    return <LoadingFlag />;
  }
  if (!isNew || isRuns) {
    return <Workflows />;
  }
  if (location === NEW_WORKFLOW_PATH) {
    return <Redirect to={alertBuilderPath(null)} replace />;
  }
  return <Redirect to={id === undefined ? ALERTS_PATH : alertBuilderPath(id)} replace />;
}

/** Anyone without the new Alerts page who follows a link into it gets their own Alerts page. */
function WithNewAlerts({ children }: { children: ReactNode }) {
  const isNew = useNewAlerts();
  if (isNew === undefined) {
    return <LoadingFlag />;
  }
  return isNew ? children : <Redirect to={ALERTS_PATH} replace />;
}

function LoadingFlag() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}
