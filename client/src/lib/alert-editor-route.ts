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

/** The builder on a saved alert, or on a new one. */
export function alertBuilderPath(engineWorkflowId: string | null): string {
  return engineWorkflowId === null
    ? ALERT_BUILDER_BASE
    : `${ALERT_BUILDER_BASE}/${encodeURIComponent(engineWorkflowId)}`;
}
