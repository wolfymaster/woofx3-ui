import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ConvexError } from "convex/values";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { billingConvexError, ENSURE_RETRY, ensureOrgBilling, ensureRetryDelayMs } from "./billingCommands";
import { ACTION_LIMITS } from "./lib/actionRateLimits";
import { billingErr, PLANE_CODES } from "./lib/billingClient";
import { FakeBillingClient } from "./lib/billingClient.fakes";
import { newBackend } from "./lib/convexTest.testing";

type Backend = ReturnType<typeof newBackend>;

const realFetch = globalThis.fetch;
const saved = { url: process.env.MAINTENANCE_API_URL, key: process.env.MAINTENANCE_API_KEY };

interface Seen {
  path: string;
  search: string;
  method: string;
  idempotencyKey: string | null;
  body: unknown;
}

let seen: Seen[] = [];
let answers: Record<string, { status: number; body: unknown }> = {};

beforeEach(() => {
  seen = [];
  answers = {};
  process.env.MAINTENANCE_API_URL = "https://plane.test";
  process.env.MAINTENANCE_API_KEY = "key";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const { pathname: path, search } = new URL(String(input));
    const headers = new Headers(init?.headers);
    seen.push({
      path,
      search,
      method: init?.method ?? "GET",
      idempotencyKey: headers.get("idempotency-key"),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const answer = Object.entries(answers).find(([suffix]) => path.endsWith(suffix))?.[1];
    return new Response(JSON.stringify(answer?.body ?? {}), { status: answer?.status ?? 404 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  process.env.MAINTENANCE_API_URL = saved.url;
  process.env.MAINTENANCE_API_KEY = saved.key;
});

async function seedOrg(t: Backend) {
  return t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    const adminId = await ctx.db.insert("users", { name: "Admin" });
    const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId, createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: ownerId, role: "owner", createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: adminId, role: "admin", createdAt: 1 });
    return { ownerId, adminId, accountId };
  });
}

const as = (t: Backend, userId: string) => t.withIdentity({ subject: `${userId}|s` });
const errorData = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof ConvexError ? error.data : error)
  );

describe("startCheckout", () => {
  test("the owner gets the plane's url and checkout id, with a derived Idempotency-Key", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/checkouts"] = { status: 200, body: { url: "https://pay.example/1", checkoutId: "c1" } };
    const args = { accountId, plan: "pro", interval: "year", promotionCode: " SAVE " } as const;
    expect(await as(t, ownerId).action(api.billingCommands.startCheckout, args)).toEqual({
      url: "https://pay.example/1",
      checkoutId: "c1",
    });
    await as(t, ownerId).action(api.billingCommands.startCheckout, args);
    expect(seen[0]?.body).toEqual({ plan: "pro", interval: "year", promotionCode: "SAVE" });
    expect(seen[0]?.idempotencyKey).toMatch(new RegExp(`^checkout:${accountId}:pro:year:SAVE:\\d+$`));
    expect(seen[1]?.idempotencyKey).toBe(seen[0]?.idempotencyKey ?? "");
  });

  test("an admin is refused before the plane is asked", async () => {
    const t = newBackend();
    const { adminId, accountId } = await seedOrg(t);
    await expect(
      as(t, adminId).action(api.billingCommands.startCheckout, { accountId, plan: "starter", interval: "month" })
    ).rejects.toThrow("Your account role doesn't allow this");
    expect(seen).toEqual([]);
  });

  test.each([
    ["already_subscribed", "This account already has a subscription. Change it on the Plans page."],
    ["subscription_exists", "Your payment method needs attention. Update it, then try again."],
    ["suspended_by_operator", "Your account is suspended. Contact woofx3 support."],
    ["checkout_in_progress", "A payment for this account is being confirmed. Check back in a few minutes."],
    ["account_not_found", "We could not find this account's billing. Contact woofx3 support."],
    ["checkout_not_found", "We could not find that checkout. Choose a plan to start again."],
    ["payment_refused", "We could not start your payment. Please contact support if this continues."],
  ])("%s reaches the portal with its code and wording", async (code, message) => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/checkouts"] = { status: 409, body: { error: { code, message: "plane words" } } };
    expect(
      await errorData(
        as(t, ownerId).action(api.billingCommands.startCheckout, { accountId, plan: "pro", interval: "month" })
      )
    ).toEqual({ code, message });
  });

  test("an unconfigured deployment says so", async () => {
    process.env.MAINTENANCE_API_URL = "";
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    expect(
      await errorData(
        as(t, ownerId).action(api.billingCommands.startCheckout, { accountId, plan: "pro", interval: "month" })
      )
    ).toMatchObject({ code: "not_configured" });
  });
});

