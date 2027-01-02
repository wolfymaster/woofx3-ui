import { escapeDollarKeys, unescapeDollarKeys } from "@shared/dollar-keys";
import { atom } from "nanostores";
import type { MacroId, MacroInput } from "@/engine/types";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { ownStart, withStart } from "@/lib/builder-start";
import { type MacroActionStep, macroStepFromNode, macroStepNode } from "@/lib/macro-pad";
import type { WorkflowTree } from "@/lib/workflow-tree";

/** The page where a macro pad button's action is made. What it works on is `$macroDraft`. */
export const MACRO_ACTION_PATH = "/stream/macro-action";

/** A button being made or changed, kept while its action is made on another page. */
export interface MacroDraft {
  /** The saved button it changes; null for a new one. */
  macroId: MacroId | null;
  input: MacroInput;
  /** The label as typed; null while it follows the action. */
  typedLabel: string | null;
  /** The page whose macro pad it was opened on, which then opens it again. */
  returnTo: string;
  /** The instance it is for, since another one shows its own pad at the same address. */
  instanceId: string | null;
}

/** Held in memory only, so a reload drops it, as closing the editor does. */
// stylegate:ignore ANY-LAY-005 reason="screen state shared between pages is kept in nanostores here"
export const $macroDraft = atom<MacroDraft | null>(null);

/** The draft opened at `path`, which is then the caller's: a page can show the pad more than once. */
export function takeMacroDraft(path: string, instanceId: string | null): MacroDraft | null {
  const draft = $macroDraft.get();
  if (draft?.returnTo !== path || draft.instanceId !== instanceId) {
    return null;
  }
  $macroDraft.set(null);
  return draft;
}

/** A press says nothing a setting could use, so its event is one no installed trigger has. */
const PRESS = "a press";

/**
 * The catalog for a button's action: started by the press, and without what only looks something up
 * for a later step, since there is none.
 */
export function withButtonStart(catalog: BuilderCatalog): BuilderCatalog {
  const start = ownStart({
    event: PRESS,
    name: "Button press",
    sentence: "you press this button",
    emits: [],
    icon: "SquareMousePointer",
  });
  return withStart({ ...catalog, items: catalog.items.filter(({ kind }) => kind !== "lookup") }, start);
}

/** A stored action as it is edited, with its settings' own names. */
export function openMacroAction(stored: MacroActionStep): MacroActionStep {
  return { ...stored, parameters: unescapeDollarKeys(stored.parameters ?? {}) as Record<string, unknown> };
}

/** An edited action as a button stores it. */
export function storableMacroAction(step: MacroActionStep): MacroActionStep {
  return { ...step, parameters: escapeDollarKeys(step.parameters ?? {}) as Record<string, unknown> };
}

/** A button's action as the builder reads it. */
export function macroActionTree(step: MacroActionStep | null): WorkflowTree {
  return {
    trigger: { type: "trigger", id: "trigger", event: PRESS, conditions: [] },
    steps: step === null ? [] : [macroStepNode(step)],
  };
}

/** The action `tree` holds, or null while none is picked. */
export function macroActionOf({ steps }: WorkflowTree): MacroActionStep | null {
  const [step] = steps;
  return step?.type === "action" ? macroStepFromNode(step) : null;
}
