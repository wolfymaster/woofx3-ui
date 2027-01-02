import {
  ArchiveRestore,
  CircleHelp,
  FolderOpen,
  Globe,
  GraduationCap,
  HandHeart,
  HardDrive,
  History,
  Key,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  MessageSquarePlus,
  Palette,
  Plug,
  Puzzle,
  Radio,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Store,
  ToggleRight,
  Users,
} from "lucide-react";
import { ALERT_BUILDER_BASE, ALERT_LIBRARY_EDITOR_BASE } from "@/lib/alert-editor-route";
import { ALERT_GROUPS_PATH } from "@/lib/alert-groups-route";
import { ALERT_RUN_BASE } from "@/lib/alert-run-route";
import { MODERATION_PATH } from "@/lib/chat-moderation-form";
import { FEEDBACK_PATH } from "@/lib/feedback";
import { MARKETPLACE_PATH, MODULE_SETTINGS_PATH, MODULES_PATH } from "@/lib/marketplace-route";
import { INTEGRATIONS_PATH, PLATFORMS_PATH } from "@/lib/new-store-route";
import { STREAM_OBJECT_ICONS } from "@/lib/stream-object-icons";
import { STREAM_RECAPS_PATH } from "@/lib/stream-recap-route";

export const USER_PAGE_PATH = "/stream/page";
export const API_KEYS_PATH = "/admin/api-keys";

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  href: string;
  /**
   * Paths that belong to this entry but hang beside it rather than below: Alerts keeps
   * its editors and its runs outside `/stream/alerts`, because everything below that is
   * read as a menu path. Listed so the entry stays marked while one of them is open.
   */
  owns?: string[];
  /**
   * Configures something woofx3 decides for a managed engine, so the entry is left out
   * of the menu while the selected instance is managed.
   */
  selfHostedOnly?: boolean;
  /**
   * Entries nested under this one. A section's make up its sidebar; a sidebar entry's
   * always show beneath it, so the menu keeps one shape on every page.
   */
  children?: NavItem[];
  /**
   * Sibling pages this entry stands for, in the order of the row of tabs above them. The
   * entry leads to the first and is marked on them all; lists of pages name each by itself.
   */
  tabs?: NavItem[];
  /** Sits at the foot of a section's sidebar, above the collapse control, instead of in the list. */
  docked?: boolean;
  /** Instance settings, shown only to the instance's owners and admins. */
  adminOnly?: boolean;
  /** Marked only on its own path, for an index entry whose siblings live below it. */
  exact?: boolean;
  /**
   * Heading of the run of entries this one belongs to. Entries of a group sit next to each
   * other; the sidebar prints the heading where the group starts.
   */
  group?: string;
  /** A short label at the row's right edge, such as where a module came from. */
  badge?: string;
}

/** How the selected instance's engine is run; absent until an instance is known. */
export type InstanceHosting = "managed" | "external" | undefined;

/** The entries of a menu that apply to an instance hosted this way. */
export function navItemsFor(items: NavItem[], hosting: InstanceHosting): NavItem[] {
  if (hosting !== "managed") {
    return items;
  }
  return items
    .filter((item) => !item.selfHostedOnly)
    .map((item) => (item.children ? { ...item, children: navItemsFor(item.children, hosting) } : item));
}

/** Every page in `items`: each entry followed by the entries nested under it, or the tabs an entry stands for. */
export function flattenNavItems(items: NavItem[]): NavItem[] {
  return items.flatMap((item) => item.tabs ?? [item, ...flattenNavItems(item.children ?? [])]);
}

/** A top-level entry of the menu; its `children` make up its sidebar. */
export type NavSection = NavItem;

/** The sections, and the entries in them, that a user with this standing on the current instance may open. */
export function sectionsFor(sections: NavSection[], isAdmin: boolean): NavSection[] {
  if (isAdmin) {
    return sections;
  }
  return sections
    .filter((section) => !section.adminOnly)
    .map((section) => (section.children ? { ...section, children: sectionsFor(section.children, isAdmin) } : section));
}

