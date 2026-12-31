import type { ConditionConfig, ConditionOperator } from "@woofx3/api";
import type { ConfigField } from "@woofx3/api/ui-schema";
import { type SettingProblem, settingProblem, withSetting } from "@/lib/action-settings";
import { comparisonChoices } from "@/lib/condition-comparison";
import { parseConfigFields } from "@/lib/parse-config-fields";
import { isDelayWait } from "@/lib/wait-config";
import {
  eventWildcardValue,
  resolveWaitEvent,
  waitEventChoice,
  waitEventIncomplete,
  waitEventName,
} from "@/lib/wait-event";
import { resolveCatalogAction, resolveCatalogTrigger } from "@/lib/workflow-node-label";
import { type ConditionSource, conditionReference } from "@/lib/workflow-presets-json";
import {
  type ActionNode,
  findStepInTree,
  type StepNode,
  type TriggerNode,
  updateStepInTree,
  type WorkflowTree,
} from "@/lib/workflow-tree";
import type { BuilderCatalog } from "./catalog";
import { eventSettings, savedFilters } from "./event-settings";
import { dropUnusedLookups } from "./lookups";
import { actionFields, withConditions } from "./tree-reading";

/** One setting of the trigger or a step, with what it holds now. */
export interface Setting {
  field: ConfigField;
  /** Undefined while nobody has answered it, and for an optional one left alone. */
  value: unknown;
  /** Null when anything goes. Undefined on a setting that has no comparison. */
  operator?: ConditionOperator | null;
  /** The comparisons to choose between. Empty when there is only one. */
  comparisons: ConditionOperator[];
  /** More than one of its choices can be picked. */
  several: boolean;
  problem: SettingProblem | null;
}

/** An answer to a setting. `any` is only for one that narrows an event down. */
export type Answer = { any: true } | { value: unknown; operator?: ConditionOperator };

export function settingsOf(tree: WorkflowTree, nodeId: string, catalog: BuilderCatalog): Setting[] {
  if (nodeId === tree.trigger.id) {
    const { event, conditions } = tree.trigger;
    return eventSettingsOf(resolveCatalogTrigger(tree.trigger, catalog.rows.triggers), event, conditions, "trigger");
  }
  const step = stepOf(tree, nodeId);
  if (step.type === "wait" && !isDelayWait(step.wait)) {
    const { event, conditions = [] } = step.wait;
    return eventSettingsOf(waitedRow(event, catalog), event, conditions, "event");
  }
  if (step.type !== "action") {
    return [];
  }
  return actionFields(step, catalog).map((field) => {
    const value = step.parameters[field.id];
    return { field, value, comparisons: [], several: false, problem: settingProblem(field, value) };
  });
}

export function answerSetting(
  tree: WorkflowTree,
  nodeId: string,
  fieldId: string,
  answer: Answer,
  catalog: BuilderCatalog
): WorkflowTree {
  if (nodeId === tree.trigger.id) {
    const row = resolveCatalogTrigger(tree.trigger, catalog.rows.triggers);
    const trigger: TriggerNode = { ...tree.trigger, ...answerEvent(row, tree.trigger, fieldId, answer, "trigger") };
    return { ...tree, trigger };
  }
  const step = stepOf(tree, nodeId);
  if (step.type === "wait" && !isDelayWait(step.wait)) {
    const { conditions = [], ...wait } = step.wait;
    const row = waitedRow(wait.event, catalog);
    const next = answerEvent(row, { event: wait.event, conditions }, fieldId, answer, "event");
    const node = { ...step, wait: withConditions({ ...wait, event: next.event }, next.conditions) };
    return { ...tree, steps: updateStepInTree(tree.steps, nodeId, () => node) };
  }
  if (step.type !== "action" || "any" in answer) {
    throw new Error(`${nodeId}: "${fieldId}" cannot be answered with ${JSON.stringify(answer)}`);
  }
  const next = answerAction(step, fieldId, answer.value, catalog);
  return dropUnusedLookups(tree, { ...tree, steps: updateStepInTree(tree.steps, nodeId, () => next) }, catalog);
}

function waitedRow(event: string, catalog: BuilderCatalog): EventRow {
  return resolveWaitEvent(event, catalog.rows.triggers)?.choice.row;
}

/** The tree with one of a condition's checks changed. */
export function answerCheck(
  tree: WorkflowTree,
  nodeId: string,
  index: number,
  check: ConditionConfig,
  catalog: BuilderCatalog
): WorkflowTree {
  const step = stepOf(tree, nodeId);
  if (step.type !== "condition" || step.conditions[index] === undefined) {
    throw new Error(`${nodeId} has no check ${index}`);
  }
  const next = { ...step, conditions: step.conditions.with(index, check) };
  return dropUnusedLookups(tree, { ...tree, steps: updateStepInTree(tree.steps, nodeId, () => next) }, catalog);
}

/** The tree with one check of a condition that has several taken out. */
export function removeCheck(tree: WorkflowTree, nodeId: string, index: number, catalog: BuilderCatalog): WorkflowTree {
  const step = stepOf(tree, nodeId);
  if (step.type !== "condition" || step.conditions.length < 2) {
    throw new Error(`${nodeId} has no check to spare`);
  }
  const { conditionLogic, ...rest } = step;
  const conditions = step.conditions.toSpliced(index, 1);
  const next = { ...rest, ...(conditions.length > 1 && conditionLogic ? { conditionLogic } : {}), conditions };
  return dropUnusedLookups(tree, { ...tree, steps: updateStepInTree(tree.steps, nodeId, () => next) }, catalog);
}

