import { afterEach, describe, expect, test } from "bun:test";
import { newHttpBatchRpcResponse, RpcTarget } from "capnweb";
import { api } from "./_generated/api";
import { newBackend } from "./lib/convexTest.testing";

const COMMAND = {
  command: "hello",
  cooldown: 5,
  priority: 0,
  enabled: true,
  visibility: "public" as const,
  argumentPattern: "",
};

/** Answers through capnweb's real batch handling, so each session is used once as in production. */
class FakeEngine extends RpcTarget {
  readonly commands = [
    { ...COMMAND, id: "command-1" },
    { ...COMMAND, id: "command-2", command: "discord" },
  ];

  authenticate(): FakeEngine {
    return this;
  }

  listCommands() {
    return this.commands;
  }

  updateCommand(id: string, input: { command: string; cooldown: number }) {
    const command = this.commands.find((other) => other.id === id);
    if (!command) {
      throw new Error(`No command ${id}`);
    }
    command.command = input.command;
    command.cooldown = input.cooldown;
    return command;
  }
}

async function setup() {
  const t = newBackend();
  const { instanceId, ownerId } = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Acct", ownerId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example",
      hosting: "managed",
      clientId: "client",
      clientSecret: "secret",
      createdAt: 1,
    });
    await ctx.db.insert("instanceMembers", { instanceId, userId: ownerId, role: "owner" });
    return { instanceId, ownerId };
  });
  const engine = new FakeEngine();
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    newHttpBatchRpcResponse(new Request(input, init), engine)) as typeof fetch;
  return { t, instanceId, engine, owner: t.withIdentity({ subject: `${ownerId}|session` }) };
}

describe("updateCommand", () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("saves an edited command to the engine and the read cache", async () => {
    const { t, instanceId, engine, owner } = await setup();

    await owner.action(api.chatCommandActions.updateCommand, {
      ...COMMAND,
      instanceId,
      engineCommandId: "command-1",
      command: "hi",
      cooldown: 30,
    });

    expect(engine.commands[0]).toMatchObject({ command: "hi", cooldown: 30 });
    const cached = await t.run((ctx) => ctx.db.query("chatCommands").collect());
    expect(cached).toMatchObject([{ engineCommandId: "command-1", command: "hi", cooldown: 30 }]);
  });

  test("refuses a word another command uses and leaves the command as it was", async () => {
    const { instanceId, engine, owner } = await setup();

    await expect(
      owner.action(api.chatCommandActions.updateCommand, {
        ...COMMAND,
        instanceId,
        engineCommandId: "command-1",
        command: "Discord",
      })
    ).rejects.toThrow("discord");

    expect(engine.commands[0]?.command).toBe("hello");
  });
});
