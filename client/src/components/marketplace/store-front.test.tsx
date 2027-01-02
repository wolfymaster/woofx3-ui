import { beforeEach, expect, test } from "bun:test";
import { parseCatalogDetail, parseCatalogPage } from "@shared/marketplace-catalog";
import { act, create, type ReactTestInstance } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { StoreFront } from "@/components/marketplace/store-front";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { type EngineScope, EngineScopeProvider } from "@/engine/scope";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ICON = { sm: "https://m.example/sm", md: "https://m.example/md", lg: "https://m.example/lg" };
const SCOPE: EngineScope = { instanceId: "instance-1", optimisticInstanceId: "instance-1", isInstanceLoading: false };

let listings: Record<string, unknown>[] = [];
let isDown = false;
/** What an item's own page lists it can do; null is a marketplace that can't answer. */
let actions: string[] | null = [];

const search = async () => {
  if (isDown) {
    throw new Error("unreachable");
  }
  return parseCatalogPage({ listings });
};
const detail = async (id: string) => {
  if (actions === null) {
    throw new Error("unreachable");
  }
  return parseCatalogDetail({
    ...listings.find((entry) => entry.id === id),
    module: { actions: actions.map((name) => ({ id: name, name })) },
  });
};
const gateway = {
  marketplace: { useSearchRequest: () => search, useListingRequest: () => detail },
} as unknown as EngineGateway;

const item = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  type: "module",
  name: id.toUpperCase(),
  description: `About ${id}`,
  category: "chat",
  pricing: { mode: "free" },
  ...more,
});

async function open() {
  let page!: ReturnType<typeof create>;
  await act(async () => {
    page = create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={SCOPE}>
          <Router hook={memoryLocation({ path: "/marketplace" }).hook}>
            <StoreFront />
          </Router>
        </EngineScopeProvider>
      </EngineGatewayProvider>
    );
  });
  const byId = (id: string) =>
    page.root.findAll((node) => node.props["data-testid"] === id && typeof node.type === "string");
  return {
    text: () => JSON.stringify(page.toJSON()),
    caption: () => textOf(byId("store-showcase")[0]),
    cover: () => textOf(byId("store-cover")[0]).trim(),
    upNext: () =>
      page.root
        .findAll((node) => node.type === "button" && "aria-pressed" in node.props)
        .map((node) => ({ id: String(node.props["data-testid"]).replace("button-showcase-", ""), node })),
    shelves: () =>
      page.root
        .findAll((node) => node.type === "section" && String(node.props["data-testid"]).startsWith("store-shelf-"))
        .map((node) => String(node.props["data-testid"]).replace("store-shelf-", "")),
    images: () => page.root.findAll((node) => node.type === "img"),
  };
}

function textOf(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(textOf).join(" ");
}

beforeEach(() => {
  listings = [];
  isDown = false;
  actions = [];
});

test("the showcase holds what is featured, in its order, and changes only when one is chosen", async () => {
  listings = [item("new"), item("second", { featuredRank: 2 }), item("first", { featuredRank: 1 })];
  const page = await open();
  expect(page.upNext().map(({ id }) => id)).toEqual(["first", "second"]);
  expect(page.caption()).toContain("FIRST");
  await act(async () => page.upNext()[1].node.props.onClick());
  expect(page.caption()).toContain("SECOND");
  expect(page.upNext().map(({ node }) => node.props["aria-pressed"])).toEqual([false, true]);
});

test("with nothing featured the showcase holds the six newest", async () => {
  listings = ["a", "b", "c", "d", "e", "f", "g"].map((id) => item(id));
  expect((await open()).upNext().map(({ id }) => id)).toEqual(["a", "b", "c", "d", "e", "f"]);
});

test("only categories with items get a shelf, in the store's order", async () => {
  listings = [item("chat"), item("lights", { category: "platform" }), item("later", { listingCategory: "sounds" })];
  const page = await open();
  expect(page.shelves()).toEqual(["integrations", "tools"]);
  expect(page.text()).not.toContain("LATER");
});

test.each([
  ["what it can do, each once", ["Tell a joke", "b", "b", "c", "d"], "Tell a joke b c"],
  ["its line, when it can do nothing by name", [], "About joke"],
  ["its line, when what it can do can't be read", null, "About joke"],
])("the cover of an item without pictures says %s", async (_, can, expected) => {
  listings = [item("joke")];
  actions = can;
  expect((await open()).cover()).toBe(expected);
});

test("an icon that can't be loaded gives way to the category's symbol", async () => {
  listings = [item("joke", { images: { icon: ICON } })];
  const page = await open();
  const before = page.images().length;
  await act(async () => page.images()[0].props.onError());
  expect(before).toBeGreaterThan(0);
  expect(page.images()).toHaveLength(before - 1);
});

test("an empty store and one that doesn't answer each say so", async () => {
  expect((await open()).text()).toContain("The store is being stocked");
  isDown = true;
  expect((await open()).text()).toContain("isn't answering");
});
