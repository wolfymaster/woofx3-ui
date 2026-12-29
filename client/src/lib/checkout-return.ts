import type { CheckoutState } from "@convex/lib/billingClient";

/**
 * How long the page waits for a paid checkout to be confirmed before it stops asking. A payment refused or abandoned
 * on another site comes back to the same address as a paid one, and its checkout simply stays open; `unpaidAfter`
 * asks leave the provider time to record a payment before that is taken as the answer.
 */
export const CHECKOUT_POLL = { intervalMs: 2_000, maxAttempts: 30, unpaidAfter: 5 } as const;

/** What the billing page's address says about a checkout the customer just left. */
export type CheckoutReturn =
  | { kind: "none" }
  | { kind: "cancelled" }
  | { kind: "done"; checkoutId: string | null; bought: CheckoutBought };

/** What a checkout that comes back to the Plans page was for. */
export type CheckoutBought = "plan" | "hours";

export function parseCheckoutReturn(search: string): CheckoutReturn {
  const params = new URLSearchParams(search);
  const outcome = params.get("checkout");
  if (outcome === "cancelled") {
    return { kind: "cancelled" };
  }
  if (outcome === "done") {
    const checkoutId = params.get("checkoutId");
    return {
      kind: "done",
      checkoutId: checkoutId === null || checkoutId === "" ? null : checkoutId,
      // Must match the hours pack's return address in woofx3/maintenance (prepareAwakePackCheckout).
      bought: params.get("bought") === "hours" ? "hours" : "plan",
    };
  }
  return { kind: "none" };
}

export type CheckoutPoll =
  | { phase: "polling"; attempts: number }
  | { phase: "complete" }
  | { phase: "expired" }
  | { phase: "unpaid" }
  | { phase: "timed_out" };

/** `reflected` is whether the org's own billing projection already shows the paid subscription. */
export type CheckoutPollEvent = { type: "answered"; state: CheckoutState; reflected: boolean } | { type: "failed" };

export const INITIAL_CHECKOUT_POLL: CheckoutPoll = { phase: "polling", attempts: 0 };

/**
 * Terminal phases stay put. A paid checkout only completes once the projection shows it; until then, like an
 * unanswered or unfinished ask, it counts toward the bound.
 */
export function nextCheckoutPoll(poll: CheckoutPoll, event: CheckoutPollEvent, maxAttempts: number): CheckoutPoll {
  if (poll.phase !== "polling") {
    return poll;
  }
  if (event.type === "answered" && event.state === "complete" && event.reflected) {
    return { phase: "complete" };
  }
  if (event.type === "answered" && event.state === "expired") {
    return { phase: "expired" };
  }
  const attempts = poll.attempts + 1;
  if (event.type === "answered" && event.state === "open" && attempts >= CHECKOUT_POLL.unpaidAfter) {
    return { phase: "unpaid" };
  }
  return attempts >= maxAttempts ? { phase: "timed_out" } : { phase: "polling", attempts };
}

export const CHECKOUT_POLL_TEXT: Record<CheckoutPoll["phase"], string> = {
  polling: "Finalizing your payment...",
  complete: "Payment received. Your plan is active.",
  expired: "That checkout expired before it was paid. Choose a plan to start again.",
  unpaid: "Your payment didn't go through, so nothing was charged. Choose a plan to try again.",
  timed_out: "Your payment is still processing. Your plan will update here once it is confirmed.",
};

export const HOURS_POLL_TEXT: Record<CheckoutPoll["phase"], string> = {
  polling: "Finalizing your payment...",
  complete: "Payment received. Your extra awake hours are ready to use.",
  expired: "That checkout expired before it was paid, so no hours were added.",
  unpaid: "Your payment didn't go through, so nothing was charged and no hours were added.",
  timed_out: "Your payment is still processing. Your extra hours will be added once it is confirmed.",
};

export const CHECKOUT_CANCELLED_TEXT = "Checkout canceled. Nothing was charged.";

/**
 * `search` without what a payment page added on its return (`checkout`,
 * `checkoutId`, `bought`, the marketplace's `purchase`), so a reload after the purchase
 * settled does not follow it again. Other parameters stay. Empty, or `?...`.
 */
export function withoutCheckoutReturn(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of ["checkout", "checkoutId", "bought", "purchase"]) {
    params.delete(key);
  }
  const rest = params.toString();
  return rest === "" ? "" : `?${rest}`;
}

/** Whether a purchase the page came back with has settled into a step a reload must not repeat. */
export function purchaseReturnSettled(step: string | undefined): boolean {
  return step === "licensed" || step === "installed";
}
