import { afterAll, describe, expect, mock, test } from "bun:test";
import { type ReactNode, useState } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, Workflow, WorkflowSaveOutcome } from "@/engine/types";
import { builderCatalog } from "@/lib/builder/catalog";
import { type DraftStorage, draftKey, keepDraft } from "@/lib/builder/draft-store";
import type { StoredAlert } from "@/lib/builder/save";
import { actionRow, triggerRow } from "@/lib/builder/test-rows";
import { createAppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";
import { treeToDefinition, type WorkflowTree } from "@/lib/workflow-tree";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Dialogs and tabs reach for the page itself, which these tests don't have. bun's mock.module is
// process-wide, so the real modules go back in afterAll.
const real = { ...(await import("@/components/ui/alert-dialog")) };
const Plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
mock.module("@/components/ui/alert-dialog", () => ({
  ...real,
  AlertDialog: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div>{children}</div> : null),
  AlertDialogContent: Plain,
  AlertDialogTitle: ({ children }: { children: ReactNode }) => <h1>{children}</h1>,
  AlertDialogDescription: Plain,
  AlertDialogCancel: Plain,
  AlertDialogAction: ({ onClick, ...props }: { onClick: (event: { preventDefault: () => void }) => void }) => (
    <button type="button" {...props} onClick={() => onClick({ preventDefault: () => undefined })} />
  ),
}));
const realTabs = { ...(await import("@/components/ui/tabs")) };
mock.module("@/components/ui/tabs", () => ({
  Tabs: Plain,
  TabsList: Plain,
  TabsTrigger: Plain,
  TabsContent: Plain,
}));
/** A switch sets a hidden checkbox, for which it reaches for the browser's own class. */
class HTMLInputElement {
  set checked(_: boolean) {}
}
const windowBefore = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", {
  configurable: true,
  writable: true,
  value: {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    clearTimeout,
    setTimeout,
    HTMLInputElement,
  },
});
afterAll(() => {
  mock.module("@/components/ui/alert-dialog", () => real);
  mock.module("@/components/ui/tabs", () => realTabs);
  if (windowBefore) {
    Object.defineProperty(globalThis, "window", windowBefore);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});
const { AlertBuilder } = await import("./alert-builder");
type OpenedFrom = import("./alert-builder").OpenedFrom;

const catalog = builderCatalog({
  triggers: [triggerRow("arrives", { sentence: "someone arrives" })],
  actions: [
    actionRow("wave", { sentence: "wave" }),
    actionRow("bow", { sentence: "bow" }),
    actionRow("show", {
      sentence: "show {look}",
      configFields: [{ id: "look", label: "Look", type: "layout", required: true }],
    }),
  ],
});
const doing = (...actions: string[]): WorkflowTree => ({
  trigger: { type: "trigger", id: "trigger", event: "acme.arrives", ref: "arrives", conditions: [] },
  steps: actions.map((action) => ({ type: "action", id: action, action, ref: action, parameters: {} })),
});
// The same ones each time, as the engine's own hooks give them.
const NONE: never[] = [];
const refresh = () => Promise.resolve({ count: 0 });
const noInfo = () => Promise.resolve(null);
const NODE = {
  focus: () => undefined,
  dispatchEvent: () => true,
  closest: () => null,
  querySelector: () => null,
  parentElement: null,
};

function memory(): DraftStorage & { held: Map<string, string> } {
  const held = new Map<string, string>();
  return {
    held,
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, value),
    removeItem: (key) => void held.delete(key),
  };
}

interface Setup {
  opened?: StoredAlert | null;
  isOn?: boolean;
  /** Every alert the engine has. */
  workflows?: Workflow[];
  /** Unsaved changes from before. */
  unsaved?: WorkflowTree;
  openedFrom?: OpenedFrom;
  /** What the unsaved changes began with. */
  beganWith?: string;
  update?: (id: string, definition: unknown, revision?: number) => Promise<WorkflowSaveOutcome>;
}

