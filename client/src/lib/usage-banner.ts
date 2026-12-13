import type { AwakeHoursMeter } from "@convex/lib/awakeHours";

/** The shares of the awake hours at which a banner appears, each dismissable on its own. */
export const USAGE_LEVELS = [80, 90, 100] as const;
export type UsageLevel = (typeof USAGE_LEVELS)[number];

/**
 * The share of the hours used, rounded down to a whole percent so a banner never claims more than is true.
 * Null for unlimited hours.
 */
export function usedPercent(meter: Pick<AwakeHoursMeter, "usedSeconds" | "totalSeconds">): number | null {
  if (meter.totalSeconds === null) {
    return null;
  }
  if (meter.totalSeconds === 0) {
    return 100;
  }
  return Math.min(100, Math.floor((meter.usedSeconds * 100) / meter.totalSeconds));
}

/** The highest level the meter has reached; null below the first level and for unlimited hours. */
export function reachedLevel(meter: AwakeHoursMeter): UsageLevel | null {
  const percent = usedPercent(meter);
  if (percent === null) {
    return null;
  }
  // The plane's own "out" verdict counts even when rounding would leave a sliver.
  const effective = meter.warning === "out" ? 100 : percent;
  return [...USAGE_LEVELS].reverse().find((level) => effective >= level) ?? null;
}

/**
 * The levels a person has dismissed, per engine, for the billing period they were dismissed in. A new period
 * replaces the entry, so nothing outlives the hours it was about.
 */
export type UsageDismissals = Record<string, { periodEnd: string; levels: UsageLevel[] }>;

function dismissedLevels(dismissals: UsageDismissals, instanceId: string, periodEnd: string): UsageLevel[] {
  const entry = dismissals[instanceId];
  return entry?.periodEnd === periodEnd ? entry.levels : [];
}

export function dismissLevel(
  dismissals: UsageDismissals,
  instanceId: string,
  periodEnd: string,
  level: UsageLevel
): UsageDismissals {
  const levels = dismissedLevels(dismissals, instanceId, periodEnd);
  return { ...dismissals, [instanceId]: { periodEnd, levels: levels.includes(level) ? levels : [...levels, level] } };
}

/**
 * The level to show: the highest one reached, unless that very level was dismissed. A lower level never
 * stands in for a dismissed higher one.
 */
export function bannerLevel(
  meter: AwakeHoursMeter,
  instanceId: string,
  dismissals: UsageDismissals
): UsageLevel | null {
  const level = reachedLevel(meter);
  if (level === null || dismissedLevels(dismissals, instanceId, meter.periodEnd).includes(level)) {
    return null;
  }
  return level;
}

/** Narrows stored JSON to dismissals; anything malformed is dropped so a bad value never breaks the shell. */
export function parseDismissals(stored: unknown): UsageDismissals {
  if (typeof stored !== "object" || stored === null) {
    return {};
  }
  const parsed: UsageDismissals = {};
  for (const [instanceId, entry] of Object.entries(stored)) {
    if (typeof entry !== "object" || entry === null || !("periodEnd" in entry) || !("levels" in entry)) {
      continue;
    }
    const { periodEnd, levels } = entry;
    if (typeof periodEnd === "string" && Array.isArray(levels)) {
      parsed[instanceId] = {
        periodEnd,
        levels: levels.filter((level): level is UsageLevel => USAGE_LEVELS.some((known) => known === level)),
      };
    }
  }
  return parsed;
}

export interface MeteredEngine {
  instanceId: string;
  name: string;
  meter: AwakeHoursMeter;
}

/** The engine closest to its limit, the one an account-wide banner speaks about; null when none is metered. */
export function closestToLimit(engines: readonly MeteredEngine[]): MeteredEngine | null {
  let closest: MeteredEngine | null = null;
  let closestShare = -1;
  for (const engine of engines) {
    const share = usedPercent(engine.meter);
    if (share !== null && share > closestShare) {
      closest = engine;
      closestShare = share;
    }
  }
  return closest;
}
