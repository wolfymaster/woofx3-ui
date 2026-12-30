import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action, internalAction, internalQuery } from "./_generated/server";
import { type ActionLimitName, spendActionLimit } from "./lib/actionRateLimits";
import {
  type AppliedDiscount,
  type BillingClient,
  type BillingError,
  type BillingPurchase,
  type BillingResult,
  type BillingSettings,
  billingClientFromEnv,
  type CheckoutState,
  checkoutIdempotencyKey,
  type Invoice,
  marketplaceCheckoutIdempotencyKey,
  type PlanChangeOutcome,
  type PlanChangePreview,
  type ScheduledPlanChange,
} from "./lib/billingClient";
import { billingIntervalValidator, planTierValidator } from "./lib/organization";
import { logger } from "./logger";
import { type Refusal, requireActionFor, requireActionInAction } from "./org/policy";

// The billing commands a person triggers in the org portal. Each checks that
// the caller manages the org's billing, then asks the management plane to do
// the work (convex/lib/billingClient.ts). Never called on a read path.

/** The plane's limit on an Idempotency-Key header. */
const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

const GENERIC_MESSAGE =
  "Billing hit a problem. Try again in a moment, or contact woofx3 support if it keeps happening.";
const RETRY_MESSAGE = "Billing is unavailable right now. Try again in a moment.";

/**
 * What the portal shows for each code. The plane's own wording never reaches
 * a person; a code not listed (including any the plane adds later) gets the
 * generic message.
 */
const FRIENDLY_MESSAGES: Partial<Record<BillingError["code"], string>> = {
  already_subscribed: "This account already has a subscription. Change it on the Plans page.",
  subscription_exists: "Your payment method needs attention. Update it, then try again.",
  suspended_by_operator: "Your account is suspended. Contact woofx3 support.",
  payment_processing: "Your bank payment is processing. We will email you when it clears.",
  checkout_in_progress: "A payment for this account is being confirmed. Check back in a few minutes.",
  account_not_found: "We could not find this account's billing. Contact woofx3 support.",
  checkout_not_found: "We could not find that checkout. Choose a plan to start again.",
  no_customer: "Choose a plan first; there is nothing to manage yet.",
  exempt: "This account's plan is complimentary, so there is nothing to buy.",
  not_configured: "Billing is not configured on this deployment.",
  unknown_discount: "That promotion code can't be used.",
  promotion_code_not_found: "That promotion code doesn't exist or is no longer active.",
  promotion_code_not_applicable: "That promotion code doesn't apply to what you chose.",
  invalid_return_url: "That page can't be used to return from billing.",
  intent_not_found: "We could not find that purchase for this account. Click Buy again to start over.",
  intent_not_payable: "That price has ended. Click Buy again for a fresh one.",
  intent_expiring: "That price is about to end. Click Buy again for a fresh one.",
  intent_already_paid: "This purchase is already paid and is being confirmed. Try installing again in a minute.",
  intent_invalid: "This purchase can't be paid here. Contact woofx3 support.",
  listing_unavailable: "This listing isn't on sale right now.",
  marketplace_unavailable: RETRY_MESSAGE,
  marketplace_refused: RETRY_MESSAGE,
  marketplace_not_configured: "Module purchases aren't set up on this deployment.",
  subscription_not_found: "Your billing is still being set up. Try again in a moment.",
  payment_unavailable: RETRY_MESSAGE,
  payment_refused: "We could not start your payment. Please contact support if this continues.",
  payment_request_invalid: "We could not start your payment. Please contact support.",
  identity_unavailable: RETRY_MESSAGE,
  unreachable: RETRY_MESSAGE,
  not_subscribed: "This account has no subscription to change. Choose a plan first.",
  plan_change_blocked:
    "Your payment method needs attention, or this plan is set to end. Update your payment method, or keep your plan, first.",
  already_on_plan: "The account is already on that plan.",
  payment_declined: "Your card was declined. Update your payment method and try again.",
  payment_authentication_required:
    "Your bank needs to confirm this payment, which can't be done here. Use another card and try again.",
  checkouts_paused: "New subscriptions are paused right now. Please try again later.",
  sponsorship_not_found: "We could not find that sponsorship.",
  sponsorship_canceled: "This sponsorship has ended. Start a new one instead.",
  sponsorship_not_recurring: "A one-time sponsorship has nothing to change or cancel.",
  pack_tier_not_metered: "Extra hours are only for the Basic plan. Your plan has no hours to add.",
  pack_subscription_inactive:
    "Extra hours need a paying plan. Choose a plan, or update your payment method, then try again.",
  invalid_sponsorship_amount: "That amount isn't one we can accept for a sponsorship.",
  twitch_user_in_use: "That Twitch account already covers another organization.",
};

