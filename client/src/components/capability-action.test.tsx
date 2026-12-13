import { describe, expect, test } from "bun:test";
import type { AccessStatus } from "@woofx3/api/action-access";
import { act, create } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { CapabilityActionView } from "./capability-action";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function show(status: AccessStatus | null) {
  let view!: ReturnType<typeof create>;
  act(() => {
    view = create(
      <Router hook={memoryLocation({ path: "/" }).hook}>
        <CapabilityActionView status={status}>
          {({ disabled, reason }) => (
            <button disabled={disabled} title={reason ?? undefined} type="button">
              Ban
            </button>
          )}
        </CapabilityActionView>
      </Router>
    );
  });
  return view.root;
}

describe("CapabilityActionView", () => {
  test.each([null, "not-allowed", "unsupported"] as const)("hides the control for %s", (status) => {
    expect(show(status).findAllByType("button")).toHaveLength(0);
  });

  test("enables the control when ready", () => {
    const button = show("ready").findByType("button");
    expect(button.props.disabled).toBe(false);
    expect(button.props.title).toBeUndefined();
  });

  test.each(["not-linked", "needs-reconnect"] as const)(
    "disables the control and links to connect for %s",
    (status) => {
      const root = show(status);
      expect(root.findByType("button").props.disabled).toBe(true);
      expect(root.findByType("a").props.href).toBe("/admin/integrations");
    }
  );

  test("disables the control with its reason and no link when the platform is unavailable", () => {
    const root = show("unavailable");
    expect(root.findByType("button").props.disabled).toBe(true);
    expect(root.findByType("button").props.title).toContain("not connected");
    expect(root.findAllByType("a")).toHaveLength(0);
  });
});
