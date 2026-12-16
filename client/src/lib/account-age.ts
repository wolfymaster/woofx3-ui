const DAY_MS = 86_400_000;
const DAYS_PER_YEAR = 365.25;
const DAYS_PER_MONTH = 30.44;

/**
 * "6 years", "3 months" or "12 days": how long an account has existed,
 * rounded down to its largest whole unit. Null when the timestamp is not
 * parseable or lies in the future. `now` is epoch ms, so callers and tests
 * pick the clock.
 */
export function describeAccountAge(createdAt: string, now: number): string | null {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created) || created > now) {
    return null;
  }
  const days = (now - created) / DAY_MS;
  const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;
  if (days >= DAYS_PER_YEAR) {
    return plural(Math.floor(days / DAYS_PER_YEAR), "year");
  }
  if (days >= DAYS_PER_MONTH) {
    return plural(Math.floor(days / DAYS_PER_MONTH), "month");
  }
  return plural(Math.floor(days), "day");
}
