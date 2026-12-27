import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ConvexError } from "convex/values";
import { billingConvexError } from "../billingCommands";
import {
  BILLING_CLIENT,
  billingConfigFromEnv,
  checkoutIdempotencyKey,
  ensureIdempotencyKey,
  HttpBillingClient,
  marketplaceCheckoutIdempotencyKey,
} from "./billingClient";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

interface Seen {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function plane(status: number, body: unknown): Seen[] {
  const seen: Seen[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
  return seen;
}

const client = new HttpBillingClient({ baseUrl: "https://plane.test", orgKey: "org-key", userKey: "user-key" });
const TERMS = { accountId: "acc1", tier: "pro", interval: "year", promotionCode: "SAVE" } as const;

describe("idempotency keys", () => {
  const WINDOW = BILLING_CLIENT.checkoutKeyWindowMs;

  test("ensure is one key per org", () => {
    expect(ensureIdempotencyKey("acc1")).toBe("ensure:acc1");
  });

  test("a checkout key is stable inside a window and across retries", async () => {
    const start = 5 * WINDOW;
    expect(await checkoutIdempotencyKey(TERMS, start)).toBe(await checkoutIdempotencyKey(TERMS, start + WINDOW - 1));
  });

  test.each([
    ["the next window", { ...TERMS }, 6 * WINDOW],
    ["another plan", { ...TERMS, tier: "starter" as const }, 5 * WINDOW],
    ["another interval", { ...TERMS, interval: "month" as const }, 5 * WINDOW],
    ["another code", { ...TERMS, promotionCode: "OTHER" }, 5 * WINDOW],
    ["another org", { ...TERMS, accountId: "acc2" }, 5 * WINDOW],
  ])("differs for %s", async (_name, terms, at) => {
    expect(await checkoutIdempotencyKey(terms, at)).not.toBe(await checkoutIdempotencyKey(TERMS, 5 * WINDOW));
  });
});

describe("long promotion codes", () => {
  const long = { ...TERMS, promotionCode: "X".repeat(500) };

  test("keep the key under 255 characters and stable across retries", async () => {
    const key = await checkoutIdempotencyKey(long, 0);
    expect(key.length).toBeLessThan(255);
    expect(await checkoutIdempotencyKey(long, 1)).toBe(key);
  });

  test("still tell two long codes apart", async () => {
    const other = { ...long, promotionCode: `${long.promotionCode}Y` };
    expect(await checkoutIdempotencyKey(other, 0)).not.toBe(await checkoutIdempotencyKey(long, 0));
  });
});

describe("config", () => {
  const URL = "https://p.test//";

  test("needs a URL and trims trailing slashes", () => {
    expect(billingConfigFromEnv({ MAINTENANCE_BILLING_ORG_KEY: "o", MAINTENANCE_BILLING_USER_KEY: "u" })).toBeNull();
    expect(
      billingConfigFromEnv({
        MAINTENANCE_API_URL: URL,
        MAINTENANCE_BILLING_ORG_KEY: "o",
        MAINTENANCE_BILLING_USER_KEY: "u",
      })
    ).toEqual({ baseUrl: "https://p.test", orgKey: "o", userKey: "u" });
  });

  test("is unconfigured with no key at all", () => {
    expect(billingConfigFromEnv({ MAINTENANCE_API_URL: URL })).toBeNull();
  });

  test.each([
    ["the user key", { MAINTENANCE_BILLING_ORG_KEY: "o" }, "MAINTENANCE_BILLING_USER_KEY"],
    ["the org key", { MAINTENANCE_BILLING_USER_KEY: "u" }, "MAINTENANCE_BILLING_ORG_KEY"],
    [
      "the org key beside the old key",
      { MAINTENANCE_BILLING_USER_KEY: "u", MAINTENANCE_API_KEY: "k" },
      "MAINTENANCE_BILLING_ORG_KEY",
    ],
  ])("fails fast when only one owner key is set: missing %s", (_name, keys, missing) => {
    expect(() => billingConfigFromEnv({ MAINTENANCE_API_URL: URL, ...keys })).toThrow(missing);
  });

  test("the old key serves both owners while the owner keys are unset, and says so once", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const env = { MAINTENANCE_API_URL: URL, MAINTENANCE_API_KEY: "k" };
      const expected = { baseUrl: "https://p.test", orgKey: "k", userKey: "k" };
      expect(billingConfigFromEnv(env)).toEqual(expected);
      expect(billingConfigFromEnv(env)).toEqual(expected);
      expect(warn.mock.calls.length).toBeLessThanOrEqual(1);
      expect(JSON.stringify(warn.mock.calls)).not.toContain('"k"');
    } finally {
      warn.mockRestore();
    }
  });

