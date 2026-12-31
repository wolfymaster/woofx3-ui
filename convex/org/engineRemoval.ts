import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { type ActionCtx, internalQuery } from "../_generated/server";
import { requireClient, unwrap } from "../billingCommands";
import { billingFor } from "./billing";

export type PlanActiveRefusal = { code: "plan_active"; message: string };

/**
 * The org whose plan would be left paying for nothing if `instanceId` were
 * removed: the engine is hosted, it is the org's last hosted one, and the org
 * has a provider subscription. Null otherwise. A plan covers every hosted
 * engine of its org, so removing one of several leaves it in use.
 */
export const planLeftUnused = internalQuery({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<Id<"accounts"> | null> => {
    const engine = await ctx.db.get(instanceId);
    if (engine === null || engine.hosting !== "managed") {
      return null;
    }
    const billing = await billingFor(ctx, engine.accountId);
    if (billing === null || !billing.hasProviderSubscription) {
      return null;
    }
    const instances = await ctx.db
      .query("instances")
      .withIndex("by_account", (q) => q.eq("accountId", engine.accountId))
      .collect();
    const staying = new Set<Id<"instances">>();
    for (const instance of instances) {
      if (instance.hosting !== "managed") {
        continue;
      }
      const provisioning = await ctx.db
        .query("engineProvisioning")
        .withIndex("by_instance", (q) => q.eq("instanceId", instance._id))
        .first();
      if (provisioning?.status !== "deleted" && provisioning?.status !== "deprovisioning") {
        staying.add(instance._id);
      }
    }
    return staying.has(instanceId) && staying.size === 1 ? engine.accountId : null;
  },
});

/**
 * Throws `plan_active` when removing the engine would leave its owner paying
 * for a plan with no hosted engine. A cancellation booked for the end of the
 * paid period is enough. The caller has already checked the user owns the org.
 */
export async function assertPlanCanceled(ctx: ActionCtx, instanceId: Id<"instances">): Promise<void> {
  const accountId = await ctx.runQuery(internal.org.engineRemoval.planLeftUnused, { instanceId });
  if (accountId === null) {
    return;
  }
  const client = requireClient();
  if (unwrap(await client.billingSettings(accountId)).cancelAt !== null) {
    return;
  }
  // The projection keeps a subscription that has ended, and the settings read the same for it as for one that renews.
  // Taking back a cancellation tells them apart: it changes nothing when none is booked, and is refused once ended.
  const running = await client.setPlanCancellation(accountId, false);
  if (!running.ok && running.error.code === "not_subscribed") {
    return;
  }
  unwrap(running);
  throw new ConvexError<PlanActiveRefusal>({
    code: "plan_active",
    message: "Cancel your plan first, in Plan & billing on your account page. Then you can delete this woofx3.",
  });
}
