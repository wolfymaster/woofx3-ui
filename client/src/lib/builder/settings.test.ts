import { describe, expect, test } from "bun:test";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import type { ActionNode, ConditionNode, StepNode, WorkflowTree } from "@/lib/workflow-tree";
import { type BuilderItem, builderCatalog } from "./catalog";
import { nextQuestion, startWith } from "./question";
import { answerCheck, answerSetting, settingsOf } from "./settings";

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
      configFields: [
        field("viewers", { type: "number", min: 1, max: 100, operator: "gte", operators: ["gte", "eq"] }),
        field("tier", { type: "select", options: [{ value: "1", label: "One" }] }),
        field("platform", { type: "select", required: false, eventPath: "platform", scope: "envelope" }),
      ],
      emits: [
        { path: "viewers", type: "number" },
        { path: "user.name", type: "string" },
      ],
    }),
    row("follow", { event: "acme.follow", emits: [{ path: "user.name", type: "string" }] }),
    row("command", { event: "acme.*.used", configFields: [field("name")] }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: [
    row("say", {
      handlerType: "say",
      configFields: [
        field("message"),
        field("place", { type: "select", required: false }),
        field("color", { visibleWhen: { field: "place", oneOf: ["banner"] } }),
        field("test", { type: "button", required: false }),
      ],
    }),
  ] as unknown as WorkflowCatalogAction[],
});

const trigger = (id: string) =>
  catalog.items.find((item) => item.type === "trigger" && item.row.id === id) as Extract<
    BuilderItem,
    { type: "trigger" }
  >;
const say = (parameters: Record<string, unknown>, id = "say"): ActionNode => ({
  type: "action",
  id,
  action: "say",
  ref: "say",
  parameters,
});
const raid = (...steps: StepNode[]): WorkflowTree => ({ ...startWith(null, trigger("raid")), steps });
const setting = (tree: WorkflowTree, nodeId: string, id: string) =>
  settingsOf(tree, nodeId, catalog).find((candidate) => candidate.field.id === id);
const ref = (path: string) => `\${${path}}`;
const VIEWERS = ref("trigger.data.viewers");

describe("a trigger's settings", () => {
  const answer = (id: string, given: Parameters<typeof answerSetting>[3], tree = raid()) =>
    answerSetting(tree, "trigger", id, given, catalog);

  test("start unanswered, and are asked until each is answered or any", () => {
    const tree = raid();
    expect(setting(tree, "trigger", "viewers")).toMatchObject({ value: undefined, problem: { kind: "missing" } });
    const one = answer("viewers", { any: true }, tree);
    expect(one.trigger.conditions.map((condition) => condition.field)).toEqual([ref("trigger.data.tier")]);
    expect(setting(one, "trigger", "viewers")).toMatchObject({ operator: null, problem: null });
    expect(nextQuestion(one, catalog)).toMatchObject({ ask: "setting", fieldId: "tier" });
    expect(nextQuestion(answer("tier", { any: true }, one), catalog)).toMatchObject({ ask: "step" });
  });

  test.each([
    [{ value: 5 }, { operator: "gte", value: 5 }],
    [
      { value: 5, operator: "eq" as const },
      { operator: "eq", value: 5 },
    ],
    [
      { value: [5, 20], operator: "between" as const },
      { operator: "between", value: [5, 20] },
    ],
  ])("a number answered with %j is saved with its comparison", (given, saved) => {
    const tree = answer("viewers", given);
    expect(tree.trigger.conditions[0]).toEqual({ field: VIEWERS, ...saved } as never);
    expect(setting(tree, "trigger", "viewers")).toMatchObject({ ...saved, problem: null });
  });

  test("a number offers its comparisons and a range, and keeps a saved one it no longer offers", () => {
    expect(setting(raid(), "trigger", "viewers")?.comparisons).toEqual(["gte", "eq", "between"]);
    const old = answer("viewers", { value: 5, operator: "lt" });
    expect(setting(old, "trigger", "viewers")?.comparisons).toEqual(["gte", "eq", "between", "lt"]);
  });

  test.each([
    [{ value: 0 }, "invalid"],
    [{ value: [20, 5], operator: "between" as const }, "invalid"],
    [{ value: [5, 500], operator: "between" as const }, "invalid"],
    [{ value: undefined }, "missing"],
  ])("says what is wrong with %j", (given, kind) => {
    expect(setting(answer("viewers", given), "trigger", "viewers")?.problem?.kind).toBe(kind as never);
  });

  test("several choices are one of them, and one choice is that one", () => {
    expect(setting(raid(), "trigger", "tier")?.several).toBe(true);
    expect(answer("tier", { value: ["1", "2"] }).trigger.conditions[1]).toMatchObject({
      operator: "in",
      value: ["1", "2"],
    });
    expect(answer("tier", { value: ["1"] }).trigger.conditions[1]).toMatchObject({ operator: "eq", value: "1" });
  });

  test("a platform is checked beside the event's details, and other conditions stay", () => {
    const extra = { field: ref("trigger.data.user.name"), operator: "eq", value: "x" } as const;
    const start = raid();
    const tree = answer(
      "platform",
      { value: "twitch" },
      { ...start, trigger: { ...start.trigger, conditions: [extra] } }
    );
    expect(tree.trigger.conditions).toEqual([
      extra,
      { field: ref("trigger.platform"), operator: "eq", value: "twitch" },
    ]);
    expect(answer("platform", { any: true }, tree).trigger.conditions).toEqual([extra]);
  });

  test.each([[""], [["", "twitch"]]])("an optional choice that stands for any, %j, saves no condition", (value) => {
    const tree = answer("platform", { value: "twitch" });
    expect(answer("platform", { value }, tree).trigger.conditions).toEqual(raid().trigger.conditions);
  });

  test("a command's name goes into the event", () => {
    const tree = startWith(null, trigger("command"));
    const named = answer("name", { value: "!hug" }, tree);
    expect(named.trigger).toMatchObject({ event: "acme.hug.used", conditions: [] });
    expect(setting(named, "trigger", "name")?.value).toBe("hug");
    expect(nextQuestion(answer("name", { value: "two words" }, tree), catalog)).toMatchObject({ fieldId: "name" });
    expect(() => answer("name", { any: true }, tree)).toThrow();
  });
});

