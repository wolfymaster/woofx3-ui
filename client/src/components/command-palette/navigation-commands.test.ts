import { describe, expect, test } from "bun:test";
import { Boxes } from "lucide-react";
import { type InstanceHosting, menuSections } from "@/components/layout/nav-config";
import { navigationCommands } from "./navigation-commands";

const MENU = menuSections(false);

function hrefs(hosting: InstanceHosting, isAdmin = true): string[] {
  return navigationCommands(MENU, hosting, isAdmin).flatMap((command) =>
    command.action.type === "navigate" ? [command.action.href] : []
  );
}

describe("navigationCommands", () => {
  // The palette reads the menu rather than listing pages itself, so a page added to the
  // menu can be reached from it without anyone remembering to add it here too.
  test("reaches every menu destination", () => {
    const destinations = MENU.flatMap((section) =>
      section.children ? section.children.map((child) => child.href) : [section.href]
    );
    expect(hrefs("external")).toEqual(expect.arrayContaining(destinations));
  });

  test("leaves out Storage for a managed engine", () => {
    expect(hrefs("external")).toContain("/admin/storage");
    expect(hrefs("managed")).not.toContain("/admin/storage");
  });

  test("leaves out instance settings for a member", () => {
    expect(hrefs("external", true)).toContain("/admin/engine");
    expect(hrefs("external", false).filter((href) => href.startsWith("/admin"))).toEqual([]);
    expect(hrefs("external", false)).toContain("/team");
  });

  test("reaches the page of each kind an installed module declares, under Stream", () => {
    const wheels = {
      id: "resource-kind:wheel_spin:wheel",
      label: "Wheels",
      icon: Boxes,
      href: "/stream/resources/wheel_spin/wheel",
    };
    const command = navigationCommands(MENU, "external", true, [wheels]).find(
      (entry) => entry.id === `page:${wheels.id}`
    );
    expect(command?.action).toEqual({ type: "navigate", href: wheels.href });
    expect(command?.subtitle).toBe("Stream");
  });

  test("gives every entry a unique id", () => {
    const ids = navigationCommands(MENU, "external", true).map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("offers the invite action only to someone who can invite", () => {
    const ids = (canInvite: boolean) => navigationCommands(MENU, "external", true, [], canInvite).map((c) => c.id);
    expect(ids(true)).toContain("create:invite");
    expect(ids(false)).not.toContain("create:invite");
  });

  test("offers Platforms in place of Module Settings and Integrations with the new store", () => {
    const ids = (newStore: boolean) => navigationCommands(menuSections(newStore), "external", true).map((c) => c.id);
    expect(ids(false)).toEqual(expect.arrayContaining(["page:modules-settings", "page:integrations"]));
    expect(ids(false)).not.toContain("page:platforms");
    expect(ids(true)).toContain("page:platforms");
    expect(ids(true)).not.toContain("page:modules-settings");
    expect(ids(true)).not.toContain("page:integrations");
  });
});

test("making a new one follows the Alerts page the viewer has", () => {
  const made = (hasNewAlerts: boolean) =>
    navigationCommands(MENU, "external", true, [], false, hasNewAlerts).find(({ id }) => id === "create:workflow");
  expect(made(false)).toMatchObject({ title: "New workflow", action: { href: "/stream/workflows/new" } });
  expect(made(true)).toMatchObject({ title: "New alert", action: { href: "/stream/alert-builder" } });
});
