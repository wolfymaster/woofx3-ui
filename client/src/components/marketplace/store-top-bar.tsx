import { Library } from "lucide-react";
import { Link, useLocation } from "wouter";
import { Badge } from "@/components/ui/badge";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useAvailableUpdates } from "@/hooks/use-library-updates";
import { MARKETPLACE_PATH } from "@/lib/marketplace-route";
import { LIBRARY_PATH, STORE_CATEGORIES, storeCategoryPath } from "@/lib/new-store-route";
import { cn } from "@/lib/utils";

const PLACES = [
  { href: MARKETPLACE_PATH, label: "Store front" },
  ...STORE_CATEGORIES.map(({ slug, label }) => ({ href: storeCategoryPath(slug), label })),
];

const LINK_CLASS = "shrink-0 rounded-md px-3 py-1.5 text-sm hover:bg-accent";

/** The bar on every page of the new store. On a phone the Library sits above a row of categories that scrolls sideways. */
export function StoreTopBar() {
  const [location] = useLocation();
  const updates = useAvailableUpdates(useInstalledModules()).updates.length;
  const inLibrary = location === LIBRARY_PATH || location.startsWith(`${LIBRARY_PATH}/`);
  return (
    <nav
      aria-label="Marketplace"
      className="sticky top-0 z-10 flex shrink-0 flex-col gap-1 border-b bg-background px-4 py-2 sm:flex-row-reverse sm:items-center sm:justify-between sm:px-6"
    >
      <Link
        href={LIBRARY_PATH}
        aria-current={inLibrary ? "page" : undefined}
        className={cn(LINK_CLASS, "flex items-center self-end sm:self-auto", inLibrary && "bg-accent font-medium")}
        data-testid="link-library"
      >
        <Library className="mr-1.5 h-4 w-4" />
        Library
        {updates > 0 && (
          <Badge variant="secondary" className="ml-1.5" data-testid="badge-updates">
            {updates}
            <span className="sr-only">{updates === 1 ? "update" : "updates"}</span>
          </Badge>
        )}
      </Link>
      <div className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {PLACES.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={location === href ? "page" : undefined}
            className={cn(LINK_CLASS, location === href && "bg-accent font-medium")}
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
