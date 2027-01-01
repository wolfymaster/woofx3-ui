import { describe, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ItemSettings, useSharedWidgetSettings } from "@/components/modules/item-settings";
import { localMarketplaceMode } from "@/desktop/local-marketplace-mode";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import type { InstalledModule, ModuleId } from "@/engine/types";
import { type MarketplaceMode, MarketplaceModeProvider } from "@/lib/marketplace-mode";
import type { SettingsHome } from "@/lib/settings-home";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const settings = [{ id: "a", label: "A", type: "text" }];
const row = (
  name: string,
  manifest: Record<string, unknown>,
  status: InstalledModule["status"] = "installed"
): InstalledModule => ({
  id: name as ModuleId,
  name,
  description: "",
  version: "1",
  tags: [],
  moduleKey: `${name}:1:a`,
  status,
  provenance: null,
  manifest,
});
const installed = [
  row("Points", { category: "chat", taxonomy: ["chat.loyalty"], settings }),
  row("Jokes", { category: "chat" }),
  row("Timed", { category: "chat", taxonomy: ["chat.timers"], settings }),
  row("Discord", { category: "platform", settings }),
  row("Board", { category: "overlay", widgets: [{ id: "board" }], settings }),
  row("Broken", { category: "chat", settings }, "failed"),
];

function render(newStore: boolean | undefined, ui: ReactNode): ReactTestRenderer {
  const modules: Pick<EngineGateway["modules"], "useInstalled"> = { useInstalled: () => installed };
  const gateway = { modules } as EngineGateway;
  const mode: MarketplaceMode = { ...localMarketplaceMode, useNewStore: () => newStore };
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <EngineGatewayProvider gateway={gateway}>
        <MarketplaceModeProvider mode={mode}>{ui}</MarketplaceModeProvider>
      </EngineGatewayProvider>
    );
  });
  return tree;
}

function shown(home: SettingsHome, newStore: boolean | undefined): string[] {
  const buttons = render(newStore, <ItemSettings home={home} />).root.findAllByType("button");
  return buttons.map((button) => button.props["data-testid"]);
}

function Shared({ widget }: { widget: string | undefined }) {
  return useSharedWidgetSettings(widget) === null ? "none" : "shared";
}
const shared = (widget: string | undefined, newStore = true) => render(newStore, <Shared widget={widget} />).toJSON();

describe("ItemSettings", () => {
  test("offers the installed items that belong on the page and have settings", () => {
    expect(shown("commands", true)).toEqual(["button-item-settings-Points"]);
    expect(shown("schedules", true)).toEqual(["button-item-settings-Timed"]);
  });

  test("adds nothing to today's pages, or while the flag loads", () => {
    expect(shown("commands", false)).toEqual([]);
    expect(shown("commands", undefined)).toEqual([]);
  });
});

describe("useSharedWidgetSettings", () => {
  test.each([
    ["a widget whose module has settings", "Board:widget:board", "shared"],
    ["a widget whose module keeps them on Platforms", "Discord:widget:feed", "none"],
    ["a module whose name only starts the same", "Boards:widget:board", "none"],
    ["no selection", undefined, "none"],
  ])("%s", (_name, widget, expected) => {
    expect(shared(widget)).toBe(expected);
  });

  test("adds nothing to today's editor", () => {
    expect(shared("Board:widget:board", false)).toBe("none");
  });
});
