import { conditionSetKey, eventConditionIdentity } from "@shared/trigger-identity";
import type { WorkflowTree } from "@/lib/workflow-tree";
import type { AlertRow, SavedAlert } from "./alert-list";
import type { ListedAlert } from "./saved-alerts";

/** Everything one trigger starts, whatever each part narrows it to. */
export interface TriggerRows<A extends SavedAlert> {
  event: string;
  rows: AlertRow<A>[];
}

/** The rows by what starts them, each trigger where its first row was, with what apps added last. */
export function byTrigger(rows: readonly AlertRow<ListedAlert>[]): TriggerRows<ListedAlert>[] {
  const groups = new Map<string, AlertRow<ListedAlert>[]>();
  for (const row of rows) {
    const { event } = row.alert.tree.trigger;
    groups.set(event, [...(groups.get(event) ?? []), row]);
  }
  return [...groups].map(([event, same]) => ({
    event,
    rows: same.sort((a, b) => Number(a.alert.isFromApp) - Number(b.alert.isFromApp)),
  }));
}

export interface RunsWith {
  /** The alert that turning this one on makes one with. */
  joins?: ListedAlert;
  /** What stays apart but always starts along with it. */
  beside: ListedAlert[];
}

/** What else starts every time `tree` does. `id` is the alert it is saved as; null for a new one. */
export function runsWith(tree: WorkflowTree, id: string | null, alerts: readonly ListedAlert[]): RunsWith {
  const self = alerts.find((alert) => alert.id === id);
  const key = triggerKey(tree);
  const checks = new Set(tree.trigger.conditions.map((check) => conditionSetKey([check])));
  const along = alerts.filter(
    ({ id: other, tree: { trigger } }) =>
      other !== id &&
      trigger.event === tree.trigger.event &&
      trigger.conditions.every((check) => checks.has(conditionSetKey([check])))
  );
  // Must match isMergeCandidate and mergeKey in the engine's db/app/services/workflow_merge.go.
  const groups = groupsOf(self);
  const joins = self?.isFromApp
    ? undefined
    : along.find(
        (alert) => alert.isEnabled && !alert.isFromApp && triggerKey(alert.tree) === key && groupsOf(alert) === groups
      );
  return { joins, beside: along.filter((alert) => alert !== joins) };
}

function triggerKey({ trigger }: WorkflowTree): string {
  return eventConditionIdentity(trigger.event, trigger.conditions);
}

function groupsOf(alert: ListedAlert | undefined): string {
  return [...(alert?.groupIds ?? [])].sort().join();
}
