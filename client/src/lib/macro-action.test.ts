import { beforeEach, expect, test } from "bun:test";
import type { MacroId } from "@/engine/types";
import { builderCatalog } from "@/lib/builder/catalog";
import { findables } from "@/lib/builder/lookups";
import { sentenceOf } from "@/lib/builder/sentence";
import { actionRow } from "@/lib/builder/test-rows";
import {
  $macroDraft,
  type MacroDraft,
  macroActionOf,
  macroActionTree,
  openMacroAction,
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

test("an action keeps its settings on the way into the builder, out of it and into storage", () => {
  const stored = {
    action: "say",
    ref: "say",
    parameters: storableMacroAction({ action: "say", parameters: { $a: "{{who}}" } }).parameters,
  };
  expect(Object.keys(stored.parameters ?? {})).not.toContain("$a");
  const tree = macroActionTree(openMacroAction(stored));
  expect(tree.steps).toMatchObject([{ parameters: { $a: "{{who}}" } }]);
  const made = macroActionOf(tree);
  expect(made && storableMacroAction(made)).toEqual(stored);
  expect(macroActionOf(macroActionTree(null))).toBeNull();
});

test("it reads as started by the press, and nothing is looked up for it", () => {
  const installed = builderCatalog({
    triggers: [],
    actions: [
      actionRow("wave", { sentence: "wave" }),
      actionRow("points", {
        lookup: true,
        returns: [{ path: "total", type: "number", label: "their points" }],
      }),
    ],
  });
  const catalog = withButtonStart(installed);
  const tree = macroActionTree({ action: "wave", ref: "wave", parameters: {} });
  expect(sentenceOf(tree, catalog)).toBe("When you press this button, wave.");
  const offered = (from: typeof catalog) => findables(from);
  expect(offered(installed)).not.toEqual([]);
  expect(offered(catalog)).toEqual([]);
});
