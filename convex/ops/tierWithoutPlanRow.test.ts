import { describe, expect, test } from "bun:test";
import { internal } from "../_generated/api";
import { newBackend } from "../lib/convexTest.testing";
import { awakeHoursDto } from "./awakeHours";

async function seedBasicOrgWithoutPlanRow(t: ReturnType<typeof newBackend>) {
  return t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Basic Org", ownerId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example.com",
      hosting: "managed",
      createdAt: 1,
    });
    await ctx.db.insert("orgBilling", {
      accountId,
      version: 1,
      tier: "basic",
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
      overrides: { addFeatures: [], removeFeatures: [], limits: [] },
      updatedAt: 1,
    });
    return { accountId, instanceId };
  });
}

describe("an org on a tier with no plan row", () => {
  test("the ops organization list still answers, with no plan", async () => {
    const t = newBackend();
    const { accountId } = await seedBasicOrgWithoutPlanRow(t);
    const result = await t.query(internal.ops.reads.searchAccounts, { cursor: null });
    expect(result.page.map((account) => account.id)).toContain(accountId);
  });

  test("the awake-hours read answers with the code defaults", async () => {
    const t = newBackend();
    const { instanceId } = await seedBasicOrgWithoutPlanRow(t);
    const dto = await t.run(async (ctx) => {
      const instance = await ctx.db.get(instanceId);
      if (instance === null) {
        throw new Error("seeded instance is missing");
      }
      return awakeHoursDto(ctx, instance);
    });
    expect(dto).toEqual({ entitlement: null });
  });
});