/** `sections` for a viewer with or without the API keys page, which is behind a feature flag. */
export function withApiKeys(sections: NavSection[], offered: boolean): NavSection[] {
  if (offered) {
    return sections;
  }
  return sections.map((section) =>
    section.children ? { ...section, children: section.children.filter((item) => item !== API_KEYS_ITEM) } : section
  );
}

/** Group headings of the Stream sidebar, in the order the groups appear. */
export const STREAM_GROUPS = {
  react: "React",
  build: "Build",
  data: "Data",
  modules: "Modules",
  community: "Community",
} as const;

const MARKETPLACE_ITEM: NavItem = { id: "marketplace", label: "Marketplace", icon: Store, href: MARKETPLACE_PATH };

const MODULE_SETTINGS_ITEM: NavItem = {
  id: "modules-settings",
  label: "Module Settings",
  icon: Puzzle,
  href: MODULE_SETTINGS_PATH,
  owns: [MODULES_PATH],
  group: STREAM_GROUPS.modules,
};

const INTEGRATIONS_ITEM: NavItem = { id: "integrations", label: "Integrations", icon: Key, href: INTEGRATIONS_PATH };

const API_KEYS_ITEM: NavItem = { id: "api-keys", label: "API keys", icon: KeyRound, href: API_KEYS_PATH };

const PLATFORMS_ITEM: NavItem = {
  id: "platforms",
  label: "Platforms",
  icon: Plug,
  href: PLATFORMS_PATH,
  group: "Connect",
};

/** The menu entries for adding to woofx3 and connecting services, for a viewer with or without the new store. */
export function addOnNavItems(newStore: boolean): NavItem[] {
  return newStore ? [MARKETPLACE_ITEM, PLATFORMS_ITEM] : [MARKETPLACE_ITEM, MODULE_SETTINGS_ITEM, INTEGRATIONS_ITEM];
}

export const STREAM_ITEMS: NavItem[] = [
  {
    id: "alerts",
    label: "Alerts",
    icon: STREAM_OBJECT_ICONS.alerts,
    href: "/stream/alerts",
    owns: [ALERT_BUILDER_BASE, ALERT_LIBRARY_EDITOR_BASE, ALERT_RUN_BASE],
    group: STREAM_GROUPS.react,
  },
  { id: "commands", label: "Commands", icon: MessageSquare, href: "/stream/commands", group: STREAM_GROUPS.react },
  {
    id: "schedules",
    label: "Schedules",
    icon: STREAM_OBJECT_ICONS.schedules,
    href: "/stream/schedules",
    group: STREAM_GROUPS.react,
  },
  {
    id: "scenes",
    label: "Scenes",
    icon: STREAM_OBJECT_ICONS.scenes,
    href: "/stream/scenes",
    group: STREAM_GROUPS.build,
  },
  { id: "assets", label: "Media", icon: FolderOpen, href: "/stream/assets", group: STREAM_GROUPS.build },
  { id: "forms", label: "Forms", icon: STREAM_OBJECT_ICONS.forms, href: "/stream/forms", group: STREAM_GROUPS.build },
  {
    id: "counters",
    label: "Counters",
    icon: STREAM_OBJECT_ICONS.counters,
    href: "/stream/counters",
    group: STREAM_GROUPS.data,
  },
  {
    id: "timers",
    label: "Timers",
    icon: STREAM_OBJECT_ICONS.timers,
    href: "/stream/timers",
    group: STREAM_GROUPS.data,
  },
  {
    id: "queues",
    label: "Queues",
    icon: STREAM_OBJECT_ICONS.queues,
    href: "/stream/queues",
    group: STREAM_GROUPS.data,
  },
  {
    id: "databases",
    label: "Databases",
    icon: STREAM_OBJECT_ICONS.databases,
    href: "/stream/databases",
    group: STREAM_GROUPS.data,
  },
  MODULE_SETTINGS_ITEM,
  {
    id: "supporters",
    label: "Supporters",
    icon: HandHeart,
    href: "/stream/supporters",
    group: STREAM_GROUPS.community,
  },
  { id: "recaps", label: "Recaps", icon: History, href: STREAM_RECAPS_PATH, group: STREAM_GROUPS.community },
  { id: "moderation", label: "Moderation", icon: ShieldCheck, href: MODERATION_PATH, group: STREAM_GROUPS.community },
  { id: "user-page", label: "Your page", icon: Globe, href: USER_PAGE_PATH, group: STREAM_GROUPS.community },
];

