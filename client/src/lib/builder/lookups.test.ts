import { describe, expect, test } from "bun:test";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import type { ActionNode, ConditionNode, StepNode, WorkflowTree } from "@/lib/workflow-tree";
import { type BuilderItem, builderCatalog } from "./catalog";
import { addLookupFor, foldedLookups, removeStep } from "./lookups";
import { nextQuestion, startWith } from "./question";
import { sentenceOf, storyOf } from "./sentence";
import { answerCheck, answerSetting } from "./settings";

const row = (id: string, more: object) => ({
  id,
  name: id,
  canonicalRef: id,
  handlerType: id,
  moduleName: "acme",
  moduleLabel: "Acme",
  builtIn: false,
  ...more,
});
const field = (id: string, more: object = {}) => ({ id, label: id, type: "text", required: true, ...more });

const catalog = builderCatalog({
  triggers: [
    row("follow", {
      event: "acme.follow",
      sentence: "Someone follows",
      emits: [{ path: "name", type: "string", label: "their name" }],
    }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: [
    row("say", { sentence: "Say {message}", configFields: [field("message")] }),
    row("points", {
      category: "profile.read",
      lookup: true,
      sentence: "Look up the points of {who}",
      configFields: [field("who")],
      returns: [{ path: "points", type: "number", label: "their points" }],
    }),
    row("rank", {
      category: "profile.read",
      lookup: true,
      sentence: "Look up the rank for {points}",
      configFields: [field("points")],
      returns: [{ path: "rank", type: "string", label: "their rank" }],
    }),
  ] as unknown as WorkflowCatalogAction[],
});

const item = (id: string) =>
  catalog.items.find((candidate) => candidate.row.id === id) as Extract<BuilderItem, { type: "action" }>;
const ref = (path: string) => `\${${path}}`;
const step = (kind: string, id: string, parameters: Record<string, unknown>, more: Partial<ActionNode> = {}) =>
  ({ type: "action", id, action: kind, ref: kind, parameters, ...more }) as ActionNode;
const say = (message: string, id = "say") => step("say", id, { message });
const points = (more: Partial<ActionNode> = {}) => step("points", "points", { who: ref("trigger.data.name") }, more);
const POINTS = ref("points.points");
const tree = (...steps: StepNode[]): WorkflowTree => ({
  ...startWith(null, catalog.items[0] as Extract<BuilderItem, { type: "trigger" }>),
  steps,
});
const ids = (saved: WorkflowTree) => saved.steps.map((saved) => saved.id);
const folded = (saved: WorkflowTree) => Object.fromEntries(foldedLookups(saved, catalog));

test("a value looked up while writing a message is two saved steps and one in the sentence", () => {
  const { tree: added, lookupId } = addLookupFor(tree(say("Hi")), "say", item("points"));
  expect(ids(added)).toEqual([lookupId, "say"]);
  expect(nextQuestion(added, catalog)).toEqual({ ask: "setting", nodeId: lookupId, fieldId: "who" });

  const whose = answerSetting(added, lookupId, "who", { value: ref("trigger.data.name") }, catalog);
  const said = answerSetting(whose, "say", "message", { value: `You have ${ref(`${lookupId}.points`)}` }, catalog);
  expect(sentenceOf(said, catalog)).toBe("When someone follows, say “You have {their points}”.");
  expect(storyOf(said, catalog).steps).toMatchObject([
    { nodeId: "say", lookups: [{ nodeId: lookupId, kind: "lookup" }] },
  ]);

  const reworded = answerSetting(said, "say", "message", { value: "You rock" }, catalog);
  expect(ids(reworded)).toEqual(["say"]);
});

test("goes just before its step, inside a condition too, and only a look-up can", () => {
  const inside: ConditionNode = {
    type: "condition",
    id: "if",
    conditions: [{ field: ref("trigger.data.name"), operator: "exists" }],
    thenBranch: [say("a", "a"), say("b", "b")],
    elseBranch: [],
  };
  const { tree: added, lookupId } = addLookupFor(tree(inside), "b", item("points"));
  expect((added.steps[0] as ConditionNode).thenBranch.map((inner) => inner.id)).toEqual(["a", lookupId, "b"]);
  expect(() => addLookupFor(tree(inside), "b", item("say"))).toThrow("does not look anything up");
  expect(() => addLookupFor(tree(inside), "gone", item("points"))).toThrow('no step "gone"');
});

describe("a look-up is a step of its own when", () => {
  test.each<[string, StepNode[]]>([
    ["nothing uses it", [points(), say("Hi")]],
    ["several steps use it", [points(), say(POINTS), say(POINTS, "say-2")]],
    ["something else happens before its step", [points(), say("Hi", "first"), say(POINTS)]],
    ["it is turned off", [points({ disabled: true }), say(POINTS)]],
    ["it only runs sometimes", [points({ conditions: [{ field: "x", operator: "exists" }] }), say(POINTS)]],
  ])("%s", (_, steps) => {
    expect(folded(tree(...steps))).toEqual({});
    expect(storyOf(tree(...steps), catalog).steps).toHaveLength(steps.length);
  });
});

test("one with several uses says what it does, once", () => {
  expect(sentenceOf(tree(points(), say(POINTS), say("Hi", "say-2")), catalog)).toBe(
    "When someone follows, say their points, then say “Hi”."
  );
  expect(sentenceOf(tree(points(), say(POINTS), say(POINTS, "say-2")), catalog)).toBe(
    "When someone follows, look up the points of their name, then say their points, then say their points."
  );
});

test("a look-up that only feeds another goes and stays with it", () => {
  const rank = step("rank", "rank", { points: POINTS });
  const both = tree(points(), rank, say(ref("rank.rank")));
  expect(folded(both)).toEqual({ rank: "say", points: "say" });
  expect(sentenceOf(both, catalog)).toBe("When someone follows, say their rank.");
  expect(ids(answerSetting(both, "say", "message", { value: "Hi" }, catalog))).toEqual(["say"]);
  expect(ids(removeStep(both, "say", catalog))).toEqual([]);
});

test("a condition can use one, and lets it go when the check changes", () => {
  const check: ConditionNode = {
    type: "condition",
    id: "if",
    conditions: [{ field: POINTS, operator: "gte", value: 5 }],
    thenBranch: [say("Hi")],
    elseBranch: [],
  };
  const saved = tree(points(), check);
  expect(sentenceOf(saved, catalog)).toBe("When someone follows, if their points is at least 5, say “Hi”.");
  const changed = answerCheck(saved, "if", 0, { field: ref("trigger.data.name"), operator: "exists" }, catalog);
  expect(ids(changed)).toEqual(["if"]);
});

test("a look-up a person can see is never removed for them", () => {
  const unused = tree(points(), say("Hi"));
  expect(ids(answerSetting(unused, "say", "message", { value: "Yo" }, catalog))).toEqual(["points", "say"]);
  const shared = tree(points(), say(POINTS), say(POINTS, "say-2"));
  const one = answerSetting(shared, "say", "message", { value: "Hi" }, catalog);
  expect(ids(answerSetting(one, "say-2", "message", { value: "Hi" }, catalog))).toEqual(["points", "say", "say-2"]);
});

test("a value deep inside a setting counts as a use", () => {
  const nested = step("say", "say", { message: { layers: [{ text: `Hi ${POINTS}` }] } });
  expect(folded(tree(points(), nested))).toEqual({ points: "say" });
});
