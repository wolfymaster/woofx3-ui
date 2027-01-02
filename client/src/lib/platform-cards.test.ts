import { describe, expect, test } from "bun:test";
import type { InstalledModule } from "@/engine/types";
import type { Connection, ConnectionState } from "@/lib/connection-status";
import { platformCards } from "@/lib/platform-cards";

function installed(id: string, manifest: Record<string, unknown>, over: Partial<InstalledModule> = {}) {
  return {
    id,
    name: id,
    description: "",
    version: "1.0.0",
    tags: [],
    status: "installed",
    moduleKey: `${id}:1.0.0:abc1234`,
    provenance: "marketplace",
    manifest,
    ...over,
  } as unknown as InstalledModule;
}

const platform = (id: string, manifest: Record<string, unknown> = {}, over: Partial<InstalledModule> = {}) =>
  installed(id, { category: "platform", ...manifest }, over);

const states = (byId: Record<string, ConnectionState>) =>
  new Map(Object.entries(byId).map(([id, state]): [string, Connection] => [id, { id, label: id, state, detail: "" }]));

const ids = (modules: InstalledModule[], connections = states({})) =>
  platformCards(modules, connections).map((card) => card.moduleId);

describe("platformCards", () => {
  test("lists the installed platforms and nothing else, Twitch first", () => {
    const modules = [
      platform("kofi"),
      installed("points", { category: "chat" }),
      platform("woofx3_twitch"),
      platform("failed", {}, { status: "failed" }),
      platform("unhashed", {}, { moduleKey: undefined }),
    ];
    expect(ids(modules)).toEqual(["woofx3_twitch", "kofi"]);
  });

  test("puts the ones that need attention first, and leaves an unknown state where it is", () => {
    const modules = [platform("kofi"), platform("obs"), platform("lights")];
    const connections = states({ woofx3_twitch: "connected", obs: "disconnected", lights: "pending" });
    expect(ids(modules, connections)).toEqual(["obs", "woofx3_twitch", "kofi", "lights"]);
  });

  test("offers Twitch without its module, so the account can still be linked", () => {
    expect(ids([])).toEqual(["woofx3_twitch"]);
  });

  test("tells connect buttons, settings and web addresses apart", () => {
    const spotify = platform("spotify", {
      oauth: [{ id: "spotify" }],
      settings: [
        { id: "connect", label: "Authorize", type: "button", action: { kind: "integration", integration: "spotify" } },
        { id: "clientId", label: "App ID", type: "text" },
      ],
    });
    const throne = platform("throne", { triggers: [{ id: "link", type: "webhook" }] });
    const [, first, second] = platformCards([spotify, throne], states({}));
    expect(first.connects.map((field) => field.id)).toEqual(["connect"]);
    expect(first.settings.map((field) => field.id)).toEqual(["clientId"]);
    expect([first.receives, second.receives]).toEqual([false, true]);
  });
});