async function seedEngine(t: Backend, accountId: Id<"accounts">) {
  return t.run(async (ctx) => {
    const memberId = await ctx.db.insert("users", { name: "Member" });
    await ctx.db.insert("accountMembers", { accountId, userId: memberId, role: "member", createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Engine",
      url: "https://e.test",
      createdAt: 1,
    });
    return { memberId, instanceId };
  });
}

describe("startMarketplaceCheckout", () => {
  test("the owner pays the intent for the engine's org, with a key derived from it", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const { instanceId } = await seedEngine(t, accountId);
    answers["/marketplace-checkouts"] = { status: 200, body: { url: "https://pay.example/m", checkoutId: "c9" } };
    const args = { instanceId, intentId: " pi_1 " };
    expect(await as(t, ownerId).action(api.billingCommands.startMarketplaceCheckout, args)).toEqual({
      url: "https://pay.example/m",
      checkoutId: "c9",
    });
    await as(t, ownerId).action(api.billingCommands.startMarketplaceCheckout, args);
    expect(seen[0]).toMatchObject({
      path: `/v1/billing/accounts/${accountId}/marketplace-checkouts`,
      method: "POST",
      body: { intentId: "pi_1" },
    });
    expect(seen[0]?.idempotencyKey).toMatch(new RegExp(`^marketplace-checkout:${accountId}:pi_1:\\d+$`));
    expect(seen[1]?.idempotencyKey).toBe(seen[0]?.idempotencyKey ?? "");
  });

  test("an admin or member is refused before the plane is asked", async () => {
    const t = newBackend();
    const { adminId, accountId } = await seedOrg(t);
    const { memberId, instanceId } = await seedEngine(t, accountId);
    for (const userId of [adminId, memberId]) {
      expect(
        await errorData(
          as(t, userId).action(api.billingCommands.startMarketplaceCheckout, { instanceId, intentId: "pi_1" })
        )
      ).toMatchObject({ code: "not_authorized", action: "manageBilling" });
    }
    expect(seen).toEqual([]);
  });

  test.each([
    ["intent_expiring", 409, "That price is about to end. Click Buy again for a fresh one."],
    [
      "intent_already_paid",
      409,
      "This purchase is already paid and is being confirmed. Try installing again in a minute.",
    ],
    ["intent_not_found", 404, "We could not find that purchase for this account. Click Buy again to start over."],
    ["marketplace_not_configured", 503, "Module purchases aren't set up on this deployment."],
  ])("%s reaches the browser with its code and wording", async (code, status, message) => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const { instanceId } = await seedEngine(t, accountId);
    answers["/marketplace-checkouts"] = { status, body: { error: { code, message: "plane words" } } };
    expect(
      await errorData(
        as(t, ownerId).action(api.billingCommands.startMarketplaceCheckout, { instanceId, intentId: "pi_1" })
      )
    ).toEqual({ code, message });
  });
});

describe("startAwakePackCheckout", () => {
  test("the owner buys a pack for the engine's org under the key the browser made", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const { instanceId } = await seedEngine(t, accountId);
    answers["/awake-pack-checkouts"] = { status: 200, body: { url: "https://pay.example/p", checkoutId: "c5" } };
    expect(
      await as(t, ownerId).action(api.billingCommands.startAwakePackCheckout, { instanceId, idempotencyKey: " k-1 " })
    ).toEqual({ url: "https://pay.example/p", checkoutId: "c5" });
    expect(seen[0]).toMatchObject({
      path: `/v1/billing/accounts/${accountId}/awake-pack-checkouts`,
      method: "POST",
      body: { packs: 1 },
      idempotencyKey: "k-1",
    });
  });

  test("an admin or member is refused before the plane is asked", async () => {
    const t = newBackend();
    const { adminId, accountId } = await seedOrg(t);
    const { memberId, instanceId } = await seedEngine(t, accountId);
    for (const userId of [adminId, memberId]) {
      expect(
        await errorData(
          as(t, userId).action(api.billingCommands.startAwakePackCheckout, { instanceId, idempotencyKey: "k" })
        )
      ).toMatchObject({ code: "not_authorized", action: "manageBilling" });
    }
    expect(seen).toEqual([]);
  });

  test("a blank key is refused before the plane is asked", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const { instanceId } = await seedEngine(t, accountId);
    expect(
      await errorData(
        as(t, ownerId).action(api.billingCommands.startAwakePackCheckout, { instanceId, idempotencyKey: "  " })
      )
    ).toMatchObject({ code: "bad_request" });
    expect(seen).toEqual([]);
  });

  test.each([
    ["pack_tier_not_metered", 409, "Extra hours are only for the Basic plan. Your plan has no hours to add."],
    [
      "pack_subscription_inactive",
      409,
      "Extra hours need a paying plan. Choose a plan, or update your payment method, then try again.",
    ],
    ["subscription_not_found", 404, "Your billing is still being set up. Try again in a moment."],
  ])("%s reaches the browser with its code and wording", async (code, status, message) => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const { instanceId } = await seedEngine(t, accountId);
    answers["/awake-pack-checkouts"] = { status, body: { error: { code, message: "plane words" } } };
    expect(
      await errorData(
        as(t, ownerId).action(api.billingCommands.startAwakePackCheckout, { instanceId, idempotencyKey: "k" })
      )
    ).toEqual({ code, message });
  });
});

