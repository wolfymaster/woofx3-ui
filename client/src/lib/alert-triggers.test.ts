// biome-ignore-all lint/suspicious/noTemplateCurlyInString: fixtures hold engine ${...} expressions as plain strings
import { describe, expect, test } from "bun:test";
import { escapeDollarKeys } from "@shared/dollar-keys";
import type { ConditionConfig, WorkflowDefinition } from "@woofx3/api";
import type { Workflow } from "@/engine/types";
import {
  eventTriggers,
  groupEventTriggers,
  isPinnedTo,
  moduleStepsName,
  newTriggerTree,
  nextTriggerOrder,
  SEED_STEP_ID,
  storedStepsGained,
  storedTriggerCount,
  triggerAimsAt,
  triggerParts,
  triggerSummary,
  unownedConditionPhrases,
  withFieldConditions,
  withoutApps,
} from "@/lib/alert-triggers";
import { resourceActions } from "@/lib/resource-actions";
import type { ActionPreset, ConfigField, TriggerPreset } from "@/lib/workflow-presets";
import { definitionToTree, treeToDefinition } from "@/lib/workflow-tree";
import multiTriggerAlerts from "./workflow-tree.multi-trigger-alerts.json";

const icon = (() => null) as unknown as ActionPreset["icon"];

function row(
  engineWorkflowId: string,
  trigger: Record<string, unknown>,
  tasks: unknown[] = [],
  createdAt = 0
): Workflow {
  return {
    _id: `doc-${engineWorkflowId}`,
    _creationTime: 0,
    instanceId: "instance",
    engineWorkflowId,
    definition: escapeDollarKeys({ id: engineWorkflowId, name: engineWorkflowId, trigger, tasks }),
    isEnabled: true,
    createdAt,
    updatedAt: 0,
  } as unknown as Workflow;
}

const cheer = (extra: Record<string, unknown> = {}) => ({ type: "event", event: "bits.cheered", ...extra });

const amount: ConfigField = { id: "amount", label: "Bits", type: "number", required: true } as ConfigField;
const counterField: ConfigField = {
  id: "counter",
  label: "Counter",
  type: "resource_ref",
  resourceKind: "counter",
} as ConfigField;

describe("eventTriggers", () => {
  test("lists the event's workflows in the order the engine runs them", () => {
    const workflows = [
      row("free-late", cheer(), [], 20),
      row("b", cheer({ order: 1 })),
      row("follow", { type: "event", event: "follow.received", order: 0 }),
      row("free-early", cheer(), [], 10),
      row("c", cheer({ order: 1 })),
      row("a", cheer({ order: 0 })),
    ];
    expect(eventTriggers(workflows, "bits.cheered").map((t) => t.row.engineWorkflowId)).toEqual([
      "a",
      "b",
      "c",
      "free-early",
      "free-late",
    ]);
  });

  test("reads the trigger's conditions with their dollar keys restored", () => {
    const conditions = [{ field: "${trigger.data.amount}", operator: "gte", value: 100 }];
    const [trigger] = eventTriggers([row("a", cheer({ conditions }))], "bits.cheered");
    expect(trigger.conditions).toEqual(conditions as ConditionConfig[]);
  });
});

describe("nextTriggerOrder", () => {
  test("goes after the last ordered trigger, ignoring unordered ones", () => {
    const triggers = eventTriggers([row("a", cheer({ order: 3 })), row("b", cheer())], "bits.cheered");
    expect(nextTriggerOrder(triggers)).toBe(4);
    expect(nextTriggerOrder([])).toBe(0);
  });
});

describe("withFieldConditions", () => {
  test("rewrites the fields' conditions and keeps the ones no field owns", () => {
    const foreign: ConditionConfig = { field: "${trigger.data.anonymous}", operator: "eq", value: false };
    const stale: ConditionConfig = { field: "${trigger.data.amount}", operator: "eq", value: 5 };
    expect(withFieldConditions([foreign, stale], [amount], { amount: 100 })).toEqual([
      foreign,
      { field: "${trigger.data.amount}", operator: "eq", value: 100 },
    ]);
  });

  test("a field switched to Any drops its condition", () => {
    const stale: ConditionConfig = { field: "${trigger.data.amount}", operator: "eq", value: 5 };
    expect(withFieldConditions([stale], [amount], { amount: null })).toEqual([]);
  });
});

