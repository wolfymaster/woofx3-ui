import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action, internalQuery } from "./_generated/server";
import { type AwakeHoursMeter, awakeHoursMeter, entitledHours } from "./lib/awakeHours";
import { accountEntitlements } from "./lib/entitlementAccess";
import {
  extendIdleSleep,
  getAwakeHours,
  getEngine,
  type IdleExtendRefusal,
  idleExtendRefusal,
  isMaintenanceConfigured,
  MaintenanceApiError,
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
  /** When a hand-woken engine goes back to sleep unless a stream starts; null when none is pending. */
  idleSleepAt: string | null;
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
    const [reading, { engine, idleSleepAt }] = await Promise.all([
      getAwakeHours(found.maintenanceEngineId),
      getEngine(found.maintenanceEngineId),
    ]);
    if (reading === null) {
      return null;
    }
    return {
      meter: awakeHoursMeter(reading, found.entitled),
      powerState: engine.powerState,
      // Maintenance versions from before idle sleep omit the field.
      idleSleepAt: idleSleepAt ?? null,
    };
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

const IDLE_EXTEND_REFUSAL_TEXT: Record<IdleExtendRefusal, string> = {
  not_sleeping_tier: POWER_REFUSAL_TEXT.not_sleeping_tier,
  engine_not_awake: "Your woofx3 isn't awake, so there's nothing to extend.",
  not_idle_timed: "Your woofx3 isn't set to sleep automatically right now, so there's nothing to extend.",
  hours_exhausted: POWER_REFUSAL_TEXT.hours_exhausted,
  subscription_required: POWER_REFUSAL_TEXT.subscription_required,
};

/** Keeps a hand-woken engine awake longer before it goes back to sleep on its own, for those who may operate it. */
export const extendIdleSleepBy = action({
  args: {
    instanceId: v.id("instances"),
    hours: v.union(v.literal(1), v.literal(2), v.literal(4), v.literal(8)),
  },
  handler: async (ctx, { instanceId, hours }): Promise<{ idleSleepAt: string }> => {
    await requireActionInAction(ctx, { engine: instanceId }, "operateEngine");
    const found = await meteredEngine(ctx, instanceId);
    if (found === null) {
      throw new ConvexError({ code: "not_sleeping_tier", message: POWER_REFUSAL_TEXT.not_sleeping_tier });
    }
    try {
      return { idleSleepAt: (await extendIdleSleep(found.maintenanceEngineId, hours)).idleSleepAt };
    } catch (error) {
      const refusal = idleExtendRefusal(error);
      if (refusal !== null) {
        throw new ConvexError({ code: refusal, message: IDLE_EXTEND_REFUSAL_TEXT[refusal] });
      }
      // An older maintenance has no such route yet.
      if (error instanceof MaintenanceApiError && error.status === 404) {
        throw new ConvexError({
          code: "not_available_yet",
          message: "Extending isn't available yet. Try again in a little while.",
        });
      }
      throw error;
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
