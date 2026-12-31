import { History, Radio, SlidersHorizontal } from "lucide-react";
import { MARKETPLACE_PATH } from "@/lib/marketplace-route";
import {
  ADMIN_ITEMS,
  isSectionActive,
  MAIN_NAV_SECTIONS,
  type NavItem,
  type NavSection,
  STREAM_GROUPS,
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

const marketplace = entry(MAIN_NAV_SECTIONS, "marketplace");
const integrations = entry(ADMIN_ITEMS, "integrations");
const recaps = entry(STREAM_ITEMS, "recaps");
const supporters = entry(STREAM_ITEMS, "supporters");
const moduleSettings = entry(STREAM_ITEMS, "modules-settings");

const POST_STREAM_ITEMS: NavItem[] = [
  { ...recaps, label: "Review", group: undefined },
  { ...supporters, group: undefined },
];

const SETUP_ITEMS: NavItem[] = STREAM_ITEMS.filter((item) => item !== recaps && item !== supporters).flatMap((item) =>
  item === moduleSettings
    ? [
        { ...marketplace, group: STREAM_GROUPS.modules },
        item,
        { ...integrations, group: STREAM_GROUPS.modules, adminOnly: true },
      ]
    : [item]
);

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
    section.children?.some((item) => [item.href, ...(item.owns ?? [])].some(isBelow))
  );
  if (listed) {
    return listed;
  }
  if (SETUP_ROOTS.some(isBelow)) {
    return SETUP;
  }
  return STAGE_LAYOUT_SECTIONS.find((section) => section !== SETUP && isSectionActive(section, location)) ?? null;
}
