import type { ConditionConfig } from "@woofx3/api";
import { isValuelessOperator } from "@/lib/condition-builder";
import { resolveCatalogAction } from "@/lib/workflow-node-label";
import type { ActionNode } from "@/lib/workflow-tree";
import type { BuilderCatalog, BuilderItem } from "./catalog";

/** A check nobody has finished: it names nothing to look at, or nothing to compare it with. */
export function isBlankCheck(check: ConditionConfig): boolean {
  return check.field === "" || (check.value === undefined && !isValuelessOperator(check.operator));
}

/** What an action step was picked as. Undefined when its module is gone or never offers it. */
export function itemOfAction(step: ActionNode, catalog: BuilderCatalog): BuilderItem | undefined {
  const row = resolveCatalogAction(step, catalog.rows.actions);
  return row && catalog.items.find((item) => item.row === row);
}
