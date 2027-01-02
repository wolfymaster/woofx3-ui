import { History, ListChecks, Radio, SlidersHorizontal } from "lucide-react";
import { ALERT_BUILDER_BASE, ALERT_LIBRARY_EDITOR_BASE } from "@/lib/alert-editor-route";
import { ALERT_RUN_BASE } from "@/lib/alert-run-route";
import { COMMAND_GROUPS_PATH, COMMAND_LIST_PATH } from "@/lib/command-editor-route";
import { MARKETPLACE_PATH } from "@/lib/marketplace-route";
import {
  ADMIN_ITEMS,
  addOnNavItems,
  isNavItemActive,
  isSectionActive,
  MAIN_NAV_SECTIONS,
  type NavItem,
  type NavSection,
  STREAM_ITEMS,
  UTILITY_SECTIONS,
} from "./nav-config";

// The menu of the stage layout: the entries of nav-config.ts, arranged by the
// stage of streaming they are used in. Pages keep their addresses, so a link
// works in either layout.

function entry<T extends NavItem>(items: readonly T[], id: string): T {
  const found = items.find((item) => item.id === id);
  if (!found) {
    throw new Error(`the menu has no "${id}" entry`);
  }
  return found;
}

const stream = (id: string) => entry(STREAM_ITEMS, id);

const marketplace = entry(MAIN_NAV_SECTIONS, "marketplace");
const integrations = entry(ADMIN_ITEMS, "integrations");
const recaps = stream("recaps");

const POST_STREAM_ITEMS: NavItem[] = [
  { ...recaps, label: "Review", group: undefined },
  { ...stream("supporters"), group: undefined },
];

export const SETUP_OVERVIEW_PATH = "/stream/overview";

/** One entry for sibling pages, which share a row of tabs. */
function tabbed(id: string, label: string, group: string, icon: NavItem["icon"], tabs: NavItem[]): NavItem {
  return { id, label, group, icon, href: tabs[0].href, tabs };
}

const SETUP_GROUPS = { onScreen: "On screen", aroundIt: "Around it", addMore: "Add more" } as const;

const SETUP_ITEMS: NavItem[] = [
  { id: "setup-overview", label: "Overview", icon: ListChecks, href: SETUP_OVERVIEW_PATH },
  { ...stream("scenes"), group: SETUP_GROUPS.onScreen },
  tabbed("setup-alerts", "Alerts", SETUP_GROUPS.onScreen, stream("alerts").icon, [stream("alerts")]),
  { ...stream("assets"), group: SETUP_GROUPS.onScreen },
  tabbed("setup-chat", "Chat", SETUP_GROUPS.aroundIt, stream("commands").icon, [
    stream("commands"),
    stream("schedules"),
    stream("moderation"),
  ]),
  tabbed("setup-data", "Counters & timers", SETUP_GROUPS.aroundIt, stream("counters").icon, [
    stream("counters"),
    stream("timers"),
    stream("queues"),
    stream("databases"),
  ]),
  tabbed("setup-page", "Your page", SETUP_GROUPS.aroundIt, stream("user-page").icon, [
    stream("user-page"),
    stream("forms"),
  ]),
  tabbed("setup-marketplace", "Marketplace", SETUP_GROUPS.addMore, marketplace.icon, [
    marketplace,
    stream("modules-settings"),
  ]),
  { ...integrations, group: SETUP_GROUPS.addMore, adminOnly: true },
];

/** Pages below a tabbed one that take the whole frame. Everything under Commands but its groups is an editor. */
const EDITOR_ROOTS = [ALERT_BUILDER_BASE, ALERT_LIBRARY_EDITOR_BASE, ALERT_RUN_BASE, COMMAND_LIST_PATH];

/** The row of tabs above the open page: its entry's sibling pages. Empty inside an editor and for a page on its own. */
export function pageTabs(items: NavItem[], location: string): NavItem[] {
  const inEditor =
    // A new alert has no id yet, so the builder is open at its base.
    location === ALERT_BUILDER_BASE || EDITOR_ROOTS.some((root) => location.startsWith(`${root}/`));
  if (location !== COMMAND_GROUPS_PATH && inEditor) {
    return [];
  }
  const tabs = items.find((item) => isNavItemActive(item, location))?.tabs ?? [];
  return tabs.length > 1 ? tabs : [];
}

/** The stages, in the order they are gone through. Live is one page, so it has no sidebar. */
export const STAGES: NavSection[] = [
  { id: "setup", label: "Setup", icon: SlidersHorizontal, href: SETUP_ITEMS[0].href, children: SETUP_ITEMS },
  { ...entry(MAIN_NAV_SECTIONS, "dashboard"), label: "Live", icon: Radio },
  { id: "post-stream", label: "Post-stream", icon: History, href: recaps.href, children: POST_STREAM_ITEMS },
];

/** What belongs to no stage, reached from the account menu. */
export const ACCOUNT_SECTIONS: NavSection[] = [
  entry(UTILITY_SECTIONS, "team"),
  { ...entry(UTILITY_SECTIONS, "admin"), children: ADMIN_ITEMS.filter((item) => item !== integrations) },
  entry(MAIN_NAV_SECTIONS, "help"),
];

/** Every section of the stage layout. */
export const STAGE_LAYOUT_SECTIONS: NavSection[] = [...STAGES, ...ACCOUNT_SECTIONS];

const [SETUP] = STAGES;

const NEW_STORE_SECTIONS = STAGE_LAYOUT_SECTIONS.map((section) =>
  section === SETUP
    ? {
        ...SETUP,
        children: [
          ...SETUP_ITEMS.filter((item) => item.group !== SETUP_GROUPS.addMore),
          ...addOnNavItems(true).map((item) => ({ ...item, group: SETUP_GROUPS.addMore })),
        ],
      }
    : section
);

/** Every section of the stage layout, for a viewer with or without the new store. */
export function stageLayoutSections(newStore: boolean): NavSection[] {
  return newStore ? NEW_STORE_SECTIONS : STAGE_LAYOUT_SECTIONS;
}

/** Setup also holds the pages below these that no menu lists, such as a workflow or a module upload. */
const SETUP_ROOTS = ["/stream", MARKETPLACE_PATH];

/**
 * The stage or account section whose menu a page belongs to; null for a page
 * outside them all, such as the user's own settings. A page a menu lists goes
 * to that menu, whatever its address starts with.
 */
export function stageLayoutSection(location: string): NavSection | null {
  const isBelow = (path: string) => location === path || location.startsWith(`${path}/`);
  const listed = STAGE_LAYOUT_SECTIONS.find((section) =>
    section.children?.some((item) => isNavItemActive(item, location))
  );
  if (listed) {
    return listed;
  }
  if (SETUP_ROOTS.some(isBelow)) {
    return SETUP;
  }
  return STAGE_LAYOUT_SECTIONS.find((section) => section !== SETUP && isSectionActive(section, location)) ?? null;
}
