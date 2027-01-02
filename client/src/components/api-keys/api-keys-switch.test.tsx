import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { type ReactNode, Suspense } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// stylegate:ignore ANY-LAY-005 reason="the mocked query reads what each test sets"
let flags: Record<string, boolean> | undefined;
let pageRenders = 0;

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = {
  convex: { ...(await import("convex/react")) },
  instance: { ...(await import("@/hooks/use-instance")) },
  page: { ...(await import("@/pages/admin/api-keys")) },
  wouter: { ...(await import("wouter")) },
  role: { ...(await import("@/hooks/use-instance-role")) },
};

mock.module("convex/react", () => ({ ...real.convex, useQuery: () => flags }));
mock.module("@/hooks/use-instance", () => ({
  ...real.instance,
  useInstance: () => ({ optimisticInstanceId: "instance-1" }),
}));
// The page is where every key query starts, so never mounting it is making none.
mock.module("@/pages/admin/api-keys", () => ({
  default: () => {
    pageRenders += 1;
    return "api keys page";
  },
}));
mock.module("@/hooks/use-instance-role", () => ({ ...real.role, useIsInstanceAdmin: () => true }));
mock.module("wouter", () => ({
  ...real.wouter,
  Link: ({ href }: { href: string }) => `link to ${href}`,
  Redirect: ({ to }: { to: string }) => `redirect to ${to}`,
}));

afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/hooks/use-instance", () => real.instance);
  mock.module("@/pages/admin/api-keys", () => real.page);
  mock.module("@/hooks/use-instance-role", () => real.role);
  mock.module("wouter", () => real.wouter);
});

const { ApiKeysSwitch } = await import("@/components/api-keys/api-keys-switch");
const { ApiKeysRoute } = await import("@/components/api-keys/api-keys-route");

async function show(answer: typeof flags, node: ReactNode): Promise<string> {
  flags = answer;
  let renderer: ReactTestRenderer | undefined;
  await act(async () => {
    renderer = create(<Suspense fallback="chunk">{node}</Suspense>);
  });
  if (!renderer) {
    throw new Error("nothing rendered");
  }
  return JSON.stringify(renderer.toJSON());
}

const OFF = [{}, { "admin.apiKeys": false }];
const ON = { "admin.apiKeys": true };

beforeEach(() => {
  pageRenders = 0;
});

describe("ApiKeysSwitch, on Integrations", () => {
  test("keeps the placeholder card while the flag loads, is off or was never created", async () => {
    for (const answer of [undefined, ...OFF]) {
      expect(await show(answer, <ApiKeysSwitch />)).toContain("button-create-api-key");
    }
  });

  test("points to the API keys page when the flag is on", async () => {
    const shown = await show(ON, <ApiKeysSwitch />);
    expect(shown).toContain("link to /admin/api-keys");
    expect(shown).not.toContain("button-create-api-key");
  });
});

describe("ApiKeysRoute", () => {
  test("shows only a spinner while the flag loads", async () => {
    expect(await show(undefined, <ApiKeysRoute />)).toContain("animate-spin");
    expect(pageRenders).toBe(0);
  });

  test("leads to the Admin section without the flag, never mounting the page", async () => {
    for (const answer of OFF) {
      expect(await show(answer, <ApiKeysRoute />)).toBe('"redirect to /admin"');
    }
    expect(pageRenders).toBe(0);
  });

  test("shows the page with the flag", async () => {
    expect(await show(ON, <ApiKeysRoute />)).toBe('"api keys page"');
  });
});
