import { describe, expect, it } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import type { AwakeHoursReading } from "@convex/awakeHours";
import { AWAKE_HOURS_MAX_AGE_MS, AwakeHoursSource } from "./awake-hours-source";

const instanceId = "instance-1" as Id<"instances">;

const reading = (usedSeconds: number): AwakeHoursReading => ({
  powerState: "awake",
  idleSleepAt: null,
  meter: {
    periodEnd: "2026-12-31T00:00:00.000Z",
    usedSeconds,
    totalSeconds: 540_000,
    packSeconds: 0,
    remainingSeconds: 540_000 - usedSeconds,
    warning: "none",
  },
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("AwakeHoursSource", () => {
  it("keeps the newest answer when an older request finishes last", async () => {
    const first = deferred<AwakeHoursReading | null>();
    const second = deferred<AwakeHoursReading | null>();
    const answers = [first, second];
    const source = new AwakeHoursSource(
      instanceId,
      () => (answers.shift() ?? first).promise,
      () => {}
    );
    const older = source.refresh();
    const newer = source.refresh();
    second.resolve(reading(400_000));
    await newer;
    first.resolve(reading(100_000));
    await older;
    expect(source.getSnapshot()?.reading.meter.usedSeconds).toBe(400_000);
  });

  it("drops a reading once failed reads leave it older than the max age", async () => {
    let now = 0;
    let fail = false;
    const errors: unknown[] = [];
    const source = new AwakeHoursSource(
      instanceId,
      async () => {
        if (fail) {
          throw new Error("maintenance down");
        }
        return reading(1000);
      },
      (error) => errors.push(error),
      () => now
    );
    await source.refresh();
    fail = true;
    now = AWAKE_HOURS_MAX_AGE_MS;
    await source.refresh();
    expect(source.getSnapshot()).not.toBeNull();
    now = AWAKE_HOURS_MAX_AGE_MS + 1;
    await source.refresh();
    expect(source.getSnapshot()).toBeNull();
    expect(errors).toHaveLength(2);
  });

  it("clears the reading when the engine has no meter", async () => {
    let answer: AwakeHoursReading | null = reading(1000);
    const source = new AwakeHoursSource(
      instanceId,
      async () => answer,
      () => {}
    );
    await source.refresh();
    answer = null;
    await source.refresh();
    expect(source.getSnapshot()).toBeNull();
  });
});
