import { afterAll, describe, expect, mock, test } from "bun:test";
import { Suspense, useEffect, useSyncExternalStore } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Route, Router, Switch } from "wouter";
import { type MarketplaceMode, MarketplaceModeProvider } from "@/lib/marketplace-mode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let isAdmin = true;
let modulesMounts = 0;

// bun's mock.module is process-wide: capture the real module now and put it back in afterAll,
// or later test files in the same run see this fake. The pages stay mocked: they load the
// code editor's worker, which only the browser build can resolve, so no test can import them.
const realRole = { ...(await import("@/hooks/use-instance-role")) };
const realTopBar = { ...(await import("@/components/marketplace/store-top-bar")) };
const realFront = { ...(await import("@/components/marketplace/store-front")) };

mock.module("@/hooks/use-instance-role", () => ({ ...realRole, useIsInstanceAdmin: () => isAdmin }));
mock.module("@/components/marketplace/store-top-bar", () => ({ StoreTopBar: () => null }));
mock.module("@/components/marketplace/store-front", () => ({ StoreFront: () => "new: front" }));
mock.module("@/pages/marketplace-section", () => ({ default: () => "today: store" }));
mock.module("@/pages/module-install", () => ({ default: () => "today: upload" }));
mock.module("@/pages/modules", () => ({
  default: () => {
    useEffect(() => {
      modulesMounts += 1;
    }, []);
    return "today: modules";
  },
}));
mock.module("@/pages/marketplace-library", () => ({
  default: ({ item }: { item?: string }) => `new: library, ${item ?? "no item"}`,
}));
mock.module("@/pages/platforms", () => ({ default: () => "new: platforms" }));
mock.module("@/pages/admin/integrations", () => ({ default: () => "today: integrations" }));

afterAll(() => {
  mock.module("@/hooks/use-instance-role", () => realRole);
  mock.module("@/components/marketplace/store-top-bar", () => realTopBar);
  mock.module("@/components/marketplace/store-front", () => realFront);
});

// Loaded up front, so the lazy pages resolve within the first render's act.
await import("@/pages/new-marketplace");
const { storeRoutes } = await import("@/components/marketplace/store-routes");

function modeWith(newStore: boolean | undefined, oauth: ReturnType<MarketplaceMode["useOAuthReturn"]>[0] = null) {
  return {
    useNewStore: () => newStore,
    useOAuthReturn: () => [oauth, () => {}],
  } as unknown as MarketplaceMode;
}

/** An address bar with a query string, which wouter's own memory location leaves out. */
function addressBar(start: string) {
  let address = start;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const navigate = (to: string) => {
    address = to;
    for (const listener of listeners) {
      listener();
    }
  };
  const part = (index: number) => address.split("?")[index] ?? "";
  return {
    current: () => address,
    navigate,
    hook: (): [string, typeof navigate] => [useSyncExternalStore(subscribe, () => part(0)), navigate],
    searchHook: () => useSyncExternalStore(subscribe, () => part(1)),
  };
}

async function open(path: string, mode: MarketplaceMode) {
  const bar = addressBar(path);
  const ui = (current: MarketplaceMode) => (
    <Router hook={bar.hook} searchHook={bar.searchHook}>
      <MarketplaceModeProvider mode={current}>
        <Suspense fallback="chunk">
          <Switch>
            {storeRoutes}
            <Route>not found</Route>
          </Switch>
        </Suspense>
      </MarketplaceModeProvider>
    </Router>
  );
  let renderer: ReactTestRenderer | undefined;
  await act(async () => {
    renderer = create(ui(mode));
  });
  return {
    address: () => bar.current(),
    goTo: (to: string) => act(async () => bar.navigate(to)),
    text: () => JSON.stringify(renderer?.toJSON()),
    switchTo: (next: MarketplaceMode) => act(async () => renderer?.update(ui(next))),
  };
}

