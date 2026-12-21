/**
 * How the bundled woofx3 module's counter, timer and queue kinds store their
 * values at `state:<canonicalId>`, read back into what their pages show. The
 * shapes and the queue's rules must match `modules/woofx3/functions/counter.js`,
 * `timer.js` and `queue.js` in the engine.
 *
 * A value that holds nothing — never written, or cleared when a stream session
 * ended — reads the way the module reads it: a counter at its starting value, a
 * timer stopped at its full duration, an empty queue.
 */

/**
 * A counter's number. Stored as `{ value, reached }` since counters gained
 * goals; a counter last written before that holds a bare number, and reads the
 * same rather than falling back to its starting value.
 */
export function counterValue(value: unknown, settings: Record<string, unknown>): number {
  const stored =
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>).value
      : value;
  const number = Number(stored);
  if (stored !== null && stored !== undefined && Number.isFinite(number)) {
    return number;
  }
  const initial = Number(settings.initialValue);
  return Number.isFinite(initial) ? initial : 0;
}

export interface CounterGoal {
  goal: number;
  /** "" when the goal has no name. */
  name: string;
  /** When the counter first reached it, in milliseconds since the epoch; null while it has not. */
  reachedAt: number | null;
}

/**
 * A counter's goals, smallest first, each with its name and when it was first
 * reached.
 *
 * Goals come from the `goals` setting, a list of `{ value, name }` rows, or for
 * a counter set up before goals had names, a comma-separated string of numbers.
 * A row whose number is not a number is skipped, and two rows with one number
 * are one goal named by the first that has a name, both as the module does
 * (`parseGoals` in the engine's counter.js). First crossings come from the
 * stored `reached` record, keyed by the goal as a string. A counter reset
 * forgets them, so a goal reads as unreached again after one.
 */
export function counterGoals(value: unknown, settings: Record<string, unknown>): CounterGoal[] {
  const raw = settings.goals;
  const rows: unknown = typeof raw === "string" ? raw.split(",").map((part) => ({ value: part })) : raw;
  if (!Array.isArray(rows)) {
    return [];
  }
  const reached =
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>).reached
      : null;
  const record = reached !== null && typeof reached === "object" ? (reached as Record<string, unknown>) : {};

  const goals: { goal: number; name: string }[] = [];
  for (const row of rows) {
    if (row === null || typeof row !== "object") {
      continue;
    }
    const { value: rawValue, name: rawName } = row as { value?: unknown; name?: unknown };
    const text = typeof rawValue === "string" ? rawValue.trim() : rawValue;
    const goal = Number(text);
    if (text === "" || text === null || text === undefined || !Number.isFinite(goal)) {
      continue;
    }
    const name = typeof rawName === "string" ? rawName.trim() : "";
    const existing = goals.find((entry) => entry.goal === goal);
    if (!existing) {
      goals.push({ goal, name });
    } else if (existing.name === "") {
      existing.name = name;
    }
  }
  return goals
    .sort((a, b) => a.goal - b.goal)
    .map(({ goal, name }) => {
      const stored = record[String(goal)];
      const at = Number(stored);
      return { goal, name, reachedAt: stored !== undefined && stored !== null && Number.isFinite(at) ? at : null };
    });
}

export interface GoalProgress {
  /** How far along the bar the counter is, from 0 to 1. */
  fraction: number;
  /** Where each goal sits along the bar, from 0 to 1, in the order given. */
  marks: number[];
  /** The goal the counter is working toward: the smallest above its value. Null once all are passed. */
  next: CounterGoal | null;
}

/**
 * A counter's progress toward its goals, as a bar that runs from where the
 * counter starts to its largest goal. A goal or a value below the start
 * stretches the bar to take it in, so nothing falls off the left end.
 * `goals` must be smallest first, as `counterGoals` returns them, and non-empty.
 */
export function goalProgress(value: number, start: number, goals: CounterGoal[]): GoalProgress {
  const low = Math.min(start, goals[0].goal);
  const high = Math.max(goals[goals.length - 1].goal, low + 1);
  const along = (n: number) => Math.min(1, Math.max(0, (n - low) / (high - low)));
  return {
    fraction: along(value),
    marks: goals.map((goal) => along(goal.goal)),
    next: goals.find((goal) => goal.goal > value) ?? null,
  };
}

export interface TimerState {
  running: boolean;
  /** Time left at the moment it was read, never below zero. */
  remainingMs: number;
}

/** What a timer runs for when its `duration` setting is missing; the module's own default. */
const DEFAULT_DURATION_SECONDS = 300;

export function timerDurationMs(settings: Record<string, unknown>): number {
  const seconds = Number(settings.duration);
  const valid = settings.duration !== undefined && settings.duration !== "" && Number.isFinite(seconds);
  return Math.max(0, (valid ? seconds : DEFAULT_DURATION_SECONDS) * 1000);
}

/**
 * A running timer is stored as the moment it ends and never rewritten as it
 * ticks, so its time left depends on `now`.
 */
