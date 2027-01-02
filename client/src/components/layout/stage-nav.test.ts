import { describe, expect, test } from "bun:test";
import { navigationCommands } from "@/components/command-palette/navigation-commands";
import {
  ALERT_GROUPS_ITEM,
  flattenNavItems,
  type InstanceHosting,
  menuSections,
  type NavSection,
  navItemsFor,
  sectionsFor,
  withApiKeys,
  withDynamicItems,
} from "@/components/layout/nav-config";
import {
  ACCOUNT_SECTIONS,
  pageTabs,
  SETUP_OVERVIEW_PATH,
  STAGE_LAYOUT_SECTIONS,
  STAGES,
  stageLayoutSection,
  stageLayoutSections,
} from "@/components/layout/stage-nav";
import { alertRunPath } from "@/lib/alert-run-route";

const TODAY = menuSections(false);

function pages(sections: NavSection[], hosting: InstanceHosting, isAdmin: boolean): string[] {
  return sectionsFor(sections, isAdmin)
    .flatMap((section) => (section.children ? flattenNavItems(navItemsFor(section.children, hosting)) : [section]))
    .map((item) => item.href)
    .sort();
}

describe("the stage layout's menu", () => {
  for (const hosting of ["managed", "external"] as const) {
    for (const isAdmin of [true, false]) {
      test(`lists each page of the section menu once, beside its Overview (${hosting}, ${isAdmin ? "admin" : "member"})`, () => {
        expect(pages(STAGE_LAYOUT_SECTIONS, hosting, isAdmin)).toEqual(
          [...pages(TODAY, hosting, isAdmin), SETUP_OVERVIEW_PATH].sort()
        );
      });
    }
  }

  test("gives quick actions the same pages, under the same ids, and Overview", () => {
    const ids = (sections: NavSection[], isAdmin: boolean) =>
      navigationCommands(sections, "external", isAdmin)
        .map((command) => command.id)
        .sort();
    expect(ids(STAGE_LAYOUT_SECTIONS, true)).toEqual([...ids(TODAY, true), "page:setup-overview"].sort());
    expect(ids(STAGE_LAYOUT_SECTIONS, false)).toEqual([...ids(TODAY, false), "page:setup-overview"].sort());
  });

  test("with the new store, offers Marketplace and Platforms to everyone in place of the pages they replace", () => {
    for (const isAdmin of [true, false]) {
      const [setup] = sectionsFor(stageLayoutSections(true), isAdmin);
      const added = setup.children?.filter((item) => item.group === "Add more") ?? [];
      expect(added.map((item) => item.id)).toEqual(["marketplace", "platforms"]);
      expect(added.map((item) => stageLayoutSection(item.href)?.id)).toEqual(["setup", "setup"]);
      expect(pages(stageLayoutSections(true), "external", isAdmin)).toEqual(
        [...pages(menuSections(true), "external", isAdmin), SETUP_OVERVIEW_PATH].sort()
      );
    }
  });

  test("hides Integrations from a member", () => {
    const setup = (isAdmin: boolean) => sectionsFor(STAGES, isAdmin)[0].children?.map((item) => item.id);
    expect(setup(true)).toContain("integrations");
    expect(setup(false)).not.toContain("integrations");
  });

  test("lists API keys under Admin, for admins with the flag only", () => {
    const listed = (offered: boolean, isAdmin: boolean) =>
      pages(withApiKeys(STAGE_LAYOUT_SECTIONS, offered), "external", isAdmin).includes("/admin/api-keys");
    expect(listed(true, true)).toBe(true);
    expect(listed(false, true)).toBe(false);
    expect(listed(true, false)).toBe(false);
    expect(stageLayoutSection("/admin/api-keys")?.id).toBe("admin");
  });

  test("keeps the entries of a group together", () => {
    for (const section of STAGE_LAYOUT_SECTIONS) {
      const groups = (section.children ?? []).map((item) => item.group);
      const starts = groups.filter((group, index) => group !== groups[index - 1]);
      expect(new Set(starts).size).toBe(starts.length);
    }
  });
});

describe("pageTabs", () => {
  const [setup] = STAGES;
  const items = withDynamicItems(setup.children ?? [], {
    alertGroups: [ALERT_GROUPS_ITEM],
    resourceKinds: [{ ...ALERT_GROUPS_ITEM, id: "wheel", href: "/stream/resources/spin/wheel" }],
  });
  const chat = ["commands", "schedules", "moderation"];
  const cases: [path: string, tabs: string[]][] = [
    ["/stream/commands", chat],
    ["/stream/commands/groups", chat],
    ["/stream/moderation", chat],
    ["/stream/commands/new", []],
    ["/stream/commands/groups/g1", []],
    ["/stream/alerts/twitch/follow", ["alerts", "alert-groups"]],
    [alertRunPath("run-1"), []],
    ["/stream/alert-builder", []],
    ["/stream/alert-builder/w1", []],
    ["/stream/alert-builder/w1/history", []],
    ["/stream/resources/spin/wheel/w1", ["counters", "timers", "queues", "databases", "wheel"]],
    ["/stream/forms", ["user-page", "forms"]],
    ["/marketplace/listing/l1", ["marketplace", "modules-settings"]],
    ["/stream/scenes", []],
    ["/stream/overview", []],
  ];
  for (const [path, tabs] of cases) {
    test(`${path} has ${tabs.length > 0 ? tabs.join(", ") : "none"}`, () => {
      expect(pageTabs(items, path).map((tab) => tab.id)).toEqual(tabs);
    });
  }

  test("leaves out a row of one", () => {
    expect(pageTabs(setup.children ?? [], "/stream/alerts")).toEqual([]);
  });
});

describe("stageLayoutSection", () => {
  const cases: [path: string, section: string | null][] = [
    ["/", "dashboard"],
    ["/stream/alerts/twitch/follow", "setup"],
    [alertRunPath("run-1"), "setup"],
    ["/stream/workflows/w1/runs/r1", "setup"],
    ["/stream/resources/wheel_spin/wheel", "setup"],
    ["/marketplace", "setup"],
    ["/marketplace/upload", "setup"],
    ["/admin/integrations", "setup"],
    ["/stream/recaps/s1", "post-stream"],
    ["/stream/supporters", "post-stream"],
    ["/admin/engine", "admin"],
    ["/team/invite", "team"],
    ["/help/feedback/new", "help"],
    ["/settings/profile", null],
    ["/no-such-page", null],
  ];
  for (const [path, section] of cases) {
    test(`${path} is in ${section ?? "no section"}`, () => {
      expect(stageLayoutSection(path)?.id ?? null).toBe(section);
    });
  }

  test("every menu entry opens in the section that lists it", () => {
    for (const section of [...STAGES, ...ACCOUNT_SECTIONS]) {
      for (const item of section.children ?? [section]) {
        expect(stageLayoutSection(item.href)?.id).toBe(section.id);
      }
    }
  });
});
