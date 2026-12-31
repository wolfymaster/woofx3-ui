// biome-ignore-all lint/suspicious/noTemplateCurlyInString: fixtures hold engine ${...} expressions as plain strings
import { describe, expect, test } from "bun:test";
import { defaultAlertsPack } from "@shared/default-seed";
import {
  buildStarterWorkflow,
  STARTER_PACKS,
  type StarterCatalog,
  type StarterWorkflowItem,
  starterPackDefaults,
} from "@shared/starter-packs";
import type { WorkflowDefinition } from "@woofx3/api";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import { treeToDefinition, type WorkflowTree } from "@/lib/workflow-tree";
import multiTriggerAlerts from "@/lib/workflow-tree.multi-trigger-alerts.json";
import { builderCatalog } from "./catalog";
import { removeStep } from "./lookups";
import { openSaved } from "./saved";
import { sentenceOf } from "./sentence";
import { answerCheck, answerSetting, settingsOf } from "./settings";
import { setEnough, setIfNot } from "./waits";

function open(saved: WorkflowDefinition): WorkflowTree {
  const opened = openSaved(saved);
  if (!opened.editable) {
    throw new Error(opened.reason);
  }
  return opened.tree;
}

const packs = [defaultAlertsPack("https://x.example/images"), ...STARTER_PACKS];
const shipped = packs.flatMap((pack) =>
  pack.items
    .filter((item): item is StarterWorkflowItem => item.kind === "workflow")
    .map((item): [string, WorkflowDefinition] => {
      const catalog: StarterCatalog = {
        triggers: [{ event: item.trigger.event, canonicalRef: `fixture:${item.trigger.event}` }],
        actions: item.steps
          .filter((step) => step.kind === "action")
          .map((step) => ({ canonicalRef: step.action, handlerType: "function", functionCall: step.action })),
      };
      const built = buildStarterWorkflow(item, starterPackDefaults(pack), catalog);
      return [`${pack.id} / ${item.id}`, { id: item.id, ...built } as WorkflowDefinition];
    })
);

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
    row("cheer", {
      event: "acme.cheer",
      configFields: [
        field("amount", { type: "number", operator: "gte", operators: ["gte", "eq"] }),
        field("tier", { type: "select" }),
      ],
      emits: [{ path: "amount", type: "number" }],
    }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: [row("say", { handlerType: "say", configFields: [field("message")] })] as unknown as WorkflowCatalogAction[],
});

/** Holds what the builder never shows: fields a newer engine adds, at every level it can add them. */
const full = {
  id: "wf-1",
  name: "Cheers",
  description: "Kept",
  options: { maxConcurrent: 2 },
  owner: "a newer field",
  trigger: {
    type: "event",
    event: "acme.cheer",
    $ref: "cheer",
    conditions: [
      { field: "${trigger.data.amount}", operator: "lt", value: 100 },
      { field: "${trigger.data.tier}", operator: "in", value: ["1", "2"] },
      { field: "${trigger.data.userName}", operator: "ne", value: "bot" },
    ],
    priority: 3,
  },
  tasks: [
    { id: "log", type: "log", parameters: { message: "x" } },
    {
      id: "wait",
      type: "wait",
      dependsOn: ["log"],
      retries: 2,
      wait: {
        type: "aggregation",
        event: "acme.cheer",
        conditions: [{ field: "${event.data.userName}", operator: "exists" }],
        aggregation: { strategy: "count", threshold: 3, timeWindow: "1m" },
        timeout: "90s",
        onTimeout: "continue",
      },
    },
    {
      id: "if",
      type: "condition",
      dependsOn: ["wait"],
      conditions: [{ field: "${wait.satisfied}", operator: "eq", value: true }],
      note: "kept",
      onTrue: ["say"],
      onFalse: ["later"],
    },
    {
      id: "say",
      type: "action",
      action: "say",
      $ref: "say",
      dependsOn: ["if"],
      parameters: { message: "Hi", volume: 11 },
      onError: "continue",
      exports: { sent: "id" },
      cost: 1,
    },
    { id: "later", type: "a-newer-kind", dependsOn: ["if"], body: { deep: [1, null] } },
  ],
} as unknown as WorkflowDefinition;

