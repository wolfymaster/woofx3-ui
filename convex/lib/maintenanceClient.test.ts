import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  checkSlugAvailability,
  createEngine,
  currentRelease,
  deleteEngine,
  ensureCompanionRoute,
  getEngine,
  isEngineNotFound,
  isMaintenanceConfigured,
  MaintenanceApiError,
  powerRefusal,
  redeployEngine,
  redeployRefusal,
  removeCompanionRoute,
  retryRun,
  sleepEngine,
  wakeEngine,
} from "./maintenanceClient";

const realFetch = globalThis.fetch;
const env = process.env;

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

let calls: Call[] = [];

/** Answers every request with `response`, recording what was sent. */
function stubFetch(response: { status: number; body: unknown }) {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: Object.fromEntries(headers.entries()),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return new Response(JSON.stringify(response.body), { status: response.status });
  }) as typeof fetch;
}

beforeEach(() => {
  calls = [];
  env.MAINTENANCE_API_URL = "https://maintenance.woofx3.tv/";
  env.MAINTENANCE_API_KEY = "wx3m_0123456789abcdef_key";
});

afterEach(() => {
  globalThis.fetch = realFetch;
  env.MAINTENANCE_API_URL = undefined;
  env.MAINTENANCE_API_KEY = undefined;
});

const engine = { id: "eng_1", slug: "wolfymaster", publicUrl: null };
const run = { id: "run_1", kind: "provision", status: "pending", currentStep: "reserve", error: null, steps: [] };

describe("createEngine", () => {
  it("sends the customer-engine request the maintenance API expects", async () => {
    stubFetch({ status: 202, body: { engine, run } });

    await createEngine(
      {
        slug: "wolfymaster",
        owner: { type: "woofx3-ui", ref: "acc_1" },
        externalRef: "inst_1",
        registrationToken: "token-value",
        callbackUrl: "https://example.convex.site/api/webhooks/maintenance",
        twitchChannel: "wolfymaster",
      },
      "prov_1"
    );

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.url).toBe("https://maintenance.woofx3.tv/v1/engines");
    expect(call.method).toBe("POST");
    expect(call.headers.authorization).toBe("Bearer wx3m_0123456789abcdef_key");
    // Stable per engine, so a retried action returns the original run instead
    // of provisioning a second engine.
    expect(call.headers["idempotency-key"]).toBe("prov_1");
    expect(call.body).toEqual({
      kind: "customer",
      version: "latest",
      slug: "wolfymaster",
      owner: { type: "woofx3-ui", ref: "acc_1" },
      externalRef: "inst_1",
      registrationToken: "token-value",
      callbackUrl: "https://example.convex.site/api/webhooks/maintenance",
      twitchChannel: "wolfymaster",
    });
  });

  it("surfaces the API's error code, which callers branch on", async () => {
    stubFetch({ status: 409, body: { error: { code: "slug_taken", message: "that slug is in use" } } });

    const failure = createEngine(
      {
        slug: "taken",
        owner: { type: "woofx3-ui", ref: "acc_1" },
        externalRef: "inst_1",
        registrationToken: "token-value",
        callbackUrl: "https://example.convex.site/api/webhooks/maintenance",
      },
      "prov_1"
    );

    await expect(failure).rejects.toBeInstanceOf(MaintenanceApiError);
    const error = await failure.catch((err: MaintenanceApiError) => err);
    expect(error.code).toBe("slug_taken");
    expect(error.status).toBe(409);
    expect(error.message).toBe("that slug is in use");
  });

  it("still produces an error when the body is not the API's error shape", async () => {
    stubFetch({ status: 502, body: "<html>bad gateway</html>" });

    const error = await createEngine(
      {
        slug: "wolfymaster",
        owner: { type: "woofx3-ui", ref: "acc_1" },
        externalRef: "inst_1",
        registrationToken: "token-value",
        callbackUrl: "https://example.convex.site/api/webhooks/maintenance",
      },
      "prov_1"
    ).catch((err: MaintenanceApiError) => err);

    expect(error.code).toBe("http_error");
    expect(error.status).toBe(502);
  });
});

describe("deadline", () => {
  it("bounds every request with an abort signal, so a hung API can't outlive the action", async () => {
    let signal: AbortSignal | null | undefined;
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      signal = init?.signal;
      return new Response(JSON.stringify({ engine, run }), { status: 202 });
    }) as typeof fetch;

    await getEngine("eng_1");

    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
  });
});

