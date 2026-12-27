import { describe, expect, test } from "bun:test";
import { act, create } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { AnalyticsSettings, InstanceId } from "@/engine/types";
import { type AnalyticsSettingsState, useAnalyticsSettings } from "./use-stream-recap";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const INSTANCE = "instance-1" as InstanceId;

async function render(initial: AnalyticsSettings | null, refusal?: Error) {
  let stored = initial;
  const read = async () => stored;
  const save = async (settings: AnalyticsSettings) => {
    if (refusal) {
      throw refusal;
    }
    stored = settings;
    return settings;
  };
  const gateway = {
    streamOps: { useAnalyticsSettingsRequest: () => read, useSetAnalyticsSettingsRequest: () => save },
  } as unknown as EngineGateway;
  let latest!: AnalyticsSettingsState;
  function Probe() {
    latest = useAnalyticsSettings();
    return null;
  }
  await act(async () => {
    create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={{ instanceId: INSTANCE, optimisticInstanceId: INSTANCE, isInstanceLoading: false }}>
          <Probe />
        </EngineScopeProvider>
      </EngineGatewayProvider>
    );
  });
  return () => latest;
}

describe("useAnalyticsSettings", () => {
  test("is null for an engine without the choice", async () => {
    const current = await render(null);
    expect(current().read.data).toBeNull();
  });

  test("shows what the engine stored after a save", async () => {
    const current = await render({ countFreeTrials: false });
    expect(current().read.data).toEqual({ countFreeTrials: false });
    await act(async () => {
      await current().save({ countFreeTrials: true });
    });
    expect(current().read.data).toEqual({ countFreeTrials: true });
  });

  test("a refused save rejects and leaves the setting as it was", async () => {
    const current = await render({ countFreeTrials: false }, new Error("Not allowed"));
    await act(async () => {
      await expect(current().save({ countFreeTrials: true })).rejects.toThrow("Not allowed");
    });
    expect(current().read.data).toEqual({ countFreeTrials: false });
  });
});
