import { expect, test } from "bun:test";
import { act, create } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { InstanceId, ModuleResourceInstance } from "@/engine/types";
import { useTimerControls } from "./use-timer-controls";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MODULE_NAME = "timer";

const catalogAction = (id: string) => ({
  id,
  canonicalRef: `${MODULE_NAME}:action:${id}`,
  functionCall: id,
  name: id,
  description: "",
  category: "",
  color: "",
  icon: "",
});
const catalog = { triggers: [], actions: ["timer.start", "timer.pause", "timer.add"].map(catalogAction) };

async function mountTimer(serverValue: unknown) {
  // stylegate:ignore ANY-TST-004 reason="the hook reads two gateway members; a full double of EngineGateway would bury them"
  const gateway = {
    workflows: { useCatalog: () => catalog },
    moduleResources: { useRunActionsRequest: () => async () => undefined },
  } as unknown as EngineGateway;
  const instanceId = "instance-1" as InstanceId;
  const scope = { instanceId, optimisticInstanceId: instanceId, isInstanceLoading: false };
  const instance = { canonicalId: "timer-1" } as ModuleResourceInstance;
  const settings = {};
  let latest: ReturnType<typeof useTimerControls> | undefined;
  function Probe({ value }: { value: unknown }) {
    latest = useTimerControls({ instance, moduleName: MODULE_NAME }, value, settings);
    return null;
  }
  const tree = (value: unknown) => (
    <EngineGatewayProvider gateway={gateway}>
      <EngineScopeProvider scope={scope}>
        <Probe value={value} />
      </EngineScopeProvider>
    </EngineGatewayProvider>
  );
  const controls = () => {
    if (!latest) {
      throw new Error("the probe did not render");
    }
    return latest;
  };

  let renderer: ReturnType<typeof create> | undefined;
  await act(async () => {
    renderer = create(tree(serverValue));
  });
  return {
    controls,
    press: (...args: Parameters<ReturnType<typeof useTimerControls>["run"]>) =>
      act(async () => {
        await controls().run(...args);
      }),
    engineSends: (value: unknown) => act(async () => renderer?.update(tree(value))),
    unmount: () => act(async () => renderer?.unmount()),
  };
}

test("a change made after the engine answered the last one also shows at once", async () => {
  const timer = await mountTimer({ running: false, remainingMs: 60_000 });

  await timer.press("timer.start");
  expect(timer.controls().state.running).toBe(true);

  await timer.engineSends({ running: true, endsAt: Date.now() + 60_000 });
  await timer.press("timer.pause");
  expect(timer.controls().state.running).toBe(false);

  await timer.unmount();
});

test("changes made before the engine answers add up, and its value replaces them", async () => {
  const timer = await mountTimer({ running: false, remainingMs: 60_000 });

  await timer.press("timer.add", 30);
  await timer.press("timer.add", 30);
  expect(timer.controls().state.remainingMs).toBe(120_000);

  await timer.engineSends({ running: false, remainingMs: 45_000 });
  expect(timer.controls().state.remainingMs).toBe(45_000);

  await timer.unmount();
});
