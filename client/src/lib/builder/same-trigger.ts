import { eventConditionIdentity } from "@shared/trigger-identity";
import type { WorkflowTree } from "@/lib/workflow-tree";
import type { AlertRow, SavedAlert } from "./alert-list";
import type { ListedAlert } from "./saved-alerts";

/** Everything that starts on one trigger with the same checks, which a person thinks of as one alert. */
export interface TriggerRows<A extends SavedAlert> {
  key: string;
  rows: AlertRow<A>[];
}

/** The rows by what starts them, each where its first one was, with what apps added last. */
export function byTrigger(rows: readonly AlertRow<ListedAlert>[]): TriggerRows<ListedAlert>[] {
  const groups = new Map<string, AlertRow<ListedAlert>[]>();
  for (const row of rows) {
    const key = triggerKey(row.alert.tree);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].map(([key, same]) => ({
    key,
    rows: same.sort((a, b) => Number(a.alert.isFromApp) - Number(b.alert.isFromApp)),
  }));
}

export interface RunsWith {
  /** The alert that turning this one on makes one with. */
  joins?: ListedAlert;
  /** What stays apart but starts at the same moment. */
  beside: ListedAlert[];
}

/** What else starts when `tree` does. `id` is the alert it is saved as; null for a new one. */
export function runsWith(tree: WorkflowTree, id: string | null, alerts: readonly ListedAlert[]): RunsWith {
  const self = alerts.find((alert) => alert.id === id);
  const key = triggerKey(tree);
  const same = alerts.filter((alert) => alert.id !== id && triggerKey(alert.tree) === key);
  // Must match isMergeCandidate and mergeKey in the engine's db/app/services/workflow_merge.go.
  const groups = groupsOf(self);
  const joins = self?.isFromApp
    ? undefined
    : same.find((alert) => alert.isEnabled && !alert.isFromApp && groupsOf(alert) === groups);
  return { joins, beside: same.filter((alert) => alert !== joins) };
}

function triggerKey({ trigger }: WorkflowTree): string {
  return eventConditionIdentity(trigger.event, trigger.conditions);
}

function groupsOf(alert: ListedAlert | undefined): string {
  return [...(alert?.groupIds ?? [])].sort().join();
}
