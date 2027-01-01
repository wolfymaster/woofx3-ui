import { afterAll, expect, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { ALERT_HISTORY_ROUTE, alertHistoryPath } from "@/lib/alert-editor-route";
import AlertHistoryPage from "./alert-history";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The clock behind "2 minutes ago" keeps time with the browser's window.
const windowBefore = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", {
  configurable: true,
  writable: true,
  value: { setInterval, clearInterval },
});
afterAll(() => {
  if (windowBefore) {
    Object.defineProperty(globalThis, "window", windowBefore);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

const RUNS = [{ engineRunId: "r1", status: "completed", startedAt: 0 }];

test("goes back to an alert and its runs with what the builder was opened from", () => {
  const gateway = { workflows: { useRuns: () => RUNS } } as unknown as EngineGateway;
  const { hook } = memoryLocation({ path: alertHistoryPath("w1") });
  let page: ReactTestRenderer | undefined;
  act(() => {
    page = create(
      <Router hook={hook} searchHook={() => "from=acme%3Amug%3Ablue"}>
        <EngineGatewayProvider gateway={gateway}>
          <Route path={ALERT_HISTORY_ROUTE} component={AlertHistoryPage} />
        </EngineGatewayProvider>
      </Router>
    );
  });
  const links = page?.root.findAll((node) => node.type === "a").map((node) => node.props.href);
  act(() => page?.unmount());
  expect(links).toEqual([
    "/stream/alert-builder/w1?from=acme%3Amug%3Ablue",
    "/stream/alert-builder/w1/history/r1?from=acme%3Amug%3Ablue",
  ]);
});
