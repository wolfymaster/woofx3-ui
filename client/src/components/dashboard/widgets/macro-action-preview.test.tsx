import { expect, test } from "bun:test";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { actionRow } from "@/lib/builder/test-rows";
import { MacroActionPreview } from "./macro-action-preview";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NONE: never[] = [];
const CATALOG = {
  triggers: [],
  actions: [actionRow("wave", { sentence: "wave" }), actionRow("cheer", { sentence: "cheer" })],
};
const SERIES = [
  { id: "one", type: "action", action: "wave", ref: "wave", parameters: {} },
  { id: "two", type: "action", action: "cheer", ref: "cheer", parameters: {}, dependsOn: ["one"] },
];
const engine = {
  workflows: { useCatalog: () => CATALOG },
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
  const said = words(show(<MacroActionPreview action={{ steps: SERIES }} onOpen={() => undefined} />));
  expect(said).toContain("Button press");
  expect(said.indexOf("wave")).toBeGreaterThan(-1);
  expect(said.indexOf("cheer")).toBeGreaterThan(said.indexOf("wave"));
});

test("without one there is only the way to choose it", () => {
  expect(words(show(<MacroActionPreview action={{}} onOpen={() => undefined} />))).toBe("Choose what it does");
});
