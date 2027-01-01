import { stepsAimAt } from "@/lib/alert-triggers";
import type { ResourceAction } from "@/lib/resource-actions";
import type { WorkflowTree } from "@/lib/workflow-tree";

export interface ResourceAlerts<A> {
  /** Started by something that happens to this one instance, such as this timer ending. */
  startedBy: A[];
  /** Started by something else, with a step that changes this instance. */
  changing: A[];
}

/**
 * The alerts one resource instance is part of. An instance's canonical id names it alone, so a
 * trigger condition on that id is a trigger about it, whichever app brings the trigger.
 */
export function resourceAlerts<A extends { tree: WorkflowTree }>(
  alerts: readonly A[],
  actions: readonly ResourceAction[],
  canonicalId: string
): ResourceAlerts<A> {
  const isStartedBy = ({ tree }: A) =>
    tree.trigger.conditions.some(({ value }) => (Array.isArray(value) ? value : [value]).includes(canonicalId));
  return {
    startedBy: alerts.filter(isStartedBy),
    changing: alerts.filter((alert) => !isStartedBy(alert) && stepsAimAt(alert.tree.steps, actions, canonicalId)),
  };
}
