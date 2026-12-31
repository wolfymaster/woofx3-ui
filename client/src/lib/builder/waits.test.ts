import { describe, expect, test } from "bun:test";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import type { ActionNode, StepNode, WaitNode, WorkflowTree } from "@/lib/workflow-tree";
import { type BuilderItem, builderCatalog } from "./catalog";
import { addWait, nextQuestion, startWith } from "./question";
import { sentenceOf } from "./sentence";
import { answerSetting, settingsOf } from "./settings";
import {
  enoughOf,
  type IfNot,
  ifNotChoices,
  ifNotOf,
  setEnough,
  setIfNot,
  waitCatalog,
  waitForEvent,
  waitForTime,
} from "./waits";

const row = (id: string, more: object) => ({
  id,
  name: id,
  canonicalRef: id,
  moduleName: "acme",
  moduleLabel: "Acme",
  builtIn: false,
  ...more,
});
const field = (id: string, more: object = {}) => ({ id, label: id, type: "text", required: true, ...more });

const catalog = builderCatalog({
  triggers: [
    row("raid", {
      event: "acme.raid",
      sentence: "Someone raids with {viewers}",
      configFields: [field("viewers", { type: "number", unit: "viewers", operator: "gte", operators: ["gte", "eq"] })],
      emits: [
        { path: "viewers", type: "number", label: "the viewers" },
        { path: "name", type: "string" },
      ],
    }),
    row("follow", { event: "acme.follow", sentence: "Someone follows" }),
    row("follow again", { event: "acme.follow" }),
    row("command", { event: "acme.*.used", configFields: [field("name")] }),
    row("unnamed", { event: "other.*.used" }),
    row("clock", { event: "acme.clock", transport: "schedule" }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: [row("say", { handlerType: "say", sentence: "Say hi" })] as unknown as WorkflowCatalogAction[],
});

const trigger = (id: string) =>
  catalog.items.find((item) => item.type === "trigger" && item.row.id === id) as Extract<
    BuilderItem,
    { type: "trigger" }
  >;
const say = (id = "say"): ActionNode => ({ type: "action", id, action: "say", ref: "say", parameters: {} });
const start = (...steps: StepNode[]): WorkflowTree => ({ ...startWith(null, trigger("follow")), steps });
const blank = (...after: StepNode[]) => addWait(start(...after), { path: null, index: 0 });
const until = (id: string, ...after: StepNode[]) => waitForEvent(blank(...after), "wait", trigger(id), catalog);
const waitIn = (tree: WorkflowTree) => (tree.steps.find((step) => step.type === "wait") as WaitNode).wait;
const next = (tree: WorkflowTree) => nextQuestion(tree, catalog);

describe("what to wait for", () => {
  test("is asked first, and a set time needs nothing more", () => {
    expect(next(blank())).toEqual({ ask: "waitFor", nodeId: "wait" });
    const timed = waitForTime(blank(), "wait", 5000);
    expect(waitIn(timed)).toEqual({ type: "delay", durationMs: 5000 });
    expect(next(timed)).toEqual({ ask: "step", place: { path: null, index: 1 } });
  });

  test.each([0, 1.5, 25 * 60 * 60 * 1000])("a wait cannot last %d milliseconds", (durationMs) => {
    expect(() => waitForTime(blank(), "wait", durationMs)).toThrow("cannot last");
  });

  test("offers only what can end a wait, and what its saved event leads back to", () => {
    expect(waitCatalog(catalog).items.map((item) => item.row.id)).toEqual(["raid", "follow", "command"]);
    expect(() => until("clock")).toThrow("cannot wait for");
  });

  test("asks for the event's settings, saved as conditions on that event", () => {
    const raid = until("raid");
    expect(next(raid)).toEqual({ ask: "setting", nodeId: "wait", fieldId: "viewers" });
    const some = answerSetting(raid, "wait", "viewers", { value: 5 }, catalog);
    expect(waitIn(some)).toEqual({
      type: "event",
      event: "acme.raid",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the engine's own reference syntax
      conditions: [{ field: "${event.data.viewers}", operator: "gte", value: 5 }],
    });
    expect(settingsOf(some, "wait", catalog)).toMatchObject([{ value: 5, operator: "gte", problem: null }]);
    const any = answerSetting(some, "wait", "viewers", { any: true }, catalog);
    expect(waitIn(any)).toEqual({ type: "event", event: "acme.raid" });
    expect(next(any).ask).toBe("step");
  });

  test("a command's name goes into the event", () => {
    expect(next(until("command"))).toEqual({ ask: "setting", nodeId: "wait", fieldId: "name" });
    const named = answerSetting(until("command"), "wait", "name", { value: "hug" }, catalog);
    expect(waitIn(named)).toEqual({ type: "event", event: "acme.hug.used" });
  });

  test("something else to wait for keeps the time limit, and drops what was about the old event", () => {
    const old = setEnough(setIfNot(until("raid"), "wait", "stop", 60_000), "wait", { how: "sum", target: 50 }, catalog);
    expect(waitIn(waitForEvent(old, "wait", trigger("follow"), catalog))).toEqual({
      type: "event",
      event: "acme.follow",
      timeout: "1m",
      onTimeout: "fail",
    });
  });
});

describe("when it is enough", () => {
  test("offers adding up only for an event with a number", () => {
    expect(enoughOf(until("follow"), "wait", catalog).offered).toEqual(["first", "count"]);
    expect(enoughOf(until("raid"), "wait", catalog)).toMatchObject({
      how: "first",
      offered: ["first", "count", "sum"],
      amounts: [{ field: "data.viewers", label: "the viewers" }],
      problem: null,
    });
    expect(() => setEnough(until("follow"), "wait", { how: "sum" }, catalog)).toThrow();
  });

  test("counts, adds up, and goes back to the first time", () => {
    const three = setEnough(until("follow"), "wait", { how: "count", target: 3 }, catalog);
    expect(waitIn(three)).toEqual({
      type: "aggregation",
      event: "acme.follow",
      aggregation: { strategy: "count", threshold: 3 },
    });
    const total = setEnough(until("raid"), "wait", { how: "sum", target: 50 }, catalog);
    expect(waitIn(total)).toMatchObject({ aggregation: { strategy: "sum", field: "data.viewers", threshold: 50 } });
    expect(waitIn(setEnough(three, "wait", { how: "first" }, catalog))).toEqual({
      type: "event",
      event: "acme.follow",
    });
  });

  test("says when the number cannot be reached", () => {
    const none = setEnough(until("follow"), "wait", { how: "count", target: 0 }, catalog);
    expect(enoughOf(none, "wait", catalog).problem).toBe("Enter a whole number, 1 or more.");
  });
});

describe("when it doesn't happen", () => {
  test.each<[IfNot, object]>([
    ["keepWaiting", {}],
    ["stop", { timeout: "2m", onTimeout: "fail" }],
    ["carryOn", { timeout: "2m", onTimeout: "continue" }],
    ["somethingElse", { timeout: "2m", onTimeout: "continue" }],
  ])("%s is saved, and read back", (choice, saved) => {
    const limit = choice === "keepWaiting" ? undefined : 120_000;
    const tree = setIfNot(until("follow", say()), "wait", choice, limit);
    expect(waitIn(tree)).toEqual({ type: "event", event: "acme.follow", ...saved } as never);
    expect(ifNotOf(tree, "wait")).toBe(choice);
    expect(waitIn(setIfNot(tree, "wait", "keepWaiting"))).toEqual({ type: "event", event: "acme.follow" });
  });

  test("something else puts what follows under a condition, and changing back takes it out", () => {
    const plain = until("follow", say(), say("say-2"));
    const split = setIfNot(plain, "wait", "somethingElse", 60_000);
    expect(split.steps).toMatchObject([
      { type: "wait" },
      { type: "condition", thenBranch: [{ id: "say" }, { id: "say-2" }], elseBranch: [] },
    ]);
    expect(setIfNot(split, "wait", "somethingElse")).toEqual(split);
    expect(sentenceOf(split, catalog)).toBe(
      "When someone follows, wait until someone follows, or carry on after 1 minute. " +
        "If it happened in time, say hi, then say hi."
    );
    expect(setIfNot(split, "wait", "carryOn").steps.slice(1)).toEqual(plain.steps.slice(1));
  });

  test("steps that run when it doesn't are never left with no way to run", () => {
    const split = setIfNot(until("follow", say()), "wait", "somethingElse");
    const [wait, condition] = split.steps;
    const full = { ...split, steps: [wait, { ...condition, elseBranch: [say("other")] } as StepNode] };
    expect(ifNotChoices(split, "wait")).toHaveLength(4);
    expect(ifNotChoices(full, "wait")).toEqual(["somethingElse"]);
    expect(() => setIfNot(full, "wait", "carryOn")).toThrow();
    expect(waitIn(setIfNot(full, "wait", "somethingElse", 90_000))).toMatchObject({ timeout: "1m30s" });
  });

  test("works on a wait inside a condition, and leaves the rest alone", () => {
    const inner = until("follow", say()).steps;
    const outer: StepNode = {
      type: "condition",
      id: "if",
      conditions: [{ field: "x", operator: "exists" }],
      thenBranch: inner,
      elseBranch: [say("b")],
    };
    const tree = setIfNot(start(outer, say("after")), "wait", "somethingElse");
    expect(tree.steps).toMatchObject([
      { thenBranch: [{ type: "wait" }, { type: "condition", thenBranch: [{ id: "say" }] }], elseBranch: [{ id: "b" }] },
      { id: "after" },
    ]);
  });

  test("a time limit under a second is refused", () => {
    expect(() => setIfNot(until("follow"), "wait", "stop", 500)).toThrow("cannot last");
  });
});