function show({
  opened = null,
  isOn = false,
  workflows = NONE,
  unsaved,
  openedFrom,
  beganWith = "arrives",
  update,
}: Setup) {
  const calls: unknown[][] = [];
  const storage = memory();
  const key = draftKey("one", opened?.engineWorkflowId ?? null, openedFrom?.id);
  if (unsaved) {
    keepDraft(storage, key, {
      tree: unsaved,
      cursor: { at: "next" },
      revision: opened?.revision,
      beganWith,
    });
  }
  const engine = {
    session: { useCapabilities: () => [] },
    workflows: {
      useWorkflow: () => null,
      useWorkflows: () => workflows,
      useCreateRequest: () => (definition: unknown) => {
        calls.push(["create", definition]);
        return Promise.resolve({ engineWorkflowId: "w1" });
      },
      useUpdateRequest: () => (id: string, definition: unknown, revision?: number) => {
        calls.push(["update", id, revision]);
        return update
          ? update(id, definition, revision)
          : Promise.resolve({ conflict: false as const, engineWorkflowId: id, revision: (revision ?? 0) + 1 });
      },
      useRemoveRequest: () => (id: string) => {
        calls.push(["delete", id]);
        return Promise.resolve({ deleted: true as const });
      },
      useSetEnabledRequest: () => (id: string, isEnabled: boolean) => {
        calls.push(["enable", id, isEnabled]);
        return Promise.resolve({ isEnabled });
      },
    },
    requests: {
      useCorrelated: () => ({
        correlationKey: null,
        start: () => undefined,
        clear: () => undefined,
        event: null,
        failure: null,
      }),
    },
    moduleResources: { useInstances: () => [], useKindInstances: () => [], useKind: () => null },
    scenes: { useScenes: () => [], useAlertWidgetNames: () => [] },
    commands: { useCommands: () => [] },
    status: { useEngineInfoRequest: () => noInfo },
    modules: { useInstalled: () => NONE },
    alertLibrary: { useAlerts: () => NONE, useRefreshRequest: () => refresh },
  } satisfies { [Group in keyof EngineGateway]?: Partial<EngineGateway[Group]> };
  const location = memoryLocation({ path: "/stream/alert-builder", record: true });
  let revise: (revision: number) => void = () => undefined;
  function Page() {
    const [savedRevision, setSavedRevision] = useState(opened?.revision);
    revise = setSavedRevision;
    return (
      <AlertBuilder
        instanceId="one"
        catalog={catalog}
        opened={opened}
        isOn={isOn}
        savedRevision={savedRevision}
        storage={storage}
        openedFrom={openedFrom}
        onCreated={(id) => calls.push(["created", id])}
      />
    );
  }
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(
      <LoggerProvider logger={createAppLogger([])}>
        <Router hook={location.hook}>
          <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
            <EngineScopeProvider scope={{ instanceId: "one" } as EngineScope}>
              <Page />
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
  return {
    page: renderer,
    calls,
    held: storage.held,
    key,
    visited: location.history,
    /** The engine tells the page a revision. */
    tell: (revision: number) => act(() => revise(revision)),
  };
}

const words = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : words(child))).join("");
const all = (page: ReactTestRenderer, id: string) =>
  page.root.findAll((node) => typeof node.type === "string" && node.props["data-testid"] === id);
const said = (page: ReactTestRenderer) => all(page, "builder-sentence").map(words)[0];
const canPress = (page: ReactTestRenderer, id: string) => all(page, id).some((button) => !button.props.disabled);
async function press(page: ReactTestRenderer, id: string) {
  if (!canPress(page, id)) {
    throw new Error(`"${id}" can't be pressed`);
  }
  await act(async () => all(page, id)[0].props.onClick());
}
const saved = (tree = doing("wave")): StoredAlert => ({ engineWorkflowId: "w1", name: "Wave", tree, revision: 3 });
const kinds = (calls: unknown[][]) => calls.map(([kind]) => kind);

const kept = (id: string, action: string, more: Partial<Workflow> = {}): Workflow => ({
  engineWorkflowId: id,
  isEnabled: true,
  groupIds: [],
  createdAt: 0,
  updatedAt: 0,
  definition: treeToDefinition(doing(action)),
  ...more,
});

describe("what else starts at the same moment", () => {
  const added = kept("added", "bow", { projectionKey: "acme:workflow:bow" });

  test("a new alert says at once that there is one already, and what that does", () => {
    const { page, held } = show({ unsaved: doing(), workflows: [kept("w9", "wave"), added] });
    expect(words(all(page, "builder-joins")[0])).toContain("When someone arrives, wave.");
    expect(words(all(page, "builder-joins")[0])).toContain("Add to that one");
    expect(all(page, "builder-open-joins")[0].props.href).toBe("/stream/alert-builder/w9");
    expect(words(all(page, "builder-beside")[0])).toContain("Also runs, from your apps");
    expect(all(page, "alert-open-added")).toHaveLength(1);
    expect(held.size).toBe(1);
    act(() => all(page, "builder-open-joins")[0].props.onClick({ preventDefault: () => undefined, button: 0 }));
    expect(held.size).toBe(0);
  });

  test("with steps in it, it says the two become one", () => {
    const { page } = show({ unsaved: doing("bow"), workflows: [kept("w9", "wave")] });
    expect(words(all(page, "builder-joins")[0])).toContain("puts them together");
    expect(words(all(page, "builder-joins")[0])).toContain("Open that one");
  });

  test("two that are on and stay apart are only shown side by side", () => {
    const { page } = show({ opened: saved(), isOn: true, workflows: [kept("w1", "wave"), kept("w9", "bow")] });
    expect(all(page, "builder-joins")).toEqual([]);
    expect(words(all(page, "builder-beside")[0])).toContain("Also yours");
  });

  test("nothing is said when nothing else does", () => {
    const { page } = show({ opened: saved(), isOn: true, workflows: [kept("w1", "wave")] });
    expect(all(page, "builder-joins")).toEqual([]);
    expect(all(page, "builder-beside")).toEqual([]);
  });
});

