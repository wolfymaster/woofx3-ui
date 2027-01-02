import { describe, expect, test } from "bun:test";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { newBackend } from "./lib/convexTest.testing";
import { turnFlagOn } from "./lib/featureFlags.testing";
import { SELF_HOSTED_FALLBACK_FLAG } from "./lib/selfHostedFallback";

type Backend = ReturnType<typeof newBackend>;
type Hosting = "managed" | "external";

async function seed(t: Backend) {
  return t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Wolfy" });
    const modId = await ctx.db.insert("users", { name: "Kit" });
    const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId, createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: ownerId, role: "owner", createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: modId, role: "member", createdAt: 1 });
    return { ownerId, modId, accountId };
  });
}

async function addEngine(
  t: Backend,
  accountId: Id<"accounts">,
  members: Id<"users">[],
  {
    hosting = "managed",
    createdAt = 1,
    registered = true,
    provisioning,
    lastEngineActivityAt,
  }: {
    hosting?: Hosting;
    createdAt?: number;
    registered?: boolean;
    provisioning?: Doc<"engineProvisioning">["status"];
    lastEngineActivityAt?: number;
  } = {}
): Promise<Id<"instances">> {
  return t.run(async (ctx) => {
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Engine",
      url: "https://e.example",
      hosting,
      createdAt,
      lastEngineActivityAt,
      ...(registered ? { clientId: `client-${createdAt}` } : {}),
    });
    for (const userId of members) {
      await ctx.db.insert("instanceMembers", { instanceId, userId, role: "member" });
    }
    if (provisioning !== undefined) {
      const requestedBy = members[0];
      if (requestedBy === undefined) {
        throw new Error("addEngine: a provisioning row needs a requesting member");
      }
      await ctx.db.insert("engineProvisioning", {
        instanceId,
        accountId,
        requestedBy,
        slug: `engine-${createdAt}`,
        status: provisioning,
        steps: [],
        registrationToken: "token",
        registrationAttempts: 0,
        createdAt,
        updatedAt: Date.now(),
      });
    }
    return instanceId;
  });
}

