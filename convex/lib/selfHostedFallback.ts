import type { QueryCtx } from "../_generated/server";
import { type FeatureFlagSubject, isFlagOn } from "./featureFlags";

/** The one flag for keeping self-hosted engines apart from a plan that is over: what opens, seats and billing texts. */
export const SELF_HOSTED_FALLBACK_FLAG = "engines.selfHostedFallback";

/**
 * Asked for a person when choosing what opens, and for an organization when counting its seats. It reads the flag
 * itself because featureFlagAccess depends on the entitlements this decides, and the browser imports the key.
 */
export async function selfHostedFallbackOn(
  ctx: QueryCtx,
  subject: Pick<FeatureFlagSubject, "userId" | "accountId">
): Promise<boolean> {
  const row = await ctx.db
    .query("featureFlags")
    .withIndex("by_key", (q) => q.eq("key", SELF_HOSTED_FALLBACK_FLAG))
    .unique();
  return isFlagOn(row, { ...subject, entitlements: [] });
}
