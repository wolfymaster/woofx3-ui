import { afterAll, expect, mock, test } from "bun:test";

let flags: Record<string, boolean> | undefined;

// bun's mock.module is process-wide: put the real module back in afterAll.
const real = { ...(await import("@/hooks/use-feature-flag")) };
mock.module("@/hooks/use-feature-flag", () => ({
  useFeatureFlag: (key: string) => (flags === undefined ? undefined : (flags[key] ?? false)),
}));
afterAll(() => {
  mock.module("@/hooks/use-feature-flag", () => real);
});

const { hostedMarketplaceMode } = await import("@/lib/hosted-marketplace-mode");

test("the new store follows its flag, and is off until someone creates it", () => {
  const { useNewStore } = hostedMarketplaceMode;
  flags = undefined;
  expect(useNewStore()).toBeUndefined();
  flags = {};
  expect(useNewStore()).toBe(false);
  flags = { "marketplace.newStore": true };
  expect(useNewStore()).toBe(true);
});
