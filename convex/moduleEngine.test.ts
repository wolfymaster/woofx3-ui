import { expect, test } from "bun:test";
import { api } from "./_generated/api";
import { newBackend } from "./lib/convexTest.testing";

async function backendWithModule(credentials: { clientId?: string; clientSecret?: string } = {}) {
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
      ...credentials,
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
  return { args, as: t.withIdentity({ subject: `${userId}|session` }) };
}

test("refuses everything behind keep-or-remove while the flag is off", async () => {
  const { args, as } = await backendWithModule();
  const answers = { decisions: [], deleteSavedData: false };

  const refusal = "This feature isn't available yet";
  await expect(as.action(api.moduleEngine.planModuleRemoval, args)).rejects.toThrow(refusal);
  await expect(as.action(api.moduleEngine.listModuleItemVersions, args)).rejects.toThrow(refusal);
  await expect(as.action(api.moduleEngine.requestModuleUninstall, { ...args, answers })).rejects.toThrow(refusal);
  await expect(as.action(api.moduleEngine.requestModuleUninstall, args)).rejects.toThrow("not registered");
});

test("sends the uninstall to the engine", async () => {
  const { args, as } = await backendWithModule({ clientId: "client", clientSecret: "secret" });
  const sent: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(String(init?.body));
    return new Response("", { status: 503 });
  }, realFetch);
  try {
    await expect(as.action(api.moduleEngine.requestModuleUninstall, args)).rejects.toThrow();
  } finally {
    globalThis.fetch = realFetch;
  }
  expect(sent.join()).toContain("uninstallModule");
});
