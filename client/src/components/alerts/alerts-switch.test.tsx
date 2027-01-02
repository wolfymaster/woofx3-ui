import { afterAll, describe, expect, mock, test } from "bun:test";
import { type ComponentType, Suspense } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// stylegate:ignore ANY-LAY-005 reason="the mocked query reads what each test sets"
let flags: Record<string, boolean> | undefined;

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = {
  convex: { ...(await import("convex/react")) },
  instance: { ...(await import("@/hooks/use-instance")) },
  alerts: { ...(await import("@/pages/alerts")) },
  newAlerts: { ...(await import("@/pages/new-alerts")) },
  builder: { ...(await import("@/pages/alert-builder")) },
  look: { ...(await import("@/pages/alert-look")) },
  command: { ...(await import("@/pages/command-editor")) },
  macroAction: { ...(await import("@/pages/macro-action")) },
  resourceKind: { ...(await import("@/pages/resource-kind")) },
  workflows: { ...(await import("@/pages/workflows")) },
  run: { ...(await import("@/pages/workflow-run")) },
  alertRun: { ...(await import("@/pages/alert-run")) },
  wouter: { ...(await import("wouter")) },
};

mock.module("convex/react", () => ({ ...real.convex, useQuery: () => flags }));
mock.module("@/hooks/use-instance", () => ({
  ...real.instance,
  useInstance: () => ({ optimisticInstanceId: "instance-1" }),
}));
mock.module("@/pages/alerts", () => ({ default: () => "current page" }));
mock.module("@/pages/new-alerts", () => ({ default: () => "new page" }));
mock.module("@/pages/alert-builder", () => ({ default: () => "builder" }));
mock.module("@/pages/alert-look", () => ({ default: () => "alert editor" }));
mock.module("@/pages/command-editor", () => ({
  default: ({ hasNewAlerts }: { hasNewAlerts?: boolean }) => (hasNewAlerts ? "command in the builder" : "command page"),
}));
mock.module("@/pages/macro-action", () => ({ default: () => "button in the builder" }));
mock.module("@/pages/resource-kind", () => ({
  default: ({ hasNewAlerts }: { hasNewAlerts?: boolean }) => (hasNewAlerts ? "alert rows" : "trigger editors"),
}));
mock.module("@/pages/workflows", () => ({ default: () => "workflows page" }));
mock.module("@/pages/workflow-run", () => ({ default: () => "run page" }));
mock.module("@/pages/alert-run", () => ({ default: () => "trace page" }));
mock.module("wouter", () => ({ ...real.wouter, Redirect: ({ to }: { to: string }) => `sent to ${to}` }));

afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/hooks/use-instance", () => real.instance);
  mock.module("@/pages/alerts", () => real.alerts);
  mock.module("@/pages/new-alerts", () => real.newAlerts);
  mock.module("@/pages/alert-builder", () => real.builder);
  mock.module("@/pages/alert-look", () => real.look);
  mock.module("@/pages/command-editor", () => real.command);
  mock.module("@/pages/macro-action", () => real.macroAction);
  mock.module("@/pages/resource-kind", () => real.resourceKind);
  mock.module("@/pages/workflows", () => real.workflows);
  mock.module("@/pages/workflow-run", () => real.run);
  mock.module("@/pages/alert-run", () => real.alertRun);
  mock.module("wouter", () => real.wouter);
});

const {
  AlertBuilderSwitch,
  AlertLookSwitch,
  AlertRunSwitch,
  AlertsSwitch,
  CommandEditorSwitch,
  MacroActionSwitch,
  ResourceKindSwitch,
  WorkflowRunSwitch,
  WorkflowsSwitch,
} = await import("@/components/alerts/alerts-switch");

function ui(Page: ComponentType) {
  return (
    <Suspense fallback="chunk">
      <Page />
    </Suspense>
  );
}

async function show(
  answer: typeof flags,
  renderer?: ReactTestRenderer,
  Page: ComponentType = AlertsSwitch
): Promise<ReactTestRenderer> {
  flags = answer;
  let next = renderer;
  await act(async () => {
    if (next) {
      next.update(ui(Page));
    } else {
      next = create(ui(Page));
    }
  });
  if (!next) {
    throw new Error("nothing rendered");
  }
  return next;
}

const text = (renderer: ReactTestRenderer) => JSON.stringify(renderer.toJSON());

describe("AlertsSwitch", () => {
  test("shows today's page when the flag is off or was never created", async () => {
    expect(text(await show({ "alerts.newBuilder": false }))).toBe('"current page"');
    expect(text(await show({}))).toBe('"current page"');
  });

  test("shows neither page until the flag is known", async () => {
    const shown = text(await show(undefined));
    expect(shown).toContain("animate-spin");
    expect(shown).not.toContain('page"');
  });

  test("follows an operator's change without a reload, both ways", async () => {
    const renderer = await show({ "alerts.newBuilder": true });
    expect(text(renderer)).toBe('"new page"');
    await show({ "alerts.newBuilder": false }, renderer);
    expect(text(renderer)).toBe('"current page"');
  });
});

