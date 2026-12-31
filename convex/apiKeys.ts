import { getAuthUserId } from "@convex-dev/auth/server";
import { type ApiKeySummary, type CreatedApiKey, isEngineScope, type RevokeApiKeyResult } from "@woofx3/api/api-keys";
import type { DecidePairingResponse, LookupPairingResponse } from "@woofx3/api/pairing";
import { ConvexError, v } from "convex/values";
import { API_KEYS_FLAG } from "../shared/api-keys-flag";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action, internalQuery } from "./_generated/server";
import { featureFlagSubject, requireFeatureFlag } from "./lib/featureFlagAccess";
import { type InstanceEngine, instanceEngine } from "./lib/instanceEngine";

// The engine's API keys, and the sign-ins waiting for an approver to type
// their code. The engine holds both: Convex checks that the caller is an
// admin with the feature flag on and passes the answer on. `create` answers with the key itself, so
// its result must never be stored or logged here.

const instanceArgs = { instanceId: v.id("instances") };

export const requireApiKeysFlag = internalQuery({
  args: instanceArgs,
  handler: async (ctx, { instanceId }): Promise<null> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new ConvexError("Not authenticated");
    }
    await requireFeatureFlag(ctx, API_KEYS_FLAG, await featureFlagSubject(ctx, userId, instanceId));
    return null;
  },
});

/** The engine, for an admin who has the feature; the role is checked first. */
async function apiKeysEngine(ctx: ActionCtx, instanceId: Id<"instances">): Promise<InstanceEngine> {
  const engine = await instanceEngine(ctx, instanceId, "admin");
  await ctx.runQuery(internal.apiKeys.requireApiKeysFlag, { instanceId });
  return engine;
}

export const list = action({
  args: instanceArgs,
  handler: async (ctx, { instanceId }): Promise<ApiKeySummary[]> => {
    const engine = await apiKeysEngine(ctx, instanceId);
    return engine.session().listApiKeys();
  },
});

export const create = action({
  args: { ...instanceArgs, name: v.string(), scopes: v.array(v.string()) },
  handler: async (ctx, { instanceId, name, scopes }): Promise<CreatedApiKey> => {
    const engine = await apiKeysEngine(ctx, instanceId);
    if (!scopes.every(isEngineScope)) {
      throw new ConvexError("That key asks for access we don't know. Reload the page and try again.");
    }
    return engine.session().createApiKey({ name, scopes });
  },
});

export const revoke = action({
  args: { ...instanceArgs, clientId: v.string() },
  handler: async (ctx, { instanceId, clientId }): Promise<RevokeApiKeyResult> => {
    const engine = await apiKeysEngine(ctx, instanceId);
    return engine.session().revokeApiKey(clientId);
  },
});

export const lookupSignIn = action({
  args: { ...instanceArgs, userCode: v.string() },
  handler: async (ctx, { instanceId, userCode }): Promise<LookupPairingResponse> => {
    const engine = await apiKeysEngine(ctx, instanceId);
    return engine.session().lookupPairing({ userCode });
  },
});

export const decideSignIn = action({
  args: { ...instanceArgs, pairingId: v.string(), decision: v.union(v.literal("approve"), v.literal("deny")) },
  handler: async (ctx, { instanceId, pairingId, decision }): Promise<DecidePairingResponse> => {
    const engine = await apiKeysEngine(ctx, instanceId);
    return engine.session().decidePairing({ pairingId, decision });
  },
});