  test("owner keys win over the old key", () => {
    expect(
      billingConfigFromEnv({
        MAINTENANCE_API_URL: URL,
        MAINTENANCE_API_KEY: "old",
        MAINTENANCE_BILLING_ORG_KEY: "o",
        MAINTENANCE_BILLING_USER_KEY: "u",
      })
    ).toEqual({ baseUrl: "https://p.test", orgKey: "o", userKey: "u" });
  });
});

describe("which key a call carries", () => {
  const calls: [string, () => Promise<unknown>, string | undefined][] = [
    ["ensure", () => client.ensure("acc1"), "Bearer org-key"],
    ["reportEnsureMiss", () => client.reportEnsureMiss("acc1", "down"), "Bearer org-key"],
    ["startCheckout", () => client.startCheckout({ ...TERMS, idempotencyKey: "k" }), "Bearer org-key"],
    [
      "startMarketplaceCheckout",
      () => client.startMarketplaceCheckout({ accountId: "acc1", intentId: "i", idempotencyKey: "k" }),
      "Bearer org-key",
    ],
    [
      "startAwakePackCheckout",
      () => client.startAwakePackCheckout({ accountId: "acc1", idempotencyKey: "k" }),
      "Bearer org-key",
    ],
    ["openPortal", () => client.openPortal("acc1"), "Bearer org-key"],
    ["listInvoices", () => client.listInvoices("acc1"), "Bearer org-key"],
    ["listPurchases", () => client.listPurchases("acc1"), "Bearer org-key"],
    ["billingSettings", () => client.billingSettings("acc1"), "Bearer org-key"],
    ["updateBillingEmail", () => client.updateBillingEmail("acc1", "a@x.test"), "Bearer org-key"],
    ["setPlanCancellation", () => client.setPlanCancellation("acc1", true), "Bearer org-key"],
    ["planPaymentMethodSession", () => client.planPaymentMethodSession("acc1", "https://x.test"), "Bearer org-key"],
    ["lookupPromotionCode", () => client.lookupPromotionCode("SAVE"), "Bearer org-key"],
    ["checkoutState", () => client.checkoutState("c1", "acc1"), "Bearer org-key"],
    ["planPrices", () => client.planPrices(), undefined],
    ["sponsorshipTerms", () => client.sponsorshipTerms(), "Bearer user-key"],
    [
      "startSponsorshipCheckout",
      () =>
        client.startSponsorshipCheckout({
          userId: "u1",
          amountCents: 500,
          interval: "month",
          returnUrl: "https://x.test",
          idempotencyKey: "k",
        }),
      "Bearer user-key",
    ],
    ["listSponsorships", () => client.listSponsorships("u1"), "Bearer user-key"],
    ["changeSponsorshipAmount", () => client.changeSponsorshipAmount("u1", "s1", 700), "Bearer user-key"],
    ["cancelSponsorship", () => client.cancelSponsorship("u1", "s1", true), "Bearer user-key"],
    [
      "sponsorshipPaymentMethodSession",
      () => client.sponsorshipPaymentMethodSession("u1", "s1", "https://x.test"),
      "Bearer user-key",
    ],
    ["sponsorshipCheckoutState", () => client.sponsorshipCheckoutState("c1", "u1"), "Bearer user-key"],
  ];

  test.each(calls)("%s", async (_name, call, authorization) => {
    const seen = plane(200, {});
    await call();
    expect(seen[0]?.headers.authorization).toBe(authorization);
  });
});

