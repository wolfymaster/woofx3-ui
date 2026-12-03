import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalQuery } from "./_generated/server";
import { type AwakeHoursMeter, awakeHoursMeter, entitledHours } from "./lib/awakeHours";
import { accountEntitlements } from "./lib/entitlementAccess";
import { getAwakeHours, isMaintenanceConfigured } from "./lib/maintenanceClient";
import { requireActionInAction } from "./org/policy";

/** The plan whose engines sleep and have an hours meter; no other plan is shown one. */
const METERED_PLAN_KEY = "basic";

export interface AwakeHoursContext {
  plan: string | null;
  /** Absent when neither the engine nor its plan sets hours; null is unlimited. */
  entitled?: number | null;
  maintenanceEngineId: string | null;
}

export const context = internalQuery({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<AwakeHoursContext | null> => {
    const instance = await ctx.db.get(instanceId);
    if (!instance || instance.hosting !== "managed") {
      return null;
    }
    const entitlements = await accountEntitlements(ctx, instance.accountId);
    const row = await ctx.db
      .query("engineProvisioning")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .first();
    const entitled = entitledHours(entitlements, instance.awakeHoursOverride);
    return {
      plan: entitlements.plan?.key ?? null,
      ...(entitled === undefined ? {} : { entitled }),
      maintenanceEngineId: row?.maintenanceEngineId ?? null,
    };
  },
});

/**
 * The awake-hours meter of a managed engine, for the engine page. Null for
 * every engine that has none: self-hosted, any plan but Basic, or an engine
 * maintenance does not meter.
 */
export const read = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<AwakeHoursMeter | null> => {
    await requireActionInAction(ctx, { engine: instanceId }, "viewEngine");
    if (!isMaintenanceConfigured()) {
      return null;
    }
    const found = await ctx.runQuery(internal.awakeHours.context, { instanceId });
    if (found === null || found.plan !== METERED_PLAN_KEY || found.maintenanceEngineId === null) {
      return null;
    }
    const reading = await getAwakeHours(found.maintenanceEngineId);
    return reading === null ? null : awakeHoursMeter(reading, found.entitled);
  },
});
