import { useState } from "react";
import { Link } from "wouter";
import { StoreCover } from "@/components/marketplace/store-cover";
import { Button } from "@/components/ui/button";
import { useEngineScope } from "@/engine/context";
import { useMarketplaceListing } from "@/hooks/use-marketplace";
import { pricingLabel } from "@/lib/listing-type";
import { marketplaceListingPath } from "@/lib/marketplace-route";
import type { StoreItem } from "@/lib/store-category";
import { cn } from "@/lib/utils";

/** One large item, and the others that can take its place. It only changes when one is chosen. */
export function StoreShowcase({ items }: { items: readonly [StoreItem, ...StoreItem[]] }) {
  const { instanceId } = useEngineScope();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const shown = items.find(({ listing }) => listing.id === chosenId) ?? items[0];
  const { id, name, description, pricing } = shown.listing;
  const { listing: detail, notFound, error } = useMarketplaceListing(instanceId, id);

  const parts = [...(detail?.module?.triggers ?? []), ...(detail?.module?.actions ?? [])].map((part) => part.name);
  // Left empty while the parts are on their way, so the cover doesn't change under the viewer.
  const isPending = detail === null && !notFound && error === null;
  const lines = parts.length > 0 || isPending ? parts : [description];

  return (
    <section
      aria-label="Featured"
      className="grid gap-5 [@container_(min-width:1040px)]:grid-cols-[minmax(0,1fr)_340px] [@container_(min-width:1040px)]:gap-y-4"
    >
      <StoreCover key={id} item={shown} lines={lines} className="duration-200 animate-in fade-in" />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3" aria-live="polite" data-testid="store-showcase">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[28px] font-bold leading-tight tracking-tight">{name}</h2>
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-lg font-semibold">{pricingLabel(pricing)}</span>
          <Button asChild size="lg" className="[@container_(max-width:719.98px)]:min-h-11">
            <Link href={marketplaceListingPath(id)}>See {name}</Link>
          </Button>
        </div>
      </div>
      {items.length > 1 && (
        <ul
          aria-label="Up next"
          className="-mx-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [@container_(min-width:1040px)]:col-start-2 [@container_(min-width:1040px)]:row-span-2 [@container_(min-width:1040px)]:row-start-1 [@container_(min-width:1040px)]:flex-col [@container_(min-width:720px)]:mx-0 [@container_(min-width:720px)]:grid [@container_(min-width:720px)]:grid-cols-3 [@container_(min-width:1040px)]:!flex"
        >
          {items.map((item) => {
            const isShown = item === shown;
            return (
              <li key={item.listing.id} className="w-60 shrink-0 [@container_(min-width:720px)]:w-auto">
                <button
                  type="button"
                  aria-pressed={isShown}
                  onClick={() => setChosenId(item.listing.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl p-1.5 text-left hover:bg-accent",
                    isShown && "bg-accent"
                  )}
                  data-testid={`button-showcase-${item.listing.id}`}
                >
                  <StoreCover item={item} lines={[]} className="w-28 shrink-0 rounded-lg" />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{item.listing.name}</span>
                    <span className="block text-[13px] text-muted-foreground">{item.category.label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