describe("requests", () => {
  test("startCheckout sends the plane's body, bearer key and Idempotency-Key", async () => {
    const seen = plane(200, { url: "https://pay.example/1", checkoutId: "c1" });
    const result = await client.startCheckout({ ...TERMS, idempotencyKey: "k1" });
    expect(result).toEqual({ ok: true, value: { url: "https://pay.example/1", checkoutId: "c1" } });
    expect(seen[0]).toMatchObject({
      url: "https://plane.test/v1/billing/accounts/acc1/checkouts",
      method: "POST",
      headers: { authorization: "Bearer org-key", "idempotency-key": "k1" },
      body: { plan: "pro", interval: "year", promotionCode: "SAVE" },
    });
  });

  test("ensure accepts 201 and 200 alike", async () => {
    const seen = plane(201, { accountId: "acc1", version: 1, plan: "starter" });
    expect(await client.ensure("acc1")).toEqual({ ok: true, value: { accountId: "acc1", version: 1 } });
    expect(seen[0]?.headers["idempotency-key"]).toBe("ensure:acc1");
  });

  test("reportEnsureMiss posts the reason to the org's ensure-miss route", async () => {
    const seen = plane(200, { ownerType: "org", ownerId: "acc1", attempts: 2 });
    expect(await client.reportEnsureMiss("acc1", "down")).toEqual({ ok: true, value: { attempts: 2 } });
    expect(seen[0]).toMatchObject({
      url: "https://plane.test/v1/billing/accounts/org/acc1/ensure-miss",
      method: "POST",
      body: { reason: "down" },
    });
  });

  test("openPortal sends no key and no body", async () => {
    const seen = plane(200, { url: "https://pay.example/portal" });
    await client.openPortal("acc1");
    expect(seen[0]?.url).toBe("https://plane.test/v1/billing/accounts/acc1/portal-sessions");
    expect(seen[0]?.headers["idempotency-key"]).toBeUndefined();
    expect(seen[0]?.body).toBeUndefined();
  });

  test("invoices come back with epoch-millisecond periods", async () => {
    plane(200, {
      invoices: [
        { id: "in_1", periodStart: "2026-11-01T00:00:00.000Z", amountCents: 3000, status: "paid", hostedUrl: null },
      ],
    });
    expect(await client.listInvoices("acc1")).toEqual({
      ok: true,
      value: [
        {
          id: "in_1",
          periodStart: Date.UTC(2026, 10, 1),
          amountCents: 3000,
          status: "paid",
          hostedUrl: null,
          pdfUrl: null,
        },
      ],
    });
  });

  test("purchases come back with epoch-millisecond times", async () => {
    const purchase = {
      id: "p1",
      kind: "awake_pack",
      hours: 50,
      listingName: null,
      amountCents: 500,
      status: "paid",
      receiptUrl: null,
    };
    const seen = plane(200, { purchases: [{ ...purchase, paidAt: "2026-11-01T00:00:00.000Z" }] });
    expect(await client.listPurchases("acc1")).toMatchObject({
      ok: true,
      value: [{ ...purchase, paidAt: Date.UTC(2026, 10, 1) }],
    });
    expect(seen[0]).toMatchObject({ url: "https://plane.test/v1/billing/accounts/acc1/purchases", method: "GET" });
  });

  test("startMarketplaceCheckout sends the intent and its Idempotency-Key", async () => {
    const seen = plane(200, { url: "https://pay.example/m", checkoutId: "c9" });
    expect(
      await client.startMarketplaceCheckout({ accountId: "acc1", intentId: "pi_1", idempotencyKey: "k9" })
    ).toEqual({ ok: true, value: { url: "https://pay.example/m", checkoutId: "c9" } });
    expect(seen[0]).toMatchObject({
      url: "https://plane.test/v1/billing/accounts/acc1/marketplace-checkouts",
      method: "POST",
      headers: { "idempotency-key": "k9" },
      body: { intentId: "pi_1" },
    });
  });

  test("startAwakePackCheckout asks for one pack under the caller's Idempotency-Key", async () => {
    const seen = plane(200, { url: "https://pay.example/p", checkoutId: "c5" });
    expect(await client.startAwakePackCheckout({ accountId: "acc1", idempotencyKey: "k5" })).toEqual({
      ok: true,
      value: { url: "https://pay.example/p", checkoutId: "c5" },
    });
    expect(seen[0]).toMatchObject({
      url: "https://plane.test/v1/billing/accounts/acc1/awake-pack-checkouts",
      method: "POST",
      headers: { "idempotency-key": "k5" },
      body: { packs: 1 },
    });
  });

  test("a long intent id is hashed into the marketplace checkout key", async () => {
    const window = BILLING_CLIENT.checkoutKeyWindowMs;
    const short = await marketplaceCheckoutIdempotencyKey({ accountId: "acc1", intentId: "pi_1" }, window + 5);
    expect(short).toBe(`marketplace-checkout:acc1:pi_1:${window}`);
    const long = await marketplaceCheckoutIdempotencyKey({ accountId: "acc1", intentId: "x".repeat(255) }, window);
    expect(long).toMatch(/^marketplace-checkout:acc1:sha256-[0-9a-f]{64}:\d+$/);
  });

  test("checkoutState asks for the checkout as the org it is for", async () => {
    const seen = plane(200, { id: "c1", accountId: "acc 1", purposeKind: "marketplace", state: "needs_review" });
    expect(await client.checkoutState("c1", "acc 1")).toEqual({
      ok: true,
      value: { id: "c1", accountId: "acc 1", state: "needs_review" },
    });
    expect(seen[0]?.url).toBe("https://plane.test/v1/billing/checkouts/c1?accountId=acc%201");
  });

  test("an unknown promotion code is null, not an error", async () => {
    const seen = plane(404, { error: { code: "promotion_code_not_found", message: "No active promotion code x." } });
    expect(await client.lookupPromotionCode(" x y ")).toEqual({ ok: true, value: null });
    expect(seen[0]?.url).toBe("https://plane.test/v1/billing/promotion-codes/x%20y");
  });
});

