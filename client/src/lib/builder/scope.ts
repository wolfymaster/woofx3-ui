import type { DataShapeField } from "@woofx3/api/ui-schema";
import type { CatalogTriggerRow } from "@/hooks/use-workflow-catalog";
import {
  type ConditionField,
  findConditionField,
  inSentence,
  kindOfType,
  triggerFieldChoices,
} from "@/lib/condition-builder";
import { parseDataShapeFields } from "@/lib/parse-config-fields";
import { isDelayWait } from "@/lib/wait-config";
import { payloadFieldLabel, resolveWaitEvent } from "@/lib/wait-event";
import { resolveCatalogAction, resolveCatalogTrigger } from "@/lib/workflow-node-label";
import type { StepNode, WaitNode, WorkflowTree } from "@/lib/workflow-tree";
import { collectPredecessorSteps, ENGINE_SOURCES } from "@/lib/workflow-variables";
import type { BuilderCatalog } from "./catalog";
import { referencesOf } from "./tree-reading";

/** Something the trigger or an earlier step hands on, which a later step can use. */
export interface Detail extends ConditionField {
  /** Its module gave it a short plain name. One without belongs under "More details". */
  named: boolean;
  example?: unknown;
  /** On a yes or no whose label already reads as true: how it reads when it is false. */
  whenFalse?: string;
}

/**
 * What the step can use: what the trigger and every step sure to have run before it hand
 * on. A step after a split is offered nothing from inside the split, since only one side
 * of it ran.
 *
 * Every label is different, as a label is all a person sees of a detail. When two steps
 * hand on the same thing, the later one says which step it is from.
 */
export function detailsBefore(tree: WorkflowTree, stepId: string, catalog: BuilderCatalog): Detail[] {
  const taken = new Set<string>();
  const steps = collectPredecessorSteps(tree.steps, stepId) ?? [];
  return [triggerDetails(tree, catalog), ...steps.map((step) => stepDetails(step, catalog))].flat().map((detail) => {
    const label = freeLabel(detail, taken);
    taken.add(label);
    return { ...detail, label };
  });
}

/**
 * Whether `value` uses something the step can no longer have: a detail the trigger does not
 * hand on, or a step that is gone or now runs later. A trigger that declares no details
 * might hand on anything, so nothing is held against it.
 */
export function usesLostDetail(value: unknown, tree: WorkflowTree, stepId: string, catalog: BuilderCatalog): boolean {
  const earlier = new Set((collectPredecessorSteps(tree.steps, stepId) ?? []).map((step) => step.id));
  const declared = parseDataShapeFields(resolveCatalogTrigger(tree.trigger, catalog.rows.triggers)?.emits);
  const isLost = (reference: string) => {
    const [source, part, ...path] = reference.split(".");
    if (!ENGINE_SOURCES.has(source)) {
      return !earlier.has(source);
    }
    if (source !== "trigger" || part !== "data" || path.length === 0 || declared.length === 0) {
      return false;
    }
    const wanted = path.join(".");
    return !declared.some((field) => `${wanted}.`.startsWith(`${field.path}.`) || field.path.startsWith(`${wanted}.`));
  };
  return referencesOf(value).some(isLost);
}

function freeLabel({ label, group }: Detail, taken: ReadonlySet<string>): string {
  if (!taken.has(label)) {
    return label;
  }
  let candidate = `${label} (${group})`;
  for (let n = 2; taken.has(candidate); n++) {
    candidate = `${label} (${group} ${n})`;
  }
  return candidate;
}

function triggerDetails(tree: WorkflowTree, catalog: BuilderCatalog): Detail[] {
  return eventDetails(resolveCatalogTrigger(tree.trigger, catalog.rows.triggers), "trigger");
}

/** What an event says, read from `source`: the trigger, a wait's id, or `event` in a wait's own conditions. */
export function eventDetails(row: CatalogTriggerRow | undefined, source: string): Detail[] {
  const choices = triggerFieldChoices(row);
  return parseDataShapeFields(row?.emits).map((field) => ({
    ...detail(field, `\${${source}.data.${field.path}}`, row?.name ?? ""),
    ...withChoices(choices.get(field.path)),
  }));
}

function stepDetails(step: StepNode, catalog: BuilderCatalog): Detail[] {
  if (step.type === "action") {
    const row = resolveCatalogAction(step, catalog.rows.actions);
    return parseDataShapeFields(row?.returns).map((field) => ({
      ...detail(field, `\${${step.id}.${field.path}}`, row?.name ?? step.id),
      ...withChoices(field.options),
    }));
  }
  return step.type === "wait" ? waitDetails(step, catalog) : [];
}

function waitDetails({ id, wait }: WaitNode, catalog: BuilderCatalog): Detail[] {
  if (isDelayWait(wait)) {
    return [];
  }
  const row = resolveWaitEvent(wait.event, catalog.rows.triggers)?.choice.row;
  const group = row?.name ?? "the wait";
  const own = (path: string, label: string, kind: Detail["kind"]): Detail => ({
    ref: `\${${id}.${path}}`,
    label,
    group,
    kind,
    named: true,
  });
  return [
    ...eventDetails(row, id),
    ...(wait.aggregation ? [own("count", "how many times it happened", "number")] : []),
    ...(wait.aggregation?.strategy === "sum" ? [own("sum", "the total", "number")] : []),
    ...(wait.onTimeout === "continue"
      ? [{ ...own("satisfied", "it happened in time", "boolean"), whenFalse: "it didn't happen in time" }]
      : []),
  ];
}

function detail(field: DataShapeField, ref: string, group: string): Detail {
  return {
    ref,
    label: field.label ?? inSentence(payloadFieldLabel(field.path)),
    group,
    kind: kindOfType(field.type),
    named: field.label !== undefined,
    ...(field.description ? { description: field.description } : {}),
    ...(field.example === undefined ? {} : { example: field.example }),
  };
}

function withChoices(choices: Detail["choices"]): Partial<Detail> {
  return choices ? { kind: "choice", choices } : {};
}

/** Text with each detail it uses shown by name: "Hi {their name}". */
export function inWords(value: unknown, details: readonly Detail[]): unknown {
  if (typeof value !== "string") {
    return value;
  }
  return value.replace(/\$\{[^{}]+\}/g, (ref) => {
    const detail = findConditionField(details, ref);
    return detail ? `{${detail.label}}` : ref;
  });
}

/** What `inWords` shows, as it is saved. Braces around anything that is not a detail are just text. */
export function fromWords(text: string, details: readonly Detail[]): string {
  const refs = new Map(details.map((detail) => [detail.label, detail.ref]));
  return text.replace(/(?<!\$)\{([^{}]+)\}/g, (typed, label) => refs.get(label.trim()) ?? typed);
}
