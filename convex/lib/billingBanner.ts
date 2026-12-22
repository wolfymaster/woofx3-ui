import type { SubscriptionState } from "./organization";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The banner opens this many days before the trial ends. */
export const TRIAL_BANNER_DAYS = 7;

/** The banner opens this many days before a free plan's end date. */
export const EXEMPTION_BANNER_DAYS = 30;

export type BannerKind =
  | "trial_ending"
  | "payment_needed"
  | "payment_processing"
  | "payment_lapsed"
  | "exemption_ending";

export interface BillingBanner {
  kind: BannerKind;
  /** When the trial or free plan ends, or when an unpaid or lapsed org is suspended. */
  dateIso: string;
}

/**
 * The billing banner a hosted engine shows: in the last days of a trial or a
 * dated free plan, while a bank payment clears, and while past due or lapsed.
 * Nothing otherwise.
 */
export function billingBanner(
  subscription: {
    state: SubscriptionState;
    nextBillingAt: number | null;
    graceEndsAt: number | null;
    exemptUntil: number | null;
  } | null,
  now: number
): BillingBanner | null {
  if (subscription === null) {
    return null;
  }
  if (subscription.state === "trialing" && subscription.nextBillingAt !== null) {
    const opensAt = subscription.nextBillingAt - TRIAL_BANNER_DAYS * DAY_MS;
    return now >= opensAt
      ? { kind: "trial_ending", dateIso: new Date(subscription.nextBillingAt).toISOString() }
      : null;
  }
  if (subscription.state === "exempt" && subscription.exemptUntil !== null) {
    const opensAt = subscription.exemptUntil - EXEMPTION_BANNER_DAYS * DAY_MS;
    return now >= opensAt
      ? { kind: "exemption_ending", dateIso: new Date(subscription.exemptUntil).toISOString() }
      : null;
  }
  if (subscription.state === "payment_processing" && subscription.nextBillingAt !== null) {
    return { kind: "payment_processing", dateIso: new Date(subscription.nextBillingAt).toISOString() };
  }
  if (subscription.state === "past_due" && subscription.graceEndsAt !== null) {
    return { kind: "payment_needed", dateIso: new Date(subscription.graceEndsAt).toISOString() };
  }
  if (subscription.state === "payment_lapsed" && subscription.graceEndsAt !== null) {
    return { kind: "payment_lapsed", dateIso: new Date(subscription.graceEndsAt).toISOString() };
  }
  return null;
}
