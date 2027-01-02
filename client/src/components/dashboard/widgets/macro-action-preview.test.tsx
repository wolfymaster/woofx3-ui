import { expect, test } from "bun:test";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { actionRow, triggerRow } from "@/lib/builder/test-rows";
import { MacroActionPreview, MacroAlertPreview } from "./macro-action-preview";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NONE: never[] = [];
const CATALOG = {
  triggers: [triggerRow("arrives", { name: "New arrival", sentence: "someone arrives" })],
  actions: [actionRow("wave", { sentence: "wave" }), actionRow("cheer", { sentence: "cheer" })],
};
const ALERTS = [
  {
    engineWorkflowId: "a1",
    isEnabled: true,
    groupIds: [],
    definition: {
      name: "Hello",
      trigger: { type: "event", event: "acme.arrives" },
      tasks: [
        { id: "one", type: "action", action: "wave", ref: "wave", parameters: {} },
        { id: "two", type: "action", action: "cheer", ref: "cheer", parameters: {}, dependsOn: ["one"] },
      ],
    },
  },
];
const engine = {
  workflows: { useCatalog: () => CATALOG, useWorkflows: () => ALERTS },
  moduleResources: { useKinds: () => NONE, useInstances: () => NONE },
  scenes: { useScenes: () => NONE },
} satisfies { [Group in keyof EngineGateway]?: Partial<Record<keyof EngineGateway[Group], unknown>> };

function show(node: React.ReactNode): ReactTestInstance {
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
        <EngineScopeProvider scope={{ instanceId: null } as EngineScope}>{node}</EngineScopeProvider>
      </EngineGatewayProvider>
    );
  });
  if (!page) {
    throw new Error("nothing rendered");
  }
  return page.root;
}
const words = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : words(child))).join(" ");

test("a button's action reads as an alert does, with its icon, and opens from there", () => {
  let opened = 0;
  const root = show(
    <MacroActionPreview
      action={{ actionStep: { action: "wave", ref: "wave", parameters: {} } }}
      onOpen={() => opened++}
    />
  );
  expect(words(root)).toContain("Button press");
  expect(words(root)).toContain("wave");
  expect(root.findAllByType("svg")).not.toEqual([]);
  act(() => root.findByType("button").props.onClick());
  expect(opened).toBe(1);
});

test("a series reads in order, all of it", () => {
  const steps = ALERTS[0].definition.tasks;
  const said = words(show(<MacroActionPreview action={{ steps }} onOpen={() => undefined} />));
  expect(said.indexOf("wave")).toBeGreaterThan(-1);
  expect(said.indexOf("cheer")).toBeGreaterThan(said.indexOf("wave"));
});

test("without one there is only the way to choose it", () => {
  expect(words(show(<MacroActionPreview action={{}} onOpen={() => undefined} />))).toBe("Choose what it does");
});

test("the alert a button plays shows with what starts it and what it does", () => {
  const said = words(show(<MacroAlertPreview alertId="a1" name="Hello" />));
  expect(said).toContain("New arrival");
  expect(said).toContain("wave");
  expect(said).toContain("cheer");
  expect(said).toContain("keeps doing so");
  expect(words(show(<MacroAlertPreview alertId="gone" name={undefined} />))).toContain("isn't there any more");
});
