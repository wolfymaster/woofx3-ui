import type { ConditionConfig } from "@woofx3/api";
import type { ConfigField } from "@woofx3/api/ui-schema";
import { toActionPreset } from "@/hooks/use-workflow-catalog";
import { missingSettings } from "@/lib/action-settings";
import { isValuelessOperator } from "@/lib/condition-builder";
import { defaultComparison } from "@/lib/condition-comparison";
import { isCommandsSource, parseConfigFields } from "@/lib/parse-config-fields";
import { waitEventIncomplete } from "@/lib/wait-event";
import { resolveCatalogAction, resolveCatalogTrigger } from "@/lib/workflow-node-label";
import { conditionReference, presetToActionNode } from "@/lib/workflow-presets-json";
import {
  type ActionNode,
  type BranchPath,
  type ConditionNode,
  insertStepInTree,
  type StepNode,
  type TriggerNode,
  updateStepInTree,
  type WorkflowTree,
} from "@/lib/workflow-tree";
import { collectStepIds, generateStepId } from "@/lib/workflow-variables";
import type { BuilderCatalog, BuilderItem } from "./catalog";

/**
 * What the builder asks next, worked out from the tree alone.
 *
 * The tree is the only state: an unanswered question is a gap in it, so going back,
 * reopening a draft and undoing all ask the right thing without a history to keep. A
 * check nobody has answered is held as a condition without a value, which is how a
 * draft tells it from "any", which holds no condition.
 */

/** Where a step goes: at `index` in the top list, or in one branch of a condition. */
export interface Place {
  path: BranchPath;
  index: number;
}

export type Question =
  /** What starts it? */
  | { ask: "trigger" }
  /** One setting of the trigger or of a step. */
  | { ask: "setting"; nodeId: string; fieldId: string }
  /** What one of a condition's checks compares. */
  | { ask: "check"; nodeId: string; index: number }
  /** What should happen here? */
  | { ask: "step"; place: Place }
  /** Nothing is needed. Want to add anything? */
  | { ask: "more" };

export function nextQuestion(tree: WorkflowTree | null, catalog: BuilderCatalog): Question {
  if (tree === null) {
    return { ask: "trigger" };
  }
  const unanswered =
    triggerQuestion(tree.trigger, catalog) ?? firstOf(allSteps(tree.steps), (step) => stepQuestion(step, catalog));
  if (unanswered) {
    return unanswered;
  }
  const place = emptyPlace(tree.steps, null, catalog);
  return place ? { ask: "step", place } : { ask: "more" };
}

function triggerQuestion(trigger: TriggerNode, catalog: BuilderCatalog): Question | undefined {
  const fields = parseConfigFields(resolveCatalogTrigger(trigger, catalog.rows.triggers)?.configFields);
  const field = fields.find((candidate) => {
    if (isCommandsSource(candidate)) {
      return candidate.required === true && waitEventIncomplete(trigger.event);
    }
    const check = trigger.conditions.find((condition) => condition.field === conditionReference(candidate));
    return check !== undefined && isBlankCheck(check);
  });
  return field && { ask: "setting", nodeId: trigger.id, fieldId: field.id };
}

function stepQuestion(step: StepNode, catalog: BuilderCatalog): Question | undefined {
  if (step.type === "action") {
    const fields = parseConfigFields(resolveCatalogAction(step, catalog.rows.actions)?.configFields);
    const [field] = missingSettings(fields, step.parameters);
    return field && { ask: "setting", nodeId: step.id, fieldId: field.id };
  }
  if (step.type === "condition") {
    const index = step.conditions.findIndex(isBlankCheck);
    return index < 0 ? undefined : { ask: "check", nodeId: step.id, index };
  }
  return undefined;
}

function isBlankCheck(check: ConditionConfig): boolean {
  return check.field === "" || (check.value === undefined && !isValuelessOperator(check.operator));
}

/**
 * The first list with nothing to do in it: one that is empty, or that ends in a step
 * that only prepares for the next one. A condition with something under "otherwise" may
 * leave its other branch empty, and an empty "otherwise" is never asked about.
 */
function emptyPlace(steps: readonly StepNode[], path: BranchPath, catalog: BuilderCatalog): Place | undefined {
  const last = steps.at(-1);
  if (last === undefined || last.type === "wait" || isLookup(last, catalog)) {
    return { path, index: steps.length };
  }
  return firstOf(steps, (step) => {
    if (step.type !== "condition") {
      return undefined;
    }
    const inThen =
      step.thenBranch.length > 0 || step.elseBranch.length === 0
        ? emptyPlace(step.thenBranch, { parentId: step.id, branch: "thenBranch" }, catalog)
        : undefined;
    if (inThen || step.elseBranch.length === 0) {
      return inThen;
    }
    return emptyPlace(step.elseBranch, { parentId: step.id, branch: "elseBranch" }, catalog);
  });
}

