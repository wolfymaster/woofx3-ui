import { afterAll, expect, mock, test } from "bun:test";
import { useState } from "react";
import { act, create, type ReactTestRenderer, type TestRendererOptions } from "react-test-renderer";
import { Route, Router, useLocation } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { ALERT_BUILDER_ROUTE, alertBuilderPath, newAlertAboutPath } from "@/lib/alert-editor-route";
import { triggerRow } from "@/lib/builder/test-rows";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// bun's mock.module is process-wide, so the real module goes back in afterAll.
const real = { ...(await import("@/components/builder/alert-builder")) };
type OpenedFrom = import("@/components/builder/alert-builder").OpenedFrom;
let opened = 0;
let given: OpenedFrom | undefined;
/** Stands in for the builder: it counts how often it is opened, and saves a new alert as "w1". */
function Builder({ onCreated, openedFrom }: { onCreated: (id: string) => void; openedFrom?: OpenedFrom }) {
  given = openedFrom;
  const [, navigate] = useLocation();
  const [visit] = useState(() => {
    opened += 1;
    return opened;
  });
  const save = async () => {
    await Promise.resolve();
    onCreated("w1");
    navigate(alertBuilderPath("w1"), { replace: true });
  };
  return (
    <button type="button" onClick={save}>
      {visit}
    </button>
  );
}
mock.module("@/components/builder/alert-builder", () => ({ AlertBuilder: Builder }));
afterAll(() => {
  mock.module("@/components/builder/alert-builder", () => real);
});
const { default: AlertBuilderPage } = await import("./alert-builder");

// The same every time, as from a live read.
const KINDS: never[] = [];
const CATALOG = { triggers: [], actions: [] };

function show(path: string, engine: object, instances: object[] | undefined = KINDS) {
  const gateway = {
    moduleResources: { useKinds: () => KINDS, useInstances: () => instances },
    ...engine,
  } as unknown as EngineGateway;
  const [address, search = ""] = path.split("?");
  const { hook, history } = memoryLocation({ path: address, record: true });
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <Router hook={hook} searchHook={() => search}>
        <EngineGatewayProvider gateway={gateway}>
          <EngineScopeProvider scope={{ instanceId: "one" } as EngineScope}>
            <Route path={ALERT_BUILDER_ROUTE} component={AlertBuilderPage} />
          </EngineScopeProvider>
        </EngineGatewayProvider>
      </Router>,
      // As in the app, where a new address is drawn before state set along with it.
      { unstable_isConcurrent: true } as TestRendererOptions
    );
  });
  if (!page) {
    throw new Error("nothing rendered");
  }
  return { page, history };
}

test("a new alert stays open as it was when saving gives it an address", async () => {
  const { page, history } = show(alertBuilderPath(null), {
    workflows: { useCatalog: () => CATALOG, useWorkflow: () => undefined },
  });
  await act(async () => page.root.findByType("button").props.onClick());
  expect(history.at(-1)).toBe(alertBuilderPath("w1"));
  expect(page.root.findByType("button").children).toEqual(["1"]);
});

test("opened from a made-up kind's page, it begins with what was chosen and goes back there", () => {
  const which = { id: "which", label: "Which", type: "resource_ref", resourceKind: "acme:mug" };
  const catalog = { triggers: [triggerRow("emptied", { configFields: [which] })], actions: [] };
  const mug = {
    canonicalId: "acme:mug:blue",
    moduleName: "acme",
    kind: "mug",
    resourceInstanceId: "blue",
    displayName: "Blue mug",
  };
  const engine = { workflows: { useCatalog: () => catalog, useWorkflow: () => undefined } };
  show(newAlertAboutPath(mug.canonicalId, "emptied"), engine, [mug]);
  expect(given).toEqual({
    id: mug.canonicalId,
    returnTo: { path: "/stream/resources/acme/mug/blue", label: "Blue mug" },
    beginning: { trigger: { ref: "emptied", settings: { which: mug.canonicalId } } },
  });
  // One deleted since has no page to go back to.
  show(newAlertAboutPath(mug.canonicalId, "emptied"), engine, []);
  expect(given).toBeUndefined();
});
