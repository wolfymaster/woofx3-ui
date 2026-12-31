import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ConvexError } from "convex/values";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { newBackend } from "../lib/convexTest.testing";
import { insertProjection } from "../lib/orgBilling.testing";

const PLAN_ENDS = "2027-01-01T00:00:00.000Z";
const realFetch = globalThis.fetch;
const saved = { url: process.env.MAINTENANCE_API_URL, key: process.env.MAINTENANCE_API_KEY };

type Answer = { status: number; body: unknown };
let answers: Record<string, Answer> = {};
let asked: string[] = [];

const settings = (cancelAt: string | null): Answer => ({
  status: 200,
  body: { email: null, paymentMethod: null, cancelAt },
});
const RUNNING: Answer = { status: 200, body: { cancelAt: null } };
const ENDED: Answer = { status: 409, body: { error: { code: "not_subscribed", message: "ended" } } };

beforeEach(() => {
  answers = {};
  asked = [];
  process.env.MAINTENANCE_API_URL = "https://plane.test";
  process.env.MAINTENANCE_API_KEY = "key";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input));
    asked.push(`${init?.method ?? "GET"} ${pathname}`);
    const answer = Object.entries(answers).find(([suffix]) => pathname.endsWith(suffix))?.[1];
    return new Response(JSON.stringify(answer?.body ?? {}), { status: answer?.status ?? 500 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  process.env.MAINTENANCE_API_URL = saved.url;
  process.env.MAINTENANCE_API_KEY = saved.key;
});

type Hosting = "managed" | "external";
type Status = Doc<"engineProvisioning">["status"];

async function seed(
  options: { hosting?: Hosting; subscribed?: boolean; second?: { hosting: Hosting; status?: Status } } = {}
) {
  const { hosting = "managed", subscribed = true, second } = options;
  const t = newBackend();
  const { ownerId, instanceId } = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId, createdAt: 1 });
    await insertProjection(ctx, accountId, { hasProviderSubscription: subscribed });
    const addEngine = async (engineHosting: Hosting, status?: Status) => {
      const id = await ctx.db.insert("instances", {
        accountId,
        name: "Engine",
        url: "https://engine.test",
        hosting: engineHosting,
        createdAt: 1,
      });
      if (status !== undefined) {
        await ctx.db.insert("engineProvisioning", {
          instanceId: id,
          accountId,
          requestedBy: ownerId,
          slug: "engine",
          status,
          steps: [],
          registrationToken: "token",
          createdAt: 1,
          updatedAt: 1,
        });
      }
      return id;
    };
    const instanceId = await addEngine(hosting, hosting === "managed" ? "failed" : undefined);
    if (second) {
      await addEngine(second.hosting, second.status);
    }
    return { ownerId, instanceId };
  });
  const owner = t.withIdentity({ subject: `${ownerId}|session` });
  const exists = async (id: Id<"instances">) => (await t.run((ctx) => ctx.db.get(id))) !== null;
  return { owner, instanceId, exists };
}

async function refusalOf(call: Promise<unknown>): Promise<unknown> {
  try {
    await call;
  } catch (error) {
    return error instanceof ConvexError ? (error.data as { code?: unknown }).code : "other";
  }
  return null;
}

describe("deleting the last hosted engine of an org with a plan", () => {
  test("is refused by both delete actions while the plan renews, and nothing is removed", async () => {
    answers = { "/settings": settings(null), "/resume": RUNNING };
    const { owner, instanceId, exists } = await seed();
    expect(await refusalOf(owner.action(api.instances.deleteInstance, { instanceId }))).toBe("plan_active");
    expect(await refusalOf(owner.action(api.provisioning.deleteManagedEngine, { instanceId }))).toBe("plan_active");
    expect(await exists(instanceId)).toBe(true);
  });

  test("goes ahead once the cancellation is booked, without touching the booking", async () => {
    answers = { "/settings": settings(PLAN_ENDS), "/resume": RUNNING };
    const { owner, instanceId, exists } = await seed();
    await owner.action(api.instances.deleteInstance, { instanceId });
    expect(await exists(instanceId)).toBe(false);
    expect(asked.some((call) => call.endsWith("/resume"))).toBe(false);
  });

  test("goes ahead when the plan has already ended, which nobody can cancel", async () => {
    answers = { "/settings": settings(null), "/resume": ENDED };
    const { owner, instanceId, exists } = await seed();
    await owner.action(api.instances.deleteInstance, { instanceId });
    expect(await exists(instanceId)).toBe(false);
  });

  test("is refused while billing cannot be asked", async () => {
    const { owner, instanceId, exists } = await seed();
    expect(await refusalOf(owner.action(api.instances.deleteInstance, { instanceId }))).toBe("unexpected_response");
    expect(await exists(instanceId)).toBe(true);
  });

  test.each(["deprovisioning", "deleted"] as const)(
    "another engine that is %s does not keep the plan in use",
    async (status) => {
      answers = { "/settings": settings(null), "/resume": RUNNING };
      const { owner, instanceId } = await seed({ second: { hosting: "managed", status } });
      expect(await refusalOf(owner.action(api.instances.deleteInstance, { instanceId }))).toBe("plan_active");
    }
  );

  test("a self-hosted engine does not keep the plan in use", async () => {
    answers = { "/settings": settings(null), "/resume": RUNNING };
    const { owner, instanceId } = await seed({ second: { hosting: "external" } });
    expect(await refusalOf(owner.action(api.instances.deleteInstance, { instanceId }))).toBe("plan_active");
  });
});

describe("an engine the plan does not depend on is deleted without asking billing", () => {
  test.each([
    ["one of several hosted engines", { second: { hosting: "managed", status: "registered" } }],
    ["a self-hosted engine", { hosting: "external" }],
    ["an org that never subscribed", { subscribed: false }],
  ] as const)("%s", async (_name, options) => {
    const { owner, instanceId, exists } = await seed(options);
    await owner.action(api.instances.deleteInstance, { instanceId });
    expect(await exists(instanceId)).toBe(false);
    expect(asked).toEqual([]);
  });
});
