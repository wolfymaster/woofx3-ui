import { describe, expect, mock, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import type { AwakeHoursMeter } from "@convex/lib/awakeHours";
import { act, create, type ReactTestInstance } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import type { UsageLevel } from "@/lib/usage-banner";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const convexReact = await import("convex/react");
mock.module("convex/react", () => ({
  ...convexReact,
  useAction: () => async () => null,
  useQuery: () => undefined,
}));
const { UsageBannerView } = await import("./usage-banner");

const meter = (used: number): AwakeHoursMeter => ({
  periodEnd: "2026-12-31T12:00:00.000Z",
  usedSeconds: used * 3600,
  totalSeconds: 150 * 3600,
  packSeconds: 0,
  remainingSeconds: Math.max(0, 150 - used) * 3600,
  warning: used >= 150 ? "out" : "none",
});

async function render(level: UsageLevel, hours: number, onDismiss: () => void = () => undefined, engineName?: string) {
  let renderer: ReturnType<typeof create> | undefined;
  await act(async () => {
    renderer = create(
      <Router hook={memoryLocation({ path: "/" }).hook}>
        <UsageBannerView
          level={level}
          meter={meter(hours)}
          instanceId={"instance-1" as Id<"instances">}
          engineName={engineName}
          onDismiss={onDismiss}
        />
      </Router>
    );
  });
  if (renderer === undefined) {
    throw new Error("render: the renderer was not created");
  }
  return renderer;
}

function textOf(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(textOf).join("");
}

function byTestId(renderer: ReturnType<typeof create>, id: string) {
  return renderer.root.findAll((node) => node.props["data-testid"] === id && typeof node.type === "string");
}

describe("UsageBannerView", () => {
  test.each([
    [80, 120, "80%", "30 h left"],
    [80, 132, "88%", "18 h left"],
    [90, 135, "90%", "15 h left"],
    [100, 150, "out of awake hours", "December 31"],
  ] as const)("level %p at %p hours says %p and %p", async (level, hours, first, second) => {
    const renderer = await render(level, hours);
    expect(byTestId(renderer, `banner-usage-${level}`).length).toBe(1);
    const message = textOf(byTestId(renderer, "text-usage-banner")[0] as ReactTestInstance);
    expect(message).toContain(first);
    expect(message).toContain(second);
    expect(byTestId(renderer, "button-usage-buy-hours").length).toBeGreaterThan(0);
    expect(byTestId(renderer, "button-usage-change-plan").length).toBeGreaterThan(0);
  });

  test("never says 0 while time remains, and does not round a pack's hours down", async () => {
    for (const [remaining, expected] of [
      [642, "10 min left"],
      [179_943, "49 h 59 min left"],
    ] as const) {
      let renderer: ReturnType<typeof create> | undefined;
      await act(async () => {
        renderer = create(
          <Router hook={memoryLocation({ path: "/" }).hook}>
            <UsageBannerView
              level={90}
              meter={{ ...meter(0), remainingSeconds: remaining }}
              instanceId={"instance-1" as Id<"instances">}
              onDismiss={() => undefined}
            />
          </Router>
        );
      });
      if (renderer === undefined) {
        throw new Error("render: the renderer was not created");
      }
      expect(textOf(byTestId(renderer, "text-usage-banner")[0] as ReactTestInstance)).toContain(expected);
    }
  });

  test("names the engine when an account has several", async () => {
    const renderer = await render(90, 140, () => undefined, "Studio");
    expect(textOf(byTestId(renderer, "text-usage-banner")[0] as ReactTestInstance)).toContain("Studio");
  });

  test("dismissing reports the click", async () => {
    let dismissed = 0;
    const renderer = await render(80, 125, () => {
      dismissed += 1;
    });
    const button = byTestId(renderer, "button-usage-dismiss")[0] as ReactTestInstance;
    await act(async () => {
      button.props.onClick();
    });
    expect(dismissed).toBe(1);
  });
});
