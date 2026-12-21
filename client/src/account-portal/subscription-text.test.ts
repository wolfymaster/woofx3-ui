import { describe, expect, test } from "bun:test";
import type { OrgSubscription } from "@convex/organizations";
import { stateLabel, subscriptionNotice } from "./subscription-text";

const DAY = Date.UTC(2026, 11, 20);

function subscription(overrides: Partial<OrgSubscription>): OrgSubscription {
  return {
    plan: "starter",
    interval: null,
    state: "trialing",
    stateReason: null,
    nextBillingAt: null,
    graceEndsAt: null,
    exemptUntil: null,
    spinDownAt: null,
    hasProviderSubscription: false,
    discount: null,
    ...overrides,
  };
}

describe("the states a bank payment and a provider ending add", () => {
  test("a bank payment clearing says so and asks for nothing", () => {
    const processing = subscription({ state: "payment_processing", nextBillingAt: DAY });
    expect(stateLabel(processing)).toBe("Payment processing");
    expect(subscriptionNotice(processing)).toContain("Nothing to do");
  });

  test("a lapsed plan names its date and asks for a plan", () => {
    const lapsed = subscription({ state: "payment_lapsed", graceEndsAt: DAY });
    expect(stateLabel(lapsed)).toStartWith("Plan ended by ");
    expect(subscriptionNotice(lapsed)).toContain("Choose a plan by ");
    expect(subscriptionNotice({ ...lapsed, graceEndsAt: null })).toContain("Choose a plan to keep");
  });
});
