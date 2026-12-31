import { describe, expect, test } from "bun:test";
import type { StepNode, WorkflowTree } from "@/lib/workflow-tree";
import { builderCatalog } from "./catalog";
import { findables, lookUp } from "./lookups";
import { detailsBefore, fromWords, inWords } from "./scope";
import { sentenceOf, stopsOf, storyOf } from "./sentence";
import { answerSetting } from "./settings";
import { stopSettings } from "./stop-settings";
import { actionRow, triggerRow } from "./test-rows";

const catalog = builderCatalog({
  triggers: [
    triggerRow("arrives", {
      sentence: "someone arrives",
      configFields: [{ id: "friends", label: "Friends", type: "number", unit: "friends" }],
      emits: [{ path: "name", type: "string", label: "their name" }],
    }),
  ],
  actions: [
    actionRow("say", {
      sentence: "say {message}",
      configFields: [
        { id: "message", label: "Message", type: "text", required: true },
        { id: "loud", label: "Loudly", type: "toggle" },
      ],
    }),
    actionRow("show", { sentence: "show it", configFields: [{ id: "layout", label: "Alert", type: "layout" }] }),
    actionRow("points", {
      category: "profile.read",
      lookup: true,
      returns: [
        { path: "points", type: "number", label: "their points" },
        { path: "raw", type: "string" },
      ],
    }),
  ],
});
const ref = (path: string) => `\${${path}}`;
const treeWith = (...steps: StepNode[]): WorkflowTree => ({
  trigger: { type: "trigger", id: "trigger", event: "acme.arrives", ref: "arrives", conditions: [] },
  steps,
});
const say: StepNode = { type: "action", id: "say", action: "say", ref: "say", parameters: { message: "Hi" } };

function listed(tree: WorkflowTree, nodeId: string): string[] {
  const stop = stopsOf(storyOf(tree, catalog)).find((candidate) => candidate.nodeId === nodeId);
  if (!stop) {
    throw new Error(`no stop "${nodeId}"`);
  }
  return stopSettings(tree, stop, catalog, {}).map(({ fieldId, label, said }) => `${fieldId}: ${label}: ${said}`);
}

describe("stopSettings", () => {
  test("lists what the sentence says and what it leaves out", () => {
    expect(listed(treeWith(say), "say")).toEqual(["message: Message: “Hi”", "loud: Loudly: not set"]);
    expect(listed(treeWith(say), "trigger")).toEqual(["friends: Friends: any friends"]);
  });

  test("says only that something is set when it was drawn", () => {
    const show = (parameters: Record<string, unknown>): StepNode => ({
      type: "action",
      id: "show",
      action: "show",
      ref: "show",
      parameters,
    });
    expect(listed(treeWith(show({ layout: { widgets: {} } })), "show")).toEqual(["layout: Alert: set"]);
    expect(listed(treeWith(show({})), "show")).toEqual(["layout: Alert: not set"]);
  });

  test("lists each check of a condition by how it joins the others", () => {
    const check = { field: ref("trigger.data.name"), operator: "eq" as const, value: "Sam" };
    const both: StepNode = {
      type: "condition",
      id: "c",
      conditions: [check, { ...check, value: "Alex" }],
      conditionLogic: "or",
      thenBranch: [say],
      elseBranch: [],
    };
    expect(listed(treeWith(both), "c")).toEqual(["0: Only if: their name is “Sam”", "1: Or: their name is “Alex”"]);
  });

  test("lists a wait's own settings around those of what it waits for", () => {
    const pause: StepNode = { type: "wait", id: "w", wait: { type: "delay", durationMs: 5000 } };
    expect(listed(treeWith(pause, say), "w")).toEqual(["@kind: Wait for: a set time", "@time: How long: 5 seconds"]);
    const until: StepNode = { type: "wait", id: "w", wait: { type: "event", event: "acme.arrives" } };
    expect(listed(treeWith(until, say), "w")).toEqual([
      "@kind: Wait for: something to happen",
      "@event: Until: arrives",
      "friends: Friends: any friends",
      "@enough: Enough: the first time",
      "@ifNot: If it doesn't happen: keep waiting",
    ]);
  });
});

test("text reads with names in it and is saved with references", () => {
  const details = detailsBefore(treeWith(say), "say", catalog);
  const saved = `Hi ${ref("trigger.data.name")}, {friend} and ${ref("round(1)")}`;
  const shown = `Hi {their name}, {friend} and ${ref("round(1)")}`;
  expect(inWords(saved, details)).toBe(shown);
  expect(fromWords(shown, details)).toBe(saved);
});

test("something can be looked up to answer with", () => {
  expect(findables(catalog).map((findable) => findable.label)).toEqual(["their points"]);
  const tree = treeWith(say);
  const found = lookUp(tree, "say", findables(catalog)[0]);
  const next = answerSetting(found.tree, "say", "message", { value: `You have ${found.ref}` }, catalog);
  expect(sentenceOf(next, catalog)).toBe("When someone arrives, say “You have {their points}”.");
});
