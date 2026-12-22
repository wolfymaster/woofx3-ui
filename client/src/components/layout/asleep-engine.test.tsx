import { describe, expect, mock, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import { act, create } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const convexReact = await import("convex/react");
mock.module("convex/react", () => ({
  ...convexReact,
  useAction: () => async () => null,
  useQuery: () => undefined,
}));
const { AsleepEngine } = await import("@/components/layout/asleep-engine");

type Props = Parameters<typeof AsleepEngine>[0];

async function render(props: Partial<Props>) {
  const onWake = props.onWake ?? mock(() => {});
  let renderer: ReturnType<typeof create> | undefined;
  await act(async () => {
    renderer = create(
      <Router hook={memoryLocation({ path: "/" }).hook}>
        <AsleepEngine powerState="asleep" changing={false} subscriptionRequired={false} {...props} onWake={onWake} />
      </Router>
    );
  });
  return { json: JSON.stringify(renderer?.toJSON()), root: renderer?.root, onWake };
}

describe("AsleepEngine", () => {
  test("an asleep engine says so and offers a wake button that wakes it", async () => {
    const { json, root, onWake } = await render({});
    expect(json).toContain("Your woofx3 is asleep");
    await act(async () => {
      root?.findByProps({ "data-testid": "button-wake-engine-screen" }).props.onClick();
    });
    expect(onWake).toHaveBeenCalledTimes(1);
  });

  test("a waking engine shows progress and no wake button", async () => {
    const { json } = await render({ powerState: "waking" });
    expect(json).toContain("waking up");
    expect(json).toContain("up to a minute");
    expect(json).not.toContain("button-wake-engine-screen");
  });

  test("a refused wake for want of a subscription offers the plans", async () => {
    const { json } = await render({ subscriptionRequired: true });
    expect(json).toContain("needs a subscription to wake");
    expect(json).toContain("/account/organization/plans");
  });

  test("out of hours offers more hours and the plans instead of a wake button", async () => {
    const { json } = await render({
      outOfHours: { periodEnd: "2026-12-31T12:00:00.000Z", instanceId: "inst1" as Id<"instances"> },
    });
    expect(json).toContain("out of awake hours");
    expect(json).toContain("button-asleep-buy-hours");
    expect(json).toContain("/account/organization/plans");
    expect(json).not.toContain("button-wake-engine-screen");
  });
});
