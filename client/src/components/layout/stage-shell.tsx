import { useStore } from "@nanostores/react";
import { lazy, type ReactNode, Suspense } from "react";
import { Link, useLocation } from "wouter";
import { CommandPalette } from "@/components/command-palette/command-palette";
import { Button } from "@/components/ui/button";
import { useAlertGroupsNavItems } from "@/hooks/use-alert-groups-nav-items";
import { useCollapsedSidebar } from "@/hooks/use-collapsed-sidebar";
import { useInstance } from "@/hooks/use-instance";
import { useIsInstanceAdmin } from "@/hooks/use-instance-role";
import { useResourceKindNavItems } from "@/hooks/use-resource-kind-nav-items";
import { useShellSession } from "@/hooks/use-shell-session";
import { IS_DESKTOP } from "@/lib/desktop";
import { MARKETPLACE_PATH } from "@/lib/marketplace-route";
import { $commandPaletteOpen } from "@/lib/stores";
import { navItemsFor, sectionsFor, withDynamicItems } from "./nav-config";
import { SectionMenu } from "./section-menu";
import { SectionSidebar } from "./section-sidebar";
import { ShellBanners } from "./shell-banners";
import { ShellHeaderActions } from "./shell-header-actions";
import { LiveLabel, LiveUptime, ShellConnections } from "./shell-status";
import { ACCOUNT_SECTIONS, STAGE_LAYOUT_SECTIONS, STAGES, stageLayoutSection } from "./stage-nav";
import { StageSwitcher, useRememberStagePage } from "./stage-switcher";
import { StatusBarCenterMount, StatusBarSlotProvider } from "./status-bar-slot";

// IS_DESKTOP is a build constant, so the web build carries none of it.
const DesktopUpdateBanner = IS_DESKTOP ? lazy(() => import("@/desktop/UpdateBanner")) : null;
const DesktopUpdateIndicator = IS_DESKTOP ? lazy(() => import("@/desktop/UpdateIndicator")) : null;

/** The store lists its categories in a rail of its own, so the sidebar beside it shrinks to icons. */
function StoreSidebarCollapse() {
  useCollapsedSidebar();
  return null;
}

/**
 * The hosted app's frame arranged by stage of streaming: the stages along the
 * bottom, the open stage's pages in the sidebar. What belongs to no stage (team,
 * admin, help) is in the account menu.
 */
export function StageShell({ children }: { children: ReactNode }) {
  const commandPaletteOpen = useStore($commandPaletteOpen);
  const [location] = useLocation();
  const { instance } = useInstance();
  const isAdmin = useIsInstanceAdmin() ?? false;
  const resourceKinds = useResourceKindNavItems();
  const alertGroups = useAlertGroupsNavItems();
  useShellSession();

  const sectionId = stageLayoutSection(location)?.id;
  const section = sectionsFor(STAGE_LAYOUT_SECTIONS, isAdmin).find((candidate) => candidate.id === sectionId);
  const stage = STAGES.find((candidate) => candidate.id === sectionId);
  const items =
    section?.children &&
    navItemsFor(withDynamicItems(section.children, { alertGroups, resourceKinds }), instance?.hosting);
  useRememberStagePage(stage, location, instance?._id);

  return (
    <StatusBarSlotProvider>
      <div className="flex flex-col h-screen w-full overflow-hidden bg-background">
        {DesktopUpdateBanner && (
          <Suspense fallback={null}>
            <DesktopUpdateBanner />
          </Suspense>
        )}
        <header className="h-14 bg-card border-b border-border flex items-center px-4 gap-3 shrink-0">
          {section && items && <SectionMenu title={section.label} items={items} location={location} />}
          <div className="flex-1 min-w-0">
            <Button asChild variant="ghost" size="sm" className="h-8">
              <Link href="/">woofx3</Link>
            </Button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {DesktopUpdateIndicator && (
              <Suspense fallback={null}>
                <DesktopUpdateIndicator />
              </Suspense>
            )}
            <ShellHeaderActions sections={sectionsFor(ACCOUNT_SECTIONS, isAdmin)} />
          </div>
        </header>
        <ShellBanners />

        {/* The dashboard puts its tabs and edit controls in this slot. */}
        {location === "/" && (
          <StatusBarCenterMount className="h-9 shrink-0 flex items-center border-b border-border bg-card px-4" />
        )}

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {(location === MARKETPLACE_PATH || location.startsWith(`${MARKETPLACE_PATH}/`)) && <StoreSidebarCollapse />}
          {section && items && <SectionSidebar title={section.label} items={items} location={location} />}
          <main className="flex-1 overflow-auto">{children}</main>
        </div>

        <div className="h-11 bg-card border-t border-border flex items-center gap-3 px-2 sm:px-4 text-xs shrink-0">
          <ShellConnections />
          <StageSwitcher current={stage} />
          <div className="hidden flex-1 items-center justify-end gap-3 min-w-0 sm:flex">
            <LiveLabel />
            <LiveUptime />
          </div>
        </div>

        <CommandPalette
          menu={STAGE_LAYOUT_SECTIONS}
          open={commandPaletteOpen}
          onOpenChange={(open: boolean) => $commandPaletteOpen.set(open)}
        />
      </div>
    </StatusBarSlotProvider>
  );
}
