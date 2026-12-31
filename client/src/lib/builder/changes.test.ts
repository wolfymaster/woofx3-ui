import { describe, expect, test } from "bun:test";
import type { StepNode, WorkflowTree } from "@/lib/workflow-tree";
import { builderCatalog } from "./catalog";
import { additions, type Change, fits, moveStep, preparations, stopChanges } from "./changes";
import { findables, lookUp } from "./lookups";
import { sentenceOf } from "./sentence";
import { type Asked, askedOf, goBack, openingOf, pickItem, type Session, startSession } from "./session";
import { answerSetting, removeCheck } from "./settings";
import { actionRow, triggerRow } from "./test-rows";

const catalog = builderCatalog({
  triggers: [
    triggerRow("arrives", {
      sentence: "someone arrives",
      emits: [{ path: "name", type: "string", label: "their name" }],
    }),
    triggerRow("leaves", { sentence: "someone leaves" }),
  ],
  actions: [
    actionRow("wave", { sentence: "wave" }),
    actionRow("bow", { sentence: "bow" }),
    actionRow("say", {
      sentence: "say {message}",
      configFields: [{ id: "message", label: "Message", type: "text", required: true }],
    }),
    actionRow("points", {
      category: "profile.read",
      lookup: true,
      returns: [{ path: "points", type: "number", label: "their points" }],
    }),
  ],
});

const NAME = "$" + "{trigger.data.name}";
const isSam = { field: NAME, operator: "eq" as const, value: "Sam" };
const act = (action: string): StepNode => ({ type: "action", id: action, action, ref: action, parameters: {} });
const only = (thenBranch: StepNode[], elseBranch: StepNode[] = []): StepNode => ({
  type: "condition",
  id: "only",
  conditions: [isSam],
  thenBranch,
  elseBranch,
});
const treeWith = (...steps: StepNode[]): WorkflowTree => ({
  trigger: { type: "trigger", id: "trigger", event: "acme.arrives", ref: "arrives", conditions: [] },
  steps,
});

function choose(changes: Change[], id: string): Session {
  const change = changes.find((candidate) => candidate.id === id);
  if (!change) {
    throw new Error(`"${id}" is not among ${changes.map((offered) => offered.id).join(", ")}`);
  }
  return change.next;
}
const idsOf = (changes: Change[]) => changes.map(({ id }) => id);
const ofStop = (tree: WorkflowTree, id: string) => stopChanges(startSession(tree), id, catalog);
const says = ({ tree }: Session) => tree && sentenceOf(tree, catalog);

/** The session with `name` answered to what is being picked, wherever it is kept. */
function pick(session: Session, name: string): Session {
  const asked: Asked = askedOf(session, catalog);
  const item = catalog.items.find((candidate) => candidate.row.id === name);
  if (asked.ask !== "pick" || !item) {
    throw new Error(`"${name}" can't answer "${asked.ask}"`);
  }
  return pickItem(session, asked, item, catalog);
}

describe("additions", () => {
  test("adds to the end, or makes it all happen only sometimes", () => {
    const changes = additions(startSession(treeWith(act("wave"))));
    expect(idsOf(changes)).toEqual(["more", "sometimes"]);
    expect(says(pick(choose(changes, "more"), "bow"))).toBe("When someone arrives, wave, then bow.");
    const sometimes = choose(changes, "sometimes");
    expect(askedOf(sometimes, catalog).ask).toBe("subject");
    expect(sometimes.tree?.steps[0]).toMatchObject({ type: "condition", thenBranch: [act("wave")] });
  });

  test("adds to either side of a condition, or after both", () => {
    const changes = additions(startSession(treeWith(only([act("wave")]))));
    expect(idsOf(changes)).toEqual(["more", "otherwise", "condition", "after"]);
    expect(pick(choose(changes, "more"), "bow").tree?.steps).toMatchObject([
      { thenBranch: [{ id: "wave" }, { action: "bow" }] },
    ]);
    expect(pick(choose(changes, "otherwise"), "bow").tree?.steps).toMatchObject([{ elseBranch: [{ action: "bow" }] }]);
    expect(pick(choose(changes, "after"), "bow").tree?.steps).toMatchObject([{ id: "only" }, { action: "bow" }]);
    expect(askedOf(choose(changes, "condition"), catalog).ask).toBe("fit");
  });
});

test("a wait or a condition can come first where a step is picked", () => {
  const changes = preparations(startSession(treeWith(act("wave"))), { path: null, index: 0 });
  expect(askedOf(choose(changes, "wait"), catalog).ask).toBe("waitFor");
  const checked = choose(changes, "only-if");
  expect(askedOf(checked, catalog).ask).toBe("subject");
  expect(checked.tree?.steps.map((step) => step.type)).toEqual(["condition", "action"]);
});

