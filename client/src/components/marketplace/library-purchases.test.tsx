import { afterEach, expect, test } from "bun:test";
import type { CatalogListing, LibraryHolding } from "@shared/marketplace-catalog";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { LibraryPurchases } from "@/components/marketplace/library-purchases";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway, MarketplaceGateway } from "@/engine/gateway";
import { createAppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";

let renderer: ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

async function render(request: () => Promise<LibraryHolding[]>) {
  const marketplace: Pick<MarketplaceGateway, "useLibraryRequest"> = { useLibraryRequest: () => request };
  const gateway = { marketplace } as unknown as EngineGateway;
  await act(async () => {
    renderer = create(
      <LoggerProvider logger={createAppLogger([])}>
        <EngineGatewayProvider gateway={gateway}>
          <Router hook={memoryLocation({ path: "/marketplace/library" }).hook}>
            <LibraryPurchases modules={[]} query="" />
          </Router>
        </EngineGatewayProvider>
      </LoggerProvider>
    );
  });
}
const shown = () => JSON.stringify(renderer?.toJSON());
const held: LibraryHolding = {
  source: "purchase",
  listing: { id: "hype", name: "Hype Board", type: "module", category: "overlay" } as CatalogListing,
};

test("leads from a purchase to its page in the store", async () => {
  await render(async () => [held]);
  expect(shown()).toContain("Hype Board");
  expect(renderer?.root.findByType("a").props.href).toBe("/marketplace/listing/hype");
  expect(shown()).toContain("Not installed");
});

test("does not claim a bought overlay is not installed", async () => {
  await render(async () => [{ ...held, listing: { ...held.listing, type: "overlay" } }]);
  expect(shown()).toContain("Hype Board");
  expect(shown()).not.toContain("Not installed");
});

test("says what it is for when there is nothing to install", async () => {
  await render(async () => []);
  expect(shown()).toContain("What you buy and haven't installed shows up here.");
});

test("says so when it cannot ask, and asks again", async () => {
  let down = true;
  await render(async () => {
    if (down) {
      throw new Error("unreachable");
    }
    return [held];
  });
  expect(shown()).toContain("We couldn't check what you bought.");
  down = false;
  await act(async () => renderer?.root.findByType("button").props.onClick());
  expect(shown()).toContain("Hype Board");
});
