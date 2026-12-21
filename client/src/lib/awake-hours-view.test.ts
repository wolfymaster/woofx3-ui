import { describe, expect, it } from "bun:test";
import type { AwakeHoursMeter } from "@convex/lib/awakeHours";
import { ConvexError } from "convex/values";
import {
  formatHours,
  formatTimeLeft,
  formatTimeUsed,
  isHoursExhausted,
  isPowerChanging,
  isSubscriptionRequired,
  pendingIdleSleep,
  percentUsed,
  powerRequest,
} from "./awake-hours-view";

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

describe("formatTimeLeft", () => {
  it.each([
    [0, "0 min"],
    [1, "less than 1 min"],
    [59, "less than 1 min"],
    [60, "1 min"],
    [2700, "45 min"],
    [3600, "1 h"],
    [9900, "2 h 45 min"],
    [149.98 * 3600, "149 h 58 min"],
  ])("%p seconds is %p", (seconds, text) => {
    expect(formatTimeLeft(seconds)).toBe(text);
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

describe("power states", () => {
  it.each([
    ["asleep", "awake"],
    ["awake", "asleep"],
    ["waking", null],
    ["sleeping", null],
  ] as const)("a %p engine can be asked to become %p", (state, wanted) => {
    expect(powerRequest(state)).toBe(wanted);
  });

  it("only waking and going to sleep are in transit", () => {
    expect(["awake", "asleep", "waking", "sleeping"].filter((s) => isPowerChanging(s as never))).toEqual([
      "waking",
      "sleeping",
    ]);
  });
});

describe("isSubscriptionRequired", () => {
  it.each([
    [new ConvexError({ code: "subscription_required", message: "x" }), true],
    [new ConvexError({ code: "hours_exhausted", message: "x" }), false],
    [new ConvexError("plain"), false],
    [new Error("boom"), false],
  ])("%#", (error, expected) => {
    expect(isSubscriptionRequired(error)).toBe(expected);
  });
});

describe("formatTimeUsed", () => {
  it.each([
    [0, "0 min used"],
    [30, "less than 1 min used"],
    [4140, "1 h 9 min used"],
    [149 * 3600 + 59 * 60 + 59, "149 h 59 min used"],
  ])("%p seconds is %p", (seconds, text) => {
    expect(formatTimeUsed(seconds)).toBe(text);
  });
});

describe("isHoursExhausted", () => {
  it("is true for a wake refused for want of hours only", () => {
    expect(isHoursExhausted(new ConvexError({ code: "hours_exhausted" }))).toBe(true);
    expect(isHoursExhausted(new ConvexError({ code: "subscription_required" }))).toBe(false);
    expect(isHoursExhausted(new Error("hours_exhausted"))).toBe(false);
  });
});

describe("pendingIdleSleep", () => {
  it.each([
    ["awake", "2026-12-21T20:00:00.000Z", "2026-12-21T20:00:00.000Z"],
    ["awake", null, null],
    ["awake", undefined, null],
    ["asleep", "2026-12-21T20:00:00.000Z", null],
    ["waking", "2026-12-21T20:00:00.000Z", null],
  ] as const)("%p with deadline %p offers %p", (powerState, idleSleepAt, offered) => {
    expect(pendingIdleSleep({ powerState, idleSleepAt })).toBe(offered);
  });
});
