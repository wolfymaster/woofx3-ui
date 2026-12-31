import type { ConditionConfig } from "@woofx3/api";
import type { ConfigField } from "@woofx3/api/ui-schema";
import { toActionPreset } from "@/hooks/use-workflow-catalog";
import { missingSettings } from "@/lib/action-settings";
import { parseConfigFields } from "@/lib/parse-config-fields";
import { isDelayWait } from "@/lib/wait-config";
import { resolveWaitEvent, waitEventIncomplete } from "@/lib/wait-event";
import { resolveCatalogTrigger } from "@/lib/workflow-node-label";
import { type ConditionSource, presetToActionNode } from "@/lib/workflow-presets-json";
import {
  type BranchPath,
  type ConditionNode,
  insertStepInTree,
  type StepNode,
  type TriggerNode,
  updateStepInTree,
  type WaitNode,
  type WorkflowTree,
} from "@/lib/workflow-tree";
import { collectStepIds, ENGINE_SOURCES, generateStepId } from "@/lib/workflow-variables";
import type { BuilderCatalog, BuilderItem } from "./catalog";
import { eventSettings, savedFilters, unansweredFilters } from "./event-settings";
import { usesLostDetail } from "./scope";
import { actionFields, isBlankCheck, itemOfAction, type Place } from "./tree-reading";

/**
 * What the builder asks next, worked out from the tree alone.
 *
 * The tree is the only state: an unanswered question is a gap in it, so going back,
 * reopening a draft and undoing all ask the right thing without a history to keep. A
 * check nobody has answered is held as a condition without a value, which is how a
 * draft tells it from "any", which holds no condition.
 */

export type Question =
  /** What starts it? */
  | { ask: "trigger" }
  /** One setting of the trigger or of a step. */
  | { ask: "setting"; nodeId: string; fieldId: string }
  /** What one of a condition's checks compares. */
  | { ask: "check"; nodeId: string; index: number }
  /** A set time, or something to happen? */
  | { ask: "waitFor"; nodeId: string }
  /** What should happen here? */
  | { ask: "step"; place: Place }
  /** Nothing is needed. Want to add anything? */
  | { ask: "more" };

export function nextQuestion(tree: WorkflowTree | null, catalog: BuilderCatalog): Question {
  if (tree === null) {
    return { ask: "trigger" };
  }
  const unanswered =
    triggerQuestion(tree.trigger, catalog) ??
    firstOf(allSteps(tree.steps), (step) => stepQuestion(step, tree, catalog));
  if (unanswered) {
    return unanswered;
  }
  const place = emptyPlace(tree.steps, null, catalog);
  return place ? { ask: "step", place } : { ask: "more" };
}

function triggerQuestion(trigger: TriggerNode, catalog: BuilderCatalog): Question | undefined {
  const { nameField, filters } = eventSettings(resolveCatalogTrigger(trigger, catalog.rows.triggers));
  if (nameField?.required && waitEventIncomplete(trigger.event)) {
    return { ask: "setting", nodeId: trigger.id, fieldId: nameField.id };
  }
  return blankFilter(trigger.id, filters, trigger.conditions, "trigger");
}

function blankFilter(
  nodeId: string,
  filters: readonly ConfigField[],
  conditions: readonly ConditionConfig[],
  source: ConditionSource
): Question | undefined {
  const saved = savedFilters(filters, conditions, source);
  const blank = filters.find((field) => {
    const condition = saved.get(field.id);
    return condition !== undefined && isBlankCheck(condition);
  });
  return blank && { ask: "setting", nodeId, fieldId: blank.id };
}

function waitQuestion({ id, wait }: WaitNode, catalog: BuilderCatalog): Question | undefined {
  if (isDelayWait(wait)) {
    return undefined;
  }
  if (wait.event.trim() === "") {
    return { ask: "waitFor", nodeId: id };
  }
  const { nameField, filters } = eventSettings(resolveWaitEvent(wait.event, catalog.rows.triggers)?.choice.row);
  // A wait listens for one named event, so unlike a trigger it can never leave the name open.
  if (nameField && waitEventIncomplete(wait.event)) {
    return { ask: "setting", nodeId: id, fieldId: nameField.id };
  }
  return blankFilter(id, filters, wait.conditions ?? [], "event");
}

function stepQuestion(step: StepNode, tree: WorkflowTree, catalog: BuilderCatalog): Question | undefined {
  const isLost = (value: unknown) => usesLostDetail(value, tree, step.id, catalog);
  if (step.type === "action") {
    const fields = actionFields(step, catalog);
    const missing = new Set(missingSettings(fields, step.parameters));
    const field = fields.find((candidate) => missing.has(candidate) || isLost(step.parameters[candidate.id]));
    return field && { ask: "setting", nodeId: step.id, fieldId: field.id };
  }
  if (step.type === "condition") {
    const index = step.conditions.findIndex(
      (check) => isBlankCheck(check) || isLost(check.field) || [check.value].flat().some(isLost)
    );
    return index < 0 ? undefined : { ask: "check", nodeId: step.id, index };
  }
  return step.type === "wait" ? waitQuestion(step, catalog) : undefined;
}

/**
 * The first list with nothing to do in it: one that is empty, or that ends in a step
 * that only prepares for the next one. A condition with something under "otherwise" may
 * leave its other branch empty, and an empty "otherwise" is never asked about.
 */
function emptyPlace(steps: readonly StepNode[], path: BranchPath, catalog: BuilderCatalog): Place | undefined {
  const last = steps.at(-1);
  if (
    last === undefined ||
    last.type === "wait" ||
    (last.type === "action" && itemOfAction(last, catalog)?.kind === "lookup")
  ) {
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
    conditions: unansweredFilters(row, "trigger"),
  };
  if (row.canonicalRef) {
    trigger.ref = row.canonicalRef;
  }
  return { ...tree, trigger, steps: tree?.steps ?? [] };
}

/** The tree with `item` added as a step at `place`. */
export function addAction(
  tree: WorkflowTree,
  place: Place,
  item: Extract<BuilderItem, { type: "action" }>
): WorkflowTree {
  return addActionAt(tree, place, item).tree;
}

/** As `addAction`, with the id the new step got. */
export function addActionAt(
  tree: WorkflowTree,
  place: Place,
  item: Extract<BuilderItem, { type: "action" }>
): { tree: WorkflowTree; stepId: string } {
  const stepId = freeStepId(tree, item.label);
  const node = presetToActionNode(toActionPreset(item.row), stepId);
  // Only what the module declares: a 0 made up for a required number would never be asked about.
  const declared = parseConfigFields(item.row.configFields).filter((field) => field.defaultValue !== undefined);
  const parameters = Object.fromEntries(declared.map((field) => [field.id, field.defaultValue]));
  return { tree: insertAt(tree, place, { ...node, parameters }), stepId };
}

/** The tree with an unanswered condition at `place`, so a condition can come first. */
export function addCondition(tree: WorkflowTree, place: Place): WorkflowTree {
  return insertAt(tree, place, blankCondition(tree));
}

/** The tree with a wait at `place`, for nothing yet, so a wait can come first. */
export function addWait(tree: WorkflowTree, place: Place): WorkflowTree {
  return insertAt(tree, place, { type: "wait", id: freeStepId(tree, "Wait"), wait: { type: "event", event: "" } });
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

export function freeStepId(tree: WorkflowTree, label: string): string {
  // A step named after one of the engine's own sources would hide it from the steps after it.
  return generateStepId(label, new Set([...collectStepIds(tree.steps), ...ENGINE_SOURCES]));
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
