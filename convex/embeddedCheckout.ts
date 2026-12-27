import { v } from "convex/values";
import { type ActionCtx, action } from "./_generated/server";
import {
  billingConvexError,
  PLAN_CARD_RETURN,
  requireClient,
  requireManagerClient,
  requireUser,
  siteUrl,
  unwrap,
} from "./billingCommands";
import { spendActionLimit } from "./lib/actionRateLimits";
import type { CheckoutOwner, CheckoutPurchase, EmbeddedSession } from "./lib/billingClient";
import { type ChargedPurchase, isCharged, purchaseValidator } from "./lib/purchase";
import { requireActionInAction } from "./org/policy";
import { assertAmount, PAYMENT_METHOD_RETURN_QUERY, returnUrl } from "./sponsorships";

// Checkouts paid on our own page (`/account/checkout`), where the plane answers
// what the page mounts instead of a provider page to visit. What is bought, who
// may buy it and how it is granted are the same as for the provider's page
// (billingCommands.ts, sponsorships.ts).

/** What the payment page needs; `checkoutId` is null for a new card, which has no checkout to follow. */
export type PaymentPage = EmbeddedSession & { checkoutId: string | null; returnUrl: string; cancelUrl: string };

const VISIT_KEY = /^[0-9a-f-]{36}$/;

/** Who the purchase belongs to, refusing a caller who may not make it, and spending their allowance when asked to. */
async function purchaseOwner(ctx: ActionCtx, purchase: ChargedPurchase, spend: boolean): Promise<CheckoutOwner> {
  switch (purchase.kind) {
    case "plan":
      await requireManagerClient(ctx, purchase.accountId, spend ? "billingCheckoutStart" : undefined);
      return { accountId: purchase.accountId };
    case "pack":
    case "module": {
      const { account, userId } = await requireActionInAction(ctx, { engine: purchase.instanceId }, "manageBilling");
      if (spend) {
        await spendActionLimit(ctx, "billingCheckoutStart", userId);
      }
      return { accountId: account._id };
    }
    case "sponsorship": {
      const userId = await requireUser(ctx);
      if (spend) {
        await spendActionLimit(ctx, "sponsorshipStart", userId);
      }
      return { userId };
    }
  }
}

function checkoutPurchase(purchase: ChargedPurchase, owner: CheckoutOwner, idempotencyKey: string): CheckoutPurchase {
  if (purchase.kind === "sponsorship") {
    if (!("userId" in owner)) {
      throw new Error("A sponsorship belongs to a person");
    }
    const { kind, amountCents, interval } = purchase;
    assertAmount(amountCents);
    return { kind, userId: owner.userId, amountCents, interval, returnUrl: returnUrl(), idempotencyKey };
  }
  if (!("accountId" in owner)) {
    throw new Error(`A ${purchase.kind} belongs to an organization`);
  }
  const { accountId } = owner;
  switch (purchase.kind) {
    case "plan": {
      const { kind, plan, interval } = purchase;
      const promotionCode = purchase.promotionCode?.trim() || undefined;
      return { kind, accountId, tier: plan, interval, promotionCode, idempotencyKey };
    }
    case "pack":
      return { kind: "pack", accountId, idempotencyKey };
    case "module": {
      const intentId = purchase.intentId.trim();
      if (intentId === "") {
        throw billingConvexError({ code: "intent_not_found", message: "No purchase intent was named." });
      }
      return { kind: "module", accountId, intentId, idempotencyKey };
    }
  }
}

/**
 * Opens what the payment page mounts. `visitKey` is a UUID the page makes once per visit, so its retries replay one
 * answer; across visits the plane keeps one open session per purchase by its terms.
 */
export const open = action({
  args: { purchase: purchaseValidator, visitKey: v.string() },
  handler: async (ctx, { purchase, visitKey }): Promise<PaymentPage> => {
    if (purchase.kind === "card") {
      const userId = await requireUser(ctx);
      const back = returnUrl(PAYMENT_METHOD_RETURN_QUERY);
      const session = unwrap(
        await requireClient().embeddedSponsorshipPaymentMethodSession(userId, purchase.sponsorshipId, back)
      );
      return { ...session, checkoutId: null, returnUrl: back, cancelUrl: returnUrl() };
    }
    if (purchase.kind === "planCard") {
      const { accountId } = purchase;
      const client = await requireManagerClient(ctx, accountId);
      const back = siteUrl(PLAN_CARD_RETURN);
      const session = unwrap(await client.embeddedPlanPaymentMethodSession(accountId, back));
      return { ...session, checkoutId: null, returnUrl: back, cancelUrl: siteUrl("/account/payments") };
    }
    if (!VISIT_KEY.test(visitKey)) {
      throw billingConvexError({ code: "bad_request", message: "The visit key is not a UUID." });
    }
    const owner = await purchaseOwner(ctx, purchase, true);
    const request = checkoutPurchase(purchase, owner, `checkout-page:${visitKey}`);
    return unwrap(await requireClient().startEmbeddedCheckout(request));
  },
});

/** Records that the buyer accepted the terms; the page calls it before it confirms the payment. */
export const acceptTerms = action({
  args: { purchase: purchaseValidator, checkoutId: v.string() },
  handler: async (ctx, { purchase, checkoutId }): Promise<null> => {
    if (!isCharged(purchase)) {
      throw billingConvexError({ code: "bad_request", message: "A new card has no terms to accept." });
    }
    const owner = await purchaseOwner(ctx, purchase, false);
    return unwrap(await requireClient().acceptCheckoutTerms(checkoutId, owner));
  },
});
