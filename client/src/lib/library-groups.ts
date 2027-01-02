import type { LibraryHolding } from "@shared/marketplace-catalog";
import { WOOFX3_MODULE } from "@shared/resource-kinds";
import type { InstalledModule } from "@/engine/types";
import { bareModuleKey } from "@/lib/module-key";

export interface LibraryGroup {
  id: "installed" | "uploads" | "builtIn";
  title: string;
  note?: string;
  modules: InstalledModule[];
}

/** The engine's own module, which a hosted woofx3 does not record as built in. Nothing that ships with the engine can be removed. */
export function comesWithWoofx3(module: InstalledModule): boolean {
  return module.provenance === "builtIn" || bareModuleKey(module.moduleKey) === WOOFX3_MODULE;
}

/**
 * What is installed, by where it came from, narrowed to the names that hold
 * `query`. Every group is always there, so an empty one can say what it is for.
 * An item nothing recorded a source for counts as installed.
 */
export function libraryGroups(modules: readonly InstalledModule[], query: string): LibraryGroup[] {
  const wanted = query.trim().toLowerCase();
  const shown = modules
    .filter((module) => module.status === "installed" && module.name.toLowerCase().includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    {
      id: "installed",
      title: "Installed",
      modules: shown.filter((module) => module.provenance !== "uploaded" && !comesWithWoofx3(module)),
    },
    {
      id: "uploads",
      title: "Your uploads",
      note: "They go into your woofx3 only. Nobody else can see them. Upload a newer version to replace one.",
      modules: shown.filter(({ provenance }) => provenance === "uploaded"),
    },
    {
      id: "builtIn",
      title: "Comes with woofx3",
      modules: shown.filter(comesWithWoofx3),
    },
  ];
}

/**
 * What the account got hold of other than free, less what is known to be
 * installed, narrowed to the names that hold `query`. Any edition of a module
 * counts as having it. Overlays, alerts and emote packs always stay: once
 * installed, nothing says which listing they came from.
 */
export function purchasesToInstall(
  holdings: readonly LibraryHolding[],
  modules: readonly InstalledModule[],
  query: string
): LibraryHolding[] {
  const wanted = query.trim().toLowerCase();
  const here = modules.filter((module) => module.status === "installed");
  const listings = new Set(here.map((module) => module.marketplaceListingId));
  const keys = new Set(here.map((module) => bareModuleKey(module.moduleKey)));
  return holdings
    .filter(
      ({ listing, source }) =>
        source !== "free" &&
        !listings.has(listing.id) &&
        !(listing.moduleKey !== undefined && keys.has(listing.moduleKey)) &&
        listing.name.toLowerCase().includes(wanted)
    )
    .sort((a, b) => a.listing.name.localeCompare(b.listing.name));
}
