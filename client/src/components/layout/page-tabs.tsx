import { Link } from "wouter";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isNavItemActive, type NavItem } from "./nav-config";

/** The pages that share one menu entry, as a row of tabs above the open one. Each keeps its own address. */
export function PageTabs({ tabs, location }: { tabs: NavItem[]; location: string }) {
  const current = tabs.find((tab) => isNavItemActive(tab, location));
  return (
    // Manual, so the arrow keys only move between tabs: following one is the link's job.
    <Tabs value={current?.id ?? ""} activationMode="manual" className="shrink-0 border-b border-border">
      <div className="scroll-strip-x">
        <TabsList className="mx-4 my-2 h-9" aria-label="Related pages">
          {tabs.map((tab) => (
            // No panel to name: the page below is the frame's, not this component's.
            <TabsTrigger key={tab.id} value={tab.id} asChild aria-controls={undefined}>
              <Link
                href={tab.href}
                aria-current={tab === current ? "page" : undefined}
                data-testid={`page-tab-${tab.id}`}
              >
                {tab.label}
              </Link>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}
