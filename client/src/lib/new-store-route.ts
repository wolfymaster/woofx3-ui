import type { ListingType } from "@shared/marketplace-catalog";
import { MARKETPLACE_PATH } from "@/lib/marketplace-route";

/**
 * Addresses only the new store has. The ones it shares with today's store
 * (the front, a listing, an author, the upload page) are in
 * `marketplace-route.ts`.
 */

export const STORE_CATEGORY_ROUTE = `${MARKETPLACE_PATH}/category/:category`;
/** The category platforms are installed from. */
export const STORE_INTEGRATIONS_PATH = `${MARKETPLACE_PATH}/category/integrations`;
export const STORE_SEARCH_PATH = `${MARKETPLACE_PATH}/search`;
export const LIBRARY_PATH = `${MARKETPLACE_PATH}/library`;
export const LIBRARY_ITEM_ROUTE = `${LIBRARY_PATH}/:item`;

export function libraryItemPath(item: string): string {
  return `${LIBRARY_PATH}/${encodeURIComponent(item)}`;
}

export const PLATFORMS_PATH = "/stream/platforms";
export const INTEGRATIONS_PATH = "/admin/integrations";

export type StoreCategorySlug = "themes" | "overlays" | "alerts" | "emotes" | "integrations" | "tools";

export interface StoreCategory {
  slug: StoreCategorySlug;
  label: string;
  /** The `?type=` of today's store that this category answers; null when it has none. */
  listingType: ListingType | null;
}

/** The store's fixed categories, in the order it shows them. */
export const STORE_CATEGORIES: readonly StoreCategory[] = [
  { slug: "themes", label: "Themes", listingType: "theme" },
  { slug: "overlays", label: "Overlays", listingType: "overlay" },
  { slug: "alerts", label: "Alerts", listingType: "alert" },
  { slug: "emotes", label: "Emotes", listingType: "emote" },
  { slug: "integrations", label: "Integrations", listingType: null },
  { slug: "tools", label: "Tools", listingType: null },
];

export function storeCategoryPath(slug: StoreCategorySlug): string {
  return `${MARKETPLACE_PATH}/category/${slug}`;
}

/**
 * Where a `?type=` link into today's storefront goes in the new store, keeping
 * the rest of the query; null when no category answers it, which shows the front.
 */
export function storeCategoryRedirect(search: string): string | null {
  const params = new URLSearchParams(search);
  const type = params.get("type");
  const category = STORE_CATEGORIES.find((entry) => entry.listingType !== null && entry.listingType === type);
  if (!category) {
    return null;
  }
  params.delete("type");
  const rest = params.toString();
  return `${storeCategoryPath(category.slug)}${rest ? `?${rest}` : ""}`;
}
