import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { newBackend } from "../lib/convexTest.testing";
import { USER_REMOVAL } from "./users";

type Backend = ReturnType<typeof newBackend>;

const operator = { caller: "backoffice", actor: "ops@woofx3.tv", reason: "support request" };

const EMAIL_ENV = ["MAINTENANCE_API_URL", "MAINTENANCE_API_KEY", "MAINTENANCE_EMAIL_KEY"] as const;
const savedEnv: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const name of EMAIL_ENV) {
    savedEnv[name] = process.env[name];
    delete process.env[name];
  }
});
afterEach(() => {
  for (const name of EMAIL_ENV) {
    if (savedEnv[name] === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = savedEnv[name];
    }
  }
});

async function audit(t: Backend) {
  return t.run((ctx) => ctx.db.query("opsAuditLog").collect());
}

async function seedUser(t: Backend, fields: { email?: string; verified?: boolean; password?: boolean } = {}) {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Ada",
      ...(fields.email === undefined ? {} : { email: fields.email }),
      ...(fields.verified ? { emailVerificationTime: 1 } : {}),
    });
    await ctx.db.insert("authAccounts", {
      userId,
      provider: fields.password ? "password" : "twitch",
      providerAccountId: fields.password ? (fields.email ?? "") : "12345",
    });
    return userId;
  });
}

