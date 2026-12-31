import { afterAll, expect, mock, test } from "bun:test";
import { useState } from "react";
import { act, create, type ReactTestRenderer, type TestRendererOptions } from "react-test-renderer";
import { Route, Router, useLocation } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { ALERT_BUILDER_ROUTE, alertBuilderPath } from "@/lib/alert-editor-route";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// bun's mock.module is process-wide, so the real module goes back in afterAll.
const real = { ...(await import("@/components/builder/alert-builder")) };
let opened = 0;
/** Stands in for the builder: it counts how often it is opened, and saves a new alert as "w1". */
function Builder({ onCreated }: { onCreated: (id: string) => void }) {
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

test("a new alert stays open as it was when saving gives it an address", async () => {
  const gateway = {
    moduleResources: { useKinds: () => KINDS },
    workflows: { useCatalog: () => CATALOG, useWorkflow: () => undefined },
  } as unknown as EngineGateway;
  const { hook, history } = memoryLocation({ path: alertBuilderPath(null), record: true });
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <Router hook={hook} searchHook={() => ""}>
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
  await act(async () => page?.root.findByType("button").props.onClick());
  expect(history.at(-1)).toBe(alertBuilderPath("w1"));
  expect(page?.root.findByType("button").children).toEqual(["1"]);
});
