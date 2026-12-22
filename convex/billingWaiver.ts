import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { requireClient, requireManagerClient, requireUser, unwrap } from "./billingCommands";
import { oauthCallbackUrl } from "./lib/oauthCallback";
import type { OAuthErrorCode } from "./lib/oauthErrors";
import { mintOAuthState, oauthStateConfigFromEnv } from "./lib/oauthState";
import { safeRelativePath } from "./lib/safeRedirect";
import { type WaiverView, waiverView } from "./lib/twitchWaiver";
import { logger } from "./logger";

// The Twitch-subscriber waiver of the Basic plan, from the portal's side: a
// person connects the Twitch account that subscribes, and sees whether their
// renewals are free. The plane decides everything (convex/lib/billingClient.ts);
// this file only proves who the Twitch account is and relays.

/** The only scope the waiver asks for: reading whether the connecting person subscribes to a channel. */
const WAIVER_SCOPE = "user:read:subscriptions";

/** Where the person returns after Twitch's consent page unless the page named another. */
const WAIVER_RETURN_PATH = "/account/organization/plans";

/** What the portal shows for the org's waiver; null where this deployment has none to show. */
export const read = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<WaiverView | null> => {
    const client = await requireManagerClient(ctx, accountId);
    return waiverView(unwrap(await client.twitchWaiver(accountId)));
  },
});

/**
 * Starts the one-time consent: records who asked and for which org in a
 * one-time OAuth state and returns Twitch's authorize URL. Minting the state
 * here, behind the billing-manager check, is what ties the callback to an
 * owner; the HTTP callback accepts nothing else.
 */
export const startLink = action({
  args: { accountId: v.id("accounts"), redirectTo: v.optional(v.string()), appOrigin: v.optional(v.string()) },
  handler: async (ctx, { accountId, redirectTo, appOrigin }): Promise<{ authorizeUrl: string }> => {
    const client = await requireManagerClient(ctx, accountId, "twitchWaiverStart");
    const waiver = waiverView(unwrap(await client.twitchWaiver(accountId)));
    if (waiver === null) {
      throw new Error("The Twitch waiver is not set up on this deployment");
    }
    const clientId = process.env.AUTH_TWITCH_ID;
    if (!clientId) {
      throw new Error("AUTH_TWITCH_ID must be set");
    }
    const userId = await requireUser(ctx);
    const state = await mintOAuthState(oauthStateConfigFromEnv());
    await ctx.runMutation(internal.twitchAuth.storeState, {
      state,
      redirectTo: safeRelativePath(redirectTo, WAIVER_RETURN_PATH),
      returnOrigin: appOrigin,
      userId,
      waiverAccountId: accountId,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: oauthCallbackUrl("twitch"),
      response_type: "code",
      scope: WAIVER_SCOPE,
      state,
      // Twitch skips its consent screen for an account that authorized this app before; the grant is what the
      // waiver relies on, so the person always sees it.
      force_verify: "true",
    });
    return { authorizeUrl: `https://id.twitch.tv/oauth2/authorize?${params}` };
  },
});

/** Removes the connection. Past decisions stay with the plane. */
export const unlink = action({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<WaiverView | null> => {
    const client = await requireManagerClient(ctx, accountId);
    return waiverView(unwrap(await client.unlinkTwitch(accountId)));
  },
});

/**
 * Finishes a consent the OAuth callback proved: `twitchUserId` is the id
 * Twitch itself returned for the code, never a value from the browser. The
 * role is checked again because it can change while the person is on Twitch.
 */
export const completeLink = internalAction({
  args: { accountId: v.id("accounts"), userId: v.id("users"), twitchUserId: v.string() },
  handler: async (
    ctx,
    { accountId, userId, twitchUserId }
  ): Promise<{ ok: true } | { ok: false; error: OAuthErrorCode }> => {
    const refusal = await ctx.runQuery(internal.billingCommands.billingManagerRefusal, { accountId, userId });
    if (refusal !== null) {
      return { ok: false, error: "not_permitted" };
    }
    const client = requireClient();
    const linked = await client.linkTwitch(accountId, twitchUserId);
    if (linked.ok) {
      return { ok: true };
    }
    logger.error("could not link a twitch account to the waiver", { accountId, code: linked.error.code });
    return { ok: false, error: linked.error.code === "twitch_user_in_use" ? "twitch_in_use" : "link_failed" };
  },
});
