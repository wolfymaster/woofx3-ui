import { afterAll, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, ModuleResourceInstance, Workflow } from "@/engine/types";
import { actionRow, triggerRow } from "@/lib/builder/test-rows";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A menu and a switch only draw in a real page. bun's mock.module is process-wide, so the real ones go back.
const real = { ...(await import("@/components/ui/dropdown-menu")) };
const realSwitch = { ...(await import("@/components/ui/switch")) };
mock.module("@/components/ui/switch", () => ({ Switch: () => null }));
const Plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
mock.module("@/components/ui/dropdown-menu", () => ({
  ...real,
  DropdownMenu: Plain,
  DropdownMenuTrigger: Plain,
  DropdownMenuContent: Plain,
  DropdownMenuItem: Plain,
}));
afterAll(() => {
  mock.module("@/components/ui/switch", () => realSwitch);
  mock.module("@/components/ui/dropdown-menu", () => real);
});
const { ResourceAlertRows } = await import("./resource-alert-rows");

const MUG = "acme:mug:blue";
const mug = {
  canonicalId: MUG,
  kind: "mug",
  moduleName: "acme",
  resourceInstanceId: "blue",
  displayName: "Blue mug",
} as ModuleResourceInstance;
const which = { id: "which", label: "Which", type: "resource_ref", resourceKind: "acme:mug", eventPath: "mug" };
const CATALOG = {
  triggers: [
    triggerRow("emptied", { name: "A mug is empty", sentence: "{which} is empty", configFields: [which] }),
    triggerRow("arrives", { sentence: "someone arrives" }),
  ],
  actions: [
    actionRow("fill", { name: "Fill a mug", sentence: "fill {which}", configFields: [which] }),
    actionRow("wave", { sentence: "wave" }),
  ],
};
const saved = (id: string, trigger: object, action: string, parameters = {}): Workflow => ({
  engineWorkflowId: id,
  isEnabled: true,
  groupIds: [],
  createdAt: 0,
  updatedAt: 0,
  definition: {
    name: id,
    trigger: { type: "event", ...trigger },
    tasks: [{ id: "a", type: "action", action, parameters }],
  },
});
const WORKFLOWS = [
  saved(
    "w1",
    { event: "acme.emptied", conditions: [{ field: "${trigger.data.mug}", operator: "eq", value: MUG }] },
    "wave"
  ),
  saved("w2", { event: "acme.arrives" }, "fill", { which: MUG }),
  saved("w3", { event: "acme.arrives" }, "wave"),
];
const NONE: never[] = [];
const INSTANCES = [mug];

function show(kind: string, workflows: readonly Workflow[] = WORKFLOWS) {
  const gateway = {
    workflows: {
      useCatalog: () => CATALOG,
      useWorkflows: () => workflows,
      useSetEnabledRequest: () => async () => undefined,
    },
    moduleResources: { useKinds: () => NONE, useInstances: () => INSTANCES },
    scenes: { useScenes: () => NONE },
  } satisfies { [Group in keyof EngineGateway]?: Partial<EngineGateway[Group]> };
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <Router hook={memoryLocation({ path: "/" }).hook}>
        <EngineGatewayProvider gateway={gateway as unknown as EngineGateway}>
          <EngineScopeProvider scope={{ instanceId: "one" } as EngineScope}>
            <ResourceAlertRows kind={kind} instance={mug} triggerDetail={({ name }) => `about: ${name}`} />
          </EngineScopeProvider>
        </EngineGatewayProvider>
      </Router>
    );
  });
  if (!page) {
    throw new Error("nothing rendered");
  }
  return page.root;
}
const linksIn = (root: ReactTestInstance, testId: string) =>
  root
    .findByProps({ "data-testid": testId })
    .findAll((node) => node.type === "a")
    .map((node) => node.props.href);

test("a made-up kind shows what changes it and what it sets off, each with its way to add one", () => {
  const root = show("acme:mug");
  const from = "from=acme%3Amug%3Ablue";
  expect(linksIn(root, "resource-changed-by")).toEqual([
    `/stream/alert-builder?${from}&with=fill`,
    `/stream/alert-builder/w2?${from}`,
  ]);
  expect(linksIn(root, "resource-sets-off")).toEqual([
    `/stream/alert-builder?${from}&with=emptied`,
    `/stream/alert-builder/w1?${from}`,
  ]);
  expect(
    root
      .findByProps({ "data-testid": "resource-sets-off" })
      .findAll((node) => node.children.includes("about: A mug is empty"))
  ).not.toEqual([]);
});

test("a kind nothing refers to shows neither list", () => {
  expect(show("acme:lamp").findAllByType("section")).toEqual([]);
});

test("one that can't be read is pointed to, and no list is then called empty", () => {
  // Two steps under one id, which the builder refuses.
  const unread = (id: string, mug: string): Workflow => {
    const workflow = saved(id, { event: "acme.arrives" }, "fill", { which: mug });
    const { tasks } = workflow.definition as { tasks: object[] };
    return { ...workflow, definition: { ...(workflow.definition as object), tasks: [...tasks, ...tasks] } };
  };
  const words = (root: ReactTestInstance) =>
    JSON.stringify(
      root
        .findAll((node) => node.type === "p")
        .map((node) => node.children.filter((child) => typeof child === "string").join(""))
    );
  const empty = words(show("acme:mug", []));
  expect(empty).toContain("Nothing changes it yet.");
  const other = words(show("acme:mug", [unread("w9", "acme:mug:red")]));
  expect(other).toBe(empty);
  const own = words(show("acme:mug", [unread("w9", MUG)]));
  expect(own).toContain("1 alert uses Blue mug but can't be shown here.");
  expect(own).not.toContain("yet");
});
