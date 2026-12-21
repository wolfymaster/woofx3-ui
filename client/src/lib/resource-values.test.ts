import { describe, expect, test } from "bun:test";
import {
  counterGoals,
  counterValue,
  formatDuration,
  goalProgress,
  nextTimerValue,
  parseDuration,
  parseTimerChange,
  queueAddRefusal,
  queueCapacity,
  queueEntries,
  scheduleIntervalLabel,
  scheduleOfflineLabel,
  scheduleState,
  summarizeResourceValue,
  timerProgressPercent,
  timerState,
  timerStatus,
  valueAtPath,
} from "@/lib/resource-values";

describe("counterGoals", () => {
  test("goals read smallest first, without repeats or entries that are not numbers", () => {
    expect(counterGoals(null, { goals: "500, 100, abc, 250, 100, " }).map((entry) => entry.goal)).toEqual([
      100, 250, 500,
    ]);
  });

  test("a goal in the reached record carries when it was first reached", () => {
    const value = { value: 300, reached: { "100": 1_790_000_000_000, "250": 1_790_000_100_000 } };
    expect(counterGoals(value, { goals: "100, 250, 500" })).toEqual([
      { goal: 100, name: "", reachedAt: 1_790_000_000_000 },
      { goal: 250, name: "", reachedAt: 1_790_000_100_000 },
      { goal: 500, name: "", reachedAt: null },
    ]);
  });

  test("a counter written as a bare number, or with no goals set, has nothing reached", () => {
    expect(counterGoals(42, { goals: "10" })).toEqual([{ goal: 10, name: "", reachedAt: null }]);
    expect(counterGoals(42, {})).toEqual([]);
    expect(counterGoals(42, { goals: "" })).toEqual([]);
    expect(counterGoals(42, { goals: [] })).toEqual([]);
  });

  test("goals set as rows carry their names, smallest first", () => {
    const goals = [{ value: 250, name: " Hat " }, { value: 100 }, { value: "50", name: "Emote" }];
    expect(counterGoals(null, { goals })).toEqual([
      { goal: 50, name: "Emote", reachedAt: null },
      { goal: 100, name: "", reachedAt: null },
      { goal: 250, name: "Hat", reachedAt: null },
    ]);
  });

  test("a row with no usable number is skipped, and a repeated number takes its first name", () => {
    const goals = [{ value: "", name: "Unfinished" }, { name: "No number" }, { value: 10 }, { value: 10, name: "Ten" }];
    expect(counterGoals(null, { goals })).toEqual([{ goal: 10, name: "Ten", reachedAt: null }]);
  });
});

describe("goalProgress", () => {
  const goals = (...values: number[]) => values.map((goal) => ({ goal, name: "", reachedAt: null }));

  test("runs from the counter's start to its largest goal", () => {
    const progress = goalProgress(50, 0, goals(100, 200));
    expect(progress.fraction).toBe(0.25);
    expect(progress.marks).toEqual([0.5, 1]);
    expect(progress.next?.goal).toBe(100);
  });

  test("the next goal is the smallest above the value, so a goal just reached is behind it", () => {
    expect(goalProgress(100, 0, goals(100, 200)).next?.goal).toBe(200);
    expect(goalProgress(200, 0, goals(100, 200)).next).toBeNull();
  });

  test("stays on the bar past either end", () => {
    expect(goalProgress(500, 0, goals(100)).fraction).toBe(1);
    expect(goalProgress(-20, 0, goals(100)).fraction).toBe(0);
  });

  test("stretches to take in a goal below the start", () => {
    const progress = goalProgress(10, 20, goals(0, 40));
    expect(progress.marks).toEqual([0, 1]);
    expect(progress.fraction).toBe(0.25);
  });

  test("a single goal at the start still draws a bar", () => {
    const progress = goalProgress(0, 0, goals(0));
    expect(progress.marks).toEqual([0]);
    expect(Number.isFinite(progress.fraction)).toBe(true);
  });
});

