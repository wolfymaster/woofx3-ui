import type { AwakeHoursMeter, HoursWarning } from "@convex/lib/awakeHours";
import type { MaintenancePowerState } from "@convex/lib/maintenanceClient";
import { ConvexError } from "convex/values";

const SECONDS_PER_HOUR = 3600;

/** Hours in the pack the plane sells; its price and size are the plane's, this is only the button's wording. */
export const PACK_HOURS = 50;

/** Whole hours, rounded down, so "3 hours left" never promises time that is not there. */
export function formatHours(seconds: number): string {
  const hours = Math.floor(seconds / SECONDS_PER_HOUR);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

const SECONDS_PER_MINUTE = 60;

/**
 * Time that is left, in hours and minutes (minutes only under an hour). Rounds the remaining
 * time down to the minute so it never promises more than is there, and never says zero while
 * any is left.
 */
export function formatTimeLeft(seconds: number): string {
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  if (minutes === 0) {
    return seconds > 0 ? "less than 1 min" : "0 min";
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** The time used, worded like the time left (rounded down to the minute), so "0 hours used" never shows at 99%. */
export function formatTimeUsed(seconds: number): string {
  return `${formatTimeLeft(seconds)} used`;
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
  nearly_out: "You've used most of your hours this month. Your woofx3 goes to sleep when they run out.",
  out: "You're out of hours, so your woofx3 is asleep until your hours reset or you add more.",
};

/** Whether a failed wake was refused because the month's awake hours are used up; waking cannot work until they reset or grow. */
export function isHoursExhausted(error: unknown): boolean {
  return error instanceof ConvexError && error.data?.code === "hours_exhausted";
}

/** Whether a failed wake was refused because the organization has to subscribe first; only a subscription lifts it. */
export function isSubscriptionRequired(error: unknown): boolean {
  return error instanceof ConvexError && error.data?.code === "subscription_required";
}

/** How often the card asks again while the engine is waking or going to sleep, so the change shows without a reload. */
export const POWER_POLL_MS = 5000;

/** Slower, for an engine at rest: it still wakes on its own when the stream starts. */
export const POWER_IDLE_POLL_MS = 30_000;

export const POWER_TEXT: Record<MaintenancePowerState, string> = {
  awake: "Awake",
  waking: "Waking up",
  sleeping: "Going to sleep",
  asleep: "Asleep",
};

export function isPowerChanging(state: MaintenancePowerState): boolean {
  return state === "waking" || state === "sleeping";
}

/** The one change a person can ask for now; none while the engine is already on its way somewhere. */
export function powerRequest(state: MaintenancePowerState): "awake" | "asleep" | null {
  if (state === "asleep") {
    return "awake";
  }
  return state === "awake" ? "asleep" : null;
}

/** The hours an awake engine's automatic sleep can be pushed out by, as the maintenance API accepts them. */
export const EXTEND_HOURS = [1, 2, 4, 8] as const;

/**
 * Whether to offer the automatic-sleep time and the way to extend it: only an
 * awake engine with a pending deadline. A reading from a maintenance that has
 * no idle sleep yet has no deadline.
 */
export function pendingIdleSleep(reading: {
  powerState: MaintenancePowerState;
  idleSleepAt?: string | null;
}): string | null {
  return reading.powerState === "awake" ? (reading.idleSleepAt ?? null) : null;
}

export function formatIdleSleepAt(idleSleepAt: string): string {
  return new Date(idleSleepAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