describe("marketplaceCheckoutState", () => {
  test("the owner reads the state as the engine's org; a member is refused", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const { memberId, instanceId } = await seedEngine(t, accountId);
    answers["/checkouts/c9"] = {
      status: 200,
      body: { id: "c9", accountId, purposeKind: "marketplace", state: "needs_review" },
    };
    expect(
      await as(t, ownerId).action(api.billingCommands.marketplaceCheckoutState, { instanceId, checkoutId: "c9" })
    ).toEqual({ state: "needs_review" });
    expect(seen.map((call) => call.search)).toEqual([`?accountId=${accountId}`]);
    expect(
      await errorData(
        as(t, memberId).action(api.billingCommands.marketplaceCheckoutState, { instanceId, checkoutId: "c9" })
      )
    ).toMatchObject({ code: "not_authorized" });
  });
});

describe("openPortal", () => {
  test("owner only; a customerless org keeps the no_customer wording", async () => {
    const t = newBackend();
    const { ownerId, adminId, accountId } = await seedOrg(t);
    await expect(as(t, adminId).action(api.billingCommands.openPortal, { accountId })).rejects.toThrow(
      "Your account role doesn't allow this"
    );
    answers["/portal-sessions"] = { status: 409, body: { error: { code: "no_customer", message: "x" } } };
    expect(await errorData(as(t, ownerId).action(api.billingCommands.openPortal, { accountId }))).toEqual({
      code: "no_customer",
      message: "Choose a plan first; there is nothing to manage yet.",
    });
    answers["/portal-sessions"] = { status: 200, body: { url: "https://pay.example/portal" } };
    expect(await as(t, ownerId).action(api.billingCommands.openPortal, { accountId })).toEqual({
      url: "https://pay.example/portal",
    });
  });
});

