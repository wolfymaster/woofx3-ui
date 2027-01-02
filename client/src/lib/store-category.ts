import type { CatalogListing } from "@shared/marketplace-catalog";
import { Bell, Layers, type LucideIcon, Palette, Plug, Smile, Wrench } from "lucide-react";
import { STORE_CATEGORIES, type StoreCategory, type StoreCategorySlug } from "@/lib/new-store-route";

interface StoreCategoryLook {
  icon: LucideIcon;
  /** The category's color as it reads on a light page and on a dark one. */
  light: string;
  dark: string;
  /** One line: what is in it. */
  line: string;
}

const LOOKS: Record<StoreCategorySlug, StoreCategoryLook> = {
  themes: {
    icon: Palette,
    light: "#a3257f",
    dark: "#f08bd0",
    line: "A new look for something already on your screen.",
  },
  overlays: { icon: Layers, light: "#0b6a8a", dark: "#55c8ee", line: "Things your viewers see on stream." },
  alerts: { icon: Bell, light: "#85590a", dark: "#f5bd4a", line: "What plays when someone follows, subs or tips." },
  emotes: { icon: Smile, light: "#ad3f19", dark: "#ff9472", line: "Emote packs to upload to your channel." },
  integrations: {
    icon: Plug,
    light: "#0f6e47",
    dark: "#4fd69c",
    line: "Connect the accounts, apps and lights you already use.",
  },
  tools: { icon: Wrench, light: "#5046c0", dark: "#a9a4ff", line: "New things chat and your stream can do." },
};

export function storeCategoryLook(slug: StoreCategorySlug): StoreCategoryLook {
  return LOOKS[slug];
}

/** One item the store shows, with the one category it is listed under. */
export interface StoreItem {
  listing: CatalogListing;
  category: StoreCategory;
}

/** The free-text category older packages have, for the two that don't say "tool". */
const OLDER_CATEGORIES: ReadonlyMap<string, StoreCategorySlug> = new Map([
  ["overlay", "overlays"],
  ["platform", "integrations"],
]);

/** Where a listing that names no store category goes: by its type, else by its older category. */
function assumedSlug(listing: Pick<CatalogListing, "type" | "category">): StoreCategorySlug {
  const byType = STORE_CATEGORIES.find(({ listingType }) => listingType === listing.type);
  return byType?.slug ?? OLDER_CATEGORIES.get(listing.category) ?? "tools";
}

/** The listings the store can show, in the order given. One in a category this version doesn't know is left out. */
export function storeItems(listings: readonly CatalogListing[]): StoreItem[] {
  return listings.flatMap((listing) => {
    const slug = listing.listingCategory ?? assumedSlug(listing);
    const category = STORE_CATEGORIES.find((entry) => entry.slug === slug);
    return category ? [{ listing, category }] : [];
  });
}
