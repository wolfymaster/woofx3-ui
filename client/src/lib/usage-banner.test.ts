import { describe, expect, it } from "bun:test";
import type { AwakeHoursMeter } from "@convex/lib/awakeHours";
import {
  bannerLevel,
  closestToLimit,
  dismissLevel,
  parseDismissals,
  reachedLevel,
  type UsageDismissals,
  usedPercent,
} from "./usage-banner";

const TOTAL = 150 * 3600;
const PERIOD = "2026-12-31T00:00:00.000Z";

function meter(share: number, overrides: Partial<AwakeHoursMeter> = {}): AwakeHoursMeter {
  const usedSeconds = Math.round(TOTAL * share);
  return {
    periodEnd: PERIOD,
    usedSeconds,
    totalSeconds: TOTAL,
    packSeconds: 0,
    remainingSeconds: Math.max(0, TOTAL - usedSeconds),
    warning: "none",
    ...overrides,
  };
}

describe("usedPercent", () => {
  it.each([
    [0.799, 79],
    [0.8, 80],
    [0.88, 88],
    [0.899, 89],
    [0.9, 90],
    [0.999, 99],
    [1, 100],
    [1.4, 100],
  ])("share %p is %p percent", (share, percent) => {
    expect(usedPercent(meter(share))).toBe(percent);
  });

  it("is null for unlimited hours and 100 for a zero total", () => {
    expect(usedPercent(meter(0.5, { totalSeconds: null, remainingSeconds: null }))).toBeNull();
    expect(usedPercent(meter(0, { totalSeconds: 0, remainingSeconds: 0 }))).toBe(100);
  });
});

describe("reachedLevel", () => {
  it.each([
    [0.79, null],
    [0.799, null],
    [0.8, 80],
    [0.88, 80],
    [0.899, 80],
    [0.9, 90],
    [0.99, 90],
    [0.999, 90],
    [1, 100],
    [1.3, 100],
  ])("share %p reaches %p", (share, level) => {
    expect(reachedLevel(meter(share))).toBe(level);
  });

  it("is none without a limit", () => {
    expect(reachedLevel(meter(0.99, { totalSeconds: null, remainingSeconds: null }))).toBeNull();
  });

  it("counts the plane's out verdict as 100", () => {
    expect(reachedLevel(meter(0.999, { warning: "out" }))).toBe(100);
  });

  it("drops a level when packs raise the total", () => {
    const used = TOTAL * 0.95;
    const withPack = meter(0, { usedSeconds: used, totalSeconds: TOTAL + 20 * 3600, packSeconds: 20 * 3600 });
    expect(reachedLevel(meter(0.95))).toBe(90);
    expect(reachedLevel(withPack)).toBe(80);
  });
});

describe("bannerLevel with dismissals", () => {
  const none: UsageDismissals = {};

  it("shows the reached level when nothing is dismissed", () => {
    expect(bannerLevel(meter(0.88), "a", none)).toBe(80);
  });

  it("hides a dismissed level and shows the next one when it is reached", () => {
    const dismissed80 = dismissLevel(none, "a", PERIOD, 80);
    expect(bannerLevel(meter(0.88), "a", dismissed80)).toBeNull();
    expect(bannerLevel(meter(0.9), "a", dismissed80)).toBe(90);
    const dismissed90 = dismissLevel(dismissed80, "a", PERIOD, 90);
    expect(bannerLevel(meter(0.95), "a", dismissed90)).toBeNull();
    expect(bannerLevel(meter(1), "a", dismissed90)).toBe(100);
  });

  it("does not let a lower undismissed level stand in for a dismissed higher one", () => {
    const dismissed90 = dismissLevel(none, "a", PERIOD, 90);
    expect(bannerLevel(meter(0.95), "a", dismissed90)).toBeNull();
  });

  it("keeps dismissals per engine", () => {
    const dismissed = dismissLevel(none, "a", PERIOD, 80);
    expect(bannerLevel(meter(0.88), "b", dismissed)).toBe(80);
  });

  it("forgets dismissals when the billing period changes", () => {
    const dismissed = dismissLevel(none, "a", PERIOD, 80);
    const next = meter(0.88, { periodEnd: "2027-01-31T00:00:00.000Z" });
    expect(bannerLevel(next, "a", dismissed)).toBe(80);
    expect(dismissLevel(dismissed, "a", next.periodEnd, 90).a).toEqual({ periodEnd: next.periodEnd, levels: [90] });
  });

  it("dismissing twice records the level once", () => {
    const twice = dismissLevel(dismissLevel(none, "a", PERIOD, 80), "a", PERIOD, 80);
    expect(twice.a?.levels).toEqual([80]);
  });
});

describe("parseDismissals", () => {
  it.each([
    [null, {}],
    ["x", {}],
    [{ a: 3 }, {}],
    [{ a: { periodEnd: PERIOD, levels: [80, 70, "90"] } }, { a: { periodEnd: PERIOD, levels: [80] } }],
    [{ a: { periodEnd: 1, levels: [80] } }, {}],
  ])("reads %p", (stored, expected) => {
    expect(parseDismissals(stored)).toEqual(expected);
  });
});

describe("closestToLimit", () => {
  it("names the engine with the highest share and ignores unlimited ones", () => {
    const unlimited = meter(0.99, { totalSeconds: null, remainingSeconds: null });
    const engines = [
      { instanceId: "a", name: "A", meter: meter(0.82) },
      { instanceId: "b", name: "B", meter: meter(0.93) },
      { instanceId: "c", name: "C", meter: unlimited },
    ];
    expect(closestToLimit(engines)?.instanceId).toBe("b");
    expect(closestToLimit([{ instanceId: "c", name: "C", meter: unlimited }])).toBeNull();
    expect(closestToLimit([])).toBeNull();
  });
});
