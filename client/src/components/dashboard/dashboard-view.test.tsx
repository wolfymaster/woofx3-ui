import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { DashboardPanel } from "@shared/dashboard-layout";
import { Radio } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { InstanceId } from "@/engine/types";
import { type DashboardCatalog, DashboardCatalogProvider, noPinnedRailItem } from "@/lib/dashboard-widgets/catalog";
import { $commandBarHidden, $openPanelId } from "@/lib/stores";
import { DashboardView } from "./dashboard-view";

const SCOPE = {
  instanceId: "instance-1" as InstanceId,
  optimisticInstanceId: "instance-1" as InstanceId,
  isInstanceLoading: false,
};

const catalog: DashboardCatalog = {
  widgets: [
    {
      type: "stream-status",
      label: "Stream Status",
      description: "",
      icon: Radio,
      category: "stream",
      component: () => <span>live</span>,
    },
  ],
  usePinnedRailItem: noPinnedRailItem,
  Notice: null,
};

function panel(id: string): DashboardPanel {
  return { id, name: id, layoutId: "single", widgets: [] };
}

/** A gateway holding `panels`, whose every other read is still loading. */
function gatewayWith(panels: DashboardPanel[]): EngineGateway {
  const loading = new Proxy({}, { get: () => () => undefined });
  const dashboard = { usePanels: () => panels, useRailWidgets: () => [] };
  return new Proxy(
    {},
    {
      get: (_target, namespace) =>
        namespace === "dashboard"
          ? new Proxy(dashboard, { get: (known, name) => Reflect.get(known, name) ?? (() => undefined) })
          : loading,
    }
  ) as EngineGateway;
}

/**
 * Each mounted panel, and whether it is the one in sight. Rendered to a string
 * because the tab strip's tooltips reach for a document once mounted.
 */
function mounted(...ids: string[]): boolean[] {
  const html = renderToStaticMarkup(
    <TooltipProvider>
      <EngineScopeProvider scope={SCOPE}>
        <EngineGatewayProvider gateway={gatewayWith(ids.map(panel))}>
          <DashboardCatalogProvider catalog={catalog}>
            <DashboardView tabsOnTop />
          </DashboardCatalogProvider>
        </EngineGatewayProvider>
      </EngineScopeProvider>
    </TooltipProvider>
  );
  return [...html.matchAll(/class="(absolute inset-0[^"]*)"/g)].map(([, names]) => !names.includes("invisible"));
}

const commandBarHidden = $commandBarHidden.get();

beforeEach(() => {
  $commandBarHidden.set(true);
  $openPanelId.set(null);
});

afterEach(() => {
  $commandBarHidden.set(commandBarHidden);
  $openPanelId.set(null);
});

describe("DashboardView with its tabs on top", () => {
  test("opens on the first panel, with only its neighbour kept beside it", () => {
    expect(mounted("one", "two", "three")).toEqual([true, false]);
  });

  test("reopens on the panel it was left on", () => {
    $openPanelId.set("three");
    expect(mounted("one", "two", "three")).toEqual([false, true]);
  });

  test("falls back to the first panel when the one left open is gone", () => {
    $openPanelId.set("three");
    expect(mounted("one", "two")).toEqual([true, false]);
  });
});
