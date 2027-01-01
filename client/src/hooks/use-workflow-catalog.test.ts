import { describe, expect, test } from "bun:test";
import { BUILTIN_MODULE_LABEL } from "@shared/module-labels";
import {
  builtInLast,
  type CatalogActionRow,
  type CatalogTriggerRow,
  toActionPreset,
  toTriggerPreset,
} from "@/hooks/use-workflow-catalog";
import { buildAlertTree, flattenAlertTree } from "@/lib/alert-groups";
import { waitEventGroups } from "@/lib/wait-event";
import { triggerNodeLabel } from "@/lib/workflow-node-label";
import { withoutRepeatedBuiltIns } from "@/lib/workflow-presets";

const base = {
  id: "row",
  name: "A row",
  description: "What it does",
  category: "",
  color: "",
  icon: "",
};

const configFields = [
  {
    id: "choice",
    label: "Choice",
    type: "select",
    options: [{ value: "a", label: "A" }],
    source: { kind: "internal", request: { event: "list-choices" } },
  },
];

const trigger: CatalogTriggerRow = {
  ...base,
  event: "twitch:cheer",
  sentence: "  ",
  emits: [{ path: "amount" }, { path: "" }],
  configFields,
  canonicalRef: "mod:trigger:alerts",
};

const action: CatalogActionRow = {
  ...base,
  functionCall: "alert",
  sentence: "  ",
  returns: [{ path: "next" }, { path: "" }],
  configFields,
  canonicalRef: "mod:action:alert",
};

describe("catalog normalisers", () => {
  test("a blank sentence is no sentence at all", () => {
    expect(toTriggerPreset(trigger).sentence).toBeUndefined();
    expect(toActionPreset(action).sentence).toBeUndefined();
  });

  test("the two kinds keep their different moduleLabel fallbacks", () => {
    expect(toTriggerPreset(trigger).source).toBeUndefined();
    expect(toActionPreset(action).source).toBe(BUILTIN_MODULE_LABEL);
  });

  test("config fields carry the module and the field-options owner from the canonical id", () => {
    const fields = toTriggerPreset(trigger).config?.fields ?? [];
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({
      id: "choice",
      options: [{ value: "a", label: "A" }],
      source: {
        kind: "internal",
        reference: { moduleId: "mod", declaration: "trigger", declarationId: "alerts", fieldId: "choice" },
      },
    });

    const actionFields = toActionPreset(action).config?.fields ?? [];
    expect(actionFields[0].source).toMatchObject({
      reference: { moduleId: "mod", declaration: "action", declarationId: "alert", fieldId: "choice" },
    });
  });

  test("emits and returns keep only data-shape entries with a path", () => {
    expect(toTriggerPreset(trigger).emits).toEqual([{ path: "amount" }]);
    expect(toActionPreset(action).config?.outputs).toEqual([{ path: "next" }]);
  });
});

describe("a trigger both the engine and an installed module offer", () => {
  const follow = { ...base, event: "follow.received", taxonomy: ["platform.twitch", "alert.follow"] };
  const installed: CatalogTriggerRow = {
    ...follow,
    id: "installed",
    name: "Channel follow",
    canonicalRef: "a:trigger:f",
  };
  const builtIn: CatalogTriggerRow = {
    ...follow,
    id: "own",
    name: "Someone follows",
    canonicalRef: "b:trigger:f",
    taxonomy: ["platform.any"],
    builtIn: true,
  };
  const onlyBuiltIn: CatalogTriggerRow = { ...builtIn, id: "timer", name: "Timer ended", event: "timer.ended" };
  const catalog = builtInLast([builtIn, onlyBuiltIn, installed]);
  const presets = catalog.map(toTriggerPreset);

  test("is offered once, as the module's, and the engine's other triggers stay", () => {
    expect(withoutRepeatedBuiltIns(presets).map((preset) => preset.id)).toEqual(["installed", "timer"]);
  });

  test("is offered once where a wait is chosen", () => {
    const offered = waitEventGroups(catalog).flatMap((group) => group.choices.map((choice) => choice.row.id));
    expect(offered.sort()).toEqual(["installed", "timer"]);
  });

  test("is listed once in the Alerts menu", () => {
    const listed = flattenAlertTree(buildAlertTree(presets)).flatMap((section) => section.presets);
    expect(listed.map((preset) => preset.id)).toEqual(["installed"]);
  });

  test("keeps its own name on an alert saved with it", () => {
    expect(triggerNodeLabel({ event: "follow.received", ref: "b:trigger:f" }, catalog)).toBe("Someone follows");
    expect(triggerNodeLabel({ event: "follow.received" }, catalog)).toBe("Channel follow");
  });

  test("is offered as the engine's when no module has it", () => {
    expect(withoutRepeatedBuiltIns([builtIn].map(toTriggerPreset)).map((preset) => preset.id)).toEqual(["own"]);
  });
});
