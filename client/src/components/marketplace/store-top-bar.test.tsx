import { expect, test } from "bun:test";
import { act, create } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { StoreTopBar } from "@/components/marketplace/store-top-bar";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const installed = (id: string) => ({
  id,
  name: id,
  version: "1.0.0",
  status: "installed",
  provenance: "marketplace",
  moduleKey: `${id}:1.0.0:abc`,
  marketplaceListingId: id,
});

test("the Library link counts the updates, and asks about each item once however often the bar is shown", async () => {
  const asked: string[] = [];
  const modules = [installed("bar-old"), installed("bar-current")];
  const detail = async (id: string) => {
    asked.push(id);
    return { latestVersion: id === "bar-old" ? "1.1.0" : "1.0.0" };
  };
  const gateway = {
    modules: { useInstalled: () => modules, useDetailRequest: () => detail },
  } as unknown as EngineGateway;
  const show = async () => {
    const page = await act(async () =>
      create(
        <EngineGatewayProvider gateway={gateway}>
          <Router hook={memoryLocation({ path: "/marketplace" }).hook}>
            <StoreTopBar />
          </Router>
        </EngineGatewayProvider>
      )
    );
    const badge = page.root.findAll((node) => node.type === "div" && node.props["data-testid"] === "badge-updates");
    const count = badge[0]?.children[0];
    act(() => page.unmount());
    return count;
  };
  expect(await show()).toBe("1");
  expect(await show()).toBe("1");
  expect(asked).toEqual(["bar-old", "bar-current"]);
});

test("a check that failed is asked again the next time the bar opens, and not before", async () => {
  let asked = 0;
  const modules = [installed("bar-down")];
  const detail = async () => {
    asked += 1;
    if (asked === 1) {
      throw new Error("unreachable");
    }
    return { latestVersion: "1.1.0" };
  };
  const gateway = {
    modules: { useInstalled: () => modules, useDetailRequest: () => detail },
  } as unknown as EngineGateway;
  const open = () =>
    act(async () =>
      create(
        <EngineGatewayProvider gateway={gateway}>
          <Router hook={memoryLocation({ path: "/marketplace" }).hook}>
            <StoreTopBar />
          </Router>
        </EngineGatewayProvider>
      )
    );
  const first = await open();
  expect(asked).toBe(1);
  act(() => first.unmount());
  const second = await open();
  expect(asked).toBe(2);
  expect(second.root.findAllByProps({ "data-testid": "badge-updates" })).not.toEqual([]);
  act(() => second.unmount());
});
