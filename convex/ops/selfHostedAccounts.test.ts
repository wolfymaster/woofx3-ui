import { describe, expect, test } from "bun:test";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { newBackend } from "../lib/convexTest.testing";

type Hosting = Doc<"instances">["hosting"];

async function seedAccounts(t: ReturnType<typeof newBackend>, accounts: Record<string, Hosting[]>) {
  await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    for (const [name, engines] of Object.entries(accounts)) {
      const accountId = await ctx.db.insert("accounts", { name, ownerId, createdAt: 1 });
      for (const hosting of engines) {
        await ctx.db.insert("instances", { accountId, name: "Box", url: "https://b.example", hosting, createdAt: 1 });
      }
    }
  });
}

describe("self-hosted engines in the ops account list", () => {
  const accounts = {
    "Hosted Cats": ["managed"],
    "Mixed Cats": ["managed", "external", "external"],
    "Old Dogs": [undefined],
    "Empty Dogs": [],
  } satisfies Record<string, Hosting[]>;

  test("each account carries its count, a row without a hosting included", async () => {
    const t = newBackend();
    await seedAccounts(t, accounts);
    const { page } = await t.query(internal.ops.reads.searchAccounts, { cursor: null });
    expect(Object.fromEntries(page.map((account) => [account.name, account.selfHostedEngineCount]))).toEqual({
      "Hosted Cats": 0,
      "Mixed Cats": 2,
      "Old Dogs": 1,
      "Empty Dogs": 0,
    });
  });

  test.each<[string | undefined, string[]]>([
    [undefined, ["Mixed Cats", "Old Dogs"]],
    ["Cats", ["Mixed Cats"]],
  ])("the filter with search %p keeps only accounts that have one, once each", async (q, names) => {
    const t = newBackend();
    await seedAccounts(t, accounts);
    const { page } = await t.query(internal.ops.reads.searchAccounts, { q, cursor: null, selfHosted: true });
    expect(page.map((account) => account.name).sort()).toEqual(names);
  });
});
