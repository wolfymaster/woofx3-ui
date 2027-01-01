import { afterAll, beforeAll, expect, test } from "bun:test";
import { useState } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { actionRow } from "@/lib/builder/test-rows";
import type { MacroActionStep } from "@/lib/macro-pad";
import { MacroActionBuilder } from "./macro-action-builder";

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
const size = {
  id: "size",
  label: "Size",
  type: "select",
  required: true,
  options: ["big", "small"].map((value) => ({ value, label: value })),
};
const CATALOG = {
  triggers: [],
  actions: [
    actionRow("wave", { sentence: "wave" }),
    actionRow("jump", { sentence: "jump {size}", configFields: [size] }),
  ],
};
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
  workflows: { useCatalog: () => CATALOG },
  moduleResources: {
    useKinds: () => NONE,
    useInstances: () => NONE,
    useKindInstances: () => NONE,
    useKind: () => null,
  },
  scenes: { useScenes: () => NONE, useAlertWidgetNames: () => NONE },
  commands: { useCommands: () => NONE },
} satisfies { [Group in keyof EngineGateway]?: Partial<EngineGateway[Group]> };

function show(stored: MacroActionStep | null) {
  const made: MacroActionStep[] = [];
  let open: (step: MacroActionStep | null) => void = () => undefined;
  function Editor() {
    const [step, setStep] = useState(stored);
    open = setStep;
    return (
      <MacroActionBuilder
        value={step}
        onChange={(next) => {
          made.push(next);
          setStep(next);
        }}
        sentence="what it does"
      />
    );
  }
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
        <EngineScopeProvider scope={{ instanceId: null } as EngineScope}>
          <Editor />
        </EngineScopeProvider>
      </EngineGatewayProvider>,
      { createNodeMock: () => NODE }
    );
  });
  if (!page) {
    throw new Error("nothing rendered");
  }
  const { root } = page;
  const buttons = (id: string) =>
    root.findAll((node) => node.type === "button" && String(node.props["data-testid"]).startsWith(id));
  return {
    root,
    made,
    open: (step: MacroActionStep | null) => act(() => open(step)),
    press: (id: string) => {
      const [button] = buttons(id);
      if (!button) {
        throw new Error(`"${id}" isn't there`);
      }
      act(() => button.props.onClick());
    },
  };
}
const words = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : words(child))).join("");

/** Opens the only category and the only app, which is where everything here is listed. */
function openAll(press: (id: string) => void) {
  press("answer-");
  press("answer-");
}

test("one action is chosen, and nothing can be added to it", () => {
  const { root, made, press } = show(null);
  expect(words(root)).toContain("What should happen?");
  openAll(press);
  press("answer-wave");
  expect(made).toEqual([{ action: "wave", ref: "wave", parameters: {} }]);
  expect(words(root)).toContain("what it does");
  expect(root.findAllByProps({ "data-testid": "macro-action-question" })).toEqual([]);
  expect(words(root)).not.toMatch(/then|only if|wait/i);
});

test("a saved one is swapped for another, which asks for what it needs", () => {
  const { root, made, press } = show({ action: "wave", ref: "wave", parameters: {} });
  press("button-change-action");
  openAll(press);
  press("answer-jump");
  expect(made.at(-1)).toMatchObject({ action: "jump" });
  expect(root.findAllByProps({ "data-testid": "macro-action-question" })).not.toEqual([]);
  // Going back brings the first one back, so the button never holds a half made swap.
  press("macro-action-back");
  expect(made.at(-1)).toMatchObject({ action: "wave" });
});

test("another button's action takes its place when the editor is opened for that", () => {
  const { root, open } = show({ action: "wave", ref: "wave", parameters: {} });
  open(null);
  expect(words(root)).toContain("What should happen?");
  open({ action: "jump", ref: "jump", parameters: { size: "big" } });
  expect(words(root)).toContain("what it does");
  expect(words(root)).toContain("big");
});

test("one saved half set up can still be swapped", () => {
  const { root, made, press } = show({ action: "jump", ref: "jump", parameters: {} });
  expect(root.findAllByProps({ "data-testid": "macro-action-question" })).not.toEqual([]);
  press("button-change-action");
  openAll(press);
  press("answer-wave");
  expect(made.at(-1)).toMatchObject({ action: "wave" });
});

test("one whose app is gone says so, and can be swapped", () => {
  const { root, press } = show({ action: "gone", ref: "gone", parameters: {} });
  expect(words(root)).toContain("isn't available any more");
  press("button-change-action");
  expect(words(root)).toContain("What should happen?");
});
