import { type ApiKeySummary, type CreatedApiKey, isEngineScope, type RevokeApiKeyResult } from "@woofx3/api/api-keys";
import type { DecidePairingResponse, LookupPairingResponse } from "@woofx3/api/pairing";
import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { instanceEngine } from "./lib/instanceEngine";

// The engine's API keys, and the sign-ins waiting for an approver to type
// their code. The engine holds both: Convex checks that the caller is an
// admin and passes the answer on. `create` answers with the key itself, so
// its result must never be stored or logged here.

const instanceArgs = { instanceId: v.id("instances") };

export const list = action({
  args: instanceArgs,
  handler: async (ctx, { instanceId }): Promise<ApiKeySummary[]> => {
    const engine = await instanceEngine(ctx, instanceId, "admin");
    return engine.session().listApiKeys();
  },
});

export const create = action({
  args: { ...instanceArgs, name: v.string(), scopes: v.array(v.string()) },
  handler: async (ctx, { instanceId, name, scopes }): Promise<CreatedApiKey> => {
    const engine = await instanceEngine(ctx, instanceId, "admin");
    if (!scopes.every(isEngineScope)) {
      throw new ConvexError("That key asks for access we don't know. Reload the page and try again.");
    }
    return engine.session().createApiKey({ name, scopes });
  },
});

export const revoke = action({
  args: { ...instanceArgs, clientId: v.string() },
  handler: async (ctx, { instanceId, clientId }): Promise<RevokeApiKeyResult> => {
    const engine = await instanceEngine(ctx, instanceId, "admin");
    return engine.session().revokeApiKey(clientId);
  },
});

export const lookupSignIn = action({
  args: { ...instanceArgs, userCode: v.string() },
  handler: async (ctx, { instanceId, userCode }): Promise<LookupPairingResponse> => {
    const engine = await instanceEngine(ctx, instanceId, "admin");
    return engine.session().lookupPairing({ userCode });
  },
});

export const decideSignIn = action({
  args: { ...instanceArgs, pairingId: v.string(), decision: v.union(v.literal("approve"), v.literal("deny")) },
  handler: async (ctx, { instanceId, pairingId, decision }): Promise<DecidePairingResponse> => {
    const engine = await instanceEngine(ctx, instanceId, "admin");
    return engine.session().decidePairing({ pairingId, decision });
  },
});
