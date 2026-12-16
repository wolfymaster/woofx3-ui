import { describe, expect, test } from "bun:test";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { newBackend } from "./lib/convexTest.testing";

const TWITCH = {
  id: "twitch",
  state: "connected",
  linked: true,
  scopes: ["moderator:manage:banned_users"],
  actions: ["moderation.timeout"],
};

async function seed() {
  const t = newBackend();
  const ids = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Wolfy" });
    const outsiderId = await ctx.db.insert("users", { name: "Kit" });
    const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Engine",
      url: "https://e.example",
      hosting: "managed",
      createdAt: 1,
    });
    await ctx.db.insert("instanceMembers", { instanceId, userId: ownerId, role: "admin" });
    return { ownerId, outsiderId, instanceId };
  });
  return { t, ...ids };
}

async function store(t: Awaited<ReturnType<typeof seed>>["t"], instanceId: Id<"instances">, platforms: unknown[]) {
  await t.mutation(internal.platformAccess.store, { instanceId, platforms: platforms as never, fetchedAt: 1 });
}

describe("platformAccess.get", () => {
  test("answers a member with the stored platforms and their own role", async () => {
    const { t, ownerId, instanceId } = await seed();
    await store(t, instanceId, [TWITCH]);

    const facts = await t.withIdentity({ subject: `${ownerId}|session` }).query(api.platformAccess.get, { instanceId });

    expect(facts).toEqual({ role: "admin", platforms: [TWITCH] });
  });

  test("replaces the stored answer rather than adding a second", async () => {
    const { t, ownerId, instanceId } = await seed();
    await store(t, instanceId, [TWITCH]);
    await store(t, instanceId, [{ ...TWITCH, state: "degraded" }]);

    const facts = await t.withIdentity({ subject: `${ownerId}|session` }).query(api.platformAccess.get, { instanceId });

    expect(facts?.platforms).toEqual([{ ...TWITCH, state: "degraded" }]);
  });

  test("leaves out a platform or state this build does not know", async () => {
    const { t, ownerId, instanceId } = await seed();
    await store(t, instanceId, [TWITCH, { ...TWITCH, id: "mixer" }, { ...TWITCH, state: "dreaming" }]);

    const facts = await t.withIdentity({ subject: `${ownerId}|session` }).query(api.platformAccess.get, { instanceId });

    expect(facts?.platforms).toEqual([TWITCH]);
  });

  test("answers null before the engine reports, to a non-member, and when signed out", async () => {
    const { t, ownerId, outsiderId, instanceId } = await seed();
    expect(
      await t.withIdentity({ subject: `${ownerId}|session` }).query(api.platformAccess.get, { instanceId })
    ).toBeNull();

    await store(t, instanceId, [TWITCH]);
    expect(
      await t.withIdentity({ subject: `${outsiderId}|session` }).query(api.platformAccess.get, { instanceId })
    ).toBeNull();
    expect(await t.query(api.platformAccess.get, { instanceId })).toBeNull();
  });
});
