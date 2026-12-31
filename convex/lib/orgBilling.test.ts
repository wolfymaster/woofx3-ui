import { describe, expect, test } from "bun:test";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { assertNotSuspended, billingFor } from "../org/billing";
import { PLAN_SEEDS } from "../seeds/plans";
import { newBackend } from "./convexTest.testing";
import { accountEntitlements, orgSeatLimit } from "./entitlementAccess";
import { turnFlagOn } from "./featureFlags.testing";
import { upsertPlan } from "./plans";
import { SELF_HOSTED_FALLBACK_FLAG } from "./selfHostedFallback";

type Backend = ReturnType<typeof newBackend>;
type Standing = Doc<"orgBilling">["standing"];

const NOW = Date.UTC(2026, 10, 1);
const NO_OVERRIDES = { addFeatures: [], removeFeatures: [], limits: [] };

async function seedOrg(t: Backend): Promise<Id<"accounts">> {
  return t.run(async (ctx) => {
    for (const seed of PLAN_SEEDS) {
      await upsertPlan(ctx, seed, "test");
    }
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    return ctx.db.insert("accounts", { name: "Org", ownerId, createdAt: 1 });
  });
}

async function giveProjection(t: Backend, accountId: Id<"accounts">, projection: Partial<Doc<"orgBilling">> = {}) {
  await t.run((ctx) =>
    ctx.db.insert("orgBilling", {
      accountId,
      version: 1,
      tier: "starter",
      addOns: [],
      standing: "active",
      reason: null,
      trialEndsAt: null,
      graceEndsAt: null,
      periodEnd: null,
      interval: null,
      exemptUntil: null,
      spinDownAt: null,
      hasProviderSubscription: false,
      discount: null,
      overrides: NO_OVERRIDES,
      updatedAt: NOW,
      ...projection,
    })
  );
}

const entitlements = (t: Backend, accountId: Id<"accounts">) => t.run((ctx) => accountEntitlements(ctx, accountId));
const refusal = (t: Backend, accountId: Id<"accounts">) =>
  t
    .run((ctx) => assertNotSuspended(ctx, accountId))
    .then(
      () => null,
      (error: { data: { code: string } }) => error.data.code
    );

describe("standing drives the gates", () => {
  test.each<[Standing, boolean]>([
    ["trialing", true],
    ["active", true],
    ["past_due", true],
    ["payment_processing", true],
    ["payment_lapsed", true],
    ["exempt", true],
    ["suspended", false],
  ])("%s: usable is %p", async (standing, usable) => {
    const reason = standing === "suspended" || standing === "past_due" ? ("payment_failed" as const) : null;
    const t = newBackend();
    const accountId = await seedOrg(t);
    await giveProjection(t, accountId, { tier: "pro", standing, reason });
    expect(await refusal(t, accountId)).toBe(usable ? null : "org_suspended");
    const resolved = await entitlements(t, accountId);
    expect(resolved.plan?.key ?? null).toBe(usable ? "pro" : null);
    expect(resolved.features.includes("business")).toBe(usable);
    expect(resolved.subscription?.state).toBe(standing);
  });
});

describe("a projection with no tier keeps its standing", () => {
  test.each<[Standing, boolean]>([
    ["trialing", true],
    ["active", true],
    ["past_due", true],
    ["payment_processing", true],
    ["payment_lapsed", true],
    ["exempt", true],
    ["suspended", false],
  ])("%s: usable is %p, and no plan or add-on feature is granted", async (standing, usable) => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    const reason = standing === "suspended" || standing === "past_due" ? ("payment_failed" as const) : null;
    await giveProjection(t, accountId, {
      tier: null,
      standing,
      reason,
      trialEndsAt: standing === "trialing" || standing === "payment_processing" ? 111 : null,
      graceEndsAt: standing === "payment_lapsed" ? 222 : null,
      addOns: ["userPages"],
    });
    expect(await refusal(t, accountId)).toBe(usable ? null : "org_suspended");
    const resolved = await entitlements(t, accountId);
    expect(resolved.plan).toBeNull();
    expect(resolved.features).toEqual([]);
    expect(resolved.subscription).toMatchObject({ plan: null, state: standing, stateReason: reason });
  });

  test("a self-hosted-only org with a no-tier projection has no seat limit", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await t.run((ctx) =>
      ctx.db.insert("instances", {
        accountId,
        name: "Box",
        url: "https://b.example",
        hosting: "external",
        createdAt: 1,
      })
    );
    await giveProjection(t, accountId, { tier: null, standing: "trialing", trialEndsAt: 111 });
    expect(await t.run((ctx) => orgSeatLimit(ctx, accountId))).toBeNull();
  });

  test("a managed engine seats a no-tier org", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await t.run((ctx) =>
      ctx.db.insert("instances", { accountId, name: "Box", url: "https://b.example", hosting: "managed", createdAt: 1 })
    );
    await giveProjection(t, accountId, { tier: null, standing: "trialing", trialEndsAt: 111 });
    expect(await t.run((ctx) => orgSeatLimit(ctx, accountId))).not.toBeNull();
  });
});