const increment: ActionPreset = {
  id: "row-1",
  name: "Increment counter",
  description: "",
  icon,
  category: "General",
  color: "#888",
  handlerType: "function",
  functionCall: "woofx3:function:counter.increment",
  config: {
    fields: [
      { id: "target", label: "Counter", type: "resource_ref", resourceKind: "counter" },
      { id: "amount", label: "Amount", type: "number", min: 1 },
    ] as ConfigField[],
  },
};

describe("scopes", () => {
  test("a trigger is pinned to an instance by its condition", () => {
    const [pinned, other] = eventTriggers(
      [
        row(
          "a",
          cheer({ order: 0, conditions: [{ field: "${trigger.data.counter}", operator: "eq", value: "deaths" }] })
        ),
        row("b", cheer({ order: 1 })),
      ],
      "bits.cheered"
    );
    const pin = { fieldId: "counter", value: "deaths" };
    expect(isPinnedTo(pinned, [counterField], pin)).toBe(true);
    expect(isPinnedTo(other, [counterField], pin)).toBe(false);
  });

  test("a trigger aims at an instance from a step inside a condition", () => {
    const step = {
      id: "inc",
      type: "action",
      action: "function",
      function: "woofx3:function:counter.increment",
      parameters: { target: "deaths" },
    };
    const [trigger] = eventTriggers(
      [
        row("a", cheer(), [
          {
            id: "check",
            type: "condition",
            conditions: [{ field: "${trigger.data.amount}", operator: "gte", value: 1 }],
            onTrue: ["inc"],
          },
          { ...step, dependsOn: ["check"] },
        ]),
      ],
      "bits.cheered"
    );
    const actions = resourceActions([increment], "counter");
    expect(triggerAimsAt(trigger, actions, "deaths")).toBe(true);
    expect(triggerAimsAt(trigger, actions, "wins")).toBe(false);
  });
});

describe("newTriggerTree", () => {
  const preset: TriggerPreset = {
    id: "trigger-row",
    canonicalRef: "twitch:trigger:cheer",
    name: "Cheer",
    description: "",
    icon,
    category: "Twitch",
    color: "#888",
    event: "bits.cheered",
  } as TriggerPreset;

  test("starts at the given order, pinned, with no steps", () => {
    const tree = newTriggerTree({
      triggerPreset: preset,
      conditionFields: [counterField],
      order: 2,
      pin: { fieldId: "counter", value: "deaths" },
    });
    const definition = treeToDefinition(tree);
    expect(definition.trigger).toEqual({
      type: "event",
      event: "bits.cheered",
      $ref: "twitch:trigger:cheer",
      conditions: [{ field: "${trigger.data.counter}", operator: "eq", value: "deaths" }],
      order: 2,
    } as never);
    expect(definition.tasks).toEqual([]);
  });

  test("a workflow made on its own has no order", () => {
    const tree = newTriggerTree({ triggerPreset: preset, conditionFields: [] });
    expect(treeToDefinition(tree).trigger).not.toHaveProperty("order");
  });

  test("a seeded step aimed at an instance carries no other settings", () => {
    const tree = newTriggerTree({
      triggerPreset: preset,
      conditionFields: [],
      order: 0,
      seed: increment,
      aim: { fieldId: "target", value: "deaths" },
    });
    expect(tree.steps).toHaveLength(1);
    const [step] = tree.steps;
    expect(step.id).toBe(SEED_STEP_ID);
    expect(step.type === "action" && step.parameters).toEqual({ target: "deaths" });
  });

  test("a recipe seed starts with the values it was chosen with", () => {
    const tree = newTriggerTree({
      triggerPreset: preset,
      conditionFields: [],
      seed: increment,
      seedParameters: { target: "woofx3:counter:hype" },
    });
    const [step] = tree.steps;
    expect(step.type === "action" && step.parameters).toMatchObject({ target: "woofx3:counter:hype" });
  });
});

