import type { ConditionConfig } from "@woofx3/api";
import { type ConfigField, isFieldVisible } from "@woofx3/api/ui-schema";
import { isValuelessOperator } from "@/lib/condition-builder";
import { parseConfigFields } from "@/lib/parse-config-fields";
import type { EventWaitConfig } from "@/lib/wait-config";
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

/** The settings an action step has now: one that depends on another is left out while it does not apply. */
export function actionFields(step: ActionNode, catalog: BuilderCatalog): ConfigField[] {
  return parseConfigFields(resolveCatalogAction(step, catalog.rows.actions)?.configFields).filter(
    (field) => field.type !== "button" && isFieldVisible(field, step.parameters)
  );
}

/** A wait for an event with these conditions. One without any holds no list, as the forms save it. */
export function withConditions(
  { conditions: _, ...wait }: EventWaitConfig,
  conditions: ConditionConfig[]
): EventWaitConfig {
  return conditions.length > 0 ? { ...wait, conditions } : wait;
}
