import { describe, expect, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import type { OrgEngine, OrgSubscription } from "@convex/organizations";
import { billingSubject, exemptionText, stateLabel, subscriptionNotice } from "./subscription-text";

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
    expect(subscriptionNotice(processing, [])).toContain("Nothing to do");
  });

  test("a lapsed plan names its date and asks for a plan", () => {
    const lapsed = subscription({ state: "payment_lapsed", graceEndsAt: DAY });
    expect(stateLabel(lapsed)).toStartWith("Plan ended by ");
    expect(subscriptionNotice(lapsed, [])).toContain("Choose a plan by ");
    expect(subscriptionNotice({ ...lapsed, graceEndsAt: null }, [])).toContain("Choose a plan to keep");
  });
});

function engine(overrides: Partial<OrgEngine>): OrgEngine {
  return {
    instanceId: "instance-1" as Id<"instances">,
    name: "Main",
    hosting: "managed",
    status: "stopped",
    canOpen: true,
    opens: true,
    lastEngineActivityAt: null,
    linkedChannel: null,
    linkNeedsReconnect: false,
    ...overrides,
  };
}

describe("a plan that is over", () => {
  const own = engine({ hosting: "external", status: null });
  const hosted = engine({});
  const neverBuilt = engine({ status: "failed", opens: false });
  const over = subscription({ plan: null, state: "suspended", stateReason: "no_payment_method" });

  test.each<[string, OrgEngine[], boolean]>([
    ["only self-hosted", [own], false],
    ["self-hosted and a hosted one that was never built", [own, neverBuilt], false],
    ["self-hosted and a hosted one that was deleted", [own, engine({ status: "deleted" })], false],
    ["both kinds", [own, hosted], true],
    ["only hosted", [hosted], true],
  ])("%s: shown is %p", (_name, engines, shown) => {
    const organization = { subscription: over, engines };
    expect(billingSubject(organization, true).subscription !== null).toBe(shown);
    expect(billingSubject(organization, false)).toEqual({ subscription: over, engines: [] });
  });

  test("a running plan is shown whatever the engines", () => {
    expect(billingSubject({ subscription: subscription({}), engines: [own] }, true).subscription).not.toBeNull();
  });

  test("says which woofx3 is paused only when there are both kinds", () => {
    expect(subscriptionNotice(over, [hosted])).toBe("Your subscription ended. woofx3 is paused.");
    expect(subscriptionNotice(over, [own, hosted])).toBe(
      "Your subscription ended. Your hosted woofx3 is paused. Self-hosted ones keep working."
    );
    expect(subscriptionNotice(subscription({ state: "past_due" }), [own, hosted])).toContain("your hosted woofx3 will");
    const exempt = subscription({ state: "exempt", exemptUntil: DAY });
    expect(exemptionText(exempt, { starter: "Starter" }, [hosted])).toContain("After that, your woofx3 sleeps");
    expect(exemptionText(exempt, { starter: "Starter" }, [own])).toContain("After that, your hosted woofx3 sleeps");
  });
});
