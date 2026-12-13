import { afterEach, describe, expect, test } from "bun:test";
import { ENGINE_CAPABILITIES } from "@woofx3/api";
import { waitFor } from "@/lib/engine-session/testing/wait-for";
import { directSessionGateway } from "./session";
import { createDirectHarness, type DirectHarness, renderDirect } from "./testing/direct-harness";

// The engine's capabilities through the direct gateway, against the fake engine over real capnweb.

const harnesses: DirectHarness[] = [];

async function connected(): Promise<DirectHarness> {
  const harness = createDirectHarness();
  harnesses.push(harness);
  await harness.connect();
  return harness;
}

afterEach(async () => {
  for (const harness of harnesses.splice(0)) {
    await harness.runtime.stop();
  }
});

describe("engine capabilities", () => {
  test("any number of readers cost the engine one call per session", async () => {
    const { runtime, engine } = await connected();
    const atConnect = engine.capabilityReads;
    const gateway = directSessionGateway(runtime);

    const first = renderDirect(() => gateway.useCapabilities());
    const second = renderDirect(() => gateway.useCapabilities());
    const third = renderDirect(() => gateway.useCapabilities());
    const listed = await first.until((value) => value !== undefined, "the capabilities");
    await second.until((value) => value !== undefined, "the second reader's capabilities");
    await third.until((value) => value !== undefined, "the third reader's capabilities");

    expect(listed).toContain(ENGINE_CAPABILITIES.workflowsGroups);
    expect(engine.capabilityReads - atConnect).toBe(1);
    first.unmount();
    second.unmount();
    third.unmount();
  });

  test("are read again once the session comes back", async () => {
    const { runtime, engine, clock } = await connected();
    const gateway = directSessionGateway(runtime);
    const reader = renderDirect(() => gateway.useCapabilities());
    await reader.until((value) => value !== undefined, "the capabilities");
    const beforeRestart = engine.capabilityReads;

    engine.breakSessions();
    await waitFor(() => runtime.connection.session.state.status === "waiting", "the session to drop");
    clock.advance(runtime.config.session.reconnectMaxMs);
    // The new session's own connect check is one read; the cached answer being read again is another.
    await reader.until(() => engine.capabilityReads - beforeRestart >= 2, "the capabilities read again");
    reader.unmount();
  });
});

describe("the caller's organization access", () => {
  test("holds everything on the engine they run directly", async () => {
    const { runtime } = await connected();
    const reader = renderDirect(() => directSessionGateway(runtime).useOrganizationAccess());
    expect(await reader.until((value) => value !== undefined, "the access")).toEqual({
      viewLicenseKeys: true,
      manageBilling: true,
    });
    reader.unmount();
  });
});

describe("access facts", () => {
  const TWITCH = {
    id: "twitch" as const,
    state: "connected" as const,
    linked: true,
    scopes: ["moderator:manage:banned_users"],
    actions: ["moderation.timeout", "moderation.ban"],
  };

  test("are the engine's platforms with the owner's role, read once for any number of controls", async () => {
    const { runtime, engine, state } = await connected();
    state.platformAccess = { platforms: [TWITCH] };
    const gateway = directSessionGateway(runtime);

    const first = renderDirect(() => gateway.useAccessFacts());
    const second = renderDirect(() => gateway.useAccessFacts());
    const facts = await first.until((value) => value !== undefined, "the facts");
    await second.until((value) => value !== undefined, "the second reader's facts");

    expect(facts).toEqual({ role: "owner", platforms: [TWITCH] });
    expect(state.callsOf("getPlatformAccess")).toHaveLength(1);
    expect(engine.capabilityReads).toBeGreaterThan(0);
    first.unmount();
    second.unmount();
  });

  test("are null, and the engine is not asked, when it does not advertise them", async () => {
    const { runtime, engine, state } = await connected();
    engine.capabilities = [];
    const reader = renderDirect(() => directSessionGateway(runtime).useAccessFacts());

    expect(await reader.until((value) => value !== undefined, "the answer")).toBeNull();
    expect(state.callsOf("getPlatformAccess")).toHaveLength(0);
    reader.unmount();
  });

  test("are null when the engine cannot answer, without failing the page", async () => {
    const { runtime, state } = await connected();
    state.platformAccess = new Error("platform gateway did not answer");
    const reader = renderDirect(() => directSessionGateway(runtime).useAccessFacts());

    expect(await reader.until((value) => value !== undefined, "the answer")).toBeNull();
    reader.unmount();
  });
});
