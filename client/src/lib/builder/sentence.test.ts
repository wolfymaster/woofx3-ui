import { describe, expect, test } from "bun:test";
import type { ConditionConfig } from "@woofx3/api";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import type { ActionNode, ConditionNode, StepNode, WorkflowTree } from "@/lib/workflow-tree";
import { builderCatalog } from "./catalog";
import { detailsBefore } from "./scope";
import { sentenceOf, storyOf, type ThingNames, tell } from "./sentence";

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
    row("Someone raids", {
      event: "acme.raid",
      sentence: "Someone raids with {viewers} {platform}",
      configFields: [
        field("viewers", {
          type: "number",
          unit: "viewers",
          operator: "gte",
          operators: ["gte", "eq"],
          anyText: "any crowd",
        }),
        field("platform", {
          type: "select",
          required: false,
          eventPath: "platform",
          scope: "envelope",
          prefix: "on",
          anyText: "",
          options: [{ value: "twitch", label: "Twitch" }],
        }),
      ],
      emits: [
        { path: "viewers", type: "number", label: "the number of viewers" },
        { path: "userName", type: "string", label: "their name" },
        { path: "tier", type: "string", options: [{ value: "1000", label: "Tier 1" }] },
      ],
    }),
    row("A counter changes", {
      event: "acme.counter",
      sentence: "{counter} changes",
      configFields: [field("counter", { type: "resource_ref", required: false, anyText: "Any counter" })],
    }),
    row("Command", { event: "acme.*.used", configFields: [field("Name")] }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: [
    row("Say", {
      handlerType: "say",
      sentence: "Say {message} in chat",
      configFields: [field("message", { missingText: "something" })],
    }),
    row("Roll", { handlerType: "roll", returns: [{ path: "total", type: "number", label: "the total" }] }),
    row("Points", {
      handlerType: "points",
      category: "profile.read",
      lookup: true,
      returns: [{ path: "points", type: "number", label: "their points" }],
    }),
  ] as unknown as WorkflowCatalogAction[],
});

const ref = (path: string) => `\${${path}}`;
const VIEWERS = ref("trigger.data.viewers");
const action = (ofRow: string, id: string, parameters: Record<string, unknown> = {}): ActionNode => ({
  type: "action",
  id,
  action: ofRow.toLowerCase(),
  ref: ofRow,
  parameters,
});
const say = (message: string, id = "say") => action("Say", id, { message });
const when = (
  thenBranch: StepNode[],
  elseBranch: StepNode[] = [],
  more: Partial<ConditionNode> = {}
): ConditionNode => ({
  type: "condition",
  id: "condition",
  conditions: [{ field: VIEWERS, operator: "gte", value: 20 }],
  thenBranch,
  elseBranch,
  ...more,
});
function raid(steps: StepNode[], conditions: ConditionConfig[] = []): WorkflowTree {
  return { trigger: { type: "trigger", id: "trigger", event: "acme.raid", ref: "Someone raids", conditions }, steps };
}
const read = (tree: WorkflowTree, names?: ThingNames) => sentenceOf(tree, catalog, names);
const readTrigger = (...conditions: ConditionConfig[]) => read(raid([say("Hi")], conditions)).split(", say")[0];
const readSteps = (...steps: StepNode[]) => read(raid(steps)).replace("When someone raids with any crowd, ", "");

describe("the trigger", () => {
  const viewers = (operator: ConditionConfig["operator"], value?: unknown) =>
    ({ field: VIEWERS, operator, ...(value === undefined ? {} : { value }) }) as ConditionConfig;

  test.each([
    ["any crowd", []],
    ["5 viewers or more", [viewers("gte", 5)]],
    ["exactly 5 viewers", [viewers("eq", 5)]],
    ["5 to 20 viewers", [viewers("between", [5, 20])]],
    ["1 viewer, 5 viewers or 9 viewers", [viewers("in", [1, 5, 9])]],
    ["a viewers", [viewers("gte")]],
    ["any crowd on Twitch", [{ field: ref("trigger.platform"), operator: "eq", value: "twitch" } as ConditionConfig]],
    [
      "5 viewers or more, only if their name contains “cat”",
      [
        viewers("gte", 5),
        { field: ref("trigger.data.userName"), operator: "contains", value: "cat" } as ConditionConfig,
      ],
    ],
    ["5 viewers or more, only if the number of viewers is less than 9", [viewers("gte", 5), viewers("lt", 9)]],
  ])("with %s", (words, conditions) => {
    expect(readTrigger(...conditions)).toBe(`When someone raids with ${words}`);
  });

  test("names the streamer's own things, and keeps their capitals", () => {
    const counter = (conditions: ConditionConfig[]): WorkflowTree => ({
      trigger: { type: "trigger", id: "trigger", event: "acme.counter", conditions },
      steps: [say("Hi")],
    });
    const hype = { field: ref("trigger.data.counter"), operator: "eq", value: "acme:counter:hype" } as const;
    const names = { resourceLabels: new Map([["acme:counter:hype", "Hype"]]) };
    expect(read(counter([hype]), names)).toBe("When Hype changes, say “Hi” in chat.");
    expect(read(counter([]), names)).toBe("When any counter changes, say “Hi” in chat.");
  });

  test("names the command, which is part of the event", () => {
    const command = (event: string): WorkflowTree => ({
      trigger: { type: "trigger", id: "trigger", event, conditions: [] },
      steps: [say("Hi")],
    });
    expect(read(command("acme.hug.used"))).toBe("When command, name hug, say “Hi” in chat.");
    expect(read(command("acme.*.used"))).toContain("name …");
  });
});

