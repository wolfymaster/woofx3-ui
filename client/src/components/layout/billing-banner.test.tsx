import { beforeEach, describe, expect, mock, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const trialEnding = { kind: "trial_ending", dateIso: "2026-12-20T00:00:00.000Z", canManageBilling: true };
let queryResult: unknown;
let clock = 0;

mock.module("convex/react", () => ({ useQuery: () => queryResult }));
mock.module("@/hooks/use-instance", () => ({ useInstance: () => ({ optimisticInstanceId: "instance-1" }) }));
mock.module("@/hooks/use-minute-clock", () => ({ useMinuteClock: () => clock }));
mock.module("@/lib/feature-source", () => ({ useBillingUi: () => ({ visible: true }) }));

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
