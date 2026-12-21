import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { api } from "./_generated/api";
import { fixture } from "./lib/userPages.fixtures";

describe("waking and sleeping a Basic engine", () => {
  const realFetch = globalThis.fetch;
  const { MAINTENANCE_API_URL, MAINTENANCE_API_KEY } = process.env;
  let requests: string[] = [];
  let answer: { status: number; body: unknown } = { status: 202, body: {} };

  beforeEach(() => {
    process.env.MAINTENANCE_API_URL = "https://maintenance.test";
    process.env.MAINTENANCE_API_KEY = "key";
    requests = [];
    answer = { status: 202, body: { engineId: "eng_1", powerState: "waking" } };
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      requests.push(`${init?.method} ${String(input)}`);
      return Response.json(answer.body, { status: answer.status });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    process.env.MAINTENANCE_API_URL = MAINTENANCE_API_URL;
    process.env.MAINTENANCE_API_KEY = MAINTENANCE_API_KEY;
  });

  async function basicFixture() {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      await ctx.db.insert("plans", {
        key: "basic",
        name: "Basic",
        features: [],
        limits: [],
        updatedAt: 1,
        updatedBy: "test",
      });
      const billing = await ctx.db
        .query("orgBilling")
        .withIndex("by_account", (q) => q.eq("accountId", f.accountId))
        .first();
      await ctx.db.patch(billing?._id as NonNullable<typeof billing>["_id"], { tier: "basic" });
    });
    return f;
  }

  test("an owner's wake reaches maintenance and answers its state", async () => {
    const f = await basicFixture();
    const result = await f.owner.action(api.awakeHours.setPower, { instanceId: f.instanceId, power: "awake" });
    expect(result).toEqual({ powerState: "waking" });
    expect(requests).toEqual(["POST https://maintenance.test/v1/engines/eng_1/wake"]);
  });

  test("a sleep goes to the sleep route", async () => {
    const f = await basicFixture();
    answer = { status: 202, body: { engineId: "eng_1", powerState: "sleeping" } };
    await f.owner.action(api.awakeHours.setPower, { instanceId: f.instanceId, power: "asleep" });
    expect(requests).toEqual(["POST https://maintenance.test/v1/engines/eng_1/sleep"]);
  });

  test("out of hours is refused with words that point to packs and Starter", async () => {
    const f = await basicFixture();
    answer = { status: 409, body: { error: { code: "hours_exhausted", message: "no hours" } } };
    const attempt = f.owner.action(api.awakeHours.setPower, { instanceId: f.instanceId, power: "awake" });
    await expect(attempt).rejects.toThrow(/hours_exhausted/);
    await expect(attempt).rejects.toThrow(/Buy more hours or upgrade your plan/);
  });

  test("a wake refused until the organization subscribes says so", async () => {
    const f = await basicFixture();
    answer = { status: 409, body: { error: { code: "subscription_required", message: "no subscription" } } };
    const attempt = f.owner.action(api.awakeHours.setPower, { instanceId: f.instanceId, power: "awake" });
    await expect(attempt).rejects.toThrow(/subscription_required/);
    await expect(attempt).rejects.toThrow(/needs a subscription to wake/);
  });

  test("a member who may only view the engine cannot change its power", async () => {
    const f = await basicFixture();
    await expect(
      f.member.action(api.awakeHours.setPower, { instanceId: f.instanceId, power: "awake" })
    ).rejects.toThrow();
    expect(requests).toEqual([]);
  });

  test("an engine off the Basic plan is not touched", async () => {
    const f = await fixture();
    await expect(f.owner.action(api.awakeHours.setPower, { instanceId: f.instanceId, power: "awake" })).rejects.toThrow(
      /not_sleeping_tier/
    );
    expect(requests).toEqual([]);
  });

  test("an extend reaches maintenance with the hours and answers the new time", async () => {
    const f = await basicFixture();
    answer = { status: 200, body: { engineId: "eng_1", idleSleepAt: "2026-12-21T20:00:00.000Z" } };
    const result = await f.owner.action(api.awakeHours.extendIdleSleepBy, { instanceId: f.instanceId, hours: 2 });
    expect(result).toEqual({ idleSleepAt: "2026-12-21T20:00:00.000Z" });
    expect(requests).toEqual(["POST https://maintenance.test/v1/engines/eng_1/idle-sleep/extend"]);
  });

  test("an extend with nothing pending is refused in words", async () => {
    const f = await basicFixture();
    answer = { status: 409, body: { error: { code: "not_idle_timed", message: "no" } } };
    await expect(
      f.owner.action(api.awakeHours.extendIdleSleepBy, { instanceId: f.instanceId, hours: 1 })
    ).rejects.toThrow(/not_idle_timed/);
  });

  test("an older maintenance without the extend route answers a friendly not-available error", async () => {
    const f = await basicFixture();
    answer = { status: 404, body: { error: { code: "not_found", message: "no route" } } };
    await expect(
      f.owner.action(api.awakeHours.extendIdleSleepBy, { instanceId: f.instanceId, hours: 1 })
    ).rejects.toThrow(/not_available_yet/);
  });

  test("a read from an older maintenance without idleSleepAt answers null", async () => {
    const f = await basicFixture();
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/awake-hours")) {
        return Response.json({
          periodEnd: "2026-12-31T00:00:00.000Z",
          usedSeconds: 0,
          includedSeconds: 3600,
          packSeconds: 0,
          exhausted: false,
        });
      }
      return Response.json({ engine: { powerState: "awake" } });
    }) as typeof fetch;
    const reading = await f.owner.action(api.awakeHours.read, { instanceId: f.instanceId });
    expect(reading?.idleSleepAt).toBeNull();
  });
});