export function timerState(value: unknown, settings: Record<string, unknown>, now: number): TimerState {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const stored = value as Record<string, unknown>;
    if (stored.running === true) {
      return { running: true, remainingMs: Math.max(0, Number(stored.endsAt) - now || 0) };
    }
    return { running: false, remainingMs: Math.max(0, Number(stored.remainingMs) || 0) };
  }
  return { running: false, remainingMs: timerDurationMs(settings) };
}

export type TimerStatus = "Running" | "Paused" | "Finished";

/**
 * A timer that has run out can still read `running` until the engine's expiry
 * task stops it, so running with no time left is Finished, not Running.
 */
export function timerStatus({ running, remainingMs }: TimerState): TimerStatus {
  if (running && remainingMs > 0) {
    return "Running";
  }
  return remainingMs > 0 ? "Paused" : "Finished";
}

/** Time left as a percentage of the timer's full duration, capped at 100 when time was added past it. */
export function timerProgressPercent(remainingMs: number, settings: Record<string, unknown>): number {
  const durationMs = timerDurationMs(settings);
  return durationMs > 0 ? Math.min(100, (remainingMs / durationMs) * 100) : 0;
}

export type TimerActionId = "timer.start" | "timer.pause" | "timer.reset" | "timer.add" | "timer.set";

/**
 * The value the timer module stores after `actionId` runs against `value` at
 * `now`: a running timer as the moment it ends, a stopped one as what it has
 * left. Mirrors the module's own update (start runs a finished timer from its
 * full duration; add and set keep it running or stopped), so what the page
 * shows ahead of the engine's answer is what the engine then stores.
 */
export function nextTimerValue(
  actionId: TimerActionId,
  value: unknown,
  settings: Record<string, unknown>,
  now: number,
  seconds = 0
): Record<string, unknown> {
  const previous = timerState(value, settings, now);
  const durationMs = timerDurationMs(settings);
  let running = previous.running;
  let remainingMs = previous.remainingMs;
  switch (actionId) {
    case "timer.start":
      running = true;
      remainingMs = previous.remainingMs > 0 ? previous.remainingMs : durationMs;
      break;
    case "timer.pause":
      running = false;
      break;
    case "timer.reset":
      running = false;
      remainingMs = durationMs;
      break;
    case "timer.add":
      remainingMs = previous.remainingMs + seconds * 1000;
      break;
    case "timer.set":
      remainingMs = seconds * 1000;
      break;
  }
  remainingMs = Math.max(0, Math.round(remainingMs));
  return running ? { running: true, endsAt: now + remainingMs } : { running: false, remainingMs };
}

/** Seconds each quick-adjust button adds to a timer; negative takes time away. */
export const TIMER_QUICK_ADJUSTMENTS: readonly number[] = [-30, 30, 60, 300];

export interface ScheduleState {
  running: boolean;
  /** Time until its next run at the moment it was read, never below zero; 0 while stopped. */
  nextRunMs: number;
  /** When it last ran, in milliseconds since the epoch; null when it has not. */
  lastFiredAt: number | null;
}

/** A schedule's `interval` setting when it is missing; the module's own default. */
const DEFAULT_SCHEDULE_MINUTES = 15;

/** The longest interval a schedule runs on; the engine holds longer ones to it. Four weeks. */
const MAX_SCHEDULE_MINUTES = 40320;

/**
 * A running schedule is stored as its next run, so the time until it depends on
 * `now`. A schedule with no stored value is stopped.
 */
export function scheduleState(value: unknown, now: number): ScheduleState {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { running: false, nextRunMs: 0, lastFiredAt: null };
  }
  const stored = value as Record<string, unknown>;
  const lastFiredAt = Number(stored.lastFiredAt) > 0 ? Number(stored.lastFiredAt) : null;
  if (stored.running === true) {
    return { running: true, nextRunMs: Math.max(0, Number(stored.nextAt) - now || 0), lastFiredAt };
  }
  return { running: false, nextRunMs: 0, lastFiredAt };
}

/** The interval a schedule runs on, in words: "Every 15 minutes". */
export function scheduleIntervalLabel(settings: Record<string, unknown>): string {
  const minutes = Number(settings.interval);
  const valid = settings.interval !== undefined && settings.interval !== "" && Number.isFinite(minutes);
  // The engine holds a stored interval to its limits, so the label reads what really runs.
  const interval = valid ? Math.min(Math.max(minutes, 1), MAX_SCHEDULE_MINUTES) : DEFAULT_SCHEDULE_MINUTES;
  return interval === 1 ? "Every minute" : `Every ${interval.toLocaleString()} minutes`;
}

/** When a schedule runs, in words. Off unless its setting says otherwise, as in the module. */
export function scheduleOfflineLabel(settings: Record<string, unknown>): string {
  return settings.runWhileOffline === true ? "Also runs while you're offline" : "Only runs while you're live";
}

/**
 * `h:mm:ss`, or `m:ss` under an hour. Rounds up, so a timer with any time left
 * never shows 0:00 — the same rounding the timer actions report.
 */
export function formatDuration(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
  }
  return `${minutes}:${ss}`;
}