describe("the steps", () => {
  test.each<[string, StepNode[]]>([
    ["…", []],
    ["say something in chat.", [say("")]],
    ["say “Hi {their name}” in chat.", [say(`Hi ${ref("trigger.data.userName")}`)]],
    ["say their name in chat.", [say(ref("trigger.data.userName"))]],
    ["say “A” in chat, then roll.", [say("A"), action("Roll", "roll")]],
    ["say “A” in chat (turned off).", [{ ...say("A"), disabled: true }]],
    [
      "say “A” in chat (only if the number of viewers is at least 9).",
      [{ ...say("A"), conditions: [{ field: VIEWERS, operator: "gte", value: 9 }] }],
    ],
    ["say their points in chat.", [action("Points", "points"), say(ref("points.points"))]],
    ["if the number of viewers is at least 20, …", [when([])]],
    ["if the number of viewers is at least 20, say “A” in chat.", [when([say("A")])]],
    [
      "if the number of viewers is at least 20, say “A” in chat. Otherwise, say “B” in chat.",
      [when([say("A")], [say("B", "b")])],
    ],
    ["if the number of viewers is at least 20, do nothing. Otherwise, say “B” in chat.", [when([], [say("B")])]],
    [
      "if the number of viewers is at least 20, say “A” in chat. Either way, say “B” in chat.",
      [when([say("A")]), say("B", "b")],
    ],
    [
      "if tier is Tier 1 or …, …",
      [
        when([], [], {
          conditionLogic: "or",
          conditions: [
            { field: ref("trigger.data.tier"), operator: "eq", value: "1000" },
            { field: "", operator: "eq" },
          ],
        }),
      ],
    ],
  ])("read as: %s", (words, steps) => {
    expect(readSteps(...steps)).toBe(words);
  });

  test("a wait says what for, how much is enough, and what if it never happens", () => {
    const wait = (config: object): StepNode => ({ type: "wait", id: "wait", wait: config as never });
    const more = { field: ref("event.data.viewers"), operator: "gte", value: 5 };
    const raids = { type: "aggregation", event: "acme.raid" };
    expect(readSteps(wait({ type: "delay", durationMs: 1000 }))).toBe("wait 1 second.");
    expect(readSteps(wait({ type: "event", event: "" }))).toBe("wait until …");
    expect(readSteps(wait({ type: "event", event: "acme.raid", conditions: [more] }))).toBe(
      "wait until someone raids with 5 viewers or more."
    );
    expect(readSteps(wait({ ...raids, aggregation: { strategy: "count", threshold: 3 }, timeout: "2m" }))).toBe(
      "wait until someone raids with any crowd 3 times, or stop after 2 minutes."
    );
    expect(
      readSteps(
        wait({
          ...raids,
          aggregation: { strategy: "sum", field: "data.viewers", threshold: 100 },
          timeout: "1h",
          onTimeout: "continue",
        })
      )
    ).toBe("wait until someone raids with any crowd, adding up to 100, or carry on after 1 hour.");
  });

  test("a step whose module is gone, or the builder cannot change, still shows", () => {
    expect(readSteps({ type: "action", id: "x", action: "gone.thing", parameters: {} })).toBe(
      "do something that isn't available."
    );
    expect(readSteps({ type: "log", id: "x", parameters: { message: "x" } } as unknown as StepNode)).toBe('log "x".');
  });

  test("every setting in the sentence says which step and setting it is", () => {
    const pieces = tell(storyOf(raid([say("Hi")]), catalog)).filter((piece) => piece.part);
    expect(pieces.map((piece) => [piece.nodeId, piece.part?.fieldId, piece.part?.state])).toEqual([
      ["trigger", "viewers", "any"],
      ["say", "message", "value"],
    ]);
  });
});

describe("what a step can use", () => {
  const labels = (tree: WorkflowTree, id: string) => detailsBefore(tree, id, catalog).map((detail) => detail.label);
  const fromRaid = ["the number of viewers", "their name", "tier"];

  test("is what ran before it, told apart by name", () => {
    const tree = raid([action("Roll", "one"), action("Roll", "two"), action("Roll", "three"), say("x")]);
    expect(labels(tree, "one")).toEqual(fromRaid);
    expect(labels(tree, "say")).toEqual([...fromRaid, "the total", "the total (Roll)", "the total (Roll 2)"]);
  });

  test("leaves out what only one side of a split did", () => {
    const tree = raid([when([action("Roll", "roll"), say("in", "in")], [say("else", "else")]), say("after", "after")]);
    expect(labels(tree, "in")).toContain("the total");
    expect(labels(tree, "else")).toEqual(fromRaid);
    expect(labels(tree, "after")).toEqual(fromRaid);
  });

  test("says which details have no name of their own, and the values one can hold", () => {
    const tier = detailsBefore(raid([say("x")]), "say", catalog).at(-1);
    expect(tier).toMatchObject({ named: false, kind: "choice", choices: [{ value: "1000", label: "Tier 1" }] });
  });
});
