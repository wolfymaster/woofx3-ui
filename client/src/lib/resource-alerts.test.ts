import { describe, expect, test } from "bun:test";
import type { WorkflowDefinition } from "@woofx3/api";
import { builderCatalog } from "@/lib/builder/catalog";
import { openSaved } from "@/lib/builder/saved";
import { actionRow, triggerRow } from "@/lib/builder/test-rows";
import type { ResourceAction } from "@/lib/resource-actions";
import { beginningAbout, resourceAlerts } from "@/lib/resource-alerts";
import type { ActionPreset } from "@/lib/workflow-presets";

const MUG = "acme:mug:blue";
const OTHER_MUG = "acme:mug:red";
const FILL = "acme:function:mug.fill";

const fill: ResourceAction = {
  preset: { id: "fill", name: "Fill a mug", handlerType: "function", functionCall: FILL } as ActionPreset,
  fieldId: "which",
};

const fillStep = (id: string, mug: string, extra: object = {}) => ({
  id,
  type: "action",
  action: "function",
  function: FILL,
  parameters: { which: mug },
  ...extra,
});

function alert(id: string, trigger: object, tasks: object[]) {
  const opened = openSaved({ name: id, trigger: { type: "event", ...trigger }, tasks } as WorkflowDefinition);
  if (!opened.editable) {
    throw new Error(`${id}: ${opened.reason}`);
  }
  return { id, tree: opened.tree };
}

const emptied = (mug: string) => ({
  event: "acme.mug_emptied",
  conditions: [{ field: "${trigger.data.mug}", operator: "eq", value: mug }],
});
const raid = { event: "raid.received" };
const ids = (alerts: { id: string }[]) => alerts.map(({ id }) => id);

describe("resourceAlerts", () => {
  test("parts what an instance of a made-up kind starts from what changes it", () => {
    const alerts = [
      alert("mug-emptied", emptied(MUG), [{ id: "say", type: "action", action: "acme.say", parameters: {} }]),
      alert("raid-fills", raid, [fillStep("a", MUG)]),
      alert("another-mug", emptied(OTHER_MUG), [fillStep("a", OTHER_MUG)]),
      alert("unrelated", raid, [{ id: "say", type: "action", action: "acme.say", parameters: {} }]),
    ];
    const { startedBy, changing } = resourceAlerts(alerts, [fill], MUG);
    expect(ids(startedBy)).toEqual(["mug-emptied"]);
    expect(ids(changing)).toEqual(["raid-fills"]);
  });

  test("one it starts that also changes it is shown once, under what it starts", () => {
    const { startedBy, changing } = resourceAlerts([alert("refill", emptied(MUG), [fillStep("a", MUG)])], [fill], MUG);
    expect(ids(startedBy)).toEqual(["refill"]);
    expect(changing).toEqual([]);
  });

  test("a step inside a condition counts as changing it", () => {
    const sometimes = alert("sometimes", raid, [
      { id: "if", type: "condition", conditions: [{ field: "a", operator: "eq", value: 1 }], onTrue: ["a"] },
      fillStep("a", MUG, { dependsOn: ["if"] }),
    ]);
    expect(ids(resourceAlerts([sometimes], [fill], MUG).changing)).toEqual(["sometimes"]);
  });

  test("another kind's action holding the same id changes nothing here", () => {
    expect(resourceAlerts([alert("raid-fills", raid, [fillStep("a", MUG)])], [], MUG).changing).toEqual([]);
  });
});

describe("beginningAbout", () => {
  const which = { id: "which", label: "Which", type: "resource_ref", resourceKind: "acme:mug" };
  const catalog = builderCatalog({
    triggers: [triggerRow("emptied", { configFields: [which] }), triggerRow("arrives")],
    actions: [actionRow("fill", { configFields: [which] })],
  });
  const mug = { canonicalId: MUG, moduleName: "acme", kind: "mug" };

  test.each([
    ["a trigger", "emptied", { trigger: { ref: "emptied", settings: { which: MUG } } }],
    ["an action", "fill", { action: { ref: "fill", settings: { which: MUG } } }],
    ["one that has nothing to do with the kind", "arrives", undefined],
    ["one whose app is gone", "gone", undefined],
  ])("%s", (_, ref, expected) => {
    expect(beginningAbout(mug, ref, catalog)).toEqual(expected);
  });
});