const DURATION_UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86_400 };
const DURATION_TOKEN = /(\d+(?:\.\d+)?)([smhd])/gy;

/**
 * Seconds from what a person types for a time: a bare number of seconds
 * (`90`), a run of suffixed amounts (`90s`, `180m`, `1h30m`, `1.5h`, `2d`),
 * or a clock reading, `h:mm` (`1:30` is an hour and a half) or `h:mm:ss`.
 * Suffixed amounts add up, so `180m` is three hours. Null for anything else,
 * including a negative time.
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase();
  if (/^\d+$/.test(text)) {
    return Number(text);
  }
  if (text.includes(":")) {
    const parts = text.split(":");
    if (parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) {
      return null;
    }
    const [hours, minutes, seconds = 0] = parts.map(Number);
    return hours * 3600 + minutes * 60 + seconds;
  }
  const compact = text.replace(/\s+/g, "");
  DURATION_TOKEN.lastIndex = 0;
  let total = 0;
  let consumed = 0;
  for (let match = DURATION_TOKEN.exec(compact); match !== null; match = DURATION_TOKEN.exec(compact)) {
    total += Number(match[1]) * DURATION_UNIT_SECONDS[match[2]];
    consumed = DURATION_TOKEN.lastIndex;
  }
  return compact !== "" && consumed === compact.length ? Math.round(total) : null;
}

export interface TimerChange {
  /** The timer action that makes the change: `timer.add` for a signed amount, `timer.set` otherwise. */
  actionId: "timer.set" | "timer.add";
  /** The time to set, or the time to add (negative removes). */
  seconds: number;
}

/**
 * What a person typed into a timer's time box: `+1h` and `-90s` add or remove
 * time from the timer as it stands, anything else `parseDuration` reads sets
 * the time left. Null for anything else.
 */
export function parseTimerChange(input: string): TimerChange | null {
  const text = input.trim();
  const sign = text[0];
  if (sign === "+" || sign === "-") {
    const seconds = parseDuration(text.slice(1));
    return seconds === null ? null : { actionId: "timer.add", seconds: sign === "-" ? -seconds : seconds };
  }
  const seconds = parseDuration(text);
  return seconds === null ? null : { actionId: "timer.set", seconds };
}

/** A queue's entries, first in line first. */
export function queueEntries(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

/** The most entries any queue holds, whatever its settings say. */
const QUEUE_HARD_LIMIT = 1000;

/** The engine's limit on one entry: Twitch's chat message length, so any entry can be read back into chat. */
export const QUEUE_MAX_ENTRY_LENGTH = 500;

/** How many entries a queue holds before it refuses more; a capacity of 0 means the hard limit. */
export function queueCapacity(settings: Record<string, unknown>): number {
  const capacity = Number(settings.capacity);
  return Number.isFinite(capacity) && capacity >= 1
    ? Math.min(QUEUE_HARD_LIMIT, Math.floor(capacity))
    : QUEUE_HARD_LIMIT;
}

export type QueueAddRefusal = "duplicate" | "full";

/** What to tell someone about each refusal. Kept beside `queueAddRefusal` so the two cannot drift apart. */
export const QUEUE_REFUSAL_MESSAGES: Record<QueueAddRefusal, string> = {
  duplicate: "Already in line.",
  full: "The queue is full.",
};

/**
 * Why the queue would refuse `entry`, or null when it would take it. The queue
 * decides for itself when the action runs; this lets the page say why before
 * sending, since a dashboard run reports no result back.
 */
export function queueAddRefusal(
  entries: string[],
  settings: Record<string, unknown>,
  entry: string
): QueueAddRefusal | null {
  if (settings.allowDuplicates !== true && entries.includes(entry.trim())) {
    return "duplicate";
  }
  if (entries.length >= queueCapacity(settings)) {
    return "full";
  }
  return null;
}

/**
 * A short reading of a value for the instance list: a number, some text, or how many
 * entries. `summaryPath` is the kind's `display.summary`, the part of the value to read
 * when the whole of it is an object.
 */
export function summarizeResourceValue(value: unknown, summaryPath?: string): string {
  if (summaryPath) {
    return summarizeResourceValue(valueAtPath(value, summaryPath));
  }
  if (typeof value === "number") {
    return value.toLocaleString();
  }
  if (typeof value === "string") {
    return value.length > 24 ? `${value.slice(0, 23)}…` : value;
  }
  if (typeof value === "boolean") {
    return value ? "On" : "Off";
  }
  if (Array.isArray(value)) {
    return value.length.toLocaleString();
  }
  return "";
}

/**
 * What `path`, object keys and list indexes joined by `.`, leads to inside `value`;
 * undefined where a step finds nothing.
 */
export function valueAtPath(value: unknown, path: string): unknown {
  let at = value;
  for (const step of path.split(".")) {
    if (Array.isArray(at) && /^\d+$/.test(step)) {
      at = at[Number(step)];
    } else if (at && typeof at === "object" && !Array.isArray(at) && Object.hasOwn(at, step)) {
      at = (at as Record<string, unknown>)[step];
    } else {
      return undefined;
    }
  }
  return at;
}
