import type { AwakeHoursMeter, HoursWarning } from "@convex/lib/awakeHours";

const SECONDS_PER_HOUR = 3600;

/** Hours in the pack the plane sells; its price and size are the plane's, this is only the button's wording. */
export const PACK_HOURS = 50;

/** Whole hours, rounded down, so "3 hours left" never promises time that is not there. */
export function formatHours(seconds: number): string {
  const hours = Math.floor(seconds / SECONDS_PER_HOUR);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** How much of the hours are used, 0 to 100; unlimited hours never fill. */
export function percentUsed(meter: AwakeHoursMeter): number {
  if (meter.totalSeconds === null) {
    return 0;
  }
  if (meter.totalSeconds === 0) {
    return 100;
  }
  return Math.min(100, (meter.usedSeconds / meter.totalSeconds) * 100);
}

export const WARNING_TEXT: Record<Exclude<HoursWarning, "none">, string> = {
  nearly_out: "You've used most of your hours this month. Your engine goes to sleep when they run out.",
  out: "You're out of hours, so your engine is asleep until your hours reset or you add more.",
};
