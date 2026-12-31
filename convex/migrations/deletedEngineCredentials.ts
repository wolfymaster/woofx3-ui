import { migrations } from "./index";

/**
 * Drops the credentials an instance kept from a hosted engine that was deleted
 * before `engine.deleted` cleared them, so setup can build it a new one.
 */
export const clearDeletedEngineCredentials = migrations.define({
  table: "engineProvisioning",
  migrateOne: async (ctx, row) => {
    const instance = row.status === "deleted" ? await ctx.db.get(row.instanceId) : null;
    if (instance?.clientId) {
      await ctx.db.patch(instance._id, { clientId: undefined, clientSecret: undefined, webhookSecret: undefined });
    }
  },
});
