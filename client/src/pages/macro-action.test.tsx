import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, MacroId } from "@/engine/types";
import { actionRow } from "@/lib/builder/test-rows";
import { $macroDraft, MACRO_ACTION_PATH, type MacroDraft } from "@/lib/macro-action";
import type { MacroActionStep } from "@/lib/macro-pad";
import MacroActionPage from "./macro-action";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: {
      clearTimeout,
      setTimeout,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      location: { pathname: MACRO_ACTION_PATH, search: "" },
    },
  });
});
afterAll(() => {
  $macroDraft.set(null);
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

const draftOf = (actionStep?: MacroActionStep): MacroDraft => ({
  macroId: "one" as MacroId,
  input: { label: "Hype", color: "#22c55e", type: "run-action", config: { ...(actionStep && { actionStep }) } },
  typedLabel: "Hype",
  returnTo: "/?tab=main",
  instanceId: null,
});

function show(draft: MacroDraft | null) {
  $macroDraft.set(draft);
  const { hook, history } = memoryLocation({ path: MACRO_ACTION_PATH, record: true });
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <Router hook={hook}>
        <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
          <EngineScopeProvider scope={{ instanceId: null } as EngineScope}>
            <MacroActionPage />
          </EngineScopeProvider>
        </EngineGatewayProvider>
      </Router>,
      { createNodeMock: () => NODE }
    );
  });
  if (!page) {
    throw new Error("nothing rendered");
  }
  const { root } = page;
  const button = (id: string) => {
    const [found] = root.findAll((node) => node.type === "button" && String(node.props["data-testid"]).startsWith(id));
    if (!found) {
      throw new Error(`"${id}" isn't there`);
    }
    return found;
  };
  return {
    root,
    button,
    at: () => history.at(-1),
    close: () => act(() => page?.unmount()),
    press: (id: string) => act(() => button(id).props.onClick()),
  };
}
const words = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : words(child))).join("");

/** Opens the only category and the only app, which is where everything here is listed. */
function openAll(press: (id: string) => void) {
  press("answer-");
  press("answer-");
}

beforeEach(() => $macroDraft.set(null));

const WAVE = { action: "wave", ref: "wave", parameters: {} };
const made = () => $macroDraft.get()?.input.config.steps?.map(({ action }) => action);

test("a series made here goes back to the button, with the rest of it as it was", () => {
  const draft = draftOf();
  const { button, press, at } = show(draft);
  expect(button("button-save-macro-action").props.disabled).toBe(true);
  openAll(press);
  press("answer-wave");
  press("answer-more");
  openAll(press);
  press("answer-wave");
  press("button-save-macro-action");
  expect(at()).toBe("/?tab=main");
  expect(made()).toEqual(["wave", "wave"]);
  const { config, ...rest } = $macroDraft.get()?.input ?? {};
  expect(Object.keys(config ?? {})).toEqual(["steps"]);
  expect({ config: draft.input.config, ...rest }).toEqual(draft.input);
});

test("what was made is kept on the way back to an address with an encoded character", () => {
  const { press, close } = show({ ...draftOf(WAVE), returnTo: "/?tab=my tab" });
  press("button-save-macro-action");
  Object.assign(window.location, { pathname: "/", search: "?tab=my%20tab" });
  close();
  Object.assign(window.location, { pathname: MACRO_ACTION_PATH, search: "" });
  expect(made()).toEqual(["wave"]);
});

test("a button set up with one action can be given more", () => {
  const { press } = show(draftOf(WAVE));
  press("answer-more");
  openAll(press);
  press("answer-wave");
  press("button-save-macro-action");
  expect(made()).toEqual(["wave", "wave"]);
});

test("a calculation that can't work is refused, with the reason", () => {
  const { root, press } = show(draftOf({ ...WAVE, parameters: { text: "{random(1," } }));
  press("button-save-macro-action");
  expect(words(root.findByProps({ role: "alert" }))).not.toBe("");
  expect(made()).toBeUndefined();
});

test.each([
  ["/stream/alerts", "", null],
  ["/", "?tab=main", "kept"],
])("left for %s%s, the draft is %p", (pathname, search, outcome) => {
  const draft = draftOf(WAVE);
  const { close } = show(draft);
  Object.assign(window.location, { pathname, search });
  close();
  Object.assign(window.location, { pathname: MACRO_ACTION_PATH, search: "" });
  expect($macroDraft.get()).toBe(outcome === null ? null : draft);
});

test("leaving unchanged returns at once, with the draft as it was", () => {
  const draft = draftOf({ action: "wave", ref: "wave", parameters: {} });
  const { press, at } = show(draft);
  press("builder-leave");
  expect(at()).toBe("/?tab=main");
  expect($macroDraft.get()).toBe(draft);
});

test("pressing the start says what starts it, and how to be asked for something at each press", () => {
  const { root, press } = show(draftOf(WAVE));
  press("stop-trigger");
  expect(words(root)).toContain("{{name}}");
});

test("opened without a button to make it for, it goes to the dashboard", () => {
  expect(show(null).at()).toBe("/");
});
