import { afterEach, describe, expect, test } from "bun:test";
import type { PendingPairing } from "@woofx3/api/pairing";
import { directApiKeysGateway } from "./api-keys";
import { createDirectHarness, type DirectHarness, renderDirect } from "./testing/direct-harness";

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

const PAIRING: PendingPairing = {
  kind: "device",
  pairingId: "p-1",
  description: "Terminal",
  scopes: ["stream:read"],
  startedAt: "2026-12-31T10:00:00.000Z",
  expiresAt: "2026-12-31T10:10:00.000Z",
  status: "pending",
};

describe("API keys, direct", () => {
  test("creates, lists and revokes a key, and caches no answer that holds it", async () => {
    const harness = await connected();
    const gateway = directApiKeysGateway(harness.runtime);
    const hook = renderDirect(() => ({
      list: gateway.useListRequest(),
      create: gateway.useCreateRequest(),
      revoke: gateway.useRevokeRequest(),
    }));
    const { list, create, revoke } = hook.current();

    const created = await create({ name: "Deck", scopes: ["stream:read"] });
    expect(created.apiKey).toBe("secret-of-key-1");
    expect(JSON.stringify(await list())).not.toContain(created.apiKey);
    expect(harness.runtime.queryClient.getQueryCache().getAll()).toEqual([]);

    expect(await revoke("key-1")).toEqual({ revoked: true });
    expect(await revoke("key-1")).toEqual({ revoked: false });
    expect(await list()).toEqual([]);
    hook.unmount();
  });

  test("finds a sign-in by its code and decides it", async () => {
    const harness = await connected();
    harness.state.pairings.BCDF2345 = PAIRING;
    const gateway = directApiKeysGateway(harness.runtime);
    const hook = renderDirect(() => ({
      lookup: gateway.useLookupSignInRequest(),
      decide: gateway.useDecideSignInRequest(),
    }));
    const { lookup, decide } = hook.current();

    expect(await lookup("nope")).toEqual({ ok: false, code: "invalid_code" });
    expect(await lookup("bcdf-2345")).toEqual({ ok: true, pairing: PAIRING });
    expect(await decide({ pairingId: "p-1", decision: "deny" })).toEqual({ ok: true });
    expect(harness.state.callsOf("decidePairing")).toEqual([[{ pairingId: "p-1", decision: "deny" }]]);
    expect(await lookup("bcdf-2345")).toEqual({ ok: false, code: "not_found" });
    hook.unmount();
  });
});
