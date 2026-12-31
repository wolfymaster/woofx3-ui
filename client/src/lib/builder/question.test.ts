import { describe, expect, test } from "bun:test";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import type { ConditionNode, StepNode, WaitNode, WorkflowTree } from "@/lib/workflow-tree";
import { type BuilderItem, builderCatalog } from "./catalog";
import {
  addAction,
  addAnotherCondition,
  addCondition,
  conditionFits,
  nextQuestion,
  startWith,
  wrapInCondition,
} from "./question";

const row = (id: string, more: object) => ({
  id,
  name: id,
  canonicalRef: id,
  icon: "Circle",
  moduleName: "acme",
  moduleLabel: "Acme",
  builtIn: false,
  ...more,
});
const field = (id: string, more: object = {}) => ({ id, label: id, type: "text", required: true, ...more });

const catalog = builderCatalog({
  triggers: [
    row("plain", { event: "acme.plain" }),
    row("filtered", {
      event: "acme.filtered",
      configFields: [
        field("platform", { type: "select", required: false, eventPath: "platform", scope: "envelope" }),
        field("amount", { type: "number", operator: "gte", operators: ["gte", "eq"] }),
      ],
    }),
    row("choice", { event: "acme.choice", configFields: [field("tier", { type: "select" })] }),
    row("spoken", { event: "acme.said.*", configFields: [field("word")] }),
    row("command", { event: "acme.*.used", configFields: [field("name", { source: { kind: "commands" } })] }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: [
    row("say", { handlerType: "say", configFields: [field("message"), field("color", { required: false })] }),
    row("wave", { handlerType: "wave" }),
    row("Viewer", { handlerType: "viewer" }),
    row("give", {
      handlerType: "give",
      configFields: [field("amount", { type: "number" }), field("times", { type: "number", defaultValue: 1 })],
    }),
    row("points", { handlerType: "points", category: "profile.read", lookup: true }),
  ] as unknown as WorkflowCatalogAction[],
});

function item<T extends BuilderItem["type"]>(type: T, id: string) {
  const found = catalog.items.find((entry) => entry.type === type && entry.row.id === id);
  if (!found) {
    throw new Error(`no ${type} "${id}"`);
  }
  return found as Extract<BuilderItem, { type: T }>;
}
const from = (id: string) => startWith(null, item("trigger", id));
const add = (tree: WorkflowTree, id: string, index = tree.steps.length) =>
  addAction(tree, { path: null, index }, item("action", id));
const next = (tree: WorkflowTree | null) => nextQuestion(tree, catalog);

/** The detail the "filtered" trigger checks. */
const AMOUNT = `\${trigger.data.amount}`;
const isLive = { field: AMOUNT, operator: "gte", value: 5 } as const;
/** Every condition's checks answered, as a person would before the next question comes. */
function answered(tree: WorkflowTree): WorkflowTree {
  const fill = (steps: StepNode[]): StepNode[] =>
    steps.map((step) =>
      step.type === "condition"
        ? {
            ...step,
            conditions: step.conditions.map(() => isLive),
            thenBranch: fill(step.thenBranch),
            elseBranch: fill(step.elseBranch),
          }
        : step
    );
  return { ...tree, steps: fill(tree.steps) };
}
const condition = (tree: WorkflowTree, index = 0) => tree.steps[index] as ConditionNode;

describe("the next question", () => {
  test("starts with what starts it, then what should happen, then offers more", () => {
    expect(next(null)).toEqual({ ask: "trigger" });
    expect(next(from("plain"))).toEqual({ ask: "step", place: { path: null, index: 0 } });
    expect(next(add(from("plain"), "wave"))).toEqual({ ask: "more" });
  });

  test("asks only for the settings that need an answer", () => {
    const tree = from("filtered");
    expect(next(tree)).toEqual({ ask: "setting", nodeId: "trigger", fieldId: "amount" });
    expect(tree.trigger.conditions).toEqual([{ field: AMOUNT, operator: "gte" }]);
    const any = { ...tree, trigger: { ...tree.trigger, conditions: [] } };
    expect(next(any)).toEqual({ ask: "step", place: { path: null, index: 0 } });

    const say = add(from("plain"), "say");
    expect(next(say)).toEqual({ ask: "setting", nodeId: "say", fieldId: "message" });
  });

  test("takes only the defaults a module declares, and asks for the rest", () => {
    const give = add(from("plain"), "give");
    expect(give.steps).toMatchObject([{ parameters: { times: 1 } }]);
    expect(next(give)).toEqual({ ask: "setting", nodeId: "give", fieldId: "amount" });
  });

  test("asks for a setting that offers no comparison", () => {
    const tree = from("choice");
    expect(next(tree)).toEqual({ ask: "setting", nodeId: "trigger", fieldId: "tier" });
    expect(tree.trigger.conditions.map((check) => check.operator)).toEqual(["eq"]);
  });

  test.each([
    ["command", "name", "acme.hug.used"],
    ["spoken", "word", "acme.said.hug"],
  ])("asks which %s, since its name is part of the event", (id, fieldId, event) => {
    const tree = from(id);
    expect(tree.trigger.conditions).toEqual([]);
    expect(next(tree)).toEqual({ ask: "setting", nodeId: "trigger", fieldId });
    expect(next({ ...tree, trigger: { ...tree.trigger, event } }).ask).toBe("step");
  });

  test("lets a condition or a wait come first, and then asks what to do", () => {
    const conditional = addCondition(from("plain"), { path: null, index: 0 });
    expect(next(conditional)).toEqual({ ask: "check", nodeId: "condition", index: 0 });
    expect(next(answered(conditional))).toEqual({
      ask: "step",
      place: { path: { parentId: "condition", branch: "thenBranch" }, index: 0 },
    });

    const wait: WaitNode = { type: "wait", id: "wait", wait: { type: "delay", durationMs: 5000 } };
    expect(next({ ...from("plain"), steps: [wait] })).toEqual({ ask: "step", place: { path: null, index: 1 } });
  });

  test("asks what to do with something that was only looked up", () => {
    expect(item("action", "points").kind).toBe("lookup");
    expect(next(add(from("plain"), "points"))).toEqual({ ask: "step", place: { path: null, index: 1 } });
  });

  test("never requires an otherwise, and allows only an otherwise", () => {
    const tree = answered(wrapInCondition(add(from("plain"), "wave")));
    expect(condition(tree).thenBranch.map((step) => step.id)).toEqual(["wave"]);
    expect(next(tree)).toEqual({ ask: "more" });
    const flipped = { ...condition(tree), thenBranch: [], elseBranch: condition(tree).thenBranch };
    expect(next({ ...tree, steps: [flipped] })).toEqual({ ask: "more" });
  });

  test("keeps the steps when what starts it changes", () => {
    const tree = startWith(add(from("filtered"), "wave"), item("trigger", "plain"));
    expect(tree.trigger).toEqual({ type: "trigger", id: "trigger", event: "acme.plain", ref: "plain", conditions: [] });
    expect(tree.steps.map((step) => step.id)).toEqual(["wave"]);
  });

  test("never names a step after something the engine already calls that", () => {
    expect(add(from("plain"), "Viewer").steps[0].id).toBe("viewer-2");
  });

  test("asks nothing about a step whose module is gone", () => {
    const gone: StepNode = { type: "action", id: "gone", action: "gone", ref: "gone", parameters: {} };
    expect(next({ ...from("plain"), steps: [gone] })).toEqual({ ask: "more" });
  });
});

describe("another condition", () => {
  const one = answered(wrapInCondition(add(from("plain"), "wave")));

  test("can be true as well, or instead", () => {
    const both = addAnotherCondition(one, condition(one), "all");
    expect(next(both)).toEqual({ ask: "check", nodeId: "condition", index: 1 });
    expect(condition(both).conditionLogic).toBeUndefined();
    expect(conditionFits(condition(both))).toEqual(["all", "otherwise", "separate"]);

    const either = addAnotherCondition(one, condition(one), "any");
    expect(condition(either).conditionLogic).toBe("or");
    expect(conditionFits(condition(either))).toEqual(["any", "otherwise", "separate"]);
    expect(() => addAnotherCondition(either, condition(either), "all")).toThrow();
  });

  test("can be tried when the first isn't true, once", () => {
    const tree = addAnotherCondition(one, condition(one), "otherwise");
    expect(next(tree)).toEqual({ ask: "check", nodeId: "condition-2", index: 0 });
    expect(conditionFits(condition(tree))).toEqual(["all", "any", "separate"]);
    expect(next(answered(tree))).toEqual({
      ask: "step",
      place: { path: { parentId: "condition-2", branch: "thenBranch" }, index: 0 },
    });
  });

  test("can be checked separately", () => {
    const tree = addAnotherCondition(one, condition(one), "separate");
    expect(tree.steps.map((step) => step.id)).toEqual(["condition", "condition-2"]);
  });
});