function isLookup(step: StepNode, catalog: BuilderCatalog): boolean {
  if (step.type !== "action") {
    return false;
  }
  const row = resolveCatalogAction(step, catalog.rows.actions);
  return catalog.items.some((item) => item.kind === "lookup" && item.row === row);
}

/** The tree with `item` as what starts it. The steps stay; settings of the old trigger go. */
export function startWith(tree: WorkflowTree | null, item: Extract<BuilderItem, { type: "trigger" }>): WorkflowTree {
  const { row } = item;
  if (!row.event) {
    throw new Error(`trigger "${row.name}" (${row.id}) names no event; re-sync the catalog or reinstall the module`);
  }
  const trigger: TriggerNode = {
    type: "trigger",
    id: "trigger",
    event: row.event,
    conditions: parseConfigFields(row.configFields)
      .filter((field) => field.required && !isCommandsSource(field))
      .map(blankCheck),
  };
  if (row.canonicalRef) {
    trigger.ref = row.canonicalRef;
  }
  return { ...tree, trigger, steps: tree?.steps ?? [] };
}

function blankCheck(field: ConfigField): ConditionConfig {
  return { field: conditionReference(field), operator: defaultComparison(field).operator };
}

/** The tree with `item` added as a step at `place`. */
export function addAction(
  tree: WorkflowTree,
  place: Place,
  item: Extract<BuilderItem, { type: "action" }>
): WorkflowTree {
  const node: ActionNode = presetToActionNode(toActionPreset(item.row), freeStepId(tree, item.label));
  return insertAt(tree, place, node);
}

/** The tree with an unanswered condition at `place`, so a condition can come first. */
export function addCondition(tree: WorkflowTree, place: Place): WorkflowTree {
  return insertAt(tree, place, blankCondition(tree));
}

/** "Only do this sometimes": everything that happens now happens only when the new condition is true. */
export function wrapInCondition(tree: WorkflowTree): WorkflowTree {
  return { ...tree, steps: [{ ...blankCondition(tree), thenBranch: tree.steps }] };
}

/** How another condition joins the ones that are there. */
export type ConditionFit =
  /** Both must be true. */
  | "all"
  /** Either one is enough. */
  | "any"
  /** Try it when the first isn't true. */
  | "otherwise"
  /** Check it separately, whatever the first answer was. */
  | "separate";

/**
 * The ways another condition can join `node`. A condition holds one kind of "and/or" for
 * all its checks, so once it has several only its own kind is offered, and "otherwise"
 * is offered only while nothing is there.
 */
export function conditionFits(node: ConditionNode): ConditionFit[] {
  const joins: ConditionFit[] = node.conditions.length < 2 ? ["all", "any"] : [logicOf(node)];
  return [...joins, ...(node.elseBranch.length === 0 ? (["otherwise"] as const) : []), "separate"];
}

function logicOf(node: ConditionNode): "all" | "any" {
  return node.conditionLogic === "or" ? "any" : "all";
}

export function addAnotherCondition(tree: WorkflowTree, node: ConditionNode, fit: ConditionFit): WorkflowTree {
  if (!conditionFits(node).includes(fit)) {
    throw new Error(`another condition cannot join ${node.id} as "${fit}"`);
  }
  switch (fit) {
    case "all":
    case "any":
      return {
        ...tree,
        steps: updateStepInTree(tree.steps, node.id, () => ({
          ...node,
          ...(fit === "any" ? { conditionLogic: "or" } : {}),
          conditions: [...node.conditions, BLANK_CHECK],
        })),
      };
    case "otherwise":
      return addCondition(tree, { path: { parentId: node.id, branch: "elseBranch" }, index: 0 });
    case "separate":
      return addCondition(tree, { path: null, index: tree.steps.length });
  }
}

const BLANK_CHECK: ConditionConfig = { field: "", operator: "eq" };

function blankCondition(tree: WorkflowTree): ConditionNode {
  return {
    type: "condition",
    id: freeStepId(tree, "Condition"),
    conditions: [BLANK_CHECK],
    thenBranch: [],
    elseBranch: [],
  };
}

function freeStepId(tree: WorkflowTree, label: string): string {
  return generateStepId(label, collectStepIds(tree.steps).add(tree.trigger.id));
}

function insertAt(tree: WorkflowTree, { path, index }: Place, step: StepNode): WorkflowTree {
  return { ...tree, steps: insertStepInTree(tree.steps, path, index, step) };
}

/** Every step, in reading order. */
function allSteps(steps: readonly StepNode[]): StepNode[] {
  return steps.flatMap((step) =>
    step.type === "condition" ? [step, ...allSteps(step.thenBranch), ...allSteps(step.elseBranch)] : [step]
  );
}

function firstOf<T, R>(list: readonly T[], find: (entry: T) => R | undefined): R | undefined {
  for (const entry of list) {
    const found = find(entry);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}
