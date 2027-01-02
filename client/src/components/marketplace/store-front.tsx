import { featuredInOrder } from "@shared/marketplace-images";
import { Loader2 } from "lucide-react";
import { useMemo } from "react";
import { StoreShelf } from "@/components/marketplace/store-shelf";
import { StoreShowcase } from "@/components/marketplace/store-showcase";
import { StorefrontEmptyCatalog, StorefrontError } from "@/components/marketplace/storefront-states";
import { useEngineScope } from "@/engine/context";
import { useMarketplaceSearch } from "@/hooks/use-marketplace";
import type { StoreCategorySlug } from "@/lib/new-store-route";
import { type StoreItem, storeItems } from "@/lib/store-category";

const SHOWCASE_COUNT = 6;
/** The marketplace's own page cap. */
const CATALOG_LIMIT = 200;

const SHELVES: readonly { slug: StoreCategorySlug; title: string; layout: "wall" | "lead" | "cards" }[] = [
  { slug: "integrations", title: "Plug in what you have", layout: "wall" },
  { slug: "overlays", title: "For the screen", layout: "lead" },
  { slug: "tools", title: "For chat", layout: "cards" },
  { slug: "themes", title: "Themes", layout: "cards" },
  { slug: "alerts", title: "Alerts", layout: "cards" },
  { slug: "emotes", title: "Emotes", layout: "cards" },
];

function isStocked(items: readonly StoreItem[]): items is readonly [StoreItem, ...StoreItem[]] {
  return items.length > 0;
}

/** The new store's front: what is featured, or what is newest, then a shelf for each category that has items. */
export function StoreFront() {
  const { instanceId } = useEngineScope();
  // shortcut: every shelf comes from the newest 200 listings; ask per category once the catalog outgrows that.
  const catalog = useMarketplaceSearch(instanceId, { query: "", types: [], sort: "newest", limit: CATALOG_LIMIT });
  const items = useMemo(() => storeItems(catalog.page?.listings ?? []), [catalog.page]);
  const showcase = useMemo(() => {
    const featured = storeItems(featuredInOrder(items.map(({ listing }) => listing)));
    return (featured.length > 0 ? featured : items).slice(0, SHOWCASE_COUNT);
  }, [items]);

  return (
    <div className="flex flex-col gap-12 [container-type:inline-size]">
      <h1 className="sr-only">Marketplace</h1>
      {catalog.error !== null && <StorefrontError message={catalog.error} onRetry={() => void catalog.refetch()} />}
      {catalog.page === null && catalog.error === null && (
        <div className="flex min-h-[40vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      )}
      {catalog.page !== null && items.length === 0 && <StorefrontEmptyCatalog />}
      {isStocked(showcase) && <StoreShowcase items={showcase} />}
      {SHELVES.map(({ slug, title, layout }) => {
        const stock = items.filter(({ category }) => category.slug === slug);
        return isStocked(stock) && <StoreShelf key={slug} title={title} items={stock} layout={layout} />;
      })}
    </div>
  );
}
