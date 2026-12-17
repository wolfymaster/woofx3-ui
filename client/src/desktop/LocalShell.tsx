import { Activity } from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import { Link, useLocation } from "wouter";
import { Uptime } from "@/components/common/uptime";
import { ConnectionStatusBar } from "@/components/layout/connection-status";
import { isSectionActive, type NavItem, type NavSection, withDynamicItems } from "@/components/layout/nav-config";
import { SectionMenu } from "@/components/layout/section-menu";
import { SectionSidebar } from "@/components/layout/section-sidebar";
import { StatusBarCenterMount, StatusBarSlotProvider } from "@/components/layout/status-bar-slot";
import { useLocalConnections } from "@/components/layout/use-local-connections";
import { UtilityNav } from "@/components/layout/utility-nav";
import { Button } from "@/components/ui/button";
import { useEngineHealth } from "@/engine/hooks/use-engine-health";
import { useEngineVersion } from "@/engine/hooks/use-engine-version";
import { useLiveConnection } from "@/engine/hooks/use-live-connection";
import { useLiveState } from "@/engine/hooks/use-live-state";
import { useAlertGroupsNavItems } from "@/hooks/use-alert-groups-nav-items";
import { ENGINE_CONNECTION, engineConnection } from "@/lib/engine-connection";
import { formatEngineVersion } from "@/lib/engine-version";
import { cn } from "@/lib/utils";
import { LOCAL_NAV_SECTIONS, LOCAL_UTILITY_SECTIONS } from "./local-routes";
import UpdateBanner from "./UpdateBanner";
import UpdateIndicator from "./UpdateIndicator";

function LocalHeader({
  location,
  activeSection,
  sectionItems,
}: {
  location: string;
  activeSection: NavSection | undefined;
  sectionItems: NavItem[] | null;
}) {
  return (
    <header className="h-14 bg-card border-b border-border flex items-center px-4 gap-3 shrink-0">
      {activeSection && sectionItems && (
        <SectionMenu title={activeSection.label} items={sectionItems} location={location} />
      )}
      <nav className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
        {LOCAL_NAV_SECTIONS.map((section) => {
          const isActive = isSectionActive(section, location);
          return (
            <Link key={section.id} href={section.href}>
              <Button
                variant={isActive ? "secondary" : "ghost"}
                size="sm"
                className={cn("gap-2 h-8 shrink-0", isActive && "bg-background shadow-sm")}
                data-testid={`nav-${section.id}`}
              >
                <section.icon className="h-4 w-4" />
                <span className="hidden sm:inline">{section.label}</span>
              </Button>
            </Link>
          );
        })}
      </nav>
      <UpdateIndicator />
      <UtilityNav sections={LOCAL_UTILITY_SECTIONS} location={location} />
    </header>
  );
}

const AppVersion = lazy(() => import("./AppVersion"));

const DisconnectEngine = lazy(() => import("./DisconnectEngine"));

function LocalStatusBar() {
  const { connected } = useEngineHealth();
  const engineVersion = useEngineVersion(connected);
  const liveState = useLiveState();
  const connections = useLocalConnections();
  const connectionState = engineConnection(connected, false, false, true);
  const isLive = liveState?.isLive ?? false;
  const startedAt = isLive ? liveState?.startedAt : undefined;

  return (
    <div className="h-7 bg-card border-t border-border flex items-center px-4 text-xs shrink-0">
      <ConnectionStatusBar
        connections={connections}
        engine={{
          ...ENGINE_CONNECTION[connectionState],
          state: connectionState,
          version: formatEngineVersion(engineVersion),
        }}
        engineActions={
          <Suspense fallback={null}>
            <DisconnectEngine kind="local" />
          </Suspense>
        }
      />
      <Suspense fallback={null}>
        <AppVersion />
      </Suspense>

      <StatusBarCenterMount className="flex items-center justify-center shrink-0" />

      <div className="flex-1 flex items-center justify-end gap-3 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={cn("h-1.5 w-1.5 rounded-full", isLive ? "bg-red-500" : "bg-muted-foreground")} />
          <span
            className={cn("font-semibold uppercase tracking-wider", isLive ? "text-red-500" : "text-muted-foreground")}
          >
            {isLive ? "Live" : "Offline"}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground font-system-mono">
          <Activity className="h-3 w-3" />
          {startedAt ? <Uptime startedAt={startedAt} /> : <span>00:00:00</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * The frame around local mode's pages: the sections it serves, the active
 * section's sidebar, and the engine's status, with the status bar's center
 * slot a page such as the dashboard fills. It has no account, instance or
 * notification controls, since local mode has none of them.
 */
export function LocalShell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  useLiveConnection();
  const alertGroupsItems = useAlertGroupsNavItems();
  const activeSection = [...LOCAL_NAV_SECTIONS, ...LOCAL_UTILITY_SECTIONS].find((section) =>
    isSectionActive(section, location)
  );
  const sectionItems = activeSection?.children
    ? withDynamicItems(activeSection.children, {
        alertGroups: alertGroupsItems,
        resourceKinds: [],
      })
    : null;

  return (
    <StatusBarSlotProvider>
      <div className="flex flex-col h-screen w-full overflow-hidden bg-background">
        <UpdateBanner />
        <LocalHeader location={location} activeSection={activeSection} sectionItems={sectionItems} />
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {activeSection && sectionItems && (
            <SectionSidebar title={activeSection.label} items={sectionItems} location={location} />
          )}
          <main className="flex-1 overflow-auto">{children}</main>
        </div>
        <LocalStatusBar />
      </div>
    </StatusBarSlotProvider>
  );
}