describe("with the new store off", () => {
  test.each([
    ["/marketplace", "/marketplace", "store"],
    ["/marketplace?type=emote", "/marketplace?type=emote", "store"],
    ["/marketplace/listing/counter?checkout=c1", "/marketplace/listing/counter?checkout=c1", "store"],
    ["/marketplace/author/wolfy", "/marketplace/author/wolfy", "store"],
    ["/marketplace/upload", "/marketplace/upload", "upload"],
    ["/marketplace/category/overlays?ref=a", "/marketplace?ref=a", "store"],
    ["/marketplace/search?q=hat", "/marketplace?q=hat", "store"],
    ["/marketplace/library?ref=a", "/stream/module-settings?ref=a", "modules"],
    ["/marketplace/library/woofx3_obs", "/stream/module-settings/woofx3_obs", "modules"],
    ["/marketplace/installed", "/stream/module-settings", "modules"],
    ["/marketplace/installed/woofx3_obs", "/stream/modules/woofx3_obs", "modules"],
    [
      "/modules?integration=spotify&oauth_code=c",
      "/stream/module-settings?integration=spotify&oauth_code=c",
      "modules",
    ],
    ["/modules/install", "/marketplace/upload", "upload"],
    ["/stream/modules", "/stream/modules", "modules"],
    ["/stream/modules/woofx3_obs", "/stream/modules/woofx3_obs", "modules"],
    ["/stream/module-settings/woofx3_obs", "/stream/module-settings/woofx3_obs", "modules"],
    ["/stream/platforms?ref=a", "/admin/integrations?ref=a", "integrations"],
    ["/admin/integrations", "/admin/integrations", "integrations"],
  ])("%s lands on %s", async (from, address, page) => {
    isAdmin = true;
    const shown = await open(from, modeWith(false));
    expect(shown.address()).toBe(address);
    expect(shown.text()).toBe(`"today: ${page}"`);
  });

  test("the Modules page stays mounted as it moves between its addresses", async () => {
    modulesMounts = 0;
    const shown = await open("/stream/modules/woofx3_obs", modeWith(false));
    await shown.goTo("/stream/module-settings/woofx3_obs");
    await shown.goTo("/stream/modules");
    expect(shown.text()).toBe('"today: modules"');
    expect(modulesMounts).toBe(1);
  });

  test("Integrations stays with owners and admins, by either address", async () => {
    isAdmin = false;
    for (const path of ["/admin/integrations", "/stream/platforms"]) {
      expect((await open(path, modeWith(false))).text()).toContain("admin-only-refusal");
    }
  });
});

describe("with the new store on", () => {
  test.each([
    ["/marketplace", "/marketplace", "new: front"],
    ["/marketplace?type=emote&ref=a", "/marketplace/category/emotes?ref=a", "Emotes will show up"],
    ["/marketplace?type=module", "/marketplace?type=module", "new: front"],
    ["/marketplace?category=Media", "/marketplace?category=Media", "new: front"],
    ["/marketplace/category/tools", "/marketplace/category/tools", "Tools will show up"],
    ["/marketplace/category/bogus?ref=a", "/marketplace?ref=a", "new: front"],
    ["/marketplace/search?q=hat", "/marketplace/search?q=hat", "Search results"],
    ["/marketplace/listing/counter?checkout=c1", "/marketplace/listing/counter?checkout=c1", "This item's page"],
    ["/marketplace/author/wolfy", "/marketplace/author/wolfy", "This creator's items"],
    ["/marketplace/upload", "/marketplace/upload", "today: upload"],
    ["/marketplace/library", "/marketplace/library", "new: library, no item"],
    ["/marketplace/library/woofx3_obs", "/marketplace/library/woofx3_obs", "new: library, woofx3_obs"],
    ["/marketplace/nowhere", "/marketplace", "new: front"],
    ["/marketplace/installed", "/marketplace/library", "new: library, no item"],
    ["/marketplace/installed/woofx3_obs", "/marketplace/library/woofx3_obs", "new: library, woofx3_obs"],
    [
      "/modules?integration=spotify&oauth_code=c",
      "/marketplace/library?integration=spotify&oauth_code=c",
      "new: library, no item",
    ],
    ["/modules/installed", "/marketplace/library", "new: library, no item"],
    ["/modules/install", "/marketplace/upload", "today: upload"],
    ["/modules/a%2Fb", "/marketplace/library/a%2Fb", "new: library, a/b"],
    ["/stream/modules", "/marketplace/library", "new: library, no item"],
    ["/stream/modules/woofx3_obs", "/marketplace/library/woofx3_obs", "new: library, woofx3_obs"],
    ["/stream/module-settings", "/marketplace/library", "new: library, no item"],
    ["/stream/module-settings/woofx3_obs?ref=a", "/marketplace/library/woofx3_obs?ref=a", "new: library, woofx3_obs"],
    ["/stream/platforms", "/stream/platforms", "new: platforms"],
    ["/admin/integrations?ref=a", "/stream/platforms?ref=a", "new: platforms"],
  ])("%s lands on %s", async (from, address, page) => {
    const shown = await open(from, modeWith(true));
    expect(shown.address()).toBe(address);
    expect(shown.text()).toContain(page);
  });

  test("members can open Platforms", async () => {
    isAdmin = false;
    expect((await open("/admin/integrations", modeWith(true))).text()).toContain("new: platforms");
  });

  test("an account connect that returns here reports how it went", async () => {
    const shown = await open("/marketplace", modeWith(true, { status: "connected", label: "Spotify" }));
    expect(shown.text()).toContain("Spotify connected successfully.");
  });
});

test("shows neither store, and goes nowhere, until the flag is known", async () => {
  const shown = await open("/modules?integration=spotify", modeWith(undefined));
  expect(shown.address()).toBe("/modules?integration=spotify");
  expect(shown.text()).toContain("animate-spin");
});

test("follows the flag without a reload, both ways", async () => {
  isAdmin = true;
  const shown = await open("/admin/integrations", modeWith(false));
  await shown.switchTo(modeWith(true));
  expect(shown.address()).toBe("/stream/platforms");
  await shown.switchTo(modeWith(false));
  expect(shown.address()).toBe("/admin/integrations");
  expect(shown.text()).toBe('"today: integrations"');
});