describe("a new alert", () => {
  test("is saved and turned on in one press", async () => {
    const { page, calls, held, visited } = show({ unsaved: doing("wave") });
    await press(page, "builder-turn-on");
    expect(kinds(calls)).toEqual(["create", "created", "enable"]);
    expect(calls[0][1]).toMatchObject({ name: "When someone arrives, wave." });
    expect(visited.at(-1)).toBe("/stream/alerts");
    expect(held.size).toBe(0);
  });

  test("can be saved and kept off", async () => {
    const { page, calls, visited } = show({ unsaved: doing("wave") });
    await press(page, "builder-save");
    expect(kinds(calls)).toEqual(["create", "created"]);
    expect(visited.at(-1)).toBe("/stream/alert-builder/w1");
    expect(all(page, "builder-status").map(words)).toEqual(["All changes saved"]);
  });

  test("offers no saving before it does something", () => {
    const { page } = show({ unsaved: doing() });
    expect(all(page, "builder-save")).toHaveLength(0);
    expect(all(page, "builder-turn-on")).toHaveLength(0);
  });
});

describe("opened from another page", () => {
  const mug: OpenedFrom = {
    id: "acme:mug:blue",
    returnTo: { path: "/stream/mugs/blue", label: "Blue mug" },
    beginning: { trigger: { ref: "arrives", settings: {} } },
  };

  test("begins with what was chosen there, and leaving at once goes back without asking", async () => {
    const { page, held, visited } = show({ openedFrom: mug });
    expect(said(page)).toContain("When someone arrives");
    expect(words(all(page, "builder-leave")[0])).toBe("Blue mug");
    expect(held.size).toBe(0);
    await press(page, "builder-leave");
    expect(visited.at(-1)).toBe("/stream/mugs/blue");
  });

  test("keeps its way back in the address once it is saved", async () => {
    const { page, visited } = show({ openedFrom: mug, unsaved: doing("wave") });
    await press(page, "builder-save");
    expect(visited.at(-1)).toBe("/stream/alert-builder/w1?from=acme%3Amug%3Ablue");
  });

  test("keeps its way back when it goes on in the alert that is there already", () => {
    const { page } = show({ openedFrom: mug, workflows: [kept("w9", "bow")] });
    expect(all(page, "builder-open-joins")[0].props.href).toBe("/stream/alert-builder/w9?from=acme%3Amug%3Ablue");
  });

  test("keeps its way back through the history", () => {
    const { page } = show({ openedFrom: mug, opened: saved() });
    const [history] = page.root.findAll((node) => node.type === "a" && String(node.props.href).includes("/history"));
    expect(history.props.href).toBe("/stream/alert-builder/w1/history?from=acme%3Amug%3Ablue");
  });

  test("what was just chosen opens, instead of unsaved work that began with something else", () => {
    const older = show({ openedFrom: mug, unsaved: doing("wave"), beganWith: "leaves" });
    expect(said(older.page)).not.toContain("wave");
    // Back from the alert editor, whose address doesn't say what it began with.
    const back = show({ openedFrom: { ...mug, beginning: undefined }, unsaved: doing("wave"), beganWith: "leaves" });
    expect(said(back.page)).toContain("wave");
  });

  test("starting over begins with the same thing again", async () => {
    const { page } = show({ openedFrom: mug, unsaved: doing("wave") });
    await press(page, "builder-start-over");
    expect(said(page)).toContain("When someone arrives");
    expect(said(page)).not.toContain("wave");
  });
});

