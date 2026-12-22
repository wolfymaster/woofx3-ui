import { parseDuration } from "@/lib/resource-values";

/** Twitch's longest timeout: two weeks. */
const MAX_TIMEOUT_SECONDS = 14 * 86_400;

/** A typed timeout length, written as a timer's time is, or null unless Twitch accepts it. */
export function customTimeoutSeconds(input: string): number | null {
  const seconds = parseDuration(input);
  return seconds !== null && seconds >= 1 && seconds <= MAX_TIMEOUT_SECONDS ? seconds : null;
}