describe("a trigger split from a workflow of several", () => {
  // The shape the engine's 0065_split_alert_workflows migration writes for one trigger.
  const split = {
    id: "wf-cheer",
    name: "Cheer triggers (2)",
    trigger: {
      type: "event",
      event: "bits.cheered",
      $ref: "twitch:trigger:cheer",
      conditions: [{ field: "${trigger.data.amount}", operator: "gte", value: 100 }],
      order: 1,
    },
    tasks: [
      { id: "act_2", type: "action", action: "function", function: "obs:function:flash", parameters: {} },
      { id: "act_3", type: "action", action: "alert", parameters: { layout: { widgets: [] } }, dependsOn: ["act_2"] },
    ],
  };

  test("opens in the step editor and saves back unchanged", () => {
    const read = definitionToTree(split as unknown as WorkflowDefinition);
    expect(read.editable).toBe(true);
    if (read.editable) {
      expect(treeToDefinition(read.tree)).toEqual(split as unknown as WorkflowDefinition);
    }
  });
});

describe("storedTriggerCount", () => {
  const multiTrigger = multiTriggerAlerts as unknown as Record<string, WorkflowDefinition>;
  const definition = (tasks: unknown[]) =>
    ({ id: "wf", name: "wf", trigger: cheer(), tasks }) as unknown as WorkflowDefinition;
  const always = { id: "always", type: "action", action: "alert", parameters: {} };

  test.each([
    ["one condition task", multiTrigger.one, 1],
    ["two condition tasks", multiTrigger.two, 2],
    ["a step shared by two conditions through its guard", multiTrigger.shared, 2],
    ["actions side by side under one condition", multiTrigger.concurrent, 1],
    ["conditions and an action no condition guards", definition([...multiTrigger.two.tasks, always]), 3],
    ["only actions", definition([always]), 1],
    ["no tasks", definition([]), 0],
  ])("%s", (_name, workflow, expected) => {
    expect(storedTriggerCount(workflow)).toBe(expected);
  });
});

describe("groupEventTriggers", () => {
  const over100 = { field: "${trigger.data.amount}", operator: "gte", value: 100 };
  const named = { field: "${trigger.data.userName}", operator: "eq", value: "wolfy" };
  const ids = (workflows: Workflow[]) =>
    groupEventTriggers(eventTriggers(workflows, "bits.cheered")).map((group) =>
      group.members.map((member) => member.row.engineWorkflowId)
    );
  const step = { id: "s", type: "action", action: "chat.reply" };

  test.each([
    ["no conditions match", [[], []], [["a", "b"]]],
    ["the same conditions match", [[over100], [over100]], [["a", "b"]]],
    [
      "written order doesn't matter",
      [
        [over100, named],
        [named, over100],
      ],
      [["a", "b"]],
    ],
    ["a hidden condition keeps them apart", [[over100], [over100, named]], [["a"], ["b"]]],
    ["a different value keeps them apart", [[over100], [{ ...over100, value: 200 }]], [["a"], ["b"]]],
  ])("%s", (_name, conditions, expected) => {
    const workflows = [
      row("a", cheer({ order: 0, conditions: conditions[0] }), [step]),
      row("b", cheer({ order: 1, conditions: conditions[1] }), [step]),
    ];
    expect(ids(workflows)).toEqual(expected);
  });

  test("keeps a group's members in run order, placed where its first member runs", () => {
    const workflows = [
      row("c", cheer({ order: 2 }), [step]),
      row("b", cheer({ order: 1, conditions: [over100] }), [step]),
      row("a", cheer({ order: 0 }), [step]),
    ];
    expect(ids(workflows)).toEqual([["a", "c"], ["b"]]);
  });

  test("never groups a workflow holding several triggers in its tasks", () => {
    const definition = (multiTriggerAlerts as unknown as Record<string, WorkflowDefinition>).two;
    const workflows = [
      row("many", definition.trigger as Record<string, unknown>, definition.tasks),
      row("a", definition.trigger as Record<string, unknown>, [step]),
    ];
    expect(groupEventTriggers(eventTriggers(workflows, (definition.trigger as { event: string }).event))).toHaveLength(
      2
    );
  });
});