const NOT_CONFIGURED: BillingError = {
  code: "not_configured",
  message: "Billing is not configured on this deployment.",
};

/** The error the portal receives: `{ code, message }`, where `code` is what it branches on. */
export function billingConvexError(error: BillingError): ConvexError<BillingError> {
  return new ConvexError<BillingError>({ code: error.code, message: FRIENDLY_MESSAGES[error.code] ?? GENERIC_MESSAGE });
}

export function unwrap<T>(result: BillingResult<T>): T {
  if (!result.ok) {
    throw billingConvexError(result.error);
  }
  return result.value;
}

/** An address on the app itself, where the provider sends people back to. */
export function siteUrl(pathAndQuery: string): string {
  try {
    return new URL(pathAndQuery, new URL(process.env.SITE_URL ?? "").origin).toString();
  } catch {
    throw billingConvexError({ code: "not_configured", message: "SITE_URL is not a valid origin." });
  }
}

/**
 * Where the owner returns from giving their plan a new card. The Payments page reads the marker as
 * `PLAN_CARD_RETURN_KEY` in client/src/account-portal/payment-method-notice.tsx.
 */
export const PLAN_CARD_RETURN = "/account/payments?planPaymentMethod=returned";

/** The refusal for a user who may not manage the org's billing, or null when they may. */
export const billingManagerRefusal = internalQuery({
  args: { accountId: v.id("accounts"), userId: v.id("users") },
  handler: async (ctx, { accountId, userId }): Promise<Refusal | null> => {
    try {
      await requireActionFor(ctx, userId, { org: accountId }, "manageBilling");
      return null;
    } catch (error) {
      if (error instanceof ConvexError) {
        return error.data as Refusal;
      }
      throw error;
    }
  },
});

export async function requireUser(ctx: ActionCtx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new ConvexError({ code: "not_authenticated", message: "Not authenticated" });
  }
  return userId;
}

export async function requireManagerClient(
  ctx: ActionCtx,
  accountId: Id<"accounts">,
  limit?: ActionLimitName
): Promise<BillingClient> {
  const userId = await requireUser(ctx);
  const refusal = await ctx.runQuery(internal.billingCommands.billingManagerRefusal, { accountId, userId });
  if (refusal !== null) {
    throw new ConvexError<Refusal>(refusal);
  }
  if (limit !== undefined) {
    await spendActionLimit(ctx, limit, userId);
  }
  return requireClient();
}

// stylegate:ignore ANY-LAY-004 reason="A Convex action handler is the composition root: no process outlives one call to inject a shared client from"
export function requireClient(): BillingClient {
  const client = billingClientFromEnv();
  if (client === null) {
    throw billingConvexError(NOT_CONFIGURED);
  }
  return client;
}

/** A checkout for a plan. Refusals (already subscribed, failing payment, operator suspension) keep their codes. */
export const startCheckout = action({
  args: {
    accountId: v.id("accounts"),
    plan: planTierValidator,
    interval: billingIntervalValidator,
    promotionCode: v.optional(v.string()),
  },
  handler: async (ctx, { accountId, plan, interval, promotionCode }): Promise<{ url: string; checkoutId: string }> => {
    const client = await requireManagerClient(ctx, accountId, "billingCheckoutStart");
    const terms = { accountId, tier: plan, interval, promotionCode: promotionCode?.trim() || undefined };
    return unwrap(
      await client.startCheckout({ ...terms, idempotencyKey: await checkoutIdempotencyKey(terms, Date.now()) })
    );
  },
});

/** What a promotion code would take off, before checkout; null when it doesn't exist or is inactive. */
export const previewPromotionCode = action({
  args: { accountId: v.id("accounts"), code: v.string() },
  handler: async (ctx, { accountId, code }): Promise<AppliedDiscount | null> => {
    const client = await requireManagerClient(ctx, accountId, "billingPromoPreview");
    const trimmed = code.trim();
    return trimmed === "" ? null : unwrap(await client.lookupPromotionCode(trimmed));
  },
});

