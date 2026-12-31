import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { localMarketplaceMode } from "@/desktop/local-marketplace-mode";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, InstanceId, ManifestSettingField } from "@/engine/types";
import { type MarketplaceMode, MarketplaceModeProvider } from "@/lib/marketplace-mode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The files tab's code editor loads a worker only the browser build can resolve.
mock.module("@/components/modules/module-files", () => ({ ModuleFilesTab: () => null }));
// The real switch reads the DOM once it changes. bun's mock.module is process-wide, so it goes back in afterAll.
const realSwitch = { ...(await import("@/components/ui/switch")) };
mock.module("@/components/ui/switch", () => ({
  Switch: (props: object) => <button type="button" data-testid="switch" {...props} />,
}));
afterAll(() => {
  mock.module("@/components/ui/switch", () => realSwitch);
});
const { ModuleSettingsSections } = await import("@/components/modules/module-detail-panel");

const saved: Array<[string, string]> = [];
let refuse = false;
const stored = (key: string, value: string) => ({ id: key, moduleId: "m", key, value, valueType: "string" });
const read = async () => [stored("announce", "false")];
const write = async (_moduleId: string, key: string, value: string) => {
  if (refuse) {
    throw new Error("The engine said no.");
  }
  saved.push([key, value]);
  return stored(key, value);
};

const modules: Pick<EngineGateway["modules"], "useSettingsRequest" | "useUpdateSettingRequest"> = {
  useSettingsRequest: () => read,
  useUpdateSettingRequest: () => write,
};
const gateway = { modules } as EngineGateway;

const instanceId = "i1" as InstanceId;
const scope: EngineScope = { instanceId, optimisticInstanceId: instanceId, isInstanceLoading: false };

const field = { id: "announce", label: "Announce", description: "", type: "toggle", required: false };

// A saved setting clears its "Saved" note on a timer, which must not redraw the form during a later file's tests.
let mounted: ReactTestRenderer[] = [];
afterEach(() => {
  act(() => {
    for (const tree of mounted) {
      tree.unmount();
    }
  });
  mounted = [];
});

async function open(newStore: boolean, settings: ManifestSettingField[] = [field]): Promise<ReactTestRenderer> {
  const mode: MarketplaceMode = {
    ...localMarketplaceMode,
    useNewStore: () => newStore,
    ModuleSettingsExtras: null,
    useSettingSources: () => ({ sources: new Map(), revision: null, returnToCompanion: async () => {} }),
  };
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={scope}>
          <MarketplaceModeProvider mode={mode}>
            <ModuleSettingsSections moduleId="m" manifestSettings={settings} />
          </MarketplaceModeProvider>
        </EngineScopeProvider>
      </EngineGatewayProvider>
    );
  });
  mounted.push(tree);
  return tree;
}

const toggle = (tree: ReactTestRenderer) =>
  tree.root.find((node) => node.type === "button" && node.props["data-testid"] === "switch");

describe("an on/off setting", () => {
  beforeEach(() => {
    saved.length = 0;
    refuse = false;
  });

  test("is a switch in the new store and saves the words modules read", async () => {
    const tree = await open(true);
    expect(toggle(tree).props.checked).toBe(false);
    await act(async () => toggle(tree).props.onCheckedChange(!toggle(tree).props.checked));
    await act(async () => toggle(tree).props.onCheckedChange(!toggle(tree).props.checked));
    expect(saved).toEqual([
      ["announce", "true"],
      ["announce", "false"],
    ]);
  });

  test("goes back and says why when it could not be saved", async () => {
    refuse = true;
    const tree = await open(true);
    await act(async () => toggle(tree).props.onCheckedChange(!toggle(tree).props.checked));
    expect(toggle(tree).props.checked).toBe(false);
    expect(JSON.stringify(tree.toJSON())).toContain("The engine said no.");
  });

  test("stays the text box it is in today's store", async () => {
    const tree = await open(false);
    expect(tree.root.findAll((node) => node.props["data-testid"] === "switch")).toEqual([]);
    expect(tree.root.find((node) => node.type === "input").props.value).toBe("false");
  });
});

test("nothing to set is said only in today's store", async () => {
  expect(JSON.stringify((await open(false, [])).toJSON())).toContain("No Settings Found");
  expect(JSON.stringify((await open(true, [])).toJSON())).not.toContain("No Settings Found");
});
