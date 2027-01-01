import { resourceKindMatches } from "@shared/resource-kinds";
import type { ModuleResourceInstance } from "@/engine/types";
import { stepsAimAt } from "@/lib/alert-triggers";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import type { Beginning } from "@/lib/builder/session";
import { parseConfigFields } from "@/lib/parse-config-fields";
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

/**
 * The start of an alert about `instance`, from one of the triggers or actions that can be aimed at
 * its kind. Undefined when there is none by that reference, as when its app was removed.
 */
export function beginningAbout(
  instance: Pick<ModuleResourceInstance, "canonicalId" | "moduleName" | "kind">,
  ref: string,
  catalog: BuilderCatalog
): Beginning | undefined {
  const item = catalog.items.find(({ row }) => row.canonicalRef === ref);
  const kind = `${instance.moduleName}:${instance.kind}`;
  const field = parseConfigFields(item?.row.configFields).find(
    (candidate) => candidate.type === "resource_ref" && resourceKindMatches(candidate.resourceKind, kind)
  );
  if (!item || !field) {
    return undefined;
  }
  const choice = { ref, settings: { [field.id]: instance.canonicalId } };
  return item.type === "trigger" ? { trigger: choice } : { action: choice };
}

/** Whether anything in a stored alert is the instance's id, for one that can't be read any closer. */
export function mentions(stored: unknown, canonicalId: string): boolean {
  if (typeof stored !== "object" || stored === null) {
    return stored === canonicalId;
  }
  return Object.values(stored).some((value) => mentions(value, canonicalId));
}
