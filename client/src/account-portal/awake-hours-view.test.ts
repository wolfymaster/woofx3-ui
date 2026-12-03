import { describe, expect, it } from "bun:test";
import type { AwakeHoursMeter } from "@convex/lib/awakeHours";
import { formatHours, percentUsed } from "./awake-hours-view";

const meter = (used: number, total: number | null): AwakeHoursMeter => ({
  periodEnd: "2026-12-31T00:00:00.000Z",
  usedSeconds: used,
  totalSeconds: total,
  packSeconds: 0,
  remainingSeconds: total === null ? null : Math.max(0, total - used),
  warning: "none",
});

describe("formatHours", () => {
  it.each([
    [0, "0 hours"],
    [3599, "0 hours"],
    [3600, "1 hour"],
    [7200 + 59, "2 hours"],
  ])("%p seconds is %p", (seconds, text) => {
    expect(formatHours(seconds)).toBe(text);
  });
});

describe("percentUsed", () => {
  it("is the share used, capped at 100", () => {
    expect(percentUsed(meter(50, 200))).toBe(25);
    expect(percentUsed(meter(300, 200))).toBe(100);
  });

  it("is full when there are no hours at all, and empty when unlimited", () => {
    expect(percentUsed(meter(0, 0))).toBe(100);
    expect(percentUsed(meter(999, null))).toBe(0);
  });
});
