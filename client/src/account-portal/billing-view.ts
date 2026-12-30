import type { BillingRefusalCode } from "@convex/lib/billingClient";
import type { MyOrganization, OrgSubscription } from "@convex/organizations";
import { ConvexError } from "convex/values";

/**
 * What Plan & billing shows for an organization:
 * - no_subscription_needed: it has no hosted engine, so nothing is billed
 * - no_plan: a hosted engine but no subscription yet
 * - exempt: complimentary, with nothing to buy or manage
 * - provider_managed: a provider subscription that is still running; changes go through its portal
 * - choose_plan: trialing, ended, or never paid, so the owner picks a plan to check out
 */
export type BillingView =
  | { kind: "no_subscription_needed" }
  | { kind: "no_plan" }
  | { kind: "exempt"; subscription: OrgSubscription }
  | { kind: "provider_managed"; subscription: OrgSubscription }
  | { kind: "choose_plan"; subscription: OrgSubscription };

export function billingView(organization: Pick<MyOrganization, "engines" | "subscription">): BillingView {
  if (!organization.engines.some((engine) => engine.hosting === "managed")) {
    return { kind: "no_subscription_needed" };
  }
  const { subscription } = organization;
  if (subscription === null) {
    return { kind: "no_plan" };
  }
  if (subscription.state === "exempt") {
    return { kind: "exempt", subscription };
  }
  if (
    subscription.hasProviderSubscription &&
    subscription.state !== "suspended" &&
    subscription.state !== "payment_lapsed"
  ) {
    return { kind: "provider_managed", subscription };
  }
  return { kind: "choose_plan", subscription };
}

/**
 * What the page does about a refused checkout: a live but failing
 * subscription needs a new payment method; an operator's suspension
 * only support can lift, so nothing opens. Null for any other failure.
 */
export type CheckoutRefusalAction = "update_payment_method" | "contact_support";

const REFUSAL_ACTIONS: Partial<Record<BillingRefusalCode, CheckoutRefusalAction>> = {
  subscription_exists: "update_payment_method",
  suspended_by_operator: "contact_support",
};

/** The code a billing action refused with, or null for any other failure. */
export function billingErrorCode(error: unknown): string | null {
  if (!(error instanceof ConvexError)) {
    return null;
  }
  const data: unknown = error.data;
  if (typeof data !== "object" || data === null || !("code" in data) || typeof data.code !== "string") {
    return null;
  }
  return data.code;
}

export function checkoutRefusalAction(error: unknown): CheckoutRefusalAction | null {
  const code = billingErrorCode(error);
  return code === null ? null : (REFUSAL_ACTIONS[code as BillingRefusalCode] ?? null);
}