describe("plan changes", () => {
  const target = { plan: "pro", interval: "year" } as const;

  test("only the owner may preview, change or read the booked move", async () => {
    const t = newBackend();
    const { adminId, accountId } = await seedOrg(t);
    const admin = as(t, adminId);
    const refusal = "Your account role doesn't allow this";
    await expect(admin.action(api.billingCommands.previewPlanChange, { accountId, ...target })).rejects.toThrow(
      refusal
    );
    await expect(admin.action(api.billingCommands.changePlan, { accountId, ...target })).rejects.toThrow(refusal);
    await expect(admin.action(api.billingCommands.scheduledPlanChange, { accountId })).rejects.toThrow(refusal);
    expect(seen).toEqual([]);
  });

  test("a preview is the plane's charge with its dates as epoch milliseconds", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/plan-change/preview"] = {
      status: 200,
      body: {
        timing: "now",
        effectiveAt: "2026-12-01T00:00:00.000Z",
        currency: "usd",
        lines: [{ description: "Unused time", amountCents: -3_000 }],
        dueNowCents: -3_000,
        next: { amountCents: 150_000, at: "2027-12-01T00:00:00.000Z" },
      },
    };
    expect(await as(t, ownerId).action(api.billingCommands.previewPlanChange, { accountId, ...target })).toEqual({
      timing: "now",
      effectiveAt: Date.parse("2026-12-01T00:00:00.000Z"),
      currency: "usd",
      lines: [{ description: "Unused time", amountCents: -3_000 }],
      dueNowCents: -3_000,
      next: { amountCents: 150_000, at: Date.parse("2027-12-01T00:00:00.000Z") },
    });
    expect(seen[0]?.body).toEqual(target);
  });

  test("a move up is applied; a move down says when it starts", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const owner = as(t, ownerId);
    answers["/plan-change"] = { status: 200, body: { kind: "applied", scheduled: null } };
    expect(await owner.action(api.billingCommands.changePlan, { accountId, ...target })).toEqual({ kind: "applied" });
    answers["/plan-change"] = {
      status: 200,
      body: { kind: "scheduled", scheduled: { plan: "starter", interval: "month", at: "2027-01-01T00:00:00.000Z" } },
    };
    expect(
      await owner.action(api.billingCommands.changePlan, { accountId, plan: "starter", interval: "month" })
    ).toEqual({
      kind: "scheduled",
      change: { plan: "starter", interval: "month", at: Date.parse("2027-01-01T00:00:00.000Z") },
    });
  });

  test("a declined card and an unsubscribed org keep their wording", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const owner = as(t, ownerId);
    answers["/plan-change"] = { status: 409, body: { error: { code: "payment_declined", message: "plane words" } } };
    expect(await errorData(owner.action(api.billingCommands.changePlan, { accountId, ...target }))).toEqual({
      code: "payment_declined",
      message: "Your card was declined. Update your payment method and try again.",
    });
    answers["/plan-change"] = {
      status: 409,
      body: { error: { code: "payment_authentication_required", message: "plane words" } },
    };
    expect(await errorData(owner.action(api.billingCommands.changePlan, { accountId, ...target }))).toEqual({
      code: "payment_authentication_required",
      message: "Your bank needs to confirm this payment, which can't be done here. Use another card and try again.",
    });
    answers["/plan-change"] = { status: 409, body: { error: { code: "checkouts_paused", message: "plane words" } } };
    expect(await errorData(owner.action(api.billingCommands.changePlan, { accountId, ...target }))).toEqual({
      code: "checkouts_paused",
      message: "New subscriptions are paused right now. Please try again later.",
    });
    answers["/plan-change"] = { status: 409, body: { error: { code: "not_subscribed", message: "plane words" } } };
    expect(await errorData(owner.action(api.billingCommands.changePlan, { accountId, ...target }))).toEqual({
      code: "not_subscribed",
      message: "This account has no subscription to change. Choose a plan first.",
    });
  });

  test("the booked move is read back, or null", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/plan-change"] = { status: 200, body: { scheduled: null } };
    expect(await as(t, ownerId).action(api.billingCommands.scheduledPlanChange, { accountId })).toBeNull();
  });
});

describe("how an org pays", () => {
  test("the owner reads the settings and changes each; an admin reaches none of it", async () => {
    const t = newBackend();
    const { ownerId, adminId, accountId } = await seedOrg(t);
    process.env.SITE_URL = "https://app.test/ignored";
    const end = "2027-01-01T00:00:00.000Z";
    const card = { brand: "visa", last4: "4242", expMonth: 4, expYear: 2030 };
    answers["/settings"] = {
      status: 200,
      body: { email: "a@x.test", paymentMethod: { kind: "card", card }, cancelAt: end },
    };
    answers["/cancel"] = { status: 200, body: { cancelAt: end } };
    answers["/resume"] = { status: 200, body: { cancelAt: null } };
    answers["/payment-method-sessions"] = { status: 200, body: { url: "https://pay.example/card" } };

    const admin = as(t, adminId);
    for (const refused of [
      admin.action(api.billingCommands.settings, { accountId }),
      admin.action(api.billingCommands.updateEmail, { accountId, email: "a@x.test" }),
      admin.action(api.billingCommands.setPlanCancellation, { accountId, cancel: true }),
      admin.action(api.billingCommands.paymentMethodSession, { accountId }),
    ]) {
      expect(await errorData(refused)).toMatchObject({ code: "not_authorized" });
    }
    expect(seen).toEqual([]);

    const owner = as(t, ownerId);
    expect(await owner.action(api.billingCommands.settings, { accountId })).toEqual({
      email: "a@x.test",
      paymentMethod: { kind: "card", card },
      cancelAt: Date.parse(end),
    });
    expect(await owner.action(api.billingCommands.setPlanCancellation, { accountId, cancel: true })).toEqual({
      cancelAt: Date.parse(end),
    });
    expect(await owner.action(api.billingCommands.setPlanCancellation, { accountId, cancel: false })).toEqual({
      cancelAt: null,
    });
    expect(await owner.action(api.billingCommands.paymentMethodSession, { accountId })).toEqual({
      url: "https://pay.example/card",
    });
    expect(seen.at(-1)?.body).toEqual({ returnUrl: "https://app.test/account/payments?planPaymentMethod=returned" });
  });

  test("an address the plane refuses says so in words", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/email"] = { status: 400, body: { error: { code: "invalid_request", message: "plane words" } } };
    const saved = as(t, ownerId).action(api.billingCommands.updateEmail, { accountId, email: " a@b " });
    expect(await errorData(saved)).toEqual({
      code: "bad_request",
      message: "That isn't a complete email address.",
    });
    expect(seen[0]).toMatchObject({ method: "PUT", body: { email: "a@b" } });
  });
});

