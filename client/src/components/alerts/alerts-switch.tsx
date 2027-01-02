import { Loader2 } from "lucide-react";
import { lazy, type ReactNode } from "react";
import { Redirect, useLocation, useParams, useSearch } from "wouter";
import { useWorkflow, useWorkflowRun } from "@/engine/hooks/use-workflows";
import { useNewAlerts } from "@/hooks/use-new-alerts";
import { alertBuilderPath, alertHistoryPath } from "@/lib/alert-editor-route";
import { decodeRouteParam } from "@/lib/route-param";
import { NEW_WORKFLOW_PATH, workflowEditorTab } from "@/lib/workflow-run-route";
import { ALERTS_PATH } from "./alerts-tabs";

const Alerts = lazy(() => import("@/pages/alerts"));
const NewAlerts = lazy(() => import("@/pages/new-alerts"));
const AlertBuilder = lazy(() => import("@/pages/alert-builder"));
const AlertLook = lazy(() => import("@/pages/alert-look"));
const AlertHistory = lazy(() => import("@/pages/alert-history"));
const AlertRun = lazy(() => import("@/pages/alert-run"));
const WorkflowRun = lazy(() => import("@/pages/workflow-run"));
const CommandEditor = lazy(() => import("@/pages/command-editor"));
const MacroAction = lazy(() => import("@/pages/macro-action"));
const ResourceKind = lazy(() => import("@/pages/resource-kind"));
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

/** The page of one kind of timer, counter and so on, whose alerts show as the Alerts page's do. */
export function ResourceKindSwitch(props: { moduleName: string; kind: string }) {
  const isNew = useNewAlerts();
  return isNew === undefined ? <LoadingFlag /> : <ResourceKind {...props} hasNewAlerts={isNew} />;
}

/** One chat command, whose steps are made in the builder where the viewer has it. */
export function CommandEditorSwitch() {
  const isNew = useNewAlerts();
  return isNew === undefined ? <LoadingFlag /> : <CommandEditor hasNewAlerts={isNew} />;
}

/** The builder, for a viewer who has the new Alerts page. */
export function AlertBuilderSwitch() {
  return (
    <WithNewAlerts>
      <AlertBuilder />
    </WithNewAlerts>
  );
}

/** What one macro pad button does, made in the builder. */
export function MacroActionSwitch() {
  return (
    <WithNewAlerts>
      <MacroAction />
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

/** The times an alert has played. */
export function AlertHistorySwitch() {
  return (
    <WithNewAlerts>
      <AlertHistory />
    </WithNewAlerts>
  );
}

/** One recorded run, which the new screens show on the alert's own line. */
export function WorkflowRunSwitch() {
  const isNew = useNewAlerts();
  const params = useParams<{ id: string; engineRunId: string }>();
  if (isNew === undefined) {
    return <LoadingFlag />;
  }
  // stylegate:ignore ANY-VRB-004 reason="both pages exist only while the feature flag rolls out"
  if (!isNew) {
    return <WorkflowRun />;
  }
  return <Redirect to={alertHistoryPath(decodeRouteParam(params.id), decodeRouteParam(params.engineRunId))} replace />;
}

/**
 * One recorded run, reached from an alert that played. The new screens show it on the alert's own
 * line; a run of something else, such as a chat command, keeps the trace.
 */
export function AlertRunSwitch() {
  const isNew = useNewAlerts();
  const engineRunId = decodeRouteParam(useParams<{ engineRunId: string }>().engineRunId);
  const run = useWorkflowRun(isNew ? engineRunId : null);
  const alert = useWorkflow(run ? run.run.workflowId : null);
  if (isNew === undefined || (isNew && (run === undefined || (run && alert === undefined)))) {
    return <LoadingFlag />;
  }
  if (isNew && alert) {
    return <Redirect to={alertHistoryPath(alert.engineWorkflowId, engineRunId)} replace />;
  }
  return <AlertRun />;
}

/**
 * The Workflows page, for a viewer who doesn't have the new Alerts page. For one who does, its
 * addresses lead to the same alert there.
 */
export function WorkflowsSwitch() {
  const isNew = useNewAlerts();
  const [location] = useLocation();
  const { id } = useParams<{ id?: string }>();
  const isRuns = workflowEditorTab(useSearch()) === "runs";
  if (isNew === undefined) {
    return <LoadingFlag />;
  }
  // stylegate:ignore ANY-VRB-004 reason="both pages exist only while the feature flag rolls out"
  if (!isNew) {
    return <Workflows />;
  }
  if (location === NEW_WORKFLOW_PATH) {
    return <Redirect to={alertBuilderPath(null)} replace />;
  }
  if (id === undefined) {
    return <Redirect to={ALERTS_PATH} replace />;
  }
  return <Redirect to={isRuns ? alertHistoryPath(id) : alertBuilderPath(id)} replace />;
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
