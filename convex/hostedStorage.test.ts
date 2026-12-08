import { describe, expect, test } from "bun:test";
import { internal } from "./_generated/api";
import { newBackend } from "./lib/convexTest.testing";
import { insertProjection } from "./lib/orgBilling.testing";
import { seedMissingTierPlans } from "./seeds/plans";

type Backend = ReturnType<typeof newBackend>;

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;
const BASIC_TOTAL = 20 * GiB;

/** A Basic org with one managed engine, as the plan seeds define Basic. */
async function seedBasicEngine(t: Backend) {
  return t.run(async (ctx) => {
    await seedMissingTierPlans(ctx, "test");
    const ownerId = await ctx.db.insert("users", { name: "Wolfy" });
    const accountId = await ctx.db.insert("accounts", { name: "Wolfy Streams", ownerId, createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: ownerId, role: "owner", createdAt: 1 });
    await insertProjection(ctx, accountId, { tier: "basic" });
    return ctx.db.insert("instances", {
      accountId,
      name: "managed",
      url: "https://managed.test",
      hosting: "managed",
      clientId: "client-managed",
      createdAt: 1,
    });
  });
}

describe("hostedStorage.reserve on Basic", () => {
  test("refuses an oversized upload by its declared size, before anything is stored", async () => {
    const t = newBackend();
    const instanceId = await seedBasicEngine(t);
    const reserved = await t.mutation(internal.hostedStorage.reserve, {
      instanceId,
      engineBytes: 0,
      readAt: Date.now(),
      size: 100 * GiB,
    });
    expect(reserved).toEqual({ refusal: "This file is 100 GB; this engine allows uploads of up to 10 MB each." });
  });

  test("refuses an upload past the plan's storage, pointing at an upgrade", async () => {
    const t = newBackend();
    const instanceId = await seedBasicEngine(t);
    const reserved = await t.mutation(internal.hostedStorage.reserve, {
      instanceId,
      engineBytes: BASIC_TOTAL - MiB,
      readAt: Date.now(),
      size: 2 * MiB,
    });
    expect(reserved).toEqual({
      refusal:
        "Uploading this would exceed this engine's 20 GB of media storage (1 MB left). Delete media you no longer need, or upgrade your plan in Billing for more room.",
    });
  });

  test("an engine already over its storage keeps its media but takes no more uploads", async () => {
    const t = newBackend();
    const instanceId = await seedBasicEngine(t);
    const reserved = await t.mutation(internal.hostedStorage.reserve, {
      instanceId,
      engineBytes: BASIC_TOTAL + GiB,
      readAt: Date.now(),
      size: 1,
    });
    expect(reserved).toHaveProperty("refusal");
    expect((reserved as { refusal: string }).refusal).toContain("upgrade your plan in Billing");
  });

  test("an upload that fits is reserved", async () => {
    const t = newBackend();
    const instanceId = await seedBasicEngine(t);
    const reserved = await t.mutation(internal.hostedStorage.reserve, {
      instanceId,
      engineBytes: 0,
      readAt: Date.now(),
      size: MiB,
    });
    expect(reserved).toHaveProperty("reservationId");
  });
});