function as(t: Backend, userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|session` });
}

async function suspend(t: Backend, accountId: Id<"accounts">, exemptUntil: number | null = null) {
  await t.run(async (ctx) => {
    await ctx.db.insert("orgBilling", {
      accountId,
      version: 1,
      tier: "starter",
      addOns: [],
      standing: "suspended",
      reason: "no_payment_method",
      trialEndsAt: null,
      graceEndsAt: null,
      periodEnd: null,
      interval: null,
      exemptUntil,
      spinDownAt: null,
      hasProviderSubscription: false,
      discount: null,
      overrides: { addFeatures: [], removeFeatures: [], limits: [] },
      updatedAt: 1,
    });
  });
}

describe("access.entry", () => {
  test("a user with no engines is sent to create one in the org they own", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "createEngine",
      accountId,
      landing: "onboarding",
    });
  });

  test("someone with no engine onboards, unless they run woofx3 themselves or belong to another organization", async () => {
    const t = newBackend();
    const { ownerId, modId, accountId } = await seed(t);
    const landing = async (userId: Id<"users">) => {
      const entry = await as(t, userId).query(api.access.entry, { selectedInstanceId: null });
      return entry?.kind === "createEngine" ? entry.landing : null;
    };
    const newcomer = await t.run((ctx) => ctx.db.insert("users", { email: "new@example.com" }));
    expect(await landing(newcomer)).toBe("onboarding");
    // An organization with nothing in it is what an unpaid checkout leaves.
    expect(await landing(ownerId)).toBe("onboarding");
    expect(await landing(modId)).toBe("account");

    await t.run((ctx) =>
      ctx.db.insert("instances", { accountId, name: "Mine", url: "http://own", hosting: "external", createdAt: 1 })
    );
    expect(await landing(ownerId)).toBe("account");
  });

  test("a managed engine still being built is an engine to enter, with starting set", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const engine = await addEngine(t, accountId, [ownerId], {
      registered: false,
      provisioning: "provisioning",
    });
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "engine",
      instanceId: engine,
      starting: true,
    });
  });

  test("an engine whose build has not started is not an engine to enter", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    await addEngine(t, accountId, [ownerId], { registered: false });
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "createEngine",
      accountId,
      landing: "onboarding",
    });
  });

  test("a failed build is not an engine to enter", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    await addEngine(t, accountId, [ownerId], { registered: false, provisioning: "failed" });
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "createEngine",
      accountId,
      landing: "onboarding",
    });
  });

  test("a registered engine is enterable and is not starting", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const engine = await addEngine(t, accountId, [ownerId], { provisioning: "registered" });
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "engine",
      instanceId: engine,
      starting: false,
    });
  });

  test("an older registered engine is chosen over a newer one still starting", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const registered = await addEngine(t, accountId, [ownerId], { createdAt: 1 });
    await addEngine(t, accountId, [ownerId], { createdAt: 2, registered: false, provisioning: "provisioning" });
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "engine",
      instanceId: registered,
      starting: false,
    });
  });

  describe("a hosted engine that registered and is gone or going", () => {
    test.each([
      { status: "deleted", landing: "onboarding" },
      { status: "deprovisioning", landing: "account" },
    ] as const)("$status: does not open, and setup does not take it for working", async ({ status, landing }) => {
      const t = newBackend();
      const { ownerId, accountId } = await seed(t);
      const gone = await addEngine(t, accountId, [ownerId], { provisioning: status });
      const owner = as(t, ownerId);
      expect(await owner.query(api.access.entry, { selectedInstanceId: gone })).toEqual({
        kind: "createEngine",
        accountId,
        landing,
      });
      expect(await owner.query(api.setup.status, { instanceId: gone })).toMatchObject({
        engineRegistered: false,
        usernameNeeded: status === "deleted",
      });
      const [organization] = await owner.query(api.organizations.mine, {});
      expect(organization?.engines).toMatchObject([{ opens: false, status }]);
    });

    test("does not stand in the way of reconnecting a self-hosted one", async () => {
      const t = newBackend();
      const { ownerId, accountId } = await seed(t);
      const gone = await addEngine(t, accountId, [ownerId], { createdAt: 2, provisioning: "deleted" });
      const own = await addEngine(t, accountId, [ownerId], {
        hosting: "external",
        registered: false,
        lastEngineActivityAt: 5,
      });
      expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: gone })).toEqual({
        kind: "reconnect",
        instanceId: own,
      });
    });

    test("the migration drops only a deleted one's credentials", async () => {
      const t = newBackend();
      const { ownerId, accountId } = await seed(t);
      const gone = await addEngine(t, accountId, [ownerId], { provisioning: "deleted" });
      const works = await addEngine(t, accountId, [ownerId], { createdAt: 2, provisioning: "registered" });
      await t.mutation(internal.migrations.index.run, {
        fn: "migrations/deletedEngineCredentials:clearDeletedEngineCredentials",
      });
      const clientIdOf = (id: Id<"instances">) => t.run(async (ctx) => (await ctx.db.get(id))?.clientId);
      expect(await clientIdOf(gone)).toBeNull();
      expect(await clientIdOf(works)).toBe("client-2");
    });
  });

  test("a self-hosted engine from before engines had a hosting still counts, so its owner goes to their account", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const own = await addEngine(t, accountId, [ownerId], { registered: false });
    await t.run((ctx) => ctx.db.patch(own, { hosting: undefined }));
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toMatchObject({
      kind: "createEngine",
      landing: "account",
    });
  });

  describe("a self-hosted engine that lost its connection", () => {
    const lost = { hosting: "external", registered: false, lastEngineActivityAt: 5 } as const;

    test("is the owner's to reconnect, not a failed hosted engine's setup", async () => {
      const t = newBackend();
      const { ownerId, accountId } = await seed(t);
      const own = await addEngine(t, accountId, [ownerId], lost);
      const failed = await addEngine(t, accountId, [ownerId], {
        createdAt: 2,
        registered: false,
        provisioning: "failed",
      });
      for (const selectedInstanceId of [own, failed, null]) {
        expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId })).toEqual({
          kind: "reconnect",
          instanceId: own,
        });
      }
    });

    test("the selected one is reconnected when there are several", async () => {
      const t = newBackend();
      const { ownerId, accountId } = await seed(t);
      const older = await addEngine(t, accountId, [ownerId], lost);
      const newer = await addEngine(t, accountId, [ownerId], { ...lost, createdAt: 2 });
      const owner = as(t, ownerId);
      expect(await owner.query(api.access.entry, { selectedInstanceId: older })).toMatchObject({ instanceId: older });
      expect(await owner.query(api.access.entry, { selectedInstanceId: null })).toMatchObject({ instanceId: newer });
    });

    test("does not hold back an engine that opens", async () => {
      const t = newBackend();
      const { ownerId, accountId } = await seed(t);
      await addEngine(t, accountId, [ownerId], lost);
      const hosted = await addEngine(t, accountId, [ownerId], { provisioning: "registered" });
      expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toMatchObject({
        kind: "engine",
        instanceId: hosted,
      });
    });

    test("an invited moderator is not asked to reconnect it", async () => {
      const t = newBackend();
      const { ownerId, modId, accountId } = await seed(t);
      const own = await addEngine(t, accountId, [ownerId, modId], lost);
      expect(await as(t, modId).query(api.access.entry, { selectedInstanceId: own })).toEqual({
        kind: "createEngine",
        accountId: null,
        landing: "account",
      });
    });

    test("one that never reported is still first setup's", async () => {
      const t = newBackend();
      const { ownerId, accountId } = await seed(t);
      await addEngine(t, accountId, [ownerId], { hosting: "external", registered: false });
      expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: null })).toMatchObject({
        kind: "createEngine",
      });
    });
  });

  test("someone removed from their only engine, owning no org, creates an engine with none", async () => {
    const t = newBackend();
    const { ownerId, modId, accountId } = await seed(t);
    const engine = await addEngine(t, accountId, [ownerId, modId]);
    const mod = as(t, modId);
    expect(await mod.query(api.access.entry, { selectedInstanceId: engine })).toEqual({
      kind: "engine",
      instanceId: engine,
      starting: false,
    });
    await t.run(async (ctx) => {
      const rows = await ctx.db
        .query("instanceMembers")
        .withIndex("by_instance_user", (q) => q.eq("instanceId", engine).eq("userId", modId))
        .collect();
      for (const row of rows) {
        await ctx.db.delete(row._id);
      }
    });
    expect(await mod.query(api.access.entry, { selectedInstanceId: engine })).toEqual({
      kind: "createEngine",
      accountId: null,
      landing: "account",
    });
  });

  test("the selected engine wins, then the default, then the latest", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const older = await addEngine(t, accountId, [ownerId], { createdAt: 1 });
    const newer = await addEngine(t, accountId, [ownerId], { createdAt: 2 });
    const owner = as(t, ownerId);
    expect(await owner.query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "engine",
      instanceId: newer,
      starting: false,
    });
    await owner.mutation(api.userSettings.setDefaultEngine, { instanceId: older });
    expect(await owner.query(api.access.entry, { selectedInstanceId: null })).toEqual({
      kind: "engine",
      instanceId: older,
      starting: false,
    });
    expect(await owner.query(api.access.entry, { selectedInstanceId: newer })).toEqual({
      kind: "engine",
      instanceId: newer,
      starting: false,
    });
  });

  test("a stale default engine falls back to the latest one", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const stale = await addEngine(t, accountId, [ownerId], { createdAt: 1 });
    const kept = await addEngine(t, accountId, [ownerId], { createdAt: 0 });
    const owner = as(t, ownerId);
    await owner.mutation(api.userSettings.setDefaultEngine, { instanceId: stale });
    await t.run((ctx) => ctx.db.delete(stale));
    expect(await owner.query(api.access.entry, { selectedInstanceId: stale })).toEqual({
      kind: "engine",
      instanceId: kept,
      starting: false,
    });
  });

  test("a suspended org locks its hosted engine: the owner may reactivate, others ask the owner", async () => {
    const t = newBackend();
    const { ownerId, modId, accountId } = await seed(t);
    const engine = await addEngine(t, accountId, [ownerId, modId]);
    await suspend(t, accountId);
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: engine })).toEqual({
      kind: "suspended",
      instanceId: engine,
      reason: "no_payment_method",
      exempt: false,
      canManageBilling: true,
      ownerName: "Wolfy",
      openInstead: null,
    });
    expect(await as(t, modId).query(api.access.entry, { selectedInstanceId: engine })).toMatchObject({
      kind: "suspended",
      canManageBilling: false,
      ownerName: "Wolfy",
    });
  });

  test("a suspended org whose complimentary plan ended is marked exempt", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const engine = await addEngine(t, accountId, [ownerId]);
    await suspend(t, accountId, 1_000);
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: engine })).toMatchObject({
      kind: "suspended",
      reason: "no_payment_method",
      exempt: true,
    });
  });

  test("a suspended org's self-hosted engine stays open", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    const engine = await addEngine(t, accountId, [ownerId], { hosting: "external" });
    await suspend(t, accountId);
    expect(await as(t, ownerId).query(api.access.entry, { selectedInstanceId: engine })).toEqual({
      kind: "engine",
      instanceId: engine,
      starting: false,
    });
  });

  test("with both kinds in a suspended org, the self-hosted engine opens first and the paused one offers it", async () => {
    const t = newBackend();
    await turnFlagOn(t, SELF_HOSTED_FALLBACK_FLAG);
    const { ownerId, accountId } = await seed(t);
    const own = await addEngine(t, accountId, [ownerId], { hosting: "external" });
    const hosted = await addEngine(t, accountId, [ownerId], { createdAt: 2 });
    const owner = as(t, ownerId);
    await owner.mutation(api.userSettings.setDefaultEngine, { instanceId: hosted });
    expect(await owner.query(api.access.entry, { selectedInstanceId: null })).toMatchObject({ instanceId: hosted });
    await suspend(t, accountId);
    expect(await owner.query(api.access.entry, { selectedInstanceId: null })).toMatchObject({
      kind: "engine",
      instanceId: own,
    });
    expect(await owner.query(api.access.entry, { selectedInstanceId: hosted })).toMatchObject({
      kind: "suspended",
      instanceId: hosted,
      openInstead: { instanceId: own },
    });
  });

  test("with the fallback flag off, a paused default still opens to its lock and offers nothing", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seed(t);
    await addEngine(t, accountId, [ownerId], { hosting: "external" });
    const hosted = await addEngine(t, accountId, [ownerId], { createdAt: 2 });
    const owner = as(t, ownerId);
    await owner.mutation(api.userSettings.setDefaultEngine, { instanceId: hosted });
    await suspend(t, accountId);
    expect(await owner.query(api.access.entry, { selectedInstanceId: null })).toMatchObject({
      kind: "suspended",
      instanceId: hosted,
      openInstead: null,
    });
    expect(await owner.query(api.access.signInEngine, { lastUsedId: null })).toEqual({ instanceId: hosted });
  });

  test("signed out, there is no entry", async () => {
    const t = newBackend();
    expect(await t.query(api.access.entry, { selectedInstanceId: null })).toBeNull();
  });
});

describe("access.signInEngine", () => {
  async function bothKinds() {
    const t = newBackend();
    await turnFlagOn(t, SELF_HOSTED_FALLBACK_FLAG);
    const { ownerId, accountId } = await seed(t);
    const own = await addEngine(t, accountId, [ownerId], { hosting: "external" });
    const hosted = await addEngine(t, accountId, [ownerId], { createdAt: 2 });
    const owner = as(t, ownerId);
    const opens = async (lastUsedId: Id<"instances"> | null) =>
      (await owner.query(api.access.signInEngine, { lastUsedId }))?.instanceId;
    return { t, accountId, own, hosted, owner, opens };
  }

  test("is the default while it works, whatever was used last", async () => {
    const { own, hosted, owner, opens } = await bothKinds();
    await owner.mutation(api.userSettings.setDefaultEngine, { instanceId: hosted });
    expect(await opens(own)).toBe(hosted);
  });

  test("is the working engine when the default is paused", async () => {
    const { t, accountId, own, hosted, owner, opens } = await bothKinds();
    await owner.mutation(api.userSettings.setDefaultEngine, { instanceId: hosted });
    await suspend(t, accountId);
    expect(await opens(hosted)).toBe(own);
    expect(await opens(own)).toBe(own);
  });

  test("with no default, is the one used last unless it is paused", async () => {
    const { t, accountId, own, hosted, opens } = await bothKinds();
    expect(await opens(hosted)).toBe(hosted);
    await suspend(t, accountId);
    expect(await opens(hosted)).toBe(own);
  });

  test("leaves a paused default alone when nothing else works", async () => {
    const t = newBackend();
    await turnFlagOn(t, SELF_HOSTED_FALLBACK_FLAG);
    const { ownerId, accountId } = await seed(t);
    const hosted = await addEngine(t, accountId, [ownerId]);
    const owner = as(t, ownerId);
    await owner.mutation(api.userSettings.setDefaultEngine, { instanceId: hosted });
    await suspend(t, accountId);
    expect(await owner.query(api.access.signInEngine, { lastUsedId: hosted })).toEqual({ instanceId: hosted });
  });
});