describe("a step's settings", () => {
  test("one that depends on another comes and goes with it", () => {
    const ids = (tree: WorkflowTree) => settingsOf(tree, "say", catalog).map((candidate) => candidate.field.id);
    const plain = raid(say({ message: "Hi" }));
    expect(ids(plain)).toEqual(["message", "place"]);
    const banner = answerSetting(plain, "say", "place", { value: "banner" }, catalog);
    expect(ids(banner)).toEqual(["message", "place", "color"]);
    const colored = answerSetting(banner, "say", "color", { value: "red" }, catalog);
    const back = answerSetting(colored, "say", "place", { value: undefined }, catalog);
    expect(back.steps).toMatchObject([{ parameters: { message: "Hi" } }]);
    expect((back.steps[0] as ActionNode).parameters).toEqual({ message: "Hi" });
  });

  test("a mistake in the code is loud", () => {
    const tree = raid(say({}));
    expect(() => answerSetting(tree, "say", "nope", { value: 1 }, catalog)).toThrow('no setting "nope"');
    expect(() => answerSetting(tree, "gone", "message", { value: 1 }, catalog)).toThrow('no step "gone"');
    expect(() => answerSetting(tree, "say", "message", { any: true }, catalog)).toThrow();
    expect(() => answerCheck(tree, "say", 0, { field: "", operator: "eq" }, catalog)).toThrow();
  });
});

describe("a detail that is gone", () => {
  const answered = (tree: WorkflowTree): WorkflowTree => ({ ...tree, trigger: { ...tree.trigger, conditions: [] } });
  const asks = (message: string, tree = raid()) =>
    nextQuestion(answered({ ...tree, steps: [...tree.steps, say({ message })] }), catalog).ask;

  test.each([
    ["what the trigger says", "trigger.data.viewers"],
    ["all of a group of details", "trigger.data.user"],
    ["something about the viewer", "viewer.points"],
    ["the platform", "trigger.platform"],
    ["an earlier step", "first.id"],
    ["a calculation", "round(trigger.data.viewers, 2)"],
    ["the address of an image", "woofx3_asset_url:user/cat.svg"],
  ])("does not ask again about %s", (_, path) => {
    expect(asks(`Hi ${ref(path)}`, raid(say({ message: "x" }, "first")))).toBe("more");
  });

  test.each([
    ["a detail the trigger does not have", "trigger.data.bits"],
    ["a step that is gone", "removed.id"],
    ["a detail inside a calculation", "round(trigger.data.bits)"],
  ])("asks again about %s", (_, path) => {
    expect(asks(`Hi ${ref(path)}`)).toBe("setting");
  });

  test("is asked about after the trigger changes, in a text and in a condition", () => {
    const check: ConditionNode = {
      type: "condition",
      id: "if",
      conditions: [{ field: VIEWERS, operator: "gte", value: 5 }],
      thenBranch: [say({ message: "x" })],
      elseBranch: [],
    };
    expect(nextQuestion(answered(raid(check)), catalog).ask).toBe("more");
    const swapped = startWith(raid(check), trigger("follow"));
    expect(nextQuestion(swapped, catalog)).toEqual({ ask: "check", nodeId: "if", index: 0 });
    const fixed = answerCheck(
      swapped,
      "if",
      0,
      {
        field: ref("trigger.data.user.name"),
        operator: "eq",
        value: "cat",
      },
      catalog
    );
    expect(nextQuestion(fixed, catalog).ask).toBe("more");
  });
});

test("a list a service answers says where its setting was declared, for a trigger and a step alike", () => {
  const listed = field("scene", { type: "select", source: { kind: "internal", request: { event: "acme.scenes" } } });
  const listing = builderCatalog({
    triggers: [row("acme:trigger:shown", { event: "acme.shown", configFields: [listed] })] as WorkflowCatalogTrigger[],
    actions: [
      row("acme:action:show", { handlerType: "show", configFields: [listed] }),
    ] as unknown as WorkflowCatalogAction[],
  });
  const tree: WorkflowTree = {
    trigger: { type: "trigger", id: "trigger", event: "acme.shown", ref: "acme:trigger:shown", conditions: [] },
    steps: [{ type: "action", id: "a", action: "show", ref: "acme:action:show", parameters: {} }],
  };
  const declared = (nodeId: string) => settingsOf(tree, nodeId, listing).map((setting) => setting.field.source);
  const reference = { moduleId: "acme", fieldId: "scene" };
  expect(declared("trigger")).toMatchObject([
    { reference: { ...reference, declaration: "trigger", declarationId: "shown" } },
  ]);
  expect(declared("a")).toMatchObject([{ reference: { ...reference, declaration: "action", declarationId: "show" } }]);
});
