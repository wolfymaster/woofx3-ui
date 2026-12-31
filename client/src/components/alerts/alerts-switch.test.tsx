import { afterAll, describe, expect, mock, test } from "bun:test";
import { type ComponentType, Suspense } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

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
mock.module("wouter", () => ({ ...real.wouter, Redirect: ({ to }: { to: string }) => `sent to ${to}` }));

afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/hooks/use-instance", () => real.instance);
  mock.module("@/pages/alerts", () => real.alerts);
  mock.module("@/pages/new-alerts", () => real.newAlerts);
  mock.module("@/pages/alert-builder", () => real.builder);
  mock.module("@/pages/alert-look", () => real.look);
  mock.module("wouter", () => real.wouter);
});

const { AlertBuilderSwitch, AlertLookSwitch, AlertsSwitch } = await import("@/components/alerts/alerts-switch");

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
