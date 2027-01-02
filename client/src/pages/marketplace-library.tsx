import { Search, Upload } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { ListDetail } from "@/components/layout/list-detail";
import { LIST_RAIL } from "@/components/layout/sidebar-rail";
import { LibraryPurchases } from "@/components/marketplace/library-purchases";
import { LibraryUpdates } from "@/components/marketplace/library-updates";
import { StoreTopBar } from "@/components/marketplace/store-top-bar";
import { InstalledModuleDetail } from "@/components/modules/installed-module-detail";
import { InstalledModuleList, moduleRouteId } from "@/components/modules/installed-module-rail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { libraryGroups } from "@/lib/library-groups";
import { useMarketplaceMode } from "@/lib/marketplace-mode";
import { MARKETPLACE_UPLOAD_PATH } from "@/lib/marketplace-route";
import { bareModuleKey } from "@/lib/module-key";
import { LIBRARY_PATH, libraryItemPath } from "@/lib/new-store-route";
import { cn } from "@/lib/utils";

/** The new store's Library: what is installed, by where it came from, and one item to manage. */
export default function MarketplaceLibrary({ item }: { item?: string }) {
  const { purchases, uploads } = useMarketplaceMode();
  const [query, setQuery] = useState("");
  /** The item view reads its details once, so updating the open item opens it afresh. */
  const [openings, setOpenings] = useState(0);
  const modules = useInstalledModules();
  const groups = libraryGroups(modules ?? [], query);
  const everything = libraryGroups(modules ?? [], "");
  const first = everything.find((group) => group.modules.length > 0)?.modules[0];
  const selectedId = item ?? (first && moduleRouteId(first));
  const reopen = (moduleKey: string) => {
    if (bareModuleKey(moduleKey) === selectedId) {
      setOpenings((count) => count + 1);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <StoreTopBar />
      <div className="min-h-0 flex-1">
        <ListDetail
          hasSelection={item !== undefined}
          back={{ href: LIBRARY_PATH, label: "Library" }}
          list={
            <nav className={cn(LIST_RAIL, "md:overflow-y-auto")} aria-label="Library">
              <div className="space-y-3 border-b p-3">
                <h1 className="text-sm font-semibold">Library</h1>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search your library"
                    aria-label="Search your library"
                    className="pl-8"
                  />
                </div>
              </div>
              <LibraryUpdates modules={modules} onUpdated={reopen} />
              {groups.map(({ id, title, note, modules: members }) => {
                const upload = id === "uploads" && uploads;
                if (members.length === 0 && !(upload && query === "")) {
                  return null;
                }
                return (
                  <section key={id} aria-label={title} data-testid={`library-${id}`} className="pt-3">
                    <h2 className="px-4 text-xs font-medium text-muted-foreground">{title}</h2>
                    {note && <p className="px-4 pt-1 text-xs text-muted-foreground">{note}</p>}
                    <InstalledModuleList modules={members} selectedId={selectedId} hrefFor={libraryItemPath} />
                    {upload && (
                      <Button variant="outline" size="sm" asChild className="mx-4 mb-3">
                        <Link href={MARKETPLACE_UPLOAD_PATH}>
                          <Upload className="mr-1.5 h-3.5 w-3.5" />
                          Upload a module
                        </Link>
                      </Button>
                    )}
                  </section>
                );
              })}
              {purchases && modules && <LibraryPurchases modules={modules} query={query} />}
              {query !== "" && groups.every((group) => group.modules.length === 0) && (
                <p className="px-4 py-6 text-sm text-muted-foreground">Nothing installed matches "{query}".</p>
              )}
            </nav>
          }
          detail={
            <InstalledModuleDetail key={openings} moduleId={selectedId} home={LIBRARY_PATH} pathFor={libraryItemPath} />
          }
        />
      </div>
    </div>
  );
}
