import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ConvexError } from "convex/values";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ACTION_LIMITS } from "./lib/actionRateLimits";
import { newBackend } from "./lib/convexTest.testing";
import type { Purchase } from "./lib/purchase";

type Backend = ReturnType<typeof newBackend>;

const VISIT = "11111111-1111-4111-8111-111111111111";
const SESSION = { clientSecret: "cs_1_secret", publishableKey: "pk_test_1" };
const CHECKOUT = {
  ...SESSION,
  checkoutId: "c1",
  returnUrl: "https://app.test/account?checkout=done&checkoutId=c1",
  cancelUrl: "https://app.test/account?checkout=cancelled&checkoutId=c1",
};

const realFetch = globalThis.fetch;
const ENV = {
  MAINTENANCE_API_URL: "https://plane.test",
  MAINTENANCE_BILLING_ORG_KEY: "org-key",
  MAINTENANCE_BILLING_USER_KEY: "user-key",
  SITE_URL: "https://app.test",
};
const saved = Object.fromEntries(Object.keys(ENV).map((name) => [name, process.env[name]]));

let seen: Array<{ path: string; key: string | null; idempotencyKey: string | null; body: unknown }> = [];
let answer: { status: number; body: unknown };

beforeEach(() => {
  seen = [];
  answer = { status: 200, body: CHECKOUT };
  Object.assign(process.env, ENV);
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const { pathname, search } = new URL(String(input));
    const headers = new Headers(init?.headers);
    seen.push({
      path: `${pathname}${search}`,
      key: headers.get("authorization"),
      idempotencyKey: headers.get("idempotency-key"),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return answer.status === 204
      ? new Response(null, { status: 204 })
      : new Response(JSON.stringify(answer.body), { status: answer.status });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

async function seed(t: Backend) {
  return t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    const adminId = await ctx.db.insert("users", { name: "Admin" });
    const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId, createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: ownerId, role: "owner", createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: adminId, role: "admin", createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", { accountId, name: "E", url: "https://e.test", createdAt: 1 });
    return { ownerId, adminId, accountId, instanceId };
  });
}

type Seeded = Awaited<ReturnType<typeof seed>>;

const as = (t: Backend, userId: string) => t.withIdentity({ subject: `${userId}|s` });
const errorData = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof ConvexError ? error.data : error)
  );

const orgPurchases: Array<[label: string, of: (ids: Seeded) => Purchase, route: string, body: unknown]> = [
  [
    "a plan",
    ({ accountId }) => ({ kind: "plan", accountId, plan: "pro", interval: "year", promotionCode: " SAVE " }),
    "checkouts",
    { plan: "pro", interval: "year", promotionCode: "SAVE", surface: "embedded" },
  ],
  [
    "a pack",
    ({ instanceId }) => ({ kind: "pack", instanceId }),
    "awake-pack-checkouts",
    { packs: 1, surface: "embedded" },
  ],
  [
    "a module",
    ({ instanceId }) => ({ kind: "module", instanceId, intentId: " pi_1 " }),
    "marketplace-checkouts",
    { intentId: "pi_1", surface: "embedded" },
  ],
];

