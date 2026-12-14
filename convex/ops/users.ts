import { invalidateSessions } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { api, internal } from "../_generated/api";
import type { Id, TableNames } from "../_generated/dataModel";
import {
  type ActionCtx,
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import { issueVerificationCode } from "../emailVerification";
import { cryptoRandomInt, verificationMailerFromEnv } from "../lib/emailVerification";
import { recordOpsAudit } from "../lib/ops/audit";
import { PASSWORD_RESET } from "../lib/passwordReset";
import { logger } from "../logger";
import { isEmailVerified } from "../org/identity";

/** What an operator's write on a user answers: the result, or the refusal as an HTTP status and error code. */
export type UserWriteResult<T> =
  | { ok: true; result: T }
  | { ok: false; status: 404 | 409 | 502 | 503; code: string; message: string };

const refuse = (status: 404 | 409 | 502 | 503, code: string, message: string) => ({
  ok: false as const,
  status,
  code,
  message,
});

export const USER_REMOVAL = {
  /** Rows one mutation deletes before it schedules the next pass; Convex bounds what a mutation may write. */
  rowsPerPass: 100,
  /** Owned organizations named in a refusal. */
  ownedShown: 5,
};

const writeArgs = { caller: v.string(), actor: v.string(), reason: v.string() };

/** What the writes below need to know about a user before they act; null when there is none. */
export const target = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    const user = userId === null ? null : await ctx.db.get(userId);
    if (userId === null || user === null) {
      return null;
    }
    const password = await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId).eq("provider", "password"))
      .first();
    const sessions = await ctx.db
      .query("authSessions")
      .withIndex("userId", (q) => q.eq("userId", userId))
      .take(1000);
    return {
      userId,
      email: user.email ?? null,
      verified: isEmailVerified(user),
      passwordEmail: password?.providerAccountId ?? null,
      sessionCount: sessions.length,
    };
  },
});

async function audited(
  ctx: ActionCtx,
  operator: { caller: string; actor: string; reason: string },
  action: string,
  userId: string,
  outcome: UserWriteResult<unknown>
): Promise<void> {
  await ctx.runMutation(internal.ops.audit.recordWrite, {
    caller: operator.caller,
    actor: operator.actor,
    reason: operator.reason,
    action,
    target: userId,
    result: outcome.ok ? "ok" : outcome.code,
  });
}

/** Mails the user a password reset code, through the same flow their own "forgot password" runs. */
export const requestPasswordReset = internalAction({
  args: { userId: v.string(), ...writeArgs },
  handler: async (ctx, args): Promise<UserWriteResult<{ sent: true }>> => {
    const found = await ctx.runQuery(internal.ops.users.target, { userId: args.userId });
    let outcome: UserWriteResult<{ sent: true }>;
    if (found === null) {
      outcome = refuse(404, "not_found", "No such user");
    } else if (found.passwordEmail === null) {
      outcome = refuse(409, "no_password_account", "This user signs in with Twitch; there is no password to reset");
    } else if (found.passwordEmail === "") {
      outcome = refuse(409, "no_email", "This user has no email address");
    } else if (verificationMailerFromEnv(process.env, PASSWORD_RESET) === null) {
      outcome = refuse(503, "email_unavailable", "This deployment has no email service credentials");
    } else {
      try {
        await ctx.runAction(api.auth.signIn, {
          provider: "password",
          params: { flow: "reset", email: found.passwordEmail },
        });
        outcome = { ok: true, result: { sent: true } };
      } catch (error) {
        logger.error("ops password reset email failed", { userId: args.userId, error: String(error) });
        outcome = refuse(502, "email_send_failed", "The reset email could not be sent");
      }
    }
    await audited(ctx, args, "users.passwordReset", args.userId, outcome);
    return outcome;
  },
});

/** Mails the user a code to verify their address, unless it is verified already. */
export const resendVerification = internalAction({
  args: { userId: v.string(), ...writeArgs },
  handler: async (ctx, args): Promise<UserWriteResult<{ status: "sent" | "already_verified" }>> => {
    const found = await ctx.runQuery(internal.ops.users.target, { userId: args.userId });
    const mailer = verificationMailerFromEnv(process.env);
    let outcome: UserWriteResult<{ status: "sent" | "already_verified" }>;
    if (found === null) {
      outcome = refuse(404, "not_found", "No such user");
    } else if (found.email === null || found.email === "") {
      outcome = refuse(409, "no_email", "This user has no email address");
    } else if (found.verified) {
      outcome = { ok: true, result: { status: "already_verified" } };
    } else if (mailer === null) {
      outcome = refuse(503, "email_unavailable", "This deployment has no email service credentials");
    } else {
      try {
        await issueVerificationCode(
          ctx,
          { randomInt: cryptoRandomInt, mailer },
          { userId: found.userId, email: found.email }
        );
        outcome = { ok: true, result: { status: "sent" } };
      } catch (error) {
        logger.error("ops verification email failed", { userId: args.userId, error: String(error) });
        outcome = refuse(502, "email_send_failed", "The verification email could not be sent");
      }
    }
    await audited(ctx, args, "users.resendVerification", args.userId, outcome);
    return outcome;
  },
});

