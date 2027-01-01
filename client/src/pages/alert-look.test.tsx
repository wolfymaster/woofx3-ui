import { afterAll, expect, mock, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { ALERT_LOOK_ROUTE, alertLookPath } from "@/lib/alert-editor-route";
import { type Draft, type DraftStorage, draftKey, keepDraft, readDraft } from "@/lib/builder/draft-store";
import { createAppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";
import type { WorkflowTree } from "@/lib/workflow-tree";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface EditorProps {
  tree: WorkflowTree;
  problem: string | null;
  onDone: (tree: WorkflowTree) => void;
  onCancel: () => void;
}
const shown: { editor: EditorProps | null; storage: DraftStorage | null } = { editor: null, storage: null };

// bun's mock.module is process-wide: the real modules go back in afterAll.
const real = {
  editor: { ...(await import("@/components/builder/alert-look-editor")) },
  storage: { ...(await import("@/lib/twitch-scope-banner")) },
};
mock.module("@/components/builder/alert-look-editor", () => ({
  AlertLookEditor: (props: EditorProps) => {
    shown.editor = props;
    return "editor";
  },
}));
mock.module("@/lib/twitch-scope-banner", () => ({ ...real.storage, sessionStorageOrNull: () => shown.storage }));
afterAll(() => {
  mock.module("@/components/builder/alert-look-editor", () => real.editor);
  mock.module("@/lib/twitch-scope-banner", () => real.storage);
});
const { default: AlertLookPage } = await import("./alert-look");

const step = { type: "action" as const, id: "show", action: "show", ref: "show", parameters: {} };
const tree: WorkflowTree = {
  trigger: { type: "trigger", id: "trigger", event: "acme.arrives", ref: "arrives", conditions: [] },
  steps: [step],
};
const draft: Draft = { tree, cursor: { at: "next" }, revision: 3, isAway: true };
const KEY = draftKey("one", "w1");

function memory(): DraftStorage {
  const held = new Map<string, string>();
  return {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, value),
    removeItem: (key) => void held.delete(key),
  };
}

function open(storage: DraftStorage | null, search = "", alertId: string | null = "w1") {
  shown.editor = null;
  shown.storage = storage;
  const location = memoryLocation({ path: alertLookPath(alertId, "show", "look"), record: true });
  const engine = {
    moduleResources: { useKinds: () => KINDS },
    workflows: { useCatalog: () => CATALOG },
  } satisfies { workflows: Partial<EngineGateway["workflows"]> };
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(
      <LoggerProvider logger={createAppLogger([])}>
        <Router hook={location.hook} searchHook={() => search}>
          <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
            <EngineScopeProvider scope={{ instanceId: "one" } as EngineScope}>
              <Route path={ALERT_LOOK_ROUTE} component={AlertLookPage} />
            </EngineScopeProvider>
          </EngineGatewayProvider>
        </Router>
      </LoggerProvider>
    );
  });
  return location.history;
}

// The same every time, as from a live read.
const KINDS: never[] = [];
const CATALOG = { triggers: [], actions: [] };

test("hands the result back through the unsaved copy, at the step it was for", () => {
  const storage = memory();
  keepDraft(storage, KEY, draft);
  const visited = open(storage);
  const changed = { ...tree, steps: [{ ...step, parameters: { look: { widgets: {} } } }] };
  act(() => shown.editor?.onDone(changed));
  expect(readDraft(storage, KEY)).toEqual({ ...draft, tree: changed, cursor: { at: "next", nodeId: "show" } });
  expect(visited).toEqual(["/stream/alert-builder/w1"]);
});

test("cancelling leaves the unsaved copy alone", () => {
  const storage = memory();
  keepDraft(storage, KEY, draft);
  const visited = open(storage);
  act(() => shown.editor?.onCancel());
  expect(readDraft(storage, KEY)).toEqual(draft);
  expect(visited).toEqual(["/stream/alert-builder/w1"]);
});

test("stays open when the browser has no room for the result", () => {
  const storage = memory();
  keepDraft(storage, KEY, draft);
  storage.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  const visited = open(storage);
  act(() => shown.editor?.onDone(tree));
  expect(shown.editor?.problem).toContain("no room");
  expect(visited).toEqual([alertLookPath("w1", "show", "look")]);
});

test.each([
  ["nothing kept", memory()],
  ["no storage", null],
])("leads to the builder with %s", (_, storage) => {
  expect(open(storage)).toEqual(["/stream/alert-builder/w1"]);
  expect(shown.editor).toBeNull();
});

test("opened from another page, it changes that page's unsaved copy and keeps the way back", () => {
  const storage = memory();
  keepDraft(storage, draftKey("one", null, "acme:mug:blue", "emptied"), draft);
  const visited = open(storage, "from=acme%3Amug%3Ablue&with=emptied", null);
  act(() => shown.editor?.onDone(tree));
  expect(readDraft(storage, draftKey("one", null, "acme:mug:blue", "emptied"))?.cursor).toEqual({
    at: "next",
    nodeId: "show",
  });
  expect(visited).toEqual(["/stream/alert-builder?from=acme%3Amug%3Ablue&with=emptied"]);
});