describe("a saved alert", () => {
  test("that is on is only saved when asked, and stays on", async () => {
    const { page, calls, held } = show({ opened: saved(), isOn: true, unsaved: doing("wave", "bow") });
    expect(calls).toEqual([]);
    expect(all(page, "builder-turn-on")).toHaveLength(0);
    await press(page, "builder-save");
    expect(calls).toEqual([["update", "w1", 3]]);
    expect(held.size).toBe(0);
    expect(canPress(page, "builder-save")).toBe(false);
  });

  test("can't be saved half made while it is on", () => {
    const { page } = show({ opened: saved(), isOn: true, unsaved: doing() });
    expect(all(page, "builder-status").map(words)).toEqual(["Can't save yet. Answer the question first."]);
    expect(canPress(page, "builder-save")).toBe(false);
  });

  test("keeps changes in the tab until they are saved or dropped", async () => {
    const { page, held, key } = show({ opened: saved(), unsaved: doing("bow") });
    expect(said(page)).toBe("When someone arrives, bow.");
    expect([...held.keys()]).toEqual([key]);
    await press(page, "builder-start-over");
    expect(said(page)).toBe("When someone arrives, wave.");
    expect(held.size).toBe(0);
  });

  test("asks before leaving with changes", async () => {
    const { page, held, visited } = show({ opened: saved(), unsaved: doing("bow") });
    await press(page, "builder-leave");
    expect(visited).toHaveLength(1);
    await press(page, "builder-discard");
    expect(visited.at(-1)).toBe("/stream/alerts");
    expect(held.size).toBe(0);
  });

  test("is only deleted after a yes, and its unsaved changes go with it", async () => {
    const { page, calls, held, visited } = show({ opened: saved(), unsaved: doing("bow") });
    await press(page, "alert-delete-w1");
    expect(calls).toEqual([]);
    await press(page, "alert-delete-confirm");
    expect(calls).toEqual([["delete", "w1"]]);
    expect(visited.at(-1)).toBe("/stream/alerts");
    expect(held.size).toBe(0);
  });

  test("shows why it was refused, at the stop it is about, and keeps the work", async () => {
    const update = () => Promise.reject(new Error("tasks[1].parameters: no such place"));
    const { page, held } = show({ opened: saved(), unsaved: doing("wave", "bow"), update });
    await press(page, "builder-save");
    expect(all(page, "builder-problem").map(words)).toEqual(["This can't be saved: no such place"]);
    expect(words(page.root.findByType("h2"))).toBe("What do you want to change?");
    expect(said(page)).toBe("When someone arrives, wave, then bow.");
    expect(held.size).toBe(1);
  });
});

describe("an alert someone else saved meanwhile", () => {
  const theirs = { ...treeToDefinition(doing("bow")), id: "w1", name: "Theirs" };
  const meanwhile = (_id: string, _definition: unknown, revision?: number) =>
    Promise.resolve<WorkflowSaveOutcome>(
      revision === 8
        ? { conflict: false, engineWorkflowId: "w1", revision: 9 }
        : { conflict: true, definition: theirs, revision: 8 }
    );

  test("is not replaced until that is chosen", async () => {
    const { page, calls } = show({ opened: saved(), unsaved: doing("wave", "bow"), update: meanwhile });
    await press(page, "builder-save");
    expect(said(page)).toBe("When someone arrives, wave, then bow.");
    await press(page, "conflict-mine");
    expect(calls).toEqual([
      ["update", "w1", 3],
      ["update", "w1", 8],
    ]);
    expect(all(page, "builder-status").map(words)).toEqual(["All changes saved"]);
  });

  test("is not replaced when this page never heard its first revision from a save", async () => {
    const { page, calls, tell } = show({ opened: { ...saved(), revision: undefined }, unsaved: doing("bow") });
    tell(5);
    tell(6);
    await press(page, "builder-save");
    expect(calls).toEqual([["update", "w1", 5]]);
  });

  test("can be taken over instead", async () => {
    const { page, held } = show({ opened: saved(), unsaved: doing("wave", "bow"), update: meanwhile });
    await press(page, "builder-save");
    await press(page, "conflict-theirs");
    expect(said(page)).toBe("When someone arrives, bow.");
    expect(held.size).toBe(0);
  });
});

describe("the alert editor", () => {
  test("is opened on a kept copy, and coming back is no surprise", async () => {
    const { page, held, key, visited } = show({ opened: saved(), unsaved: doing("show") });
    expect(all(page, "builder-start-over")).toHaveLength(1);
    await press(page, "answer-look");
    expect(visited.at(-1)).toBe("/stream/alert-look/show/look/w1");
    const kept = JSON.parse(held.get(key) ?? "null");
    expect(kept).toMatchObject({ isAway: true, revision: 3, tree: { steps: [{ id: "show" }] } });
  });

  test("is not needed when a ready-made design will do", async () => {
    const { page } = show({ opened: saved(), unsaved: doing("show") });
    await act(async () => undefined);
    const [design] = page.root.findAll(
      (node) => node.type === "button" && String(node.props["data-testid"]).startsWith("design-")
    );
    await act(async () => design.props.onClick());
    expect(all(page, "answer-other-look")).toHaveLength(1);
    await press(page, "answer-keep-look");
    expect(canPress(page, "builder-save")).toBe(true);
  });
});