/** Ends every session of the user, so each device must sign in again. */
export const signOut = internalAction({
  args: { userId: v.string(), ...writeArgs },
  handler: async (ctx, args): Promise<UserWriteResult<{ revokedSessions: number }>> => {
    const found = await ctx.runQuery(internal.ops.users.target, { userId: args.userId });
    let outcome: UserWriteResult<{ revokedSessions: number }>;
    if (found === null) {
      outcome = refuse(404, "not_found", "No such user");
    } else {
      await invalidateSessions(ctx, { userId: found.userId });
      outcome = { ok: true, result: { revokedSessions: found.sessionCount } };
    }
    await audited(ctx, args, "users.signOut", args.userId, outcome);
    return outcome;
  },
});

interface Budget {
  left: number;
}

type Row = { _id: Id<TableNames> };

/**
 * Deletes rows `find` returns until none are left or the budget is spent. `children` runs before a row goes and
 * answers false when it ran out of budget, which leaves the row for the next pass.
 */
async function drain(
  ctx: MutationCtx,
  budget: Budget,
  find: (limit: number) => Promise<Row[]>,
  children?: (row: Row) => Promise<boolean>
): Promise<void> {
  while (budget.left > 0) {
    const rows = await find(budget.left);
    if (rows.length === 0) {
      return;
    }
    for (const row of rows) {
      if (children !== undefined && !(await children(row))) {
        return;
      }
      await ctx.db.delete(row._id);
      budget.left -= 1;
    }
  }
}

/**
 * What deleting a user removes: their sign-in, their access to every organization and engine, and personal rows
 * only they use. Rows that record who did something inside an organization (who created a macro, who paired a
 * companion, a feedback post) outlive them with a reference that no longer resolves, as do referral records and
 * the billing history the maintenance API holds. The first entries cut access, so the user loses it at once.
 */
async function purgeRows(ctx: MutationCtx, userId: Id<"users">, budget: Budget): Promise<boolean> {
  const db = ctx.db;
  await drain(
    ctx,
    budget,
    (n) =>
      db
        .query("authSessions")
        .withIndex("userId", (q) => q.eq("userId", userId))
        .take(n),
    async (session) => {
      await drain(ctx, budget, (n) =>
        db
          .query("authRefreshTokens")
          .withIndex("sessionId", (q) => q.eq("sessionId", session._id as Id<"authSessions">))
          .take(n)
      );
      return budget.left > 0;
    }
  );
  await drain(
    ctx,
    budget,
    (n) =>
      db
        .query("authAccounts")
        .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
        .take(n),
    async (account) => {
      await drain(ctx, budget, (n) =>
        db
          .query("authVerificationCodes")
          .withIndex("accountId", (q) => q.eq("accountId", account._id as Id<"authAccounts">))
          .take(n)
      );
      return budget.left > 0;
    }
  );
  const byUser = [
    (n: number) =>
      db
        .query("accountMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n),
    (n: number) =>
      db
        .query("instanceMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n),
    (n: number) =>
      db
        .query("userSettings")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n),
    (n: number) =>
      db
        .query("emailVerificationCodes")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n),
    (n: number) =>
      db
        .query("userSetupSeen")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n),
    (n: number) =>
      db
        .query("pageIntroDismissals")
        .withIndex("by_user_and_intro", (q) => q.eq("userId", userId))
        .take(n),
    (n: number) =>
      db
        .query("userNotifications")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n),
    (n: number) =>
      db
        .query("feedbackVotes")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n),
  ];
  for (const find of byUser) {
    await drain(ctx, budget, find);
  }
  if (budget.left <= 0) {
    return false;
  }
  await db.delete(userId);
  return true;
}

async function purgePass(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const done = await purgeRows(ctx, userId, { left: USER_REMOVAL.rowsPerPass });
  if (!done) {
    await ctx.scheduler.runAfter(0, internal.ops.users.purge, { userId });
  }
}

/** A later pass of a deletion; does nothing once the user is gone. */
export const purge = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }): Promise<void> => {
    if ((await ctx.db.get(userId)) !== null) {
      await purgePass(ctx, userId);
    }
  },
});

/**
 * Deletes a user who owns no organization. An owner is refused with the organizations named, because removing an
 * organization is its own audited operation. A repeat while the passes run succeeds; once the user is gone it is a 404.
 */
export const remove = internalMutation({
  args: { userId: v.string(), ...writeArgs },
  handler: async (ctx, { userId: rawId, ...audit }): Promise<UserWriteResult<{ deleted: true }>> => {
    const userId = ctx.db.normalizeId("users", rawId);
    const user = userId === null ? null : await ctx.db.get(userId);
    const record = (result: string) => recordOpsAudit(ctx, { ...audit, action: "users.delete", target: rawId, result });
    if (userId === null || user === null) {
      await record("not_found");
      return refuse(404, "not_found", "No such user");
    }
    const owned = (
      await ctx.db
        .query("accounts")
        .withIndex("by_owner", (q) => q.eq("ownerId", userId))
        .take(USER_REMOVAL.ownedShown + 1)
    ).filter((account) => account.removingAt === undefined);
    if (owned.length > 0) {
      await record("owns_accounts");
      const names = owned.slice(0, USER_REMOVAL.ownedShown).map((account) => `${account.name} (${account._id})`);
      return refuse(
        409,
        "owns_accounts",
        `This user owns ${names.join(", ")}${owned.length > USER_REMOVAL.ownedShown ? " and more" : ""}. Remove those organizations first.`
      );
    }
    await record("ok");
    await purgePass(ctx, userId);
    return { ok: true, result: { deleted: true } };
  },
});