describe("timerState", () => {
  const now = 1_790_000_000_000;

  test("a running timer's time left counts down from when it ends", () => {
    expect(timerState({ running: true, endsAt: now + 61_500 }, {}, now)).toEqual({
      running: true,
      remainingMs: 61_500,
    });
  });

  test("a running timer that has run out reads as zero, not negative", () => {
    expect(timerState({ running: true, endsAt: now - 5_000 }, {}, now).remainingMs).toBe(0);
  });

  test("a stopped timer keeps the time it has left", () => {
    expect(timerState({ running: false, remainingMs: 42_000 }, { duration: 300 }, now)).toEqual({
      running: false,
      remainingMs: 42_000,
    });
  });

  test("a timer with no value is stopped at its full duration", () => {
    expect(timerState(null, { duration: 90 }, now)).toEqual({ running: false, remainingMs: 90_000 });
    expect(timerState(null, {}, now).remainingMs).toBe(300_000);
  });
});

describe("timerStatus", () => {
  test("counting down is Running, stopped with time left is Paused", () => {
    expect(timerStatus({ running: true, remainingMs: 1_000 })).toBe("Running");
    expect(timerStatus({ running: false, remainingMs: 1_000 })).toBe("Paused");
  });

  test("no time left is Finished, even before the engine has stopped it", () => {
    expect(timerStatus({ running: true, remainingMs: 0 })).toBe("Finished");
    expect(timerStatus({ running: false, remainingMs: 0 })).toBe("Finished");
  });
});

describe("timerProgressPercent", () => {
  test("time left against the full duration", () => {
    expect(timerProgressPercent(45_000, { duration: 90 })).toBe(50);
    expect(timerProgressPercent(0, { duration: 90 })).toBe(0);
  });

  test("time added past the duration fills the bar and no further", () => {
    expect(timerProgressPercent(200_000, { duration: 90 })).toBe(100);
  });

  test("a zero duration reads as empty rather than dividing by zero", () => {
    expect(timerProgressPercent(5_000, { duration: 0 })).toBe(0);
  });
});

describe("formatDuration", () => {
  test("minutes and seconds under an hour, hours above", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(3_723_000)).toBe("1:02:03");
  });

  test("rounds up, so any time left never shows as none", () => {
    expect(formatDuration(1)).toBe("0:01");
    expect(formatDuration(59_001)).toBe("1:00");
  });
});

describe("parseDuration", () => {
  test("a bare number is seconds", () => {
    expect(parseDuration("90")).toBe(90);
    expect(parseDuration(" 0 ")).toBe(0);
  });

  test("suffixed amounts add up, so minutes past 59 carry into hours", () => {
    expect(parseDuration("90s")).toBe(90);
    expect(parseDuration("5m")).toBe(300);
    expect(parseDuration("180m")).toBe(10_800);
    expect(parseDuration("2h")).toBe(7200);
    expect(parseDuration("1h30m")).toBe(5400);
    expect(parseDuration("1h 30m 15s")).toBe(5415);
    expect(parseDuration("1.5h")).toBe(5400);
    expect(parseDuration("2D")).toBe(172_800);
  });

  test("h:mm is hours and minutes, h:mm:ss adds seconds", () => {
    expect(parseDuration(" 1:30 ")).toBe(5400);
    expect(parseDuration("0:45")).toBe(2700);
    expect(parseDuration("1:02:30")).toBe(3750);
  });

  test("refuses anything else", () => {
    for (const input of ["", "abc", "-5", "1.5", "1::2", "1:2:3:4", "5x", "m", "5m3", "1h-2m", "1:xx"]) {
      expect(parseDuration(input)).toBeNull();
    }
  });
});

describe("parseTimerChange", () => {
  test("a plain time sets the time left", () => {
    expect(parseTimerChange("5m")).toEqual({ actionId: "timer.set", seconds: 300 });
    expect(parseTimerChange("1:30")).toEqual({ actionId: "timer.set", seconds: 5400 });
  });

  test("a leading + or - adds or removes time", () => {
    expect(parseTimerChange("+1h")).toEqual({ actionId: "timer.add", seconds: 3600 });
    expect(parseTimerChange(" -90s ")).toEqual({ actionId: "timer.add", seconds: -90 });
    expect(parseTimerChange("+1h30m")).toEqual({ actionId: "timer.add", seconds: 5400 });
  });

  test("refuses a sign with no time, or a time it cannot read", () => {
    for (const input of ["", "+", "-", "+abc", "--5m", "+-5m", "abc"]) {
      expect(parseTimerChange(input)).toBeNull();
    }
  });
});