describe("AlertBuilderSwitch", () => {
  test("opens the builder only with the flag, and otherwise leads to the Alerts page", async () => {
    expect(text(await show({ "alerts.newBuilder": true }, undefined, AlertBuilderSwitch))).toBe('"builder"');
    expect(text(await show({}, undefined, AlertBuilderSwitch))).toBe('"sent to /stream/alerts"');
    expect(text(await show(undefined, undefined, AlertBuilderSwitch))).toContain("animate-spin");
  });
});

test("the alert editor the builder opens needs the flag too", async () => {
  expect(text(await show({ "alerts.newBuilder": true }, undefined, AlertLookSwitch))).toBe('"alert editor"');
  expect(text(await show({}, undefined, AlertLookSwitch))).toBe('"sent to /stream/alerts"');
});

test("a macro pad button's action is made there only with the flag", async () => {
  expect(text(await show({ "alerts.newBuilder": true }, undefined, MacroActionSwitch))).toBe('"button in the builder"');
  expect(text(await show({}, undefined, MacroActionSwitch))).toBe('"sent to /stream/alerts"');
});

test("a command's steps are made in the builder only with the flag", async () => {
  expect(text(await show({ "alerts.newBuilder": true }, undefined, CommandEditorSwitch))).toBe(
    '"command in the builder"'
  );
  expect(text(await show({}, undefined, CommandEditorSwitch))).toBe('"command page"');
  expect(text(await show(undefined, undefined, CommandEditorSwitch))).toContain("animate-spin");
});

test("a resource page shows alerts as rows only with the flag", async () => {
  const mugs = () => <ResourceKindSwitch moduleName="acme" kind="mug" />;
  expect(text(await show({ "alerts.newBuilder": true }, undefined, mugs))).toBe('"alert rows"');
  expect(text(await show({}, undefined, mugs))).toBe('"trigger editors"');
  expect(text(await show(undefined, undefined, mugs))).toContain("animate-spin");
});

describe("WorkflowsSwitch", () => {
  const { Route, Router } = real.wouter;
  const at = (path: string, search = "") => {
    const { hook } = memoryLocation({ path });
    return () => (
      <Router hook={hook} searchHook={() => search}>
        <Route path="/stream/workflows/:id?/:edit?" component={WorkflowsSwitch} />
      </Router>
    );
  };
  const on = { "alerts.newBuilder": true };

  test.each([
    ["/stream/workflows", '"sent to /stream/alerts"'],
    ["/stream/workflows/new", '"sent to /stream/alert-builder"'],
    ["/stream/workflows/w1", '"sent to /stream/alert-builder/w1"'],
    ["/stream/workflows/w1/edit", '"sent to /stream/alert-builder/w1"'],
  ])("%s leads to the new screens with the flag, and nowhere without it", async (path, sent) => {
    expect(text(await show(on, undefined, at(path)))).toBe(sent);
    expect(text(await show({}, undefined, at(path)))).toBe('"workflows page"');
  });

  test("past runs open on the alert's own line", async () => {
    expect(text(await show(on, undefined, at("/stream/workflows/w1", "tab=runs")))).toBe(
      '"sent to /stream/alert-builder/w1/history"'
    );
    const { hook } = memoryLocation({ path: "/stream/workflows/w1/runs/r%2F1" });
    const run = () => (
      <Router hook={hook}>
        <Route path="/stream/workflows/:id/runs/:engineRunId" component={WorkflowRunSwitch} />
      </Router>
    );
    expect(text(await show(on, undefined, run))).toBe('"sent to /stream/alert-builder/w1/history/r%2F1"');
    expect(text(await show({}, undefined, run))).toBe('"run page"');
  });
});

test("a run opens on its alert's line, or as a trace when it was not an alert's", async () => {
  const { Route, Router } = real.wouter;
  const { hook } = memoryLocation({ path: "/stream/alert-run/r1" });
  const ofAlert = (isAlert: boolean) => {
    const gateway = {
      workflows: {
        useRun: (id: string | null) => (id === null ? undefined : { run: { workflowId: "w1" }, steps: [], alerts: [] }),
        useWorkflow: (id: string | null) => (id !== null && isAlert ? { engineWorkflowId: id } : null),
      },
    } as unknown as EngineGateway;
    return () => (
      <EngineGatewayProvider gateway={gateway}>
        <Router hook={hook}>
          <Route path="/stream/alert-run/:engineRunId" component={AlertRunSwitch} />
        </Router>
      </EngineGatewayProvider>
    );
  };
  const on = { "alerts.newBuilder": true };
  expect(text(await show(on, undefined, ofAlert(true)))).toBe('"sent to /stream/alert-builder/w1/history/r1"');
  expect(text(await show(on, undefined, ofAlert(false)))).toBe('"trace page"');
  expect(text(await show({}, undefined, ofAlert(true)))).toBe('"trace page"');
});
