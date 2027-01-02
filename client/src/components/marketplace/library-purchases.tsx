import { isModuleListing, type LibraryHolding } from "@shared/marketplace-catalog";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { getCategoryColor } from "@/components/modules/module-category";
import { Button } from "@/components/ui/button";
import { useMarketplaceLibraryRequest } from "@/engine/hooks/use-marketplace";
import type { InstalledModule } from "@/engine/types";
import { purchasesToInstall } from "@/lib/library-groups";
import { useLogger } from "@/lib/logger-context";
import { marketplaceListingPath } from "@/lib/marketplace-route";

interface LibraryPurchasesProps {
  modules: readonly InstalledModule[];
  query: string;
}

/** What the account bought, less what is known to be installed. Needs an account: only render where the mode has purchases. */
export function LibraryPurchases({ modules, query }: LibraryPurchasesProps) {
  const request = useMarketplaceLibraryRequest();
  const logger = useLogger();
  const [holdings, setHoldings] = useState<LibraryHolding[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    let current = true;
    request().then(
      (held) => {
        if (current) {
          setHoldings(held);
        }
      },
      (error: unknown) => {
        logger.error("Failed to read what the account bought", { error });
        if (current) {
          setFailed(true);
        }
      }
    );
    return () => {
      current = false;
    };
  }, [request, logger]);
  useEffect(() => load(), [load]);

  const shown = purchasesToInstall(holdings ?? [], modules, query);
  const empty = shown.length === 0;
  if (!failed && (holdings === null || (empty && query !== ""))) {
    return null;
  }
  return (
    <section aria-label="Purchases" data-testid="library-purchases" className="pt-3">
      <h2 className="px-4 text-xs font-medium text-muted-foreground">Purchases</h2>
      {failed ? (
        <div className="flex items-center justify-between gap-2 px-4 py-2 text-xs text-muted-foreground">
          <p>We couldn't check what you bought.</p>
          <Button size="sm" variant="outline" onClick={load}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <p className="px-4 pt-1 text-xs text-muted-foreground">
            {empty
              ? "What you buy and haven't installed shows up here."
              : "Bought by your account. Open one to install it."}
          </p>
          <ul className="space-y-0.5 p-2">
            {shown.map(({ listing }) => (
              <li key={listing.id}>
                <Link
                  href={marketplaceListingPath(listing.id)}
                  className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm hover:bg-accent"
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-white"
                    style={{ backgroundColor: getCategoryColor(listing.category) }}
                    aria-hidden="true"
                  >
                    {listing.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="truncate">{listing.name}</span>
                  {/* An installed overlay, alert or emote pack leaves no record of its listing, so nothing is said of those. */}
                  {isModuleListing(listing.type) && (
                    <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">Not installed</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