/** The provider's own portal. Only desktop apps up to 0.50 open it: they carry their own copy of the client. */
export const openPortal = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<{ url: string }> => {
    const client = await requireManagerClient(ctx, accountId);
    return unwrap(await client.openPortal(accountId));
  },
});

/** Where receipts go, the saved payment method and any booked end, asked of the plane. */
export const settings = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<BillingSettings> => {
    const client = await requireManagerClient(ctx, accountId);
    return unwrap(await client.billingSettings(accountId));
  },
});

export const updateEmail = action({
  args: { accountId: v.id("accounts"), email: v.string() },
  handler: async (ctx, { accountId, email }): Promise<null> => {
    const client = await requireManagerClient(ctx, accountId);
    const result = await client.updateBillingEmail(accountId, email.trim());
    if (!result.ok && result.error.code === "bad_request") {
      throw new ConvexError<BillingError>({ code: "bad_request", message: "That isn't a complete email address." });
    }
    return unwrap(result);
  },
});

/** Books the plan's end for the end of the paid period (`cancel`), or takes a booked end back. */
export const setPlanCancellation = action({
  args: { accountId: v.id("accounts"), cancel: v.boolean() },
  handler: async (ctx, { accountId, cancel }): Promise<{ cancelAt: number | null }> => {
    const client = await requireManagerClient(ctx, accountId);
    return unwrap(await client.setPlanCancellation(accountId, cancel));
  },
});

/** The provider's page for a new card, for a viewer who does not use our own (embeddedCheckout.ts). */
export const paymentMethodSession = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<{ url: string }> => {
    const client = await requireManagerClient(ctx, accountId);
    return unwrap(await client.planPaymentMethodSession(accountId, siteUrl(PLAN_CARD_RETURN)));
  },
});

/** What moving to another plan would charge now and when it would start; nothing is changed. */
export const previewPlanChange = action({
  args: { accountId: v.id("accounts"), plan: planTierValidator, interval: billingIntervalValidator },
  handler: async (ctx, { accountId, plan, interval }): Promise<PlanChangePreview> => {
    const client = await requireManagerClient(ctx, accountId);
    return unwrap(await client.previewPlanChange(accountId, { plan, interval }));
  },
});

/**
 * Moves the org's paid subscription to another plan in place: up is charged now, down is booked for the end of the
 * paid period. The new plan reaches the org's subscription by the plane's projection, as every change does.
 */
export const changePlan = action({
  args: { accountId: v.id("accounts"), plan: planTierValidator, interval: billingIntervalValidator },
  handler: async (ctx, { accountId, plan, interval }): Promise<PlanChangeOutcome> => {
    const client = await requireManagerClient(ctx, accountId);
    return unwrap(await client.changePlan(accountId, { plan, interval }));
  },
});

/** The move down booked for the end of the paid period, if any. */
export const scheduledPlanChange = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<ScheduledPlanChange | null> => {
    const client = await requireManagerClient(ctx, accountId);
    return unwrap(await client.scheduledPlanChange(accountId));
  },
});

/** The org's invoices for its owner; null for anyone else, so the portal hides the page. */
export const invoices = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<Invoice[] | null> =>
    (await managesBilling(ctx, accountId)) ? unwrap(await requireClient().listInvoices(accountId)) : null,
});

/** The org's hours packs and modules for its owner; null for anyone else, as for its invoices. */
export const purchases = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<BillingPurchase[] | null> =>
    (await managesBilling(ctx, accountId)) ? unwrap(await requireClient().listPurchases(accountId)) : null,
});

async function managesBilling(ctx: ActionCtx, accountId: Id<"accounts">): Promise<boolean> {
  const userId = await getAuthUserId(ctx);
  return (
    userId !== null &&
    (await ctx.runQuery(internal.billingCommands.billingManagerRefusal, { accountId, userId })) === null
  );
}

/**
 * The state of one of `accountId`'s checkouts. The plane answers another org's checkout as not found; the view's own
 * account is checked here too, so an answer for another org is refused even from a plane that ignores `?accountId=`.
 */
async function orgCheckoutState(client: BillingClient, checkoutId: string, accountId: string): Promise<CheckoutState> {
  const view = unwrap(await client.checkoutState(checkoutId, accountId));
  if (view.accountId !== accountId) {
    throw billingConvexError({ code: "checkout_not_found", message: `Checkout ${checkoutId} is another org's.` });
  }
  return view.state;
}

