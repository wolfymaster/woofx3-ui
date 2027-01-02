import { expect, test } from "bun:test";
import type { ActionNode, WorkflowTree } from "@/lib/workflow-tree";
import { builderCatalog } from "./catalog";
import { detailsBefore } from "./scope";
import { sentenceOf } from "./sentence";
import { settingsOf } from "./settings";
import { actionRow, triggerRow } from "./test-rows";

const setting = { id: "target", label: "Target", type: "text", required: true };
const catalog = builderCatalog({
  triggers: [triggerRow("Someone arrives")],
  actions: [
    actionRow("run", {
      name: "Run anything",
      handlerType: "function",
      internal: true,
      configFields: [setting],
      returns: [{ path: "result", label: "Result", type: "string" }],
    }),
  ],
});
const tree = (step: Partial<ActionNode>): WorkflowTree => ({
  trigger: { type: "trigger", id: "trigger", event: "acme.Someone arrives", conditions: [] },
  steps: [
    { type: "action", id: "first", action: "function", parameters: {}, ...step },
    { type: "action", id: "last", action: "function", ref: "run", parameters: {} },
  ],
});
const labels = (read: WorkflowTree) => detailsBefore(read, "last", catalog).map((detail) => detail.label);

test("a removed app's step is not read, set up or used as the action that runs any function", () => {
  const gone = tree({ ref: "gone", function: "gone.boost" });
  expect(sentenceOf(gone, catalog)).toContain("do something that isn't available");
  expect(settingsOf(gone, "first", catalog)).toEqual([]);
  expect(labels(gone)).not.toContain("Result");
});

test("the action that runs any function still is", () => {
  const own = tree({ ref: "run", function: "acme.boost" });
  expect(sentenceOf(own, catalog)).not.toContain("isn't available");
  expect(settingsOf(own, "first", catalog).map(({ field }) => field.id)).toEqual(["target"]);
  expect(labels(own)).toContain("Result");
});
