import type { BillingInterval, SubscriptionState } from "@convex/lib/organization";
import type { OrgSubscription } from "@convex/organizations";
import { formatDay, planName } from "@/billing/format";

const STATE_LABELS: Record<SubscriptionState, string> = {
  trialing: "Trial",
  payment_processing: "Payment processing",
  active: "Active",
  past_due: "Payment needed",
  payment_lapsed: "Plan ended",
  suspended: "Paused",
  exempt: "Free",
};

const INTERVAL_LABELS: Record<BillingInterval, string> = { month: "monthly", year: "yearly" };

/** "Basic, monthly"; just the plan before a provider subscription sets the interval; "No plan" when none applies. */
export function planLabel(subscription: OrgSubscription, names: Readonly<Record<string, string>>): string {
  if (subscription.plan === null) {
    return "No plan";
  }
  const name = planName(names, subscription.plan);
  return subscription.interval === null ? name : `${name}, ${INTERVAL_LABELS[subscription.interval]}`;
}

/** "Trial, ends 4 Dec 2026". */
export function stateLabel(subscription: OrgSubscription): string {
  const label = STATE_LABELS[subscription.state];
  switch (subscription.state) {
    case "trialing":
      return subscription.nextBillingAt === null ? label : `${label}, ends ${formatDay(subscription.nextBillingAt)}`;
    case "past_due":
    case "payment_lapsed":
      return subscription.graceEndsAt === null ? label : `${label} by ${formatDay(subscription.graceEndsAt)}`;
    case "exempt":
      return subscription.exemptUntil === null ? label : `${label} until ${formatDay(subscription.exemptUntil)}`;
    case "active":
    case "suspended":
    case "payment_processing":
      return label;
  }
}

/** The warning a state calls for, or null when none does. */
export function subscriptionNotice(subscription: OrgSubscription): string | null {
  switch (subscription.state) {
    case "trialing":
      return subscription.nextBillingAt === null
        ? null
        : `Your trial ends ${formatDay(subscription.nextBillingAt)}. Add a payment method to keep woofx3 running.`;
    case "past_due":
      return subscription.graceEndsAt === null
        ? "Payment failed. Update your payment method or woofx3 will pause."
        : `Payment failed. Update your payment method by ${formatDay(subscription.graceEndsAt)} or woofx3 will pause.`;
    case "payment_processing":
      return "Your bank payment is processing and can take a few business days. Nothing to do: we will email you when it clears.";
    case "payment_lapsed":
      return subscription.graceEndsAt === null
        ? "Your plan ended because payment could not be collected. Choose a plan to keep woofx3 running."
        : `Your plan ended because payment could not be collected. Choose a plan by ${formatDay(subscription.graceEndsAt)} or woofx3 will pause.`;
    case "suspended":
      return subscription.spinDownAt === null
        ? "Your subscription ended. woofx3 is paused."
        : `Your subscription ended. woofx3 pauses on ${formatDay(subscription.spinDownAt)}.`;
    case "active":
    case "exempt":
      return null;
  }
}

/**
 * "Basic, free until 31 Dec 2027. After that, your woofx3 sleeps until you choose a plan." for an organization
 * exempt until a date; null for any other, an open-ended exemption included. Only the organization's own pages show
 * it: a complimentary plan is never offered to anyone.
 */
export function exemptionText(subscription: OrgSubscription, names: Readonly<Record<string, string>>): string | null {
  if (subscription.state !== "exempt" || subscription.exemptUntil === null || subscription.plan === null) {
    return null;
  }
  return `${planName(names, subscription.plan)}, free until ${formatDay(subscription.exemptUntil)}. After that, your woofx3 sleeps until you choose a plan.`;
}