describe("a hosted engine next to a self-hosted one once the plan is over", () => {
  test.each<["failed" | "stopped" | "deleted", string | undefined, "on" | "off", number | null]>([
    ["failed", undefined, "on", null],
    ["failed", "client", "on", 5],
    ["stopped", undefined, "on", 5],
    ["deleted", undefined, "on", null],
    ["deleted", "client", "on", null],
    ["failed", undefined, "off", 5],
    ["deleted", "client", "off", 5],
  ])("%s with client id %p and the fallback flag %s: the seat limit is %p", async (status, clientId, flag, limit) => {
    const t = newBackend();
    if (flag === "on") {
      await turnFlagOn(t, SELF_HOSTED_FALLBACK_FLAG);
    }
    const accountId = await seedOrg(t);
    await t.run(async (ctx) => {
      const engine = { accountId, name: "Box", url: "", createdAt: 1 };
      await ctx.db.insert("instances", { ...engine, hosting: "external" });
      const instanceId = await ctx.db.insert("instances", { ...engine, hosting: "managed", clientId });
      const account = await ctx.db.get(accountId);
      await ctx.db.insert("engineProvisioning", {
        instanceId,
        accountId,
        requestedBy: account?.ownerId as Id<"users">,
        slug: "org",
        status,
        steps: [],
        registrationToken: "token",
        registrationAttempts: 0,
        createdAt: 1,
        updatedAt: 1,
      });
    });
    await giveProjection(t, accountId, { standing: "suspended", reason: "no_payment_method" });
    expect(await t.run((ctx) => orgSeatLimit(ctx, accountId))).toBe(limit);
  });
});

describe("with and without a projection", () => {
  test("no projection row keeps the default-plan behaviour: no billing, no seat limit", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    expect(await t.run((ctx) => billingFor(ctx, accountId))).toBeNull();
    expect((await entitlements(t, accountId)).subscription).toBeNull();
    expect(await t.run((ctx) => orgSeatLimit(ctx, accountId))).toBeNull();
  });

  test("no projection row leaves a managed engine's gates open, as an org with no subscription had", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await t.run((ctx) =>
      ctx.db.insert("instances", { accountId, name: "Box", url: "https://b.example", hosting: "managed", createdAt: 1 })
    );
    expect(await t.query(internal.provisioningInternal.assertCanResumeEngine, { accountId })).toBeNull();
    expect((await entitlements(t, accountId)).subscription).toBeNull();
  });

  test("a projection alone seats the org, so its member limit applies", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await giveProjection(t, accountId, { tier: "starter" });
    expect(await t.run((ctx) => orgSeatLimit(ctx, accountId))).toBe(5);
  });

  test("trialing reports the trial end as the next billing date, active the period end", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await giveProjection(t, accountId, { standing: "trialing", trialEndsAt: 111, periodEnd: 222 });
    expect((await entitlements(t, accountId)).subscription?.nextBillingAt).toBe(111);
    await t.run(async (ctx) => {
      const row = await ctx.db.query("orgBilling").unique();
      await ctx.db.patch(row?._id as Id<"orgBilling">, { standing: "active" });
    });
    expect((await entitlements(t, accountId)).subscription?.nextBillingAt).toBe(222);
    await t.run(async (ctx) => {
      const row = await ctx.db.query("orgBilling").unique();
      await ctx.db.patch(row?._id as Id<"orgBilling">, { standing: "payment_processing" });
    });
    expect((await entitlements(t, accountId)).subscription?.nextBillingAt).toBe(111);
  });
});

describe("overrides and add-ons layer over the tier's plan", () => {
  test("add and remove features, and set a limit", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await giveProjection(t, accountId, {
      tier: "pro",
      overrides: {
        addFeatures: ["userPages"],
        removeFeatures: ["business"],
        limits: [{ key: "org.members", value: 12 }],
      },
    });
    const resolved = await entitlements(t, accountId);
    expect(resolved.features).toContain("userPages");
    expect(resolved.features).not.toContain("business");
    expect(resolved.features).toContain("marketplace.premiumIncluded");
    expect(resolved.limits["org.members"]).toBe(12);
    expect(resolved.limits["analytics.retentionDays"]).toBe(90);
  });

  test("keys code does not know are dropped", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await giveProjection(t, accountId, {
      overrides: { addFeatures: ["notAFeature"], removeFeatures: [], limits: [{ key: "notALimit", value: 1 }] },
    });
    const resolved = await entitlements(t, accountId);
    expect(resolved.features).not.toContain("notAFeature");
    expect(resolved.limits).not.toHaveProperty("notALimit");
  });

  test("overrides still apply while suspended", async () => {
    const t = newBackend();
    const accountId = await seedOrg(t);
    await giveProjection(t, accountId, {
      standing: "suspended",
      reason: "operator",
      overrides: { addFeatures: ["userPages"], removeFeatures: [], limits: [] },
    });
    expect((await entitlements(t, accountId)).features).toEqual(["userPages"]);
  });
});

test("assertCanResumeEngine follows a projection's standing", async () => {
  const t = newBackend();
  const accountId = await seedOrg(t);
  expect(await t.query(internal.provisioningInternal.assertCanResumeEngine, { accountId })).toBeNull();
  await giveProjection(t, accountId, { standing: "suspended", reason: "operator" });
  await expect(t.query(internal.provisioningInternal.assertCanResumeEngine, { accountId })).rejects.toThrow();
});