describe("nextTimerValue", () => {
  const now = 1_790_000_000_000;
  const settings = { duration: 300 };
  const running = { running: true, endsAt: now + 120_000 };
  const paused = { running: false, remainingMs: 45_000 };

  test("start runs a stopped timer from what it has left, or from its full time once it has run out", () => {
    expect(nextTimerValue("timer.start", paused, settings, now)).toEqual({ running: true, endsAt: now + 45_000 });
    expect(nextTimerValue("timer.start", { running: false, remainingMs: 0 }, settings, now)).toEqual({
      running: true,
      endsAt: now + 300_000,
    });
    expect(nextTimerValue("timer.start", null, settings, now)).toEqual({ running: true, endsAt: now + 300_000 });
  });

  test("pause stops a running timer at what it has left", () => {
    expect(nextTimerValue("timer.pause", running, settings, now)).toEqual({ running: false, remainingMs: 120_000 });
  });

  test("reset stops the timer at its full time", () => {
    expect(nextTimerValue("timer.reset", running, settings, now)).toEqual({ running: false, remainingMs: 300_000 });
  });

  test("add and set keep a timer running or stopped as it was", () => {
    expect(nextTimerValue("timer.add", running, settings, now, 60)).toEqual({ running: true, endsAt: now + 180_000 });
    expect(nextTimerValue("timer.add", paused, settings, now, -30)).toEqual({ running: false, remainingMs: 15_000 });
    expect(nextTimerValue("timer.set", running, settings, now, 10_800)).toEqual({
      running: true,
      endsAt: now + 10_800_000,
    });
    expect(nextTimerValue("timer.set", paused, settings, now, 90)).toEqual({ running: false, remainingMs: 90_000 });
  });

  test("taking away more time than is left stops at zero", () => {
    expect(nextTimerValue("timer.add", paused, settings, now, -3600)).toEqual({ running: false, remainingMs: 0 });
  });
});

describe("queueEntries", () => {
  test("an array of entries, or none", () => {
    expect(queueEntries(["alice", "bob"])).toEqual(["alice", "bob"]);
    expect(queueEntries(null)).toEqual([]);
    expect(queueEntries("alice")).toEqual([]);
  });
});

describe("queueCapacity", () => {
  test("its own capacity, bounded by the hard limit, which 0 means", () => {
    expect(queueCapacity({ capacity: 5 })).toBe(5);
    expect(queueCapacity({ capacity: 0 })).toBe(1000);
    expect(queueCapacity({})).toBe(1000);
    expect(queueCapacity({ capacity: 5000 })).toBe(1000);
  });
});

describe("queueAddRefusal", () => {
  test("an entry already in line is a duplicate unless duplicates are allowed", () => {
    expect(queueAddRefusal(["alice"], {}, " alice ")).toBe("duplicate");
    expect(queueAddRefusal(["alice"], { allowDuplicates: true }, "alice")).toBeNull();
  });

  test("a full queue refuses more", () => {
    expect(queueAddRefusal(["alice", "bob"], { capacity: 2 }, "carol")).toBe("full");
    expect(queueAddRefusal(["alice"], { capacity: 2 }, "carol")).toBeNull();
  });
});

describe("counterValue", () => {
  const settings = { initialValue: 7 };

  test("reads the number a counter with goals stores", () => {
    expect(counterValue({ value: 42, reached: {} }, settings)).toBe(42);
    expect(counterValue({ value: 0, reached: { "100": 1 } }, settings)).toBe(0);
  });

  // Counters last written before they carried goals hold a bare number. Reading
  // those as unset would show every one of them its starting value forever
  // while the real number moved underneath.
  test("reads a counter stored as a bare number", () => {
    expect(counterValue(3, settings)).toBe(3);
    expect(counterValue(0, settings)).toBe(0);
  });

  test("falls back to the starting value when nothing is stored", () => {
    expect(counterValue(null, settings)).toBe(7);
    expect(counterValue(undefined, settings)).toBe(7);
    expect(counterValue({ reached: {} }, settings)).toBe(7);
  });

  test("falls back to zero when the starting value is unusable", () => {
    expect(counterValue(null, {})).toBe(0);
    expect(counterValue(null, { initialValue: "lots" })).toBe(0);
  });
});