describe("other routes", () => {
  it("asks about a slug as a customer slug", async () => {
    stubFetch({ status: 200, body: { available: true } });
    expect(await checkSlugAvailability("wolfymaster")).toEqual({ available: true });
    expect(calls[0].url).toBe("https://maintenance.woofx3.tv/v1/slugs/wolfymaster?kind=customer");
  });

  it("resumes a run by engine and run id", async () => {
    stubFetch({ status: 202, body: { engine, run } });
    await retryRun("eng_1", "run_1", "prov_1:retry:run_1");
    expect(calls[0].url).toBe("https://maintenance.woofx3.tv/v1/engines/eng_1/runs/run_1/retry");
    expect(calls[0].method).toBe("POST");
    expect(calls[0].headers["idempotency-key"]).toBe("prov_1:retry:run_1");
  });

  it("deprovisions with DELETE", async () => {
    stubFetch({ status: 202, body: { engine, run } });
    await deleteEngine("eng_1", "prov_1:delete");
    expect(calls[0].url).toBe("https://maintenance.woofx3.tv/v1/engines/eng_1");
    expect(calls[0].method).toBe("DELETE");
  });

  it("tells an engine the API no longer has apart from other failures", async () => {
    stubFetch({ status: 404, body: { error: { code: "engine_not_found", message: "no such engine" } } });
    expect(isEngineNotFound(await deleteEngine("eng_1", "key").catch((err: unknown) => err))).toBe(true);

    stubFetch({ status: 502, body: "<html>bad gateway</html>" });
    expect(isEngineNotFound(await deleteEngine("eng_1", "key").catch((err: unknown) => err))).toBe(false);
    expect(isEngineNotFound(new Error("network"))).toBe(false);
  });
});

describe("upgrades", () => {
  it("asks for a redeploy without naming a version", async () => {
    stubFetch({ status: 202, body: { engine, run } });
    await redeployEngine("eng_1", "prov_1:upgrade:v0.2.0:1");
    expect(calls[0].url).toBe("https://maintenance.woofx3.tv/v1/engines/eng_1/redeploy");
    expect(calls[0].method).toBe("POST");
    expect(calls[0].headers["idempotency-key"]).toBe("prov_1:upgrade:v0.2.0:1");
    expect(calls[0].body).toEqual({});
  });

  it("reads the offered release", async () => {
    stubFetch({ status: 200, body: { version: "v0.2.0", publishedAt: null } });
    expect(await currentRelease()).toEqual({ version: "v0.2.0", publishedAt: null });
    expect(calls[0].url).toBe("https://maintenance.woofx3.tv/v1/releases/current");
  });

  it("names the refusals an upgrade can meet, and nothing else", async () => {
    stubFetch({ status: 409, body: { error: { code: "already_current", message: "already runs v0.2.0" } } });
    const refused = await redeployEngine("eng_1", "key").catch((err: unknown) => err);
    expect(redeployRefusal(refused)).toBe("already_current");

    stubFetch({ status: 409, body: { error: { code: "engine_deleted", message: "engine is deleted" } } });
    const other = await redeployEngine("eng_1", "key").catch((err: unknown) => err);
    expect(redeployRefusal(other)).toBeNull();
    expect(redeployRefusal(new Error("network"))).toBeNull();
  });
});

describe("configuration", () => {
  it("is unconfigured until both variables are set", async () => {
    env.MAINTENANCE_API_KEY = undefined;
    expect(isMaintenanceConfigured()).toBe(false);
    await expect(checkSlugAvailability("wolfymaster")).rejects.toThrow(/not configured/);
  });

  it("is configured when both are present", () => {
    expect(isMaintenanceConfigured()).toBe(true);
  });
});

describe("companion routes", () => {
  it("allocates an instance's companion hostname idempotently", async () => {
    stubFetch({ status: 200, body: { hostname: "c-abcdefghijkl.woofx3.tv" } });

    expect(await ensureCompanionRoute("j57abc")).toEqual({ hostname: "c-abcdefghijkl.woofx3.tv" });
    expect(calls[0].url).toBe("https://maintenance.woofx3.tv/v1/companion-routes/j57abc");
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].headers["idempotency-key"]).toBe("j57abc");
  });

  it("treats removing a hostname that is already gone as done", async () => {
    stubFetch({ status: 404, body: { error: { code: "not_found", message: "No such route" } } });
    await removeCompanionRoute("j57abc");
    expect(calls[0].method).toBe("DELETE");

    stubFetch({ status: 500, body: { error: { code: "internal", message: "boom" } } });
    await expect(removeCompanionRoute("j57abc")).rejects.toBeInstanceOf(MaintenanceApiError);
  });
});

describe("power routes", () => {
  it("posts the wake and the sleep to the owner's routes", async () => {
    stubFetch({ status: 202, body: { engineId: "eng_1", powerState: "waking" } });
    expect(await wakeEngine("eng_1")).toEqual({ engineId: "eng_1", powerState: "waking" });
    await sleepEngine("eng_1");
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "POST https://maintenance.woofx3.tv/v1/engines/eng_1/wake",
      "POST https://maintenance.woofx3.tv/v1/engines/eng_1/sleep",
    ]);
  });

  it.each([
    ["hours_exhausted", "hours_exhausted"],
    ["engine_busy", "engine_busy"],
    ["slug_taken", null],
  ])("names the refusal %p as %p", async (code, expected) => {
    stubFetch({ status: 409, body: { error: { code, message: "no" } } });
    const error = await wakeEngine("eng_1").catch((caught: unknown) => caught);
    expect(powerRefusal(error)).toBe(expected);
  });

  it("does not take another status for a refusal", async () => {
    stubFetch({ status: 404, body: { error: { code: "hours_exhausted", message: "no" } } });
    expect(powerRefusal(await wakeEngine("eng_1").catch((caught: unknown) => caught))).toBeNull();
  });
});
