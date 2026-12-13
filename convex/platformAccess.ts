import { getAuthUserId } from "@convex-dev/auth/server";
import type { AccessFacts, PlatformAccess } from "@woofx3/api/action-access";
import { ENGINE_CAPABILITIES } from "@woofx3/api/capabilities";
import { isPlatformId, isPlatformState } from "@woofx3/api/platform-gateway.gen";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, query } from "./_generated/server";
import { createEngineRpcSession, type EngineApi } from "./lib/engineInstanceUrl";
import { getInstanceMembership } from "./lib/teamAccess";
import { requireInstanceContext } from "./sceneActions";

// One stored answer per instance to "what does each chat platform offer and
// what was its link granted", so action controls cost no engine call of their
// own. The engine answers for platforms; the caller's role is Convex's.

const platformValidator = v.object({
  id: v.string(),
  state: v.string(),
  linked: v.boolean(),
  scopes: v.array(v.string()),
  actions: v.array(v.string()),
});

/** A platform or state this build does not know, from a newer engine, is left out rather than guessed at. */
function knownPlatforms(
  rows: readonly { id: string; state: string; linked: boolean; scopes: string[]; actions: string[] }[]
) {
  return rows.flatMap((row): PlatformAccess[] =>
    isPlatformId(row.id) && isPlatformState(row.state) ? [{ ...row, id: row.id, state: row.state }] : []
  );
}

export const store = internalMutation({
  args: { instanceId: v.id("instances"), platforms: v.array(platformValidator), fetchedAt: v.number() },
  handler: async (ctx, { instanceId, platforms, fetchedAt }) => {
    const existing = await ctx.db
      .query("platformAccess")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { platforms, fetchedAt });
      return;
    }
    await ctx.db.insert("platformAccess", { instanceId, platforms, fetchedAt });
  },
});

/**
 * The facts for the caller: the stored platforms with their role on the
 * instance. Null when the caller is not a member or the engine has not
 * reported, which a control reads as "hide".
 */
export const get = query({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<AccessFacts | null> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return null;
    }
    const membership = await getInstanceMembership(ctx, instanceId, userId);
    if (!membership) {
      return null;
    }
    const row = await ctx.db
      .query("platformAccess")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .first();
    return row ? { role: membership.role, platforms: knownPlatforms(row.platforms) } : null;
  },
});

/**
 * Asks the engine again and stores the answer. An engine that does not
 * advertise the read keeps no row, so its controls stay hidden; a gateway
 * that cannot answer leaves the last answer in place.
 */
export const refresh = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<void> => {
    const bundle = await requireInstanceContext(ctx, instanceId);
    const capabilities = await ctx.runQuery(internal.engineCapabilities.forInstance, { instanceId });
    if (!capabilities?.includes(ENGINE_CAPABILITIES.platformsAccess)) {
      return;
    }
    const { platforms } = await createEngineRpcSession<EngineApi>(
      bundle.url,
      bundle.clientId,
      bundle.clientSecret
    ).getPlatformAccess();
    await ctx.runMutation(internal.platformAccess.store, {
      instanceId,
      platforms: platforms.map((platform) => ({
        ...platform,
        scopes: [...platform.scopes],
        actions: [...platform.actions],
      })),
      fetchedAt: Date.now(),
    });
  },
});