async function everyRowOf(t: Backend, userId: Id<"users">) {
  return t.run(async (ctx) => ({
    user: await ctx.db.get(userId),
    authAccounts: await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .collect(),
    sessions: await ctx.db
      .query("authSessions")
      .withIndex("userId", (q) => q.eq("userId", userId))
      .collect(),
    members: await ctx.db
      .query("accountMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    notifications: await ctx.db
      .query("userNotifications")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  }));
}

describe("ops.users.remove", () => {
  test("deletes the user, their sign-in and their personal rows, and audits it", async () => {
    const t = newBackend();
    const userId = await seedUser(t, { email: "ada@example.com", password: true });
    const { otherAccountId } = await t.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", { name: "Owner" });
      const otherAccountId = await ctx.db.insert("accounts", { name: "Other", ownerId, createdAt: 1 });
      await ctx.db.insert("accountMembers", { accountId: otherAccountId, userId, role: "member", createdAt: 1 });
      const sessionId = await ctx.db.insert("authSessions", { userId, expirationTime: 9 });
      await ctx.db.insert("authRefreshTokens", { sessionId, expirationTime: 9 });
      return { otherAccountId };
    });

    expect(await t.mutation(internal.ops.users.remove, { userId, ...operator })).toEqual({
      ok: true,
      result: { deleted: true },
    });

    expect(await everyRowOf(t, userId)).toEqual({
      user: null,
      authAccounts: [],
      sessions: [],
      members: [],
      notifications: [],
    });
    expect(await t.run((ctx) => ctx.db.get(otherAccountId))).not.toBeNull();
    expect(await t.run((ctx) => ctx.db.query("authRefreshTokens").collect())).toEqual([]);
    expect((await audit(t))[0]).toMatchObject({ action: "users.delete", target: userId, result: "ok" });
  });

  test("refuses a user who owns an organization and names it", async () => {
    const t = newBackend();
    const userId = await seedUser(t, { email: "ada@example.com" });
    await t.run(async (ctx) => {
      await ctx.db.insert("accounts", { name: "Acme", ownerId: userId, createdAt: 1 });
    });

    const outcome = await t.mutation(internal.ops.users.remove, { userId, ...operator });

    expect(outcome).toMatchObject({ ok: false, status: 409, code: "owns_accounts" });
    expect(outcome.ok ? "" : outcome.message).toContain("Acme");
    expect((await everyRowOf(t, userId)).user).not.toBeNull();
    expect((await audit(t))[0]).toMatchObject({ action: "users.delete", result: "owns_accounts" });
  });

  test("does not count an organization that is already being removed", async () => {
    const t = newBackend();
    const userId = await seedUser(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("accounts", { name: "Gone", ownerId: userId, createdAt: 1, removingAt: 5 });
    });
    expect(await t.mutation(internal.ops.users.remove, { userId, ...operator })).toMatchObject({ ok: true });
  });

  test("answers 404 for a user that is gone, and for an id that is no user's", async () => {
    const t = newBackend();
    const userId = await seedUser(t);
    await t.mutation(internal.ops.users.remove, { userId, ...operator });
    expect(await t.mutation(internal.ops.users.remove, { userId, ...operator })).toMatchObject({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(await t.mutation(internal.ops.users.remove, { userId: "not-an-id", ...operator })).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  test("finishes a user with more rows than one pass deletes", async () => {
    const t = newBackend();
    const userId = await seedUser(t);
    await t.run(async (ctx) => {
      const notificationId = await ctx.db.insert("notifications", {
        heading: "h",
        description: "d",
        audience: { kind: "all" },
        recipients: 0,
        delivering: false,
        createdBy: "system",
      });
      for (let i = 0; i < USER_REMOVAL.rowsPerPass * 2 + 5; i++) {
        await ctx.db.insert("userNotifications", { userId, notificationId, read: false });
      }
    });

    await t.mutation(internal.ops.users.remove, { userId, ...operator });
    expect((await everyRowOf(t, userId)).user).not.toBeNull();
    // Each pass schedules the next with runAfter(0), on real timers; three passes finish well inside this.
    for (let tries = 0; tries < 50 && (await everyRowOf(t, userId)).user !== null; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await t.finishInProgressScheduledFunctions();
    }

    const after = await everyRowOf(t, userId);
    expect(after.user).toBeNull();
    expect(after.notifications).toEqual([]);
  });
});

describe("ops.users writes that send email", () => {
  test("a password reset for a Twitch-only user is refused", async () => {
    const t = newBackend();
    const userId = await seedUser(t, { email: "ada@example.com" });
    expect(await t.action(internal.ops.users.requestPasswordReset, { userId, ...operator })).toMatchObject({
      ok: false,
      status: 409,
      code: "no_password_account",
    });
  });

  test("a password reset says so when the deployment has no email service", async () => {
    const t = newBackend();
    const userId = await seedUser(t, { email: "ada@example.com", password: true });
    expect(await t.action(internal.ops.users.requestPasswordReset, { userId, ...operator })).toMatchObject({
      ok: false,
      status: 503,
      code: "email_unavailable",
    });
    expect((await audit(t))[0]).toMatchObject({ action: "users.passwordReset", result: "email_unavailable" });
  });

  test("a password reset for no user is a 404", async () => {
    const t = newBackend();
    expect(await t.action(internal.ops.users.requestPasswordReset, { userId: "nope", ...operator })).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  test("resending verification answers already_verified without sending", async () => {
    const t = newBackend();
    const userId = await seedUser(t, { email: "ada@example.com", verified: true });
    expect(await t.action(internal.ops.users.resendVerification, { userId, ...operator })).toEqual({
      ok: true,
      result: { status: "already_verified" },
    });
  });

  test("resending verification to a user with no email is refused", async () => {
    const t = newBackend();
    const userId = await seedUser(t);
    expect(await t.action(internal.ops.users.resendVerification, { userId, ...operator })).toMatchObject({
      ok: false,
      status: 409,
      code: "no_email",
    });
  });
});

describe("ops.users.signOut", () => {
  test("ends every session and counts them", async () => {
    const t = newBackend();
    const userId = await seedUser(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 100_000 });
      await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 100_000 });
    });

    expect(await t.action(internal.ops.users.signOut, { userId, ...operator })).toEqual({
      ok: true,
      result: { revokedSessions: 2 },
    });
    expect((await everyRowOf(t, userId)).sessions).toEqual([]);
    expect((await audit(t))[0]).toMatchObject({ action: "users.signOut", result: "ok" });
  });
});
