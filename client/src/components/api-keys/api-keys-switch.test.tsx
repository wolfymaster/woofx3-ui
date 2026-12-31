import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// stylegate:ignore ANY-LAY-005 reason="the mocked query reads what each test sets"
let flags: Record<string, boolean> | undefined;
let sectionRenders = 0;

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = {
  convex: { ...(await import("convex/react")) },
  instance: { ...(await import("@/hooks/use-instance")) },
  section: { ...(await import("@/components/api-keys/api-keys-section")) },
};

mock.module("convex/react", () => ({ ...real.convex, useQuery: () => flags }));
mock.module("@/hooks/use-instance", () => ({
  ...real.instance,
  useInstance: () => ({ optimisticInstanceId: "instance-1" }),
}));
// The section is where every key query starts, so never mounting it is making none.
mock.module("@/components/api-keys/api-keys-section", () => ({
  ApiKeysSection: () => {
    sectionRenders += 1;
    return "api keys";
  },
}));

afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/hooks/use-instance", () => real.instance);
  mock.module("@/components/api-keys/api-keys-section", () => real.section);
});

const { ApiKeysSwitch } = await import("@/components/api-keys/api-keys-switch");

async function show(answer: typeof flags): Promise<string> {
  flags = answer;
  let renderer: ReactTestRenderer | undefined;
  await act(async () => {
    renderer = create(<ApiKeysSwitch />);
  });
  if (!renderer) {
    throw new Error("nothing rendered");
  }
  return JSON.stringify(renderer.toJSON());
}

beforeEach(() => {
  sectionRenders = 0;
});

describe("ApiKeysSwitch", () => {
  test("keeps the placeholder card while the flag loads, is off or was never created", async () => {
    for (const answer of [undefined, {}, { "admin.apiKeys": false }]) {
      expect(await show(answer)).toContain("button-create-api-key");
    }
    expect(sectionRenders).toBe(0);
  });

  test("shows the API keys section when the flag is on", async () => {
    expect(await show({ "admin.apiKeys": true })).toBe('"api keys"');
  });
});
