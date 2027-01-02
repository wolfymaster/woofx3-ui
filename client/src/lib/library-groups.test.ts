import { describe, expect, test } from "bun:test";
import type { CatalogListing, LibrarySource } from "@shared/marketplace-catalog";
import type { InstalledModule, ModuleId, ModuleProvenance } from "@/engine/types";
import { libraryGroups, purchasesToInstall } from "@/lib/library-groups";

const module = (
  name: string,
  provenance: ModuleProvenance | null,
  status: InstalledModule["status"] = "installed"
): InstalledModule => ({
  id: name as ModuleId,
  name,
  description: "",
  version: "1",
  tags: [],
  status,
  provenance,
  manifest: null,
});
const modules = [
  module("Spotify", "marketplace"),
  module("Hype Board", "marketplace"),
  module("Old one", null),
  module("Mine", "uploaded"),
  module("Twitch", "builtIn"),
  { ...module("woofx3", null), moduleKey: "woofx3:0.49.0:e01d172" },
  module("Broken", "marketplace", "failed"),
];
const names = (query: string) =>
  Object.fromEntries(libraryGroups(modules, query).map((group) => [group.id, group.modules.map(({ name }) => name)]));

describe("libraryGroups", () => {
  test("puts each installed item under where it came from, by name", () => {
    expect(names("")).toEqual({
      installed: ["Hype Board", "Old one", "Spotify"],
      uploads: ["Mine"],
      builtIn: ["Twitch", "woofx3"],
    });
  });

  test("searches names in any case and keeps empty groups", () => {
    expect(names(" hype")).toEqual({ installed: ["Hype Board"], uploads: [], builtIn: [] });
  });
});

describe("purchasesToInstall", () => {
  const held = (id: string, source: LibrarySource, moduleKey?: string) => ({
    source,
    listing: { id, name: id, moduleKey } as CatalogListing,
  });
  const here = [
    { ...module("Same listing", "marketplace"), marketplaceListingId: "same" },
    { ...module("Other edition", "marketplace"), marketplaceListingId: "board-1", moduleKey: "board:1.0.0:abc1234" },
    { ...module("Broken", "marketplace", "failed"), marketplaceListingId: "broken" },
  ];
  const ids = (query: string) =>
    purchasesToInstall(
      [
        held("zebra", "grant"),
        held("apple", "purchase", "apple"),
        held("free", "free"),
        held("same", "purchase"),
        held("board-2", "upgrade", "board"),
        held("broken", "purchase"),
      ],
      here,
      query
    ).map(({ listing }) => listing.id);

  test("leaves out what is free or already here in any edition", () => {
    expect(ids("")).toEqual(["apple", "broken", "zebra"]);
  });

  test("searches names", () => {
    expect(ids(" APP")).toEqual(["apple"]);
  });
});
