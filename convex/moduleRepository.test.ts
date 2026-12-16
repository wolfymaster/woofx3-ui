import { describe, expect, test } from "bun:test";
import { api } from "./_generated/api";
import { newBackend } from "./lib/convexTest.testing";
import { MODULE_ARCHIVE_MAX_BYTES } from "./lib/moduleArchive";

async function seedOwnedEngine(t: ReturnType<typeof newBackend>) {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Wolfy" });
    const accountId = await ctx.db.insert("accounts", { name: "Wolfy Streams", ownerId: userId, createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId, role: "owner", createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "managed",
      url: "https://managed.test",
      hosting: "managed",
      clientId: "client-managed",
      createdAt: 1,
    });
    await ctx.db.insert("instanceMembers", { instanceId, userId, role: "owner" });
    return { userId, instanceId };
  });
}

const manifest = { id: "obs" };

describe("moduleRepository.uploadAndDeliver archive size", () => {
  test("refuses an archive over the cap, deletes it and records no module", async () => {
    const t = newBackend();
    const { userId, instanceId } = await seedOwnedEngine(t);
    const archiveKey = await t.run((ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(MODULE_ARCHIVE_MAX_BYTES + 1)]))
    );
    const as = t.withIdentity({ subject: `${userId}|session` });
    const answer = await as.mutation(api.moduleRepository.uploadAndDeliver, {
      instanceId,
      moduleKey: "obs:1.0.0:abc",
      name: "OBS",
      description: "",
      version: "1.0.0",
      tags: [],
      manifest,
      archiveKey,
    });
    expect(answer).toMatchObject({ delivered: false, refusal: expect.stringContaining("limited to 50 MB") });
    const { stored, modules } = await t.run(async (ctx) => ({
      stored: await ctx.db.system.get(archiveKey),
      modules: await ctx.db.query("moduleRepository").collect(),
    }));
    expect(stored).toBeNull();
    expect(modules).toEqual([]);
  });

  test("accepts an archive at the cap", async () => {
    const t = newBackend();
    const { userId, instanceId } = await seedOwnedEngine(t);
    const archiveKey = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(MODULE_ARCHIVE_MAX_BYTES)])));
    const as = t.withIdentity({ subject: `${userId}|session` });
    const answer = await as.mutation(api.moduleRepository.uploadAndDeliver, {
      instanceId,
      moduleKey: "obs:1.0.0:abc",
      name: "OBS",
      description: "",
      version: "1.0.0",
      tags: [],
      manifest,
      archiveKey,
    });
    expect(answer).toEqual({ delivered: true });
  });
});
