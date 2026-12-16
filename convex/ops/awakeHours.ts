import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, type QueryCtx } from "../_generated/server";
import { awakeHoursOverrideValidator, isHoursLimit } from "../lib/awakeHours";
import { accountEntitlements } from "../lib/entitlementAccess";
import { recordOpsAudit } from "../lib/ops/audit";
import type { AwakeHoursDto } from "../lib/ops/dto";

export async function awakeHoursDto(ctx: QueryCtx, instance: Doc<"instances">): Promise<AwakeHoursDto> {
  const entitlements = await accountEntitlements(ctx, instance.accountId);
  return {
    entitlement: entitlements.limits["sleeping.awakeHours"] ?? null,
    ...(instance.awakeHoursOverride === undefined ? {} : { override: instance.awakeHoursOverride }),
  };
}

export type AwakeHoursWriteResult =
  | { ok: true; result: AwakeHoursDto }
  | { ok: false; status: 404 | 409; code: string; message: string };

/**
 * Replaces one managed engine's override of its monthly awake hours; leaving
 * `hours` out clears it. Only a managed engine sleeps, so another is refused.
 */
export const set = internalMutation({
  args: {
    instanceId: v.string(),
    hours: v.optional(awakeHoursOverrideValidator),
    caller: v.string(),
    actor: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, { instanceId, hours, caller, actor, reason }): Promise<AwakeHoursWriteResult> => {
    if (hours !== undefined && !isHoursLimit(hours)) {
      throw new Error(`Awake hours must be a whole number of at least 0, or null; got ${hours}`);
    }
    const audit = (result: string) =>
      recordOpsAudit(ctx, {
        caller,
        actor,
        action: "instances.setAwakeHours",
        target: instanceId,
        reason,
        request: hours === undefined ? {} : { hours },
        result,
      });

    const id = ctx.db.normalizeId("instances", instanceId);
    const instance = id === null ? null : await ctx.db.get(id);
    if (id === null || instance === null) {
      await audit("not_found");
      return { ok: false, status: 404, code: "not_found", message: "No such instance" };
    }
    if (instance.hosting !== "managed") {
      await audit("not_managed");
      return { ok: false, status: 409, code: "not_managed", message: "Only a managed engine has awake hours" };
    }
    await ctx.db.patch(id, { awakeHoursOverride: hours });
    await audit("ok");
    return { ok: true, result: await awakeHoursDto(ctx, { ...instance, awakeHoursOverride: hours }) };
  },
});
