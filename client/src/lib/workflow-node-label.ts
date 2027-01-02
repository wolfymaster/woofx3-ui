import type { CatalogActionRow, CatalogTriggerRow } from "@/hooks/use-workflow-catalog";
import { eventMatchesPattern } from "@/lib/wait-event";
import type { ActionNode, TriggerNode } from "@/lib/workflow-tree";

/** Minimal shape needed to resolve a trigger's catalog row — satisfied by a full TriggerNode
 * or by a bare `WorkflowDefinition.trigger` (e.g. for the workflows list, which has no tree). */
type TriggerIdentity = Pick<TriggerNode, "event" | "ref">;

export function resolveCatalogTrigger(
  node: TriggerIdentity,
  catalog: CatalogTriggerRow[]
): CatalogTriggerRow | undefined {
  if (node.ref) {
    const byRef = catalog.find((c) => c.canonicalRef === node.ref);
    if (byRef) {
      return byRef;
    }
  }
  // A chat command's stored event fills the catalog trigger's wildcard (`command.hug.invoked`
  // for `command.*.invoked`), so a wildcard row matches the events it covers too.
  return catalog.find((c) => !!c.event && (c.event === node.event || eventMatchesPattern(c.event, node.event)));
}

export function resolveCatalogAction(node: ActionNode, catalog: CatalogActionRow[]): CatalogActionRow | undefined {
  if (node.ref) {
    const byRef = catalog.find((c) => c.canonicalRef === node.ref);
    if (byRef) {
      return byRef;
    }
  }
  if (node.function) {
    const byFunction = catalog.find((c) => !!c.functionCall && c.functionCall === node.function);
    if (byFunction) {
      return byFunction;
    }
  }
  // Last resort: match on handler type, but only when it's unambiguous.
  const byHandlerType = catalog.filter((c) => !!c.handlerType && c.handlerType === node.action);
  return byHandlerType.length === 1 ? byHandlerType[0] : undefined;
}

/**
 * The catalog action an action step runs, or undefined when it names a function no installed action
 * calls, as a removed app's step does. `resolveCatalogAction` takes such a step for the engine's own
 * function action, and with it that action's name and settings. Undefined does not prove the step
 * fails: an app can still have a function that none of its actions calls.
 */
export function installedAction(node: ActionNode, catalog: CatalogActionRow[]): CatalogActionRow | undefined {
  const row = resolveCatalogAction(node, catalog);
  const isNamed = row !== undefined && node.ref !== undefined && row.canonicalRef === node.ref;
  return !node.function || isNamed || row?.functionCall === node.function ? row : undefined;
}

/** How a step reads when `installedAction` finds nothing for it. */
export const MISSING_ACTION_TEXT = "do something that isn't available";

/** Friendly display name for a trigger step, falling back to the raw event string. */
export function triggerNodeLabel(node: TriggerIdentity, catalog: CatalogTriggerRow[]): string {
  return resolveCatalogTrigger(node, catalog)?.name ?? node.event ?? "Trigger";
}

/** Friendly display name for an action step, falling back to the raw handler type. */
export function actionNodeLabel(node: ActionNode, catalog: CatalogActionRow[]): string {
  return resolveCatalogAction(node, catalog)?.name ?? node.action ?? "Action";
}
