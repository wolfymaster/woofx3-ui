import { describe, expect, test } from "bun:test";
import type { InstallFlowStep } from "@/lib/install-flow";
import { queueRunning, settleRunning, startNext, type UpdateQueue } from "@/lib/update-queue";

const queued = (...ids: string[]): UpdateQueue =>
  ids.map((listingId) => ({ listingId, name: listingId, status: "waiting" }));

/** Runs the whole queue, ending each item the way `ends` says. */
function run(start: UpdateQueue, ends: Record<string, [InstallFlowStep, string | null]>) {
  const started: string[] = [];
  let queue = start;
  for (let next = startNext(queue); next !== null; next = startNext(queue)) {
    started.push(next.listingId);
    const [step, error] = ends[next.listingId];
    const settled = settleRunning(next.queue, step, error);
    if (settled === null) {
      throw new Error(`${next.listingId} did not settle on ${step}`);
    }
    queue = settled;
  }
  return { started, queue };
}

describe("update queue", () => {
  test("a failure in the middle is kept on its row and the rest go on", () => {
    const { started, queue } = run(queued("a", "b", "c"), {
      a: ["installed", null],
      b: ["failed", "That's taking too long."],
      c: ["installed", null],
    });
    expect(started).toEqual(["a", "b", "c"]);
    expect(queue.map(({ status }) => status)).toEqual(["updated", "failed", "updated"]);
    expect(queue[1].message).toBe("That's taking too long.");
    expect(queueRunning(queue)).toBe(false);
  });

  test("an update the streamer calls off is skipped and the rest go on", () => {
    const { queue } = run(queued("a", "b"), { a: ["idle", null], b: ["installed", null] });
    expect(queue.map(({ status }) => status)).toEqual(["skipped", "updated"]);
  });

  test("only one runs at a time, and it keeps running until its install ends", () => {
    const first = startNext(queued("a", "b"));
    expect(first?.listingId).toBe("a");
    expect(startNext(first?.queue ?? [])).toBeNull();
    for (const step of ["acquiring", "installing", "resolving_conflicts"] as const) {
      expect(settleRunning(first?.queue ?? [], step, null)).toBeNull();
    }
  });

  test("nothing running has nothing to settle", () => {
    expect(settleRunning(queued("a"), "installed", null)).toBeNull();
    expect(startNext([])).toBeNull();
  });
});
