import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, internalAction, internalQuery } from "./_generated/server";
import { accountMailerFromEnv, type InviteRole, invitationMessage, passwordChangedMessage } from "./lib/accountEmails";
import { logger } from "./logger";

/** What an invitation email says about who invited and to what. */
export const invitationContext = internalQuery({
  args: { instanceId: v.id("instances"), inviterUserId: v.id("users") },
  handler: async (
    ctx,
    args
  ): Promise<{ inviterName: string; engineName: string; accountId: Id<"accounts"> } | null> => {
    const [instance, inviter] = await Promise.all([ctx.db.get(args.instanceId), ctx.db.get(args.inviterUserId)]);
    if (instance === null || inviter === null) {
      return null;
    }
    return {
      inviterName: inviter.name ?? inviter.email ?? "A woofx3 user",
      engineName: instance.name,
      accountId: instance.accountId,
    };
  },
});

export type InvitationEmailOutcome =
  | { sent: true }
  | { sent: false; reason: "unavailable" | "invitation_gone" | "send_failed" };

/**
 * Mails an email invitation. The invitation exists either way and its link can be shared by hand, so a failure is
 * logged and reported in the outcome instead of failing the invite.
 */
export async function sendInvitationEmail(
  ctx: ActionCtx,
  invitation: {
    instanceId: Id<"instances">;
    inviterUserId: Id<"users">;
    email: string;
    token: string;
    role: InviteRole;
  }
): Promise<InvitationEmailOutcome> {
  const siteUrl = process.env.SITE_URL;
  const mailer = accountMailerFromEnv(process.env);
  if (!siteUrl || mailer === null) {
    logger.warn("invitation email unavailable: no SITE_URL or email service credentials", {
      instanceId: invitation.instanceId,
    });
    return { sent: false, reason: "unavailable" };
  }
  const context = await ctx.runQuery(internal.accountEmails.invitationContext, {
    instanceId: invitation.instanceId,
    inviterUserId: invitation.inviterUserId,
  });
  if (context === null) {
    logger.error("invitation email skipped: engine or inviter is gone", { instanceId: invitation.instanceId });
    return { sent: false, reason: "invitation_gone" };
  }
  try {
    await mailer.send(
      invitationMessage({
        to: invitation.email,
        accountId: context.accountId,
        token: invitation.token,
        siteUrl,
        inviterName: context.inviterName,
        engineName: context.engineName,
        role: invitation.role,
      })
    );
    return { sent: true };
  } catch (error) {
    logger.error("invitation email failed", { instanceId: invitation.instanceId, error: String(error) });
    return { sent: false, reason: "send_failed" };
  }
}

/** Tells the owner of a password account that its password changed, with a way to reset it if they did not do it. */
export const sendPasswordChanged = internalAction({
  args: { userId: v.id("users"), changedAtMs: v.number() },
  handler: async (ctx, args) => {
    const siteUrl = process.env.SITE_URL;
    const mailer = accountMailerFromEnv(process.env);
    const email = await ctx.runQuery(internal.users.passwordAccountId, { userId: args.userId });
    // A deployment without email credentials (a preview, a local backend) has nowhere to send it; that is not a failure.
    if (!siteUrl || mailer === null || !email) {
      logger.warn("password changed email unavailable", { userId: args.userId });
      return;
    }
    // Nothing awaits this scheduled action, so a failed send is left to fail the run, where Convex records it.
    await mailer.send(
      passwordChangedMessage({ to: email, userId: args.userId, siteUrl, changedAtMs: args.changedAtMs })
    );
  },
});