/**
 * Where one of the org's checkouts stands, for the page the customer returns to. Only the org's billing managers may
 * ask; the plane answers another org's checkout as `checkout_not_found`.
 */
export const checkoutState = action({
  args: { accountId: v.id("accounts"), checkoutId: v.string() },
  handler: async (ctx, { accountId, checkoutId }): Promise<{ state: CheckoutState }> => {
    const client = await requireManagerClient(ctx, accountId);
    return { state: await orgCheckoutState(client, checkoutId, accountId) };
  },
});

/**
 * A checkout for a module purchase: pays the marketplace purchase intent `intentId` that acquiring a listing on this
 * engine answered, for the organization that owns the engine. Only its billing manager may pay. The plane checks the
 * intent is that organization's, open and payable, and charges its amount; paying returns the buyer to the listing.
 */
export const startMarketplaceCheckout = action({
  args: { instanceId: v.id("instances"), intentId: v.string() },
  handler: async (ctx, { instanceId, intentId }): Promise<{ url: string; checkoutId: string }> => {
    const { account, userId } = await requireActionInAction(ctx, { engine: instanceId }, "manageBilling");
    const accountId = account._id;
    await spendActionLimit(ctx, "billingCheckoutStart", userId);
    const client = requireClient();
    const request = { accountId, intentId: intentId.trim() };
    if (request.intentId === "") {
      throw billingConvexError({ code: "intent_not_found", message: "No purchase intent was named." });
    }
    return unwrap(
      await client.startMarketplaceCheckout({
        ...request,
        idempotencyKey: await marketplaceCheckoutIdempotencyKey(request, Date.now()),
      })
    );
  },
});

/**
 * A checkout for one 50-hour pack of awake time, for the organization that owns the engine. Only its billing manager
 * may pay; the plane refuses plans without an hours meter and subscriptions that are not paying.
 */
export const startAwakePackCheckout = action({
  args: { instanceId: v.id("instances"), idempotencyKey: v.string() },
  handler: async (ctx, { instanceId, idempotencyKey }): Promise<{ url: string; checkoutId: string }> => {
    const { account, userId } = await requireActionInAction(ctx, { engine: instanceId }, "manageBilling");
    await spendActionLimit(ctx, "billingCheckoutStart", userId);
    const key = idempotencyKey.trim();
    if (key === "" || key.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw billingConvexError({ code: "bad_request", message: "The idempotency key is empty or too long." });
    }
    return unwrap(await requireClient().startAwakePackCheckout({ accountId: account._id, idempotencyKey: key }));
  },
});

/** Where a module purchase's checkout stands, for the listing page the buyer returns to. Billing managers only. */
export const marketplaceCheckoutState = action({
  args: { instanceId: v.id("instances"), checkoutId: v.string() },
  handler: async (ctx, { instanceId, checkoutId }): Promise<{ state: CheckoutState }> => {
    const accountId = (await requireActionInAction(ctx, { engine: instanceId }, "manageBilling")).account._id;
    return { state: await orgCheckoutState(requireClient(), checkoutId, accountId) };
  },
});

/**
 * `ensure` is idempotent, so every attempt may be repeated. Delays double from
 * `baseDelayMs` up to `maxDelayMs`, each spread by +/- `jitterRatio`; twelve
 * attempts span about a day.
 */
export const ENSURE_RETRY = {
  maxAttempts: 12,
  baseDelayMs: 2 * 60_000,
  maxDelayMs: 4 * 60 * 60_000,
  jitterRatio: 0.2,
} as const;

/** How long to wait after failed attempt number `attempt` (0-based); `random` is in [0, 1). */
export function ensureRetryDelayMs(attempt: number, random: number): number {
  const delay = Math.min(ENSURE_RETRY.baseDelayMs * 2 ** attempt, ENSURE_RETRY.maxDelayMs);
  return Math.round(delay * (1 + ENSURE_RETRY.jitterRatio * (2 * random - 1)));
}

/**
 * Asks the plane to start the org's trial; the plane's error, or null when it succeeded. The `ensure`
 * contract takes no body, so the org's referral is not sent here: the plane
 * reads it from the ops route `accounts.referral`. Sending it with `ensure`
 * needs the billing contract to accept it first.
 */
