import type { RegisterClientOptions } from "@woofx3/api/rpc";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action } from "./_generated/server";
import { isEventQueueConfigured } from "./engineEventQueue";
import { createEngineGatewaySession } from "./lib/engineInstanceUrl";
import { previewEngineRegistrationToken } from "./lib/previewEngine";
import { isRegistrationToken, registrationFailureMessage } from "./lib/registrationError";
import { logger } from "./logger";
import { requireActionInAction } from "./org/policy";

/**
 * Generate a cryptographically random hex string for use as a webhook callback token.
 */
function generateSecret(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Carries no credential: the result goes to whoever connected the engine, and the engine's client id and secret are for Convex alone. */
type RegisterResult = { ok: true } | { ok: false; error: string };

/**
 * The registration handshake, as both onboarding paths run it: the user
 * connecting their own engine, and the managed flow's scheduled retry after
 * the maintenance API reports an engine ready.
 *
 * A plain function rather than its own action because both callers already run
 * in an action — an action calling an action only adds a hop.
 * `registrationToken` is the secret an engine provisioned with one demands
 * from whoever claims it. A managed engine's comes from the provisioning row,
 * and a user connecting an engine they run may enter its token. Without one, a
 * pull request preview registering the engine it is paired with presents that
 * engine's token, which only this deployment holds.
 */
export async function performRegistration(
  ctx: ActionCtx,
  { instanceId, registrationToken }: { instanceId: Id<"instances">; registrationToken?: string }
): Promise<RegisterResult> {
  const instance = await ctx.runQuery(internal.instances.getInternal, { instanceId });
  if (!instance) {
    throw new Error("Instance not found");
  }
  if (!instance.url) {
    return { ok: false, error: "Your woofx3 has no address yet" };
  }

  const siteUrl = process.env.CONVEX_SITE_URL;
  if (!siteUrl) {
    throw new Error("CONVEX_SITE_URL is not configured");
  }
  const callbackUrl = `${siteUrl}/api/webhooks/woofx3`;

  // Per-instance callback token: the engine sends it as `Authorization:
  // Bearer <token>` on every callback, and it is how the webhook endpoint
  // decides which tenant a callback belongs to.
  const callbackToken = generateSecret();

  logger.info("registration: starting handshake", { instanceId, url: instance.url });

  try {
    // Each capnweb HTTP batch session is single-use, so connectivity and
    // registration are two sessions rather than two awaits on one.
    const pingGateway = createEngineGatewaySession(instance.url);
    await pingGateway.ping();

    // `registrationToken` is only understood by an engine provisioned with
    // one; a bring-your-own engine ignores the extra option.
    const token = registrationToken ?? previewEngineRegistrationToken(instance.url);
    const options: RegisterClientOptions = {
      callbackUrl,
      callbackToken,
      ...(token ? { registrationToken: token } : {}),
    };
    const registerGateway = createEngineGatewaySession(instance.url);
    const result = await registerGateway.registerClient("woofx3-dashboard", options);

    logger.info("registration: handshake accepted", { instanceId, clientId: result.clientId });

    await ctx.runMutation(internal.instances.applyRegistration, {
      instanceId,
      clientId: result.clientId,
      clientSecret: result.clientSecret,
      webhookSecret: callbackToken,
    });

    // A new client posts its events to the webhook route until it moves.
    if (isEventQueueConfigured()) {
      await ctx.scheduler.runAfter(0, internal.engineEventQueue.moveToQueue, { instanceId });
    }

    return { ok: true };
  } catch (err) {
    const message = registrationFailureMessage(err);
    logger.error("registration: handshake failed", { instanceId, error: message });
    return { ok: false, error: message };
  }
}

/**
 * Register an instance the user runs themselves ("bring your own engine").
 *
 * Managed engines do not come through here: they register from the
 * provisioning callback, with the token the maintenance API set on them.
 */
export const registerInstance = action({
  args: { instanceId: v.id("instances"), registrationToken: v.optional(v.string()) },
  handler: async (ctx, { instanceId, registrationToken }): Promise<RegisterResult> => {
    // An instance id is not a secret, so without this any signed-in user could
    // register someone else's instance and receive its engine credentials.
    await requireActionInAction(ctx, { engine: instanceId }, "operateEngine");

    if (registrationToken !== undefined && !isRegistrationToken(registrationToken)) {
      return { ok: false, error: "That is not a registration token" };
    }
    return await performRegistration(ctx, { instanceId, registrationToken });
  },
});
