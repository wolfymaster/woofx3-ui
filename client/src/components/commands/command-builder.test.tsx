import { afterAll, beforeAll, expect, test } from "bun:test";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { builderCatalog } from "@/lib/builder/catalog";
import { actionRow } from "@/lib/builder/test-rows";
import { commandFlow, commandSteps } from "@/lib/command-steps";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { CommandBuilder } from "./command-builder";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: { clearTimeout, setTimeout },
  });
});
afterAll(() => {
  if (before) {
    Object.defineProperty(globalThis, "window", before);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

const NODE = { focus: () => undefined, closest: () => null, querySelector: () => null, parentElement: null };
const NONE: never[] = [];
const engine = {
  requests: {
    useCorrelated: () => ({
      correlationKey: null,
      start: () => undefined,
      clear: () => undefined,
      event: null,
      failure: null,
    }),
  },
  moduleResources: { useInstances: () => NONE, useKindInstances: () => NONE, useKind: () => null },
  commands: { useCommands: () => NONE },
  scenes: { useScenes: () => NONE, useAlertWidgetNames: () => NONE },
} satisfies { [Group in keyof EngineGateway]?: Partial<EngineGateway[Group]> };
const catalog = builderCatalog({
  triggers: [],
  actions: [
    actionRow("wave", { sentence: "wave" }),
    actionRow("say", {
      sentence: "say {message}",
      configFields: [{ id: "message", label: "Message", type: "text", required: true }],
    }),
  ],
});

function show(actions: string[], more: Partial<Parameters<typeof CommandBuilder>[0]> = {}) {
  const flow = commandFlow(
    "hug",
    [],
    actions.map((action) => ({ action, parameters: {} }))
  );
  if (!flow.editable) {
    throw new Error(flow.reason);
  }
  const made: WorkflowTree[] = [];
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
        <EngineScopeProvider scope={{ instanceId: null } as EngineScope}>
          <CommandBuilder
            catalog={catalog}
            isNew={false}
            tree={flow.tree}
            storedSteps={flow.tree.steps}
            input="hug"
            settings="the command's settings"
            problem={null}
            changed
            canRetry={false}
            saving={false}
            onSteps={(tree) => made.push(tree)}
            onSave={() => undefined}
            onLeave={() => undefined}
            {...more}
          />
        </EngineScopeProvider>
      </EngineGatewayProvider>,
      { createNodeMock: () => NODE }
    );
  });
  if (!page) {
    throw new Error("nothing rendered");
  }
  return { page, made };
}
const words = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : words(child))).join("");
const canSave = (page: ReactTestRenderer) =>
  page.root.find((node) => node.type === "button" && node.props["data-testid"] === "button-save-command").props
    .disabled === false;

test("a new command opens on its own settings, and can't start with anything else", () => {
  const { page } = show([], { isNew: true });
  expect(words(page.root)).toContain("someone types !hug");
  expect(words(page.root)).toContain("the command's settings");
  expect(words(page.root)).not.toContain("Start with something else");
});

test("a step picked here goes out with the command's other steps", () => {
  const { page, made } = show([]);
  // The only category, the only app, then its first action.
  for (const _ of ["category", "app", "action"]) {
    const [first] = page.root.findAll(
      (node) => node.type === "button" && String(node.props["data-testid"]).startsWith("answer-")
    );
    act(() => first.props.onClick());
  }
  expect(commandSteps(made[0])).toMatchObject([{ action: "wave" }]);
});

test.each([
  ["without steps", [], {}, true],
  ["finished", ["wave"], {}, true],
  ["with a setting still open, when only the command changed", ["say"], {}, true],
  ["unchanged", ["wave"], { changed: false }, false],
  ["unchanged, when its steps couldn't be set up", ["wave"], { changed: false, canRetry: true }, true],
])("saving one %s", (_, actions, more, expected) => {
  expect(canSave(show(actions, more).page)).toBe(expected);
});

test("a step left half answered in an unsaved copy can't be saved when that is opened again", () => {
  expect(canSave(show(["say"], { storedSteps: [] }).page)).toBe(false);
});

test("a step left half answered here can't be saved", () => {
  const { page } = show([]);
  const press = (id: string) =>
    act(() =>
      page.root
        .findAll((node) => node.type === "button" && String(node.props["data-testid"]).startsWith(id))[0]
        .props.onClick()
    );
  press("answer-");
  press("answer-");
  press("answer-say");
  expect(canSave(page)).toBe(false);
});
