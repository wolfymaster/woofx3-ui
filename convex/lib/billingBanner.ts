import type { SubscriptionState } from "./organization";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The banner opens this many days before the trial ends. */
export const TRIAL_BANNER_DAYS = 7;

export type BannerKind = "trial_ending" | "payment_needed" | "payment_processing" | "payment_lapsed";

export interface BillingBanner {
  kind: BannerKind;
  /** When the trial ends, or when an unpaid or lapsed org is suspended. */
  dateIso: string;
}

/**
 * The billing banner a hosted engine shows: in the last days of a trial, while
 * a bank payment clears, and while past due or lapsed. Nothing otherwise,
 * including while exempt.
 */
export function billingBanner(
  subscription: { state: SubscriptionState; nextBillingAt: number | null; graceEndsAt: number | null } | null,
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
