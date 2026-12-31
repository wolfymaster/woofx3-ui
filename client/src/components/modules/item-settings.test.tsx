import { describe, expect, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { ItemSettings } from "@/components/modules/item-settings";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { type MarketplaceMode, MarketplaceModeProvider } from "@/lib/marketplace-mode";
import type { SettingsHome } from "@/lib/settings-home";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const settings = [{ id: "a", label: "A", type: "text" }];
const row = (name: string, manifest: object, status = "installed") => ({
  name,
  moduleKey: `${name}:1:a`,
  status,
  manifest,
});
const installed = [
  row("Points", { category: "chat", taxonomy: ["chat.loyalty"], settings }),
  row("Jokes", { category: "chat" }),
  row("Timed", { category: "chat", taxonomy: ["chat.timers"], settings }),
  row("Discord", { category: "platform", settings }),
  row("Broken", { category: "chat", settings }, "failed"),
];

function shown(home: SettingsHome, newStore: boolean | undefined): string[] {
  const gateway = { modules: { useInstalled: () => installed } } as unknown as EngineGateway;
  const mode = { useNewStore: () => newStore } as unknown as MarketplaceMode;
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <EngineGatewayProvider gateway={gateway}>
        <MarketplaceModeProvider mode={mode}>
          <ItemSettings home={home} />
        </MarketplaceModeProvider>
      </EngineGatewayProvider>
    );
  });
  return tree.root.findAllByType("button").map((button) => button.props["data-testid"]);
}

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
