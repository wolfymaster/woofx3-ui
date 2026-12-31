import type { BillingInterval, SubscriptionState } from "@convex/lib/organization";
import type { MyOrganization, OrgSubscription } from "@convex/organizations";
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

type Engines = MyOrganization["engines"];

function runsItsOwn(engines: Engines): boolean {
  return engines.some((engine) => engine.hosting === "external");
}

/**
 * The subscription an organization's pages speak of. Null once its plan is over and nothing hosted is left to pause:
 * a deleted engine is gone, and one whose first build failed never ran.
 */
function shownSubscription({
  subscription,
  engines,
}: Pick<MyOrganization, "subscription" | "engines">): OrgSubscription | null {
  const hosts = engines.some(
    ({ hosting, status, opens }) => hosting === "managed" && status !== "deleted" && (opens || status !== "failed")
  );
  return subscription?.state === "suspended" && !hosts ? null : subscription;
}

export interface BillingSubject {
  subscription: OrgSubscription | null;
  /** The engines the texts tell apart; none while the pages speak of woofx3 as one thing. */
  engines: Engines;
}

/** What an organization's pages say about its billing, with its self-hosted engines kept apart from the plan or not. */
export function billingSubject(
  organization: Pick<MyOrganization, "subscription" | "engines">,
  separate: boolean
): BillingSubject {
  return separate
    ? { subscription: shownSubscription(organization), engines: organization.engines }
    : { subscription: organization.subscription, engines: [] };
}

function suspendedText({ spinDownAt }: OrgSubscription, engines: Engines): string {
  const when = spinDownAt === null ? "is paused" : `pauses on ${formatDay(spinDownAt)}`;
  return runsItsOwn(engines) ? `Your hosted woofx3 ${when}. Self-hosted ones keep working.` : `woofx3 ${when}.`;
}

/**
 * The warning a state calls for, or null when none does. An organization that also runs its own woofx3 is told which
 * one is meant, because a plan never touches a self-hosted one.
 */
export function subscriptionNotice(subscription: OrgSubscription, engines: Engines): string | null {
  const covered = runsItsOwn(engines) ? "your hosted woofx3" : "woofx3";
  switch (subscription.state) {
    case "trialing":
      return subscription.nextBillingAt === null
        ? null
        : `Your trial ends ${formatDay(subscription.nextBillingAt)}. Add a payment method to keep ${covered} running.`;
    case "past_due":
      return subscription.graceEndsAt === null
        ? `Payment failed. Update your payment method or ${covered} will pause.`
        : `Payment failed. Update your payment method by ${formatDay(subscription.graceEndsAt)} or ${covered} will pause.`;
    case "payment_processing":
      return "Your bank payment is processing and can take a few business days. Nothing to do: we will email you when it clears.";
    case "payment_lapsed":
      return subscription.graceEndsAt === null
        ? `Your plan ended because payment could not be collected. Choose a plan to keep ${covered} running.`
        : `Your plan ended because payment could not be collected. Choose a plan by ${formatDay(subscription.graceEndsAt)} or ${covered} will pause.`;
    case "suspended":
      return `Your subscription ended. ${suspendedText(subscription, engines)}`;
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
export function exemptionText(
  subscription: OrgSubscription,
  names: Readonly<Record<string, string>>,
  engines: Engines
): string | null {
  if (subscription.state !== "exempt" || subscription.exemptUntil === null || subscription.plan === null) {
    return null;
  }
  const covered = runsItsOwn(engines) ? "your hosted woofx3" : "your woofx3";
  return `${planName(names, subscription.plan)}, free until ${formatDay(subscription.exemptUntil)}. After that, ${covered} sleeps until you choose a plan.`;
}
