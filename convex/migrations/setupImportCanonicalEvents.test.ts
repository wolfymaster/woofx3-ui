import { describe, expect, test } from "bun:test";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { newBackend, runMigration } from "../lib/convexTest.testing";
import { canonicalImportEvent } from "./setupImportCanonicalEvents";

describe("canonicalImportEvent", () => {
  test.each([
    ["channel.follow", "follow.received"],
    ["channelpoints.redeem", "reward.redeemed"],
    ["stream.online", "stream.started"],
    ["chat.command.hug", "command.hug.invoked"],
    ["chat.command.1up", "command.1up.invoked"],
    ["chat.command.so-cool", "command.so-cool.invoked"],
    ["follow.received", null],
    ["command.hug.invoked", null],
    ["chat.command.*", null],
    ["chat.command.", null],
    ["acme.thing.happened", null],
  ])("%s -> %s", (event, expected) => {
    expect(canonicalImportEvent(event)).toBe(expected);
  });
});

async function seedItems(t: ReturnType<typeof newBackend>, specs: unknown[]): Promise<Id<"setupImportItems">[]> {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId: userId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", { accountId, name: "Main", url: "https://a", createdAt: 1 });
    const importId = await ctx.db.insert("setupImports", {
      instanceId,
      source: "firebot",
      label: "import",
      createdByUserId: userId,
      createdAt: 1,
      status: "review",
      leftovers: [],
    });
    const ids: Id<"setupImportItems">[] = [];
    for (const [order, spec] of specs.entries()) {
      ids.push(
        await ctx.db.insert("setupImportItems", {
          importId,
          instanceId,
          source: "firebot",
          order,
          key: `item-${order}`,
          kind: "workflow",
          name: `item ${order}`,
          origin: "test",
          readiness: "ready",
          notes: [],
          steps: [],
          spec,
          outcome: "pending",
        })
      );
    }
    return ids;
  });
}

const trigger = (event: string) => ({ kind: "event", event, conditions: [], logic: "and" });

describe("setupImportCanonicalEvents", () => {
  test("rewrites trigger events only, keeps slugs and outcome, and a second run changes nothing", async () => {
    const t = newBackend();
    const message = "say channel.follow happened";
    const ids = await seedItems(t, [
      { name: "a", trigger: trigger("channel.follow"), steps: [{ message }] },
      { name: "b", trigger: trigger("chat.command.1up"), steps: [] },
      { name: "c", trigger: trigger("chat.command.so-cool"), steps: [] },
      { name: "d", trigger: trigger("follow.received"), steps: [] },
      { name: "e", trigger: trigger("acme.thing.happened"), steps: [] },
      { name: "f", trigger: { kind: "schedule" }, steps: [] },
    ]);
    const migration = internal.migrations.setupImportCanonicalEvents.setupImportCanonicalEvents;
    const read = () => t.run((ctx) => Promise.all(ids.map((id) => ctx.db.get(id))));

    await runMigration(t, migration);
    const first = await read();
    expect(first.map((item) => (item?.spec as { trigger: { event?: string } }).trigger.event)).toEqual([
      "follow.received",
      "command.1up.invoked",
      "command.so-cool.invoked",
      "follow.received",
      "acme.thing.happened",
      undefined,
    ]);
    expect((first[0]?.spec as { steps: Array<{ message: string }> }).steps[0].message).toBe(message);
    expect(first.every((item) => item?.outcome === "pending")).toBe(true);

    await runMigration(t, migration);
    expect(await read()).toEqual(first);
  });
});
