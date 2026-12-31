import { FilePlus2, FolderTree, MessageSquarePlus, PackageOpen, Plus, UserPlus } from "lucide-react";
import {
  flattenNavItems,
  type InstanceHosting,
  type NavItem,
  type NavSection,
  navItemsFor,
  STREAM_ITEMS,
  sectionsFor,
  withResourceKindItems,
} from "@/components/layout/nav-config";
import { alertBuilderPath } from "@/lib/alert-editor-route";
import { COMMAND_GROUP_NEW_ROUTE, COMMAND_GROUPS_PATH, COMMAND_NEW_ROUTE } from "@/lib/command-editor-route";
import { MARKETPLACE_UPLOAD_PATH } from "@/lib/marketplace-route";
import { NEW_WORKFLOW_PATH } from "@/lib/workflow-run-route";
import type { PaletteCommand } from "./types";

export const GO_TO_GROUP = "Go to";
export const CREATE_GROUP = "Create";

/**
 * Other words for each menu entry, keyed by nav id. Only words someone might reach for
 * that the label does not already hold.
 */
const PAGE_KEYWORDS: Record<string, readonly string[]> = {
  dashboard: ["dashboard", "home", "widgets", "panels"],
  "setup-overview": ["getting started", "checklist", "todo"],
  alerts: ["notifications", "follows", "subs", "raids", "cheers", "test event", "overlay"],
  commands: ["chat commands", "!"],
  counters: ["count", "deaths"],
  scenes: ["overlays", "browser source", "obs"],
  timers: ["countdown", "clock"],
  queues: ["line", "viewers queue"],
  schedules: ["repeat", "interval", "every", "recurring"],
  forms: ["questions", "submissions", "answers"],
  recaps: ["recaps", "history", "past streams", "sessions", "summary"],
  supporters: ["leaderboard", "top cheerers", "gifters", "bits"],
  assets: ["files", "media", "images", "sounds", "uploads", "resources"],
  modules: ["plugins", "extensions", "marketplace", "install"],
  learning: ["docs", "help", "tutorials"],
  logs: ["events", "debug", "errors"],
  feedback: ["bug", "report", "suggest", "idea", "vote", "feature request"],
  team: ["members", "users", "sharing", "people"],
  engine: ["instance", "connection", "version", "settings"],
  integrations: ["twitch", "connect", "oauth", "accounts"],
  platforms: ["twitch", "connect", "oauth", "accounts", "integrations"],
  storage: ["r2", "files", "settings"],
  backup: ["export", "import", "restore"],
  appearance: ["theme", "colors", "dark mode", "palette"],
};

function pageCommand(item: NavItem, section?: string): PaletteCommand {
  return {
    id: `page:${item.id}`,
    title: item.label,
    kind: "page",
    group: GO_TO_GROUP,
    subtitle: section,
    keywords: PAGE_KEYWORDS[item.id],
    icon: item.icon,
    action: { type: "navigate", href: item.href },
  };
}

/**
 * Every destination in a menu's `menuSections` for an instance hosted this way, in menu order, plus the
 * pages it only reaches by a link. Instance settings are left out for a non-admin.
 * `resourceKindItems` are the pages of the kinds installed modules declare, which the
 * menu lists under Data. The invite action is offered only when `canInviteTeammates`.
 * `hasNewAlerts` is for a viewer whose Alerts page replaces Workflows.
 */
export function navigationCommands(
  menuSections: NavSection[],
  hosting: InstanceHosting,
  isAdmin: boolean,
  resourceKindItems: NavItem[] = [],
  canInviteTeammates = false,
  hasNewAlerts = false
): PaletteCommand[] {
  const sections = sectionsFor(menuSections, isAdmin);
  const pages: PaletteCommand[] = [];
  for (const section of sections) {
    if (!section.children) {
      pages.push(pageCommand(section));
      continue;
    }
    const children = withResourceKindItems(section.children, resourceKindItems);
    for (const child of flattenNavItems(navItemsFor(children, hosting))) {
      pages.push(pageCommand(child, section.label));
    }
  }

  const commandsLabel = menuSections.find((section) =>
    flattenNavItems(section.children ?? []).some((item) => item.id === "commands")
  )?.label;
  pages.push({
    id: "page:command-groups",
    title: "Command groups",
    kind: "page",
    group: GO_TO_GROUP,
    subtitle: commandsLabel,
    keywords: ["permissions", "roles", "access"],
    icon: FolderTree,
    action: { type: "navigate", href: COMMAND_GROUPS_PATH },
  });

  const allCreate: PaletteCommand[] = [
    {
      id: "create:workflow",
      title: hasNewAlerts ? "New alert" : "New workflow",
      kind: "action",
      group: CREATE_GROUP,
      keywords: ["create", "add", "automation"],
      icon: Plus,
      action: { type: "navigate", href: hasNewAlerts ? alertBuilderPath(null) : NEW_WORKFLOW_PATH },
    },
    {
      id: "create:command",
      title: "New chat command",
      kind: "action",
      group: CREATE_GROUP,
      keywords: ["create", "add", "!"],
      icon: MessageSquarePlus,
      action: { type: "navigate", href: COMMAND_NEW_ROUTE },
    },
    {
      id: "create:command-group",
      title: "New command group",
      kind: "action",
      group: CREATE_GROUP,
      keywords: ["create", "add", "permissions"],
      icon: FolderTree,
      action: { type: "navigate", href: COMMAND_GROUP_NEW_ROUTE },
    },
    {
      id: "create:module",
      title: "Upload a module",
      kind: "action",
      group: CREATE_GROUP,
      keywords: ["upload", "zip", "plugin", "add"],
      icon: PackageOpen,
      action: { type: "navigate", href: MARKETPLACE_UPLOAD_PATH },
    },
    {
      id: "create:asset",
      title: "Upload media",
      kind: "action",
      group: CREATE_GROUP,
      keywords: ["file", "image", "sound", "media", "add"],
      icon: FilePlus2,
      action: { type: "navigate", href: STREAM_ITEMS.find((item) => item.id === "assets")?.href ?? "/stream/assets" },
    },
    {
      id: "create:invite",
      title: "Invite teammate",
      kind: "action",
      group: CREATE_GROUP,
      keywords: ["team", "member", "share", "add user"],
      icon: UserPlus,
      action: { type: "navigate", href: "/team/invite" },
    },
  ];
  const create = allCreate.filter((command) => canInviteTeammates || command.id !== "create:invite");

  return [...pages, ...create];
}
