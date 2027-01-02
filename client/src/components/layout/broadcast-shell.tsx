import { useStore } from "@nanostores/react";
import { lazy, Suspense } from "react";
import { Link, useLocation } from "wouter";
import { CommandPalette } from "@/components/command-palette/command-palette";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useAlertGroupsNavItems } from "@/hooks/use-alert-groups-nav-items";
import { useApiKeysEnabled } from "@/hooks/use-api-keys-enabled";
import { useInstance } from "@/hooks/use-instance";
import { useIsInstanceAdmin } from "@/hooks/use-instance-role";
import { useResourceKindNavItems } from "@/hooks/use-resource-kind-nav-items";
import { useShellSession } from "@/hooks/use-shell-session";
import { IS_DESKTOP } from "@/lib/desktop";
import { useMarketplaceMode } from "@/lib/marketplace-mode";
import { $commandPaletteOpen } from "@/lib/stores";
import { cn } from "@/lib/utils";
import {
  findActiveSection,
  isSectionActive,
  MAIN_NAV_SECTIONS,
  menuSections,
  type NavItem,
  navItemsFor,
  sectionsFor,
  UTILITY_SECTIONS,
  withApiKeys,
  withDynamicItems,
} from "./nav-config";
import { SectionMenu } from "./section-menu";
import { SectionSidebar } from "./section-sidebar";
import { ShellBanners } from "./shell-banners";
import { ShellHeaderActions } from "./shell-header-actions";
import { LiveLabel, LiveUptime, ShellConnections } from "./shell-status";
import { StatusBarCenterMount, StatusBarSlotProvider } from "./status-bar-slot";
import { UtilityNav } from "./utility-nav";

// IS_DESKTOP is a build constant, so the web build carries none of it.
const DesktopUpdateBanner = IS_DESKTOP ? lazy(() => import("@/desktop/UpdateBanner")) : null;
const DesktopUpdateIndicator = IS_DESKTOP ? lazy(() => import("@/desktop/UpdateIndicator")) : null;

function StatusBar() {
  return (
    <div className="h-7 bg-card border-t border-border flex items-center px-4 text-xs shrink-0">
      <ShellConnections />

      <StatusBarCenterMount className="flex items-center justify-center shrink-0" />

      <div className="flex-1 flex items-center justify-end gap-3 min-w-0">
        <LiveLabel />
        <LiveUptime />
      </div>
    </div>
  );
}

interface SectionNav {
  title: string;
  items: NavItem[];
}

function AppHeader({ sectionNav }: { sectionNav: SectionNav | null }) {
  const [location] = useLocation();

  const isAdmin = useIsInstanceAdmin() ?? false;

  return (
    <header className="h-14 bg-card border-b border-border flex items-center px-4 gap-3 shrink-0">
      {sectionNav && <SectionMenu title={sectionNav.title} items={sectionNav.items} location={location} />}
      <nav className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
        {MAIN_NAV_SECTIONS.map((item) => {
          const isActive = isSectionActive(item, location);

          return (
            <Link key={item.id} href={item.href}>
              <Button
                variant={isActive ? "secondary" : "ghost"}
                size="sm"
                className={cn("gap-2 h-8 shrink-0", isActive && "bg-background shadow-sm")}
                data-testid={`nav-${item.id}`}
              >
                <item.icon className="h-4 w-4" />
                <span className="hidden sm:inline">{item.label}</span>
              </Button>
            </Link>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        {DesktopUpdateIndicator && (
          <Suspense fallback={null}>
            <DesktopUpdateIndicator />
          </Suspense>
        )}
        <UtilityNav sections={sectionsFor(UTILITY_SECTIONS, isAdmin)} location={location} />

        <Separator orientation="vertical" className="h-6 hidden md:block" />

        <ShellHeaderActions sections={[]} />
      </div>
    </header>
  );
}

interface BroadcastShellProps {
  children: React.ReactNode;
}

export function BroadcastShell({ children }: BroadcastShellProps) {
  const commandPaletteOpen = useStore($commandPaletteOpen);
  const [location] = useLocation();
  const newStore = useMarketplaceMode().useNewStore() ?? false;
  const apiKeys = useApiKeysEnabled() === true;
  const found = findActiveSection(location, newStore);
  const [activeSection] = withApiKeys(found ? [found] : [], apiKeys);
  const { instance } = useInstance();
  const resourceKindItems = useResourceKindNavItems();
  const alertGroupsItems = useAlertGroupsNavItems();
  useShellSession();
  const sectionNav: SectionNav | null = activeSection?.children
    ? {
        title: activeSection.label,
        items: navItemsFor(
          withDynamicItems(activeSection.children, {
            alertGroups: alertGroupsItems,
            resourceKinds: resourceKindItems,
          }),
          instance?.hosting
        ),
      }
    : null;

  return (
    <StatusBarSlotProvider>
      <div className="flex flex-col h-screen w-full overflow-hidden bg-background">
        {DesktopUpdateBanner && (
          <Suspense fallback={null}>
            <DesktopUpdateBanner />
          </Suspense>
        )}
        <AppHeader sectionNav={sectionNav} />
        <ShellBanners />

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {sectionNav && <SectionSidebar title={sectionNav.title} items={sectionNav.items} location={location} />}
          <main className="flex-1 overflow-auto">{children}</main>
        </div>

        <StatusBar />

        <CommandPalette
          menu={withApiKeys(menuSections(newStore), apiKeys)}
          open={commandPaletteOpen}
          onOpenChange={(open: boolean) => $commandPaletteOpen.set(open)}
        />
      </div>
    </StatusBarSlotProvider>
  );
}
