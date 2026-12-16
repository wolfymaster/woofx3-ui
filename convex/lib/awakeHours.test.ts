import { describe, expect, it } from "bun:test";
import { awakeHoursMeter, entitledHours, isHoursLimit, type MaintenanceAwakeHours } from "./awakeHours";
import { ENTITLEMENT_CATALOG, resolveEntitlements } from "./entitlements";

const HOUR = 3600;

function reading(overrides: Partial<MaintenanceAwakeHours> = {}): MaintenanceAwakeHours {
  return {
    periodEnd: "2026-12-31T00:00:00.000Z",
    includedSeconds: 150 * HOUR,
    usedSeconds: 0,
    packSeconds: 0,
    exhausted: false,
    ...overrides,
  };
}

describe("awakeHoursMeter", () => {
  it.each([
    { name: "fresh month", used: 0, warning: "none", remaining: 150 * HOUR },
    { name: "just under 80%", used: 119 * HOUR, warning: "none", remaining: 31 * HOUR },
    { name: "at 80%", used: 120 * HOUR, warning: "nearly_out", remaining: 30 * HOUR },
    { name: "all spent", used: 150 * HOUR, warning: "out", remaining: 0 },
  ])("$name", ({ used, warning, remaining }) => {
    const meter = awakeHoursMeter(reading({ usedSeconds: used, exhausted: used >= 150 * HOUR }), undefined);
    expect({ warning: meter.warning, remaining: meter.remainingSeconds }).toEqual({ warning, remaining });
  });

  it("counts packs towards the total, so a pack lifts the warning", () => {
    const meter = awakeHoursMeter(reading({ usedSeconds: 150 * HOUR, packSeconds: 50 * HOUR }), undefined);
    expect(meter.totalSeconds).toBe(200 * HOUR);
    expect(meter.remainingSeconds).toBe(50 * HOUR);
    expect(meter.warning).toBe("none");
  });

  it("takes entitled hours over maintenance's allowance", () => {
    const meter = awakeHoursMeter(reading({ usedSeconds: 160 * HOUR }), 300);
    expect(meter.totalSeconds).toBe(300 * HOUR);
    expect(meter.warning).toBe("none");
  });

  it("never warns for unlimited hours", () => {
    const meter = awakeHoursMeter(reading({ usedSeconds: 999 * HOUR }), null);
    expect(meter).toMatchObject({ totalSeconds: null, remainingSeconds: null, warning: "none" });
  });

  it("trusts maintenance when it says the hours are out", () => {
    expect(awakeHoursMeter(reading({ usedSeconds: 10 * HOUR, exhausted: true }), undefined).warning).toBe("out");
  });
});

describe("entitledHours", () => {
  const entitlements = (plan: number | null) =>
    resolveEntitlements(
      { key: "basic", name: "Basic", features: [], limits: [{ key: "sleeping.awakeHours", value: plan }] },
      null,
      ENTITLEMENT_CATALOG
    );

  it("is unset when neither the engine nor the plan sets hours", () => {
    expect(entitledHours(resolveEntitlements(null, null), undefined)).toBeUndefined();
  });

  it("uses the plan's hours, and the engine's override over them", () => {
    expect(entitledHours(entitlements(150), undefined)).toBe(150);
    expect(entitledHours(entitlements(150), 300)).toBe(300);
    expect(entitledHours(entitlements(150), null)).toBeNull();
  });
});

describe("isHoursLimit", () => {
  it.each([
    [0, true],
    [150, true],
    [null, true],
    [-1, false],
    [1.5, false],
    ["150", false],
    [undefined, false],
  ])("%p is %p", (value, expected) => {
    expect(isHoursLimit(value)).toBe(expected);
  });
});

describe("a pack on top of the allowance", () => {
  it("leaves allowance plus pack minus used, exactly", () => {
    const meter = awakeHoursMeter(
      {
        periodEnd: "2026-12-31T00:00:00.000Z",
        includedSeconds: 3600,
        usedSeconds: 3657,
        packSeconds: 180_000,
        exhausted: false,
      },
      1
    );
    expect(meter.remainingSeconds).toBe(179_943);
  });
});
