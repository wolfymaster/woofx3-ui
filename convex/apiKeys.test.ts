import { afterEach, describe, expect, test } from "bun:test";
import { api } from "./_generated/api";
import { fixture } from "./lib/userPages.fixtures";
import schema from "./schema";

const KEY = "wx3_0123456789abcdef0123456789abcdef_SENTINEL";

let restoreFetch = () => {};
afterEach(() => {
  restoreFetch();
  restoreFetch = () => {};
});

/** An engine answering every call with `answer`, over capnweb's batch format; returns the request bodies it was sent. */
function stubEngine(answer: unknown): string[] {
  const bodies: string[] = [];
  const realFetch = globalThis.fetch;
  restoreFetch = () => {
    globalThis.fetch = realFetch;
  };
  globalThis.fetch = Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = String(init?.body);
    bodies.push(body);
    const pulled = body
      .split("\n")
      .map((line) => JSON.parse(line) as [string, number])
      .filter(([kind]) => kind === "pull");
    return new Response(pulled.map(([, id]) => JSON.stringify(["resolve", id, answer])).join("\n"));
  }, realFetch);
  return bodies;
}

async function registered({ flag = "on" }: { flag?: "on" | "off" } = {}) {
  const seeded = await fixture();
  await seeded.t.run(async (ctx) => {
    await ctx.db.patch(seeded.instanceId, { clientId: "engine-client", clientSecret: "engine-secret" });
    await ctx.db.insert("featureFlags", {
      key: "admin.apiKeys",
      description: "API keys",
      owner: "test",
      removeBy: "2027-06-30",
      state: flag,
      updatedBy: "test",
      updatedAt: 1,
    });
  });
  return seeded;
}

describe("apiKeys", () => {
  test("an admin gets the new key once, and Convex keeps no trace of it", async () => {
    const { t, owner, instanceId } = await registered();
    const created = { clientId: "k-1", name: "Deck", scopes: [["stream:read"]], createdAt: "now", apiKey: KEY };
    const sent = stubEngine(created);

    const answer = await owner.action(api.apiKeys.create, { instanceId, name: "Deck", scopes: ["stream:read"] });

    expect(answer.apiKey).toBe(KEY);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('"createApiKey"');
    const stored = await t.run(async (ctx) => {
      const rows: unknown[] = [];
      for (const table of Object.keys(schema.tables) as Array<keyof typeof schema.tables>) {
        rows.push(await ctx.db.query(table).collect());
      }
      return JSON.stringify(rows);
    });
    expect(stored).toContain("engine-client");
    expect(stored).not.toContain("SENTINEL");
  });

  test("an admin without the flag is refused on every action, without calling the engine", async () => {
    const { owner, instanceId } = await registered({ flag: "off" });
    const sent = stubEngine({});
    const attempts = [
      () => owner.action(api.apiKeys.list, { instanceId }),
      () => owner.action(api.apiKeys.create, { instanceId, name: "Deck", scopes: ["stream:read"] }),
      () => owner.action(api.apiKeys.revoke, { instanceId, clientId: "k-1" }),
      () => owner.action(api.apiKeys.lookupSignIn, { instanceId, userCode: "BCDF2345" }),
      () => owner.action(api.apiKeys.decideSignIn, { instanceId, pairingId: "p-1", decision: "approve" }),
    ];
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toThrow("isn't available yet (admin.apiKeys)");
    }
    expect(sent).toEqual([]);
  });

  test("refuses a scope the engine contract does not have, without calling the engine", async () => {
    const { owner, instanceId } = await registered();
    const sent = stubEngine({});
    await expect(owner.action(api.apiKeys.create, { instanceId, name: "Deck", scopes: ["tea:brew"] })).rejects.toThrow(
      "access we don't know"
    );
    expect(sent).toEqual([]);
  });

  test("a member, a stranger and a signed-out caller are refused before the engine is called", async () => {
    const { t, member, stranger, instanceId } = await registered();
    const sent = stubEngine({});
    const callers = [
      { caller: member, refusal: "Not authorized for this instance" },
      { caller: stranger, refusal: "Not authorized for this instance" },
      { caller: t, refusal: "Not authenticated" },
    ];
    for (const { caller, refusal } of callers) {
      const attempts = [
        () => caller.action(api.apiKeys.list, { instanceId }),
        () => caller.action(api.apiKeys.create, { instanceId, name: "Deck", scopes: ["stream:read"] }),
        () => caller.action(api.apiKeys.revoke, { instanceId, clientId: "k-1" }),
        () => caller.action(api.apiKeys.lookupSignIn, { instanceId, userCode: "BCDF2345" }),
        () => caller.action(api.apiKeys.decideSignIn, { instanceId, pairingId: "p-1", decision: "approve" }),
      ];
      for (const attempt of attempts) {
        await expect(attempt()).rejects.toThrow(refusal);
      }
    }
    expect(sent).toEqual([]);
  });
});