describe("fits", () => {
  test.each([
    ["all", { conditions: [isSam, { field: "" }] }],
    ["any", { conditions: [isSam, { field: "" }], conditionLogic: "or" }],
    ["otherwise", { conditions: [isSam], elseBranch: [{ type: "condition" }] }],
  ])("%s", (id, expected) => {
    const session = choose(fits(startSession(treeWith(only([act("wave")]))), "only"), id);
    expect(session.tree?.steps).toMatchObject([expected]);
    expect(askedOf(session, catalog).ask).toBe("subject");
  });

  test("separate", () => {
    const session = choose(fits(startSession(treeWith(only([act("wave")]))), "only"), "separate");
    expect(session.tree?.steps.map((step) => step.type)).toEqual(["condition", "condition"]);
  });
});

describe("stopChanges", () => {
  test("offers only what fits the stop", () => {
    const tree = treeWith(act("wave"), only([act("bow")]));
    expect(idsOf(ofStop(tree, "trigger"))).toEqual(["replace", "add-after"]);
    expect(idsOf(ofStop(tree, "wave"))).toEqual(["replace", "add-after", "later", "remove"]);
    expect(idsOf(ofStop(tree, "only"))).toEqual(["condition", "add-after", "earlier", "remove"]);
    expect(idsOf(ofStop(tree, "bow"))).toEqual(["replace", "add-after", "remove"]);
  });

  test("replaces a step where it is, and keeps it until something is picked", () => {
    const session = choose(ofStop(treeWith(act("wave"), act("bow")), "wave"), "replace");
    expect(openingOf(askedOf(session, catalog))).toBeNull();
    expect(says(session)).toBe("When someone arrives, wave, then bow.");
    const replaced = pick(session, "say");
    expect(replaced.tree?.steps).toMatchObject([{ action: "say" }, { action: "bow" }]);
  });

  test("replaces what starts it", () => {
    const session = pick(choose(ofStop(treeWith(act("wave")), "trigger"), "replace"), "leaves");
    expect(says(session)).toBe("When someone leaves, wave.");
  });

  test("removing a step says so, and going back returns it", () => {
    const session = choose(ofStop(treeWith(act("wave"), act("bow")), "wave"), "remove");
    expect(says(session)).toBe("When someone arrives, bow.");
    expect(session.cursor).toEqual({ at: "next", removed: true });
    const back = goBack(session);
    expect(back && says(back)).toBe("When someone arrives, wave, then bow.");
  });

  test("removing the only step asks what should happen", () => {
    const session = choose(ofStop(treeWith(act("wave")), "wave"), "remove");
    expect(askedOf(session, catalog)).toMatchObject({ ask: "pick", title: "What should happen?" });
  });

  test("removing a condition keeps what it led to", () => {
    const session = choose(ofStop(treeWith(only([act("wave")], [act("bow")])), "only"), "remove");
    expect(session.tree?.steps).toEqual([act("wave")]);
  });
});

describe("moveStep", () => {
  test("moves within its own list and stops at the ends", () => {
    const tree = treeWith(only([act("wave"), act("bow")]));
    expect(moveStep(tree, "bow", -1, catalog)?.steps).toEqual([only([act("bow"), act("wave")])]);
    expect(moveStep(tree, "wave", -1, catalog)).toBeUndefined();
    expect(moveStep(tree, "bow", 1, catalog)).toBeUndefined();
  });

  test("takes along what is looked up for it", () => {
    const start = treeWith(act("wave"), act("say"));
    const found = lookUp(start, "say", findables(catalog)[0]);
    const tree = answerSetting(found.tree, "say", "message", { value: found.ref }, catalog);
    expect(tree.steps).toHaveLength(3);
    const moved = moveStep(tree, "say", -1, catalog);
    expect(moved?.steps.map((step) => step.id)).toEqual([tree.steps[1].id, "say", "wave"]);
    expect(moved && moveStep(moved, "say", 1, catalog)?.steps).toEqual(tree.steps);
  });
});

test("a condition can lose one of several checks, but not its last", () => {
  const both: StepNode = {
    type: "condition",
    id: "only",
    conditions: [isSam, { ...isSam, value: "Alex" }],
    conditionLogic: "or",
    thenBranch: [act("wave")],
    elseBranch: [],
  };
  const left = removeCheck(treeWith(both), "only", 1, catalog);
  expect(left.steps).toEqual([only([act("wave")])]);
  expect(() => removeCheck(left, "only", 0, catalog)).toThrow("no check to spare");
});