describe("summarizeResourceValue", () => {
  test("reads a single value", () => {
    expect(summarizeResourceValue(1200)).toBe((1200).toLocaleString());
    expect(summarizeResourceValue(true)).toBe("On");
    expect(summarizeResourceValue("short")).toBe("short");
    expect(summarizeResourceValue("a value far too long to sit beside a name")).toHaveLength(24);
  });

  test("counts a list", () => {
    expect(summarizeResourceValue(["a", "b", "c"])).toBe("3");
  });

  test("says nothing of an object or of nothing", () => {
    expect(summarizeResourceValue({ items: ["a"] })).toBe("");
    expect(summarizeResourceValue(null)).toBe("");
  });

  test("reads the part of an object its kind names", () => {
    const wheel = { items: ["a", "b"], spin: { item: "b" } };
    expect(summarizeResourceValue(wheel, "items")).toBe("2");
    expect(summarizeResourceValue(wheel, "spin.item")).toBe("b");
    expect(summarizeResourceValue(wheel, "spin.missing")).toBe("");
    expect(summarizeResourceValue(null, "items")).toBe("");
  });
});

describe("valueAtPath", () => {
  test("follows keys and list indexes", () => {
    expect(valueAtPath({ entries: [{ name: "x" }] }, "entries.0.name")).toBe("x");
  });

  test("finds nothing past a dead end, an index on an object or a key on a list", () => {
    expect(valueAtPath({ a: 1 }, "a.b")).toBeUndefined();
    expect(valueAtPath({ a: { 0: "x" } }, "a.1")).toBeUndefined();
    expect(valueAtPath({ a: ["x"] }, "a.length")).toBeUndefined();
  });

  test("never reads what the object inherits", () => {
    expect(valueAtPath({}, "constructor")).toBeUndefined();
  });
});

describe("scheduleState", () => {
  const NOW = 1_000_000;

  test("reads no value as stopped and never run", () => {
    for (const value of [undefined, null, 5, []]) {
      expect(scheduleState(value, NOW)).toEqual({ running: false, nextRunMs: 0, lastFiredAt: null });
    }
  });

  test("works out the time to the next run, never below zero", () => {
    const stored = { running: true, nextAt: NOW + 60_000, intervalMs: 60_000, lastFiredAt: 500 };
    expect(scheduleState(stored, NOW)).toEqual({ running: true, nextRunMs: 60_000, lastFiredAt: 500 });
    expect(scheduleState({ ...stored, nextAt: NOW - 1 }, NOW).nextRunMs).toBe(0);
  });

  test("keeps the last run of a stopped schedule", () => {
    expect(scheduleState({ running: false, lastFiredAt: 500 }, NOW)).toEqual({
      running: false,
      nextRunMs: 0,
      lastFiredAt: 500,
    });
  });
});

describe("scheduleIntervalLabel", () => {
  test.each([
    [{ interval: 15 }, "Every 15 minutes"],
    [{ interval: 1 }, "Every minute"],
    [{}, "Every 15 minutes"],
    [{ interval: "" }, "Every 15 minutes"],
    [{ interval: 0 }, "Every minute"],
    [{ interval: -5 }, "Every minute"],
    [{ interval: 99999999 }, "Every 40,320 minutes"],
  ])("%j reads %s", (settings, label) => {
    expect(scheduleIntervalLabel(settings)).toBe(label);
  });
});

describe("scheduleOfflineLabel", () => {
  test("reads as live only unless the setting is on", () => {
    expect(scheduleOfflineLabel({})).toBe("Only runs while you're live");
    expect(scheduleOfflineLabel({ runWhileOffline: false })).toBe("Only runs while you're live");
    expect(scheduleOfflineLabel({ runWhileOffline: true })).toBe("Also runs while you're offline");
  });
});
