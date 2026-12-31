import { afterAll, beforeAll, expect, test } from "bun:test";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, Workflow } from "@/engine/types";
import { builderCatalog } from "@/lib/builder/catalog";
import { actionRow, triggerRow } from "@/lib/builder/test-rows";
import { createAppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";
import { AlertList } from "./alert-list";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A switch sets a hidden checkbox, for which it reaches for the browser's own class. */
class HTMLInputElement {
  set checked(_: boolean) {}
}
const before = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeAll(() => {
  Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: { HTMLInputElement } });
});
afterAll(() => {
  if (before) {
    Object.defineProperty(globalThis, "window", before);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

/** As much of an element as a switch reaches for. */
const NODE = { closest: () => null, dispatchEvent: () => true };

const REWARD = {
  id: "reward",
  label: "Reward",
  type: "select",
  operator: "eq",
  source: { kind: "internal", request: { event: "acme.rewards" } },
};
const catalog = builderCatalog({
  triggers: [
    triggerRow("raided", { name: "Someone raids", category: "raid.received", builtIn: true }),
    triggerRow("tick", { internal: true, builtIn: true }),
    triggerRow("live", { name: "You go live", category: "stream", builtIn: true }),
    triggerRow("spent", {
      canonicalRef: "acme:trigger:spent",
      sentence: "Someone redeems {reward}",
      configFields: [REWARD],
    }),
  ],
  actions: [actionRow("cheer", { sentence: "cheer loudly" })],
});

const saved = (id: string, event: string, more: object = {}): Workflow => ({
  engineWorkflowId: id,
  isEnabled: true,
  groupIds: [],
  createdAt: 0,
  updatedAt: 0,
  definition: {
    id,
    name: `The ${id} alert`,
    trigger: { type: "event", event: `acme.${event}` },
    tasks: [{ id: "a", type: "action", action: "cheer" }],
    ...more,
  },
});
const rewarded = (id: string) =>
  saved(id, "spent", {
    trigger: {
      type: "event",
      event: "acme.spent",
      conditions: [{ field: `\${${"trigger.data.reward"}}`, operator: "eq", value: "r1" }],
    },
  });
const timed = saved("timed", "", { trigger: { type: "schedule", schedule: "0 * * * *" } });

function show(rows: Workflow[], path = "/stream/alerts", refused: string[] = []) {
  const asked: unknown[] = [];
  const deleted: string[] = [];
  const switched: unknown[][] = [];
  const engine = {
    workflows: {
      useRemoveRequest: () => (id: string) => {
        deleted.push(id);
        return Promise.resolve({ deleted: true as const });
      },
      useSetEnabledRequest: () => (id: string, isEnabled: boolean) => {
        switched.push([id, isEnabled]);
        return Promise.resolve({ isEnabled });
      },
    },
    requests: {
      useCorrelated: () => ({
        correlationKey: null,
        start: (request: unknown) => void asked.push(request),
        clear: () => undefined,
        event: null,
        failure: null,
      }),
    },
    moduleResources: { useInstances: () => [] },
    scenes: { useScenes: () => [] },
  } satisfies { [Group in keyof EngineGateway]?: Partial<EngineGateway[Group]> };
  const [pathname, searchPath = ""] = path.split("?");
  const location = memoryLocation({ path: pathname, record: true });
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(
      <LoggerProvider logger={createAppLogger([])}>
        <Router hook={location.hook} searchHook={() => searchPath}>
          <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
            <EngineScopeProvider scope={{ instanceId: "one" } as EngineScope}>
              <AlertList rows={rows} catalog={catalog} refused={new Map(refused.map((id) => [id, true]))} />
            </EngineScopeProvider>
          </EngineGatewayProvider>
        </Router>
      </LoggerProvider>,
      { createNodeMock: () => NODE }
    );
  });
  if (!renderer) {
    throw new Error("nothing rendered");
  }
  return { page: renderer, asked, switched, deleted, visited: location.history };
}

const words = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : words(child))).join("");
const byId = (page: ReactTestRenderer, starts: string) =>
  page.root.findAll((node) => typeof node.type === "string" && String(node.props["data-testid"]).startsWith(starts));
const listed = (page: ReactTestRenderer) =>
  byId(page, "alert-row-").map((row) => String(row.props["data-testid"]).slice(10));

const MANY = [
  saved("l1", "live"),
  saved("l2", "live"),
  saved("l3", "live"),
  ...["r1", "r2", "r3", "r4"].map((id) => saved(id, "raided")),
];

test("a row says what starts it and what it does, and opens the builder", () => {
  const { page } = show([saved("w1", "raided")]);
  expect(words(byId(page, "alert-row-w1")[0])).toBe("Someone raidscheer loudly");
  expect(byId(page, "alert-open-w1")[0].props.href).toBe("/stream/alert-builder/w1");
});

test("the switch turns an alert off", async () => {
  const { page, switched } = show([saved("w1", "raided")]);
  await act(async () =>
    byId(page, "alert-switch-w1")[0].props.onClick({
      isPropagationStopped: () => true,
      stopPropagation: () => undefined,
    })
  );
  expect(switched).toEqual([["w1", false]]);
});