describe("open", () => {
  test.each(orgPurchases)("%s is opened for the organization by its owner only", async (_label, of, route, body) => {
    const t = newBackend();
    const ids = await seed(t);
    const args = { purchase: of(ids), visitKey: VISIT };
    expect(await errorData(as(t, ids.adminId).action(api.embeddedCheckout.open, args))).toMatchObject({
      code: "not_authorized",
    });
    expect(await errorData(t.action(api.embeddedCheckout.open, args))).not.toBeNull();
    expect(seen).toEqual([]);

    expect(await as(t, ids.ownerId).action(api.embeddedCheckout.open, args)).toEqual(CHECKOUT);
    expect(seen).toEqual([
      {
        path: `/v1/billing/accounts/${ids.accountId}/${route}`,
        key: "Bearer org-key",
        idempotencyKey: `checkout-page:${VISIT}`,
        body,
      },
    ]);
  });

  test("a sponsorship is the signed-in person's, and returns to the sponsorship page", async () => {
    const t = newBackend();
    const { adminId } = await seed(t);
    await as(t, adminId).action(api.embeddedCheckout.open, {
      purchase: { kind: "sponsorship", amountCents: 10_000, interval: "month" },
      visitKey: VISIT,
    });
    expect(seen[0]).toMatchObject({
      path: `/v1/billing/users/${adminId}/sponsorship-checkouts`,
      key: "Bearer user-key",
      body: {
        amountCents: 10_000,
        interval: "month",
        returnUrl: "https://app.test/account/sponsorship",
        surface: "embedded",
      },
    });
  });

  test("a new card has no checkout to follow", async () => {
    const t = newBackend();
    const { ownerId } = await seed(t);
    answer = { status: 200, body: SESSION };
    expect(
      await as(t, ownerId).action(api.embeddedCheckout.open, {
        purchase: { kind: "card", sponsorshipId: "s1" },
        visitKey: VISIT,
      })
    ).toEqual({
      ...SESSION,
      checkoutId: null,
      returnUrl: "https://app.test/account/sponsorship?sponsorshipPaymentMethod=returned",
      cancelUrl: "https://app.test/account/sponsorship",
    });
    expect(seen[0]?.path).toBe(`/v1/billing/users/${ownerId}/sponsorships/s1/payment-method-sessions`);
  });

  test("a new card for a plan is the owner's to give, and returns to Payments", async () => {
    const t = newBackend();
    const { ownerId, adminId, accountId } = await seed(t);
    answer = { status: 200, body: SESSION };
    const args = { purchase: { kind: "planCard", accountId } as const, visitKey: VISIT };
    expect(await errorData(as(t, adminId).action(api.embeddedCheckout.open, args))).toMatchObject({
      code: "not_authorized",
    });
    expect(seen).toEqual([]);
    expect(await as(t, ownerId).action(api.embeddedCheckout.open, args)).toEqual({
      ...SESSION,
      checkoutId: null,
      returnUrl: "https://app.test/account/payments?planPaymentMethod=returned",
      cancelUrl: "https://app.test/account/payments",
    });
    expect(seen[0]?.path).toBe(`/v1/billing/accounts/${accountId}/payment-method-sessions`);
  });

  test("a visit key that is not a UUID, and an amount that is not whole cents, never reach the plane", async () => {
    const t = newBackend();
    const { ownerId, instanceId } = await seed(t);
    const open = (purchase: Purchase, visitKey: string) =>
      errorData(as(t, ownerId).action(api.embeddedCheckout.open, { purchase, visitKey }));
    expect(await open({ kind: "pack", instanceId }, "mine")).toMatchObject({ code: "bad_request" });
    expect(await open({ kind: "sponsorship", amountCents: 1.5, interval: "once" }, VISIT)).toMatchObject({
      code: "invalid_sponsorship_amount",
    });
    expect(seen).toEqual([]);
  });

  test("opening spends the caller's checkout allowance", async () => {
    const t = newBackend();
    const { ownerId, instanceId } = await seed(t);
    const args = { purchase: { kind: "pack", instanceId } as const, visitKey: VISIT };
    for (let n = 0; n < ACTION_LIMITS.billingCheckoutStart.capacity; n++) {
      await as(t, ownerId).action(api.embeddedCheckout.open, args);
    }
    expect(await errorData(as(t, ownerId).action(api.embeddedCheckout.open, args))).toMatchObject({
      code: "rate_limited",
    });
  });
});

describe("acceptTerms", () => {
  test("is recorded for the purchase's owner", async () => {
    const t = newBackend();
    const { ownerId, accountId, instanceId } = await seed(t);
    answer = { status: 204, body: null };
    const accept = (purchase: Purchase) =>
      as(t, ownerId).action(api.embeddedCheckout.acceptTerms, { purchase, checkoutId: "c1" });
    expect(await accept({ kind: "pack", instanceId })).toBeNull();
    expect(await accept({ kind: "sponsorship", amountCents: 10_000, interval: "once" })).toBeNull();
    expect(seen.map(({ path, key }) => [path, key])).toEqual([
      [`/v1/billing/checkouts/c1/terms-acceptance?accountId=${accountId}`, "Bearer org-key"],
      [`/v1/billing/checkouts/c1/terms-acceptance?userId=${ownerId}`, "Bearer user-key"],
    ]);
  });

  test("an admin cannot accept for the organization", async () => {
    const t = newBackend();
    const { adminId, instanceId } = await seed(t);
    expect(
      await errorData(
        as(t, adminId).action(api.embeddedCheckout.acceptTerms, {
          purchase: { kind: "pack", instanceId: instanceId as Id<"instances"> },
          checkoutId: "c1",
        })
      )
    ).toMatchObject({ code: "not_authorized" });
    expect(seen).toEqual([]);
  });
});
