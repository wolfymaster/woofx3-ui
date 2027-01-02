import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ApiKeySummary, CreateApiKeyRequest } from "@woofx3/api/api-keys";
import type { DecidePairingRequest, DecidePairingResponse, PendingPairing } from "@woofx3/api/pairing";
import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ConfirmDialog } from "@/billing/confirm-dialog";
import { EngineGatewayProvider } from "@/engine/context";
import type { ApiKeysGateway, EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, InstanceId } from "@/engine/types";
import { DEFAULT_SCOPES } from "@/lib/engine-scopes";
import { createAppLogger, type LogEntry } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Radix's dialog and checkbox need a DOM, which the test renderer lacks. These keep what the
// card relies on: a closed dialog renders no content, and a checkbox has a value and a handler.
// bun's mock.module is process-wide, so the real modules go back in afterAll.
const dialogModule = { ...(await import("@/components/ui/dialog")) };
const checkboxModule = { ...(await import("@/components/ui/checkbox")) };
mock.module("@/components/ui/dialog", () => ({
  ...dialogModule,
  Dialog: ({ open, onOpenChange, children }: DialogStubProps) => (
    <div data-testid="dialog-root" data-open={open} data-change={onOpenChange}>
      {(children as ReactNode[]).slice(0, open ? undefined : 1)}
    </div>
  ),
  DialogTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
mock.module("@/components/ui/checkbox", () => ({ Checkbox: () => null }));
afterAll(() => {
  mock.module("@/components/ui/dialog", () => dialogModule);
  mock.module("@/components/ui/checkbox", () => checkboxModule);
});

interface DialogStubProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

const { ApiKeysSection } = await import("./api-keys-section");
const { Checkbox } = await import("@/components/ui/checkbox");

const SECRET = "wx3_the-key-itself";
const DECK: ApiKeySummary = {
  clientId: "k-1",
  name: "Deck",
  scopes: ["stream:read", "stream:control", "data:read", "files:read", "logs:read", "tea:brew"],
  createdAt: "2026-12-30T10:00:00.000Z",
  lastUsedAt: null,
};
const DEVICE: PendingPairing = {
  kind: "device",
  pairingId: "p-1",
  description: "Terminal on laptop",
  scopes: ["stream:read", "clients:admin"],
  startedAt: "2026-12-31T10:00:00.000Z",
  expiresAt: "2026-12-31T10:10:00.000Z",
  status: "pending",
};

let keys: ApiKeySummary[] | Error;
let pairing: PendingPairing;
let decideAnswer: DecidePairingResponse;
let createGate: Promise<void>;
let created: CreateApiKeyRequest[];
let revoked: string[];
let decided: DecidePairingRequest[];
let logged: LogEntry[];

// One object, so each request keeps its identity across renders as a gateway's does.
const requests = {
  list: async () => {
    if (keys instanceof Error) {
      throw keys;
    }
    return keys;
  },
  create: async (request: CreateApiKeyRequest) => {
    created.push(request);
    await createGate;
    return { clientId: "k-2", ...request, createdAt: "2026-12-31T10:00:00.000Z", apiKey: SECRET };
  },
  revoke: async (clientId: string) => {
    revoked.push(clientId);
    keys = [];
    return { revoked: true };
  },
  lookup: async (userCode: string) =>
    userCode === "bcdf-2345" ? { ok: true as const, pairing } : { ok: false as const, code: "not_found" as const },
  decide: async (request: DecidePairingRequest) => {
    decided.push(request);
    return decideAnswer;
  },
};
const apiKeys: ApiKeysGateway = {
  useListRequest: () => requests.list,
  useCreateRequest: () => requests.create,
  useRevokeRequest: () => requests.revoke,
  useLookupSignInRequest: () => requests.lookup,
  useDecideSignInRequest: () => requests.decide,
};

beforeEach(() => {
  keys = [];
  pairing = DEVICE;
  decideAnswer = { ok: true };
  createGate = Promise.resolve();
  created = [];
  revoked = [];
  decided = [];
  logged = [];
});

function tree(capabilities: string[] | undefined, instanceId = "instance-1") {
  const gateway = { apiKeys, session: { useCapabilities: () => capabilities } } as unknown as EngineGateway;
  const id = instanceId as InstanceId;
  const scope: EngineScope = { instanceId: id, optimisticInstanceId: id, isInstanceLoading: false };
  return (
    <LoggerProvider logger={createAppLogger([(entry) => logged.push(entry)])}>
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={scope}>
          <ApiKeysSection />
        </EngineScopeProvider>
      </EngineGatewayProvider>
    </LoggerProvider>
  );
}

const BOTH = ["clients.apiKeys", "clients.deviceLogin"];

/** Null: the engine has not answered yet. */
async function render(capabilities: string[] | null = BOTH): Promise<ReactTestRenderer> {
  let renderer: ReactTestRenderer | undefined;
  await act(async () => {
    renderer = create(tree(capabilities ?? undefined));
  });
  if (renderer === undefined) {
    throw new Error("render: the renderer was not created");
  }
  return renderer;
}

const text = (view: ReactTestRenderer) => JSON.stringify(view.toJSON());
/** The host element carrying a test id; its component wrappers carry it too. */
const byId = (view: ReactTestRenderer, id: string) =>
  view.root.find((node) => typeof node.type === "string" && node.props["data-testid"] === id);
const has = (view: ReactTestRenderer, id: string) => view.root.findAllByProps({ "data-testid": id }).length > 0;
const click = (view: ReactTestRenderer, id: string) => act(async () => byId(view, id).props.onClick());
const type = (view: ReactTestRenderer, id: string, value: string) =>
  act(async () => byId(view, id).props.onChange({ target: { value } }));
const submit = (view: ReactTestRenderer, index = 0) =>
  act(async () => view.root.findAllByType("form")[index]?.props.onSubmit({ preventDefault: () => undefined }));

/** The create dialog is opened through its own handler: the stub has no trigger behaviour. */
const setDialog = (view: ReactTestRenderer, open: boolean) =>
  act(async () => byId(view, "dialog-root").props["data-change"](open));

describe("what the engine supports", () => {
  test("waits for the answer, and says so when the engine has no API keys", async () => {
    expect(text(await render(null))).not.toContain("button-create-api-key");
    const view = await render(["clients.deviceLogin"]);
    expect(text(view)).toContain("API keys aren't available yet");
    expect(has(view, "approve-sign-in")).toBe(false);
  });

  test("the code form needs device login", async () => {
    expect(has(await render(["clients.apiKeys"]), "approve-sign-in")).toBe(false);
    expect(has(await render(), "approve-sign-in")).toBe(true);
  });
});

describe("the list", () => {
  test("says when there are no keys", async () => {
    expect(text(await render())).toContain("No API keys yet");
  });

  test("offers a retry when it cannot load", async () => {
    keys = new Error("unreachable");
    const view = await render();
    expect(text(view)).toContain("Couldn't load your API keys.");
    expect(text(view)).toContain("Retry");
  });

  test("shows a key, folds its long scope list, and says it was never used", async () => {
    keys = [DECK];
    const view = await render();
    expect(text(view)).toContain("Last used: Never");
    expect(text(view)).toContain("Stream: change");
    expect(text(view)).not.toContain("tea:brew");
    await click(view, "button-toggle-scopes");
    expect(text(view)).toContain("tea:brew");
  });

  test("revokes only once confirmed, naming the key, and reads the list again", async () => {
    keys = [DECK];
    const view = await render();
    const confirm = view.root.findByType(ConfirmDialog).props;
    expect(confirm.title).toBe("Revoke Deck?");
    expect(revoked).toEqual([]);
    await act(async () => confirm.onConfirm());
    expect(revoked).toEqual(["k-1"]);
    expect(text(view)).toContain("No API keys yet");
  });
});

describe("creating a key", () => {
  test("starts with the read scopes, shows the key once, and drops it on close", async () => {
    const view = await render();
    await setDialog(view, true);
    const boxes = view.root.findAllByType(Checkbox);
    expect(boxes.filter((box) => box.props.checked).map((box) => box.props.id)).toEqual(
      DEFAULT_SCOPES.map((scope) => `api-key-scope-${scope}`)
    );
    expect(byId(view, "button-submit-api-key").props.disabled).toBe(true);

    await type(view, "input-api-key-name", "  Deck  ");
    await submit(view);
    expect(created).toEqual([{ name: "Deck", scopes: [...DEFAULT_SCOPES] }]);
    expect(text(view)).toContain(SECRET);
    expect(text(view)).toContain("Copy it now. It won't be shown again.");

    await click(view, "button-api-key-done");
    expect(text(view)).not.toContain(SECRET);
    await setDialog(view, true);
    expect(text(view)).not.toContain(SECRET);
    expect(JSON.stringify(logged)).not.toContain(SECRET);
  });

  test("warns about the scope that gives everything", async () => {
    const view = await render();
    await setDialog(view, true);
    expect(has(view, "full-access-warning")).toBe(false);
    const admin = view.root.findAllByType(Checkbox).find((box) => box.props.id === "api-key-scope-clients:admin");
    await act(async () => admin?.props.onCheckedChange(true));
    expect(has(view, "full-access-warning")).toBe(true);
  });

  test("cannot be closed while the key is being made", async () => {
    let finish = () => {};
    createGate = new Promise((resolve) => {
      finish = resolve;
    });
    const view = await render();
    await setDialog(view, true);
    await type(view, "input-api-key-name", "Deck");
    await submit(view);
    await setDialog(view, false);
    await act(async () => finish());
    expect(text(view)).toContain(SECRET);
  });

  test("another engine's page never shows the key", async () => {
    const view = await render();
    await setDialog(view, true);
    await type(view, "input-api-key-name", "Deck");
    await submit(view);
    await act(async () => view.update(tree(BOTH, "instance-2")));
    expect(text(view)).not.toContain(SECRET);
  });
});

describe("approving a sign-in code", () => {
  async function find(view: ReactTestRenderer, code = "bcdf-2345") {
    await type(view, "input-sign-in-code", code);
    await submit(view);
  }

  test("shows what a program asks for, warns about full access, and approves it", async () => {
    const view = await render();
    await find(view);
    expect(text(view)).toContain("Terminal on laptop");
    expect(text(view)).toContain("see status, sessions, events and who is in chat");
    expect(has(view, "full-access-warning")).toBe(true);
    await click(view, "button-approve-sign-in");
    expect(decided).toEqual([{ pairingId: "p-1", decision: "approve" }]);
    expect(has(view, "sign-in-decided")).toBe(true);
  });

  test("shows a website's address and that it gets everything", async () => {
    const { kind: _kind, scopes: _scopes, ...rest } = DEVICE;
    pairing = { ...rest, origin: "https://app.example" };
    const view = await render();
    await find(view);
    expect(text(view)).toContain("https://app.example");
    expect(text(view)).toContain("full access");
    await click(view, "button-deny-sign-in");
    expect(decided).toEqual([{ pairingId: "p-1", decision: "deny" }]);
  });

  test("approving a website warns that it cannot be withdrawn here, and promises no key", async () => {
    const { kind: _kind, scopes: _scopes, ...rest } = DEVICE;
    pairing = { ...rest, kind: "browser", origin: "https://app.example" };
    const view = await render();
    await find(view);
    expect(text(view)).toContain("take that access back from this page");
    await click(view, "button-approve-sign-in");
    expect(text(view)).toContain("The website connects by itself");
    expect(text(view)).not.toContain("see its key");
  });

  test("a code nothing waits for says so", async () => {
    const view = await render();
    await find(view, "zzzz-2345");
    expect(text(view)).toContain("No sign-in is waiting with that code.");
  });

  test("a sign-in someone already approved is not offered again", async () => {
    pairing = { ...DEVICE, status: "approved" };
    const view = await render();
    await find(view);
    expect(text(view)).toContain("already approved or denied");
    expect(has(view, "sign-in-review")).toBe(false);
  });

  const refusals: Array<{ answer: DecidePairingResponse; says: string; canStillDeny: boolean }> = [
    { answer: { ok: false, code: "expired" }, says: "expired", canStillDeny: false },
    { answer: { ok: false, code: "already_decided" }, says: "already approved or denied", canStillDeny: false },
    {
      answer: { ok: false, code: "scope_not_held", missingScopes: ["stream:control"] },
      says: "Stream: change",
      canStillDeny: true,
    },
  ];
  for (const { answer, says, canStillDeny } of refusals) {
    test(`an approval refused with ${answer.ok ? "" : answer.code} explains itself`, async () => {
      decideAnswer = answer;
      const view = await render();
      await find(view);
      await click(view, "button-approve-sign-in");
      expect(text(view)).toContain(says);
      expect(has(view, "button-deny-sign-in")).toBe(canStillDeny);
    });
  }
});
