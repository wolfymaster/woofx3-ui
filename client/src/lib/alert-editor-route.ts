/**
 * A library alert's editor, on its own route so a deep link and the browser's back
 * button work. It sits beside the Alerts route rather than under it: everything below
 * `/stream/alerts/` is read as a menu path.
 */
export const ALERT_LIBRARY_EDITOR_BASE = "/stream/alert-library";
export const ALERT_LIBRARY_EDITOR_ROUTE = `${ALERT_LIBRARY_EDITOR_BASE}/:compositionId`;

export function libraryAlertEditorPath(engineCompositionId: string): string {
  return `${ALERT_LIBRARY_EDITOR_BASE}/${encodeURIComponent(engineCompositionId)}`;
}

/**
 * The page that builds an alert: what starts it and what happens. Beside the Alerts route
 * for the same reason. Without a saved alert's id it starts a new one.
 */
export const ALERT_BUILDER_BASE = "/stream/alert-builder";
export const ALERT_BUILDER_ROUTE = `${ALERT_BUILDER_BASE}/:workflowId?`;

/** Names what the builder was opened from, in its address: the id of a timer, a counter and so on. */
export const ALERT_FROM_PARAM = "from";

/**
 * The builder on a saved alert, or on a new one. `openedFrom` names what it was opened from, when
 * that is not the Alerts page.
 */
export function alertBuilderPath(engineWorkflowId: string | null, openedFrom?: string): string {
  const path =
    engineWorkflowId === null ? ALERT_BUILDER_BASE : `${ALERT_BUILDER_BASE}/${encodeURIComponent(engineWorkflowId)}`;
  return path + fromSearch(openedFrom);
}

function fromSearch(openedFrom: string | undefined): string {
  return openedFrom === undefined ? "" : `?${new URLSearchParams({ [ALERT_FROM_PARAM]: openedFrom })}`;
}

/** Names the topic a new alert starts in, in the builder's address. */
export const ALERT_TOPIC_PARAM = "topic";

/** The builder on a new alert that starts with one topic, such as raids. */
export function newAlertPath(topicId: string): string {
  return `${ALERT_BUILDER_BASE}?${new URLSearchParams({ [ALERT_TOPIC_PARAM]: topicId })}`;
}

/** Names the trigger or action a new alert begins with, by its catalog reference. */
export const ALERT_WITH_PARAM = "with";

/** The builder on a new alert about one thing: one of its triggers or actions, already aimed at it. */
export function newAlertAboutPath(canonicalId: string, ref: string): string {
  return `${ALERT_BUILDER_BASE}?${new URLSearchParams({ [ALERT_FROM_PARAM]: canonicalId, [ALERT_WITH_PARAM]: ref })}`;
}

/** The times an alert has played, and one of them on its own. */
export const ALERT_HISTORY_ROUTE = `${ALERT_BUILDER_BASE}/:workflowId/history/:engineRunId?`;

export function alertHistoryPath(engineWorkflowId: string, engineRunId?: string, openedFrom?: string): string {
  const run = engineRunId === undefined ? "" : `/${encodeURIComponent(engineRunId)}`;
  return `${alertBuilderPath(engineWorkflowId)}/history${run}${fromSearch(openedFrom)}`;
}

/**
 * The alert editor on what one step of an alert shows. It changes the builder's unsaved copy,
 * so it is only reached from there.
 */
export const ALERT_LOOK_BASE = "/stream/alert-look";
export const ALERT_LOOK_ROUTE = `${ALERT_LOOK_BASE}/:stepId/:fieldId/:workflowId?`;

export function alertLookPath(
  engineWorkflowId: string | null,
  stepId: string,
  fieldId: string,
  openedFrom?: string
): string {
  const alert = engineWorkflowId === null ? [] : [engineWorkflowId];
  return [ALERT_LOOK_BASE, ...[stepId, fieldId, ...alert].map(encodeURIComponent)].join("/") + fromSearch(openedFrom);
}