describe("triggerParts", () => {
  const module = (id: string, name: string, order: number) =>
    ({
      ...row(id, cheer({ order })),
      projectionKey: `hype:workflow:${id}`,
      definition: { id, name, trigger: cheer({ order }), tasks: [] },
    }) as unknown as Workflow;
  const paused = { ...row("paused", cheer({ order: 1 })), isEnabled: false } as Workflow;
  const [group] = groupEventTriggers(
    eventTriggers(
      [
        { ...row("mine", cheer({ order: 0 })), isEnabled: true } as Workflow,
        paused,
        { ...row("stuck", cheer({ order: 2 })), isEnabled: true } as Workflow,
        module("theirs", "hype/Hype Board: count cheers", 3),
      ],
      "bits.cheered"
    )
  );
  const ids = (triggers: { row: Workflow }[]) => triggers.map((trigger) => trigger.row.engineWorkflowId);

  test("sorts a trigger's workflows by the part each plays", () => {
    const parts = triggerParts(group);
    expect(parts.steps?.row.engineWorkflowId).toBe("mine");
    expect(ids(parts.paused)).toEqual(["paused"]);
    expect(ids(parts.apart)).toEqual(["stuck"]);
    expect(ids(parts.modules)).toEqual(["theirs"]);
    expect(moduleStepsName(parts.modules[0])).toBe("Hype Board: count cheers");
  });

  test("an app's workflow without its mark is edited like the person's own", () => {
    const [unmarked] = groupEventTriggers(
      eventTriggers(withoutApps([{ ...module("theirs", "hype/Count", 0), isEnabled: true }]), "bits.cheered")
    );
    const parts = triggerParts(unmarked);
    expect(parts.steps?.row.engineWorkflowId).toBe("theirs");
    expect(parts.modules).toEqual([]);
  });
});

describe("triggerSummary", () => {
  test.each([
    [["Play alert"], [], "Play alert"],
    [["Play alert", "Say thanks"], [], "Play alert, Say thanks"],
    [["Play alert"], ["A"], "Play alert and 1 module"],
    [["Play alert", "Say thanks"], ["A", "B"], "Play alert, Say thanks, and 2 modules"],
    [[], ["A", "B"], "A, B"],
  ])("%j with modules %j reads %s", (steps, modules, want) => {
    expect(triggerSummary(steps, modules)).toBe(want);
  });
});

describe("unownedConditionPhrases", () => {
  test("words only the conditions no field shows", () => {
    const conditions = [
      { field: "${trigger.data.amount}", operator: "gte", value: 100 },
      { field: "${trigger.data.message}", operator: "starts_with", value: "!" },
      { field: "${viewer.isVip}", operator: "exists" },
    ] as ConditionConfig[];
    expect(unownedConditionPhrases(conditions, [amount])).toEqual([
      'message starts with "!"',
      "${viewer.isVip} exists",
    ]);
  });
});

describe("storedStepsGained", () => {
  const steps = (...ids: string[]) => ids.map((id) => ({ id }));

  test.each([
    ["a step merged in", steps("a"), steps("a", "b"), steps("a"), true],
    ["the editor's own new step echoed back", steps("a"), steps("a", "b"), steps("a", "b"), false],
    ["a stale copy of a step the editor removed", steps("a", "b"), steps("a", "b"), steps("a"), false],
    ["a removal echoed back", steps("a", "b"), steps("a"), steps("a"), false],
  ])("%s", (_name, previous, stored, held, expected) => {
    expect(storedStepsGained(previous, stored, held)).toBe(expected);
  });
});
