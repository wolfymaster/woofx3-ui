import { v } from "convex/values";
import type { Entitlements } from "./entitlements";
import type { components } from "./maintenance/schema.generated";

/**
 * Awake hours are the sleeping tier's meter: maintenance counts the time an
 * account's engines spend awake and enforces the cut-off. This file only
 * shapes what the dashboard shows, and resolves the hours an engine is
 * entitled to.
 */

/** Warn the owner once this share of the hours is used up. */
export const HOURS_WARNING_SHARE = 0.8;

const SECONDS_PER_HOUR = 3600;

/** The fields of maintenance's awake-hours read that the dashboard uses. */
export type MaintenanceAwakeHours = Pick<
  components["schemas"]["EngineAwakeHours"],
  "periodEnd" | "includedSeconds" | "usedSeconds" | "packSeconds" | "exhausted"
>;

export type HoursWarning = "none" | "nearly_out" | "out";

export interface AwakeHoursMeter {
  periodEnd: string;
  usedSeconds: number;
  /** Included hours plus packs; null is unlimited. */
  totalSeconds: number | null;
  packSeconds: number;
  remainingSeconds: number | null;
  warning: HoursWarning;
}

/**
 * An operator's hours for one engine, which win over the plan's. Absent
 * inherits; null is unlimited.
 */
export type AwakeHoursOverride = number | null | undefined;

export const awakeHoursOverrideValidator = v.union(v.number(), v.null());

/** Whether a value is hours an operator could mean: a whole number of at least 0, or null for unlimited. */
export function isHoursLimit(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

/**
 * The included hours that apply to one engine: its override, else the
 * account's `sleeping.awakeHours` entitlement. Undefined means neither is set
 * and maintenance's own allowance for the tier stands.
 */
export function entitledHours(entitlements: Entitlements, override: AwakeHoursOverride): number | null | undefined {
  if (override !== undefined) {
    return override;
  }
  return entitlements.limits["sleeping.awakeHours"] ?? undefined;
}

export function awakeHoursMeter(reading: MaintenanceAwakeHours, entitled: number | null | undefined): AwakeHoursMeter {
  const included =
    entitled === undefined ? reading.includedSeconds : entitled === null ? null : entitled * SECONDS_PER_HOUR;
  const totalSeconds = included === null ? null : included + reading.packSeconds;
  const remainingSeconds = totalSeconds === null ? null : Math.max(0, totalSeconds - reading.usedSeconds);
  return {
    periodEnd: reading.periodEnd,
    usedSeconds: reading.usedSeconds,
    totalSeconds,
    packSeconds: reading.packSeconds,
    remainingSeconds,
    warning: warningFor(reading, totalSeconds),
  };
}

function warningFor(reading: MaintenanceAwakeHours, totalSeconds: number | null): HoursWarning {
  if (totalSeconds === null) {
    return "none";
  }
  if (reading.exhausted || reading.usedSeconds >= totalSeconds) {
    return "out";
  }
  return reading.usedSeconds >= totalSeconds * HOURS_WARNING_SHARE ? "nearly_out" : "none";
}