describe("invoices", () => {
  test("null for an admin without asking the plane; the owner's come from it", async () => {
    const t = newBackend();
    const { ownerId, adminId, accountId } = await seedOrg(t);
    expect(await as(t, adminId).action(api.billingCommands.invoices, { accountId })).toBeNull();
    expect(seen).toEqual([]);
    answers["/invoices"] = { status: 200, body: { invoices: [] } };
    expect(await as(t, ownerId).action(api.billingCommands.invoices, { accountId })).toEqual([]);
  });

  test("a plane outage surfaces as an error the page can show", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/invoices"] = { status: 503, body: { error: { code: "payment_unavailable", message: "later" } } };
    expect(await errorData(as(t, ownerId).action(api.billingCommands.invoices, { accountId }))).toEqual({
      code: "payment_unavailable",
      message: "Billing is unavailable right now. Try again in a moment.",
    });
  });
});

describe("purchases", () => {
  test("null for an admin without asking the plane; the owner's come from it", async () => {
    const t = newBackend();
    const { ownerId, adminId, accountId } = await seedOrg(t);
    expect(await as(t, adminId).action(api.billingCommands.purchases, { accountId })).toBeNull();
    expect(seen).toEqual([]);
    answers["/purchases"] = { status: 200, body: { purchases: [] } };
    expect(await as(t, ownerId).action(api.billingCommands.purchases, { accountId })).toEqual([]);
  });
});

describe("previewPromotionCode", () => {
  test("owner only; blank is null without a call; unknown is null", async () => {
    const t = newBackend();
    const { ownerId, adminId, accountId } = await seedOrg(t);
    await expect(
      as(t, adminId).action(api.billingCommands.previewPromotionCode, { accountId, code: "X" })
    ).rejects.toThrow("doesn't allow this");
    expect(await as(t, ownerId).action(api.billingCommands.previewPromotionCode, { accountId, code: "  " })).toBeNull();
    expect(seen).toEqual([]);
    answers["/promotion-codes/X"] = {
      status: 404,
      body: { error: { code: "promotion_code_not_found", message: "m" } },
    };
    expect(await as(t, ownerId).action(api.billingCommands.previewPromotionCode, { accountId, code: "X" })).toBeNull();
  });
});

describe("billing rate limits", () => {
  test("previewPromotionCode refuses the call after the burst, per user", async () => {
    const t = newBackend();
    const first = await seedOrg(t);
    const second = await seedOrg(t);
    answers["/promotion-codes/X"] = {
      status: 404,
      body: { error: { code: "promotion_code_not_found", message: "m" } },
    };
    const preview = (owner: typeof first) =>
      as(t, owner.ownerId).action(api.billingCommands.previewPromotionCode, { accountId: owner.accountId, code: "X" });
    for (let n = 0; n < ACTION_LIMITS.billingPromoPreview.capacity; n++) {
      await preview(first);
    }
    const asked = seen.length;
    expect(await errorData(preview(first))).toMatchObject({ code: "rate_limited", retryAfter: expect.any(Number) });
    expect(seen.length).toBe(asked);
    expect(await preview(second)).toBeNull();
  });

  test("startCheckout refuses the call after the burst, per user", async () => {
    const t = newBackend();
    const first = await seedOrg(t);
    const second = await seedOrg(t);
    answers["/checkouts"] = { status: 200, body: { url: "https://pay.example/1", checkoutId: "c1" } };
    const start = (owner: typeof first) =>
      as(t, owner.ownerId).action(api.billingCommands.startCheckout, {
        accountId: owner.accountId,
        plan: "pro",
        interval: "month",
      });
    for (let n = 0; n < ACTION_LIMITS.billingCheckoutStart.capacity; n++) {
      await start(first);
    }
    expect(await errorData(start(first))).toMatchObject({ code: "rate_limited" });
    await start(second);
  });
});