test("an alert that can't be opened is still listed, with why, and can be switched", () => {
  const { page } = show([timed]);
  expect(words(byId(page, "alert-row-timed")[0])).toContain("The timed alert");
  expect(words(byId(page, "alert-row-timed")[0])).toContain("set times");
  expect(byId(page, "alert-open-")).toEqual([]);
  expect(byId(page, "alert-switch-timed")).toHaveLength(1);
});

test("an app's alert that belongs to a feature that runs by itself is not listed", () => {
  const projectionKey = "acme:workflow:tick";
  const inner = { ...saved("inner", "tick"), projectionKey };
  const { page } = show([
    saved("w1", "raided"),
    inner,
    { ...timed, projectionKey, definition: { ...timed.definition, trigger: { type: "event", event: "acme.tick" } } },
  ]);
  expect(listed(page)).toEqual(["w1"]);
  expect(byId(show([inner]).page, "answer-").length).toBeGreaterThan(1);
});

test("topics appear above six alerts, and only the ones in use", () => {
  expect(byId(show(MANY.slice(1)).page, "alerts-topic-")).toEqual([]);
  const topics = byId(show(MANY).page, "alerts-topic-");
  expect(topics).toHaveLength(3);
  const { page } = show(MANY, topics[2].props.href);
  expect(listed(page).length).toBeLessThan(MANY.length);
  expect(listed(page).length).toBeGreaterThan(0);
});

test("finding covers every topic", () => {
  const { page } = show([...MANY, timed]);
  const type = (value: string) => act(() => byId(page, "alerts-find")[0].props.onChange({ target: { value } }));
  type("go live");
  expect(listed(page)).toEqual(["l1", "l2", "l3"]);
  type("timed");
  expect(listed(page)).toEqual(["timed"]);
  type("nothing like it");
  expect(words(byId(page, "alerts-none-found")[0])).toContain("nothing like it");
});

test("a list many alerts answer from is asked for once", () => {
  const { asked } = show([rewarded("a"), rewarded("b"), rewarded("c")]);
  expect(asked).toEqual([{ moduleId: "acme", declaration: "trigger", declarationId: "spent", fieldId: "reward" }]);
});

test("with no alerts the topics are the page, and lead into the builder", () => {
  const { page, visited } = show([]);
  const topics = byId(page, "answer-");
  expect(topics.length).toBeGreaterThan(1);
  act(() => topics[0].props.onClick());
  expect(visited.at(-1)).toBe(`/stream/alert-builder?topic=${String(topics[0].props["data-testid"]).slice(7)}`);
});

test("alerts that stopped working come first, say why, and appear once", () => {
  const { page } = show([saved("ok", "raided"), saved("refused", "raided"), saved("gone", "vanished")], undefined, [
    "refused",
  ]);
  expect(listed(page)).toHaveLength(3);
  const broken = byId(page, "alerts-broken")[0];
  expect(words(broken)).toContain("Nothing you have installed sets this off");
  expect(words(broken)).toContain("The gone alert");
  expect(words(broken)).toContain("couldn't be set up");
  expect(listed(page).at(-1)).toBe("ok");
  expect(byId(page, "alert-delete-")).toHaveLength(2);
});

test("what one trigger starts is one entry: the person's own first, then what apps added", () => {
  const fromApp = { ...saved("a-app", "raided"), projectionKey: "acme:workflow:raid" };
  const { page } = show([fromApp, saved("mine", "raided"), saved("other", "live")]);
  const [entry, ...more] = byId(page, "alert-trigger-row");
  expect(more).toEqual([]);
  expect(words(entry)).toBe("Someone raidscheer loudlyAlso runs, from your appscheer loudly");
  expect(listed(page)).toEqual(["mine", "a-app", "other"]);
  expect(byId(page, "alert-switch-")).toHaveLength(3);
});

test("what only an app added says so", () => {
  const { page } = show([{ ...saved("a-app", "raided"), projectionKey: "acme:workflow:raid" }]);
  expect(words(byId(page, "alert-trigger-row")[0])).toBe("Someone raidsFrom your appscheer loudly");
});

test("parts with other checks stay in the entry, each saying when it runs", () => {
  const { page } = show([rewarded("a"), saved("b", "spent")]);
  const [entry] = byId(page, "alert-trigger-row");
  expect(words(entry)).toContain("every time");
  expect(listed(page)).toHaveLength(2);
});

test("a broken one that an app added is named without the app's id", () => {
  const gone = saved("gone", "vanished");
  const { page } = show([
    { ...gone, projectionKey: "acme:workflow:raid", definition: { ...gone.definition, name: "acme/Count raids" } },
  ]);
  expect(words(byId(page, "alerts-broken")[0])).toContain("Count raids");
  expect(words(byId(page, "alerts-broken")[0])).not.toContain("acme");
});

test("a person's own is listed even when it starts on something no list offers", () => {
  const { page } = show([saved("mine", "tick")]);
  expect(listed(page)).toEqual(["mine"]);
  expect(words(page.root)).toContain("The mine alert");
  expect(byId(page, "alert-switch-")).toHaveLength(1);
});
