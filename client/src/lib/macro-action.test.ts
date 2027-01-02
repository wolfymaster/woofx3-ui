import { beforeEach, expect, test } from "bun:test";
import type { MacroId } from "@/engine/types";
import { builderCatalog } from "@/lib/builder/catalog";
import { sentenceOf } from "@/lib/builder/sentence";
import { actionRow } from "@/lib/builder/test-rows";
import type { WorkflowTree } from "@/lib/workflow-tree";
import {
  $macroDraft,
  firstMacroAction,
  type MacroDraft,
  macroSteps,
  macroTree,
  storableMacroAction,
  takeMacroDraft,
  withButtonStart,
} from "./macro-action";

const draft: MacroDraft = {
  macroId: "one" as MacroId,
  input: { label: "", type: "run-action", config: {} },
  typedLabel: null,
  returnTo: "/?tab=main",
  instanceId: "mine",
};
beforeEach(() => $macroDraft.set(draft));

test("a draft goes once, to the page and instance it was opened on", () => {
  expect(takeMacroDraft("/", "mine")).toBeNull();
  expect(takeMacroDraft("/?tab=main", "other")).toBeNull();
  expect(takeMacroDraft("/?tab=main", "mine")).toBe(draft);
  expect(takeMacroDraft("/?tab=main", "mine")).toBeNull();
});

const say = (text: string) => ({ action: "say", ref: "say", parameters: { $a: text } });

test("one action set up in the button's own editor opens as a series of one", () => {
  const { steps } = macroTree({ actionStep: storableMacroAction(say("{{who}}")) });
  expect(steps).toMatchObject([say("{{who}}")]);
  expect(macroTree({}).steps).toEqual([]);
});

test("a series with a wait and a condition is the same after being stored", () => {
  const tree: WorkflowTree = {
    ...macroTree({}),
    steps: [
      { type: "wait", id: "pause", wait: { type: "delay", durationMs: 2000 } },
      {
        type: "condition",
        id: "check",
        conditions: [{ field: "${pause.done}", operator: "eq", value: true }],
        thenBranch: [{ type: "action", id: "yes", ...say("yes") }],
        elseBranch: [{ type: "action", id: "no", ...say("no") }],
      },
      { type: "action", id: "last", ...say("last") },
    ],
  };
  const steps = macroSteps(tree);
  expect(JSON.stringify(steps)).not.toMatch(/"\$\w+":/);
  expect(macroTree({ steps }).steps).toMatchObject(tree.steps);
  expect(firstMacroAction({ steps })?.parameters).toEqual({ $a: "yes" });
});

test("it reads as started by the press", () => {
  const catalog = withButtonStart(builderCatalog({ triggers: [], actions: [actionRow("wave", { sentence: "wave" })] }));
  const tree = macroTree({ actionStep: { action: "wave", ref: "wave", parameters: {} } });
  expect(sentenceOf(tree, catalog)).toBe("When you press this button, wave.");
});
