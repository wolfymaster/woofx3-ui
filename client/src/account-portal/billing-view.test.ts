import { describe, expect, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import type { OrgEngine, OrgSubscription } from "@convex/organizations";
import { ConvexError } from "convex/values";
import {
  type BillingView,
  billingErrorCode,
  billingView,
  type CheckoutRefusalAction,
  checkoutRefusalAction,
} from "./billing-view";

function engine(hosting: OrgEngine["hosting"]): OrgEngine {
  return {
    instanceId: "i" as Id<"instances">,
    name: hosting,
    hosting,
    status: null,
    canOpen: true,
    lastEngineActivityAt: null,
    linkedChannel: null,
    linkNeedsReconnect: false,
  };
}

function subscription(overrides: Partial<OrgSubscription> = {}): OrgSubscription {
  return {
    plan: "starter",
    interval: null,
    state: "trialing",
    stateReason: null,
    nextBillingAt: 1,
    graceEndsAt: null,
    exemptUntil: null,
    spinDownAt: null,
    hasProviderSubscription: false,
    discount: null,
    ...overrides,
  };
}

const CASES: Array<[string, OrgEngine[], OrgSubscription | null, BillingView["kind"]]> = [
  ["only self-hosted engines need no subscription", [engine("external")], null, "no_subscription_needed"],
  [
    "self-hosted only, even with a leftover subscription",
    [engine("external")],
    subscription(),
    "no_subscription_needed",
  ],
  ["no engines at all", [], null, "no_subscription_needed"],
  ["a hosted engine without a subscription", [engine("managed")], null, "no_plan"],
  ["a trial chooses a plan", [engine("managed"), engine("external")], subscription(), "choose_plan"],
  ["exempt", [engine("managed")], subscription({ state: "exempt" }), "exempt"],
  [
    "a running provider subscription",
    [engine("managed")],
    subscription({ state: "past_due", hasProviderSubscription: true }),
    "provider_managed",
  ],
  [
    "a lapsed one chooses a plan again through checkout",
    [engine("managed")],
    subscription({ state: "payment_lapsed", hasProviderSubscription: true }),
    "choose_plan",
  ],
  ["a bank payment clearing", [engine("managed")], subscription({ state: "payment_processing" }), "choose_plan"],
  [
    "a suspended one reactivates through checkout",
    [engine("managed")],
    subscription({ state: "suspended", hasProviderSubscription: true }),
    "choose_plan",
  ],
];

describe("billingView", () => {
  for (const [name, engines, sub, kind] of CASES) {
    test(name, () => {
      expect(billingView({ engines, subscription: sub }).kind).toBe(kind);
    });
  }
});

describe("checkoutRefusalAction", () => {
  const CASES: Array<[string, unknown, CheckoutRefusalAction | null]> = [
    [
      "a live, failing subscription",
      new ConvexError({ code: "subscription_exists", message: "m" }),
      "update_payment_method",
    ],
    ["an operator's suspension", new ConvexError({ code: "suspended_by_operator", message: "m" }), "contact_support"],
    ["a subscription in good standing", new ConvexError({ code: "already_subscribed", message: "m" }), null],
    ["a provider failure", new ConvexError({ code: "provider_unavailable", message: "m" }), null],
    ["a string ConvexError", new ConvexError("subscription_exists"), null],
    ["a plain error", new Error("subscription_exists"), null],
  ];
  for (const [name, error, expected] of CASES) {
    test(name, () => {
      expect(checkoutRefusalAction(error)).toBe(expected);
    });
  }
});

describe("billingErrorCode", () => {
  test("reads the code of a coded refusal", () => {
    expect(billingErrorCode(new ConvexError({ code: "subscription_not_found", message: "m" }))).toBe(
      "subscription_not_found"
    );
  });

  test.each([[new Error("boom")], [new ConvexError("plain")], [new ConvexError({ message: "no code" })], [null]])(
    "is null for %p",
    (error) => {
      expect(billingErrorCode(error)).toBeNull();
    }
  );
});
