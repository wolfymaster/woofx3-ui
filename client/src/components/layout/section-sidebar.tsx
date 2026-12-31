import { useStore } from "@nanostores/react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Link } from "wouter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { $sidebarShownCollapsed, toggleSidebar } from "@/lib/stores";
import { cn } from "@/lib/utils";
import { isNavItemActive, type NavItem } from "./nav-config";
import { SIDEBAR_RAIL } from "./sidebar-rail";

interface SectionSidebarProps {
  title: string;
  items: NavItem[];
  location: string;
}

export function SectionSidebar({ title, items, location }: SectionSidebarProps) {
  const collapsed = useStore($sidebarShownCollapsed);
  const listed = items.filter((item) => !item.docked);
  const docked = items.filter((item) => item.docked);
  const hasGroups = listed.some((item) => item.group);

  // A phone opens the section from the header's menu instead (SectionMenu), since a rail
  // beside the page leaves the content no room.
  return (
    <nav className={cn(SIDEBAR_RAIL, "hidden md:flex", collapsed && "w-14")} aria-label={`${title} navigation`}>
      <div className="flex-1 overflow-y-auto">
        {!collapsed && !hasGroups && (
          <div className="px-4 py-3 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
            {title}
          </div>
        )}

        <SectionNavList
          items={listed}
          location={location}
          collapsed={collapsed}
          className={cn((collapsed || (hasGroups && !listed[0].group)) && "pt-3")}
        />
      </div>

      <div className="border-t border-border p-2">
        {docked.length > 0 && (
          <SectionNavList items={docked} location={location} collapsed={collapsed} className="p-0 pb-1" />
        )}
        <button
          type="button"
          onClick={toggleSidebar}
          className={cn(
            "w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground",
            "cursor-pointer hover:bg-accent hover:text-foreground",
            collapsed && "justify-center px-0"
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          data-testid="button-toggle-section-sidebar"
        >
          {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </nav>
  );
}

interface SectionNavListProps {
  items: NavItem[];
  location: string;
  /** Icons only, each labelled by a tooltip. */
  collapsed: boolean;
  /** Called when an entry is followed, so a menu holding the list can close. */
  onNavigate?: () => void;
  className?: string;
}

/**
 * A section's entries, with each entry's children indented under it and the current page
 * marked. Where a group of entries starts, a heading names it, or a divider does when the
 * rail is collapsed to icons.
 */
export function SectionNavList({ items, location, collapsed, onNavigate, className }: SectionNavListProps) {
  return (
    <div className={cn("px-2 pb-2 space-y-0.5", className)}>
      {items.map((item, index) => (
        <div key={item.id} className="space-y-0.5">
          {item.group && item.group !== items[index - 1]?.group && (
            <GroupHeading label={item.group} collapsed={collapsed} first={index === 0} />
          )}
          <NavRow item={item} location={location} collapsed={collapsed} nested={false} onNavigate={onNavigate} />
          {item.children && (
            <div className="space-y-0.5" data-testid={`subnav-group-${item.id}`}>
              {item.children.map((child) => (
                <NavRow
                  key={child.id}
                  item={child}
                  location={location}
                  collapsed={collapsed}
                  nested
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function GroupHeading({ label, collapsed, first }: { label: string; collapsed: boolean; first: boolean }) {
  if (collapsed) {
    return first ? null : <div className="mx-2 my-2 border-t border-border" aria-hidden="true" />;
  }
  return (
    <div
      className={cn(
        "px-2.5 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold",
        first ? "pt-3" : "pt-4"
      )}
      data-testid={`subnav-heading-${label.toLowerCase()}`}
    >
      {label}
    </div>
  );
}

function NavRow({
  item,
  location,
  collapsed,
  nested,
  onNavigate,
}: {
  item: NavItem;
  location: string;
  collapsed: boolean;
  /** Sits under a parent entry, so it is indented when the sidebar has room to show it. */
  nested: boolean;
  onNavigate?: () => void;
}) {
  const isActive = isNavItemActive(item, location);
  const row = (
    <span
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[15px] cursor-pointer hover:bg-accent",
        nested && !collapsed && "pl-8 py-1.5 text-sm",
        collapsed && "justify-center px-0",
        isActive && "bg-accent font-medium"
      )}
      aria-current={isActive ? "page" : undefined}
      data-testid={`subnav-${item.id}`}
    >
      <item.icon className={cn("shrink-0 text-muted-foreground", nested ? "h-4 w-4" : "h-5 w-5")} />
      {!collapsed && <span className="truncate">{item.label}</span>}
      {!collapsed && item.badge && (
        <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">{item.badge}</span>
      )}
    </span>
  );

  return (
    <Link href={item.href} className="block" onClick={onNavigate}>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>{row}</TooltipTrigger>
          <TooltipContent side="right">{item.label}</TooltipContent>
        </Tooltip>
      ) : (
        row
      )}
    </Link>
  );
}