export async function ensureOrgBilling(client: BillingClient, accountId: Id<"accounts">): Promise<BillingError | null> {
  const result = await client.ensure(accountId);
  if (!result.ok) {
    logger.warn("billing ensure failed", { accountId, error: result.error });
    return result.error;
  }
  return null;
}

/**
 * Starts the org's trial and never blocks what created the org. A failure is
 * retried here on the Convex scheduler, because the call can fail and nothing
 * else creates the record. After the last attempt the org stays without billing, which hosts it
 * unbilled, so the exhaustion is logged at error level for operators to act on.
 */
export const ensureBilling = internalAction({
  args: { accountId: v.id("accounts"), attempt: v.optional(v.number()) },
  handler: async (ctx, { accountId, attempt = 0 }): Promise<void> => {
    const client = billingClientFromEnv();
    if (client === null || (await ensureOrgBilling(client, accountId)) === null) {
      return;
    }
    if (attempt + 1 >= ENSURE_RETRY.maxAttempts) {
      logger.error("billing ensure gave up; this org has no billing and is hosted unbilled until it is fixed", {
        accountId,
        attempts: attempt + 1,
      });
      return;
    }
    await ctx.scheduler.runAfter(ensureRetryDelayMs(attempt, Math.random()), internal.billingCommands.ensureBilling, {
      accountId,
      attempt: attempt + 1,
    });
  },
});

/** Tunables of the daily convergent ensure pass (`ensureSweep`). */
export const ENSURE_SWEEP = {
  intervalHours: 24,
  /** Instances read per page, and so the most orgs one page can yield. */
  batchSize: 50,
  /** Most orgs one run asks the plane about, so a plane that is down costs a bounded run. */
  maxOrgsPerRun: 200,
} as const;

export type EnsureSweepSummary = {
  scanned: number;
  ensured: number;
  missed: number;
  reportFailed: number;
  capped: boolean;
  elapsedMs: number;
};

/**
 * Finds orgs that host a managed engine but have no billing projection and
 * runs the same `ensure` sign-up does. Each org is isolated: a failure is
 * reported to the plane as a miss and the pass moves on. Orgs are visited in
 * instance order each run, so persistent failures at the front can starve
 * later orgs once `maxOrgsPerRun` is reached; operators see the misses.
 */
export async function runEnsureSweep(
  client: BillingClient,
  listPage: (
    cursor: string | null,
    numItems: number
  ) => Promise<{ accountIds: Id<"accounts">[]; continueCursor: string; isDone: boolean }>,
  now: () => number,
  config: Pick<typeof ENSURE_SWEEP, "batchSize" | "maxOrgsPerRun"> = ENSURE_SWEEP
): Promise<EnsureSweepSummary> {
  const startedAt = now();
  const seen = new Set<Id<"accounts">>();
  const summary = { scanned: 0, ensured: 0, missed: 0, reportFailed: 0, capped: false };
  let cursor: string | null = null;
  let isDone = false;
  while (!isDone && !summary.capped) {
    const page = await listPage(cursor, config.batchSize);
    cursor = page.continueCursor;
    isDone = page.isDone;
    for (const accountId of page.accountIds) {
      if (seen.has(accountId)) {
        continue;
      }
      if (summary.scanned >= config.maxOrgsPerRun) {
        summary.capped = true;
        break;
      }
      seen.add(accountId);
      summary.scanned += 1;
      const error = await ensureOrgBilling(client, accountId);
      if (error === null) {
        summary.ensured += 1;
        continue;
      }
      summary.missed += 1;
      const reported = await client.reportEnsureMiss(accountId, `${error.code}: ${error.message}`.slice(0, 500));
      if (!reported.ok) {
        summary.reportFailed += 1;
      }
    }
  }
  return { ...summary, elapsedMs: now() - startedAt };
}

export const ensureSweep = internalAction({
  args: {},
  handler: async (ctx): Promise<void> => {
    const client = billingClientFromEnv();
    if (client === null) {
      return;
    }
    const summary = await runEnsureSweep(
      client,
      (cursor, numItems) =>
        ctx.runQuery(internal.org.billing.unbilledManagedOrgs, { paginationOpts: { cursor, numItems } }),
      Date.now
    );
    logger.info("billing ensure sweep", summary);
  },
});
