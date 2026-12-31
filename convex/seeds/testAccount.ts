import { createAccount } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalQuery } from "../_generated/server";

type Env = Record<string, string | undefined>;

/**
 * Previews and staging are served below this domain; production is on another one. Checked against `SITE_URL`, which
 * every deployment needs to sign people in, so production cannot be seeded by copying a variable to it.
 */
const TEST_SITE_DOMAIN = "woofx3.com";

/** Must match the minimum Convex Auth's `Password` provider holds a sign-up to; `createAccount` does not check it. */
const PASSWORD_MIN_LENGTH = 8;

function isTestSite(siteUrl: string | undefined): boolean {
  return siteUrl !== undefined && URL.canParse(siteUrl) && new URL(siteUrl).hostname.endsWith(`.${TEST_SITE_DOMAIN}`);
}

/**
 * The account to seed, or null when none is configured. Throws anywhere but on a preview or staging, whatever is
 * configured. No message here holds the email or password: the deploy workflows print them.
 */
export function testAccountFromEnv(env: Env): { email: string; password: string } | null {
  if (!isTestSite(env.SITE_URL)) {
    throw new Error(`refusing to seed a test account: SITE_URL is not below ${TEST_SITE_DOMAIN}`);
  }
  const email = env.SEED_ACCOUNT_EMAIL;
  const password = env.SEED_ACCOUNT_PASSWORD;
  if (!email && !password) {
    return null;
  }
  if (!email?.includes("@")) {
    throw new Error("SEED_ACCOUNT_EMAIL must be an email address");
  }
  if (!password || password.length < PASSWORD_MIN_LENGTH) {
    throw new Error(`SEED_ACCOUNT_PASSWORD must have at least ${PASSWORD_MIN_LENGTH} characters`);
  }
  return { email, password };
}

/** `email_in_use`: another user holds the address, verified, and creating the account would sign it in as them. */
export type SeedOutcome = "created" | "exists" | "email_in_use" | "not_configured";

export const existing = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args): Promise<"exists" | "email_in_use" | null> => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", args.email))
      .unique();
    if (account !== null) {
      return "exists";
    }
    const users = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", args.email))
      .take(10);
    return users.some((user) => user.emailVerificationTime !== undefined) ? "email_in_use" : null;
  },
});

/**
 * Creates the account people test previews and staging with, its address already verified, through the same call a
 * sign-up makes. An account that exists is left as it is, including its password. The bot check is a sign-up's alone
 * (`convex/auth.ts`), so nothing asks for it here.
 */
export default internalAction({
  args: {},
  handler: async (ctx): Promise<SeedOutcome> => {
    const account = testAccountFromEnv(process.env);
    if (account === null) {
      return "not_configured";
    }
    // stylegate:ignore ANY-CON-005 reason="createAccount looks the account up again in its own transaction, so two seeds at once make one account"
    const found = await ctx.runQuery(internal.seeds.testAccount.existing, { email: account.email });
    if (found !== null) {
      return found;
    }
    await createAccount(ctx, {
      provider: "password",
      account: { id: account.email, secret: account.password },
      profile: { email: account.email, emailVerified: true },
    });
    return "created";
  },
});