/** Offered only on an engine that has alert groups (see `useAlertGroupsNavItems`); it sits right after Alerts. */
export const ALERT_GROUPS_ITEM: NavItem = {
  id: "alert-groups",
  label: "Alert Groups",
  icon: ToggleRight,
  href: ALERT_GROUPS_PATH,
  group: STREAM_GROUPS.react,
};

export const HELP_ITEMS: NavItem[] = [
  { id: "learning", label: "Learning", icon: GraduationCap, href: "/help/learning" },
  { id: "logs", label: "Logs", icon: ScrollText, href: "/help/logs" },
  { id: "feedback", label: "Feedback", icon: MessageSquarePlus, href: FEEDBACK_PATH },
];

export const ADMIN_ITEMS: NavItem[] = [
  { id: "engine", label: "woofx3", icon: Server, href: "/admin/engine" },
  INTEGRATIONS_ITEM,
  API_KEYS_ITEM,
  { id: "storage", label: "Storage", icon: HardDrive, href: "/admin/storage", selfHostedOnly: true },
  { id: "backup", label: "Backup", icon: ArchiveRestore, href: "/admin/backup" },
  { id: "appearance", label: "Appearance", icon: Palette, href: "/admin/appearance" },
];

export const MAIN_NAV_SECTIONS: NavSection[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, href: "/" },
  // Lands on Alerts, like the /stream redirect in App.tsx.
  { id: "stream", label: "Stream", icon: Radio, href: "/stream/alerts", children: STREAM_ITEMS },
  MARKETPLACE_ITEM,
  { id: "help", label: "Help", icon: CircleHelp, href: HELP_ITEMS[0].href, children: HELP_ITEMS },
];

/** Icon-only entries in the header's right-hand utility cluster. */
export const UTILITY_SECTIONS: NavSection[] = [
  { id: "team", label: "Team", icon: Users, href: "/team" },
  { id: "admin", label: "Admin", icon: Settings, href: ADMIN_ITEMS[0].href, children: ADMIN_ITEMS, adminOnly: true },
];

/** Root path a section owns — everything under it belongs to that section. */
function sectionRoot(section: NavSection): string {
  return section.children ? `/${section.id}` : section.href;
}

export function isSectionActive(section: NavSection, location: string): boolean {
  const root = sectionRoot(section);
  if (root === "/") {
    return location === "/";
  }
  // `owns` counts here as well as on a sidebar entry: a section stays marked
  // on paths that sit beside its root rather than below it.
  return [root, ...(section.owns ?? [])].some((path) => location === path || location.startsWith(`${path}/`));
}

export function isNavItemActive(item: NavItem, location: string): boolean {
  if (item.tabs) {
    return item.tabs.some((tab) => isNavItemActive(tab, location));
  }
  if (item.exact) {
    return location === item.href;
  }
  return [item.href, ...(item.owns ?? [])].some((path) => location === path || location.startsWith(`${path}/`));
}

/** `items` with `edit` made to every row of tabs in it; `items` itself when it has none. */
function withTabs(items: NavItem[], edit: (tabs: NavItem[]) => NavItem[]): NavItem[] {
  if (!items.some((item) => item.tabs)) {
    return items;
  }
  return items.map((item) => (item.tabs ? { ...item, tabs: edit(item.tabs) } : item));
}