describe("error mapping", () => {
  test.each([
    [409, "already_subscribed"],
    [409, "subscription_exists"],
    [409, "suspended_by_operator"],
    [409, "checkout_in_progress"],
    [409, "no_customer"],
    [404, "subscription_not_found"],
    [503, "payment_unavailable"],
    [502, "payment_refused"],
    [422, "invalid_return_url"],
    [409, "sponsorship_canceled"],
    [502, "payment_request_invalid"],
  ])("%d %s keeps the plane's code", async (status, code) => {
    plane(status, { error: { code, message: "m" } });
    expect(await client.openPortal("acc1")).toEqual({ ok: false, error: { code, message: "m" } });
  });

  test.each([
    [401, "<html>nope</html>", "unauthorized"],
    [403, { error: { code: "forbidden", message: "scope" } }, "unauthorized"],
    [400, "", "bad_request"],
    [503, "<html>", "payment_unavailable"],
    [500, "boom", "unexpected_response"],
  ])("%d with an unknown body is %s", async (status, body, code) => {
    plane(status, body);
    const result = await client.openPortal("acc1");
    expect(result).toMatchObject({ ok: false, error: { code } });
  });

  test("an answer of the wrong shape is unexpected_response", async () => {
    plane(200, { nope: true });
    expect(await client.openPortal("acc1")).toMatchObject({ ok: false, error: { code: "unexpected_response" } });
  });

  test("a network failure or timeout is unreachable", async () => {
    globalThis.fetch = (async () => {
      throw new DOMException("timed out", "TimeoutError");
    }) as typeof fetch;
    expect(await client.openPortal("acc1")).toMatchObject({ ok: false, error: { code: "unreachable" } });
  });

  test("the portal sees friendly wording for every code, never the plane's own", () => {
    const refusal = billingConvexError({ code: "suspended_by_operator", message: "plane words" });
    expect(refusal).toBeInstanceOf(ConvexError);
    expect(refusal.data).toEqual({
      code: "suspended_by_operator",
      message: "Your account is suspended. Contact woofx3 support.",
    });
    for (const code of ["subscription_not_found", "unreachable", "payment_unavailable"] as const) {
      const { message } = billingConvexError({ code, message: "plane words" }).data;
      expect(message).toMatch(/try again/i);
    }
    expect(billingConvexError({ code: "exempt", message: "plane words" }).data.message).toMatch(/complimentary/);
    expect(billingConvexError({ code: "unexpected_response", message: "answered 409" }).data.message).not.toContain(
      "409"
    );
  });

  test("a refusal code the client does not know becomes unexpected_response", async () => {
    plane(409, { error: { code: "brand_new_refusal", message: "plane words" } });
    expect(await client.openPortal("acc1")).toMatchObject({ ok: false, error: { code: "unexpected_response" } });
  });

  test("an unreachable plane's error carries no fetch internals", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed: ECONNREFUSED 10.0.0.1");
    }) as typeof fetch;
    const result = await client.openPortal("acc1");
    expect(JSON.stringify(result)).not.toContain("ECONNREFUSED");
  });
});

describe("boundary", () => {
  const sources = ["billingClient.ts", "billingClient.fakes.ts", "../billingCommands.ts"].map((file) =>
    readFileSync(new URL(file, import.meta.url), "utf8")
  );

  test("the billing path names no payment provider", () => {
    for (const source of sources) {
      expect(source).not.toMatch(/stripe/i);
    }
  });
});

describe("provider URLs", () => {
  const calls: [string, () => Promise<unknown>][] = [
    ["startCheckout", () => client.startCheckout({ ...TERMS, idempotencyKey: "k" })],
    [
      "startMarketplaceCheckout",
      () => client.startMarketplaceCheckout({ accountId: "acc1", intentId: "i", idempotencyKey: "k" }),
    ],
    ["startAwakePackCheckout", () => client.startAwakePackCheckout({ accountId: "acc1", idempotencyKey: "k" })],
    ["openPortal", () => client.openPortal("acc1")],
    [
      "startSponsorshipCheckout",
      () =>
        client.startSponsorshipCheckout({
          userId: "u",
          kind: "one_time",
          amountCents: 500,
          returnUrl: "https://x.test/r",
          idempotencyKey: "k",
        } as never),
    ],
    ["sponsorshipPaymentMethodSession", () => client.sponsorshipPaymentMethodSession("u", "s", "https://x.test/r")],
  ];

  test.each(calls)("%s passes an https URL through", async (_name, call) => {
    plane(200, { url: "https://checkout.stripe.com/c/1", checkoutId: "c1" });
    expect(await call()).toMatchObject({ ok: true, value: { url: "https://checkout.stripe.com/c/1" } });
  });

  test.each(calls)("%s refuses a script URL as unexpected_response", async (_name, call) => {
    plane(200, { url: "javascript:alert(1)", checkoutId: "c1" });
    expect(await call()).toMatchObject({ ok: false, error: { code: "unexpected_response" } });
  });
});