describe("checkoutState", () => {
  test("the org's owner reads the state, asking for that org; anyone else is refused before the plane is asked", async () => {
    const t = newBackend();
    const { ownerId, adminId, accountId } = await seedOrg(t);
    answers["/checkouts/c1"] = {
      status: 200,
      body: { id: "c1", accountId, purposeKind: "subscription", state: "complete" },
    };
    expect(await as(t, ownerId).action(api.billingCommands.checkoutState, { accountId, checkoutId: "c1" })).toEqual({
      state: "complete",
    });
    expect(seen.map((call) => call.search)).toEqual([`?accountId=${accountId}`]);
    expect(
      await errorData(as(t, adminId).action(api.billingCommands.checkoutState, { accountId, checkoutId: "c1" }))
    ).toMatchObject({
      code: "not_authorized",
    });
    expect(seen).toHaveLength(1);
  });

  test("a view of another org's checkout is refused even when the plane answers it", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/checkouts/c1"] = {
      status: 200,
      body: { id: "c1", accountId: "someone-else", purposeKind: "subscription", state: "complete" },
    };
    expect(
      await errorData(as(t, ownerId).action(api.billingCommands.checkoutState, { accountId, checkoutId: "c1" }))
    ).toMatchObject({ code: "checkout_not_found" });
  });

  test("another org's checkout reads as not found", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answers["/checkouts/c1"] = { status: 404, body: { error: { code: "checkout_not_found", message: "x" } } };
    expect(
      await errorData(as(t, ownerId).action(api.billingCommands.checkoutState, { accountId, checkoutId: "c1" }))
    ).toEqual({
      code: "checkout_not_found",
      message: "We could not find that checkout. Choose a plan to start again.",
    });
  });
});

describe("ensure", () => {
  test("a plane failure is returned, never thrown", async () => {
    const client = new FakeBillingClient();
    client.ensureAnswer = billingErr("payment_unavailable", "down");
    expect(await ensureOrgBilling(client, "acc1" as never)).toEqual({ code: "payment_unavailable", message: "down" });
    expect(client.calls).toEqual([{ command: "ensure", args: ["acc1"] }]);
  });

  test.each([
    [0, 0.5, 120_000],
    [0, 0, 96_000],
    [0, 0.999999, 144_000],
    [3, 0.5, 960_000],
    [11, 0.5, 4 * 60 * 60_000],
  ])("retry delay after attempt %d with random %s is %d ms", (attempt, random, expected) => {
    expect(ensureRetryDelayMs(attempt, random)).toBeCloseTo(expected, -2);
  });

  test("a failed attempt schedules the next; the last one gives up without scheduling", async () => {
    answers["/ensure"] = { status: 503, body: { error: { code: "payment_unavailable", message: "down" } } };
    const t = newBackend();
    const { accountId } = await seedOrg(t);
    await t.action(internal.billingCommands.ensureBilling, { accountId });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((job) => job.args)).toEqual([[{ accountId, attempt: 1 }]]);
    await t.action(internal.billingCommands.ensureBilling, { accountId, attempt: ENSURE_RETRY.maxAttempts - 1 });
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toHaveLength(1);
  });

  test("creating an account, placeholder or not, never asks the plane for a trial", async () => {
    const t = newBackend();
    const userId = await t.run((ctx) => ctx.db.insert("users", { name: "New" }));
    const accountId = await as(t, userId).mutation(api.accounts.ensureMyAccount, {});
    await Bun.sleep(100);
    expect(seen).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(accountId))).not.toBeNull();
  });
});

describe("billingConvexError", () => {
  test.each([
    ["invalid_return_url", "That page can't be used to return from billing."],
    ["sponsorship_canceled", "This sponsorship has ended. Start a new one instead."],
    ["payment_request_invalid", "We could not start your payment. Please contact support."],
  ] as const)("%s has its own message", (code, message) => {
    expect(billingConvexError({ code, message: "plane words" }).data).toEqual({ code, message });
  });
});

describe("every code the plane's spec lists", () => {
  const generic = billingConvexError({ code: "unexpected_response", message: "x" }).data.message;

  test.each(PLANE_CODES)("%s has its own message", (code) => {
    expect(billingConvexError({ code, message: "plane words" }).data.message).not.toBe(generic);
  });
});
