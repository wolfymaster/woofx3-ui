import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action, internalQuery } from "./_generated/server";
import { type AwakeHoursMeter, awakeHoursMeter, entitledHours } from "./lib/awakeHours";
import { accountEntitlements } from "./lib/entitlementAccess";
import {
  getAwakeHours,
  getEngine,
  isMaintenanceConfigured,
  type MaintenancePowerState,
  type PowerRefusal,
  powerRefusal,
  sleepEngine,
  wakeEngine,
} from "./lib/maintenanceClient";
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

export interface AwakeHoursReading {
  meter: AwakeHoursMeter;
  powerState: MaintenancePowerState;
}

/**
 * The awake-hours meter and power state of a managed engine, for the engine
 * page. Null for every engine that has none: self-hosted, any plan but Basic,
 * or an engine maintenance does not meter.
 */
export const read = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<AwakeHoursReading | null> => {
    await requireActionInAction(ctx, { engine: instanceId }, "viewEngine");
    const found = await meteredEngine(ctx, instanceId);
    if (found === null) {
      return null;
    }
    const [reading, { engine }] = await Promise.all([
      getAwakeHours(found.maintenanceEngineId),
      getEngine(found.maintenanceEngineId),
    ]);
    return reading === null ? null : { meter: awakeHoursMeter(reading, found.entitled), powerState: engine.powerState };
  },
});

const POWER_REFUSAL_TEXT: Record<PowerRefusal, string> = {
  hours_exhausted: "You're out of awake hours this month. Buy more hours or upgrade your plan to wake your woofx3.",
  subscription_required: "Your woofx3 needs a subscription to wake.",
  not_sleeping_tier: "This woofx3 doesn't sleep, so there's nothing to wake or put to sleep.",
  engine_not_ready: "Your woofx3 isn't ready yet. Try again once it has finished setting up.",
  engine_stopped: "Your woofx3 is stopped because its subscription isn't active.",
  engine_busy: "Your woofx3 is busy right now. Try again in a moment.",
};

/** Wakes a sleeping engine or puts an awake one to sleep, for those who may operate it. */
export const setPower = action({
  args: { instanceId: v.id("instances"), power: v.union(v.literal("awake"), v.literal("asleep")) },
  handler: async (ctx, { instanceId, power }): Promise<{ powerState: MaintenancePowerState }> => {
    await requireActionInAction(ctx, { engine: instanceId }, "operateEngine");
    const found = await meteredEngine(ctx, instanceId);
    if (found === null) {
      throw new ConvexError({ code: "not_sleeping_tier", message: POWER_REFUSAL_TEXT.not_sleeping_tier });
    }
    try {
      const change = power === "awake" ? wakeEngine : sleepEngine;
      return { powerState: (await change(found.maintenanceEngineId)).powerState };
    } catch (error) {
      const refusal = powerRefusal(error);
      if (refusal === null) {
        throw error;
      }
      throw new ConvexError({ code: refusal, message: POWER_REFUSAL_TEXT[refusal] });
    }
  },
});

/** The maintenance engine behind an instance that sleeps on the Basic plan, or null for any other. */
async function meteredEngine(
  ctx: ActionCtx,
  instanceId: Id<"instances">
): Promise<{ maintenanceEngineId: string; entitled?: number | null } | null> {
  if (!isMaintenanceConfigured()) {
    return null;
  }
  const found = await ctx.runQuery(internal.awakeHours.context, { instanceId });
  if (found === null || found.plan !== METERED_PLAN_KEY || found.maintenanceEngineId === null) {
    return null;
  }
  return { maintenanceEngineId: found.maintenanceEngineId, entitled: found.entitled };
}