describe("saves back unchanged", () => {
  test("there is something shipped to check", () => {
    expect(shipped.length).toBeGreaterThan(5);
  });

  test.each([...shipped, ["everything at once", full] as [string, WorkflowDefinition]])("%s", (_, saved) => {
    const tree = open(saved);
    expect(treeToDefinition(tree)).toEqual(saved);
    expect(sentenceOf(tree, catalog)).not.toContain("undefined");
  });

  test("an answer given again changes nothing", () => {
    const tree = open(full);
    for (const nodeId of [tree.trigger.id, "wait", "say"]) {
      for (const { field: asked, value, operator } of settingsOf(tree, nodeId, catalog)) {
        const answer = operator === null ? ({ any: true } as const) : { value, operator };
        expect(treeToDefinition(answerSetting(tree, nodeId, asked.id, answer, catalog))).toEqual(full);
      }
    }
    expect(treeToDefinition(setEnough(tree, "wait", { how: "count" }, catalog))).toEqual(full);
    expect(treeToDefinition(setIfNot(tree, "wait", "somethingElse"))).toEqual(full);
  });
});

describe("a change keeps everything it is not about", () => {
  const tree = open(full);
  const task = (saved: WorkflowDefinition, id: string) => saved.tasks.find((candidate) => candidate.id === id);
  const others = (saved: WorkflowDefinition, id: string) => saved.tasks.filter((candidate) => candidate.id !== id);

  test.each<[string, string, WorkflowTree, object]>([
    [
      "a step's setting",
      "say",
      answerSetting(tree, "say", "message", { value: "Yo" }, catalog),
      { parameters: { message: "Yo", volume: 11 } },
    ],
    [
      "a check",
      "if",
      answerCheck(tree, "if", 0, { field: "${wait.count}", operator: "gte", value: 2 }, catalog),
      { conditions: [{ field: "${wait.count}", operator: "gte", value: 2 }] },
    ],
    [
      "how often is enough",
      "wait",
      setEnough(tree, "wait", { how: "count", target: 4 }, catalog),
      { wait: { ...full.tasks[1].wait, aggregation: { strategy: "count", threshold: 4, timeWindow: "1m" } } },
    ],
  ])("%s", (_, id, changed, difference) => {
    const saved = treeToDefinition(changed);
    expect(task(saved, id)).toEqual({ ...task(full, id), ...difference } as never);
    expect(others(saved, id)).toEqual(others(full, id));
    expect({ ...saved, tasks: [] }).toEqual({ ...full, tasks: [] });
  });

  test("a setting of the trigger", () => {
    const saved = treeToDefinition(answerSetting(tree, tree.trigger.id, "amount", { value: 5 }, catalog));
    const [, ...rest] = full.trigger.conditions ?? [];
    expect(saved).toEqual({
      ...full,
      trigger: {
        ...full.trigger,
        conditions: [{ field: "${trigger.data.amount}", operator: "gte", value: 5 }, ...rest],
      },
    });
  });

  test("a step taken out", () => {
    const saved = treeToDefinition(removeStep(tree, "later", catalog));
    expect(task(saved, "if")).toEqual({ ...task(full, "if"), onFalse: [] } as never);
    expect(saved.tasks.map((candidate) => candidate.id)).toEqual(["log", "wait", "if", "say"]);
  });
});

describe("what cannot be shown opens to read, with why", () => {
  const several = multiTriggerAlerts as unknown as Record<string, WorkflowDefinition>;
  const action = (id: string, dependsOn: string[] = []) => ({ id, type: "action", action: "say", dependsOn });
  const holding = (...tasks: object[]) => ({ ...full, tasks }) as WorkflowDefinition;

  test.each<[string, WorkflowDefinition, string]>([
    ["several triggers in one", several.two, "side by side"],
    ["triggers that share a step", several.shared, "shared"],
    ["steps at the same time", several.concurrent, "side by side"],
    ["a loop", holding(action("a", ["b"]), action("b", ["a"])), "can't be read"],
    ["two steps with one id", holding(action("a"), action("a")), "can't be read"],
    ["set times", { ...full, trigger: { type: "schedule", schedule: "0 * * * *" } } as never, "set times"],
  ])("%s", (_, saved, why) => {
    const opened = openSaved(saved);
    expect(opened).toMatchObject({ editable: false, reason: expect.stringContaining(why) });
    expect(JSON.stringify(opened)).not.toMatch(/workflow|task/i);
  });

  test("an alert with one trigger opens", () => {
    expect(openSaved(several.one).editable).toBe(true);
  });
});
