import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { newBackend } from "../lib/convexTest.testing";
import { callerSecretEnv } from "../lib/ops/callers";

const SECRET = "b".repeat(43);
const SECRET_ENV = callerSecretEnv("billing");
const PATH = (engineId: string) => `/api/ops/engines/by-maintenance-id/${engineId}/awake-hours`;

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
  return t.fetch(path, { method: "GET", headers: { "X-Woofx3-Actor": "maintenance", ...headers } });
}

const authorized = { Authorization: `Bearer ${SECRET}` };

async function seedEngine(
  t: ReturnType<typeof newBackend>,
  instance: { hosting?: "managed" | "external"; awakeHoursOverride?: number | null }
) {
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Ada" });
    const accountId = await ctx.db.insert("accounts", { name: "Acme", ownerId: userId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example.com",
      createdAt: 1,
      hosting: instance.hosting ?? "managed",
      ...(instance.awakeHoursOverride === undefined ? {} : { awakeHoursOverride: instance.awakeHoursOverride }),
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
  });
}

describe("engines.awakeHours", () => {
  test("a missing or wrong secret is 401 in the error envelope", async () => {
    const t = newBackend();
    await seedEngine(t, {});
    for (const headers of [{}, { Authorization: `Bearer ${"x".repeat(43)}` }]) {
      const response = await get(t, PATH("eng-1"), headers);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: { code: "unauthorized", message: "Unauthorized" } });
    }
  });

  test("an unknown engine, and an engine hosted elsewhere, are 404", async () => {
    const t = newBackend();
    await seedEngine(t, { hosting: "external" });
    for (const id of ["nope", "eng-1"]) {
      const response = await get(t, PATH(id), authorized);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: { code: "not_found", message: "No managed engine with this id" },
      });
    }
  });

  test.each([
    ["unset leaves the field out", undefined, { entitlement: null }],
    ["null is kept as unlimited", null, { entitlement: null, override: null }],
    ["an integer comes back as stored", 12, { entitlement: null, override: 12 }],
    ["zero is not mistaken for unset", 0, { entitlement: null, override: 0 }],
  ])("the override %s", async (_name, stored, expected) => {
    const t = newBackend();
    await seedEngine(t, { awakeHoursOverride: stored });
    const response = await get(t, PATH("eng-1"), authorized);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: expected });
  });
});
