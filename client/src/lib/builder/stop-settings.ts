import type { ConfigField } from "@woofx3/api/ui-schema";
import { fieldPart } from "@/lib/condition-sentence";
import { actionOptionLabels } from "@/lib/step-summary";
import { isDelayWait } from "@/lib/wait-config";
import { resolveWaitEvent } from "@/lib/wait-event";
import { ANY_CONDITION } from "@/lib/workflow-presets-json";
import type { WaitNode, WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog } from "./catalog";
import { durationText, type Stop, type ThingNames } from "./sentence";
import { type Setting, settingsOf, stepOf } from "./settings";
import { enoughOf, type IfNot, ifNotOf, WAIT_SETTINGS } from "./waits";

/** One setting of a stop, as it is listed to be changed. */
export interface StopSetting {
  fieldId: string;
  label: string;
  /** What it is now, in the words of the sentence. */
  said: string;
}

/** Everything about a stop that can be changed, including what its sentence leaves out. */
export function stopSettings(
  tree: WorkflowTree,
  stop: Stop,
  catalog: BuilderCatalog,
  names: ThingNames
): StopSetting[] {
  const own = settingsOf(tree, stop.nodeId, catalog).map((setting) => ({
    fieldId: setting.field.id,
    label: setting.field.label,
    said: saidOf(stop, setting.field.id) ?? unsaid(setting, stop, names),
  }));
  if (stop.kind === "condition") {
    return stop.parts.flatMap((part, index) =>
      part.kind === "field"
        ? [{ fieldId: part.fieldId, label: joiningWord(stop.parts[index - 1]?.text), said: part.text }]
        : []
    );
  }
  if (stop.kind !== "wait") {
    return own;
  }
  const step = stepOf(tree, stop.nodeId);
  return step.type === "wait" ? waitSettings(tree, step, own, catalog) : own;
}

/** Checks are joined with "if", "and" or "or", which say enough about each to list it by. */
function joiningWord(before: string | undefined): string {
  const word = before?.trim() ?? "";
  return word === "if" || word === "" ? "Only if" : word.charAt(0).toUpperCase() + word.slice(1);
}

const IF_NOT_SAID: Record<IfNot, string> = {
  keepWaiting: "keep waiting",
  stop: "stop here",
  carryOn: "carry on anyway",
  somethingElse: "do something else",
};

function waitSettings(
  tree: WorkflowTree,
  { id, wait }: WaitNode,
  own: StopSetting[],
  catalog: BuilderCatalog
): StopSetting[] {
  if (isDelayWait(wait)) {
    return [
      { fieldId: WAIT_SETTINGS.kind, label: "Wait for", said: "a set time" },
      { fieldId: WAIT_SETTINGS.time, label: "How long", said: durationText(wait.durationMs) },
    ];
  }
  const kind = { fieldId: WAIT_SETTINGS.kind, label: "Wait for", said: "something to happen" };
  const row = resolveWaitEvent(wait.event, catalog.rows.triggers)?.choice.row;
  if (!row) {
    return [kind];
  }
  const { how, target } = enoughOf(tree, id, catalog);
  return [
    kind,
    { fieldId: WAIT_SETTINGS.event, label: "Until", said: row.name },
    ...own,
    {
      fieldId: WAIT_SETTINGS.enough,
      label: "Enough",
      said: how === "first" ? "the first time" : how === "count" ? `${target} times` : `${target} in all`,
    },
    { fieldId: WAIT_SETTINGS.ifNot, label: "If it doesn't happen", said: IF_NOT_SAID[ifNotOf(tree, id)] },
  ];
}

function saidOf(stop: Stop, fieldId: string): string | undefined {
  return stop.parts.find((part) => part.kind === "field" && part.fieldId === fieldId)?.text || undefined;
}

function unsaid({ field, value, operator }: Setting, stop: Stop, names: ThingNames): string {
  if (operator === null) {
    return anyText(field);
  }
  if (value === undefined) {
    return "not set";
  }
  // Something drawn in an editor of its own, which has no words.
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return "set";
  }
  const labels = new Map([...actionOptionLabels([field], {}, names), ...(names.loaded?.get(stop.nodeId) ?? new Map())]);
  return fieldPart(field, value, labels).text;
}

/** What a setting is called when anything goes. A module can leave it out of its sentence, so that is never blank. */
export function anyText(field: ConfigField): string {
  return fieldPart(field, ANY_CONDITION, new Map()).text || `any ${field.label.toLowerCase()}`;
}
