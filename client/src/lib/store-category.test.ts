import { expect, test } from "bun:test";
import { parseCatalogPage } from "@shared/marketplace-catalog";
import { storeItems } from "@/lib/store-category";

const placed = (raw: Record<string, unknown>) =>
  storeItems(parseCatalogPage({ listings: [{ id: "x", type: "module", ...raw }] }).listings).map(
    ({ category }) => category.slug
  );

test.each([
  ["what it names", { listingCategory: "alerts", type: "overlay", category: "platform" }, ["alerts"]],
  ["one this version doesn't know", { listingCategory: "sounds" }, []],
  ["none, with a type that is one", { type: "emote" }, ["emotes"]],
  ["none, an older platform", { category: "platform" }, ["integrations"]],
  ["none, an older overlay", { category: "overlay" }, ["overlays"]],
  ["none, an older chat item", { category: "chat" }, ["tools"]],
  ["none at all", {}, ["tools"]],
  ["none, with a word every object has", { category: "constructor" }, ["tools"]],
])("a listing is shown by %s", (_, raw, expected) => {
  expect(placed(raw)).toEqual(expected as ReturnType<typeof placed>);
});
