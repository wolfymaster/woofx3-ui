import { expect, test } from "bun:test";
import { api } from "./_generated/api";
import { newBackend } from "./lib/convexTest.testing";

test("refuses everything behind keep-or-remove while the flag is off", async () => {
  const t = newBackend();
  const { args, userId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Acct", ownerId: userId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example",
      hosting: "managed",
      createdAt: 1,
    });
    await ctx.db.insert("instanceMembers", { instanceId, userId, role: "owner" });
    const moduleId = await ctx.db.insert("moduleRepository", {
      instanceId,
      name: "Hype Board",
      description: "",
      version: "1.0.0",
      tags: [],
      archiveKey: await ctx.storage.store(new Blob(["zip"])),
    });
    return { userId, args: { instanceId, moduleId } };
  });
  const as = t.withIdentity({ subject: `${userId}|session` });
  const answers = { decisions: [], deleteSavedData: false };

  const refusal = "This feature isn't available yet";
  await expect(as.action(api.moduleEngine.planModuleRemoval, args)).rejects.toThrow(refusal);
  await expect(as.action(api.moduleEngine.listModuleItemVersions, args)).rejects.toThrow(refusal);
  await expect(as.action(api.moduleEngine.requestModuleUninstall, { ...args, answers })).rejects.toThrow(refusal);
  await expect(as.action(api.moduleEngine.requestModuleUninstall, args)).rejects.toThrow("not registered");
});