/** Settings that depended on this one and no longer apply go with the change, as the engine expects. */
function answerAction(step: ActionNode, fieldId: string, value: unknown, catalog: BuilderCatalog): ActionNode {
  const declared = parseConfigFields(resolveCatalogAction(step, catalog.rows.actions)?.configFields);
  requireField(declared, fieldId);
  const next = { ...step, parameters: withSetting(step.parameters, fieldId, value) };
  const kept = new Set(actionFields(next, catalog).map((field) => field.id));
  const dropped = new Set(declared.map((field) => field.id).filter((id) => !kept.has(id)));
  const parameters = Object.fromEntries(Object.entries(next.parameters).filter(([id]) => !dropped.has(id)));
  return { ...next, parameters };
}

type EventRow = ReturnType<typeof resolveCatalogTrigger>;

function eventSettingsOf(
  row: EventRow,
  event: string,
  conditions: readonly ConditionConfig[],
  source: ConditionSource
): Setting[] {
  const { nameField, filters } = eventSettings(row);
  const saved = savedFilters(filters, conditions, source);
  const named = waitEventIncomplete(event) ? undefined : (eventWildcardValue(row?.event ?? "", event) ?? undefined);
  return [
    ...(nameField
      ? [
          {
            field: nameField,
            value: named,
            comparisons: [],
            several: false,
            problem: settingProblem(nameField, named),
          },
        ]
      : []),
    ...filters.map((field) => filterSetting(field, saved.get(field.id))),
  ];
}

function filterSetting(field: ConfigField, condition: ConditionConfig | undefined): Setting {
  const operator = condition ? condition.operator : null;
  const value = condition?.value;
  return {
    field,
    value,
    operator,
    comparisons: comparisonsOf(field, operator),
    several: picksFromList(field),
    problem: condition ? filterProblem(field, condition) : null,
  };
}

/**
 * A number can always be a range, so two alerts can split the amounts between them. A saved
 * comparison the module no longer offers stays listed, so the question shows what is true.
 */
function comparisonsOf(field: ConfigField, saved: ConditionOperator | null): ConditionOperator[] {
  const declared = comparisonChoices(field) ?? [field.operator ?? "eq"];
  const offered: ConditionOperator[] = field.type === "number" ? [...declared, "between"] : [];
  if (saved && offered.length > 0 && !offered.includes(saved)) {
    offered.push(saved);
  }
  return offered;
}

/** Whether the answers are picked from a list rather than typed. */
function picksFromList(field: ConfigField): boolean {
  return field.type === "select" || field.type === "resource_ref";
}

function filterProblem(field: ConfigField, { operator, value }: ConditionConfig): SettingProblem | null {
  if (operator === "between" && Array.isArray(value)) {
    const [min, max] = value;
    return settingProblem({ ...field, type: "range" }, { type: "range", min, max });
  }
  const problems = [value].flat().map((entry) => settingProblem({ ...field, required: true }, entry));
  return problems.find((problem) => problem !== null) ?? null;
}

/** The event's name and conditions with one setting answered. The other conditions stay as they are. */
function answerEvent(
  row: EventRow,
  saved: { event: string; conditions: readonly ConditionConfig[] },
  fieldId: string,
  answer: Answer,
  source: ConditionSource
): { event: string; conditions: ConditionConfig[] } {
  const { nameField, filters } = eventSettings(row);
  const conditions = [...saved.conditions];
  if (row && nameField?.id === fieldId) {
    if ("any" in answer) {
      throw new Error(`"${fieldId}" is part of the event's name, so it cannot be any`);
    }
    const name = String(answer.value ?? "").replace(/^!/, "");
    return { event: waitEventName(waitEventChoice(row), name), conditions };
  }
  const field = requireField(filters, fieldId);
  const at = conditions.findIndex((condition) => condition.field === conditionReference(field, source));
  // Modules write "Any subscription" as a choice whose value is empty, which no event would ever match.
  const isAny = "any" in answer || (!field.required && [answer.value].flat().includes(""));
  const next = isAny ? [] : [filterCondition(field, answer, source)];
  return { event: saved.event, conditions: conditions.toSpliced(at < 0 ? conditions.length : at, 1, ...next) };
}

function filterCondition(
  field: ConfigField,
  { value, operator }: Exclude<Answer, { any: true }>,
  source: ConditionSource
): ConditionConfig {
  const reference = conditionReference(field, source);
  if (Array.isArray(value) && operator === undefined) {
    return value.length === 1
      ? { field: reference, operator: field.operator ?? "eq", value: value[0] }
      : { field: reference, operator: "in", value };
  }
  return { field: reference, operator: operator ?? field.operator ?? "eq", value };
}

function requireField(fields: readonly ConfigField[], id: string): ConfigField {
  const field = fields.find((candidate) => candidate.id === id);
  if (!field) {
    throw new Error(`there is no setting "${id}"`);
  }
  return field;
}

export function stepOf(tree: WorkflowTree, id: string): StepNode {
  const step = findStepInTree(tree.steps, id);
  if (!step) {
    throw new Error(`there is no step "${id}"`);
  }
  return step;
}