/** `items` with `extra` right after Alerts, wherever that is; unchanged when the menu has no Alerts entry. */
export function withAlertGroupsItems(items: NavItem[], extra: NavItem[]): NavItem[] {
  if (extra.length === 0) {
    return items;
  }
  const alerts = items.findIndex((item) => item.id === "alerts");
  if (alerts === -1) {
    return withTabs(items, (tabs) => withAlertGroupsItems(tabs, extra));
  }
  return [...items.slice(0, alerts + 1), ...extra, ...items.slice(alerts + 1)];
}

/**
 * `items` with `extra` added at the end of `group`, taking on its heading. `items` comes
 * back unchanged when `extra` is empty or the menu has no such group (Help, Admin).
 */
function withGroupItems(items: NavItem[], group: string, extra: NavItem[]): NavItem[] {
  if (extra.length === 0) {
    return items;
  }
  const last = items.map((item) => item.group).lastIndexOf(group);
  if (last === -1) {
    return withTabs(items, (tabs) => withGroupItems(tabs, group, extra));
  }
  const grouped = extra.map((item) => ({ ...item, group }));
  return [...items.slice(0, last + 1), ...grouped, ...items.slice(last + 1)];
}

/**
 * `items` with `extra` at the end of the Data group: the resource kinds installed
 * modules declare, beside the built-in counters, timers, queues and databases.
 */
export function withResourceKindItems(items: NavItem[], extra: NavItem[]): NavItem[] {
  return withGroupItems(items, STREAM_GROUPS.data, extra);
}

/** Entries the engine adds to a menu, merged by `withDynamicItems`. */
export interface DynamicNavItems {
  alertGroups: NavItem[];
  resourceKinds: NavItem[];
}

/** `items` with every dynamic entry in its place: what a shell shows for a menu section. */
export function withDynamicItems(items: NavItem[], dynamic: DynamicNavItems): NavItem[] {
  return withResourceKindItems(withAlertGroupsItems(items, dynamic.alertGroups), dynamic.resourceKinds);
}

/**
 * `sections` as the new store has them: what it adds takes the place of Module
 * Settings, and the other entries it replaces are left out (see `addOnNavItems`).
 */
function withNewStoreItems(sections: NavSection[]): NavSection[] {
  const today = addOnNavItems(false);
  const offered = addOnNavItems(true);
  const added = offered.filter((item) => !today.includes(item));
  const left = today.filter((item) => !offered.includes(item));
  return sections.map((section) => ({
    ...section,
    children: section.children?.flatMap((item) => {
      if (!left.includes(item)) {
        return [item];
      }
      return item === MODULE_SETTINGS_ITEM ? added : [];
    }),
  }));
}

const TODAY_SECTIONS: NavSection[] = [...MAIN_NAV_SECTIONS, ...UTILITY_SECTIONS];
const NEW_STORE_SECTIONS = withNewStoreItems(TODAY_SECTIONS);

/** Every section of the menu, for a viewer with or without the new store. */
export function menuSections(newStore: boolean): NavSection[] {
  return newStore ? NEW_STORE_SECTIONS : TODAY_SECTIONS;
}

export function findActiveSection(location: string, newStore: boolean): NavSection | null {
  return menuSections(newStore).find((section) => isSectionActive(section, location)) ?? null;
}

/**
 * The entries of `items` whose page `has` reports, keeping an entry whose own
 * page is missing only while one nested under it remains (it then leads to
 * that one). For a build that serves a subset of the app's pages.
 */
export function navItemsServed(items: NavItem[], has: (href: string) => boolean): NavItem[] {
  return items.flatMap((item): NavItem[] => {
    const children = item.children ? navItemsServed(item.children, has) : undefined;
    if (has(item.href)) {
      return [children ? { ...item, children } : item];
    }
    if (children && children.length > 0) {
      return [{ ...item, href: children[0].href, children }];
    }
    return [];
  });
}
