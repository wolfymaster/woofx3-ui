import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const trialEnding = { kind: "trial_ending", dateIso: "2026-12-20T00:00:00.000Z", canManageBilling: true };
let queryResult: unknown;
let clock = 0;

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = {
  convex: { ...(await import("convex/react")) },
  instance: { ...(await import("@/hooks/use-instance")) },
  clock: { ...(await import("@/hooks/use-minute-clock")) },
  feature: { ...(await import("@/lib/feature-source")) },
};

mock.module("convex/react", () => ({ ...real.convex, useQuery: () => queryResult }));
mock.module("@/hooks/use-instance", () => ({
  ...real.instance,
  useInstance: () => ({ optimisticInstanceId: "instance-1" }),
}));
mock.module("@/hooks/use-minute-clock", () => ({ ...real.clock, useMinuteClock: () => clock }));
mock.module("@/lib/feature-source", () => ({ ...real.feature, useBillingUi: () => ({ visible: true }) }));

afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/hooks/use-instance", () => real.instance);
  mock.module("@/hooks/use-minute-clock", () => real.clock);
  mock.module("@/lib/feature-source", () => real.feature);
});

const { BillingBanner } = await import("@/components/layout/billing-banner");

function ui() {
  return (
    <Router hook={memoryLocation({ path: "/" }).hook}>
      <BillingBanner />
    </Router>
  );
}

describe("BillingBanner", () => {
  beforeEach(() => {
    queryResult = trialEnding;
    clock = 0;
  });

  test("keeps showing the last banner while a new minute's query is loading", async () => {
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(ui());
    });
    expect(JSON.stringify(renderer?.toJSON())).toContain("Your trial ends");

    // The clock ticks, the query re-subscribes and reads undefined until it answers.
    queryResult = undefined;
    clock = 60_000;
    await act(async () => {
      renderer?.update(ui());
    });
    expect(JSON.stringify(renderer?.toJSON())).toContain("Your trial ends");

    queryResult = null;
    await act(async () => {
      renderer?.update(ui());
    });
    expect(renderer?.toJSON()).toBeNull();
  });
});
