import { expect, test } from "bun:test";
import { api } from "./_generated/api";
import { newBackend } from "./lib/convexTest.testing";

test("what a newer version stored is accepted, and listed under the default category", async () => {
  const t = newBackend();
  const { instanceId, userId } = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Acct", ownerId, createdAt: 1 });
    const instance = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example",
      hosting: "managed",
      createdAt: 1,
    });
    await ctx.db.insert("instanceMembers", { instanceId: instance, userId: ownerId, role: "member" });
    const definition = {
      name: "Follow",
      description: "",
      color: "gray",
      icon: "Zap",
      resourceKind: "acme:counter",
      internal: false,
      lookup: false,
      alsoOutsideApp: true,
      label: "Follow",
    };
    await ctx.db.insert("triggerDefinitions", { ...definition, slug: "follow", event: "follow.received" });
    await ctx.db.insert("actionDefinitions", { ...definition, slug: "say" });
    await ctx.db.insert("instanceTriggers", { instanceId: instance, triggerId: "follow" });
    await ctx.db.insert("instanceActions", { instanceId: instance, actionId: "say" });
    return { instanceId: instance, userId: ownerId };
  });
  const catalog = await t.withIdentity({ subject: `${userId}|session` }).query(api.workflowCatalog.get, { instanceId });
  expect(catalog?.triggers.map(({ category }) => category)).toEqual(["General"]);
  expect(catalog?.actions.map(({ category }) => category)).toEqual(["General"]);
});
