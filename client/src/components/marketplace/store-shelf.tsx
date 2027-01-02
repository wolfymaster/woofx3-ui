import { Link } from "wouter";
import { StoreCover, StoreIcon } from "@/components/marketplace/store-cover";
import { Button } from "@/components/ui/button";
import { pricingLabel } from "@/lib/listing-type";
import { marketplaceListingPath } from "@/lib/marketplace-route";
import { storeCategoryPath } from "@/lib/new-store-route";
import { type StoreItem, storeCategoryLook } from "@/lib/store-category";
import { cn } from "@/lib/utils";

/** How many items a shelf shows; the rest are on the category's own page. */
const CARD_COUNT = 3;
const WALL_COUNT = 12;

interface StoreShelfProps {
  title: string;
  /** Items of one category, at least one. */
  items: readonly [StoreItem, ...StoreItem[]];
  /** "wall" is large icons only, "lead" makes the first card large, "cards" is three alike. */
  layout: "wall" | "lead" | "cards";
}

/** One category on the store front, with the way to the rest of it. */
export function StoreShelf({ title, items, layout }: StoreShelfProps) {
  const { slug, label } = items[0].category;
  const hasLead = layout === "lead" && items.length >= CARD_COUNT;
  return (
    <section className="space-y-4" data-testid={`store-shelf-${slug}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 className="text-[22px] font-bold leading-tight tracking-tight">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{storeCategoryLook(slug).line}</p>
        </div>
        <Button asChild variant="outline" size="sm" className="[@container_(max-width:719.98px)]:min-h-11">
          <Link href={storeCategoryPath(slug)}>All {label.toLowerCase()}</Link>
        </Button>
      </div>
      {layout === "wall" ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-3">
          {items.slice(0, WALL_COUNT).map(({ listing }) => (
            <li key={listing.id}>
              <Link
                href={marketplaceListingPath(listing.id)}
                className="flex h-full flex-col items-center gap-2 rounded-xl bg-card p-3 text-center hover:bg-accent"
              >
                <StoreIcon icon={listing.images.icon} category={slug} className="w-16 rounded-lg" />
                <span className="text-sm font-semibold leading-snug">{listing.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul
          className={cn(
            "grid gap-5 [@container_(min-width:720px)]:grid-cols-3",
            hasLead &&
              "[@container_(min-width:720px)]:[&>li:first-child]:col-span-2 [@container_(min-width:720px)]:[&>li:first-child]:row-span-2"
          )}
        >
          {items.slice(0, CARD_COUNT).map((item) => (
            <li key={item.listing.id}>
              <StoreCard item={item} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StoreCard({ item }: { item: StoreItem }) {
  const { id, name, description, pricing } = item.listing;
  return (
    <Link href={marketplaceListingPath(id)} className="group block rounded-xl">
      <StoreCover
        item={item}
        lines={[description]}
        className="transition-transform duration-200 group-hover:scale-[1.01]"
      />
      <span className="mt-3 flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold">{name}</span>
        <span className="shrink-0 text-sm text-muted-foreground">{pricingLabel(pricing)}</span>
      </span>
    </Link>
  );
}
