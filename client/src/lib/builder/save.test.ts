import { describe, expect, test } from "bun:test";
import { escapeDollarKeys } from "@shared/dollar-keys";
import { ConvexError } from "convex/values";
import { type StepNode, treeToDefinition, type WorkflowTree } from "@/lib/workflow-tree";
import { builderCatalog } from "./catalog";
import { addCondition, addWait } from "./question";
import { readinessOf, type SaveRequests, saveAlert, wordsFor } from "./save";
import { actionRow, triggerRow } from "./test-rows";

const catalog = builderCatalog({
  triggers: [triggerRow("arrives")],
  actions: [
    actionRow("wave"),
    actionRow("say", { configFields: [{ id: "message", label: "Message", type: "text", required: true }] }),
  ],
});
const act = (action: string, parameters: Record<string, unknown> = {}): StepNode => ({
  type: "action",
  id: action,
  action,
  ref: action,
  parameters,
});
const treeWith = (...steps: StepNode[]): WorkflowTree => ({
  trigger: { type: "trigger", id: "trigger", event: "acme.arrives", ref: "arrives", conditions: [] },
  steps,
});
const FIRST = { path: null, index: 0 };

test.each([
  ["nothing", null, "started"],
  ["no step", treeWith(), "started"],
  ["an unanswered setting", treeWith(act("say")), "draft"],
  ["a condition about nothing", addCondition(treeWith(act("wave")), FIRST), "started"],
  ["a wait for nothing", addWait(treeWith(act("wave")), FIRST), "started"],
  ["everything answered", treeWith(act("say", { message: "Hi" })), "finished"],
] as const)("readiness with %s", (_, tree, expected) => {
  expect(readinessOf(tree, catalog)).toBe(expected);
});

const refuse = () => Promise.reject(new Error("not expected"));
const requests = (own: Partial<SaveRequests>): SaveRequests => ({ create: refuse, update: refuse, ...own });

const WAVE = { name: "Wave", description: "Wave" };

describe("saveAlert", () => {
  const tree = treeWith(act("wave"), act("say", { message: "Hi" }));

  test("creates a new alert without an id", async () => {
    const sent: unknown[] = [];
    const create = (definition: unknown) => {
      sent.push(definition);
      return Promise.resolve({ engineWorkflowId: "w1" });
    };
    const outcome = await saveAlert(tree, WAVE, null, requests({ create }));
    expect(outcome).toEqual({ kind: "saved", isCreated: true, stored: { engineWorkflowId: "w1", ...WAVE, tree } });
    expect(sent[0]).toMatchObject({ name: "Wave" });
    expect(sent[0]).not.toHaveProperty("id");
  });

  test("updates from the revision it was read at", async () => {
    const sent: unknown[][] = [];
    const update: SaveRequests["update"] = (...args) => {
      sent.push(args);
      return Promise.resolve({ conflict: false, engineWorkflowId: "w1", revision: 4 });
    };
    const outcome = await saveAlert(tree, WAVE, { engineWorkflowId: "w1", revision: 3 }, requests({ update }));
    expect(sent).toMatchObject([["w1", { id: "w1", name: "Wave" }, 3]]);
    expect(outcome).toMatchObject({ kind: "saved", isCreated: false, stored: { revision: 4 } });
  });

  test("hands back what someone else saved", async () => {
    const theirs = treeWith(act("wave"));
    const definition = escapeDollarKeys({ ...treeToDefinition(theirs), id: "w1", name: "Theirs" });
    const update = () => Promise.resolve({ conflict: true as const, definition, revision: 9 });
    const outcome = await saveAlert(tree, WAVE, { engineWorkflowId: "w1", revision: 3 }, requests({ update }));
    expect(outcome).toMatchObject({
      kind: "conflict",
      revision: 9,
      theirs: { editable: true, tree: { steps: theirs.steps } },
    });
  });

  test.each([
    ["tasks[1].parameters.message: too long; name: required", "This can't be saved: too long", "say"],
    ["trigger.event: required string", "This can't be saved: required string", "trigger"],
    ["tasks[7].id: required string", "This can't be saved: required string", null],
    ["The engine is asleep", "The engine is asleep", null],
  ])("says what is wrong and where: %p", async (thrown, text, nodeId) => {
    const create = () => Promise.reject(new ConvexError(thrown));
    const outcome = await saveAlert(tree, WAVE, null, requests({ create }));
    expect(outcome).toEqual({ kind: "failed", problem: { text, nodeId } });
  });

  test("doesn't send a calculation that can't work", async () => {
    const broken = treeWith(act("wave"), act("say", { message: "$" + "{round(}" }));
    const outcome = await saveAlert(broken, WAVE, null, requests({}));
    expect(outcome).toMatchObject({ kind: "failed", problem: { nodeId: "say" } });
  });
});

describe("the words an alert is saved under", () => {
  const generated = { name: "Add 1 to Deaths.", description: "Add 1 to Deaths." };

  test.each([
    ["a new one", null],
    ["one saved this way before, whatever its things are called by now", generated],
  ])("are what it says: %s", (_case, stored) => {
    expect(wordsFor("New words.", stored)).toEqual({ name: "New words.", description: "New words." });
  });

  test.each([{ name: "Welcome" }, { name: "Welcome", description: "Greets people" }])(
    "stay a person's own: %j",
    (stored) => {
      expect(wordsFor("New words.", stored)).toEqual({ description: undefined, ...stored });
    }
  );
});
