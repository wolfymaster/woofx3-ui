import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "./_generated/dataModel";
import { type MutationCtx, mutation } from "./_generated/server";
import { PLACEHOLDER_NAME } from "./lib/firstRun";
import { insertAccount, ownedAccountOf } from "./org/membership";
import { attachReferredAccount } from "./referrals";

/** The account the user owns, made under the placeholder name when they have none. */
export async function ensureOwnAccount(ctx: MutationCtx, userId: Id<"users">): Promise<Doc<"accounts">> {
  const existing = await ownedAccountOf(ctx, userId);
  if (existing) {
    return existing;
  }
  const account = await ctx.db.get(await insertAccount(ctx, userId, PLACEHOLDER_NAME));
  if (!account) {
    throw new Error("The account just created cannot be read");
  }
  await attachReferredAccount(ctx, userId, account._id);
  return account;
}

/** Gives an engine-less user an account, for the form that connects their own engine. */
export const ensureMyAccount = mutation({
  args: {},
  handler: async (ctx): Promise<Id<"accounts">> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }
    return (await ensureOwnAccount(ctx, userId))._id;
  },
});

/** Makes the account of someone who runs woofx3 themselves: no plan, trial or engine, and remembered as their choice. */
export const registerSelfHosted = mutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }
    const account = await ensureOwnAccount(ctx, userId);
    await ctx.db.patch(account._id, { selfHosted: true });
    return null;
  },
});
