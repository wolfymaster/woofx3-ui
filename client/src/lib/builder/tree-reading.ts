import type { ConditionConfig } from "@woofx3/api";
import { type ConfigField, isFieldVisible } from "@woofx3/api/ui-schema";
import { isValuelessOperator } from "@/lib/condition-builder";
import { expressionReferences } from "@/lib/expression-text";
import { fieldOptionsOwnerFromCanonicalId, withFieldOptionsOwner } from "@/lib/field-options-reference";
import { parseConfigFields } from "@/lib/parse-config-fields";
import type { EventWaitConfig } from "@/lib/wait-config";
import { resolveCatalogAction } from "@/lib/workflow-node-label";
import type { ActionNode, BranchPath, StepNode, WorkflowTree } from "@/lib/workflow-tree";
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
  const row = resolveCatalogAction(step, catalog.rows.actions);
  // A list a service answers is asked for by where its setting was declared.
  const fields = withFieldOptionsOwner(
    parseConfigFields(row?.configFields),
    fieldOptionsOwnerFromCanonicalId(row?.canonicalRef)
  );
  return fields.filter((field) => field.type !== "button" && isFieldVisible(field, step.parameters));
}

/** Where a step goes: at `index` in the top list, or in one branch of a condition. */
export interface Place {
  path: BranchPath;
  index: number;
}

/** Every list of steps in the tree with where it is: the top one, then each branch. */
export function stepLists(steps: StepNode[], path: BranchPath = null): { path: BranchPath; steps: StepNode[] }[] {
  const inside = steps.flatMap((step) =>
    step.type === "condition"
      ? [
          ...stepLists(step.thenBranch, { parentId: step.id, branch: "thenBranch" }),
          ...stepLists(step.elseBranch, { parentId: step.id, branch: "elseBranch" }),
        ]
      : []
  );
  return [{ path, steps }, ...inside];
}

export function samePath(a: BranchPath, b: BranchPath): boolean {
  return a?.parentId === b?.parentId && a?.branch === b?.branch;
}

export function placeOf(tree: WorkflowTree, stepId: string): Place {
  for (const { path, steps } of stepLists(tree.steps)) {
    const index = steps.findIndex((step) => step.id === stepId);
    if (index >= 0) {
      return { path, index };
    }
  }
  throw new Error(`there is no step "${stepId}"`);
}

/** Every path a value reads, such as `trigger.data.name`, however deep in it the text is. */
export function referencesOf(value: unknown): string[] {
  if (typeof value === "string") {
    // An asset's address is a path, not an expression, and its folders are nothing a step hands on.
    return [...value.matchAll(/\$\{(?!woofx3_asset_url:)([^{}]+)\}/g)].flatMap(([, expression]) =>
      expressionReferences(expression)
    );
  }
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(referencesOf) : [];
}

/** A wait for an event with these conditions. One without any holds no list, as the forms save it. */
export function withConditions(
  { conditions: _, ...wait }: EventWaitConfig,
  conditions: ConditionConfig[]
): EventWaitConfig {
  return conditions.length > 0 ? { ...wait, conditions } : wait;
}
