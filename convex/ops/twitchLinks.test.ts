import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Id } from "../_generated/dataModel";
import { newBackend } from "../lib/convexTest.testing";
import { callerSecretEnv } from "../lib/ops/callers";

const SECRET = "b".repeat(43);
const SECRET_ENV = callerSecretEnv("billing");
const ENGINE_PATH = (engineId: string) => `/api/ops/engines/by-maintenance-id/${engineId}/twitch-links`;
const SEALED_ACCESS = "sealed-access-token";
const SEALED_REFRESH = "sealed-refresh-token";

let saved: string | undefined;
beforeEach(() => {
  saved = process.env[SECRET_ENV];
  process.env[SECRET_ENV] = SECRET;
});
afterEach(() => {
  if (saved === undefined) {
    delete process.env[SECRET_ENV];
  } else {
    process.env[SECRET_ENV] = saved;
  }
});

function get(t: ReturnType<typeof newBackend>, path: string, headers: Record<string, string> = {}) {
  return t.fetch(path, {
    method: "GET",
    headers: { "X-Woofx3-Actor": "maintenance", ...headers },
  });
}

const authorized = { Authorization: `Bearer ${SECRET}` };

async function seedEngine(
  t: ReturnType<typeof newBackend>,
  links: { channelId: string; scopes: string[]; login?: string; authFailedAt?: number; platform?: string }[]
) {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Ada" });
    const accountId = await ctx.db.insert("accounts", { name: "Acme", ownerId: userId, createdAt: 1 });
    const instanceId: Id<"instances"> = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example.com",
      createdAt: 1,
    });
    await ctx.db.insert("engineProvisioning", {
      instanceId,
      accountId,
      requestedBy: userId,
      maintenanceEngineId: "eng-1",
      slug: "main",
      status: "registered",
      steps: [],
      registrationToken: "r",
      updatedAt: 1,
      createdAt: 1,
    });
    for (const link of links) {
      await ctx.db.insert("platformLinks", {
        instanceId,
        platform: link.platform ?? "twitch",
        platformUserId: link.channelId,
        platformUsername: "Display Name",
        platformLogin: link.login,
        channelId: link.channelId,
        sealedAccessToken: SEALED_ACCESS,
        sealedRefreshToken: SEALED_REFRESH,
        expiresAt: 1,
        scopes: link.scopes,
        authFailedAt: link.authFailedAt,
      });
    }
  });
}

describe("engines.twitchLinks", () => {
  test("a missing or wrong secret is 401 in the error envelope", async () => {
    const t = newBackend();
    await seedEngine(t, []);
    for (const headers of [{}, { Authorization: `Bearer ${"x".repeat(43)}` }]) {
      const response = await get(t, ENGINE_PATH("eng-1"), headers);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: { code: "unauthorized", message: "Unauthorized" } });
    }
  });

  test("an unknown engine is 404", async () => {
    const t = newBackend();
    await seedEngine(t, []);
    const response = await get(t, ENGINE_PATH("nope"), authorized);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: "not_found", message: "No such engine" } });
  });

  test("scopes come back exactly as stored, and a link with no stored login answers null", async () => {
    const t = newBackend();
    const scopes = ["user:read:chat", "channel:read:subscriptions", "bits:read"];
    await seedEngine(t, [{ channelId: "42", scopes }]);
    const response = await get(t, ENGINE_PATH("eng-1"), authorized);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: { links: [{ channelId: "42", login: null, scopes, revoked: false }] },
    });
  });

  test("a link whose refresh was refused is flagged revoked, with its stored login", async () => {
    const t = newBackend();
    await seedEngine(t, [{ channelId: "42", scopes: ["bits:read"], login: "ada", authFailedAt: 5 }]);
    const body = (await (await get(t, ENGINE_PATH("eng-1"), authorized)).json()) as {
      data: { links: { login: string; revoked: boolean }[] };
    };
    expect(body.data.links).toEqual([expect.objectContaining({ login: "ada", revoked: true })]);
  });

  test("links of other platforms are left out and an unlinked engine has an empty list", async () => {
    const t = newBackend();
    await seedEngine(t, [{ channelId: "9", scopes: [], platform: "youtube" }]);
    const body = await (await get(t, ENGINE_PATH("eng-1"), authorized)).json();
    expect(body).toEqual({ data: { links: [] } });
  });

  test("the answer carries no token", async () => {
    const t = newBackend();
    await seedEngine(t, [{ channelId: "42", scopes: ["bits:read"], login: "ada" }]);
    const text = await (await get(t, ENGINE_PATH("eng-1"), authorized)).text();
    expect(text).not.toContain(SEALED_ACCESS);
    expect(text).not.toContain(SEALED_REFRESH);
    expect(text.toLowerCase()).not.toContain("token");
  });
});
