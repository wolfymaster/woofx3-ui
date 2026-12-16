import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { api, internal } from "./_generated/api";
import { newBackend } from "./lib/convexTest.testing";

type Backend = ReturnType<typeof newBackend>;

const realFetch = globalThis.fetch;
const saved = {
  url: process.env.MAINTENANCE_API_URL,
  key: process.env.MAINTENANCE_API_KEY,
  twitchId: process.env.AUTH_TWITCH_ID,
  site: process.env.CONVEX_SITE_URL,
};

interface Seen {
  path: string;
  method: string;
  body: unknown;
}

let seen: Seen[] = [];
let answer: { status: number; body: unknown };

const WAIVER_BODY = {
  enabled: true,
  planWaivable: true,
  link: { twitchUserId: "1234", grantState: "granted", linkedAt: "2026-12-01T00:00:00.000Z" },
  lastDecision: {
    outcome: "waived",
    reason: "Subscribed on Twitch (tier 1000).",
    periodStart: "2026-12-02T00:00:00.000Z",
    decidedAt: "2026-12-02T00:00:01.000Z",
  },
};

beforeEach(() => {
  seen = [];
  answer = { status: 200, body: WAIVER_BODY };
  process.env.MAINTENANCE_API_URL = "https://plane.test";
  process.env.MAINTENANCE_API_KEY = "key";
  process.env.AUTH_TWITCH_ID = "twitch-client";
  process.env.CONVEX_SITE_URL = "https://deployment.convex.site";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({
      path: new URL(String(input)).pathname,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  process.env.MAINTENANCE_API_URL = saved.url;
  process.env.MAINTENANCE_API_KEY = saved.key;
  process.env.AUTH_TWITCH_ID = saved.twitchId;
  process.env.CONVEX_SITE_URL = saved.site;
});

async function seedOrg(t: Backend) {
  return t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    const adminId = await ctx.db.insert("users", { name: "Admin" });
    const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId, createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: ownerId, role: "owner", createdAt: 1 });
    await ctx.db.insert("accountMembers", { accountId, userId: adminId, role: "admin", createdAt: 1 });
    return { ownerId, adminId, accountId };
  });
}

const as = (t: Backend, userId: string) => t.withIdentity({ subject: `${userId}|s` });

describe("billingWaiver.read", () => {
  test("the owner reads the friendly state, with no Twitch id or reason", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const view = await as(t, ownerId).action(api.billingWaiver.read, { accountId });
    expect(view).toEqual({ status: "waived", planWaivable: true, checkedAt: Date.parse("2026-12-02T00:00:01.000Z") });
    expect(seen).toEqual([{ path: `/v1/billing/accounts/${accountId}/twitch-waiver`, method: "GET", body: undefined }]);
  });

  test("a deployment whose plane waives nothing shows nothing", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answer = { status: 200, body: { ...WAIVER_BODY, enabled: false } };
    expect(await as(t, ownerId).action(api.billingWaiver.read, { accountId })).toBeNull();
  });

  test("an admin is refused before the plane is asked", async () => {
    const t = newBackend();
    const { adminId, accountId } = await seedOrg(t);
    await expect(as(t, adminId).action(api.billingWaiver.read, { accountId })).rejects.toThrow();
    expect(seen).toEqual([]);
  });
});

describe("billingWaiver.startLink", () => {
  test("the owner gets Twitch's consent page for the one scope, and the state remembers who and which org", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const { authorizeUrl } = await as(t, ownerId).action(api.billingWaiver.startLink, { accountId });
    const url = new URL(authorizeUrl);
    expect(`${url.origin}${url.pathname}`).toBe("https://id.twitch.tv/oauth2/authorize");
    expect(url.searchParams.get("scope")).toBe("user:read:subscriptions");
    expect(url.searchParams.get("force_verify")).toBe("true");
    const consumed = await t.mutation(internal.twitchAuth.validateAndConsumeState, {
      state: url.searchParams.get("state") ?? "",
    });
    expect(consumed).toMatchObject({ userId: ownerId, waiverAccountId: accountId, instanceId: null, nonceHash: null });
  });

  test("an admin cannot start it", async () => {
    const t = newBackend();
    const { adminId, accountId } = await seedOrg(t);
    await expect(as(t, adminId).action(api.billingWaiver.startLink, { accountId })).rejects.toThrow();
  });

  test("it is not offered where the plane waives nothing", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answer = { status: 200, body: { ...WAIVER_BODY, enabled: false } };
    await expect(as(t, ownerId).action(api.billingWaiver.startLink, { accountId })).rejects.toThrow("not set up");
  });
});

describe("billingWaiver.completeLink", () => {
  test("the Twitch id the callback proved is what the plane is given", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    const result = await t.action(internal.billingWaiver.completeLink, {
      accountId,
      userId: ownerId,
      twitchUserId: "1234",
    });
    expect(result).toEqual({ ok: true });
    expect(seen).toEqual([
      { path: `/v1/billing/accounts/${accountId}/twitch-link`, method: "PUT", body: { twitchUserId: "1234" } },
    ]);
  });

  test("a Twitch account another organization holds is told apart", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answer = { status: 409, body: { error: { code: "twitch_user_in_use", message: "taken" } } };
    expect(
      await t.action(internal.billingWaiver.completeLink, { accountId, userId: ownerId, twitchUserId: "1234" })
    ).toEqual({ ok: false, error: "twitch_in_use" });
  });

  test("anything else the plane refuses is a retry, not an accusation", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answer = { status: 503, body: { error: { code: "payment_unavailable", message: "down" } } };
    expect(
      await t.action(internal.billingWaiver.completeLink, { accountId, userId: ownerId, twitchUserId: "1234" })
    ).toEqual({ ok: false, error: "link_failed" });
  });

  test("a user whose role changed while they were on Twitch links nothing", async () => {
    const t = newBackend();
    const { adminId, accountId } = await seedOrg(t);
    expect(
      await t.action(internal.billingWaiver.completeLink, { accountId, userId: adminId, twitchUserId: "1234" })
    ).toEqual({ ok: false, error: "not_permitted" });
    expect(seen).toEqual([]);
  });
});

describe("billingWaiver.unlink", () => {
  test("the owner removes the connection", async () => {
    const t = newBackend();
    const { ownerId, accountId } = await seedOrg(t);
    answer = { status: 200, body: { ...WAIVER_BODY, link: null } };
    expect(await as(t, ownerId).action(api.billingWaiver.unlink, { accountId })).toMatchObject({
      status: "not_linked",
    });
    expect(seen[0]).toMatchObject({ method: "DELETE", path: `/v1/billing/accounts/${accountId}/twitch-link` });
  });
});
